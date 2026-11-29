import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../client_state.dart';
import '../format.dart';
import '../theme.dart';
import '../widgets.dart';
import 'register_screen.dart';

/// Connexion ou inscription : numéro de téléphone, puis code reçu par SMS.
class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  String? _e164;
  String? _error;
  bool _busy = false;

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } on NetworkException {
      setState(() => _error = 'Pas de connexion internet. Réessayez dans un instant.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _sendCode() {
    final phone = normalizeCiPhone(_phone.text);
    if (phone == null) {
      setState(() => _error = 'Numéro invalide : 10 chiffres, ex. 07 08 45 12 12.');
      return;
    }
    _run(() async {
      await context.read<ClientState>().api.requestOtp(phone);
      setState(() => _e164 = phone);
    });
  }

  void _verify() {
    final code = _code.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _error = 'Le code contient 6 chiffres.');
      return;
    }
    final navigator = Navigator.of(context);
    _run(() async {
      final registrationToken = await context.read<ClientState>().verifyOtp(_e164!, code);
      if (registrationToken != null) {
        await navigator.push(MaterialPageRoute<void>(builder: (_) => RegisterScreen(registrationToken: registrationToken)));
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final codeStep = _e164 != null;
    return Scaffold(
      backgroundColor: Ola.green,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(14)),
                      child: const Icon(Icons.water_drop_rounded, color: Ola.amber, size: 28),
                    ),
                    const SizedBox(width: 12),
                    Flexible(child: Text('OLA STATION', overflow: TextOverflow.ellipsis, style: display(28, color: Colors.white))),
                  ]),
                  const SizedBox(height: 18),
                  Text('Gagnez des points à chaque passage', style: display(26, color: Colors.white)),
                  const SizedBox(height: 8),
                  Text('Carburant, boutique, lavage : vos points se transforment en cadeaux.',
                      style: TextStyle(color: Colors.white.withValues(alpha: 0.88), fontSize: 16)),
                  const SizedBox(height: 26),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(color: Ola.surface, borderRadius: BorderRadius.circular(20)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (!codeStep) ...[
                          const Text('Votre numéro de téléphone', style: TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 6),
                          TextField(
                            key: const Key('phone'),
                            controller: _phone,
                            keyboardType: TextInputType.phone,
                            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600),
                            decoration: const InputDecoration(hintText: '07 08 45 12 12', prefixText: '+225  '),
                            onSubmitted: (_) => _sendCode(),
                          ),
                        ] else ...[
                          Text('Code envoyé au ${formatPhone(_e164!)}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 6),
                          TextField(
                            key: const Key('code'),
                            controller: _code,
                            keyboardType: TextInputType.number,
                            maxLength: 6,
                            autofillHints: const [AutofillHints.oneTimeCode],
                            style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: 8),
                            decoration: const InputDecoration(counterText: '', hintText: '6 chiffres', hintStyle: TextStyle(letterSpacing: 0, fontSize: 18)),
                            onSubmitted: (_) => _verify(),
                          ),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: TextButton(
                              onPressed: () => setState(() {
                                _e164 = null;
                                _code.clear();
                                _error = null;
                              }),
                              child: const Text('Changer de numéro'),
                            ),
                          ),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 8),
                          Text(_error!, key: const Key('error'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
                        ],
                        const SizedBox(height: 16),
                        BigButton(key: const Key('next'), label: codeStep ? 'Valider le code' : 'Recevoir mon code par SMS', busy: _busy, onPressed: codeStep ? _verify : _sendCode),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text('Déjà inscrit à la pompe ? Utilisez le même numéro : vous retrouverez vos points.',
                      textAlign: TextAlign.center, style: TextStyle(color: Colors.white.withValues(alpha: 0.88))),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
