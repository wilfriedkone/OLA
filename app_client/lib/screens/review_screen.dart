import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../client_state.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

const _tags = {'accueil': 'Accueil', 'rapidite': 'Rapidité', 'proprete': 'Propreté', 'prix': 'Prix', 'boutique': 'Boutique', 'autre': 'Autre'};
const _ratingWords = ['', 'Très mauvais', 'Mauvais', 'Moyen', 'Bien', 'Excellent'];

/// Noter un passage : note du pompiste, étiquettes, commentaire. L'avis reste privé.
class ReviewScreen extends StatefulWidget {
  const ReviewScreen({super.key, required this.passage});
  final Passage passage;

  @override
  State<ReviewScreen> createState() => _ReviewScreenState();
}

class _ReviewScreenState extends State<ReviewScreen> {
  int _rating = 0;
  final Set<String> _selected = {};
  final _comment = TextEditingController();
  String? _error;
  bool _busy = false;

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await context.read<ClientState>().sendReview(transactionId: widget.passage.id, rating: _rating, tags: _selected.toList(), comment: _comment.text);
      messenger.showSnackBar(const SnackBar(content: Text('Merci ! Votre avis a été transmis au gérant.')));
      navigator.pop();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } on NetworkException {
      setState(() => _error = 'Pas de connexion internet. Réessayez.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.passage;
    return Scaffold(
      backgroundColor: Ola.surface,
      appBar: AppBar(title: const Text('Votre avis'), backgroundColor: Ola.surface),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Row(children: [
            CircleAvatar(
              radius: 28,
              backgroundColor: Ola.greenSoft,
              child: Text(t.attendantFirstName.characters.first, style: display(22, color: Ola.green)),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Comment ${t.attendantFirstName} vous a servi\u00a0?', style: display(21)),
                const SizedBox(height: 2),
                Text('${formatDateTime(t.occurredAt)} · ${t.productName} ${formatXof(t.amountXof)}', style: const TextStyle(color: Ola.muted)),
              ]),
            ),
          ]),
          const SizedBox(height: 22),
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            for (var i = 1; i <= 5; i++)
              Semantics(
                button: true,
                selected: _rating == i,
                label: '$i étoile${i > 1 ? 's' : ''}',
                excludeSemantics: true,
                child: InkWell(
                  key: Key('star-$i'),
                  onTap: () => setState(() => _rating = i),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    width: 58,
                    height: 58,
                    decoration: BoxDecoration(
                      color: i <= _rating ? Ola.amberSoft : Ola.ground,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: i == _rating ? const Color(0xFFC98700) : Colors.transparent, width: 2),
                    ),
                    child: Icon(i <= _rating ? Icons.star_rounded : Icons.star_outline_rounded, size: 34, color: i <= _rating ? Ola.amber : Ola.muted),
                  ),
                ),
              ),
          ]),
          const SizedBox(height: 8),
          Center(child: Text(_ratingWords[_rating], style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
          const SizedBox(height: 18),
          const Text("Qu'est-ce qui vous a plu ou déplu\u00a0?", style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final e in _tags.entries)
              FilterChip(
                key: Key('tag-${e.key}'),
                label: Text(e.value),
                selected: _selected.contains(e.key),
                showCheckmark: false,
                selectedColor: Ola.greenSoft,
                side: BorderSide(color: _selected.contains(e.key) ? Ola.green : Ola.line, width: 2),
                labelStyle: TextStyle(fontWeight: FontWeight.w700, color: _selected.contains(e.key) ? Ola.green : Ola.ink),
                onSelected: (on) => setState(() => on ? _selected.add(e.key) : _selected.remove(e.key)),
              ),
          ]),
          const SizedBox(height: 18),
          const Text('Un commentaire\u00a0? (facultatif)', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          const SizedBox(height: 8),
          TextField(key: const Key('comment'), controller: _comment, maxLines: 4, maxLength: 500, decoration: const InputDecoration(hintText: 'Racontez-nous')),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Ola.ground, borderRadius: BorderRadius.circular(14)),
            child: const Row(children: [
              Icon(Icons.lock_outline_rounded, size: 18, color: Ola.muted),
              SizedBox(width: 10),
              Expanded(child: Text("Votre avis est privé : seul le gérant de la station le lit. Il n'est jamais publié.", style: TextStyle(color: Ola.muted, fontSize: 13))),
            ]),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(_error!, key: const Key('reviewError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
          ],
          const SizedBox(height: 18),
          BigButton(key: const Key('sendReview'), label: 'Envoyer mon avis', busy: _busy, onPressed: _rating == 0 ? null : _send),
        ],
      ),
    );
  }
}
