/// Formats d'affichage (docs/03-charte-graphique.md).
library;

const _nbsp = ' ';

/// 10000 → "10 000"
String groupThousands(int value) {
  final digits = value.abs().toString();
  final out = StringBuffer(value < 0 ? '-' : '');
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) out.write(_nbsp);
    out.write(digits[i]);
  }
  return out.toString();
}

/// 10000 → "10 000 F"
String formatXof(int amount) => '${groupThousands(amount)}${_nbsp}F';

/// 1399 centilitres → "13,99 L"
String formatLiters(int centiliters) {
  final whole = centiliters ~/ 100;
  final cents = (centiliters % 100).toString().padLeft(2, '0');
  return '$whole,$cents${_nbsp}L';
}

/// Numéro ivoirien à 10 chiffres → E.164 (+225XXXXXXXXXX), ou null s'il est invalide.
String? normalizeCiPhone(String raw) {
  var digits = raw.replaceAll(RegExp(r'[\s.\-()]'), '');
  if (digits.startsWith('+')) {
    digits = digits.substring(1);
  } else if (digits.startsWith('00')) {
    digits = digits.substring(2);
  }
  if (RegExp(r'^225\d{10}$').hasMatch(digits)) digits = digits.substring(3);
  if (!RegExp(r'^\d{10}$').hasMatch(digits)) return null;
  return '+225$digits';
}

/// +2250708451212 → "07 08 45 12 12"
String formatPhone(String e164) {
  final local = e164.startsWith('+225') ? e164.substring(4) : e164;
  final out = StringBuffer();
  for (var i = 0; i < local.length; i++) {
    if (i > 0 && i.isEven) out.write(' ');
    out.write(local[i]);
  }
  return out.toString();
}

/// Saisie en cours : "0708451" → "07 08 45 1"
String groupPhoneInput(String digits) => formatPhone(digits);
