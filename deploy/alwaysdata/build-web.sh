#!/usr/bin/env bash
# Compila la web FUERA de alwaysdata y deja una carpeta lista para subir (unos 60 MB en vez
# de los 700 MB de node_modules + build). Se ejecuta en un PC o en CI, no en el servidor.
# Uso: deploy/alwaysdata/build-web.sh https://HOST /ruta/de/salida
set -euo pipefail

URL="${1:?Falta la direccion, p. ej. https://brasender.alwaysdata.net}"
OUT="${2:?Falta la carpeta de salida}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

cd "$ROOT/web"
export NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_API_URL="$URL" NEXT_PUBLIC_SITE_URL="$URL"
export BUILD_ID="${BUILD_ID:-$(git -C "$ROOT" rev-parse --short HEAD)}"
pnpm install --frozen-lockfile
pnpm build

mkdir -p "$OUT"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R .next/standalone/. "$OUT/"
# La app no usa el optimizador de imagenes de Next: fuera sus binarios (unos 75 MB).
rm -rf "$OUT"/node_modules/.pnpm/@img+* "$OUT"/node_modules/.pnpm/sharp@* \
       "$OUT"/node_modules/@img "$OUT"/node_modules/sharp
find "$OUT/node_modules" -xtype l -delete   # enlaces que quedaron apuntando a lo borrado
mkdir -p "$OUT/.next"
cp -R .next/static "$OUT/.next/static"
cp -R public "$OUT/public"
rm -f "$OUT/.env"

# alwaysdata da la IP y el puerto en $IP y $PORT; Next espera HOSTNAME y PORT.
cat > "$OUT/start.js" <<'JS'
process.env.HOSTNAME = process.env.IP || process.env.HOST || '0.0.0.0';
process.env.PORT = process.env.PORT || '3000';
require('./server.js');
JS
echo "$BUILD_ID $URL" > "$OUT/BUILD.txt"
echo "✓ Web compilada en $OUT ($(du -sh "$OUT" | cut -f1)) para $URL"
