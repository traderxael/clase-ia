#!/usr/bin/env sh
# Descarga el gradle-wrapper.jar oficial y verifica su checksum.
#
# Por que no se versiona el JAR: este repositorio versiona texto. El wrapper
# JAR es un binario de Gradle y se comprobaba contra la distribucion oficial,
# asi que se descarga y se verifica en lugar de subirse a ciegas.
#
# El checksum viene de la misma distribucion de Gradle que fija
# gradle-wrapper.properties (9.3.1). Si cambia la version de Gradle, hay que
# actualizar tambien GRADLE_VERSION y WRAPPER_SHA256 aqui.

set -eu

GRADLE_VERSION="9.3.1"
WRAPPER_SHA256="b3a875ddc1f044746e1b1a55f645584505f4a10438c1afea9f15e92a7c42ec13"
WRAPPER_URL="https://raw.githubusercontent.com/gradle/gradle/v${GRADLE_VERSION}/gradle/wrapper/gradle-wrapper.jar"

DEST_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
DEST="${DEST_DIR}/gradle-wrapper.jar"

if [ -f "$DEST" ]; then
  actual="$(sha256sum "$DEST" | cut -d' ' -f1)"
  if [ "$actual" = "$WRAPPER_SHA256" ]; then
    echo "gradle-wrapper.jar ya esta instalado y verificado."
    exit 0
  fi
  echo "El gradle-wrapper.jar existente no coincide con el checksum esperado; se vuelve a descargar."
fi

echo "Descargando gradle-wrapper.jar de Gradle ${GRADLE_VERSION}..."
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

if command -v curl >/dev/null 2>&1; then
  curl -fsSL --retry 3 --max-time 120 -o "$TMP" "$WRAPPER_URL"
elif command -v wget >/dev/null 2>&1; then
  wget -q -O "$TMP" "$WRAPPER_URL"
else
  echo "Se necesita curl o wget para descargar el wrapper." >&2
  exit 1
fi

actual="$(sha256sum "$TMP" | cut -d' ' -f1)"
if [ "$actual" != "$WRAPPER_SHA256" ]; then
  echo "Checksum incorrecto del gradle-wrapper.jar." >&2
  echo "  esperado: $WRAPPER_SHA256" >&2
  echo "  obtenido: $actual" >&2
  exit 1
fi

mv "$TMP" "$DEST"
trap - EXIT
chmod +x "$DEST" 2>/dev/null || true
echo "gradle-wrapper.jar instalado y verificado."
