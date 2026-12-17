#!/bin/sh
set -e
# Met la base à jour (crée la base si elle n'existe pas encore), puis lance le serveur.
./node_modules/.bin/prisma migrate deploy
# Démonstration uniquement : recharge la station Ola Latrie d'exemple (sans effacer l'existant).
if [ "$DEMO_SEED" = "1" ]; then
  node dist/seed/run.js
fi
exec "$@"
