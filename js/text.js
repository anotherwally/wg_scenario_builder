// Small text helpers. All rule text from the JSON files is escaped before it
// reaches the page, so the data files can't inject HTML.

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

// A length in inches for the page: 12", 1½", ½", 4.3".
export function inches(n) {
  const v = Math.round(n * 100) / 100;
  const whole = Math.floor(v);
  const frac = FRACTIONS[Math.round((v - whole) * 100) / 100];
  if (v === whole) return `${v}"`;
  if (frac) return `${whole || ''}${frac}"`;
  return `${Math.round(v * 10) / 10}"`;
}

// Inch figures in escaped rule text: 12&quot; (from 12"), 12” or 12″.
const INCH = /(\d+(?:\.\d+)?)(&quot;|”|″)/g;
// Sizes of things rather than distances, which a smaller table doesn't change:
// "1" in diameter", "6" x 6" footprint", "5" template", "2–3" gaps".
const SIZE_AFTER = /^\s*(?:in\s+)?(?:diameter|[x×]\s*\d|template|gaps?\b|round\b)/i;
const SIZE_BEFORE = /(?:&quot;|”|″)\s*[x×]\s*$/i;

// Scales every distance in a piece of escaped text by "scale" (½ on a half-scale
// table). Each changed figure is marked, with the written value in its title.
function scaleInches(html, scale) {
  if (!scale || scale === 1) return html;
  return html.replace(INCH, (match, num, mark, at, all) => {
    const after = all.slice(at + match.length);
    const before = all.slice(0, at);
    if (SIZE_AFTER.test(after) || SIZE_BEFORE.test(before)) return match;
    const written = esc(`${num}"`);
    return `<span class="scaled" title="As written: ${written}">${esc(inches(Number(num) * scale))}</span>`;
  });
}

/**
 * One line of rule text as HTML: escaped, **bold**, and with distances scaled
 * when the table calls for it (opts.scale, e.g. 0.5).
 */
export function inlineText(text, opts = {}) {
  return scaleInches(esc(text), opts.scale).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/**
 * Render a rule's "full" text. It accepts a string or an array of lines:
 *   "## Heading"   -> sub-heading
 *   "- item"       -> bullet (consecutive bullets form one list)
 *   anything else  -> paragraph
 * opts.scale scales the distances, as in inlineText().
 */
export function richText(lines, opts = {}) {
  const list = Array.isArray(lines) ? lines : [lines];
  const inline = (t) => inlineText(t, opts);
  let html = '';
  let inList = false;

  for (const raw of list) {
    const line = String(raw ?? '');
    if (line.startsWith('- ')) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline(line.slice(2))}</li>`;
      continue;
    }
    if (inList) { html += '</ul>'; inList = false; }
    if (line.startsWith('## ')) html += `<h4>${inline(line.slice(3))}</h4>`;
    else if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  if (inList) html += '</ul>';
  return html;
}
