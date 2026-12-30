import { DEFAULTS, REMOTE } from './defaults.js';

const $ = (id) => document.getElementById(id);
const newToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
const url = () => $('baseUrl').value.trim().replace(/\/+$/, '').replace(/\/v1$/, '');

const stored = await chrome.storage.local.get();
const s = { ...DEFAULTS, ...stored };
const remote = { ...REMOTE, ...stored.remote };
for (const k of ['baseUrl', 'apiKey', 'effort', 'maxSteps']) $(k).value = s[k];
for (const k of ['enabled', 'lan']) $(k).checked = remote[k];
$('port').value = remote.port;
$('token').value = remote.token || newToken();

function example() {
  $('example').textContent = `curl http://${$('lan').checked ? 'IP-DIESES-MACS' : '127.0.0.1'}:${$('port').value}/task \\
  -H "Authorization: Bearer ${$('token').value}" \\
  -d '{"prompt": "Geh auf de.wikipedia.org und nenne den Artikel des Tages"}'`;
}
async function showState() {
  const { remoteState } = await chrome.storage.session.get('remoteState');
  $('remoteState').textContent = remoteState ?? 'Fernsteuerung ist aus.';
}

$('form').onsubmit = async (e) => {
  e.preventDefault();
  await chrome.storage.local.set({
    baseUrl: url(), apiKey: $('apiKey').value.trim(), effort: $('effort').value, maxSteps: $('maxSteps').valueAsNumber,
    remote: { enabled: $('enabled').checked, lan: $('lan').checked, port: $('port').valueAsNumber, token: $('token').value },
  });
  $('saved').textContent = 'Gespeichert';
  setTimeout(() => { $('saved').textContent = ''; }, 2500);
};
$('form').oninput = example;
$('renew').onclick = () => { $('token').value = newToken(); example(); $('saved').textContent = 'Neuer Schlüssel gilt nach dem Speichern'; };
$('copy').onclick = () => navigator.clipboard.writeText($('token').value);
$('test').onclick = async () => {
  $('testResult').textContent = 'Teste …';
  try {
    const key = $('apiKey').value.trim();
    const r = await fetch(`${url()}/v1/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message ?? r.status);
    $('testResult').textContent = `Verbunden: ${j.data[0].id}`;
  } catch (e) { $('testResult').textContent = `Nicht erreichbar: ${e.message}`; }
};
chrome.storage.session.onChanged.addListener(showState);
example();
showState();
