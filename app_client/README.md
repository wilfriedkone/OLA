# App client OLA STATION (Flutter)

L'app des clients de la station : carte de fidélité avec QR code, points, niveau, historique des
passages, avis sur le pompiste, cadeaux, offres et événements.

## Écrans

| Écran | Fichier |
|---|---|
| Bienvenue : numéro, puis code SMS | `lib/screens/welcome_screen.dart` |
| Créer ma carte : prénom, véhicule, code secret, conditions | `lib/screens/register_screen.dart` |
| Ma carte, Historique, Cadeaux, Offres (onglets) | `lib/screens/home_screen.dart` |
| Noter un passage (avis privé) | `lib/screens/review_screen.dart` |

Un client inscrit à la pompe retrouve ses points en se connectant avec le même numéro.
La session est gardée dans le téléphone (stockage chiffré) et renouvelée automatiquement.

## Lancer

```bash
flutter pub get
flutter test
flutter run -d chrome --dart-define=API_URL=http://localhost:3000 --dart-define=ORG=ola-latrie
```

En développement, les codes SMS s'affichent dans les journaux du serveur.

## À venir

- Notifications push (Firebase), modification du profil et des préférences.
- Retrait d'un cadeau à la pompe (côté app pompiste et serveur).
