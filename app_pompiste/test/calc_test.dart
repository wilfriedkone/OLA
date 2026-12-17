import 'package:flutter_test/flutter_test.dart';
import 'package:ola_pompiste/calc.dart';
import 'package:ola_pompiste/format.dart';
import 'package:ola_pompiste/models.dart';
import 'package:ola_pompiste/screens/shift_screen.dart';

final gasoil = Product(id: 'g', code: 'GASOIL', name: 'Gasoil', category: 'FUEL', unit: 'LITER', unitPriceXof: 715);
final boutique = Product(id: 'b', code: 'BOUTIQUE', name: 'Boutique', category: 'SHOP', unit: 'AMOUNT');
final jan = DateTime.utc(2026, 1, 1);

Bootstrap boot() => Bootstrap(
      stationId: 's',
      stationName: 'Ola Latrie',
      products: [gasoil, boutique],
      rules: [
        LoyaltyRule(category: 'FUEL', points: 1, per: 1000, validFrom: jan),
        LoyaltyRule(category: 'SHOP', points: 1, per: 500, validFrom: jan),
      ],
      vehicleLiterCaps: {'MOTO': 15, 'TAXI': 80, 'OTHER': 100},
      rewards: [],
      requireOtpOnAssistedSignup: true,
    );

void main() {
  group('Mêmes calculs que le serveur', () {
    test('litres calculés depuis la somme', () {
      expect(centilitersForAmount(10000, 715), 1399);
      expect(centilitersForAmount(5000, 875), 571);
      expect(centilitersForAmount(2500, 715), 350);
    });

    test('points sur la somme', () {
      final q = localQuote(boot(), gasoil, 10000, vehicleType: 'TAXI');
      expect(q.centiliters, 1399);
      expect(q.points, 10);
      expect(q.overVehicleCap, isFalse);
      expect(localQuote(boot(), gasoil, 2500).points, 2);
      expect(localQuote(boot(), boutique, 3200).points, 6);
      expect(localQuote(boot(), boutique, 3200).centiliters, isNull);
    });

    test('plafond moto', () {
      expect(localQuote(boot(), gasoil, 10000, vehicleType: 'MOTO').overVehicleCap, isFalse); // 13,99 L
      expect(localQuote(boot(), gasoil, 12000, vehicleType: 'MOTO').overVehicleCap, isTrue); // 16,78 L
    });

    test('la règle la plus précise gagne', () {
      final b = boot();
      b.rules.add(LoyaltyRule(productId: 'g', points: 2, per: 1000, validFrom: jan));
      expect(localQuote(b, gasoil, 10000).points, 20);
    });
  });

  group('Formats', () {
    test('montants, litres, téléphone', () {
      expect(formatXof(10000), '10 000 F');
      expect(formatLiters(1399), '13,99 L');
      expect(normalizeCiPhone('07 08 45 12 12'), '+2250708451212');
      expect(normalizeCiPhone('+225 0708451212'), '+2250708451212');
      expect(normalizeCiPhone('070845121'), isNull);
      expect(formatPhone('+2250708451212'), '07 08 45 12 12');
    });
  });

  test('lecture des index de compteur', () {
    expect(parseIndex('128 453,34'), 128453.34);
    expect(parseIndex('128453.3'), 128453.3);
    expect(parseIndex('1\u00a0000'), 1000);
    expect(parseIndex(''), isNull);
    expect(parseIndex('12,345'), isNull); // 3 décimales
    expect(parseIndex('abc'), isNull);
    expect(formatIndex(2040.5), '2\u00a0040,50');
  });
}
