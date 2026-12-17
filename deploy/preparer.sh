#!/bin/sh
# Crée deploy/.env avec des secrets aléatoires. À lancer une seule fois sur le serveur.
set -e
cd "$(dirname "$0")"
if [ -f .env ]; then
  echo "Le fichier .env existe déjà : rien n'a été modifié."
  exit 1
fi
printf "Nom de domaine (ex. ola-station.ci) : "; read -r DOMAIN
printf "Adresse e-mail pour les certificats HTTPS : "; read -r ACME_EMAIL
DEMO_PASSWORD=$(openssl rand -base64 12 | tr -d '/+=')
DEMO_HASH=$(docker run --rm caddy:2.10-alpine caddy hash-password --plaintext "$DEMO_PASSWORD")
umask 077
cat > .env <<EOT
DOMAIN=$DOMAIN
ACME_EMAIL=$ACME_EMAIL
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
OTP_PEPPER=$(openssl rand -hex 32)
DEMO_JWT_SECRET=$(openssl rand -hex 32)
DEMO_OTP_PEPPER=$(openssl rand -hex 32)
DEMO_USER=demo
DEMO_PASSWORD_HASH='$DEMO_HASH'
CADDY_GLOBAL_EXTRA=
EOT
echo
echo "Fichier .env créé (lisible par vous seul)."
echo "Accès à la démonstration https://demo.$DOMAIN"
echo "  utilisateur  : demo"
echo "  mot de passe : $DEMO_PASSWORD   ← NOTEZ-LE MAINTENANT, il ne sera plus affiché"
