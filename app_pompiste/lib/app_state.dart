import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import 'api.dart';
import 'config.dart';
import 'format.dart';
import 'models.dart';
import 'storage.dart';

/// Résultat de l'envoi d'un passage.
sealed class SubmitOutcome {}

class Validated extends SubmitOutcome {
  Validated(this.result);
  final TxResult result;
}

/// Réseau coupé : le passage est gardé dans le téléphone et sera envoyé plus tard.
class Queued extends SubmitOutcome {
  Queued(this.points);
  final int points;
}

/// Passage hors ligne refusé par le serveur au moment de l'envoi (PIN faux…).
class RejectedNotice {
  RejectedNotice({required this.customerName, required this.amountXof, required this.message});
  final String customerName;
  final int amountXof;
  final String message;
}

class AppState extends ChangeNotifier {
  AppState({required this.api, required this.store, this.deviceIdOverride});

  final Api api;
  final KeyValueStore store;
  /// Identifiant du téléphone imposé (tests, installation pré-configurée).
  final String? deviceIdOverride;
  final _uuid = const Uuid();

  String? deviceId;
  StaffSession? staff;

  /// Service en cours (null : service non ouvert, ou inconnu hors ligne).
  ShiftInfo? shift;
  Bootstrap? boot;
  bool online = true;
  bool syncing = false;
  List<Map<String, dynamic>> _pending = [];
  List<RecentTx> recent = [];
  final List<RejectedNotice> rejected = [];
  Timer? _timer;

  int get pendingCount => _pending.length;

  static const _kDevice = 'device_id';
  static const _kBoot = 'bootstrap';
  static const _kPending = 'pending_tx';
  static const _kRecent = 'recent_tx';

  Future<void> load() async {
    deviceId = await store.read(_kDevice) ?? _nonEmpty(deviceIdOverride ?? AppConfig.deviceId);
    final b = await store.read(_kBoot);
    if (b != null) boot = Bootstrap.fromJson(jsonDecode(b) as Map<String, dynamic>);
    final p = await store.read(_kPending);
    if (p != null) _pending = [for (final x in jsonDecode(p) as List) (x as Map).cast<String, dynamic>()];
    final r = await store.read(_kRecent);
    if (r != null) recent = [for (final x in jsonDecode(r) as List) RecentTx.fromJson((x as Map).cast<String, dynamic>())];
    notifyListeners();
  }

  Future<void> setDeviceId(String id) async {
    deviceId = id.trim();
    await store.write(_kDevice, deviceId!);
    notifyListeners();
  }

  // ---------------------------------------------------------------------------
  // Connexion

  Future<void> login(String staffCode, String pin) async {
    final session = await api.login(deviceId: deviceId!, staffCode: staffCode, pin: pin);
    api.token = session.token;
    staff = session;
    online = true;
    await refreshBootstrap();
    await refreshShift();
    _timer?.cancel();
    _timer = Timer.periodic(AppConfig.syncEvery, (_) => syncPending());
    unawaited(syncPending());
    notifyListeners();
  }

  void logout() {
    _timer?.cancel();
    api.token = null;
    staff = null;
    shift = null;
    notifyListeners();
  }

  Future<void> refreshShift() async {
    try {
      shift = await api.currentShift();
      notifyListeners();
    } on NetworkException {
      _setOnline(false);
    }
  }

  Future<ShiftInfo> openShift(List<ReadingInput> readings) async {
    shift = await api.openShift(readings);
    notifyListeners();
    return shift!;
  }

  /// Ferme le service après avoir envoyé les passages en attente (pour qu'ils comptent dans le rapprochement).
  Future<ShiftInfo> closeShift(List<ReadingInput> readings) async {
    await syncPending();
    final closed = await api.closeShift(shift!.id, readings);
    shift = null;
    notifyListeners();
    return closed;
  }

  Future<void> refreshBootstrap() async {
    try {
      boot = await api.bootstrap();
      await store.write(_kBoot, jsonEncode(boot!.toJson()));
    } on NetworkException {
      online = false;
    }
    notifyListeners();
  }

  // ---------------------------------------------------------------------------
  // Clients

  /// Recherche par numéro ou QR. Hors ligne : client « provisoire », identifié par son numéro ou son QR.
  Future<CustomerSummary> lookup({String? phone, String? qr}) async {
    try {
      final c = await api.lookup(phone: phone, qr: qr);
      _setOnline(true);
      return c;
    } on NetworkException {
      _setOnline(false);
      return CustomerSummary(
        displayName: phone != null ? 'Client ${formatPhone(phone)}' : 'Client (QR code)',
        maskedPhone: phone != null ? formatPhone(phone) : 'hors ligne',
        phone: phone,
        qr: qr,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Passages

  /// Envoie le passage. Réseau coupé : il est gardé et envoyé plus tard.
  /// Les erreurs métier (PIN faux, plafond…) remontent en [ApiException].
  Future<SubmitOutcome> submit(TxDraft draft, String customerPin, {required int expectedPoints}) async {
    final tx = <String, dynamic>{
      'id': _uuid.v4(),
      if (draft.customer.id != null) 'customerId': draft.customer.id,
      if (draft.customer.id == null && draft.customer.phone != null) 'customerPhone': draft.customer.phone,
      if (draft.customer.id == null && draft.customer.qr != null) 'customerQr': draft.customer.qr,
      if (draft.customer.vehicleId != null) 'vehicleId': draft.customer.vehicleId,
      'productId': draft.product.id,
      'amountXof': draft.amountXof,
      'customerPin': customerPin,
      'paymentMethod': draft.paymentMethod,
      'occurredAt': DateTime.now().toUtc().toIso8601String(),
    };

    if (draft.customer.id != null) {
      try {
        final result = await api.createTransaction(tx);
        _setOnline(true);
        await _addRecent(draft, pending: false);
        return Validated(result);
      } on NetworkException {
        // On garde le passage : il partira au retour du réseau.
      }
    }
    _pending.add({...tx, 'offline': true, '_customerName': draft.customer.displayName});
    await _savePending();
    await _addRecent(draft, pending: true);
    _setOnline(false);
    return Queued(expectedPoints);
  }

  /// Envoie les passages en attente. Appelé régulièrement et au retour du réseau.
  Future<void> syncPending() async {
    if (syncing || staff == null) return;
    if (_pending.isEmpty) {
      _setOnline(await api.ping());
      return;
    }
    syncing = true;
    notifyListeners();
    try {
      final batch = _pending.take(100).toList();
      final items = [for (final t in batch) Map.of(t)..remove('_customerName')];
      final results = await api.sync(items);
      final done = <String>{};
      for (var i = 0; i < results.length; i++) {
        final r = results[i];
        done.add(r['id'] as String);
        if (r['status'] == 'REJECTED') {
          rejected.add(RejectedNotice(
            customerName: batch[i]['_customerName'] as String? ?? 'Client',
            amountXof: batch[i]['amountXof'] as int,
            message: ((r['error'] as Map?)?['message'] as String?) ?? 'Passage refusé.',
          ));
        }
      }
      _pending.removeWhere((t) => done.contains(t['id']));
      await _savePending();
      if (_pending.isEmpty && recent.any((r) => r.pending)) {
        recent = [for (final r in recent) RecentTx(customerName: r.customerName, productName: r.productName, amountXof: r.amountXof, at: r.at, pending: false)];
        await store.write(_kRecent, jsonEncode([for (final r in recent) r.toJson()]));
      }
      online = true;
    } on NetworkException {
      online = false;
    } finally {
      syncing = false;
      notifyListeners();
    }
  }

  void clearRejected() {
    rejected.clear();
    notifyListeners();
  }

  Future<void> _addRecent(TxDraft d, {required bool pending}) async {
    recent.insert(0, RecentTx(customerName: d.customer.displayName, productName: d.product.name, amountXof: d.amountXof, at: DateTime.now(), pending: pending));
    if (recent.length > 10) recent = recent.sublist(0, 10);
    await store.write(_kRecent, jsonEncode([for (final r in recent) r.toJson()]));
    notifyListeners();
  }

  Future<void> _savePending() => store.write(_kPending, jsonEncode(_pending));

  void _setOnline(bool value) {
    if (online != value) {
      online = value;
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}

String? _nonEmpty(String s) => s.isEmpty ? null : s;
