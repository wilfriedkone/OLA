import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'app_state.dart';
import 'format.dart';
import 'models.dart';
import 'theme.dart';

/// Bouton d'action principal : 64 px, plein, en bas d'écran.
class BigButton extends StatelessWidget {
  const BigButton({super.key, required this.label, required this.onPressed, this.color = Ola.brand, this.textColor = Colors.white, this.height = 64, this.busy = false});
  final String label;
  final VoidCallback? onPressed;
  final Color color;
  final Color textColor;
  final double height;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      width: double.infinity,
      child: FilledButton(
        onPressed: busy ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: color,
          foregroundColor: textColor,
          disabledBackgroundColor: color.withValues(alpha: 0.35),
          disabledForegroundColor: textColor.withValues(alpha: 0.8),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          textStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
        ),
        child: busy ? SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 3, color: textColor)) : Text(label),
      ),
    );
  }
}

/// Bandeau vert : station, pompiste, état du réseau.
class StationHeader extends StatelessWidget {
  const StationHeader({super.key, this.title, this.onBack});
  final String? title;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Container(
      color: Ola.brand,
      padding: EdgeInsets.fromLTRB(onBack != null ? 8 : 20, MediaQuery.paddingOf(context).top + 12, 12, 12),
      child: Row(
        children: [
          if (onBack != null)
            IconButton(
              onPressed: onBack,
              tooltip: 'Retour',
              icon: const Icon(Icons.arrow_back_rounded, color: Colors.white),
              style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: 0.14), minimumSize: const Size(48, 48)),
            ),
          if (onBack != null) const SizedBox(width: 10),
          Expanded(
            child: title != null
                ? Text(title!, style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w700))
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(state.staff?.stationName ?? 'OLA CLUB', style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 12)),
                      Text(state.staff?.firstName ?? '', style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w700)),
                    ],
                  ),
          ),
          const NetworkBadge(),
        ],
      ),
    );
  }
}

class NetworkBadge extends StatelessWidget {
  const NetworkBadge({super.key});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final pending = state.pendingCount;
    final offline = !state.online || pending > 0;
    final label = !state.online ? 'Hors ligne${pending > 0 ? ' · $pending' : ''}' : pending > 0 ? 'Envoi · $pending' : 'En ligne';
    return Semantics(
      button: true,
      label: '$label. Appuyer pour envoyer maintenant.',
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: () => state.syncPending(),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
          decoration: BoxDecoration(color: offline ? Ola.infoSoft : Ola.successSoft, borderRadius: BorderRadius.circular(999)),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(state.online ? Icons.wifi_rounded : Icons.wifi_off_rounded, size: 14, color: offline ? Ola.info : Ola.success),
              const SizedBox(width: 6),
              Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: offline ? Ola.info : Ola.success)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Carte client (fond ambre clair).
class CustomerCard extends StatelessWidget {
  const CustomerCard({super.key, required this.customer, this.onGift});
  final CustomerSummary customer;

  /// Affiche un bouton « Cadeau » sous le solde quand le client peut retirer un cadeau.
  final VoidCallback? onGift;

  @override
  Widget build(BuildContext context) {
    final tier = customer.tier;
    final colors = Ola.tierColors[tier];
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(color: Ola.accentSoft, borderRadius: BorderRadius.circular(14)),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  Flexible(child: Text(customer.displayName, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
                  if (tier != null && colors != null) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: colors.$1, borderRadius: BorderRadius.circular(999)),
                      child: Text(tier.toUpperCase(), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: colors.$2)),
                    ),
                  ],
                ]),
                const SizedBox(height: 2),
                Text(
                  [if (customer.vehicleType != null) vehicleLabel(customer.vehicleType!), customer.maskedPhone].join(' · '),
                  style: const TextStyle(fontSize: 13, color: Ola.muted),
                ),
              ],
            ),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
            Text(
              customer.pointsBalance != null ? '${groupThousands(customer.pointsBalance!)} pts' : 'Hors ligne',
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, fontFeatures: tabular),
            ),
            if (onGift != null) ...[
              const SizedBox(height: 4),
              Material(
                color: Ola.accent,
                borderRadius: BorderRadius.circular(999),
                child: InkWell(
                  key: const Key('giveReward'),
                  borderRadius: BorderRadius.circular(999),
                  onTap: onGift,
                  child: const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.card_giftcard_rounded, size: 16, color: Ola.ink),
                      SizedBox(width: 4),
                      Text('Remettre un cadeau', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Ola.ink)),
                    ]),
                  ),
                ),
              ),
            ],
          ]),
        ],
      ),
    );
  }
}

const vehicleLabels = {'MOTO': 'Moto', 'CAR': 'Voiture', 'TAXI': 'Taxi', 'MINIBUS': 'Gbaka', 'TRUCK': 'Camion', 'OTHER': 'Autre'};
String vehicleLabel(String type) => vehicleLabels[type] ?? type;

/// Clavier numérique : chiffres, une touche spéciale à gauche, effacer à droite.
class NumberPad extends StatelessWidget {
  const NumberPad({super.key, required this.onDigit, required this.onBackspace, this.leftKey, this.keyHeight = 56, this.keyColor = Ola.surface});
  final void Function(String digits) onDigit;
  final VoidCallback onBackspace;
  final Widget? leftKey;
  final double keyHeight;
  final Color keyColor;

  Widget _key(String label, {VoidCallback? onTap, Widget? child, Color? color, String? semantics, Key? key}) {
    return Expanded(
      key: key,
      child: Padding(
        padding: const EdgeInsets.all(4),
        child: Semantics(
          button: true,
          label: semantics ?? label,
          excludeSemantics: true,
          child: Material(
            color: color ?? keyColor,
            borderRadius: BorderRadius.circular(14),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: onTap,
              child: SizedBox(
                height: keyHeight,
                child: Center(child: child ?? Text(label, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w600, color: Ola.ink))),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    Widget row(List<String> digits) => Row(children: [for (final d in digits) _key(d, key: Key('key-$d'), onTap: () => onDigit(d))]);
    return Column(
      children: [
        row(['1', '2', '3']),
        row(['4', '5', '6']),
        row(['7', '8', '9']),
        Row(children: [
          leftKey != null ? Expanded(child: Padding(padding: const EdgeInsets.all(4), child: SizedBox(height: keyHeight, child: leftKey))) : _key('', color: Colors.transparent),
          _key('0', key: const Key('key-0'), onTap: () => onDigit('0')),
          _key('', onTap: onBackspace, color: Ola.keySoft, semantics: 'Effacer', child: const Icon(Icons.backspace_outlined, size: 26, color: Ola.ink)),
        ]),
      ],
    );
  }
}

/// Choix sélectionnable (produit, véhicule, paiement).
class ChoiceTile extends StatelessWidget {
  const ChoiceTile({super.key, required this.label, required this.selected, required this.onTap, this.height = 52});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: selected ? Ola.brandSoft : Ola.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: selected ? Ola.brand : Ola.line, width: 2),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: SizedBox(
            height: height,
            child: Center(
              child: Text(label,
                  style: TextStyle(fontSize: 16, fontWeight: selected ? FontWeight.w800 : FontWeight.w600, color: selected ? Ola.brand : Ola.ink)),
            ),
          ),
        ),
      ),
    );
  }
}

Future<void> showMessage(BuildContext context, String title, String message) {
  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(message, style: const TextStyle(fontSize: 16)),
      actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
    ),
  );
}
