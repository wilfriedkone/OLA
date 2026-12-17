# Caddy : HTTPS automatique (Let's Encrypt) + back-office statique.
# Contexte de construction : racine du dépôt.
FROM node:22-bookworm-slim AS admin
ARG API_URL
WORKDIR /src
COPY admin/package.json admin/package-lock.json ./
RUN npm ci
COPY admin ./
ENV NEXT_PUBLIC_API_URL=${API_URL} NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_API_URL" && npm run build

FROM caddy:2.10-alpine
COPY deploy/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=admin /src/out /srv/admin
