// Klicken und Scrollen in der Webseite. Muse nennt Koordinaten normiert auf 0..1000.
export const OPEN_TOOL = { type: 'function', function: {
  name: 'open_url',
  description: 'Öffnet eine Webadresse in einem neuen Tab. Danach kommen Text und Screenshot der neuen Seite.',
  parameters: { type: 'object', required: ['url'], properties: { url: { type: 'string', description: 'z. B. https://example.com' } } } } };

export const PAGE_TOOLS = [
  { type: 'function', function: {
    name: 'click',
    description: 'Klickt auf eine Stelle im zuletzt gezeigten Screenshot. Koordinaten normiert auf 0 bis 1000 (links oben 0,0; rechts unten 1000,1000). Ziele auf die Mitte des Elements. Danach kommt ein neuer Screenshot.',
    parameters: { type: 'object', required: ['x', 'y', 'ziel'], properties: {
      x: { type: 'number' }, y: { type: 'number' },
      ziel: { type: 'string', description: 'Kurz: worauf geklickt wird' } } } } },
  { type: 'function', function: {
    name: 'scroll',
    description: 'Scrollt die Seite: runter/hoch um knapp eine Bildschirmhöhe, ende/anfang ganz ans Seitenende oder an den Anfang. Danach kommt ein neuer Screenshot.',
    parameters: { type: 'object', required: ['richtung'], properties: {
      richtung: { type: 'string', enum: ['runter', 'hoch', 'ende', 'anfang'] } } } } },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function viewport(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => ({ w: innerWidth, h: innerHeight }) });
  return result;
}

// Was liegt wirklich unter dem Punkt? Nicht das Modell, sondern die Seite antwortet.
export async function elementAt(tabId, x, y) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId }, args: [x, y],
    func: (px, py) => {
      let e = document.elementFromPoint(px, py);
      while (e?.shadowRoot?.elementFromPoint(px, py) && e.shadowRoot.elementFromPoint(px, py) !== e) e = e.shadowRoot.elementFromPoint(px, py);
      if (!e) return null;
      const t = e.closest('a,button,input,select,textarea,label,summary,[role],[onclick]') ?? e;
      const name = t.getAttribute('aria-label') || (t.type === 'submit' || t.type === 'button' ? t.value : '') || t.innerText || t.placeholder || t.title || t.alt || '';
      const own = (e.innerText ?? '').length <= 200 ? e.innerText ?? '' : '';
      const form = t.closest('form');
      const submits = (t.tagName === 'BUTTON' || t.tagName === 'INPUT') && (t.type === 'submit' || t.type === 'image');
      let consent = false;
      for (let n = t; n && n !== document.body && !consent; n = n.parentElement ?? n.getRootNode().host)
        consent = /cookie|consent|usercentrics|onetrust|cmp/i.test(`${n.id} ${n.getAttribute('class') ?? ''} ${n.getAttribute('aria-label') ?? ''}`);
      return {
        text: [name, t.value && t.tagName !== 'TEXTAREA' && submits ? t.value : '', t.title, own].join(' ').replace(/\s+/g, ' ').slice(0, 500),
        consent,
        sensitiveForm: submits && !!form?.querySelector('input[type=password],[autocomplete^=cc-]'),
        // Von außen nicht einsehbar: Was hier geklickt wird, weiß die Extension nicht.
        opaque: /^(iframe|frame|canvas|embed|object)$/i.test(e.tagName) || (e.tagName.includes('-') && !e.shadowRoot) || (!name.trim() && t.matches('a,button,input,[role=button],[onclick]')),
        tag: t.tagName.toLowerCase(), name: name.replace(/\s+/g, ' ').trim().slice(0, 80), href: t.closest('a')?.href ?? '' };
    },
  });
  return result;
}

// Buttons mit Folgen, erkannt an der Beschriftung. ALWAYS gilt überall, CONTEXT nicht in Cookie-Hinweisen.
const word = (list) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, 'iu');
const ALWAYS = word('kaufen|kaufe|sofortkauf|bestellen|bezahlen|zahlen|zahlungspflichtig|kostenpflichtig|buchen|überweisen|spenden|abonnieren|abo abschließen|kündigen|stornieren|löschen|lösche|' +
  'buy|buy now|purchase|order now|place order|place your order|checkout|pay|pay now|donate|subscribe|unsubscribe|delete|erase|transfer|bid|bieten');
const CONTEXT = word('absenden|abschicken|senden|versenden|einreichen|übermitteln|bestätigen|abschließen|unterschreiben|veröffentlichen|posten|entfernen|registrieren|konto erstellen|zurücksetzen|deaktivieren|' +
  'send|submit|confirm|publish|post|remove|sign|sign up|register|create account|reset|deactivate|cancel');
export const isRisky = (el) => el.sensitiveForm || ALWAYS.test(el.text) || (!el.consent && CONTEXT.test(el.text));

// Echte Mausereignisse über das DevTools-Protokoll, damit auch Canvas, iframes und
// Seiten funktionieren, die künstliche Klicks ignorieren.
export class Mouse {
  tabId = null;
  async attach(tabId) {
    if (this.tabId === tabId) return;
    await this.detach();
    await chrome.debugger.attach({ tabId }, '1.3');
    this.tabId = tabId;
    await sleep(400); // Chromes Hinweisleiste verschiebt die Seite
  }
  async detach() {
    const tabId = this.tabId;
    this.tabId = null;
    if (tabId !== null) await chrome.debugger.detach({ tabId }).catch(() => {});
  }
  #send(p) { return chrome.debugger.sendCommand({ tabId: this.tabId }, 'Input.dispatchMouseEvent', p); }
  async click(x, y) {
    const at = { x, y }; // CSS-Pixel, auch bei Seitenzoom
    await this.#send({ type: 'mouseMoved', ...at });
    await this.#send({ type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...at });
    await this.#send({ type: 'mouseReleased', button: 'left', clickCount: 1, ...at });
  }
  async scroll(view, dir) {
    if (dir === 'ende' || dir === 'anfang') {
      await chrome.scripting.executeScript({ target: { tabId: this.tabId }, args: [dir === 'ende'],
        func: (end) => scrollTo({ top: end ? document.documentElement.scrollHeight : 0, behavior: 'instant' }) });
      return;
    }
    const down = dir !== 'hoch';
    await this.#send({ type: 'mouseWheel', x: view.w / 2, y: view.h / 2, deltaX: 0, deltaY: (down ? 0.85 : -0.85) * view.h });
  }
}

export async function settle(tabId) {
  await sleep(1200);
  for (let i = 0; i < 32; i++) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t || t.status === 'complete') return;
    await sleep(250);
  }
}
