import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../client_state.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'review_screen.dart';

/// Écran principal avec 4 onglets : Ma carte, Historique, Cadeaux, Offres.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<ClientState>();
    final tabs = [
      _CardTab(onOpenOffers: () => setState(() => _tab = 3), onOpenRewards: () => setState(() => _tab = 2)),
      const _HistoryTab(),
      const _RewardsTab(),
      const _OffersTab(),
    ];
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: () => state.refresh().catchError((_) {}),
          child: tabs[_tab],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        backgroundColor: Ola.surface,
        indicatorColor: Ola.brandSoft,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.credit_card_rounded), label: 'Ma carte'),
          NavigationDestination(icon: Icon(Icons.history_rounded), label: 'Historique'),
          NavigationDestination(icon: Icon(Icons.card_giftcard_rounded), label: 'Cadeaux'),
          NavigationDestination(icon: Icon(Icons.campaign_rounded), label: 'Offres'),
        ],
      ),
    );
  }
}

class _CardTab extends StatelessWidget {
  const _CardTab({required this.onOpenOffers, required this.onOpenRewards});
  final VoidCallback onOpenOffers;
  final VoidCallback onOpenRewards;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<ClientState>();
    final p = state.profile!;
    final hour = DateTime.now().hour;
    final next = state.nextReward;
    final ready = state.availableRewards;
    final event = state.announcements.where((a) => a.kind == 'EVENT').firstOrNull;

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
      children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir', style: const TextStyle(color: Ola.muted, fontSize: 15)),
              Text(p.firstName, style: display(28)),
            ]),
          ),
          IconButton(
            tooltip: 'Mon compte',
            onPressed: () => _showAccount(context, state),
            icon: const Icon(Icons.person_outline_rounded),
            style: IconButton.styleFrom(backgroundColor: Ola.surface, minimumSize: const Size(48, 48)),
          ),
        ]),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: Ola.brand, borderRadius: BorderRadius.circular(22)),
          child: Row(children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
              child: QrImageView(
                key: const Key('qr'),
                data: p.qrPayload,
                size: 132,
                padding: EdgeInsets.zero,
                semanticsLabel: 'Mon QR code OLA',
                eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Ola.ink),
                dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Ola.ink),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                TierBadge(p.tier.current),
                const SizedBox(height: 8),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(groupThousands(p.pointsBalance), key: const Key('balance'),
                      style: const TextStyle(color: Colors.white, fontSize: 42, fontWeight: FontWeight.w800, height: 1, fontFeatures: tabular)),
                ),
                const Text('points', style: TextStyle(color: Colors.white, fontSize: 15)),
                const SizedBox(height: 6),
                Text('Montrez ce code au pompiste', style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 12)),
              ]),
            ),
          ]),
        ),
        const SizedBox(height: 14),
        if (ready.isNotEmpty)
          _InfoCard(
            color: Ola.accentSoft,
            icon: Icons.card_giftcard_rounded,
            title: ready.length == 1 ? 'Cadeau disponible : ${ready.first.name}' : '${ready.length} cadeaux disponibles',
            text: 'Demandez-le au pompiste à votre prochain passage, avec votre code secret.',
            onTap: onOpenRewards,
          ),
        if (next != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Ola.surface, borderRadius: BorderRadius.circular(18)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text('Prochain cadeau : ${next.name}', style: const TextStyle(fontWeight: FontWeight.w700))),
                Text('${p.pointsBalance} / ${next.pointsCost}', style: const TextStyle(color: Ola.muted, fontFeatures: tabular)),
              ]),
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: LinearProgressIndicator(
                  value: (p.pointsBalance / next.pointsCost).clamp(0, 1).toDouble(),
                  minHeight: 10,
                  backgroundColor: Ola.ground,
                  color: Ola.accent,
                ),
              ),
              const SizedBox(height: 8),
              Text('Plus que ${next.pointsMissing} points', style: const TextStyle(color: Ola.brand, fontWeight: FontWeight.w700)),
            ]),
          ),
        ],
        if (p.tier.next != null) ...[
          const SizedBox(height: 10),
          Text('Encore ${p.tier.pointsToNext} points en 3 mois pour passer ${p.tier.next}.', style: const TextStyle(color: Ola.muted)),
        ],
        if (event != null) ...[
          const SizedBox(height: 18),
          const SectionLabel('À la station'),
          const SizedBox(height: 8),
          InkWell(
            onTap: onOpenOffers,
            borderRadius: BorderRadius.circular(18),
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: Ola.ink, borderRadius: BorderRadius.circular(18)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _KindChip(event),
                const SizedBox(height: 8),
                Text(event.title, style: display(20, color: Colors.white)),
                if (event.startsAt != null) ...[
                  const SizedBox(height: 4),
                  Text(formatDateTime(event.startsAt!), style: const TextStyle(color: Ola.accent, fontWeight: FontWeight.w700)),
                ],
                const SizedBox(height: 6),
                Text(event.body, style: TextStyle(color: Colors.white.withValues(alpha: 0.9))),
              ]),
            ),
          ),
        ],
      ],
    );
  }

  void _showAccount(BuildContext context, ClientState state) {
    final p = state.profile!;
    showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text([p.firstName, if (p.lastName != null) p.lastName].join(' '), style: display(22)),
            const SizedBox(height: 4),
            Text(formatPhone(p.phone), style: const TextStyle(color: Ola.muted, fontSize: 16)),
            const SizedBox(height: 4),
            Text('${p.visitCount} passage(s) comptés', style: const TextStyle(color: Ola.muted)),
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: () {
                Navigator.pop(ctx);
                state.logout();
              },
              child: const Text('Se déconnecter'),
            ),
          ]),
        ),
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({required this.color, required this.icon, required this.title, required this.text, this.onTap});
  final Color color;
  final IconData icon;
  final String title;
  final String text;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: color,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            Icon(icon, color: Ola.accentText, size: 28),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 2),
                Text(text, style: const TextStyle(fontSize: 13)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class _HistoryTab extends StatelessWidget {
  const _HistoryTab();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<ClientState>();
    final items = state.passages;
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
      children: [
        Text('Mes passages', style: display(26)),
        const SizedBox(height: 12),
        if (items.isEmpty)
          const EmptyState(
            icon: Icons.local_gas_station_rounded,
            title: 'Aucun passage pour le moment',
            text: 'À votre prochain passage, montrez votre QR code au pompiste : il apparaîtra ici avec vos points.',
          ),
        for (final t in items) _PassageTile(t),
      ],
    );
  }
}

class _PassageTile extends StatelessWidget {
  const _PassageTile(this.t);
  final Passage t;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: Ola.surface, borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(
            child: Text('${t.productName} · ${formatXof(t.amountXof)}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          ),
          Text('+${t.pointsAwarded} pts', style: const TextStyle(color: Ola.brand, fontWeight: FontWeight.w800, fontFeatures: tabular)),
        ]),
        const SizedBox(height: 4),
        Text(
          [formatDateTime(t.occurredAt), if (t.liters != null) formatLiters((t.liters! * 100).round()), 'servi par ${t.attendantFirstName}'].join(' · '),
          style: const TextStyle(color: Ola.muted, fontSize: 13),
        ),
        if (t.canReview) ...[
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: Key('review-${t.id}'),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ReviewScreen(passage: t))),
              icon: const Icon(Icons.star_outline_rounded),
              label: Text('Noter ${t.attendantFirstName}'),
              style: OutlinedButton.styleFrom(foregroundColor: Ola.brand, side: const BorderSide(color: Ola.brand, width: 1.5)),
            ),
          ),
        ],
      ]),
    );
  }
}

class _RewardsTab extends StatelessWidget {
  const _RewardsTab();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<ClientState>();
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
      children: [
        Text('Mes cadeaux', style: display(26)),
        const SizedBox(height: 6),
        Text('Vous avez ${groupThousands(state.profile!.pointsBalance)} points. Pour retirer un cadeau, demandez-le au pompiste et validez avec votre code secret.',
            style: const TextStyle(color: Ola.muted)),
        const SizedBox(height: 14),
        if (state.rewards.isEmpty)
          const EmptyState(icon: Icons.card_giftcard_rounded, title: 'Pas encore de cadeaux', text: 'La station ajoutera bientôt des cadeaux à gagner.'),
        for (final r in state.rewards)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: r.available ? Ola.accentSoft : Ola.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: r.available ? Ola.accent : Ola.surface, width: 2),
            ),
            child: Row(children: [
              Icon(r.available ? Icons.card_giftcard_rounded : Icons.lock_outline_rounded, color: r.available ? Ola.accentText : Ola.muted),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(r.name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                  const SizedBox(height: 2),
                  Text(
                    r.available
                        ? 'Disponible : demandez-le au pompiste'
                        : r.tierRequired != null
                            ? 'Réservé à un niveau supérieur'
                            : 'Encore ${r.pointsMissing} points',
                    style: TextStyle(color: r.available ? Ola.brand : Ola.muted, fontWeight: FontWeight.w600),
                  ),
                ]),
              ),
              Text('${r.pointsCost} pts', style: const TextStyle(fontWeight: FontWeight.w800, fontFeatures: tabular)),
            ]),
          ),
      ],
    );
  }
}

class _OffersTab extends StatelessWidget {
  const _OffersTab();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<ClientState>();
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
      children: [
        Text('Offres et événements', style: display(26)),
        const SizedBox(height: 14),
        if (state.announcements.isEmpty)
          const EmptyState(icon: Icons.campaign_rounded, title: 'Rien pour le moment', text: 'Les offres et les invitations de la station apparaîtront ici.'),
        for (final a in state.announcements)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: a.kind == 'EVENT' ? Ola.ink : Ola.surface, borderRadius: BorderRadius.circular(18)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _KindChip(a),
              const SizedBox(height: 8),
              Text(a.title, style: display(20, color: a.kind == 'EVENT' ? Colors.white : Ola.ink)),
              if (a.startsAt != null) ...[
                const SizedBox(height: 4),
                Text(formatDateTime(a.startsAt!), style: TextStyle(color: a.kind == 'EVENT' ? Ola.accent : Ola.accentText, fontWeight: FontWeight.w700)),
              ],
              const SizedBox(height: 6),
              Text(a.body, style: TextStyle(color: a.kind == 'EVENT' ? Colors.white.withValues(alpha: 0.9) : Ola.ink)),
              if (a.location != null) ...[
                const SizedBox(height: 6),
                Text(a.location!, style: TextStyle(color: a.kind == 'EVENT' ? Colors.white70 : Ola.muted, fontSize: 13)),
              ],
              if (a.conditions != null) ...[
                const SizedBox(height: 4),
                Text(a.conditions!, style: TextStyle(color: a.kind == 'EVENT' ? Colors.white70 : Ola.muted, fontSize: 13)),
              ],
              if (a.claimed) ...[
                const SizedBox(height: 8),
                Text('Cadeau déjà reçu ✓', style: TextStyle(color: a.kind == 'EVENT' ? Ola.accent : Ola.accentText, fontWeight: FontWeight.w700)),
              ],
            ]),
          ),
      ],
    );
  }
}

class _KindChip extends StatelessWidget {
  const _KindChip(this.a);
  final Announcement a;

  @override
  Widget build(BuildContext context) {
    final label = switch (a.kind) { 'EVENT' => 'ÉVÉNEMENT', 'OFFER' => 'OFFRE', _ => 'INFO' };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(color: Ola.accent, borderRadius: BorderRadius.circular(999)),
      child: Text(a.hasClaimableGift ? '$label · CADEAU' : label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Ola.ink)),
    );
  }
}
