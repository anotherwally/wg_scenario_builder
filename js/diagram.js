// Draws the battlefield map as inline SVG from the "diagram" data on a
// deployment-zone option, plus any "markers" from the victory conditions.
//
// Coordinates are in inches on the table. So that one map fits every table size,
// a coordinate can be a number (inches) or a short formula in these names:
//   W, H  the table's width and height, e.g. "W/2" for the centre line
//   D     the distance scale: 1, or 0.5 on a half-scale table ("D*12")
//   G     the deployment gap from the middle line or centre: 12" scaled for the table
// A diagram can also name a "layout" (long-edges, quarters, sectors), which draws the
// zones, middle lines and gap measurements for the table it's on. Long Edges options:
//   "midLabel": false   no "Table middle line" label
//   "dimX": "W-D*6"     where the gap measurements go (default "W*5/6")
//   "gapDims": false    no gap measurements

import { esc, inches } from './text.js';

const MAX_NAME = 16;
const PAD = 2;
const GAP = 12; // the rulebooks' deployment gap on a 6' x 4' table, in inches

const round = (v) => Math.round(v * 1000) / 1000;

function shortName(name) {
  const n = String(name ?? '').trim();
  return n.length > MAX_NAME ? `${n.slice(0, MAX_NAME - 1)}…` : n;
}

/* ---------- Formulas ---------- */

// A tiny calculator for the coordinate formulas: + - * / ( ), numbers and the
// names above. No eval, so a data file can only ever produce a number.
export function evalCoord(value, env) {
  if (typeof value === 'number') return value;
  const src = String(value ?? '');
  const tokens = src.match(/\d+(?:\.\d+)?|[A-Za-z]+|[-+*/()]|\S/g) ?? [];
  let i = 0;
  const fail = (why) => { throw new Error(`Map formula "${src}": ${why}`); };
  const peek = () => tokens[i];
  const next = () => tokens[i++];

  function factor() {
    const t = next();
    if (t === undefined) fail('ends too soon');
    if (t === '-') return -factor();
    if (t === '(') {
      const v = expr();
      if (next() !== ')') fail('missing )');
      return v;
    }
    if (/^\d/.test(t)) return Number(t);
    if (Object.prototype.hasOwnProperty.call(env, t)) return env[t];
    return fail(`unknown "${t}"`);
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') v = next() === '*' ? v * factor() : v / factor();
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') v = next() === '+' ? v + term() : v - term();
    return v;
  }

  const v = expr();
  if (i < tokens.length) fail(`unexpected "${tokens[i]}"`);
  if (!Number.isFinite(v)) fail('not a number');
  return v;
}

// Every coordinate-like field of a shape, line, dimension or marker, evaluated.
const COORDS = ['x', 'y', 'w', 'h', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2'];
function evalItem(item, env) {
  const out = { ...item };
  for (const k of COORDS) if (k in item) out[k] = evalCoord(item[k], env);
  if (Array.isArray(item.points)) out.points = item.points.map(([x, y]) => [evalCoord(x, env), evalCoord(y, env)]);
  if (Array.isArray(item.labelAt)) out.labelAt = item.labelAt.map((v) => evalCoord(v, env));
  return out;
}

// Evaluates a list, skipping (and logging) any item whose formula is broken.
function evalAll(items, env) {
  return (items ?? []).flatMap((item) => {
    try {
      return [evalItem(item, env)];
    } catch (err) {
      console.warn(err.message);
      return [];
    }
  });
}

/* ---------- Layouts ---------- */

// Measurement lines for the gaps between the two long-edge zones and the middle line.
function gapDims(env, dimX = 'W*5/6') {
  const { H, G } = env;
  const x = evalCoord(dimX, env);
  return [
    { x1: x, y1: H / 2 - G, x2: x, y2: H / 2 },
    { x1: x, y1: H / 2, x2: x, y2: H / 2 + G },
  ];
}

const LAYOUTS = {
  // Each side along its own edge, stopping G short of the middle line.
  'long-edges': (env, opts) => {
    const { W, H, G } = env;
    return {
      shapes: [
        { type: 'rect', side: 'a', x: 0, y: 0, w: W, h: H / 2 - G },
        { type: 'rect', side: 'b', x: 0, y: H / 2 + G, w: W, h: H / 2 - G },
      ],
      lines: [{ x1: 0, y1: H / 2, x2: W, y2: H / 2, label: opts.midLabel === false ? '' : 'Table middle line' }],
      dims: opts.gapDims === false ? [] : gapDims(env, opts.dimX),
    };
  },
  // Diagonally opposite quarters, nobody within G of the centre.
  quarters: ({ W, H, G }) => ({
    shapes: [
      { type: 'rect', side: 'a', x: 0, y: 0, w: W / 2, h: H / 2 },
      { type: 'rect', side: 'b', x: W / 2, y: H / 2, w: W / 2, h: H / 2 },
      { type: 'circle', side: 'none', cx: W / 2, cy: H / 2, r: G },
    ],
    lines: [
      { x1: 0, y1: H / 2, x2: W, y2: H / 2 },
      { x1: W / 2, y1: 0, x2: W / 2, y2: H },
    ],
    dims: [{ x1: W / 2, y1: H / 2, x2: W / 2 + G * Math.SQRT1_2, y2: H / 2 - G * Math.SQRT1_2 }],
  }),
  // Quarters, with the other two quarters marked as neutral zones (Compendium Sectors).
  sectors: (env, opts) => {
    const { W, H } = env;
    const q = LAYOUTS.quarters(env, opts);
    const neutral = [
      { type: 'rect', side: 'none', x: W / 2, y: 0, w: W / 2, h: H / 2, label: 'Neutral zone', labelAt: [W * 0.75, H / 6] },
      { type: 'rect', side: 'none', x: 0, y: H / 2, w: W / 2, h: H / 2, label: 'Neutral zone', labelAt: [W / 4, H * 5 / 6] },
    ];
    return { ...q, shapes: [q.shapes[0], q.shapes[1], ...neutral, q.shapes[2]] };
  },
};

// The diagram's shapes, lines and dimensions in inches for this table: its layout
// (if any) first, then its own extra items.
function resolveDiagram(diagram, env) {
  if (!diagram) return null;
  const layout = LAYOUTS[diagram.layout];
  if (diagram.layout && !layout) console.warn(`Unknown map layout "${diagram.layout}"`);
  const base = layout ? layout(env, diagram) : {};
  return {
    shapes: [...(base.shapes ?? []), ...evalAll(diagram.shapes, env)],
    lines: [...(base.lines ?? []), ...evalAll(diagram.lines, env)],
    dims: [...(base.dims ?? []), ...evalAll(diagram.dims, env)],
  };
}

/* ---------- Drawing ---------- */

function shapeSvg(s) {
  const cls = `zone zone-${esc(s.side ?? 'none')}`;
  if (s.type === 'rect') {
    return `<rect class="${cls}" x="${+s.x}" y="${+s.y}" width="${+s.w}" height="${+s.h}"/>`;
  }
  if (s.type === 'circle') {
    return `<circle class="${cls}" cx="${+s.cx}" cy="${+s.cy}" r="${+s.r}"/>`;
  }
  if (s.type === 'polygon' && Array.isArray(s.points)) {
    const pts = s.points.map(([x, y]) => `${+x},${+y}`).join(' ');
    return `<polygon class="${cls}" points="${pts}"/>`;
  }
  return '';
}

function shapeCentre(s) {
  if (Array.isArray(s.labelAt)) return s.labelAt;
  if (s.type === 'rect') return [s.x + s.w / 2, s.y + s.h / 2];
  if (s.type === 'circle') return [s.cx, s.cy];
  if (s.type === 'polygon' && s.points?.length) {
    const sum = s.points.reduce(([ax, ay], [x, y]) => [ax + x, ay + y], [0, 0]);
    return [sum[0] / s.points.length, sum[1] / s.points.length];
  }
  return null;
}

// A measurement line with end ticks. Without a "label" it shows its own length.
function dimSvg(d, u) {
  const { x1, y1, x2, y2 } = d;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  // Short ticks at both ends, perpendicular to the line.
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / len) * u;
  const ny = ((x2 - x1) / len) * u;
  const tick = (x, y) => `<line class="dim" x1="${x - nx}" y1="${y - ny}" x2="${x + nx}" y2="${y + ny}"/>`;
  const label = d.label ?? inches(Math.hypot(x2 - x1, y2 - y1));
  return `<line class="dim" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>${tick(x1, y1)}${tick(x2, y2)}`
    + `<text class="dimlabel" x="${mx}" y="${my}">${esc(label)}</text>`;
}

/**
 * The table map as an SVG figure.
 *   table    { width, height, label, scale (distances), zoneScale (deployment gap) }
 *   diagram  the deployment zones (see the top of this file)
 *   markers  [{ x, y, label, ring }]: x and y may be formulas; "ring" is a rules
 *            distance in inches (no deployment within it), scaled like any other
 */
export function renderMap({ table, diagram, markers = [], names = [], emptyText = '' }) {
  const W = table?.width ?? 72;
  const H = table?.height ?? 48;
  const D = table?.scale ?? 1;
  const G = GAP * (table?.zoneScale ?? D);
  const env = { W, H, D, G };
  // Text and marker sizes follow the table width, so they look the same on screen
  // whatever the table size (the SVG always fills the card's width).
  const u = round((W + PAD * 2) / (72 + PAD * 2));
  const grid = 12 * D;
  const parts = [`<rect class="tbl" x="0" y="0" width="${W}" height="${H}" rx="${u}"/>`];

  for (let x = grid; x < W - 0.01; x += grid) parts.push(`<line class="grid" x1="${x}" y1="0" x2="${x}" y2="${H}"/>`);
  for (let y = grid; y < H - 0.01; y += grid) parts.push(`<line class="grid" x1="0" y1="${y}" x2="${W}" y2="${y}"/>`);

  const zones = resolveDiagram(diagram, env);
  const shapes = zones?.shapes ?? [];
  // Player zones first, then "none" areas (exclusions) drawn over them.
  const ordered = [...shapes.filter((s) => s.side !== 'none'), ...shapes.filter((s) => s.side === 'none')];
  for (const s of ordered) parts.push(shapeSvg(s));

  // Dashed reference lines, e.g. the table middle line.
  for (const l of zones?.lines ?? []) {
    parts.push(`<line class="midline" x1="${+l.x1}" y1="${+l.y1}" x2="${+l.x2}" y2="${+l.y2}"/>`);
    if (l.label) parts.push(`<text class="midlabel" x="${+l.x1 + u}" y="${+l.y1 - u}">${esc(l.label)}</text>`);
  }

  const pins = evalAll(markers, env);
  // "No deployment within N inches" rings around markers (e.g. Top Secret).
  for (const m of pins) {
    if (m.ring) parts.push(`<circle class="ring" cx="${+m.x}" cy="${+m.y}" r="${+m.ring * D}"/>`);
  }

  for (const d of zones?.dims ?? []) parts.push(dimSvg(d, u));

  for (const s of ordered) {
    const label = s.label ?? (s.side === 'a' ? names[0] : s.side === 'b' ? names[1] : '');
    const c = shapeCentre(s);
    if (label && c) parts.push(`<text class="zlabel" x="${c[0]}" y="${c[1]}">${esc(shortName(label))}</text>`);
  }

  for (const m of pins) {
    parts.push(`<g class="marker"><circle cx="${+m.x}" cy="${+m.y}" r="${round(1.8 * u)}"/>`
      + `<text x="${+m.x}" y="${round(+m.y + 5 * u)}">${esc(m.label ?? '')}</text></g>`);
  }

  if (!zones && emptyText) {
    parts.push(`<text class="zlabel muted" x="${W / 2}" y="${H / 2}">${esc(emptyText)}</text>`);
  }

  const aria = zones
    ? `Table map: ${names[0] ?? 'Player 1'} and ${names[1] ?? 'Player 2'} deployment zones`
    : 'Empty table map';
  const caption = `${table?.label ?? ''}${table?.label ? ' · ' : ''}each square is ${inches(grid)}`;

  return `<figure class="map-fig">
    <svg viewBox="${-PAD} ${-PAD} ${W + PAD * 2} ${H + PAD * 2}" style="--u: ${u}" role="img" aria-label="${esc(aria)}">${parts.join('')}</svg>
    <figcaption>${esc(caption)}</figcaption>
  </figure>`;
}
