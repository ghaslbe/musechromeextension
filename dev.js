// Lesender Blick in HTML, CSS, Skripte, Konsole und Netzwerk über das DevTools-Protokoll.
// Hier wird nie Code ausgeführt, den das Modell geliefert hat.
const LIMIT = 12000;
const fn = (name, description, properties = {}, required = []) =>
  ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const str = (description) => ({ type: 'string', description });
const num = (description) => ({ type: 'number', description });

export const DEV_TOOLS = [
  fn('inspect_element', 'Zeigt HTML, Maße, berechnete Stile und zutreffende CSS-Regeln (mit Quelle) des ersten Elements zu einem CSS-Selektor.', { selector: str('CSS-Selektor, z. B. "header nav a"') }, ['selector']),
  fn('list_resources', 'Listet Dokument, Skripte, Stylesheets und weitere geladene Dateien der Seite.'),
  fn('read_resource', `Liest den Quelltext einer Datei aus list_resources, höchstens ${LIMIT} Zeichen je Aufruf. Inline-Skripte stehen im Dokument.`, { url: str('Adresse aus list_resources'), suche: str('Optional: nur Fundstellen dieses Textes mit Umgebung'), ab: num('Optional: ab diesem Zeichen lesen') }, ['url']),
  fn('console_log', 'Zeigt Konsolenmeldungen und JavaScript-Fehler der Seite.'),
  fn('network_log', 'Listet Netzwerkanfragen. Einträge mit ID sind mit network_request im Detail lesbar.', { filter: str('Optional: nur Adressen, die diesen Text enthalten') }),
  fn('network_request', 'Zeigt Header, gesendete Daten und Antwort einer Anfrage.', { id: str('ID aus network_log') }, ['id']),
  fn('reload_page', 'Lädt die Seite neu, um Anfragen und Meldungen ab dem Start aufzuzeichnen. Nur nutzen, wenn die Daten sonst fehlen.'),
];
const NAMES = new Set(DEV_TOOLS.map((t) => t.function.name));
export const isDevTool = (name) => NAMES.has(name) && name !== 'reload_page';

// ---------- Zugangsdaten ausblenden ----------
const HIDDEN = '[ausgeblendet]';
const SECRET = '[\\w.-]*(?:token|secret|passw|pwd|api[-_]?key|apikey|auth|session|sessid|credential|jwt|csrf|xsrf|signature|cookie)[\\w.-]*';
const SECRET_NAME = new RegExp(`^(?:${SECRET}|sid|code|sig|key)$`, 'i');
const RULES = [
  [/\beyJ[\w-]{5,}\.[\w-]+(?:\.[\w-]*)?/g, HIDDEN],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  [new RegExp(`((?:\\\\?["'])?\\b${SECRET}(?:\\\\?["'])?\\s*[:=]\\s*)(\\\\?["'\`])(?:(?!\\2)(?:\\\\.|[^\\n]))*\\2`, 'gi'), `$1$2${HIDDEN}$2`],
  [new RegExp(`([?&;\\s]|^)(${SECRET}|sid|code|sig|key)=[^&\\s"'<>;]+`, 'gim'), `$1$2=${HIDDEN}`],
  [new RegExp(`("${SECRET}"\\s*:\\s*)\\d+`, 'gi'), `$1"${HIDDEN}"`],
];
export function scrub(text) {
  let s = String(text ?? '');
  // Feldinhalte und Meta-Tokens im HTML
  s = s.replace(/<(?:input|meta)\b[^>]*>/gi, (tag) => {
    if (/^<input/i.test(tag)) return tag.replace(/(\svalue\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/i, `$1"${HIDDEN}"`);
    return new RegExp(`(?:name|property|id)\\s*=\\s*["']?${SECRET}`, 'i').test(tag) ? tag.replace(/(\scontent\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/i, `$1"${HIDDEN}"`) : tag;
  });
  for (const [re, to] of RULES) s = s.replace(re, to);
  return s;
}
const headerText = (h = {}) => Object.entries(h).map(([k, v]) => `  ${k}: ${SECRET_NAME.test(k) ? HIDDEN : scrub(v)}`).join('\n');
// Erst ausblenden, dann kürzen: Ein angeschnittenes Token wäre sonst nicht mehr erkennbar.
const cut = (s, from = 0, n = LIMIT) => {
  const part = s.slice(from, from + n);
  return part + (from + n < s.length ? `\n[gekürzt, ${s.length} Zeichen gesamt, weiter ab ${from + n}]` : '');
};

// Ohne Content-Type liefert Chrome auch Text als Base64.
const decode = (b64) => {
  try {
    const s = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    return s.includes('\0') ? null : s;
  } catch { return null; }
};

const STYLE = new Set(('display position top right bottom left z-index float width height min-width max-width min-height max-height box-sizing margin-top margin-right margin-bottom margin-left ' +
  'padding-top padding-right padding-bottom padding-left border-top-width border-top-style border-top-color border-top-left-radius color background-color background-image font-family font-size font-weight ' +
  'line-height letter-spacing text-align text-decoration-line text-transform white-space overflow-x overflow-y opacity visibility transform transition-duration box-shadow cursor pointer-events ' +
  'flex-direction flex-wrap flex-grow flex-shrink flex-basis justify-content align-items align-self gap grid-template-columns grid-template-rows').split(' '));

export class Recorder {
  tabId = null;
  #reset() { this.requests = new Map(); this.logs = []; this.sheets = new Map(); }
  #cmd = (method, params) => chrome.debugger.sendCommand({ tabId: this.tabId }, method, params);
  #log(level, text, where) { this.logs.push(`[${level}] ${text}${where ? ` (${where})` : ''}`); if (this.logs.length > 300) this.logs.shift(); }

  #onEvent = (src, method, p) => {
    if (src.tabId !== this.tabId) return;
    if (method === 'Network.requestWillBeSent') {
      this.requests.set(p.requestId, { url: p.request.url, method: p.request.method, type: p.type, reqHeaders: p.request.headers, body: p.request.postData, page: p.documentURL });
      if (this.requests.size > 500) this.requests.delete(this.requests.keys().next().value);
    } else if (method === 'Network.responseReceived') {
      const r = this.requests.get(p.requestId);
      if (r) Object.assign(r, { status: p.response.status, mime: p.response.mimeType, resHeaders: p.response.headers });
    } else if (method === 'Network.loadingFinished') {
      const r = this.requests.get(p.requestId);
      if (r) r.size = p.encodedDataLength;
    } else if (method === 'Network.loadingFailed') {
      const r = this.requests.get(p.requestId);
      if (r) r.error = p.blockedReason ?? p.errorText;
    } else if (method === 'Runtime.consoleAPICalled') {
      const f = p.stackTrace?.callFrames?.[0];
      this.#log(p.type, p.args.map((a) => a.value !== undefined ? (typeof a.value === 'object' ? JSON.stringify(a.value) : String(a.value))
        : a.preview ? `{${a.preview.properties.map((q) => `${q.name}: ${JSON.stringify(q.value)}`).join(', ')}}` : a.description ?? a.type).join(' '), f && `${f.url}:${f.lineNumber + 1}`);
    } else if (method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails;
      this.#log('exception', d.exception?.description ?? d.text, d.url && `${d.url}:${d.lineNumber + 1}`);
    } else if (method === 'Log.entryAdded') this.#log(p.entry.level, p.entry.text, p.entry.url);
    else if (method === 'CSS.styleSheetAdded') this.sheets.set(p.header.styleSheetId, p.header.sourceURL || 'inline');
  };

  async start(tabId) {
    if (this.tabId === tabId) return;
    this.stop();
    this.#reset();
    this.tabId = tabId;
    chrome.debugger.onEvent.addListener(this.#onEvent);
    await this.#cmd('Network.enable', { maxPostDataSize: 65536 });
    for (const d of ['Page', 'Runtime', 'Log', 'DOM', 'CSS']) await this.#cmd(`${d}.enable`);
  }
  stop() { chrome.debugger.onEvent.removeListener(this.#onEvent); this.tabId = null; }
  reload() { this.#reset(); return this.#cmd('Page.reload'); }

  async run(name, a) {
    if (this.tabId === null) return 'Fehler: Auf dieser Seite ist kein Entwicklerzugriff möglich.';
    try { return await this[`_${name}`](a); } catch (e) { return `Fehler: ${scrub(e.message)}`; }
  }

  async #resources() {
    const { frameTree } = await this.#cmd('Page.getResourceTree');
    const out = [];
    const walk = (t) => {
      out.push({ frameId: t.frame.id, url: t.frame.url, type: 'Document' });
      for (const r of t.resources) out.push({ frameId: t.frame.id, url: r.url, type: r.type, size: r.contentSize });
      t.childFrames?.forEach(walk);
    };
    walk(frameTree);
    return out.filter((r, i) => !r.url.startsWith('data:') && out.findIndex((q) => q.url === r.url) === i);
  }

  async _inspect_element({ selector }) {
    const { root } = await this.#cmd('DOM.getDocument', { depth: 0 });
    const { nodeId } = await this.#cmd('DOM.querySelector', { nodeId: root.nodeId, selector: String(selector) });
    if (!nodeId) return `Kein Element zu ${selector} gefunden.`;
    const [{ outerHTML }, { computedStyle }, m, box] = await Promise.all([
      this.#cmd('DOM.getOuterHTML', { nodeId }), this.#cmd('CSS.getComputedStyleForNode', { nodeId }),
      this.#cmd('CSS.getMatchedStylesForNode', { nodeId }), this.#cmd('DOM.getBoxModel', { nodeId }).catch(() => null)]);
    const props = (s) => s.cssProperties.filter((p) => !p.disabled && p.value && (p.text || !p.implicit)).map((p) => `${p.name}: ${p.value}${p.important && !/!important/.test(p.value) ? ' !important' : ''}`);
    const rules = (m.matchedCSSRules ?? []).filter((r) => r.rule.origin !== 'user-agent').reverse()
      .map(({ rule }) => `${(rule.media ?? []).map((q) => `@media ${q.text} `).join('')}${rule.selectorList.text} { ${[...new Set(props(rule.style))].join('; ')} }  /* ${this.sheets.get(rule.styleSheetId) ?? 'inline'}:${(rule.style.range?.startLine ?? 0) + 1} */`);
    const inline = m.inlineStyle ? props(m.inlineStyle) : [];
    return [
      box && `Größe: ${box.model.width} x ${box.model.height} px`,
      `HTML:\n${cut(scrub(outerHTML), 0, 4000)}`,
      inline.length && `style-Attribut: ${inline.join('; ')}`,
      `CSS-Regeln (stärkste zuerst):\n${cut(scrub(rules.join('\n')) || 'keine', 0, 6000)}`,
      `Berechnet: ${scrub(computedStyle.filter((p) => STYLE.has(p.name)).map((p) => `${p.name}: ${p.value}`).join('; '))}`,
    ].filter(Boolean).join('\n\n');
  }

  async _list_resources() {
    return cut((await this.#resources()).map((r) => `${r.type}  ${scrub(r.url)}${r.size ? `  ${r.size} B` : ''}`).join('\n'));
  }

  async _read_resource({ url, suche, ab }) {
    // Adressen werden ausgeblendet ausgegeben, daher auch so verglichen.
    const r = (await this.#resources()).find((q) => q.url === url || scrub(q.url) === url);
    if (!r) return 'Fehler: Diese Datei gehört nicht zur Seite. Nutze eine Adresse aus list_resources.';
    const { content, base64Encoded } = await this.#cmd('Page.getResourceContent', { frameId: r.frameId, url: r.url });
    if (base64Encoded) return 'Binärdatei, kein lesbarer Text.';
    const text = scrub(content);
    if (!suche) return cut(text, Math.max(0, Number(ab) || 0));
    const hits = [], low = text.toLowerCase(), q = String(suche).toLowerCase();
    for (let i = low.indexOf(q); i >= 0 && hits.length < 12; i = low.indexOf(q, i + 400)) hits.push(`Zeichen ${i}: …${text.slice(Math.max(0, i - 300), i + q.length + 500)}…`);
    return hits.length ? cut(hits.join('\n---\n')) : 'Keine Fundstelle.';
  }

  async _console_log() { return this.logs.length ? cut(scrub(this.logs.slice(-100).join('\n'))) : 'Keine Meldungen.'; }

  async _network_log({ filter = '' }) {
    const rows = [...this.requests].map(([id, r]) => ({ url: r.url, line: `ID ${id}  ${r.method} ${r.error ? `FEHLER ${r.error}` : r.status ?? 'läuft'}  ${r.type}  ${scrub(r.url).slice(0, 300)}${r.size ? `  ${Math.round(r.size)} B` : ''}` }));
    const seen = new Set(rows.map((r) => r.url));
    // Was vor der Aufzeichnung lief, kennt nur noch die Seite selbst, ohne Header und Inhalte.
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: this.tabId },
      func: () => performance.getEntriesByType('resource').map((e) => ({ url: e.name, type: e.initiatorType, status: e.responseStatus })) });
    for (const e of result) if (!seen.has(e.url)) rows.push({ url: e.url, line: `(vor Aufzeichnung)  ${e.status || '?'}  ${e.type}  ${scrub(e.url).slice(0, 300)}` });
    const hit = rows.filter((r) => scrub(r.url).toLowerCase().includes(String(filter).toLowerCase()));
    return hit.length ? cut(hit.map((r) => r.line).join('\n')) : 'Keine passenden Anfragen aufgezeichnet.';
  }

  async _network_request({ id }) {
    const r = this.requests.get(String(id));
    if (!r) return 'Fehler: Unbekannte ID. Nutze eine ID aus network_log.';
    let body;
    try {
      const b = await this.#cmd('Network.getResponseBody', { requestId: String(id) });
      const text = b.base64Encoded ? decode(b.body) : b.body;
      body = text === null ? '(binär)' : cut(scrub(text), 0, 8000);
    } catch { body = '(nicht verfügbar)'; }
    return `${r.method} ${scrub(r.url)}\nStatus: ${r.error ? `FEHLER ${r.error}` : r.status ?? 'läuft'}\nAnfrage-Header:\n${headerText(r.reqHeaders)}\n` +
      (r.body ? `Gesendet:\n${cut(scrub(r.body), 0, 4000)}\n` : '') + `Antwort-Header:\n${headerText(r.resHeaders)}\nAntwort (${r.mime ?? '?'}):\n${body}`;
  }
}
