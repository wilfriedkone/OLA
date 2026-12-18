# OLA CLUB

OLA CLUB (projet « OLA STATION ») : application de fidélisation pour stations-service, pensée pour le terrain ouest-africain : paiement au pompiste, pas de reçu, clients avec ou sans smartphone, réseau instable.

Site pilote : **Ola Latrie, Abidjan**. Architecture multi-stations et multi-enseignes dès le départ.

## Principe

1. Le client est identifié par son **numéro de téléphone** (ou son QR code s'il a un smartphone).
2. Le pompiste saisit le produit et la quantité, l'app calcule le montant et les points.
3. **Le client confirme avec son PIN** sur le téléphone du pompiste.
4. En fin de service, les **index des pompes** sont comparés aux litres saisis : les litres fidélité ne peuvent pas dépasser les litres pompés.

## Organisation du dépôt

| Dossier | Contenu | Techno |
|---|---|---|
| `api/` | Serveur, base de données, règles métier | NestJS + PostgreSQL (Prisma) |
| `admin/` | Back-office du gérant | Next.js |
| `app_pompiste/` | App des pompistes, fonctionne hors ligne | Flutter |
| `app_client/` | App des clients | Flutter |
| `docs/` | Règles métier, modèle de données, contrat d'API | |
| `deploy/` | Mise en ligne sur un VPS : HTTPS, sauvegardes, [guide pas à pas](deploy/GUIDE.md) | Docker Compose + Caddy |

## Documents de référence

- [Règles métier](docs/01-regles-metier.md) : comment le système calcule et contrôle.
- [Modèle de données](docs/02-modele-donnees.md) : les tables et les garanties.
- [Contrat d'API](docs/api/openapi.yaml) : les échanges entre les apps et le serveur (OpenAPI 3.1).
- [Schéma Prisma](api/prisma/schema.prisma) : source de vérité de la base.
- [Charte graphique](docs/03-charte-graphique.md) : nom OLA CLUB, couleurs du logo OLA, typographie ([captures](docs/captures/ola-club-v0.2.png)).
- [Valeurs à confirmer](docs/04-valeurs-a-confirmer.md) : prix, points, plafonds et seuils en attente du client.

## Avancement

- [x] **Étape 1** : modèle de données, règles métier, contrat d'API
- [x] Étape 1 bis : charte graphique et maquettes (docs/03-charte-graphique.md)
- [ ] **Étape 2** : serveur + app pompiste
  - [x] Socle NestJS + PostgreSQL, migration initiale, route `/health`
  - [x] Règles métier codées et testées (litres calculés, points, visites, contrôles, PIN, rapprochement)
  - [x] Inscription par code SMS (app client et à la pompe), connexion des pompistes
  - [x] Passage avec PIN client, points, registre, anti-doublon, mode hors ligne, alertes
  - [x] Espace client : profil, QR code, historique, points
  - [ ] Fournisseur SMS réel, cadeaux, avis, services et index, back-office
  - [x] App pompiste Flutter v0.1 : connexion, identification, inscription express, saisie de la somme, PIN client, hors ligne ([captures](docs/captures/app-pompiste-v0.1.png))
  - [ ] Fichier Android (.apk) : après l'hébergement du serveur
- [ ] **Étape 3** : app client + back-office
  - [x] App client Flutter v0.1 : connexion par SMS, inscription, ma carte (QR, points, niveau), historique, avis, cadeaux, offres ([captures](docs/captures/app-client-v0.1.png))
  - [x] Serveur : cadeaux, offres et événements ciblés par niveau, avis avec alerte au gérant, SMS au client si un passage hors ligne est refusé
  - [x] Remise des cadeaux à la pompe : PIN du client, stock, limite par client, niveau, journal d'audit ([captures](docs/captures/cadeau-pompe-v0.1.png))
  - [x] Back-office du gérant v0.1 : tableau de bord, passages et annulation, clients, avis, alertes, offres, cadeaux, prix, règles de fidélité, personnel et téléphones, exports ([captures](docs/captures/back-office-v0.1.png))
  - [x] Fin de service et relevé des compteurs : index de début et de fin avec photo, rapprochement litres pompés / litres fidélité, alerte en cas d'écart, taux de capture ([captures](docs/captures/fin-de-service-v0.1.png))
- [ ] **Hébergement** (VPS OVH)
  - [x] Fichiers de mise en ligne testés : serveur, back-office et démonstration protégée en HTTPS automatique, sauvegarde quotidienne et restauration, création de la vraie station ([guide](deploy/GUIDE.md))
  - [ ] Installation sur le VPS, puis fichier Android (.apk) avec l'adresse définitive
- [ ] **Étape 4** : test réel à Ola Latrie

## Démarrer (serveur)

Prérequis : Node.js 22, Docker (pour la base locale).

```bash
cd api
cp .env.example .env
docker compose up -d
npm install
npm run db:migrate
npm test
npm run build && npm start
```

Vérifier : `http://localhost:3000/health` doit répondre `{"status":"ok","database":"ok"}`.

Données de démonstration (prix, points et seuils d'EXEMPLE) :

```bash
npm run db:seed
```

| Accès | Valeur |
|---|---|
| Enseigne (en-tête `X-Ola-Org` de l'app client) | `ola-latrie` |
| Téléphone de la station (`deviceId`) | `00000000-0000-4000-8000-000000000020` |
| Pompiste Yao | code `104`, PIN `2580` |
| Pompiste Mariam | code `105`, PIN `3691` |

En développement, les SMS ne partent pas : les codes s'affichent dans les journaux du serveur.

Démonstration des deux apps à une seule adresse (après `flutter build web` des deux apps avec
`--base-href /pompiste/` ou `/client/` et `--dart-define=API_URL=same-origin`) :

```bash
node tools/demo/server.js 8080 3000 <journal-du-serveur.log>
```

Puis ouvrir `http://localhost:8080/` : liens vers les apps, accès de démonstration et page des codes SMS.

Tests :

```bash
npm test            # règles métier
npm run test:e2e    # parcours complets sur une base PostgreSQL de test (DATABASE_URL_TEST)
```
