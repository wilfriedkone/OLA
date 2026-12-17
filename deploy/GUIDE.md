# Mettre OLA STATION en ligne sur un VPS OVH

Guide pas à pas pour un **VPS-1 OVH** (2 vCores, 4 Go de mémoire, 40 Go, Ubuntu 24.04).
Compter environ une heure la première fois, dont 15 à 20 minutes de construction automatique.

Une fois terminé, vous aurez trois adresses en HTTPS :

| Adresse | Pour qui | Contenu |
|---|---|---|
| `https://api.VOTRE-DOMAINE` | les apps pompiste et client | le serveur OLA STATION (vraies données) |
| `https://admin.VOTRE-DOMAINE` | le gérant | le back-office |
| `https://demo.VOTRE-DOMAINE` | vous et le client, pour présenter | la démonstration complète, protégée par mot de passe, sur une base séparée |

> **Règle d'or :** les mots de passe et secrets restent sur le serveur et dans votre gestionnaire de
> mots de passe. Ne les envoyez jamais par WhatsApp, e-mail ou dans une conversation.

---

## Avant de commencer

1. **Le VPS** commandé, avec Ubuntu 24.04. OVH envoie par e-mail l'adresse IP et l'accès `ubuntu`.
2. **Un nom de domaine** (par exemple `ola-station.ci` ou `ola-station.com`), acheté chez OVH ou ailleurs.
3. Un **ordinateur avec un terminal** : PowerShell sous Windows, Terminal sous Mac.

---

## Étape 1 · Faire pointer le domaine vers le VPS

Dans la zone DNS du domaine (chez OVH : *Web Cloud → Noms de domaine → Zone DNS → Ajouter une entrée*),
créez trois enregistrements **A** vers l'adresse IP du VPS :

| Sous-domaine | Type | Cible |
|---|---|---|
| `api` | A | IP du VPS |
| `admin` | A | IP du VPS |
| `demo` | A | IP du VPS |

La prise en compte prend de quelques minutes à quelques heures. Vérification depuis votre ordinateur :
`ping api.VOTRE-DOMAINE` doit répondre avec l'IP du VPS.

## Étape 2 · Se connecter au VPS

```bash
ssh ubuntu@IP_DU_VPS
```

Au premier accès, changez le mot de passe reçu par e-mail si on vous le demande.
Toutes les commandes suivantes se tapent **sur le VPS**.

## Étape 3 · Préparer le serveur (une seule fois)

Mises à jour, pare-feu (seuls SSH, HTTP et HTTPS sont ouverts) et mises à jour de sécurité automatiques :

```bash
sudo apt update && sudo apt -y upgrade
```

```bash
sudo apt install -y ufw unattended-upgrades git
```

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443 && sudo ufw --force enable
```

Mémoire de secours de 2 Go (utile pendant la construction des apps) :

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Installer Docker (script officiel), puis se reconnecter pour l'utiliser sans `sudo` :

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
sudo usermod -aG docker ubuntu && exit
```

Reconnectez-vous avec `ssh ubuntu@IP_DU_VPS`, puis vérifiez : `docker run --rm hello-world`.

## Étape 4 · Récupérer le code (dépôt privé)

Le VPS reçoit une **clé de lecture seule** sur le dépôt : il peut télécharger le code, jamais le modifier.

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/ola_deploy -C "vps-ola"
```

```bash
cat ~/.ssh/ola_deploy.pub
```

Copiez la ligne affichée (elle commence par `ssh-ed25519`). Sur GitHub : dépôt **OLA → Settings →
Deploy keys → Add deploy key**, titre `VPS OVH`, collez la ligne, **ne cochez pas** « Allow write access ».

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/ola_deploy\n' >> ~/.ssh/config
```

```bash
sudo mkdir -p /opt/ola && sudo chown ubuntu:ubuntu /opt/ola && git clone git@github.com:wilfriedkone/OLA.git /opt/ola
```

Répondez `yes` à la question sur l'empreinte de github.com.

## Étape 5 · Créer les secrets

```bash
cd /opt/ola/deploy && ./preparer.sh
```

Le script demande le domaine et une adresse e-mail, crée le fichier `.env` avec des secrets aléatoires
et affiche **une seule fois** le mot de passe de la démonstration : notez-le dans votre gestionnaire
de mots de passe.

## Étape 6 · Lancer OLA STATION

```bash
cd /opt/ola/deploy && docker compose up -d --build
```

La première fois, la construction dure 15 à 20 minutes (téléchargement de Flutter pour la démonstration).
Ensuite, vérifiez que tout tourne :

```bash
docker compose ps
```

Les services `db`, `api`, `caddy`, `api-demo` et `demo` doivent être `running` (`healthy` pour `db` et `api`).
Les certificats HTTPS sont obtenus automatiquement en une minute environ. Test :

```bash
curl https://api.VOTRE-DOMAINE/health
```

## Étape 7 · Créer la vraie station

Remplacez les valeurs entre guillemets (nombre de pompes, nom et téléphone du gérant) :

```bash
cd /opt/ola/deploy && docker compose exec -e ORG_NAME="Ola Latrie" -e ORG_SLUG=ola-latrie -e STATION_NAME="Ola Latrie" -e STATION_CITY=Abidjan -e PUMPS=3 -e MANAGER_FIRST_NAME="Prénom" -e MANAGER_LAST_NAME="Nom" -e MANAGER_PHONE="07 00 00 00 00" api node dist/setup/init-station.js
```

Le script affiche **une seule fois** :

- le mot de passe du gérant pour le back-office (à lui remettre en main propre) ;
- son code et son PIN pompiste ;
- l'identifiant du premier téléphone de la station (à saisir au premier lancement de l'app pompiste).

Puis, dans `https://admin.VOTRE-DOMAINE`, le gérant saisit les prix du jour, crée les pompistes,
règle les points, les niveaux et les cadeaux. Les valeurs de points créées par le script sont
provisoires (voir `docs/04-valeurs-a-confirmer.md`).

## Étape 8 · Sauvegarde automatique chaque nuit

```bash
sudo mkdir -p /var/backups/ola && sudo chown ubuntu:ubuntu /var/backups/ola && /opt/ola/deploy/backup.sh
```

Si la commande affiche `OK`, programmez-la chaque nuit à 2 h 30 :

```bash
(crontab -l 2>/dev/null; echo '30 2 * * * /opt/ola/deploy/backup.sh >> /var/backups/ola/journal.log 2>&1') | crontab -
```

Les 14 dernières nuits sont gardées dans `/var/backups/ola` (base de données + photos des compteurs).

**Important :** ces sauvegardes sont sur le même VPS. Si le VPS est perdu, elles le sont aussi.
Une fois par semaine, rapatriez-les sur votre ordinateur (commande à taper **sur votre ordinateur**) :

```bash
scp -r ubuntu@IP_DU_VPS:/var/backups/ola ./sauvegardes-ola
```

ou activez l'option « Sauvegarde automatisée » du VPS dans l'espace client OVH.

---

## Au quotidien

**Mettre à jour** après une nouvelle version sur GitHub (les données sont conservées,
la base est mise à niveau automatiquement) :

```bash
cd /opt/ola && git pull && cd deploy && docker compose up -d --build
```

**Voir les journaux** du serveur : `docker compose logs -f --tail 100 api`

**Redémarrer** : `docker compose restart api`

**Place disque** : `df -h /` et `docker system df`. Pour libérer les anciennes images et le cache de
construction après plusieurs mises à jour (quelques Go) : `docker image prune -f && docker builder prune -f`.

**Remettre la démonstration à zéro** (n'affecte jamais les vraies données) :

```bash
cd /opt/ola/deploy && docker compose stop api-demo && docker compose exec db dropdb -U ola ola_demo && docker compose up -d api-demo
```

**Retirer la démonstration** quand elle ne sert plus : supprimez le bloc `demo.{$DOMAIN}` de
`caddy/Caddyfile` et les services `api-demo` et `demo` de `docker-compose.yml`, puis
`docker compose up -d --build --remove-orphans`.

## Restaurer une sauvegarde

À faire seulement en cas de problème grave. Choisissez la date dans `/var/backups/ola`.

```bash
cd /opt/ola/deploy && docker compose stop api
```

```bash
docker compose exec -T db pg_restore -U ola -d ola_station --clean --if-exists < /var/backups/ola/ola_station_AAAA-MM-JJ_HHMM.dump
```

```bash
docker compose run --rm --no-deps -T --entrypoint tar api -C /data -xzf - < /var/backups/ola/photos_AAAA-MM-JJ_HHMM.tar.gz
```

```bash
docker compose start api
```

Sur un **nouveau VPS** : refaire les étapes 1 à 6 en recopiant l'ancien fichier `.env`
(mêmes secrets, sinon toutes les connexions sont à refaire), puis restaurer comme ci-dessus.
Le fichier `.env` doit donc lui aussi être gardé en lieu sûr.

---

## Ce qui reste à brancher

- **SMS réels** : tant qu'aucun fournisseur n'est choisi, les codes de connexion de l'app client
  ne partent pas. Ils s'affichent dans les journaux : `docker compose logs api | grep SMS`.
  Les inscriptions faites **par le pompiste** fonctionnent normalement.
- **App Android** : elle est construite avec l'adresse `https://api.VOTRE-DOMAINE`, une fois le
  domaine choisi.
