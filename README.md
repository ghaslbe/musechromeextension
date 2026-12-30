# Muse Seitenleiste

Chrome-Extension für einen Chat mit **Muse** neben der offenen Webseite. Muse (`Muse-Glimmer-1.5-30B`) läuft
auf einem eigenen Mac unter [Splash](https://github.com/incoai/splash). Muse kann die Seite lesen, sehen, auf Wunsch bedienen und
technisch untersuchen. Seiteninhalte gehen nur an den eingestellten Server, nicht in eine Cloud.

## Installieren

1. `chrome://extensions` öffnen und oben rechts den **Entwicklermodus** einschalten.
2. **Entpackte Erweiterung laden** wählen und diesen Ordner angeben.
3. In den Einstellungen (Zahnrad in der Leiste) die Adresse von Splash eintragen und die Verbindung testen.
4. Auf das Muse-Symbol klicken oder Ctrl+M drücken (Windows/Linux: Alt+M).

Der Punkt oben links ist grün, wenn Splash erreichbar ist. Nach Änderungen am Code auf `chrome://extensions`
bei der Extension auf den Neu-laden-Pfeil klicken und die Seitenleiste neu öffnen.

## Benutzen

Enter sendet, Shift+Enter macht eine neue Zeile. **Stopp** bricht ab, **Neu** beginnt einen neuen Chat.
Bilder lassen sich anhängen, einfügen oder in die Leiste ziehen. Der Verlauf ist weg, sobald die Leiste geschlossen wird.

| Häkchen | Anfangs | Wirkung |
| --- | --- | --- |
| **Text** | an | Schickt Seitentext (bis 80.000 Zeichen) und markierten Text mit |
| **Bild** | an | Schickt den sichtbaren Ausschnitt als Screenshot mit |
| **Klicken** | an | Muse darf Seiten öffnen, klicken und scrollen |
| **Heikle Buttons** | aus | Muse darf auch Kaufen, Bezahlen, Löschen, Absenden, Anmelden und Ähnliches klicken, immer mit Rückfrage |
| **Entwickler** | aus | Muse darf HTML, CSS, Skripte, Konsole und Netzwerk lesen |

Beispiele:

- „Fasse diese Seite zusammen“
- „Geh auf de.wikipedia.org, such das Impressum und lies es aus“ (Klicken)
- „Warum ist dieser Button rot? Nenne Regel und Datei“ (Entwickler)
- „Lade die Seite neu und sag mir, welche API-Anfragen fehlschlagen“ (Entwickler)

### Wann Muse nachfragt

Muse arbeitet selbstständig: öffnet Seiten, klickt und scrollt ohne Rückfrage. **Stopp** hält es jederzeit an.
Ausnahmen:

- **Heikle Buttons** (Kaufen, Bezahlen, Löschen, Absenden, Anmelden …): ohne das Häkchen gesperrt, mit Häkchen
  fragt Muse jedes Mal mit Bildvorschau.
- **Neuladen**, wenn auf der Seite schon etwas eingegeben wurde.
- **Lange Adressen** auf Websites, die du nicht genannt hast. Damit könnte eine manipulierte Seite Daten hinausschmuggeln.

Heikle Buttons werden an der Beschriftung erkannt, ungewöhnlich beschriftete können durchrutschen. Bei offenen
Shops, Banken oder Admin-Seiten deshalb hinsehen oder **Klicken** ausschalten.

### Einstellungen

Das Zahnrad öffnet die Einstellungsseite, ebenso **Details → Erweiterungsoptionen** auf `chrome://extensions`.

- **Splash-Adresse**: anfangs `http://127.0.0.1:8001`, bei einem anderen Rechner `http://IP:8001`
- **API-Key**: nur nötig, wenn Splash mit `--api-key` läuft.
- **Denkaufwand**: niedrig ist schnell und reicht meist. Bei schwierigen Aufgaben höher stellen.
- **Höchstens Schritte pro Prompt**: anfangs 20, einstellbar von 1 bis 100. Ein Schritt ist ein Klick, einmal Scrollen, eine
  geöffnete Seite oder ein Lesezugriff. Am Limit fasst Muse den Stand zusammen, mit „weiter“ geht es weiter.

## Grenzen und Sicherheit

- Muse kann keinen Text in Felder tippen und kein eigenes JavaScript ausführen.
- Auf `chrome://`-Seiten und im Chrome Web Store sind Lesen und Klicken gesperrt. PDFs sind nur als Screenshot sichtbar.
- Netzwerkinhalte gibt es erst ab Beginn eines Auftrags, für frühere Anfragen die Seite neu laden lassen.
  Fremde eingebettete Frames und Web-Worker werden nicht erfasst.
- Der Entwicklerzugriff blendet Cookies, Tokens, Passwörter und Feldinhalte nach Namen und Muster aus. Geheimnisse
  ohne erkennbaren Namen kann der Filter übersehen. Für Seitentext und Screenshots gilt er nicht.
- Die Verbindung zu Splash ist unverschlüsseltes HTTP. Bei Bank- oder Admin-Seiten die Häkchen besser ausschalten.
- Sobald Muse klickt oder scrollt und solange Entwickler arbeitet, meldet Chrome, dass die Extension den Browser debuggt. Das ist normal.

## Fernsteuerung

Andere Programme können Muse über HTTP Aufträge geben. Extensions dürfen selbst keinen Port öffnen, deshalb übernimmt
das ein kleines Python-Programm (`remote/host.py`), das Chrome startet und mit Chrome wieder endet (Native Messaging).

1. Einmal anmelden (macOS, braucht `python3`): `./remote/install.sh`. Abmelden: `./remote/install.sh remove`.
   Nach dem Verschieben des Ordners erneut ausführen.
2. In den Einstellungen **Fernsteuerung einschalten** und speichern. Dort steht auch der Schlüssel.

```bash
curl http://127.0.0.1:8765/task -H "Authorization: Bearer SCHLÜSSEL" \
  -d '{"prompt": "Geh auf de.wikipedia.org und nenne den Artikel des Tages"}'
```

| Aufruf | Wirkung |
| --- | --- |
| `POST /task` | Führt `prompt` aus und antwortet am Ende mit `answer`, `steps`, `limitReached`, `url`. `"new": false` setzt den Chat fort |
| `POST /stop` | Bricht den laufenden Auftrag ab |
| `GET /status` | Zeigt, ob die Fernsteuerung bereit ist |

Es gelten die Häkchen und das Schrittlimit der Leiste. Ist keine Leiste offen, öffnet sich Muse in einem kleinen Fenster.
Rückfragen erscheinen in Chrome und gelten nach 60 Sekunden als abgelehnt. Es läuft immer nur ein Auftrag.

**Vorsicht:** Wer den Schlüssel hat, steuert den Browser mit allen Anmeldungen. Anfangs lauscht der Port nur auf dem
eigenen Rechner. Im LAN geht der Schlüssel unverschlüsselt über das Netz.

## Server

Splash mit Muse, erreichbar im LAN:

```bash
splash serve --model lmstudio-community/Muse-Glimmer-1.5-30B-MLX-4bit \
  --port 8001 --host 0.0.0.0 --allowed-origin '*'
```

So ist der Server ohne Schlüssel für alle Geräte im Netz und für jede dort geöffnete Webseite nutzbar. Enger geht es mit
`--api-key` oder `--allowed-origin chrome-extension://docjnhdmmhmiiifaogkmpihjojcincfl` (die feste ID dieser Extension).

## Wenn etwas nicht geht

| Problem | Lösung |
| --- | --- |
| Roter Punkt, „nicht erreichbar“ | Läuft Splash, und stimmt die Adresse in den Einstellungen? |
| Erste Antwort dauert rund 40 Sekunden | Normal nach Leerlauf, Splash lädt das Modell neu |
| Muse sagt, es könne nicht klicken | Häkchen **Klicken** setzen |
| „Gesperrt: …“ | Häkchen **Heikle Buttons** setzen und Auftrag erneut senden |
| „Seitentext hier nicht lesbar“ | Geschützte Seite, siehe Grenzen |

## Dateien

| Datei | Inhalt |
| --- | --- |
| `manifest.json` | Rechte und feste Extension-ID (`key`) |
| `background.js` | Öffnet die Leiste, vermittelt die Fernsteuerung |
| `panel.html`, `panel.css`, `panel.js` | Oberfläche, Chat, Ablauf der Schritte und Rückfragen |
| `options.html`, `options.css`, `options.js`, `defaults.js` | Einstellungsseite und Vorgaben |
| `remote/` | Hilfsprogramm und Anmeldung für die Fernsteuerung |
| `act.js` | Klicken und Scrollen |
| `dev.js` | Entwicklerzugriff und Ausblenden von Zugangsdaten |
| `markdown.js` | Darstellung der Antworten |
