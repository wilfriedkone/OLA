# App pompiste OLA STATION (Flutter)

L'app que le pompiste utilise à la pompe : identifier le client (QR ou numéro), taper la somme donnée,
faire valider par le PIN du client, voir les points gagnés. Fonctionne sans réseau : les passages sont
gardés dans le téléphone (stockage chiffré) et envoyés automatiquement au retour du réseau.

## Écrans

| Écran | Fichier |
|---|---|
| Connexion du pompiste (code + PIN) | `lib/screens/login_screen.dart` |
| Qui est le client ? (QR, numéro, derniers passages) | `lib/screens/identify_screen.dart` |
| Scan du QR code | `lib/screens/scan_screen.dart` |
| Nouveau client (numéro, prénom, véhicule, code SMS, PIN choisi par le client) | `lib/screens/signup_screen.dart` |
| Saisie de la somme (litres et points calculés) | `lib/screens/entry_screen.dart` |
| PIN du client (écran ambre : « c'est au client ») | `lib/screens/pin_screen.dart` |
| Passage enregistré / gardé hors ligne | `lib/screens/success_screen.dart` |
| Ouvrir / fermer son service (index des compteurs, photo, bilan) | `lib/screens/shift_screen.dart` |
| Remettre un cadeau | `lib/screens/redeem_screen.dart` |

Les calculs de `lib/calc.dart` sont identiques à ceux du serveur (`api/src/domain`) : le récapitulatif
s'affiche immédiatement, même sans réseau. Le serveur reste celui qui décide.

## Lancer

Prérequis : Flutter 3.50, le serveur `api/` démarré avec les données de démonstration.

```bash
flutter pub get
flutter test
flutter run -d chrome --dart-define=API_URL=http://localhost:3000 --dart-define=DEVICE_ID=00000000-0000-4000-8000-000000000020
```

Connexion de démonstration : pompiste Yao, code `104`, PIN `2580`.

Sur Android (une fois le serveur hébergé) :

```bash
flutter build apk --dart-define=API_URL=https://<adresse-du-serveur> --dart-define=DEVICE_ID=<id du téléphone>
```
