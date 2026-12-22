#!/usr/bin/env bash
# Spielt CooKI nach https://cooki.kieserit.io aus (statische Seite, Webserver Caddy).
# Eigene Instanz: DEPLOY_HOST und DEPLOY_TARGET setzen. Der Ordner wird in einem Schritt ausgetauscht.
set -euo pipefail
HOST="${DEPLOY_HOST:?DEPLOY_HOST setzen, z. B. root@mein-server}"
TARGET="${DEPLOY_TARGET:-/var/www/cooki}"
cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain)" ]; then echo "Abbruch: erst committen." >&2; exit 1; fi
VERSION="$(git describe --tags --always)"
npm test
./scripts/bauen.sh
COPYFILE_DISABLE=1 tar --no-xattrs -C dist -czf - . | ssh "$HOST" "set -e
  rm -rf '$TARGET.new' && mkdir -p '$TARGET.new'
  tar -xzf - -C '$TARGET.new' --no-same-owner
  find '$TARGET.new' -type d -exec chmod 755 {} + && find '$TARGET.new' -type f -exec chmod 644 {} +
  if [ -d '$TARGET' ]; then rm -rf '$TARGET.old' && mv '$TARGET' '$TARGET.old'; fi
  mv '$TARGET.new' '$TARGET' && rm -rf '$TARGET.old'
  echo '$VERSION' > '$TARGET.version'"
echo "Fertig ($VERSION)"
