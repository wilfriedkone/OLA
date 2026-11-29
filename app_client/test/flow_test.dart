import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:ola_client/api.dart';
import 'package:ola_client/client_state.dart';
import 'package:ola_client/main.dart';
import 'package:ola_client/models.dart';
import 'package:ola_client/storage.dart';
import 'package:ola_client/theme.dart';

/// Serveur simulé : un numéro inconnu (inscription) et un client existant (Awa).
class FakeApi extends Api {
  FakeApi() : super('http://fake');

  final reviews = <Map<String, dynamic>>[];
  bool reviewed = false;
  Map<String, dynamic>? registered;

  Profile _profile(String firstName) => Profile(
        id: 'c1',
        phone: '+2250708451212',
        firstName: firstName,
        pointsBalance: 15,
        visitCount: 2,
        tier: TierProgress(current: 'Bronze', rank: 1, windowPoints: 15, next: 'Silver', pointsToNext: 485),
        qrPayload: 'OLA1:abc123',
      );

  @override
  Future<void> requestOtp(String phone) async {}

  @override
  Future<({Profile? profile, String? registrationToken})> verifyOtp(String phone, String code) async {
    if (code != '123456') throw ApiException(422, 'OTP_INVALID', 'Code incorrect. Il reste 4 essai(s).');
    if (phone == '+2250708451212') {
      accessToken = 'a';
      refreshToken = 'r';
      return (profile: _profile('Awa'), registrationToken: null);
    }
    return (profile: null, registrationToken: 'reg');
  }

  @override
  Future<Profile> register({
    required String registrationToken,
    required String firstName,
    String? lastName,
    required String vehicleType,
    required String pin,
    required bool marketingConsent,
  }) async {
    if (pin == '1234') throw ApiException(422, 'PIN_TOO_WEAK', 'Code trop simple : évitez les suites comme 1234.');
    registered = {'firstName': firstName, 'vehicleType': vehicleType, 'pin': pin};
    return _profile(firstName);
  }

  @override
  Future<Profile> me() async => _profile(registered?['firstName'] as String? ?? 'Awa');

  @override
  Future<List<Passage>> transactions() async => [
        Passage(
          id: 't1',
          occurredAt: DateTime(2026, 11, 29, 8, 42),
          stationName: 'Ola Latrie',
          productName: 'Gasoil',
          amountXof: 10000,
          liters: 13.99,
          pointsAwarded: 10,
          attendantFirstName: 'Yao',
          canReview: !reviewed,
        ),
      ];

  @override
  Future<List<Reward>> rewards() async => [
        Reward(id: 'r1', name: 'Boisson offerte', pointsCost: 50, available: false, pointsMissing: 35),
        Reward(id: 'r2', name: 'Lavage offert', pointsCost: 200, available: false, pointsMissing: 185),
      ];

  @override
  Future<List<Announcement>> announcements() async => [
        Announcement(id: 'a1', kind: 'EVENT', title: 'Match sur grand écran', body: 'Une boisson offerte.', startsAt: DateTime(2026, 12, 5, 20), hasClaimableGift: true, claimed: false),
      ];

  @override
  Future<void> review({required String transactionId, required int rating, required List<String> tags, String? comment}) async {
    reviews.add({'transactionId': transactionId, 'rating': rating, 'tags': tags, 'comment': comment});
    reviewed = true;
  }
}

/// Fait défiler la page jusqu'à ce que l'élément soit entièrement visible.
Future<void> show(WidgetTester tester, Finder finder) async {
  await tester.scrollUntilVisible(finder, 150, scrollable: find.byType(Scrollable).first);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
}

void main() {
  useGoogleFonts = false;

  late FakeApi api;
  late ClientState state;

  Future<void> start(WidgetTester tester) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    api = FakeApi();
    state = ClientState(api: api, store: MemoryStore());
    await state.load();
    await tester.pumpWidget(OlaClientApp(state: state));
    await tester.pumpAndSettle();
  }

  Future<void> otp(WidgetTester tester, String phone, String code) async {
    await tester.enterText(find.byKey(const Key('phone')), phone);
    await tester.tap(find.byKey(const Key('next')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('code')), code);
    await tester.tap(find.byKey(const Key('next')));
    await tester.pumpAndSettle();
  }

  testWidgets('Nouveau client : code SMS, inscription, carte avec QR et points', (tester) async {
    await start(tester);
    expect(find.text('Gagnez des points à chaque passage'), findsOneWidget);

    await otp(tester, '05 44 55 66 77', '000000');
    expect(find.text('Code incorrect. Il reste 4 essai(s).'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('code')), '123456');
    await tester.tap(find.byKey(const Key('next')));
    await tester.pumpAndSettle();
    expect(find.text('Créer ma carte OLA'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('firstName')), 'Kouadio');
    await tester.tap(find.byKey(const Key('vehicle-TAXI')));
    await tester.enterText(find.byKey(const Key('pin')), '4827');
    await tester.enterText(find.byKey(const Key('pin2')), '4828');
    await show(tester, find.byKey(const Key('create')));
    await tester.tap(find.byKey(const Key('create')));
    await tester.pump();
    expect(find.text('Les deux codes secrets sont différents.'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('pin2')), '4827');
    await show(tester, find.byKey(const Key('create')));
    await tester.tap(find.byKey(const Key('create')));
    await tester.pump();
    expect(find.text('Acceptez les conditions pour créer votre compte.'), findsOneWidget);

    await show(tester, find.byKey(const Key('terms')));
    await tester.tap(find.byKey(const Key('terms')));
    await show(tester, find.byKey(const Key('create')));
    await tester.tap(find.byKey(const Key('create')));
    await tester.pumpAndSettle();

    expect(api.registered, {'firstName': 'Kouadio', 'vehicleType': 'TAXI', 'pin': '4827'});
    expect(find.text('Kouadio'), findsOneWidget);
    expect(find.byKey(const Key('qr')), findsOneWidget);
    expect(find.text('15'), findsOneWidget);
    expect(find.text('Prochain cadeau : Boisson offerte'), findsOneWidget);
    expect(find.text('Plus que 35 points'), findsOneWidget);
    expect(find.text('Match sur grand écran'), findsOneWidget);
  });

  testWidgets('Client existant : historique, puis avis sur le pompiste', (tester) async {
    await start(tester);
    await otp(tester, '0708451212', '123456');
    expect(find.text('Awa'), findsOneWidget);

    await tester.tap(find.text('Historique'));
    await tester.pumpAndSettle();
    expect(find.text('Gasoil · 10 000 F'), findsOneWidget);
    expect(find.text('+10 pts'), findsOneWidget);

    await tester.tap(find.byKey(const Key('review-t1')));
    await tester.pumpAndSettle();
    expect(find.text('Comment Yao vous a servi\u00a0?'), findsOneWidget);

    await tester.tap(find.byKey(const Key('star-4')));
    await tester.tap(find.byKey(const Key('tag-accueil')));
    await tester.tap(find.byKey(const Key('tag-rapidite')));
    await tester.enterText(find.byKey(const Key('comment')), 'Très rapide ce matin, merci.');
    await tester.pump();
    expect(find.text('Bien'), findsOneWidget);

    await show(tester, find.byKey(const Key('sendReview')));
    await tester.tap(find.byKey(const Key('sendReview')));
    await tester.pumpAndSettle();
    expect(api.reviews.single, {'transactionId': 't1', 'rating': 4, 'tags': ['accueil', 'rapidite'], 'comment': 'Très rapide ce matin, merci.'});
    expect(find.byKey(const Key('review-t1')), findsNothing); // déjà noté

    await tester.tap(find.text('Cadeaux'));
    await tester.pumpAndSettle();
    expect(find.text('Encore 35 points'), findsOneWidget);
    await tester.tap(find.text('Offres'));
    await tester.pumpAndSettle();
    expect(find.text('ÉVÉNEMENT · CADEAU'), findsOneWidget);
  });

  testWidgets('Session gardée : le client retrouve sa carte sans code SMS', (tester) async {
    api = FakeApi();
    final store = MemoryStore()..data.addAll({'access_token': 'a', 'refresh_token': 'r'});
    state = ClientState(api: api, store: store);
    await state.load();
    expect(state.loggedIn, isTrue);
    expect(state.profile!.firstName, 'Awa');
    await state.logout();
    expect(store.data, isEmpty);
  });
}
