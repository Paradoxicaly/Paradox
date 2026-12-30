// Every picture is drawn here from numbers. No image files, nothing taken from another product.
const TAU = Math.PI * 2
const f = n => n.toFixed(1)
const line = pts => pts.map(([x, y], i) => (i ? 'L' : 'M') + f(x) + ' ' + f(y)).join('')

/** The edge between face and vase, from the lip of the vase to its foot. Mirrored, it draws both faces. */
const edge = 'C-52 -186 -62 -160 -56 -126 C-53 -108 -47 -98 -43 -84 C-37 -62 -27 -36 -20 -16 C-17 -7 -22 -1 -31 1 C-38 3 -41 6 -40 11 C-39 16 -30 18 -29 25 C-28 30 -36 32 -43 34 C-37 36 -31 40 -32 47 C-33 54 -44 55 -45 62 C-46 69 -35 74 -35 87 C-35 103 -48 112 -66 113 C-84 114 -98 122 -101 142 C-103 158 -98 176 -84 192 L-78 204 L-78 250'
const vase = 'M-66 -250 L-66 -200 ' + edge + ' L78 250 ' + mirror()
/** The same line backwards on the other side. */
function mirror() {
  const n = [...('M-66 -200 ' + edge).matchAll(/-?\d+/g)].map(m => +m[0])
  const p = []
  for (let i = 0; i < n.length; i += 2) p.push([-n[i], n[i + 1]])
  // One start, curves of three points each, and two straight lines at the foot.
  const last = p.length - 3
  let d = `L${p.at(-2)} L${p[last]} `
  for (let c = last; c > 0; c -= 3) d += `C${p[c - 1]} ${p[c - 2]} ${p[c - 3]} `
  return d + 'L66 -250 Z'
}

/** A running Greek key around a circle. */
function meander(r1, r2, count) {
  const unit = [[0, 4], [0, 0], [4, 0], [4, 3], [2, 3], [2, 2], [3, 2], [3, 1], [1, 1], [1, 4]]
  const pts = []
  const at = (u, v) => { const a = (u / (count * 5)) * TAU, r = r1 + (r2 - r1) * (1 - v / 4); return [r * Math.sin(a), -r * Math.cos(a)] }
  for (let n = 0; n < count; n++) for (let i = 0; i < unit.length; i++) {
    const [u, v] = unit[i], [pu, pv] = i ? unit[i - 1] : [-4, 4]
    for (let s = 1; s <= 3; s++) pts.push(at(n * 5 + pu + ((u - pu) * s) / 3, pv + ((v - pv) * s) / 3))
  }
  return line(pts) + 'Z'
}
const strip = (count, h) => {
  const unit = [[0, 4], [0, 0], [4, 0], [4, 3], [2, 3], [2, 2], [3, 2], [3, 1], [1, 1], [1, 4]]
  return line(Array.from({ length: count }, (_, n) => unit.map(([u, v]) => [(n * 5 + u) * h / 4 + 1, v * h / 4 + 1])).flat())
}
const spiral = (x, y, r, turn = 1) => line(Array.from({ length: 26 }, (_, i) => { const a = i / 25 * TAU * 1.6, q = r * (1 - i / 29); return [x + turn * q * Math.cos(a), y + q * Math.sin(a)] }))

function attic() {
  // Hair is one dark cap with a thin line of clay left between it and the vase. One head has curls, the other a key.
  const hairline = x => (x > -178 ? -142 + ((-64 - x) / 114) ** 1.7 * 82 : -60 + (-178 - x) * 0.8)
  const curls = [], keys = []
  for (let row = 0; row < 12; row++) for (let i = 0; i < 10; i++) {
    const x = -88 - i * 19 - (row % 2) * 9.5, y = -226 + row * 17
    if (Math.hypot(x, y) > 233 || y > hairline(x) - 11) continue
    curls.push(spiral(x, y, 7.6))
    const k = 6.4
    keys.push(line([[-x - k, y + k], [-x - k, y - k], [-x + k, y - k], [-x + k, y + k * .6], [-x - k * .25, y + k * .6], [-x - k * .25, y - k * .15], [-x + k * .3, y - k * .15]]))
  }
  const hair = 'M-73 -250L-73 -194C-70 -174 -66 -158 -65 -142C-100 -137 -156 -112 -178 -60C-196 -44 -222 -26 -260 -4L-260 -250Z'
  const eye = 'M-146 -58C-128 -78 -100 -78 -80 -61C-98 -47 -128 -46 -146 -58Z'
  const leaves = Array.from({ length: 8 }, (_, i) => { const x = -78 - i * 20.5, y = hairline(x) - 21; return `<path d="M0 0C6 -10 19 -12 30 -3C20 6 8 7 0 0Z" transform="translate(${f(x)} ${f(y)}) rotate(${i % 2 ? 196 - i * 6 : 146 - i * 6})"/>` }).join('')
  const half = `<path d="${hair}" class="ground"/><path d="${eye}" class="cut"/><circle cx="-112" cy="-62" r="8.5" class="cut fill"/><path d="M-152 -80C-130 -101 -96 -101 -72 -84" class="cut thick"/>
    <path d="M-204 -28c-15 -9 -25 4 -21 21c3 14 13 25 21 19c7 -6 -2 -12 1 -21c3 -8 5 -14 -1 -19Z" class="cut"/><path d="M-43 34C-54 35 -62 32 -68 28" class="cut"/><path d="M-31 1C-41 -3 -45 -13 -40 -20" class="cut"/>
    <path d="M-101 142C-132 138 -168 120 -190 86" class="cut"/>`
  return `<svg viewBox="-330 -330 660 660" class="attic" aria-hidden="true">
    <defs><clipPath id="bowl"><circle r="243"/></clipPath></defs>
    <circle r="318" class="figure"/><circle r="308" class="ground"/>
    <path d="${meander(262, 296, 34)}" class="key"/><circle r="250" class="rim"/>
    <g clip-path="url(#bowl)"><circle r="240" class="figure"/><path d="${vase}" class="ground"/>
      ${half}<g transform="scale(-1 1)">${half}</g>
      <path d="${curls.join('')}" class="curl"/><path d="${keys.join('')}" class="curl"/>
      <g class="leaf">${leaves}</g><g class="leaf" transform="scale(-1 1)">${leaves}</g>
      <path d="M-66 -200H66M-60 -190H60M-84 194H84M-78 205H78" class="band"/>
      <text y="-216" text-anchor="middle" class="inscription small">ΖΗΝΩΝ</text>
      <text class="inscription" text-anchor="middle" y="160">ΠΑΡΑ</text><text class="inscription" text-anchor="middle" y="184">ΔΟΞΟΝ</text>
    </g></svg>`
}

const gear = (x, y, r, teeth, spokes, turn, name = '') => {
  const pts = [], h = Math.min(9, r * TAU / teeth * 0.75)
  for (let i = 0; i < teeth; i++) { const a = i / teeth * TAU, w = TAU / teeth; pts.push([r * Math.cos(a), r * Math.sin(a)], [(r + h) * Math.cos(a + w / 2), (r + h) * Math.sin(a + w / 2)]) }
  const arms = Array.from({ length: spokes }, (_, i) => `<path d="M-7 ${f(-r * .16)}L-10 ${f(-r * .86)}H10L7 ${f(-r * .16)}Z" transform="rotate(${i * 360 / spokes})"/>`).join('')
  return `<g transform="translate(${x} ${y})" class="gear ${name}"><g class="turns" style="--turn:${turn}deg"><path fill-rule="evenodd" d="${line(pts)}Z${spokes ? `M${f(r * .84)} 0A${f(r * .84)} ${f(r * .84)} 0 1 0 ${f(-r * .84)} 0A${f(r * .84)} ${f(r * .84)} 0 1 0 ${f(r * .84)} 0Z` : ''}"/>${arms}<circle r="${f(r * .2)}"/><circle r="${f(r * .92)}" class="score"/><circle r="${f(r * .07)}" class="axle"/></g></g>`
}
const ticks = (r1, r2, n, skip = 0) => Array.from({ length: n }, (_, i) => { if (skip && i % skip === 0) return ''; const a = i / n * TAU; return line([[r1 * Math.sin(a), -r1 * Math.cos(a)], [r2 * Math.sin(a), -r2 * Math.cos(a)]]) }).join('')
function mechanism() {
  const months = 'ΘΩΘ ΦΑΩΦΙ ΑΘΥΡ ΧΟΙΑΚ ΤΥΒΙ ΜΕΧΕΙΡ ΦΑΜΕΝΩΘ ΦΑΡΜΟΥΘΙ ΠΑΧΩΝ ΠΑΥΝΙ ΕΠΕΙΦΙ ΜΕΣΟΡΗ'.split(' ')
  return `<svg viewBox="-330 -330 660 660" class="mechanism" aria-hidden="true">
    <defs><path id="ring" d="M0 -278A278 278 0 1 1 -.1 -278"/></defs>
    <circle r="318" class="plate"/><circle r="318" class="score"/><circle r="296" class="score"/><circle r="262" class="score"/><circle r="250" class="score"/>
    <path d="${ticks(298, 308, 365)}${ticks(298, 316, 73)}" class="tick"/><path d="${ticks(262, 296, 12)}" class="tick"/><path d="${ticks(250, 262, 120)}" class="tick"/>
    <text class="engraved">${months.map((m, i) => `<textPath href="#ring" startOffset="${f((i + .5) / 12 * 100)}%" text-anchor="middle">${m}</textPath>`).join('')}</text>
    ${gear(0, 0, 214, 111, 4, 6, 'large')}${gear(-124, -98, 74, 38, 0, -17.5, 'mid')}${gear(-124, -98, 42, 24, 4, -17.5, 'brass')}${gear(96, 96, 92, 48, 5, -13.9, 'brass')}${gear(118, -92, 50, 26, 0, 25.6, 'mid')}${gear(-70, 112, 58, 30, 3, 22, 'mid')}
    <g class="hand"><g class="turns" style="--turn:30deg"><path d="M-3 24L-2 -236L0 -248L2 -236L3 24Z"/><circle r="15"/></g></g>
    <g class="hand moon"><g class="turns" style="--turn:72deg"><path d="M-2 20L-1.5 -176H1.5L2 20Z"/><circle cy="-186" r="13"/><path d="M0 -199A13 13 0 0 1 0 -173A20 20 0 0 0 0 -199Z" class="shade"/></g></g>
    <circle r="6" class="axle"/></svg>`
}

const tortoise = (x, y, size, flip = 1) => `<g transform="translate(${x} ${y}) scale(${size * flip} ${size})" class="tortoise"><path d="M-20 0C-20 -15 -9 -21 1 -21C12 -21 20 -14 21 -2C15 2 -14 2 -20 0Z"/><path d="M20 -5C24 -13 31 -14 34 -10C36 -7 34 -3 29 -3C26 -2 23 0 20 -1Z"/><path d="M-15 0L-18 8H-10L-7 1ZM9 1L10 8H18L16 0ZM-20 -2L-27 1L-20 2Z"/><path class="seam" d="M-12 -14L-6 -7L4 -7L10 -15M-6 -7L-9 1M4 -7L7 1M-6 -7L-2 -20"/></g>`
function impossible() {
  const n = 4.4, s = 62
  const at = ([i, j]) => { const x = i + j / 2, y = -j * Math.sqrt(3) / 2; const cx = n / 2, cy = -n / (2 * Math.sqrt(3)); return [(x - cx) * s, (y - cy) * s] }
  const faces = [
    [[0, 0], [n + 1, 0], [-2, n + 3], [-1, n + 3], [n + 3, -1], [0, -1]],
    [[0, n], [0, -1], [n + 3, -1], [n + 3, -2], [-1, -2], [-1, n + 1]],
    [[n, 0], [-1, n + 1], [-1, -2], [-2, -1], [-2, n + 3], [n + 1, 0]],
  ]
  const hatch = (id, angle, gap, width) => `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})"><path d="M0 0H${gap}" stroke-width="${width}"/></pattern>`
  return `<svg viewBox="-330 -350 660 660" class="impossible" aria-hidden="true"><defs>${hatch('h1', 0, 4.2, 1)}${hatch('h2', 60, 4.6, 5.2)}${hatch('h3', -60, 4.2, 2.6)}</defs>
    ${faces.map((p, i) => `<path d="${line(p.map(at))}Z" class="face"/><path d="${line(p.map(at))}Z" class="hatch" fill="url(#h${i + 1})"/>`).join('')}
    ${tortoise(...[at([.6, 0])[0], at([.6, 0])[1] - 9], 1.15)}${(() => { const [x, y] = at([-2, 3.2]); return `<g transform="translate(${f(x)} ${f(y)}) rotate(-60) translate(0 -9)">${tortoise(0, 0, 1.15)}</g>` })()}${(() => { const [x, y] = at([3.1, 3.3]); return `<g transform="translate(${f(x)} ${f(y)}) rotate(60) translate(0 -9)">${tortoise(0, 0, 1.15)}</g>` })()}
  </svg>`
}

/** Zeno: before the whole way comes half of it, before that half of the half. */
function halves() {
  let d = '', x = -300, w = 600, y = -300, h = 600
  const boxes = []
  for (let i = 0; i < 9; i++) {
    boxes.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(i % 2 ? w : w / 2)}" height="${f(i % 2 ? h / 2 : h)}" class="half h${i}"/>`)
    if (i % 2) { y += h / 2; h /= 2 } else { x += w / 2; w /= 2 }
  }
  return `<svg viewBox="-330 -330 660 660" class="halves" aria-hidden="true">${boxes.join('')}<g transform="translate(-150 0) scale(.98)"><path d="${vase}" class="mark-line"/></g></svg>`
}
const mark = size => `<svg viewBox="-250 -250 500 500" width="${size}" height="${size}" class="mark" aria-hidden="true"><defs><clipPath id="m"><rect x="-250" y="-250" width="500" height="500" rx="112"/></clipPath></defs><g clip-path="url(#m)"><rect x="-250" y="-250" width="500" height="500" class="mark-face"/><path d="${vase}" class="mark-vase"/></g></svg>`
