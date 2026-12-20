#!/usr/bin/env bash
# Despliegue de Manicuba en alwaysdata (hosting compartido, sin Docker ni Redis).
# Uso: ssh CUENTA@ssh-CUENTA.alwaysdata.net 'bash ~/www/manicuba/deploy/alwaysdata/deploy.sh'
# Guia completa: docs/DESPLIEGUE_ALWAYSDATA.md
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/www/manicuba}"
VENV="${VENV:-$HOME/venv-manicuba}"
BRANCH="${BRANCH:-main}"
SKIP_WEB="${SKIP_WEB:-0}"   # SKIP_WEB=1 si solo cambio el servidor (ahorra el build de Next)

cd "$APP_DIR"
echo "→ Actualizando codigo ($BRANCH)"
git fetch origin "$BRANCH"
git reset --hard "origin/$BRANCH"

echo "→ Servidor: dependencias y migraciones"
# shellcheck disable=SC1091
source "$VENV/bin/activate"
pip install --quiet --upgrade pip
pip install --quiet -e server
cd server
export DJANGO_SETTINGS_MODULE=manicuba.settings.prod
python manage.py migrate_schemas --shared --noinput
python manage.py migrate_schemas --tenant --noinput
python manage.py check --deploy --fail-level ERROR
cd ..

if [ "$SKIP_WEB" != "1" ]; then
  echo "→ Web: dependencias y build (tarda unos minutos)"
  cd web
  [ -f .env ] || { echo "Falta web/.env (ver deploy/alwaysdata/env.web.example)"; exit 1; }
  export BUILD_ID="$(git rev-parse --short HEAD)"
  export NEXT_TELEMETRY_DISABLED=1
  # pnpm respeta el archivo de bloqueo del repo; npx lo trae si la cuenta no lo tiene.
  PNPM="$(command -v pnpm || echo 'npx --yes pnpm@9')"
  $PNPM install --frozen-lockfile
  NODE_OPTIONS="--max-old-space-size=${NODE_MEM_MB:-768}" $PNPM build
  cd ..
fi

echo "✓ Listo ($(git rev-parse --short HEAD)). Reinicia los dos sitios en el panel: Web → Sites → ⟳ Restart"
