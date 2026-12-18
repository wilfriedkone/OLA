import 'package:google_fonts/google_fonts.dart';
import 'package:material_ui/material_ui.dart';

/// Couleurs de la charte (docs/03-charte-graphique.md).
class Ola {
  // Identité OLA CLUB : couleurs du logo OLA (bleu profond + orange).
  static const brand = Color(0xFF1F4A9E);
  static const brandDark = Color(0xFF163675);
  static const brandSoft = Color(0xFFE6EDF8);
  static const accent = Color(0xFFF38B23);
  static const accentSoft = Color(0xFFFEEBD8);
  static const accentText = Color(0xFFA4520A);
  static const ink = Color(0xFF14213D);
  static const muted = Color(0xFF4C5770);
  static const ground = Color(0xFFF3F6FB);
  static const surface = Color(0xFFFFFFFF);
  static const line = Color(0xFFD9DFEA);
  static const red = Color(0xFFB3261E);
  static const redSoft = Color(0xFFFBE9E7);
  // États : vert = en ligne / validé ; bleu ciel = en attente d'envoi (hors ligne).
  static const success = Color(0xFF1E8A4C);
  static const successSoft = Color(0xFFE3F3E9);
  static const info = Color(0xFF0E7FB8);
  static const infoSoft = Color(0xFFE1F1FA);
  static const keySoft = Color(0xFFE6EAF2);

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
    colorScheme: ColorScheme.fromSeed(seedColor: Ola.brand, primary: Ola.brand, surface: Ola.surface, error: Ola.red),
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
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.brand, width: 2)),
      errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.red, width: 2)),
      focusedErrorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Ola.red, width: 2)),
    ),
  );
}
