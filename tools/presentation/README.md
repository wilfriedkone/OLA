# Vidéo de présentation OLA STATION

Vidéo verticale (1080×1920, ~2 min) avec voix off féminine, montée à partir de vrais parcours dans les apps.
Résultat : `docs/presentation/OLA-STATION-presentation.mp4`.

## Refaire la vidéo (par exemple avec les vrais prix)

1. Lancer le serveur avec les données de démonstration et `tools/demo/server.js` sur le port 8080.
2. Enregistrer les parcours (un par processus), en haute définition avec l'horodatage des actions :

```bash
for n in pompiste cadeau client; do ONLY=$n node tools/presentation/record.js <dossier>/rec; done
```

3. Assembler chaque parcours en vidéo, puis monter la présentation :

```bash
cd <dossier>/rec && for n in pompiste cadeau client; do ffmpeg -f concat -safe 0 -i $n.ffconcat -vsync cfr -r 30 -pix_fmt yuv420p -c:v libx264 -crf 16 $n.mp4; done
python build_video.py <dossier> <dossier du modèle Kokoro>
```

Voix : Kokoro (Apache 2.0), voix française `ff_siwis` (données SIWIS, CC BY 4.0), créditée en fin de vidéo.
Le texte de la voix off et des sous-titres est dans `build_video.py` (liste `SCENES`).
