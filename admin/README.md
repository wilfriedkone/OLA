# Back-office OLA STATION (Next.js)

L'espace web du gérant : tableau de bord, passages (avec annulation), clients, avis, alertes anti-fraude,
offres et événements, cadeaux, prix du jour, règles de fidélité, personnel et téléphones de la station,
exports Excel.

Site **statique** (`output: 'export'`) : le dossier `out/` se dépose sur n'importe quel hébergement.
Il appelle le serveur OLA STATION (`api/`) avec le jeton du gérant.

## Lancer

```bash
npm install
NEXT_PUBLIC_API_URL=http://localhost:3000 npm run dev
```

Connexion de démonstration : `07 00 00 01 00`, mot de passe `Gerant-Latrie-2026` (après `npm run db:seed` dans `api/`).

## Construire

```bash
NEXT_PUBLIC_API_URL=https://api.exemple.ci npm run build   # résultat dans out/
```

- `NEXT_PUBLIC_API_URL` : adresse du serveur (vide = même adresse que le back-office).
- `NEXT_PUBLIC_BASE_PATH` : si le site est servi dans un sous-dossier (ex. `/admin`).

## Pages

| Page | Contenu |
|---|---|
| `/` | Indicateurs, litres par jour, produits, classement des pompistes, avis |
| `/passages/` | Liste filtrée, annulation avec motif (points retirés), export |
| `/services/` | Services des pompistes : index relevés, photos, litres pompés / litres fidélité, écarts, validation |
| `/clients/`, `/clients/fiche/?id=` | Recherche, fiche (points, niveau, passages, mouvements, avis), blocage |
| `/avis/` | Avis à traiter, note interne, résolu / écarté |
| `/alertes/` | Alertes anti-fraude, vues / fermées |
| `/offres/` | Brouillon, publication, retrait, ciblage par niveau |
| `/cadeaux/` | Catalogue, stock, limite par client |
| `/prix/` | Prix au litre du jour, historique |
| `/fidelite/` | Points par tranche, niveaux, plafonds, contrôles |
| `/personnel/` | Pompistes (code, PIN, numéros interdits, désactivation), téléphones de la station |

## À venir

- Session dans un cookie sécurisé (aujourd'hui : jeton gardé dans l'onglet du navigateur, effacé à la fermeture).
