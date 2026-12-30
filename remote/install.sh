#!/bin/bash
# Meldet das Hilfsprogramm für die Fernsteuerung bei Chrome an. Mit "remove" wieder abmelden.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
TARGET="${MUSE_HOSTS_DIR:-$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts}"
FILE="$TARGET/de.muse.seitenleiste.json"
if [ "$1" = remove ]; then rm -f "$FILE"; echo "Abgemeldet."; exit; fi
PY="$(command -v python3)" || { echo "python3 fehlt."; exit 1; }
mkdir -p "$TARGET"
printf '#!/bin/bash\nexec "%s" -I "%s/host.py"\n' "$PY" "$DIR" > "$DIR/run-host.sh"
chmod +x "$DIR/run-host.sh"
cat > "$FILE" <<J
{ "name": "de.muse.seitenleiste", "description": "Fernsteuerung fuer die Muse Seitenleiste", "type": "stdio",
  "path": "$DIR/run-host.sh", "allowed_origins": ["chrome-extension://docjnhdmmhmiiifaogkmpihjojcincfl/"] }
J
echo "Angemeldet. Jetzt in den Muse-Einstellungen die Fernsteuerung einschalten und speichern."
