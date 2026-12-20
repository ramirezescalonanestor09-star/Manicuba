#!/usr/bin/env bash
# Despliegue de Manicuba en alwaysdata (hosting compartido, sin Docker ni Redis).
# Uso: ssh CUENTA@ssh-CUENTA.alwaysdata.net 'bash ~/www/manicuba/deploy/alwaysdata/deploy.sh'
# Guia completa: docs/DESPLIEGUE_ALWAYSDATA.md
#
# Pensado para cuentas con poco disco: el servidor instala solo lo imprescindible y la web
# llega ya compilada desde otra rama (no se instala node_modules ni se compila aqui).
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/www/manicuba}"
WEB_DIR="${WEB_DIR:-$HOME/www/manicuba-web}"
VENV="${VENV:-$HOME/venv-manicuba}"
BRANCH="${BRANCH:-claude/pruebas-alwaysdata}"
WEB_BRANCH="${WEB_BRANCH:-claude/pruebas-alwaysdata-web}"

cd "$APP_DIR"
echo "→ Actualizando codigo ($BRANCH)"
git fetch --depth 1 origin "$BRANCH"
git reset --hard FETCH_HEAD

echo "→ Servidor: dependencias (version ligera) y migraciones"
[ -f server/.env ] || { echo "Falta server/.env (ver deploy/alwaysdata/env.server.example)"; exit 1; }
# shellcheck disable=SC1091
source "$VENV/bin/activate"
pip install --quiet --no-cache-dir -r deploy/alwaysdata/requirements.txt
cd server
export DJANGO_SETTINGS_MODULE=manicuba.settings.prod
python manage.py migrate_schemas --shared --noinput
python manage.py migrate_schemas --tenant --noinput
python manage.py check --deploy --fail-level ERROR
cd ..

echo "→ Web ya compilada ($WEB_BRANCH)"
REPO_URL="$(git remote get-url origin)"
if [ -d "$WEB_DIR/.git" ]; then
  git -C "$WEB_DIR" fetch --depth 1 origin "$WEB_BRANCH"
  git -C "$WEB_DIR" reset --hard FETCH_HEAD
  # Sin esto cada version antigua de la web seguiria ocupando disco.
  git -C "$WEB_DIR" reflog expire --expire=now --all
  git -C "$WEB_DIR" gc --quiet --prune=now
else
  git clone --quiet --depth 1 -b "$WEB_BRANCH" "$REPO_URL" "$WEB_DIR"
fi

echo "✓ Listo. Servidor $(git rev-parse --short HEAD) · web $(cat "$WEB_DIR/BUILD.txt")"
echo "  Reinicia los dos sitios en el panel: Web → Sites → ⟳ Restart"
du -sh "$APP_DIR" "$WEB_DIR" "$VENV" 2>/dev/null
