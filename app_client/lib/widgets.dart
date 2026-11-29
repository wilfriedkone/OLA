import 'package:material_ui/material_ui.dart';

import 'theme.dart';

class BigButton extends StatelessWidget {
  const BigButton({super.key, required this.label, required this.onPressed, this.busy = false, this.color = Ola.green});
  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 58,
      width: double.infinity,
      child: FilledButton(
        onPressed: busy ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: color,
          disabledBackgroundColor: color.withValues(alpha: 0.4),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          textStyle: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
        ),
        child: busy ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 3, color: Colors.white)) : Text(label),
      ),
    );
  }
}

class TierBadge extends StatelessWidget {
  const TierBadge(this.tier, {super.key});
  final String? tier;

  @override
  Widget build(BuildContext context) {
    final colors = Ola.tierColors[tier] ?? Ola.tierColors['Bronze']!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(color: colors.$1, borderRadius: BorderRadius.circular(999)),
      child: Text((tier ?? 'Bronze').toUpperCase(), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: colors.$2)),
    );
  }
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) =>
      Text(text.toUpperCase(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Ola.muted));
}

/// Message quand une liste est vide : dit ce qui apparaîtra et comment.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, required this.text});
  final IconData icon;
  final String title;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 48),
      child: Column(children: [
        Icon(icon, size: 48, color: Ola.muted),
        const SizedBox(height: 12),
        Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        Text(text, textAlign: TextAlign.center, style: const TextStyle(color: Ola.muted)),
      ]),
    );
  }
}

const vehicleLabels = {'MOTO': 'Moto', 'CAR': 'Voiture', 'TAXI': 'Taxi', 'MINIBUS': 'Gbaka', 'TRUCK': 'Camion', 'OTHER': 'Autre'};

const _days = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const _months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/// « sam. 6 déc. · 20:00 »
String formatDateTime(DateTime d) =>
    '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]} · ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
