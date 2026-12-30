// Kleiner Markdown-Renderer. Baut nur DOM-Knoten (nie innerHTML) und lädt keine
// fremden Bilder: Modellausgabe kann von Webseiten beeinflusst sein.
const INLINE = /(`+)([\s\S]+?)\1|\*\*([\s\S]+?)\*\*|\*([^\s*][^*\n]*?)\*|!?\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g;

const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };

function inline(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) out.push(el('code', m[2]));
    else if (m[3]) out.push(el('strong', ...inline(m[3])));
    else if (m[4]) out.push(el('em', ...inline(m[4])));
    else {
      const a = el('a', m[5] || m[6]);
      a.href = m[6]; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.title = m[6];
      out.push(a);
    }
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const isTable = (lines, i) => lines[i].includes('|') && lines[i + 1]?.includes('-') && TABLE_RULE.test(lines[i + 1]);

export function render(src) {
  const lines = src.split('\n');
  const root = document.createDocumentFragment();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) { i++; continue; }
    if (/^\s*```/.test(line)) {
      const code = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      root.append(el('pre', el('code', code.join('\n'))));
    } else if ((m = line.match(/^#{1,6}\s+(.*)$/))) {
      root.append(el('h3', ...inline(m[1]))); i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      root.append(el('hr')); i++;
    } else if (isTable(lines, i)) {
      const table = el('table', el('tr', ...cells(line).map((c) => el('th', ...inline(c)))));
      for (i += 2; i < lines.length && lines[i].includes('|'); i++)
        table.append(el('tr', ...cells(lines[i]).map((c) => el('td', ...inline(c)))));
      const box = el('div', table); box.className = 'scroll';
      root.append(box);
    } else if (ITEM.test(line)) {
      const stack = [];
      for (; i < lines.length && (m = lines[i].match(ITEM)); i++) {
        const depth = m[1].length;
        while (stack.length > 1 && depth < stack.at(-1).depth) stack.pop();
        if (!stack.length || depth > stack.at(-1).depth + 1) {
          const list = el(/\d/.test(m[2]) ? 'ol' : 'ul');
          if (list.tagName === 'OL') list.start = parseInt(m[2], 10);
          (stack.at(-1)?.list.lastChild ?? root).append(list);
          stack.push({ depth, list });
        }
        stack.at(-1).list.append(el('li', ...inline(m[3])));
      }
    } else {
      const para = [line];
      for (i++; i < lines.length && lines[i].trim() && !/^\s*```|^#{1,6}\s/.test(lines[i]) && !ITEM.test(lines[i]) && !isTable(lines, i); i++)
        para.push(lines[i]);
      const p = el('p');
      para.forEach((l, k) => { if (k) p.append(el('br')); p.append(...inline(l)); });
      root.append(p);
    }
  }
  return root;
}
