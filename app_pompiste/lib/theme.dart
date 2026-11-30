import 'package:google_fonts/google_fonts.dart';
import 'package:material_ui/material_ui.dart';

/// Couleurs de la charte (docs/03-charte-graphique.md).
class Ola {
  static const green = Color(0xFF0B5D4B);
  static const amber = Color(0xFFF2A516);
  static const ink = Color(0xFF13201A);
  static const muted = Color(0xFF4A5A52);
  static const ground = Color(0xFFF4F5F0);
  static const surface = Color(0xFFFFFFFF);
  static const line = Color(0xFFDCE1D9);
  static const red = Color(0xFFB3261E);
  static const redSoft = Color(0xFFFBE9E7);
  static const blue = Color(0xFF2B6CB0);
  static const blueSoft = Color(0xFFE3EDF8);
  static const greenSoft = Color(0xFFE3F0EB);
  static const amberSoft = Color(0xFFFDF3DC);
  static const keySoft = Color(0xFFE6E9E2);

  static const tierColors = {
    'Bronze': (Color(0xFFF3E3D3), Color(0xFF7A4519)),
    'Silver': (Color(0xFFE4E8EB), Color(0xFF3E4850)),
    'Gold': (Color(0xFFF8EAC4), Color(0xFF7A5A00)),
  };
}

/// Police des titres. Désactivable dans les tests (pas de réseau).
bool useGoogleFonts = true;

TextStyle display(double size, {Color color = Ola.ink, FontWeight weight = FontWeight.w800}) {
  final base = TextStyle(fontSize: size, fontWeight: weight, color: color, height: 1.1);
  return useGoogleFonts ? GoogleFonts.bricolageGrotesque(textStyle: base) : base;
}

const tabular = [FontFeature.tabularFigures()];

ThemeData olaTheme() {
  final base = ThemeData(
    colorScheme: ColorScheme.fromSeed(seedColor: Ola.green, primary: Ola.green, surface: Ola.surface, error: Ola.red),
    scaffoldBackgroundColor: Ola.ground,
    useMaterial3: true,
  );
  final text = useGoogleFonts ? GoogleFonts.interTextTheme(base.textTheme) : base.textTheme;
  return base.copyWith(
    textTheme: text.apply(bodyColor: Ola.ink, displayColor: Ola.ink),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Ola.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 18),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.line, width: 2)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.green, width: 2)),
      errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.red, width: 2)),
      focusedErrorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.red, width: 2)),
    ),
  );
}
