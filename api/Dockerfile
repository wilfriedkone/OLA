# Serveur OLA STATION (NestJS + Prisma) pour la production.
FROM ubuntu:24.04 AS base
# Ubuntu 24.04 (comme le VPS) + Node.js 22 officiel recopié de l'image node.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-bookworm-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM base
ENV NODE_ENV=production
WORKDIR /app
# Le client Prisma généré et la commande prisma (migrations au démarrage) restent dans node_modules.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY prisma ./prisma
COPY package.json docker-entrypoint.sh ./
RUN mkdir -p /data/uploads /data/sms && chown -R ubuntu:ubuntu /data
# Utilisateur sans droits d'administration (uid 1000, comme dans l'image de démonstration).
USER ubuntu
ENV UPLOAD_DIR=/data/uploads PORT=3000 NPM_CONFIG_UPDATE_NOTIFIER=false
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
