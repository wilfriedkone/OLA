#!/bin/sh
# Sauvegarde quotidienne : bases de données + photos des compteurs. Garde 14 jours.
# Installée dans cron par le guide :  30 2 * * * /opt/ola/deploy/backup.sh >> /var/log/ola-backup.log 2>&1
set -e
cd "$(dirname "$0")"
DEST=${BACKUP_DIR:-/var/backups/ola}
KEEP_DAYS=${KEEP_DAYS:-14}
STAMP=$(date +%Y-%m-%d_%H%M)
mkdir -p "$DEST"
chmod 700 "$DEST"

docker compose exec -T db pg_dump -U ola -Fc ola_station > "$DEST/ola_station_$STAMP.dump"
docker compose exec -T api tar -C /data -czf - uploads > "$DEST/photos_$STAMP.tar.gz"

# Vérification : une sauvegarde vide ou illisible est une sauvegarde ratée.
[ -s "$DEST/ola_station_$STAMP.dump" ] || { echo "$STAMP ÉCHEC : sauvegarde de la base vide"; exit 1; }
docker compose exec -T db pg_restore --list < "$DEST/ola_station_$STAMP.dump" > /dev/null

find "$DEST" -type f \( -name 'ola_station_*.dump' -o -name 'photos_*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
echo "$STAMP OK : $(du -h "$DEST/ola_station_$STAMP.dump" | cut -f1) base, $(du -h "$DEST/photos_$STAMP.tar.gz" | cut -f1) photos"
