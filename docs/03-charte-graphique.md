# Charte graphique — OLA CLUB (v0.2)

Nom de l'application : **OLA CLUB**, le programme de fidélité des stations OLA. Couleurs reprises du logo OLA
(bleu profond et orange). Si d'autres stations OLA rejoignent le programme, le nom de la station s'affichera
sous « OLA CLUB » ; pour la station pilote Ola Latrie, on garde « OLA CLUB » seul.

Principe : **lisible en plein soleil, utilisable d'une main, sur des téléphones Android d'entrée de gamme.**

## Couleurs

| Rôle | Nom | Hex | Usage |
|---|---|---|---|
| Primaire | Bleu OLA | `#1F4A9E` | Actions principales, en-têtes (foncé `#163675`, clair `#E6EDF8`) |
| Accent | Orange OLA | `#F38B23` | Points, cadeaux, écran remis au client (PIN) |
| Texte sur fond orange clair | Orange foncé | `#A4520A` | Dates, mentions sur `#FEEBD8` ou sur blanc |
| Texte | Encre | `#14213D` | Tout le texte principal |
| Texte secondaire | Gris bleu | `#4C5770` | Libellés, aides |
| Fond | Fond | `#F3F6FB` | Fond des écrans |
| Surface | Blanc | `#FFFFFF` | Cartes, champs |
| Bordure | | `#D9DFEA` | Champs, boutons non sélectionnés |
| Succès | Vert | `#1E8A4C` | En ligne, passage validé, statut « actif » (fond `#E3F3E9`) |
| Info | Bleu ciel | `#0E7FB8` | Hors ligne, passages en attente (fond `#E1F1FA`) |
| Alerte | Rouge | `#B3261E` | Erreurs, alertes critiques (fond `#FBE9E7`) |
| Fond points | Orange clair | `#FEEBD8` | Carte client, cadeaux |

Niveaux (fond / texte) : Bronze `#F3E3D3` / `#7A4519` · Silver `#E4E8EB` / `#3E4850` · Gold `#F8EAC4` / `#7A5A00`.

Règle : jamais de texte orange `#F38B23` sur blanc (contraste insuffisant). L'orange s'utilise en fond,
sur fond sombre, ou en `#A4520A` pour du texte.

## Typographie

| Usage | Police | Graisse | Taille |
|---|---|---|---|
| Titres | Bricolage Grotesque | 800 | 28–34 px |
| Sous-titres | Bricolage Grotesque | 600 | 20–22 px |
| Texte | Inter | 400–600 | 16 px minimum dans les apps mobiles |
| Montants, litres, points | Inter | 700–800 | chiffres alignés (`tabular-nums`) |

## Formats

- Montants : FCFA entiers, espace entre les milliers, suffixe `F` : `13 125 F`.
- Litres : 2 décimales maximum, virgule : `11,43 L`.
- Téléphone : `07 08 45 12 12`, masqué côté pompiste : `07 08 •• •• 12`.

## Composants et tailles

| Élément | App pompiste | App client |
|---|---|---|
| Bouton d'action principal | 64 px de haut, rayon 16 | 60 px, rayon 16 |
| Autres boutons, choix produit | 52–56 px | 44–52 px |
| Touches du clavier PIN | 68 px | — |
| Touches du clavier de saisie de la somme | 56 px | — |
| Champ de saisie | 60 px, bordure 2 px | 52 px |
| Rayon des cartes | 14–20 px | 18–22 px |

## Règles terrain

1. **Plein soleil** : texte encre sur fond clair, contraste 7:1 minimum pour les infos importantes.
2. **Une main** : l'action principale est toujours en bas de l'écran.
3. **Le téléphone change de main** : l'écran PIN passe en ambre pour signaler « c'est au client ».
4. **Réseau visible** : badge « En ligne » ou « Hors ligne · N » toujours affiché chez le pompiste.

## Les écrans de la v0.1

| Écran | Rôle |
|---|---|
| Pompiste 1 · Identifier | Scanner le QR ou taper le numéro, ou inscrire un nouveau client |
| Pompiste 2 · Saisir | Produit, somme tapée au clavier, litres calculés (2 décimales), points calculés sur la somme |
| Pompiste 3 · PIN | Le client vérifie le récapitulatif et tape son code |
| Pompiste 4 · Confirmé | Points gagnés, nouveau solde, cadeau disponible |
| Client 1 · Ma carte | QR code, solde, niveau, prochain cadeau, événement |
| Client 2 · Avis | Note du pompiste, étiquettes, commentaire privé |
| Back-office · Tableau de bord | Indicateurs, taux de capture, alertes, avis, classement des pompistes |
