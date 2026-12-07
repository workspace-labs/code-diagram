// Only geometry made by the renderer enters this module. Keep every junction,
// tip, crossing gap and bridge anchored while the pen bows between its anchors.
function pen(seed) {
  let state = 2166136261;
  for (const char of String(seed)) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000 * 2 - 1;
  };
}

const point = (x, y) => [x, y].map(n => Number(n.toFixed(1))).join(' ');

function stroke(commands, random, pass) {
  let path = '', x = 0, y = 0;
  for (const [cmd, a, b, c, d] of commands) {
    if (cmd === 'L') {
      const dx = a - x, dy = b - y, length = Math.hypot(dx, dy);
      if (!length) continue;
      // A long run gets gradual changes in direction. Short ones keep their ends.
      const segments = Math.min(12, Math.max(1, Math.ceil(length / 42)));
      const wobble = Math.min(1.65, length / 7);
      const at = (t, bend) => point(x + dx*t - dy/length*bend, y + dy*t + dx/length*bend);
      for (let i = 1; i <= segments; i++) {
        const bend = (random() + (pass ? .65 : -.65)) * wobble;
        path += 'Q' + at((i-.5)/segments, bend) + ' ' + at(i/segments, i === segments ? 0 : random()*wobble);
      }
    } else if (cmd === 'Q') {
      path += 'Q' + point(a + random()*.8, b + random()*.8) + ' ' + point(c, d);
    } else {
      path += 'M' + point(a, b);
    }
    x = cmd === 'Q' ? c : a;
    y = cmd === 'Q' ? d : b;
  }
  return path;
}

// The path vocabulary is deliberately the three absolute commands emitted by
// the diagram layouts. Both impressions share the original unperturbed route.
export function twoStrokes(path, seed) {
  const commands = [...path.matchAll(/([MLQ])([^MLQ]*)/g)].map(([, cmd, coordinates]) =>
    [cmd, ...coordinates.trim().split(/[ ,]+/).map(Number)]);
  return [0, 1].map(pass => stroke(commands, pen(seed + '-' + pass), pass));
}

export function penPaths(path, seed, classes, transform = '') {
  return twoStrokes(path, seed).map(d =>
    `<path class="${classes} hand-pen" d="${d}" vector-effect="non-scaling-stroke"${transform}/>`).join('');
}

function inkImage(w, h, path, name, dashed, x = 0, y = 0) {
  const paths = twoStrokes(path, name).map(d =>
    `<path d="${d}" vector-effect="non-scaling-stroke"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none"><g fill="none" stroke="black" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"${dashed ? ' stroke-dasharray="5 5"' : ''}>${paths}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Masks contain ink only. The stylesheet supplies each card or line's actual
// semantic colour, and all cards share these few illustrations within a file.
const card = 'M16 3L164 3Q177 3 177 16L177 64Q177 77 164 77L16 77Q3 77 3 64L3 16Q3 3 16 3';
const oval = 'M40 3L140 3Q177 3 177 40Q177 77 140 77L40 77Q3 77 3 40Q3 3 40 3';
const question = 'M19 3L161 3L177 40L161 77L19 77L3 40L19 3';
const illustrations = [
  [180,80,card,'card'], [180,80,card,'missing',true], [180,80,oval,'pill'], [180,80,question,'question'],
  [100,6,'M0 3L100 3','horizontal'], [6,100,'M3 0L3 100','vertical'],
  [32,10,'M0 5L30 5M23 1L30 5L23 9','right'], [10,32,'M5 0L5 30M1 23L5 30L9 23','down'],
  [10,10,'M9 1L2 5L9 9','left-tip'], [100,6,'M0 3L100 3','dashes',true],
  [10,10,'M1 1L8 5L1 9','tip'], [12,8,'M1 7Q6 -4 11 7','bridge'],
];
export const handInkCss = '.by-hand {' + illustrations.map(([w,h,path,name,dashed]) =>
  `--pen-${name}:${inkImage(w, h, path, name, dashed)};`).join('\n') + '}';

// Plain CSS masks can assemble the same nine slices in browsers without a
// mask-border implementation. The transparent centre needs no image.
export function boardCardTilesCss() {
  const tiles = [];
  for (const [row, y, h] of [['top',0,18], ['middle',18,44], ['bottom',62,18]]) {
    for (const [col, x, w] of [['left',0,18], ['middle',18,144], ['right',162,18]]) {
      if (row === 'middle' && col === 'middle') continue;
      tiles.push(`--tile-${row}-${col}:${inkImage(w, h, card, 'card', false, x, y)};`);
    }
  }
  return `@supports not (-webkit-mask-box-image-source:none) { .by-hand .composed-board {${tiles.join('\n')}} }`;
}
