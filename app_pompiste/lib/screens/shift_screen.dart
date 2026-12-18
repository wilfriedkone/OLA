import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../app_state.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

/// Lit un index saisi au clavier : « 128 453,34 » ou « 128453.34 » → 128453.34.
double? parseIndex(String raw) {
  final cleaned = raw.replaceAll(RegExp(r'[\s\u00a0]'), '').replaceAll(',', '.');
  if (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(cleaned)) return null;
  return double.parse(cleaned);
}

String formatIndex(double v) {
  final whole = v.truncate();
  final cents = ((v - whole) * 100).round().toString().padLeft(2, '0');
  return '${groupThousands(whole)},$cents';
}

/// Champ d'index d'un pistolet, avec photo facultative du compteur.
class _IndexField extends StatefulWidget {
  const _IndexField({super.key, required this.label, required this.controller, required this.onPhoto, this.hint, this.photoTaken = false});
  final String label;
  final TextEditingController controller;
  final String? hint;
  final bool photoTaken;
  final Future<void> Function() onPhoto;

  @override
  State<_IndexField> createState() => _IndexFieldState();
}

class _IndexFieldState extends State<_IndexField> {
  bool _busy = false;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(widget.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
        if (widget.hint != null) Text(widget.hint!, style: const TextStyle(color: Ola.muted, fontSize: 13)),
        const SizedBox(height: 6),
        Row(children: [
          Expanded(
            child: TextField(
              key: Key('index-${widget.label}'),
              controller: widget.controller,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, fontFeatures: tabular),
              decoration: const InputDecoration(hintText: 'ex. 128 453,34', suffixText: 'L'),
            ),
          ),
          const SizedBox(width: 8),
          SizedBox(
            height: 60,
            width: 60,
            child: IconButton(
              tooltip: widget.photoTaken ? 'Photo prise' : 'Photographier le compteur',
              onPressed: _busy
                  ? null
                  : () async {
                      setState(() => _busy = true);
                      await widget.onPhoto();
                      if (mounted) setState(() => _busy = false);
                    },
              style: IconButton.styleFrom(
                backgroundColor: widget.photoTaken ? Ola.brandSoft : Ola.surface,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: widget.photoTaken ? Ola.brand : Ola.line, width: 2)),
              ),
              icon: _busy
                  ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                  : Icon(widget.photoTaken ? Icons.check_circle_rounded : Icons.photo_camera_outlined, color: widget.photoTaken ? Ola.brand : Ola.ink),
            ),
          ),
        ]),
      ]),
    );
  }
}

/// Logique commune : index saisis, photos envoyées, erreurs.
mixin _ReadingsForm<T extends StatefulWidget> on State<T> {
  final Map<String, TextEditingController> controllers = {};
  final Map<String, String> photos = {};
  String? error;
  bool busy = false;

  TextEditingController controllerFor(String nozzleId) => controllers.putIfAbsent(nozzleId, TextEditingController.new);

  Future<void> takePhoto(String nozzleId) async {
    final api = context.read<AppState>().api;
    try {
      final picked = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1600, imageQuality: 70);
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      final mime = picked.mimeType ?? (picked.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
      final url = await api.uploadPhoto(bytes, picked.name, mime);
      setState(() => photos[nozzleId] = url);
    } on NetworkException {
      setState(() => error = "Pas de réseau : la photo n'a pas été envoyée. Vous pouvez continuer sans photo.");
    } on ApiException catch (e) {
      setState(() => error = e.message);
    } catch (_) {
      setState(() => error = "La caméra n'est pas disponible. Vous pouvez continuer sans photo.");
    }
  }

  /// Index valides pour ces pistolets, ou null (avec un message) si un champ est vide ou mal écrit.
  List<ReadingInput>? readingsFor(List<({String id, String label})> nozzles) {
    final out = <ReadingInput>[];
    for (final n in nozzles) {
      final v = parseIndex(controllerFor(n.id).text);
      if (v == null) {
        setState(() => error = 'Index de ${n.label} manquant ou mal écrit (ex. 128 453,34).');
        return null;
      }
      out.add(ReadingInput(nozzleId: n.id, valueLiters: v, photoUrl: photos[n.id]));
    }
    return out;
  }

  @override
  void dispose() {
    for (final c in controllers.values) {
      c.dispose();
    }
    super.dispose();
  }
}

/// Ouvrir son service : choisir ses pompes et relever l'index de chaque pistolet.
class ShiftOpenScreen extends StatefulWidget {
  const ShiftOpenScreen({super.key});

  @override
  State<ShiftOpenScreen> createState() => _ShiftOpenScreenState();
}

class _ShiftOpenScreenState extends State<ShiftOpenScreen> with _ReadingsForm {
  final Set<int> _pumps = {};

  Future<void> _submit(List<NozzleInfo> nozzles) async {
    final chosen = nozzles.where((n) => _pumps.contains(n.pumpNumber)).toList();
    if (chosen.isEmpty) {
      setState(() => error = 'Choisissez au moins une pompe.');
      return;
    }
    final readings = readingsFor([for (final n in chosen) (id: n.id, label: n.label)]);
    if (readings == null) return;
    setState(() {
      busy = true;
      error = null;
    });
    final navigator = Navigator.of(context);
    try {
      await context.read<AppState>().openShift(readings);
      navigator.pop();
    } on ApiException catch (e) {
      setState(() => error = e.message);
    } on NetworkException {
      setState(() => error = "Pas de réseau : l'ouverture du service a besoin d'internet. Vous pouvez enregistrer des passages en attendant.");
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final boot = context.watch<AppState>().boot;
    final nozzles = boot?.nozzles ?? const <NozzleInfo>[];
    final pumps = {for (final n in nozzles) n.pumpNumber}.toList()..sort();
    final productName = {for (final p in boot?.products ?? const <Product>[]) p.id: p.name};

    return Scaffold(
      body: Column(children: [
        StationHeader(title: 'Ouvrir mon service', onBack: () => Navigator.of(context).pop()),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            Text('Mes pompes', style: display(24)),
            const SizedBox(height: 4),
            const Text('Choisissez les pompes que vous servez aujourd’hui.', style: TextStyle(color: Ola.muted)),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final p in pumps)
                SizedBox(
                  width: 96,
                  child: ChoiceTile(
                    key: Key('pump-$p'),
                    label: 'Pompe $p',
                    selected: _pumps.contains(p),
                    onTap: () => setState(() => _pumps.contains(p) ? _pumps.remove(p) : _pumps.add(p)),
                  ),
                ),
            ]),
            if (_pumps.isNotEmpty) ...[
              const SizedBox(height: 20),
              Text('Index de début', style: display(22)),
              const SizedBox(height: 4),
              const Text('Recopiez le compteur (totalisateur) de chaque pistolet. La photo est conseillée.', style: TextStyle(color: Ola.muted)),
              const SizedBox(height: 12),
              for (final n in nozzles.where((n) => _pumps.contains(n.pumpNumber)))
                _IndexField(
                  key: ValueKey('open-${n.id}'),
                  label: n.label,
                  hint: productName[n.productId],
                  controller: controllerFor(n.id),
                  photoTaken: photos.containsKey(n.id),
                  onPhoto: () => takePhoto(n.id),
                ),
            ],
            if (error != null) Text(error!, key: const Key('shiftError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
          ]),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, 16 + MediaQuery.paddingOf(context).bottom),
          child: BigButton(key: const Key('openShift'), label: 'Ouvrir mon service', busy: busy, onPressed: () => _submit(nozzles)),
        ),
      ]),
    );
  }
}

/// Fermer son service : index de fin des mêmes pistolets, puis rapprochement.
class ShiftCloseScreen extends StatefulWidget {
  const ShiftCloseScreen({super.key});

  @override
  State<ShiftCloseScreen> createState() => _ShiftCloseScreenState();
}

class _ShiftCloseScreenState extends State<ShiftCloseScreen> with _ReadingsForm {
  Future<void> _submit(ShiftInfo shift) async {
    final readings = readingsFor([for (final n in shift.nozzles) (id: n.nozzleId, label: n.label)]);
    if (readings == null) return;
    setState(() {
      busy = true;
      error = null;
    });
    final navigator = Navigator.of(context);
    try {
      final closed = await context.read<AppState>().closeShift(readings);
      await navigator.pushReplacement(MaterialPageRoute<void>(builder: (_) => ShiftResultScreen(shift: closed)));
    } on ApiException catch (e) {
      setState(() => error = e.message);
    } on NetworkException {
      setState(() => error = "Pas de réseau : la fermeture du service a besoin d'internet. Réessayez dans un instant.");
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final shift = state.shift;
    if (shift == null) return const Scaffold(body: Center(child: Text('Aucun service ouvert.')));
    final started = '${shift.startedAt.hour.toString().padLeft(2, '0')}:${shift.startedAt.minute.toString().padLeft(2, '0')}';

    return Scaffold(
      body: Column(children: [
        StationHeader(title: 'Fermer mon service', onBack: () => Navigator.of(context).pop()),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            Text('Index de fin', style: display(24)),
            const SizedBox(height: 4),
            Text('Service ouvert à $started. Recopiez le compteur de chaque pistolet.', style: const TextStyle(color: Ola.muted)),
            if (state.pendingCount > 0) ...[
              const SizedBox(height: 8),
              Text('${state.pendingCount} passage(s) en attente seront envoyés avant la fermeture.', style: const TextStyle(color: Ola.info, fontWeight: FontWeight.w600)),
            ],
            const SizedBox(height: 14),
            for (final n in shift.nozzles)
              _IndexField(
                key: ValueKey('close-${n.nozzleId}'),
                label: n.label,
                hint: 'Début : ${n.start != null ? formatIndex(n.start!) : '—'} L',
                controller: controllerFor(n.nozzleId),
                photoTaken: photos.containsKey(n.nozzleId),
                onPhoto: () => takePhoto(n.nozzleId),
              ),
            if (error != null) Text(error!, key: const Key('shiftError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
          ]),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, 16 + MediaQuery.paddingOf(context).bottom),
          child: BigButton(key: const Key('closeShift'), label: 'Fermer mon service', busy: busy, onPressed: () => _submit(shift)),
        ),
      ]),
    );
  }
}

/// Bilan du service : par produit, litres pompés et litres enregistrés pour des clients.
class ShiftResultScreen extends StatelessWidget {
  const ShiftResultScreen({super.key, required this.shift});
  final ShiftInfo shift;

  @override
  Widget build(BuildContext context) {
    final gap = shift.reconciliation.any((r) => r.overCaptured);
    return Scaffold(
      backgroundColor: gap ? Ola.red : Ola.brand,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 28, 20, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Icon(gap ? Icons.warning_amber_rounded : Icons.check_circle_rounded, size: 64, color: Colors.white),
            const SizedBox(height: 10),
            Text(gap ? 'Écart à vérifier' : 'Service fermé', key: const Key('shiftResultTitle'), textAlign: TextAlign.center, style: display(30, color: Colors.white)),
            const SizedBox(height: 6),
            Text(
              gap ? 'Plus de litres enregistrés pour des clients que de litres sortis des pompes. Le gérant est prévenu.' : '${shift.transactionCount} passage(s) fidélité pendant ce service.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white.withValues(alpha: 0.92), fontSize: 15),
            ),
            const SizedBox(height: 20),
            for (final r in shift.reconciliation)
              Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Expanded(child: Text(r.productName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800))),
                    if (r.overCaptured)
                      const Text('ÉCART', style: TextStyle(color: Ola.red, fontWeight: FontWeight.w800))
                    else
                      Text('${(r.captureRate * 100).round()} % clients', style: const TextStyle(color: Ola.brand, fontWeight: FontWeight.w800)),
                  ]),
                  const SizedBox(height: 6),
                  _line('Sortis des pompes', formatLiters((r.pumpedLiters * 100).round())),
                  _line('Pour des clients fidélité', formatLiters((r.loyaltyLiters * 100).round()), color: r.overCaptured ? Ola.red : Ola.ink),
                ]),
              ),
            const Spacer(),
            BigButton(key: const Key('shiftDone'), label: 'Terminé', color: Colors.white, textColor: gap ? Ola.red : Ola.brand, onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst)),
          ]),
        ),
      ),
    );
  }

  Widget _line(String label, String value, {Color color = Ola.ink}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(children: [
          Expanded(child: Text(label, style: const TextStyle(color: Ola.muted))),
          Text(value, style: TextStyle(fontWeight: FontWeight.w800, color: color, fontFeatures: tabular)),
        ]),
      );
}
