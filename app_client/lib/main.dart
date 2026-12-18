import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'api.dart';
import 'client_state.dart';
import 'screens/home_screen.dart';
import 'screens/welcome_screen.dart';
import 'storage.dart';
import 'theme.dart';

void main() {
  final state = ClientState(api: Api(AppConfig.resolvedApiUrl), store: const SecureStore());
  state.load();
  runApp(OlaClientApp(state: state));
}

class OlaClientApp extends StatelessWidget {
  const OlaClientApp({super.key, required this.state});
  final ClientState state;

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: state,
      child: MaterialApp(
        title: 'OLA CLUB',
        debugShowCheckedModeBanner: false,
        theme: olaTheme(),
        home: const _Root(),
      ),
    );
  }
}

class _Root extends StatelessWidget {
  const _Root();

  @override
  Widget build(BuildContext context) {
    final state = context.watch<ClientState>();
    if (!state.loaded) {
      return const Scaffold(backgroundColor: Colors.white, body: Center(child: CircularProgressIndicator()));
    }
    return state.loggedIn ? const HomeScreen() : const WelcomeScreen();
  }
}
