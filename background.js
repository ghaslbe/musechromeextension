import { REMOTE } from './defaults.js';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// ---------- Fernsteuerung ----------
// Extensions dürfen keinen Port öffnen. Das übernimmt remote/host.py, das Chrome hier startet.
const HOST = 'de.muse.seitenleiste';
let native = null;
const panels = new Set();   // offene Seitenleisten: { port, win }
let waiting = [];

const setState = (t) => chrome.storage.session.set({ remoteState: t });

async function sync() {
  const { remote } = await chrome.storage.local.get('remote');
  const cfg = { ...REMOTE, ...remote };
  native?.disconnect();
  native = null;
  if (!cfg.enabled) return setState('Fernsteuerung ist aus.');
  setState('Verbinde …');
  const port = native = chrome.runtime.connectNative(HOST);
  port.onMessage.addListener((m) => {
    if (port !== native) return;
    if (m.type === 'listening') setState(`Aktiv auf ${m.address}`);
    else if (m.type === 'error') setState(`Fehler: ${m.message}`);
    else handle(m).then((r) => port.postMessage({ id: m.id, ...r }), (e) => port.postMessage({ id: m.id, error: e.message }));
  });
  port.onDisconnect.addListener(() => {
    const err = chrome.runtime.lastError?.message ?? '';
    if (port !== native) return;
    native = null;
    setState(/not found|forbidden/i.test(err) ? 'Das Hilfsprogramm fehlt. Bitte einmal remote/install.sh ausführen (siehe README) und hier erneut speichern.' : `Getrennt: ${err || 'Hilfsprogramm beendet'}`);
  });
  port.postMessage({ type: 'config', port: cfg.port, lan: cfg.lan, token: cfg.token });
}

async function handle(m) {
  if (m.type === 'status') return { ok: true, panel: panels.size > 0 };
  if (m.type === 'stop') { for (const p of panels) p.port.postMessage({ type: 'stop' }); return { ok: true }; }
  if (m.type !== 'task') throw new Error('Unbekannter Befehl');
  const panel = await getPanel();
  return new Promise((resolve) => {
    const done = (r) => { panel.port.onMessage.removeListener(got); panel.port.onDisconnect.removeListener(gone); resolve(r); };
    const got = (r) => { if (r.id === m.id) done(r); };
    const gone = () => done({ error: 'Die Seitenleiste wurde geschlossen.' });
    panel.port.onMessage.addListener(got);
    panel.port.onDisconnect.addListener(gone);
    panel.port.postMessage(m);
  });
}

// Offene Seitenleiste nehmen. Sonst Muse in einem kleinen Fenster öffnen, denn die
// Seitenleiste selbst lässt Chrome nur nach einem Klick des Nutzers aufgehen.
async function getPanel() {
  for (const p of panels) if (await chrome.windows.get(p.win).catch(() => null)) return p;
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null) ?? await chrome.windows.create({});
  const next = new Promise((resolve, reject) => {
    waiting.push(resolve);
    setTimeout(() => reject(new Error('Muse-Fenster ließ sich nicht öffnen.')), 10000);
  });
  await chrome.windows.create({ url: `panel.html?win=${win.id}`, type: 'popup', width: 420, height: 720, focused: false });
  return next;
}

chrome.runtime.onConnect.addListener((port) => {
  if (!port.name.startsWith('panel:')) return;
  const p = { port, win: Number(port.name.slice(6)) };
  panels.add(p);
  port.onDisconnect.addListener(() => panels.delete(p));
  waiting.splice(0).forEach((f) => f(p));
});
chrome.storage.local.onChanged.addListener((c) => { if (c.remote) sync(); });
chrome.runtime.onStartup.addListener(() => {}); // weckt den Dienst beim Browserstart
sync();
