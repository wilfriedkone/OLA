import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';

/// Connexion du pompiste sur le téléphone de la station (code personnel + PIN).
/// Au premier lancement, le gérant enregistre l'identifiant du téléphone.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _code = TextEditingController();
  final _pin = TextEditingController();
  final _device = TextEditingController();
  String? _error;
  bool _busy = false;

  Future<void> _login() async {
    final state = context.read<AppState>();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (state.deviceId == null) await state.setDeviceId(_device.text);
      await state.login(_code.text.trim(), _pin.text.trim());
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } on NetworkException {
      setState(() => _error = 'Serveur injoignable. Vérifiez la connexion internet du téléphone.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final needsDevice = state.deviceId == null;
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
                  const SizedBox(height: 8),
                  Text('Espace pompiste', style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 16)),
                  const SizedBox(height: 28),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(color: Ola.surface, borderRadius: BorderRadius.circular(20)),
                    child: AutofillGroup(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (needsDevice) ...[
                            const Text('Identifiant du téléphone', style: TextStyle(fontWeight: FontWeight.w600)),
                            const SizedBox(height: 6),
                            TextField(
                              key: const Key('device'),
                              controller: _device,
                              decoration: const InputDecoration(hintText: 'Fourni par le gérant'),
                            ),
                            const SizedBox(height: 16),
                          ],
                          const Text('Votre code', style: TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 6),
                          TextField(
                            key: const Key('staffCode'),
                            controller: _code,
                            keyboardType: TextInputType.number,
                            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
                            decoration: const InputDecoration(hintText: 'ex. 104'),
                          ),
                          const SizedBox(height: 16),
                          const Text('Votre code PIN', style: TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 6),
                          TextField(
                            key: const Key('staffPin'),
                            controller: _pin,
                            keyboardType: TextInputType.number,
                            obscureText: true,
                            maxLength: 4,
                            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: 8),
                            decoration: const InputDecoration(counterText: '', hintText: '4 chiffres', hintStyle: TextStyle(letterSpacing: 0, fontSize: 18)),
                            onSubmitted: (_) => _login(),
                          ),
                          if (_error != null) ...[
                            const SizedBox(height: 12),
                            Text(_error!, style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
                          ],
                          const SizedBox(height: 20),
                          BigButton(label: 'Commencer mon service', onPressed: _login, busy: _busy),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
