import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../app_state.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'entry_screen.dart';
import 'scan_screen.dart';
import 'shift_screen.dart';
import 'signup_screen.dart';

/// Écran 1 : qui est le client ? (QR code ou numéro de téléphone)
class IdentifyScreen extends StatefulWidget {
  const IdentifyScreen({super.key});

  @override
  State<IdentifyScreen> createState() => _IdentifyScreenState();
}

class _IdentifyScreenState extends State<IdentifyScreen> {
  final _phone = TextEditingController();
  String? _error;
  bool _busy = false;

  Future<void> _find({String? phone, String? qr}) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final customer = await context.read<AppState>().lookup(phone: phone, qr: qr);
      if (!mounted) return;
      _phone.clear();
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntryScreen(customer: customer)));
      _phone.clear(); // le champ est vide pour le client suivant
    } on ApiException catch (e) {
      setState(() => _error = e.code == 'CUSTOMER_NOT_FOUND' ? 'Aucun client avec ce numéro. Inscrivez-le avec « Nouveau client ».' : e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _searchPhone() {
    final phone = normalizeCiPhone(_phone.text);
    if (phone == null) {
      setState(() => _error = 'Numéro invalide : 10 chiffres, ex. 07 08 45 12 12.');
      return;
    }
    _find(phone: phone);
  }

  Future<void> _scan() async {
    final qr = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const ScanScreen()));
    if (qr != null) await _find(qr: qr);
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Scaffold(
      body: Column(
        children: [
          const StationHeader(),
          const _ShiftBanner(),
          if (state.rejected.isNotEmpty) _RejectedBanner(notices: state.rejected, onClose: state.clearRejected),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
              children: [
                Text('Qui est le client\u00a0?', style: display(28)),
                const SizedBox(height: 18),
                SizedBox(
                  height: 120,
                  child: FilledButton(
                    key: const Key('scan'),
                    onPressed: _busy ? null : _scan,
                    style: FilledButton.styleFrom(backgroundColor: Ola.green, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18))),
                    child: const Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.qr_code_scanner_rounded, size: 40, color: Ola.amber),
                        SizedBox(height: 8),
                        Text('Scanner le QR code', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: Colors.white)),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                const Row(children: [
                  Expanded(child: Divider(color: Ola.line)),
                  Padding(padding: EdgeInsets.symmetric(horizontal: 10), child: Text('ou par numéro', style: TextStyle(color: Ola.muted, fontSize: 13))),
                  Expanded(child: Divider(color: Ola.line)),
                ]),
                const SizedBox(height: 14),
                const Text('Numéro de téléphone', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                TextField(
                  key: const Key('phone'),
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, letterSpacing: 1),
                  decoration: const InputDecoration(hintText: '07 08 45 12 12', prefixText: '+225  '),
                  onSubmitted: (_) => _searchPhone(),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, key: const Key('identifyError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
                ],
                const SizedBox(height: 12),
                BigButton(key: const Key('search'), label: 'Rechercher', onPressed: _searchPhone, color: Ola.ink, height: 56, busy: _busy),
                const SizedBox(height: 22),
                if (state.recent.isNotEmpty) ...[
                  const Text('MES DERNIERS PASSAGES', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Ola.muted)),
                  const SizedBox(height: 8),
                  Container(
                    decoration: BoxDecoration(color: Ola.surface, borderRadius: BorderRadius.circular(14)),
                    child: Column(children: [for (final r in state.recent.take(5)) _RecentRow(r)]),
                  ),
                ],
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(20, 0, 20, 16 + MediaQuery.paddingOf(context).bottom),
            child: SizedBox(
              height: 60,
              width: double.infinity,
              child: OutlinedButton.icon(
                key: const Key('newCustomer'),
                onPressed: () async {
                  final customer = await Navigator.of(context).push<CustomerSummary>(MaterialPageRoute(builder: (_) => const SignupScreen()));
                  if (customer != null && context.mounted) {
                    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntryScreen(customer: customer)));
                  }
                },
                icon: const Icon(Icons.add_rounded),
                label: const Text('Nouveau client (30 s)'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: Ola.green,
                  side: const BorderSide(color: Ola.green, width: 2),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  textStyle: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _RecentRow extends StatelessWidget {
  const _RecentRow(this.r);
  final RecentTx r;

  @override
  Widget build(BuildContext context) {
    final time = '${r.at.hour.toString().padLeft(2, '0')}:${r.at.minute.toString().padLeft(2, '0')}';
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Row(children: [
        Expanded(
          child: Text.rich(
            TextSpan(children: [
              TextSpan(text: r.customerName, style: const TextStyle(fontWeight: FontWeight.w700)),
              TextSpan(text: ' · ${r.productName} ${formatXof(r.amountXof)}'),
            ]),
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (r.pending) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.schedule_rounded, size: 16, color: Ola.blue)),
        Text(time, style: const TextStyle(color: Ola.muted, fontFeatures: tabular)),
      ]),
    );
  }
}

class _RejectedBanner extends StatelessWidget {
  const _RejectedBanner({required this.notices, required this.onClose});
  final List<RejectedNotice> notices;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      color: Ola.redSoft,
      padding: const EdgeInsets.fromLTRB(16, 10, 8, 10),
      child: Row(children: [
        const Icon(Icons.error_outline_rounded, color: Ola.red),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            [for (final n in notices) '${n.customerName} ${formatXof(n.amountXof)} : ${n.message}'].join('\n'),
            style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600),
          ),
        ),
        IconButton(onPressed: onClose, tooltip: 'Fermer', icon: const Icon(Icons.close_rounded, color: Ola.red)),
      ]),
    );
  }
}

/// Bandeau du service : l'ouvrir (index de début) ou le fermer (index de fin).
class _ShiftBanner extends StatelessWidget {
  const _ShiftBanner();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final shift = state.shift;
    final open = shift != null;
    final since = open ? '${shift.startedAt.hour.toString().padLeft(2, '0')}:${shift.startedAt.minute.toString().padLeft(2, '0')}' : '';
    final pumps = open ? ({for (final n in shift.nozzles) n.pumpNumber}.toList()..sort()).join(', ') : '';
    return Material(
      color: open ? Ola.greenSoft : Ola.amberSoft,
      child: InkWell(
        key: Key(open ? 'shiftClose' : 'shiftOpen'),
        onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => open ? const ShiftCloseScreen() : const ShiftOpenScreen())),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: Row(children: [
            Icon(open ? Icons.local_gas_station_rounded : Icons.play_circle_outline_rounded, color: open ? Ola.green : const Color(0xFF9A6A00)),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                open ? 'Service ouvert depuis $since · pompe(s) $pumps' : 'Service non ouvert : relevez les compteurs',
                style: TextStyle(fontWeight: FontWeight.w700, color: open ? Ola.green : const Color(0xFF6B4A00)),
              ),
            ),
            Text(open ? 'Fermer' : 'Ouvrir', style: TextStyle(fontWeight: FontWeight.w800, decoration: TextDecoration.underline, color: open ? Ola.green : const Color(0xFF6B4A00))),
          ]),
        ),
      ),
    );
  }
}
