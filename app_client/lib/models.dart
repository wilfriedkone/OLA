/// Données de l'espace client (docs/api/openapi.yaml).
library;

class TierProgress {
  TierProgress({this.current, required this.rank, required this.windowPoints, this.next, this.pointsToNext});
  final String? current;
  final int rank;
  final int windowPoints;
  final String? next;
  final int? pointsToNext;

  factory TierProgress.fromJson(Map<String, dynamic> j) => TierProgress(
        current: j['current'] as String?,
        rank: j['rank'] as int? ?? 0,
        windowPoints: j['windowPoints'] as int? ?? 0,
        next: j['next'] as String?,
        pointsToNext: j['pointsToNext'] as int?,
      );
}

class Profile {
  Profile({required this.id, required this.phone, required this.firstName, this.lastName, required this.pointsBalance, required this.visitCount, required this.tier, required this.qrPayload});
  final String id;
  final String phone;
  final String firstName;
  final String? lastName;
  final int pointsBalance;
  final int visitCount;
  final TierProgress tier;
  final String qrPayload;

  factory Profile.fromJson(Map<String, dynamic> j) => Profile(
        id: j['id'] as String,
        phone: j['phone'] as String,
        firstName: j['firstName'] as String,
        lastName: j['lastName'] as String?,
        pointsBalance: j['pointsBalance'] as int,
        visitCount: j['visitCount'] as int? ?? 0,
        tier: TierProgress.fromJson((j['tier'] as Map).cast<String, dynamic>()),
        qrPayload: j['qrPayload'] as String,
      );
}

class Passage {
  Passage({required this.id, required this.occurredAt, required this.stationName, required this.productName, required this.amountXof, this.liters, required this.pointsAwarded, required this.attendantFirstName, required this.canReview});
  final String id;
  final DateTime occurredAt;
  final String stationName;
  final String productName;
  final int amountXof;
  final double? liters;
  final int pointsAwarded;
  final String attendantFirstName;
  final bool canReview;

  factory Passage.fromJson(Map<String, dynamic> j) => Passage(
        id: j['id'] as String,
        occurredAt: DateTime.parse(j['occurredAt'] as String).toLocal(),
        stationName: j['stationName'] as String,
        productName: j['productName'] as String,
        amountXof: j['amountXof'] as int,
        liters: (j['liters'] as num?)?.toDouble(),
        pointsAwarded: j['pointsAwarded'] as int,
        attendantFirstName: j['attendantFirstName'] as String,
        canReview: j['canReview'] as bool? ?? false,
      );
}

class Reward {
  Reward({required this.id, required this.name, this.description, required this.pointsCost, required this.available, required this.pointsMissing, this.tierRequired});
  final String id;
  final String name;
  final String? description;
  final int pointsCost;
  final bool available;
  final int pointsMissing;
  final int? tierRequired;

  factory Reward.fromJson(Map<String, dynamic> j) => Reward(
        id: j['id'] as String,
        name: j['name'] as String,
        description: j['description'] as String?,
        pointsCost: j['pointsCost'] as int,
        available: j['available'] as bool,
        pointsMissing: j['pointsMissing'] as int? ?? 0,
        tierRequired: j['tierRequired'] as int?,
      );
}

class Announcement {
  Announcement({required this.id, required this.kind, required this.title, required this.body, this.startsAt, this.location, this.conditions, required this.hasClaimableGift, required this.claimed});
  final String id;
  final String kind; // OFFER, EVENT, NEWS
  final String title;
  final String body;
  final DateTime? startsAt;
  final String? location;
  final String? conditions;
  final bool hasClaimableGift;
  final bool claimed;

  factory Announcement.fromJson(Map<String, dynamic> j) => Announcement(
        id: j['id'] as String,
        kind: j['kind'] as String,
        title: j['title'] as String,
        body: j['body'] as String,
        startsAt: j['startsAt'] == null ? null : DateTime.parse(j['startsAt'] as String).toLocal(),
        location: j['location'] as String?,
        conditions: j['conditions'] as String?,
        hasClaimableGift: j['hasClaimableGift'] as bool? ?? false,
        claimed: j['claimed'] as bool? ?? false,
      );
}
