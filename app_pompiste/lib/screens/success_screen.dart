import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../calc.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'redeem_screen.dart';

/// Écran 4 : passage enregistré (ou gardé dans le téléphone si le réseau est coupé).
class SuccessScreen extends StatelessWidget {
  const SuccessScreen({super.key, required this.draft, required this.outcome, required this.quote});
  final TxDraft draft;
  final SubmitOutcome outcome;
  final LocalQuote quote;

  @override
  Widget build(BuildContext context) {
    final validated = outcome is Validated ? (outcome as Validated).result : null;
    final queued = outcome is Queued;
    final liters = validated?.liters != null ? formatLiters((validated!.liters! * 100).round()) : (quote.centiliters != null ? formatLiters(quote.centiliters!) : null);
    final points = validated?.pointsAwarded ?? quote.points;
    final summary = [draft.customer.displayName, '${draft.product.name} ${formatXof(draft.amountXof)}', ?liters].join(' · ');

    return Scaffold(
      backgroundColor: queued ? Ola.blue : Ola.green,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 32, 24, 16),
          child: Column(
            children: [
              Container(
                width: 96,
                height: 96,
                decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                child: Icon(queued ? Icons.schedule_rounded : Icons.check_rounded, size: 56, color: queued ? Ola.blue : Ola.green),
              ),
              const SizedBox(height: 18),
              Text(queued ? 'Passage gardé' : 'Passage enregistré', key: const Key('successTitle'), textAlign: TextAlign.center, style: display(32, color: Colors.white)),
              const SizedBox(height: 8),
              Text(summary, textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: 0.92), fontSize: 16)),
              const SizedBox(height: 22),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                child: Column(children: [
                  Row(children: [
                    Expanded(child: Text(queued ? 'Points prévus' : 'Points gagnés', style: const TextStyle(color: Ola.muted, fontSize: 15))),
                    Text('+$points', key: const Key('successPoints'), style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800, color: Ola.green, fontFeatures: tabular)),
                  ]),
                  const SizedBox(height: 6),
                  if (validated != null)
                    Row(children: [
                      const Expanded(child: Text('Nouveau solde', style: TextStyle(color: Ola.muted, fontSize: 15))),
                      Text('${groupThousands(validated.newBalance)} pts', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, fontFeatures: tabular)),
                    ]),
                  if (queued)
                    const Text(
                      "Pas de réseau : le passage est gardé dans le téléphone et sera envoyé automatiquement. Le code du client sera vérifié à l'envoi.",
                      style: TextStyle(color: Ola.blue, fontWeight: FontWeight.w600),
                    ),
                  if (validated?.tierUp != null) ...[
                    const SizedBox(height: 12),
                    _Highlight(icon: Icons.workspace_premium_rounded, text: 'Nouveau niveau : ${validated!.tierUp} ! Félicitez le client.'),
                  ],
                  for (final r in validated?.unlockedRewards ?? const <RewardInfo>[]) ...[
                    const SizedBox(height: 12),
                    _Highlight(icon: Icons.card_giftcard_rounded, text: 'Cadeau disponible : ${r.name} (${r.pointsCost} pts). Proposez-le au client.'),
                  ],
                  if (validated != null && validated.unlockedRewards.isNotEmpty && draft.customer.id != null) ...[
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      height: 52,
                      child: FilledButton.icon(
                        key: const Key('giveUnlocked'),
                        onPressed: () => Navigator.of(context).pushReplacement(MaterialPageRoute<void>(
                          builder: (_) => RedeemScreen(
                            customerId: draft.customer.id!,
                            customerName: draft.customer.displayName,
                            rewards: validated.unlockedRewards,
                            balance: validated.newBalance,
                          ),
                        )),
                        icon: const Icon(Icons.card_giftcard_rounded),
                        label: const Text('Remettre maintenant'),
                        style: FilledButton.styleFrom(
                          backgroundColor: Ola.amber,
                          foregroundColor: Ola.ink,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                  ],
                ]),
              ),
              const Spacer(),
              BigButton(
                key: const Key('nextCustomer'),
                label: 'Client suivant',
                color: Colors.white,
                textColor: queued ? Ola.blue : Ola.green,
                onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Highlight extends StatelessWidget {
  const _Highlight({required this.icon, required this.text});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(color: Ola.amberSoft, borderRadius: BorderRadius.circular(14)),
      child: Row(children: [
        Icon(icon, color: const Color(0xFF9A6A00)),
        const SizedBox(width: 12),
        Expanded(child: Text(text, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600))),
      ]),
    );
  }
}
