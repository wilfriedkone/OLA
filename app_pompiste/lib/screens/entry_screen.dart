import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../app_state.dart';
import '../calc.dart';
import '../format.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'pin_screen.dart';
import 'redeem_screen.dart';

/// Écran 2 : le pompiste tape la SOMME donnée par le client. Litres et points sont calculés.
class EntryScreen extends StatefulWidget {
  const EntryScreen({super.key, required this.customer});
  final CustomerSummary customer;

  @override
  State<EntryScreen> createState() => _EntryScreenState();
}

class _EntryScreenState extends State<EntryScreen> {
  static const _maxDigits = 7; // jusqu'à 9 999 999 F
  String _digits = '';
  Product? _product;
  String _payment = 'CASH';

  int get _amount => int.tryParse(_digits) ?? 0;

  void _type(String d) {
    setState(() {
      final next = (_digits + d).replaceFirst(RegExp(r'^0+'), '');
      if (next.length <= _maxDigits) _digits = next;
    });
  }

  void _backspace() => setState(() => _digits = _digits.isEmpty ? '' : _digits.substring(0, _digits.length - 1));

  @override
  Widget build(BuildContext context) {
    final boot = context.watch<AppState>().boot;
    if (boot == null) {
      return const Scaffold(body: Center(child: Text('Données de la station indisponibles. Reconnectez-vous avec du réseau.')));
    }
    final products = boot.products;
    final product = _product ?? products.firstWhere((p) => p.isFuel, orElse: () => products.first);
    final quote = localQuote(boot, product, _amount, vehicleType: widget.customer.vehicleType);
    final missingPrice = product.isFuel && product.unitPriceXof == null;
    final canSubmit = _amount > 0 && !quote.overVehicleCap && !missingPrice && !widget.customer.pinLocked;

    return Scaffold(
      body: Column(
        children: [
          StationHeader(title: 'Nouveau passage', onBack: () => Navigator.of(context).pop()),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  CustomerCard(
                    customer: widget.customer,
                    onGift: widget.customer.availableRewards.isNotEmpty && !widget.customer.isOffline
                        ? () => Navigator.of(context).push(MaterialPageRoute<void>(
                              builder: (_) => RedeemScreen(
                                customerId: widget.customer.id!,
                                customerName: widget.customer.displayName,
                                rewards: widget.customer.availableRewards,
                                balance: widget.customer.pointsBalance,
                              ),
                            ))
                        : null,
                  ),
                  if (widget.customer.pinLocked) ...[
                    const SizedBox(height: 8),
                    const Text('Compte bloqué quelques minutes après 3 codes faux. Réessayez plus tard.',
                        style: TextStyle(color: Ola.red, fontWeight: FontWeight.w600)),
                  ],
                  const SizedBox(height: 10),
                  Row(children: [
                    for (final p in products.take(4)) ...[
                      if (p != products.first) const SizedBox(width: 8),
                      Expanded(child: ChoiceTile(key: Key('product-${p.code}'), label: p.name, selected: p.id == product.id, onTap: () => setState(() => _product = p))),
                    ],
                  ]),
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                    decoration: BoxDecoration(color: Ola.surface, borderRadius: BorderRadius.circular(16), border: Border.all(color: Ola.green, width: 2)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text('Somme donnée par le client', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Ola.muted)),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          crossAxisAlignment: CrossAxisAlignment.baseline,
                          textBaseline: TextBaseline.alphabetic,
                          children: [
                            Flexible(
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: Alignment.centerRight,
                                child: Text(_amount == 0 ? '0' : groupThousands(_amount),
                                    key: const Key('amount'),
                                    style: TextStyle(fontSize: 48, fontWeight: FontWeight.w800, fontFeatures: tabular, color: _amount == 0 ? Ola.line : Ola.ink)),
                              ),
                            ),
                            const SizedBox(width: 8),
                            const Text('F', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: Ola.muted)),
                          ],
                        ),
                        const Divider(color: Ola.ground, height: 16),
                        Row(children: [
                          Expanded(
                            child: Text(
                              key: const Key('liters'),
                              missingPrice
                                  ? 'Prix du jour manquant : prévenez le gérant'
                                  : quote.centiliters != null
                                      ? '= ${formatLiters(quote.centiliters!)} de ${product.name} à ${formatXof(product.unitPriceXof!)}/L'
                                      : product.isFuel
                                          ? '${product.name} à ${formatXof(product.unitPriceXof!)}/L'
                                          : product.name,
                              style: TextStyle(fontSize: 14, color: missingPrice ? Ola.red : Ola.muted),
                            ),
                          ),
                          Text('+${quote.points} pts', key: const Key('points'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Ola.green, fontFeatures: tabular)),
                        ]),
                        if (quote.overVehicleCap) ...[
                          const SizedBox(height: 6),
                          Text('Trop pour ce véhicule (${quote.capLiters} L maximum). Vérifiez la somme.',
                              key: const Key('capWarning'), style: const TextStyle(color: Ola.red, fontWeight: FontWeight.w700)),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                  NumberPad(
                    onDigit: _type,
                    onBackspace: _backspace,
                    leftKey: Material(
                      color: Ola.surface,
                      borderRadius: BorderRadius.circular(14),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _type('000'),
                        child: const Center(child: Text('000', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700))),
                      ),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    const Text('Paiement :', style: TextStyle(color: Ola.muted)),
                    _PayChip(label: 'Espèces', selected: _payment == 'CASH', onTap: () => setState(() => _payment = 'CASH')),
                    _PayChip(label: 'Mobile Money', selected: _payment == 'MOBILE_MONEY', onTap: () => setState(() => _payment = 'MOBILE_MONEY')),
                  ]),
                ],
              ),
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(16, 10, 16, 16 + MediaQuery.paddingOf(context).bottom),
            child: BigButton(
              key: const Key('toPin'),
              label: 'Faire valider par le client',
              onPressed: canSubmit
                  ? () => Navigator.of(context).push(MaterialPageRoute<void>(
                        builder: (_) => PinScreen(
                          draft: TxDraft(customer: widget.customer, product: product, amountXof: _amount, paymentMethod: _payment),
                          quote: quote,
                        ),
                      ))
                  : null,
            ),
          ),
        ],
      ),
    );
  }
}

class _PayChip extends StatelessWidget {
  const _PayChip({required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => onTap(),
      showCheckmark: false,
      selectedColor: Ola.ink,
      backgroundColor: Ola.surface,
      labelStyle: TextStyle(color: selected ? Colors.white : Ola.ink, fontWeight: FontWeight.w700),
      shape: StadiumBorder(side: BorderSide(color: selected ? Ola.ink : Ola.line)),
    );
  }
}

