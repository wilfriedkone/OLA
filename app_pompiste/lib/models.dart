/// Données échangées avec le serveur (docs/api/openapi.yaml).
library;

class Product {
  Product({required this.id, required this.code, required this.name, required this.category, required this.unit, this.unitPriceXof});

  final String id;
  final String code;
  final String name;
  final String category; // FUEL, SHOP, SERVICE, GAS
  final String unit; // LITER, AMOUNT
  final int? unitPriceXof;

  bool get isFuel => unit == 'LITER';

  factory Product.fromJson(Map<String, dynamic> j) => Product(
        id: j['id'] as String,
        code: j['code'] as String,
        name: j['name'] as String,
        category: j['category'] as String,
        unit: j['unit'] as String,
        unitPriceXof: j['unitPriceXof'] as int?,
      );

  Map<String, dynamic> toJson() =>
      {'id': id, 'code': code, 'name': name, 'category': category, 'unit': unit, 'unitPriceXof': unitPriceXof};
}

class LoyaltyRule {
  LoyaltyRule({this.stationId, this.productId, this.category, required this.points, required this.per, required this.validFrom, this.validTo});

  final String? stationId;
  final String? productId;
  final String? category;
  final int points;
  final int per;
  final DateTime validFrom;
  final DateTime? validTo;

  factory LoyaltyRule.fromJson(Map<String, dynamic> j) => LoyaltyRule(
        stationId: j['stationId'] as String?,
        productId: j['productId'] as String?,
        category: j['category'] as String?,
        points: j['points'] as int,
        per: j['per'] as int,
        validFrom: DateTime.parse(j['validFrom'] as String),
        validTo: j['validTo'] == null ? null : DateTime.parse(j['validTo'] as String),
      );

  Map<String, dynamic> toJson() => {
        'stationId': stationId,
        'productId': productId,
        'category': category,
        'points': points,
        'per': per,
        'validFrom': validFrom.toIso8601String(),
        'validTo': validTo?.toIso8601String(),
      };
}

class RewardInfo {
  RewardInfo({required this.id, required this.name, required this.pointsCost});
  final String id;
  final String name;
  final int pointsCost;

  factory RewardInfo.fromJson(Map<String, dynamic> j) =>
      RewardInfo(id: j['id'] as String, name: j['name'] as String, pointsCost: j['pointsCost'] as int);
  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'pointsCost': pointsCost};
}

/// Données de travail de la station, gardées en cache pour fonctionner hors ligne.
class Bootstrap {
  Bootstrap({
    required this.stationId,
    required this.stationName,
    required this.products,
    required this.rules,
    required this.vehicleLiterCaps,
    required this.rewards,
    required this.requireOtpOnAssistedSignup,
  });

  final String stationId;
  final String stationName;
  final List<Product> products;
  final List<LoyaltyRule> rules;
  final Map<String, int> vehicleLiterCaps;
  final List<RewardInfo> rewards;
  final bool requireOtpOnAssistedSignup;

  factory Bootstrap.fromJson(Map<String, dynamic> j) => Bootstrap(
        stationId: (j['station'] as Map)['id'] as String,
        stationName: (j['station'] as Map)['name'] as String,
        products: [for (final p in j['products'] as List) Product.fromJson(p as Map<String, dynamic>)],
        rules: [for (final r in j['loyaltyRules'] as List) LoyaltyRule.fromJson(r as Map<String, dynamic>)],
        vehicleLiterCaps: {for (final e in (j['vehicleLiterCaps'] as Map).entries) e.key as String: (e.value as num).toInt()},
        rewards: [for (final r in (j['rewards'] as List? ?? [])) RewardInfo.fromJson(r as Map<String, dynamic>)],
        requireOtpOnAssistedSignup: j['requireOtpOnAssistedSignup'] as bool? ?? true,
      );

  Map<String, dynamic> toJson() => {
        'station': {'id': stationId, 'name': stationName},
        'products': [for (final p in products) p.toJson()],
        'loyaltyRules': [for (final r in rules) r.toJson()],
        'vehicleLiterCaps': vehicleLiterCaps,
        'rewards': [for (final r in rewards) r.toJson()],
        'requireOtpOnAssistedSignup': requireOtpOnAssistedSignup,
      };
}

class StaffSession {
  StaffSession({required this.token, required this.staffId, required this.firstName, required this.stationId, required this.stationName});
  final String token;
  final String staffId;
  final String firstName;
  final String stationId;
  final String stationName;
}

/// Client vu par le pompiste. Hors ligne, seul le numéro (ou le QR) est connu.
class CustomerSummary {
  CustomerSummary({
    this.id,
    required this.displayName,
    required this.maskedPhone,
    this.tier,
    this.pointsBalance,
    this.vehicleType,
    this.vehicleId,
    this.pinLocked = false,
    this.phone,
    this.qr,
    this.availableRewards = const [],
  });

  final String? id;
  final String displayName;
  final String maskedPhone;
  final String? tier;
  final int? pointsBalance;
  final String? vehicleType;
  final String? vehicleId;
  final bool pinLocked;

  /// Renseignés quand le client a été identifié hors ligne.
  final String? phone;
  final String? qr;

  /// Cadeaux que le client peut retirer maintenant avec ses points.
  final List<RewardInfo> availableRewards;

  bool get isOffline => id == null;

  factory CustomerSummary.fromJson(Map<String, dynamic> j) => CustomerSummary(
        id: j['id'] as String,
        displayName: j['displayName'] as String,
        maskedPhone: j['maskedPhone'] as String,
        tier: j['tier'] as String?,
        pointsBalance: j['pointsBalance'] as int?,
        vehicleType: j['vehicleType'] as String?,
        vehicleId: j['vehicleId'] as String?,
        pinLocked: j['pinLocked'] as bool? ?? false,
        availableRewards: [for (final r in (j['availableRewards'] as List? ?? [])) RewardInfo.fromJson((r as Map).cast<String, dynamic>())],
      );
}

class RedemptionResult {
  RedemptionResult({required this.rewardName, required this.pointsSpent, required this.newBalance});
  final String rewardName;
  final int pointsSpent;
  final int newBalance;

  factory RedemptionResult.fromJson(Map<String, dynamic> j) =>
      RedemptionResult(rewardName: j['rewardName'] as String, pointsSpent: j['pointsSpent'] as int, newBalance: j['newBalance'] as int);
}

class TxResult {
  TxResult({
    required this.id,
    required this.amountXof,
    this.liters,
    required this.pointsAwarded,
    required this.newBalance,
    this.tierUp,
    this.unlockedRewards = const [],
  });

  final String id;
  final int amountXof;
  final double? liters;
  final int pointsAwarded;
  final int newBalance;
  final String? tierUp;
  final List<RewardInfo> unlockedRewards;

  factory TxResult.fromJson(Map<String, dynamic> j) => TxResult(
        id: j['id'] as String,
        amountXof: j['amountXof'] as int,
        liters: (j['liters'] as num?)?.toDouble(),
        pointsAwarded: j['pointsAwarded'] as int,
        newBalance: j['newBalance'] as int,
        tierUp: j['tierUp'] as String?,
        unlockedRewards: [for (final r in (j['unlockedRewards'] as List? ?? [])) RewardInfo.fromJson(r as Map<String, dynamic>)],
      );
}

/// Passage en cours de saisie, avant le PIN du client.
class TxDraft {
  TxDraft({required this.customer, required this.product, required this.amountXof, required this.paymentMethod});
  final CustomerSummary customer;
  final Product product;
  final int amountXof;
  final String paymentMethod;
}

/// Passage affiché dans « Mes derniers passages ».
class RecentTx {
  RecentTx({required this.customerName, required this.productName, required this.amountXof, required this.at, required this.pending});
  final String customerName;
  final String productName;
  final int amountXof;
  final DateTime at;
  final bool pending;

  factory RecentTx.fromJson(Map<String, dynamic> j) => RecentTx(
        customerName: j['customerName'] as String,
        productName: j['productName'] as String,
        amountXof: j['amountXof'] as int,
        at: DateTime.parse(j['at'] as String),
        pending: j['pending'] as bool? ?? false,
      );
  Map<String, dynamic> toJson() =>
      {'customerName': customerName, 'productName': productName, 'amountXof': amountXof, 'at': at.toIso8601String(), 'pending': pending};
}
