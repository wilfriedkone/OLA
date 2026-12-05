import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../app_state.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

/// Remise d'un cadeau : choix du cadeau, puis le client confirme avec son code secret.
/// Nécessite le réseau (sinon deux téléphones pourraient dépenser les mêmes points).
class RedeemScreen extends StatefulWidget {
  const RedeemScreen({super.key, required this.customerId, required this.customerName, required this.rewards, this.balance});
  final String customerId;
  final String customerName;
  final List<RewardInfo> rewards;
  final int? balance;

  @override
  State<RedeemScreen> createState() => _RedeemScreenState();
}

class _RedeemScreenState extends State<RedeemScreen> {
  RewardInfo? _reward;
  String _pin = '';
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.rewards.length == 1) _reward = widget.rewards.first;
  }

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
    final navigator = Navigator.of(context);
    try {
      final result = await context.read<AppState>().api.redeem(customerId: widget.customerId, rewardId: _reward!.id, customerPin: _pin);
      if (!mounted) return;
      await navigator.pushReplacement(MaterialPageRoute<void>(builder: (_) => _RedeemedScreen(result: result, customerName: widget.customerName)));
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
      await showMessage(context, 'Cadeau non remis', e.message);
      if (mounted) navigator.pop();
    } on NetworkException {
      if (!mounted) return;
      setState(() {
        _pin = '';
        _busy = false;
        _error = 'Pas de réseau : la remise d’un cadeau a besoin d’internet. Réessayez dans un instant.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return _reward == null ? _choose() : _confirm(_reward!);
  }

  Widget _choose() {
    return Scaffold(
      body: Column(children: [
        StationHeader(title: 'Remettre un cadeau', onBack: () => Navigator.of(context).pop()),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text('Quel cadeau pour ${widget.customerName} ?', style: display(24)),
              if (widget.balance != null) ...[
                const SizedBox(height: 6),
                Text('Solde : ${groupThousands(widget.balance!)} points', style: const TextStyle(color: Ola.muted, fontSize: 16)),
              ],
              const SizedBox(height: 14),
              for (final r in widget.rewards)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Material(
                    color: Ola.amberSoft,
                    borderRadius: BorderRadius.circular(16),
                    child: InkWell(
                      key: Key('reward-${r.id}'),
                      borderRadius: BorderRadius.circular(16),
                      onTap: () => setState(() => _reward = r),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Row(children: [
                          const Icon(Icons.card_giftcard_rounded, color: Color(0xFF9A6A00), size: 30),
                          const SizedBox(width: 14),
                          Expanded(child: Text(r.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800))),
                          Text('${r.pointsCost} pts', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, fontFeatures: tabular)),
                        ]),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ]),
    );
  }

  Widget _confirm(RewardInfo r) {
    final after = widget.balance == null ? null : widget.balance! - r.pointsCost;
    return Scaffold(
      backgroundColor: Ola.surface,
      body: Column(children: [
        Container(
          color: Ola.amber,
          width: double.infinity,
          padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 16, 20, 16),
          child: const Row(children: [
            Icon(Icons.lock_outline_rounded, size: 28, color: Ola.ink),
            SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('À vous', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                Text('Tapez votre code secret pour recevoir votre cadeau', style: TextStyle(fontSize: 13)),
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
              _line('Cadeau', r.name),
              _line('Points retirés', '-${r.pointsCost}', color: Ola.red),
              if (after != null) _line('Solde après', '${groupThousands(after)} pts'),
            ]),
          ),
        ),
        const SizedBox(height: 14),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          for (var i = 0; i < 4; i++)
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 9),
              width: 20,
              height: 20,
              decoration: BoxDecoration(shape: BoxShape.circle, color: i < _pin.length ? Ola.ink : Colors.transparent, border: Border.all(color: Ola.ink, width: 3)),
            ),
        ]),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
          child: SizedBox(
            height: 40,
            child: Center(
              child: _busy
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 3))
                  : Text(_error ?? '', key: const Key('redeemError'), textAlign: TextAlign.center, style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w700)),
            ),
          ),
        ),
        const Spacer(),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.paddingOf(context).bottom),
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
                child: const Center(child: Text('Annuler', style: TextStyle(color: Ola.red, fontWeight: FontWeight.w800, fontSize: 15))),
              ),
            ),
          ),
        ),
      ]),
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

class _RedeemedScreen extends StatelessWidget {
  const _RedeemedScreen({required this.result, required this.customerName});
  final RedemptionResult result;
  final String customerName;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Ola.green,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 32, 24, 16),
          child: Column(children: [
            Container(
              width: 96,
              height: 96,
              decoration: const BoxDecoration(color: Ola.amber, shape: BoxShape.circle),
              child: const Icon(Icons.card_giftcard_rounded, size: 52, color: Ola.ink),
            ),
            const SizedBox(height: 18),
            Text('Cadeau remis', key: const Key('redeemedTitle'), style: display(32, color: Colors.white)),
            const SizedBox(height: 8),
            Text('$customerName · ${result.rewardName}', textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: 0.92), fontSize: 16)),
            const SizedBox(height: 22),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
              child: Column(children: [
                Row(children: [
                  const Expanded(child: Text('Points utilisés', style: TextStyle(color: Ola.muted, fontSize: 15))),
                  Text('-${result.pointsSpent}', style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: Ola.ink, fontFeatures: tabular)),
                ]),
                const SizedBox(height: 6),
                Row(children: [
                  const Expanded(child: Text('Nouveau solde', style: TextStyle(color: Ola.muted, fontSize: 15))),
                  Text('${groupThousands(result.newBalance)} pts', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, fontFeatures: tabular)),
                ]),
                const SizedBox(height: 12),
                const Text('Donnez le cadeau au client maintenant.', style: TextStyle(color: Ola.green, fontWeight: FontWeight.w700)),
              ]),
            ),
            const Spacer(),
            BigButton(
              key: const Key('redeemDone'),
              label: 'Client suivant',
              color: Colors.white,
              textColor: Ola.green,
              onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst),
            ),
          ]),
        ),
      ),
    );
  }
}
