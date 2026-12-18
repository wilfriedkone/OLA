import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../app_state.dart';
import '../calc.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'success_screen.dart';

/// Écran 3 : le téléphone passe au client, qui vérifie et tape son code secret.
/// Fond ambre pour signaler « c'est au client ».
class PinScreen extends StatefulWidget {
  const PinScreen({super.key, required this.draft, required this.quote});
  final TxDraft draft;
  final LocalQuote quote;

  @override
  State<PinScreen> createState() => _PinScreenState();
}

class _PinScreenState extends State<PinScreen> {
  String _pin = '';
  String? _error;
  bool _busy = false;

  Future<void> _digit(String d) async {
    if (_busy || _pin.length >= 4) return;
    setState(() {
      _pin += d;
      _error = null;
    });
    if (_pin.length == 4) await _submit();
  }

  Future<void> _submit() async {
    setState(() => _busy = true);
    final state = context.read<AppState>();
    final navigator = Navigator.of(context);
    try {
      final outcome = await state.submit(widget.draft, _pin, expectedPoints: widget.quote.points);
      if (!mounted) return;
      await navigator.pushReplacement(MaterialPageRoute<void>(builder: (_) => SuccessScreen(draft: widget.draft, outcome: outcome, quote: widget.quote)));
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == 'PIN_INVALID') {
        setState(() {
          _pin = '';
          _error = e.message;
          _busy = false;
        });
        return;
      }
      setState(() => _busy = false);
      await showMessage(context, e.code == 'PIN_LOCKED' ? 'Compte bloqué' : 'Passage refusé', e.message);
      if (mounted) navigator.popUntil((r) => r.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.draft;
    final q = widget.quote;
    final firstName = d.customer.displayName.split(' ').first;
    return Scaffold(
      backgroundColor: Ola.surface,
      body: Column(
        children: [
          Container(
            color: Ola.accent,
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 16, 20, 16),
            child: Row(children: [
              const Icon(Icons.lock_outline_rounded, size: 28, color: Ola.ink),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d.customer.isOffline ? 'À vous' : 'À vous, $firstName', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  const Text('Vérifiez puis tapez votre code secret', style: TextStyle(fontSize: 13)),
                ]),
              ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: Ola.line, width: 2)),
              child: Column(children: [
                _line('Produit', d.product.name),
                _line('Somme', formatXof(d.amountXof)),
                if (q.centiliters != null) _line('Litres', formatLiters(q.centiliters!)),
                const Divider(color: Ola.ground),
                _line('Vous gagnez', '+${q.points} points', color: Ola.brand),
              ]),
            ),
          ),
          const SizedBox(height: 14),
          Semantics(
            label: '${_pin.length} chiffres sur 4 saisis',
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var i = 0; i < 4; i++)
                Container(
                  margin: const EdgeInsets.symmetric(horizontal: 9),
                  width: 20,
                  height: 20,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: i < _pin.length ? Ola.ink : Colors.transparent,
                    border: Border.all(color: Ola.ink, width: 3),
                  ),
                ),
            ]),
          ),
          SizedBox(
            height: 28,
            child: Center(
              child: _busy
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 3))
                  : Text(_error ?? '', key: const Key('pinError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w700)),
            ),
          ),
          const Spacer(),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: NumberPad(
              keyHeight: 64,
              keyColor: Ola.ground,
              onDigit: _digit,
              onBackspace: () => setState(() => _pin = _pin.isEmpty ? '' : _pin.substring(0, _pin.length - 1)),
              leftKey: Material(
                color: Ola.redSoft,
                borderRadius: BorderRadius.circular(14),
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: _busy ? null : () => Navigator.of(context).pop(),
                  child: const Center(child: Text('Pas bon', style: TextStyle(color: Ola.red, fontWeight: FontWeight.w800, fontSize: 15))),
                ),
              ),
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(20, 10, 20, 14 + MediaQuery.paddingOf(context).bottom),
            child: const Text('Code oublié ? Demandez au gérant de le réinitialiser.', textAlign: TextAlign.center, style: TextStyle(color: Ola.muted, fontSize: 13)),
          ),
        ],
      ),
    );
  }

  Widget _line(String label, String value, {Color color = Ola.ink}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(label, style: const TextStyle(fontSize: 16))),
          Text(value, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: color, fontFeatures: tabular)),
        ]),
      );
}
