import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'api.dart';
import 'app_state.dart';
import 'config.dart';
import 'screens/identify_screen.dart';
import 'screens/login_screen.dart';
import 'storage.dart';
import 'theme.dart';

void main() {
  final state = AppState(api: Api(AppConfig.resolvedApiUrl), store: const SecureStore());
  state.load();
  runApp(OlaPompisteApp(state: state));
}

class OlaPompisteApp extends StatelessWidget {
  const OlaPompisteApp({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: state,
      child: MaterialApp(
        title: 'OLA CLUB Pompiste',
        debugShowCheckedModeBanner: false,
        theme: olaTheme(),
        home: const _Root(),
      ),
    );
  }
}

/// Pompiste connecté → identification du client. Sinon → connexion.
class _Root extends StatelessWidget {
  const _Root();

  @override
  Widget build(BuildContext context) {
    final loggedIn = context.select<AppState, bool>((s) => s.staff != null);
    return loggedIn ? const IdentifyScreen() : const LoginScreen();
  }
}
