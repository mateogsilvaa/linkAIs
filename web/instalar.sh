#!/bin/sh
# Instala LinkAIs en Mac o Linux, solo para tu usuario y sin sudo:
#   curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh
# Para quitarlo (tus proyectos y tu historial se quedan):
#   curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh -s -- --quitar
set -eu

main() {
  BASE=${LINKAIS_URL:-https://mateogsilvaa.github.io/linkAIs}
  DIR=${LINKAIS_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/linkais}
  BIN=$HOME/.local/bin
  MACAPP=$HOME/Applications/LinkAIs.app
  DESKTOP=${XDG_DATA_HOME:-$HOME/.local/share}/applications/linkais.desktop

  case $(uname -s) in
    Linux) OS=linux ;;
    Darwin) OS=darwin ;;
    *) fail "Este instalador es para Mac y Linux. En Windows: irm $BASE/instalar.ps1 | iex" ;;
  esac

  if [ "${1:-}" = "--quitar" ]; then
    [ ! -x "$DIR/linkais" ] || "$DIR/linkais" --parar --ya || true
    rm -rf "$DIR" "$MACAPP"
    rm -f "$BIN/linkais" "$DESKTOP"
    echo "LinkAIs quitado. Tus datos siguen en $HOME/.aiplatform."
    return 0
  fi

  case $(uname -m) in
    x86_64 | amd64) ARCH=x64 ;;
    arm64 | aarch64) ARCH=arm64 ;;
    *) fail "No hay versión para $(uname -m)." ;;
  esac
  for tool in curl tar git; do command -v "$tool" >/dev/null 2>&1 || fail "Falta $tool. Instálalo y vuelve a probar."; done

  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT

  echo "Descargando LinkAIs..."
  get "$BASE/descargas/LinkAIs-unix.tar.gz" "$TMP/linkais.tar.gz"
  get "$BASE/descargas/LinkAIs-unix.tar.gz.sha256" "$TMP/linkais.sha256"
  check "$TMP/linkais.tar.gz" "$(cut -d' ' -f1 "$TMP/linkais.sha256")"
  mkdir -p "$DIR" "$TMP/app" "$BIN"
  tar -xzf "$TMP/linkais.tar.gz" -C "$TMP/app"
  rm -rf "$DIR/app"
  mv "$TMP/app" "$DIR/app"

  NODE=$(command -v node || true)
  if [ -z "$NODE" ] || [ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
    NODE=$DIR/node/bin/node
    if [ ! -x "$NODE" ]; then
      echo "Descargando Node desde nodejs.org..."
      DIST=https://nodejs.org/dist/latest-v26.x
      get "$DIST/SHASUMS256.txt" "$TMP/sums"
      LINE=$(grep " node-v[0-9.]*-$OS-$ARCH\.tar\.gz\$" "$TMP/sums") || fail "No encuentro Node para $OS-$ARCH."
      get "$DIST/${LINE##* }" "$TMP/node.tar.gz"
      check "$TMP/node.tar.gz" "${LINE%% *}"
      mkdir -p "$TMP/node"
      tar -xzf "$TMP/node.tar.gz" -C "$TMP/node" --strip-components=1
      rm -rf "$DIR/node"
      mv "$TMP/node" "$DIR/node"
    fi
  fi

  # Las apps abiertas desde el escritorio no ven tu PATH: se apunta el de ahora para que encuentren claude y codex.
  cat >"$DIR/entorno" <<EOF
PATH="$PATH:$BIN:/opt/homebrew/bin:/usr/local/bin"
NODE="$NODE"
APP="$DIR/app"
export PATH
EOF
  cat >"$DIR/linkais" <<EOF
#!/bin/sh
. "$DIR/entorno"
exec "\$NODE" "\$APP/src/cli.js" "\$@"
EOF
  cat >"$DIR/abrir" <<EOF
#!/bin/sh
# Arranca el motor si hace falta y abre LinkAIs como una aplicación.
. "$DIR/entorno"
URL=http://localhost:\${AIP_PORT:-4317}
alive() { curl -fs "\$URL/api/app" >/dev/null 2>&1; }
if ! alive; then
  mkdir -p "\$HOME/.aiplatform"
  nohup "\$NODE" "\$APP/src/server.js" >>"\$HOME/.aiplatform/app.log" 2>&1 &
  i=0
  while ! alive && [ \$i -lt 50 ]; do sleep 0.2; i=\$((i + 1)); done
fi
if [ "\$(uname -s)" = Darwin ]; then
  if [ -d "/Applications/Google Chrome.app" ]; then exec open -na "Google Chrome" --args --app="\$URL"; fi
  exec open "\$URL"
fi
for browser in google-chrome chromium chromium-browser microsoft-edge brave-browser; do
  if command -v \$browser >/dev/null 2>&1; then exec \$browser --app="\$URL"; fi
done
exec xdg-open "\$URL"
EOF
  chmod +x "$DIR/linkais" "$DIR/abrir"
  ln -sf "$DIR/linkais" "$BIN/linkais"

  if [ "$OS" = darwin ]; then
    mkdir -p "$MACAPP/Contents/MacOS" "$MACAPP/Contents/Resources"
    cat >"$MACAPP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>LinkAIs</string>
  <key>CFBundleIdentifier</key><string>io.github.mateogsilvaa.linkais</string>
  <key>CFBundleExecutable</key><string>LinkAIs</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
EOF
    printf '#!/bin/sh\nexec "%s"\n' "$DIR/abrir" >"$MACAPP/Contents/MacOS/LinkAIs"
    chmod +x "$MACAPP/Contents/MacOS/LinkAIs"
    sips -s format icns "$DIR/app/public/icon-512.png" --out "$MACAPP/Contents/Resources/icon.icns" >/dev/null 2>&1 || true
    WHERE="Ábrela desde la carpeta Aplicaciones de tu usuario"
  else
    mkdir -p "$(dirname "$DESKTOP")"
    cat >"$DESKTOP" <<EOF
[Desktop Entry]
Type=Application
Name=LinkAIs
Comment=Claude y Codex, en el mismo equipo
Exec="$DIR/abrir"
Icon=$DIR/app/public/icon-512.png
Terminal=false
Categories=Development;
EOF
    WHERE="Ábrela desde el menú de aplicaciones"
  fi

  echo "Listo. $WHERE, o escribe: linkais"
  case ":$PATH:" in
    *":$BIN:"*) ;;
    *) echo "Para escribir solo «linkais», añade $BIN a tu PATH." ;;
  esac
  command -v claude >/dev/null 2>&1 || echo "Aún falta Claude Code (https://claude.com/claude-code)."
  command -v codex >/dev/null 2>&1 || echo "Aún falta Codex CLI (https://developers.openai.com/codex/cli)."
}

fail() {
  echo "$1" >&2
  exit 1
}
get() { curl -fsSL "$1" -o "$2" || fail "No he podido descargar $1"; }
check() {
  if command -v sha256sum >/dev/null 2>&1; then GOT=$(sha256sum "$1"); else GOT=$(shasum -a 256 "$1"); fi
  [ "${GOT%% *}" = "$2" ] || fail "La descarga no coincide con su firma SHA-256. No se instala nada."
}

# Todo dentro de funciones: si la descarga del script se corta a medias, no se ejecuta nada.
main "$@"
