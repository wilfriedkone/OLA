import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:ola_pompiste/api.dart';
import 'package:ola_pompiste/app_state.dart';
import 'package:ola_pompiste/main.dart';
import 'package:ola_pompiste/models.dart';
import 'package:ola_pompiste/storage.dart';
import 'package:ola_pompiste/theme.dart';

/// Serveur simulé.
class FakeApi extends Api {
  FakeApi() : super('http://fake');

  bool offline = false;
  final sent = <Map<String, dynamic>>[];
  final synced = <Map<String, dynamic>>[];

  void _net() {
    if (offline) throw NetworkException();
  }

  @override
  Future<StaffSession> login({required String deviceId, required String staffCode, required String pin}) async {
    if (pin != '2580') throw ApiException(401, 'UNAUTHORIZED', 'Code ou PIN incorrect.');
    return StaffSession(token: 't', staffId: 'yao', firstName: 'Yao', stationId: 's', stationName: 'Ola Latrie');
  }

  @override
  Future<Bootstrap> bootstrap() async => Bootstrap(
        stationId: 's',
        stationName: 'Ola Latrie',
        products: [
          Product(id: 'super', code: 'SUPER', name: 'Super', category: 'FUEL', unit: 'LITER', unitPriceXof: 875),
          Product(id: 'gasoil', code: 'GASOIL', name: 'Gasoil', category: 'FUEL', unit: 'LITER', unitPriceXof: 715),
          Product(id: 'boutique', code: 'BOUTIQUE', name: 'Boutique', category: 'SHOP', unit: 'AMOUNT'),
        ],
        rules: [LoyaltyRule(category: 'FUEL', points: 1, per: 1000, validFrom: DateTime.utc(2026))],
        vehicleLiterCaps: {'MOTO': 15, 'TAXI': 80, 'OTHER': 100},
        rewards: [],
        requireOtpOnAssistedSignup: true,
        nozzles: [
          NozzleInfo(id: 'n1s', pumpNumber: 1, label: 'P1 Super', productId: 'super'),
          NozzleInfo(id: 'n1g', pumpNumber: 1, label: 'P1 Gasoil', productId: 'gasoil'),
          NozzleInfo(id: 'n2g', pumpNumber: 2, label: 'P2 Gasoil', productId: 'gasoil'),
        ],
      );

  ShiftInfo? openShiftInfo;
  List<ReadingInput>? closedWith;

  @override
  Future<ShiftInfo?> currentShift() async => openShiftInfo;

  @override
  Future<ShiftInfo> openShift(List<ReadingInput> readings) async {
    _net();
    openShiftInfo = ShiftInfo(
      id: 'shift-1',
      status: 'OPEN',
      startedAt: DateTime(2026, 12, 17, 6),
      transactionCount: 0,
      nozzles: [for (final r in readings) ShiftNozzle(nozzleId: r.nozzleId, label: r.nozzleId == 'n1s' ? 'P1 Super' : 'P1 Gasoil', pumpNumber: 1, product: 'X', start: r.valueLiters)],
      reconciliation: [],
    );
    return openShiftInfo!;
  }

  @override
  Future<ShiftInfo> closeShift(String shiftId, List<ReadingInput> readings) async {
    _net();
    closedWith = readings;
    return ShiftInfo(
      id: shiftId,
      status: 'CLOSED',
      startedAt: DateTime(2026, 12, 17, 6),
      transactionCount: 3,
      nozzles: openShiftInfo!.nozzles,
      reconciliation: [
        ReconciliationInfo(productName: 'Super', pumpedLiters: 50, loyaltyLiters: 5.71, captureRate: 0.1142, overCaptured: false),
        ReconciliationInfo(productName: 'Gasoil', pumpedLiters: 20, loyaltyLiters: 41.97, captureRate: 2.0985, overCaptured: true),
      ],
    );
  }

  @override
  Future<CustomerSummary> lookup({String? phone, String? qr}) async {
    _net();
    if (phone != '+2250708451212') throw ApiException(404, 'CUSTOMER_NOT_FOUND', 'Aucun client.');
    return CustomerSummary(
      id: 'awa',
      displayName: 'Awa K.',
      maskedPhone: '07 08 •• •• 12',
      tier: 'Gold',
      pointsBalance: 240,
      vehicleType: 'TAXI',
      availableRewards: [RewardInfo(id: 'lavage', name: 'Lavage offert', pointsCost: 200)],
    );
  }

  @override
  Future<TxResult> createTransaction(Map<String, dynamic> tx) async {
    _net();
    if (tx['customerPin'] != '4827') throw ApiException(422, 'PIN_INVALID', 'Code PIN incorrect. Il reste 2 essai(s).');
    sent.add(tx);
    return TxResult(id: tx['id'] as String, amountXof: tx['amountXof'] as int, liters: 13.99, pointsAwarded: 10, newBalance: 250);
  }

  @override
  Future<List<Map<String, dynamic>>> sync(List<Map<String, dynamic>> items) async {
    _net();
    synced.addAll(items);
    return [for (final i in items) {'id': i['id'], 'status': 'VALIDATED'}];
  }

  @override
  Future<bool> ping() async => !offline;

  final redeemed = <String>[];

  @override
  Future<RedemptionResult> redeem({required String customerId, required String rewardId, required String customerPin}) async {
    _net();
    if (customerPin != '4827') throw ApiException(422, 'PIN_INVALID', 'Code PIN incorrect. Il reste 2 essai(s).');
    redeemed.add(rewardId);
    return RedemptionResult(rewardName: 'Lavage offert', pointsSpent: 200, newBalance: 40);
  }
}

void main() {
  useGoogleFonts = false;

  late FakeApi api;
  late AppState state;

  Future<void> start(WidgetTester tester) async {
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    api = FakeApi();
    state = AppState(api: api, store: MemoryStore(), deviceIdOverride: 'device-1');
    await state.load();
    addTearDown(state.logout); // arrête l'envoi automatique
    await tester.pumpWidget(OlaPompisteApp(state: state));
    await tester.enterText(find.byKey(const Key('staffCode')), '104');
    await tester.enterText(find.byKey(const Key('staffPin')), '2580');
    await tester.tap(find.text('Commencer mon service'));
    await tester.pumpAndSettle();
  }

  Future<void> typeAmount10000(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('key-1')));
    await tester.tap(find.text('000'));
    await tester.tap(find.byKey(const Key('key-0')));
    await tester.pump();
  }

  Future<void> typePin(WidgetTester tester, String pin) async {
    for (final d in pin.split('')) {
      await tester.tap(find.byKey(Key('key-$d')));
      await tester.pump();
    }
    await tester.pumpAndSettle();
  }

  testWidgets('Gasoil 10 000 F : 13,99 L, 10 points, PIN faux puis bon PIN', (tester) async {
    await start(tester);
    expect(find.text('Qui est le client\u00a0?'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('phone')), '07 08 45 12 12');
    await tester.tap(find.byKey(const Key('search')));
    await tester.pumpAndSettle();
    expect(find.text('Awa K.'), findsOneWidget);

    await tester.tap(find.byKey(const Key('product-GASOIL')));
    await typeAmount10000(tester);
    expect(find.text('10 000'), findsOneWidget);
    expect(find.textContaining('13,99'), findsOneWidget);
    expect(find.text('+10 pts'), findsOneWidget);

    await tester.tap(find.byKey(const Key('toPin')));
    await tester.pumpAndSettle();
    expect(find.text('À vous, Awa'), findsOneWidget);

    await typePin(tester, '9999');
    expect(find.text('Code PIN incorrect. Il reste 2 essai(s).'), findsOneWidget);

    await typePin(tester, '4827');
    expect(find.text('Passage enregistré'), findsOneWidget);
    expect(find.text('+10'), findsOneWidget);
    expect(api.sent.single, containsPair('amountXof', 10000));
    expect(api.sent.single, containsPair('productId', 'gasoil'));

    await tester.tap(find.byKey(const Key('nextCustomer')));
    await tester.pumpAndSettle();
    expect(find.text('Qui est le client\u00a0?'), findsOneWidget);
    expect(find.textContaining('Awa K.'), findsOneWidget); // derniers passages
  });

  testWidgets('Moto : la somme dépassant le plafond bloque la validation', (tester) async {
    await start(tester);
    api.offline = false;
    await tester.enterText(find.byKey(const Key('phone')), '0708451212');
    await tester.tap(find.byKey(const Key('search')));
    await tester.pumpAndSettle();
    // Awa est en taxi (80 L) : 100 000 F de Gasoil = 139,86 L → bloqué.
    await tester.tap(find.byKey(const Key('product-GASOIL')));
    await tester.tap(find.byKey(const Key('key-1')));
    await tester.tap(find.byKey(const Key('key-0')));
    await tester.tap(find.text('000'));
    await tester.tap(find.byKey(const Key('key-0')));
    await tester.pump();
    expect(find.byKey(const Key('capWarning')), findsOneWidget);
    final button = tester.widget<FilledButton>(find.descendant(of: find.byKey(const Key('toPin')), matching: find.byType(FilledButton)));
    expect(button.onPressed, isNull);
  });

  testWidgets('Sans réseau : le passage est gardé puis envoyé au retour du réseau', (tester) async {
    await start(tester);
    api.offline = true;

    await tester.enterText(find.byKey(const Key('phone')), '07 08 45 12 12');
    await tester.tap(find.byKey(const Key('search')));
    await tester.pumpAndSettle();
    expect(find.text('Client 07 08 45 12 12'), findsOneWidget);

    await typeAmount10000(tester);
    expect(find.text('+10 pts'), findsOneWidget); // calculé sur le téléphone

    await tester.tap(find.byKey(const Key('toPin')));
    await tester.pumpAndSettle();
    await typePin(tester, '4827');
    expect(find.text('Passage gardé'), findsOneWidget);
    expect(state.pendingCount, 1);

    await tester.tap(find.byKey(const Key('nextCustomer')));
    await tester.pumpAndSettle();
    expect(find.text('Hors ligne · 1'), findsOneWidget);

    api.offline = false;
    await state.syncPending();
    await tester.pumpAndSettle();
    expect(state.pendingCount, 0);
    expect(api.synced.single, containsPair('customerPhone', '+2250708451212'));
    expect(api.synced.single, containsPair('offline', true));
    expect(find.text('En ligne'), findsOneWidget);
  });

  testWidgets('Remise d’un cadeau : Lavage offert contre 200 points, avec le PIN du client', (tester) async {
    await start(tester);
    await tester.enterText(find.byKey(const Key('phone')), '07 08 45 12 12');
    await tester.tap(find.byKey(const Key('search')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('giveReward')), findsOneWidget);

    await tester.tap(find.byKey(const Key('giveReward')));
    await tester.pumpAndSettle();
    expect(find.text('Solde après'), findsOneWidget);
    expect(find.text('40 pts'), findsOneWidget);

    await typePin(tester, '9999');
    expect(find.text('Code PIN incorrect. Il reste 2 essai(s).'), findsOneWidget);
    expect(api.redeemed, isEmpty);

    await typePin(tester, '4827');
    expect(find.text('Cadeau remis'), findsOneWidget);
    expect(api.redeemed, ['lavage']);

    await tester.tap(find.byKey(const Key('redeemDone')));
    await tester.pumpAndSettle();
    expect(find.text('Qui est le client\u00a0?'), findsOneWidget);
  });

  testWidgets('Service : ouverture avec les index, puis fermeture avec un écart signalé', (tester) async {
    await start(tester);
    expect(find.text('Service non ouvert : relevez les compteurs'), findsOneWidget);

    await tester.tap(find.byKey(const Key('shiftOpen')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('pump-1')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('index-P1 Super')), '1 000');
    await tester.tap(find.byKey(const Key('openShift')));
    await tester.pumpAndSettle();
    expect(find.text('Index de P1 Gasoil manquant ou mal écrit (ex. 128 453,34).'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('index-P1 Gasoil')), '2 040,5');
    await tester.tap(find.byKey(const Key('openShift')));
    await tester.pumpAndSettle();
    expect(find.text('Service ouvert depuis 06:00 · pompe(s) 1'), findsOneWidget);
    expect(api.openShiftInfo!.nozzles.map((n) => n.start), [1000.0, 2040.5]);

    await tester.tap(find.byKey(const Key('shiftClose')));
    await tester.pumpAndSettle();
    expect(find.text('Début : 2\u00a0040,50 L'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('index-P1 Super')), '1050');
    await tester.enterText(find.byKey(const Key('index-P1 Gasoil')), '2060.5');
    await tester.tap(find.byKey(const Key('closeShift')));
    await tester.pumpAndSettle();
    expect(api.closedWith!.map((r) => r.valueLiters), [1050.0, 2060.5]);
    expect(find.text('Écart à vérifier'), findsOneWidget);
    expect(find.text('ÉCART'), findsOneWidget);
    expect(find.text('11 % clients'), findsOneWidget);

    await tester.tap(find.byKey(const Key('shiftDone')));
    await tester.pumpAndSettle();
    expect(find.text('Service non ouvert : relevez les compteurs'), findsOneWidget);
  });
}
