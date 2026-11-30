/// Calculs faits sur le téléphone, identiques à ceux du serveur (api/src/domain),
/// pour afficher le récapitulatif instantanément, même sans réseau.
/// C'est toujours le serveur qui a le dernier mot.
library;

import 'models.dart';

/// Litres pour une somme, en centilitres, arrondis au plus proche (10 000 F à 715 F/L → 1399).
int centilitersForAmount(int amountXof, int unitPriceXof) {
  final numerator = amountXof * 100;
  final quotient = numerator ~/ unitPriceXof;
  final remainder = numerator - quotient * unitPriceXof;
  return remainder * 2 >= unitPriceXof ? quotient + 1 : quotient;
}

int _specificity(LoyaltyRule r, {required String stationId, required Product product, required DateTime at}) {
  if (r.validFrom.isAfter(at)) return -1;
  if (r.validTo != null && !r.validTo!.isAfter(at)) return -1;
  if (r.stationId != null && r.stationId != stationId) return -1;
  if (r.productId != null && r.productId != product.id) return -1;
  if (r.category != null && r.category != product.category) return -1;
  var score = 0;
  if (r.productId != null) {
    score += 4;
  } else if (r.category != null) {
    score += 2;
  }
  if (r.stationId != null) score += 1;
  return score;
}

/// Règle la plus précise : produit > catégorie > générale, station > enseigne, puis la plus récente.
LoyaltyRule? selectRule(List<LoyaltyRule> rules, {required String stationId, required Product product, required DateTime at}) {
  LoyaltyRule? best;
  var bestScore = -1;
  for (final r in rules) {
    final s = _specificity(r, stationId: stationId, product: product, at: at);
    if (s < 0) continue;
    if (s > bestScore || (s == bestScore && best != null && r.validFrom.isAfter(best.validFrom))) {
      best = r;
      bestScore = s;
    }
  }
  return best;
}

/// Points sur la SOMME : floor(somme / tranche) × points.
int pointsForAmount(int amountXof, LoyaltyRule? rule) {
  if (rule == null || rule.per <= 0 || amountXof <= 0) return 0;
  return (amountXof ~/ rule.per) * rule.points;
}

class LocalQuote {
  LocalQuote({required this.centiliters, required this.points, required this.overVehicleCap, this.capLiters});
  final int? centiliters;
  final int points;
  final bool overVehicleCap;
  final int? capLiters;
}

LocalQuote localQuote(Bootstrap boot, Product product, int amountXof, {String? vehicleType, DateTime? at}) {
  final when = at ?? DateTime.now();
  int? cl;
  if (product.isFuel && product.unitPriceXof != null && amountXof > 0) {
    cl = centilitersForAmount(amountXof, product.unitPriceXof!);
  }
  final cap = boot.vehicleLiterCaps[vehicleType ?? 'OTHER'];
  final over = cl != null && cap != null && cl > cap * 100;
  final rule = selectRule(boot.rules, stationId: boot.stationId, product: product, at: when);
  return LocalQuote(centiliters: cl, points: pointsForAmount(amountXof, rule), overVehicleCap: over, capLiters: cap);
}
