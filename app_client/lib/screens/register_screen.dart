import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../client_state.dart';
import '../theme.dart';
import '../widgets.dart';

/// Création du compte après le code SMS : prénom, véhicule, code secret, conditions.
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, required this.registrationToken});
  final String registrationToken;

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _pin = TextEditingController();
  final _pin2 = TextEditingController();
  String _vehicle = 'CAR';
  bool _terms = false;
  bool _marketing = true;
  String? _error;
  bool _busy = false;

  Future<void> _submit() async {
    String? problem;
    if (_firstName.text.trim().isEmpty) {
      problem = 'Indiquez votre prénom.';
    } else if (!RegExp(r'^\d{4}$').hasMatch(_pin.text)) {
      problem = 'Le code secret contient 4 chiffres.';
    } else if (_pin.text != _pin2.text) {
      problem = 'Les deux codes secrets sont différents.';
    } else if (!_terms) {
      problem = 'Acceptez les conditions pour créer votre compte.';
    }
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final navigator = Navigator.of(context);
    try {
      await context.read<ClientState>().register(
            registrationToken: widget.registrationToken,
            firstName: _firstName.text.trim(),
            lastName: _lastName.text.trim(),
            vehicleType: _vehicle,
            pin: _pin.text,
            marketingConsent: _marketing,
          );
      navigator.popUntil((r) => r.isFirst);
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
    return Scaffold(
      appBar: AppBar(title: const Text('Créer ma carte OLA'), backgroundColor: Ola.brand, foregroundColor: Colors.white),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Text('Prénom', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          TextField(key: const Key('firstName'), controller: _firstName, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(hintText: 'ex. Awa')),
          const SizedBox(height: 14),
          const Text('Nom (facultatif)', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          TextField(key: const Key('lastName'), controller: _lastName, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(hintText: 'ex. Koné')),
          const SizedBox(height: 14),
          const Text('Votre véhicule', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final v in vehicleLabels.entries)
              ChoiceChip(
                key: Key('vehicle-${v.key}'),
                label: Text(v.value),
                selected: _vehicle == v.key,
                showCheckmark: false,
                onSelected: (_) => setState(() => _vehicle = v.key),
                selectedColor: Ola.brandSoft,
                labelStyle: TextStyle(fontWeight: FontWeight.w700, color: _vehicle == v.key ? Ola.brand : Ola.ink),
                side: BorderSide(color: _vehicle == v.key ? Ola.brand : Ola.line, width: 2),
              ),
          ]),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: Ola.accentSoft, borderRadius: BorderRadius.circular(14)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Votre code secret', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              const SizedBox(height: 4),
              const Text('4 chiffres. Vous le taperez sur le téléphone du pompiste pour valider chaque passage. Ne le donnez à personne.',
                  style: TextStyle(color: Ola.muted)),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                  child: TextField(
                    key: const Key('pin'),
                    controller: _pin,
                    obscureText: true,
                    keyboardType: TextInputType.number,
                    maxLength: 4,
                    decoration: const InputDecoration(counterText: '', hintText: 'Code'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    key: const Key('pin2'),
                    controller: _pin2,
                    obscureText: true,
                    keyboardType: TextInputType.number,
                    maxLength: 4,
                    decoration: const InputDecoration(counterText: '', hintText: 'Confirmer'),
                  ),
                ),
              ]),
            ]),
          ),
          const SizedBox(height: 10),
          CheckboxListTile(
            key: const Key('terms'),
            value: _terms,
            onChanged: (v) => setState(() => _terms = v ?? false),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text("J'accepte les conditions d'utilisation et la politique de confidentialité."),
          ),
          CheckboxListTile(
            key: const Key('marketing'),
            value: _marketing,
            onChanged: (v) => setState(() => _marketing = v ?? false),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('Je veux recevoir les offres et invitations de la station (modifiable plus tard).'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(_error!, key: const Key('registerError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
          ],
          const SizedBox(height: 16),
          BigButton(key: const Key('create'), label: 'Créer ma carte', busy: _busy, onPressed: _submit),
        ],
      ),
    );
  }
}
