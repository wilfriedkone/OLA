import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../app_state.dart';
import '../format.dart';
import '../theme.dart';
import '../widgets.dart';

enum _Step { details, otp, choosePin, confirmPin }

/// Inscription express à la pompe : numéro, prénom, véhicule, code SMS, puis le client
/// choisit lui-même son code secret. Renvoie le client créé.
class SignupScreen extends StatefulWidget {
  const SignupScreen({super.key});

  @override
  State<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends State<SignupScreen> {
  final _phone = TextEditingController();
  final _firstName = TextEditingController();
  final _otp = TextEditingController();
  String _vehicle = 'CAR';
  _Step _step = _Step.details;
  String _pin = '';
  String _firstPin = '';
  String? _error;
  bool _busy = false;
  String? _e164;

  bool get _requireOtp => context.read<AppState>().boot?.requireOtpOnAssistedSignup ?? true;

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      setState(() {
        _error = e.message;
        if (e.code == 'PIN_TOO_WEAK') {
          _step = _Step.choosePin;
          _pin = '';
        } else if (e.code.startsWith('OTP_')) {
          _step = _Step.otp;
        }
      });
    } on NetworkException {
      setState(() => _error = "Pas de réseau : l'inscription a besoin d'internet. Réessayez dans un instant.");
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _submitDetails() {
    final phone = normalizeCiPhone(_phone.text);
    if (phone == null) {
      setState(() => _error = 'Numéro invalide : 10 chiffres, ex. 07 08 45 12 12.');
      return;
    }
    if (_firstName.text.trim().isEmpty) {
      setState(() => _error = 'Indiquez le prénom du client.');
      return;
    }
    _e164 = phone;
    if (!_requireOtp) {
      setState(() {
        _step = _Step.choosePin;
        _error = null;
      });
      return;
    }
    _run(() async {
      await context.read<AppState>().api.signupOtp(phone);
      setState(() => _step = _Step.otp);
    });
  }

  void _submitOtp() {
    if (!RegExp(r'^\d{6}$').hasMatch(_otp.text.trim())) {
      setState(() => _error = 'Le code SMS contient 6 chiffres.');
      return;
    }
    setState(() {
      _error = null;
      _step = _Step.choosePin;
    });
  }

  void _pinDigit(String d) {
    if (_busy || _pin.length >= 4) return;
    setState(() {
      _pin += d;
      _error = null;
    });
    if (_pin.length < 4) return;
    if (_step == _Step.choosePin) {
      setState(() {
        _firstPin = _pin;
        _pin = '';
        _step = _Step.confirmPin;
      });
    } else if (_pin != _firstPin) {
      setState(() {
        _error = 'Les deux codes sont différents. Recommencez.';
        _pin = '';
        _firstPin = '';
        _step = _Step.choosePin;
      });
    } else {
      final navigator = Navigator.of(context);
      _run(() async {
        final customer = await context.read<AppState>().api.signup(
              phone: _e164!,
              firstName: _firstName.text.trim(),
              vehicleType: _vehicle,
              pin: _pin,
              otpCode: _requireOtp ? _otp.text.trim() : null,
            );
        navigator.pop(customer);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final clientTurn = _step == _Step.choosePin || _step == _Step.confirmPin;
    return Scaffold(
      backgroundColor: clientTurn ? Ola.surface : Ola.ground,
      body: Column(
        children: [
          if (clientTurn)
            Container(
              color: Ola.accent,
              width: double.infinity,
              padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 16, 20, 16),
              child: Row(children: [
                const Icon(Icons.lock_outline_rounded, size: 28),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('À vous, ${_firstName.text.trim()}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    Text(_step == _Step.choosePin ? 'Choisissez votre code secret à 4 chiffres' : 'Tapez le même code une 2e fois', style: const TextStyle(fontSize: 13)),
                  ]),
                ),
              ]),
            )
          else
            StationHeader(title: 'Nouveau client', onBack: () => Navigator.of(context).pop()),
          Expanded(child: clientTurn ? _pinStep() : _formStep()),
        ],
      ),
    );
  }

  Widget _formStep() {
    final otpStep = _step == _Step.otp;
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (!otpStep) ...[
          const Text('Numéro de téléphone', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          TextField(
            key: const Key('signupPhone'),
            controller: _phone,
            keyboardType: TextInputType.phone,
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600),
            decoration: const InputDecoration(hintText: '07 08 45 12 12', prefixText: '+225  '),
          ),
          const SizedBox(height: 16),
          const Text('Prénom', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          TextField(
            key: const Key('signupFirstName'),
            controller: _firstName,
            textCapitalization: TextCapitalization.words,
            style: const TextStyle(fontSize: 20),
            decoration: const InputDecoration(hintText: 'ex. Awa'),
          ),
          const SizedBox(height: 16),
          const Text('Véhicule', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 2.2,
            children: [
              for (final v in vehicleLabels.entries)
                ChoiceTile(key: Key('vehicle-${v.key}'), label: v.value, selected: _vehicle == v.key, onTap: () => setState(() => _vehicle = v.key)),
            ],
          ),
        ] else ...[
          Text('Code reçu par SMS', style: display(24)),
          const SizedBox(height: 8),
          Text('Un code a été envoyé au ${formatPhone(_e164!)}. Demandez-le au client.', style: const TextStyle(fontSize: 16, color: Ola.muted)),
          const SizedBox(height: 16),
          TextField(
            key: const Key('signupOtp'),
            controller: _otp,
            keyboardType: TextInputType.number,
            maxLength: 6,
            style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, letterSpacing: 10),
            decoration: const InputDecoration(counterText: '', hintText: '6 chiffres', hintStyle: TextStyle(letterSpacing: 0, fontSize: 20)),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 12),
          Text(_error!, key: const Key('signupError'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
        ],
        const SizedBox(height: 20),
        BigButton(
          key: const Key('signupNext'),
          label: otpStep ? 'Passer le téléphone au client' : (_requireOtp ? 'Envoyer le code SMS' : 'Passer le téléphone au client'),
          busy: _busy,
          onPressed: otpStep ? _submitOtp : _submitDetails,
        ),
      ],
    );
  }

  Widget _pinStep() {
    return Column(children: [
      const SizedBox(height: 28),
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        for (var i = 0; i < 4; i++)
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 9),
            width: 20,
            height: 20,
            decoration: BoxDecoration(shape: BoxShape.circle, color: i < _pin.length ? Ola.ink : Colors.transparent, border: Border.all(color: Ola.ink, width: 3)),
          ),
      ]),
      const SizedBox(height: 12),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: _busy
            ? const CircularProgressIndicator()
            : Text(_error ?? 'Évitez 0000, 1234 ou la fin de votre numéro.',
                key: const Key('signupPinHint'), textAlign: TextAlign.center, style: TextStyle(color: _error != null ? Ola.red : Ola.muted, fontWeight: FontWeight.w600)),
      ),
      const Spacer(),
      Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.paddingOf(context).bottom),
        child: NumberPad(
          keyHeight: 64,
          keyColor: Ola.ground,
          onDigit: _pinDigit,
          onBackspace: () => setState(() => _pin = _pin.isEmpty ? '' : _pin.substring(0, _pin.length - 1)),
        ),
      ),
    ]);
  }
}
