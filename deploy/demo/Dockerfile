# Démonstration OLA STATION (apps pompiste et client en version web + back-office),
# servie derrière un mot de passe. Contexte de construction : racine du dépôt.

# 1. Apps Flutter en version web
FROM ubuntu:24.04 AS flutter
ARG FLUTTER_VERSION=3.50.1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git unzip xz-utils \
  && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${FLUTTER_VERSION}-stable.tar.xz" \
  | tar -xJ -C /opt && git config --global --add safe.directory /opt/flutter
ENV PATH="/opt/flutter/bin:${PATH}"
RUN flutter config --no-analytics --no-cli-animations >/dev/null && flutter precache --web
WORKDIR /src
COPY app_pompiste ./app_pompiste
COPY app_client ./app_client
RUN cd app_pompiste && flutter pub get && flutter build web --release --no-web-resources-cdn \
      --base-href /pompiste/ --dart-define=API_URL=same-origin \
      --dart-define=DEVICE_ID=00000000-0000-4000-8000-000000000020
RUN cd app_client && flutter pub get && flutter build web --release --no-web-resources-cdn \
      --base-href /client/ --dart-define=API_URL=same-origin --dart-define=ORG=ola-latrie

# 2. Back-office (même adresse que le serveur de démonstration)
FROM node:22-bookworm-slim AS admin
WORKDIR /src
COPY admin/package.json admin/package-lock.json ./
RUN npm ci
COPY admin ./
ENV NEXT_PUBLIC_BASE_PATH=/admin NEXT_PUBLIC_API_URL= NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# 3. Petit serveur de démonstration
FROM node:22-bookworm-slim
WORKDIR /app
COPY tools/demo/server.js ./server.js
COPY --from=flutter /src/app_pompiste/build/web ./web/pompiste
COPY --from=flutter /src/app_client/build/web ./web/client
COPY --from=admin /src/out ./web/admin
ENV WEB_DIR=/app/web PORT=8080
RUN mkdir -p /data/sms && chown node:node /data/sms
USER node
EXPOSE 8080
CMD ["node", "server.js"]
