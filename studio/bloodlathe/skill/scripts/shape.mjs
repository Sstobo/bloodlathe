#!/usr/bin/env node
// Holds what was made against what it was made from, so that bulk, posture, back and feet aren't lost on the way. Twice, and never with a picture more than it needs:
// 1 the drawing of the body against the first picture, BEFORE anything is drawn from it. Looking costs no picture. If something is plainly lost the body is drawn once more with that said, and the better of the two stays. Never a third time.
// 2 the finished model against the drawing of the body, by their outlines. No picture at all.
//   shape.mjs look FOLDER                  looks at source/body.png and says what is lost; without the ChatGPT app it says what to look at
//   shape.mjs again FOLDER "what is lost"   puts that drawing away into source/old/ and its loss into the next order. Once: a second time only with --anyway
//   shape.mjs good FOLDER                  somebody looked and is content
//   shape.mjs model FOLDER MODEL.glb [OUT.png]     the second one. Each thing that is lost is a line with NOT GOOD
// What was seen lies in source/shape.json: { good, looks: [{ lost }], again }, again being the words for the next order.
import { createHash } from 'node:crypto'; import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'; import { basename, join, resolve } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { crc32, deflateSync, inflateSync } from 'node:zlib'

const text = description => ({ type: 'string', description }), number = description => ({ type: 'number', description }), one = (description, ...of) => ({ type: 'string', enum: of, description }), group = (description, properties) => ({ type: 'object', description, properties, required: Object.keys(properties), additionalProperties: false })
const list = (description, items) => ({ type: 'array', items, description })

/// The question about a person's shape, for brief.mjs. It may be missing in older answers.
export const question = () => group('What makes its shape its own, seen as a black shadow. The body is drawn anew, upright and with its arms out, and an ordinary person comes of it if nobody says this. Measure the lengths in the first picture with one ruler, such as thousandths of its width. 0 for what it doesn\'t show', {
  high: number('From the soles to the crown, without hat and hair. If it is stooped, straight up from the floor to the top of its head'), head: number('Its head from chin to crown'), shoulders: number('How wide it is across shoulders and upper arms, at the widest, armour and humps that belong to it counted'), legs: number('From the floor up to the crotch'), arms: number('One arm from the top of the shoulder to the fingertips, along its bends, the longer one if one comes towards the viewer'),
  feet: one('How long one foot or boot is beside its height. usual: about a seventh, as a person\'s. large: about a fifth. huge: a quarter or more', 'usual', 'large', 'huge'),
  stance: text('How it ALWAYS carries itself, whatever it does in this picture, if that isn\'t upright like a person: hunched back, head low between the shoulders or thrust forward, bent knees, bow legs. With how far: "the chin at the height of the armpits". Empty if it stands upright'),
  back: text('What rises from its back and shoulders and belongs to its body: hump, shell, spikes, plates, crest, slabs of muscle. Where it begins and ends, how far it stands off, and how high it reaches beside the head as seen from the FRONT. Nothing that is carried, no wings, no cape. Empty if there is nothing'),
  keep: list('Three to six things, each in a few words, by which everybody would know its shape from all others, the most important first. Only of its body and what is worn close to it, nothing about hands, pose, hat or tools. "No neck: the jaw sits on the chest"', { type: 'string' }) })

const sentence = t => { const s = String(t ?? '').trim(); return s && !/[.!]$/.test(s) ? s + '.' : s }
const round = (x, n = 1) => +x.toFixed(n)
/// What goes into the brief: { build, stance, back, keep, feet }, each only if there is something to say. An ordinary person gets none of the numbers.
export function told(a) {
  if (!a) return null
  const out = {}, build = [], has = (...of) => of.every(n => Number.isFinite(a[n]) && a[n] > 0)
  if (has('high', 'head') && a.head < a.high) { const n = a.high / a.head; if (n < 6.3 || n > 9.5) build.push(`the whole figure is ${n < 6.3 ? 'only ' : ''}${round(n)} times as high as its own head`) }
  if (has('high', 'shoulders')) { const n = a.shoulders / a.high; if (n > .34) build.push(`across its shoulders and upper arms it is ${Math.round(n * 100)} % as wide as it is high`) }
  if (has('high', 'legs')) { const n = a.legs / a.high; if (n < .42 || n > .54) build.push(`its legs, from floor to crotch, are ${n < .42 ? 'only ' : ''}${Math.round(n * 100)} % of its height`) }
  if (has('high', 'arms')) { const n = a.arms / a.high; if (n < .36 || n > .54) build.push(`each arm, stretched out, is ${n < .36 ? 'only ' : ''}${Math.round(n * 100)} % as long as the figure is high to the top of its head, measured from the shoulder to the fingertips, and as thick as in the attached picture${n > .54 ? '. So with both stretched out it is far wider than it is high: the whole figure is drawn smaller in all eight cells, until both arms fit at their full length with clear blue beyond the fingertips, and they are never shortened to fit' : ''}`) }
  if (['large', 'huge'].includes(a.feet)) { build.push(`each foot is ${a.feet}, ${a.feet == 'huge' ? 'a quarter' : 'a fifth'} as long as the figure is high, and as wide and thick as in the attached picture`); out.feet = a.feet }
  if (build.length) out.build = build
  for (const n of ['stance', 'back']) if (a[n]?.trim()) out[n] = sentence(a[n])
  const keep = (a.keep ?? []).map(k => String(k).trim().replace(/[.\s]+$/, '')).filter(Boolean).slice(0, 6); if (keep.length) out.keep = keep
  return Object.keys(out).length ? out : null
}
/// The same as words for whoever draws the body. Nothing for a brief without it.
export function words(shape, again) {
  const s = shape ?? {}, out = []
  if (s.build) out.push(`ITS BUILD IS ITS OWN, not an ordinary person's, and the same in every view: ${s.build.join('; ')}.`)
  if (s.back) out.push(`ON ITS BACK AND SHOULDERS: ${s.back} It belongs to the body and is never left out, lowered or made smaller: it stands as far off and as high as in the attached picture, and where it rises beside or above the head it shows in the FRONT view too.`)
  if (s.keep) out.push(`By this everybody knows it, so every view that can show it does: ${s.keep.join('; ')}.`)
  if (again) out.push(`AN EARLIER DRAWING LOST THIS, so take the greatest care of it: ${again}`)
  return out.join(' ')
}
/// The fixed pose, for one that never stands upright.
export const posed = (pose, shape) => shape?.stance ? pose.replace('The figure stands upright, legs apart', `The figure stands still on both feet IN ITS OWN POSTURE, which is not upright: ${shape.stance} It keeps exactly this posture in all eight views, and nobody straightens it. Its legs are apart`).replace('head upright looking straight ahead', 'the head where this posture carries it, turned neither left nor right, the eyes looking straight ahead') : pose

const FORM = () => group('What was lost', { lost: list('Everything of the body\'s SHAPE that the sheet lost or changed against the first picture, the worst first. Empty if it is the same creature', group('One thing', {
  part: one('Where', 'bulk', 'posture', 'head', 'back', 'legs', 'feet', 'arms', 'something else'), what: text('What is different, in one plain sentence: as it is in the picture, and as it is on the sheet'),
  how: text('What to tell the painter so that it comes right, in one or two exact sentences. Say what to draw, with sizes beside other parts of its body, and not what to avoid'),
  much: one('plain: anybody would say at first sight that it is another creature, or that this part is missing. little: one has to compare to see it', 'plain', 'little') })) })
const off = brief => `The sheet is drawn in a fixed pose on purpose, so that a 3D body can be shaped from it: eight views, both arms stretched out level, palms down, empty magenta eye sockets, flat light. That is NO loss, and neither is what was taken off on purpose: ${brief.sheets?.off || 'nothing'} ${brief.wings ? 'Its wings are added later. ' : ''}Of the arms only length and thickness count. Hands are judged elsewhere, so leave them out. Where the first picture hides something, nothing is lost. What it only DOES in the first picture, a step, a lean, a turned or lifted head, is no loss either: only how it is built and always carries itself counts. A view from the front shows things lower and narrower than a picture from the side or above does: allow for that.${brief.animal ? ' It stands square on straight legs with its tail held out behind, mouth perhaps open and without teeth: all on purpose.' : ''}`
const known = brief => { const s = brief.shape; return s ? ` This was seen in the first picture before: ${[...(s.build ?? []), s.stance, s.back, ...(s.keep ?? [])].filter(Boolean).join('; ')}.` : '' }
const ask = brief => `The first attached picture is a creature for a game: ${brief.sheets?.who ?? brief.identity}. The second is a sheet of its body from eight sides, drawn after that picture. Everything else is made from the sheet, so what it lost is lost for good. Compare only the SHAPE: how heavy and wide the trunk is, how large the head is beside the body, how it carries back and head, what stands on its back and shoulders and how high, how long and thick arms and legs are, how large the feet are and what shape they have. Nothing about colours, details of the painting or light.${known(brief)} ${off(brief)} Be fair: most sheets are good, and having one drawn again costs its owner. Call a loss plain only if it is.`

const CHECK = ['bulk: as heavy, wide and deep in the trunk as in the picture, and the head as large beside it', 'posture: a hunch, a low or forward head, bent legs are still there', 'back: a hump, shell, spikes or plates stand as far off and as high as in the picture, in the front view too', 'arms: as long and thick, now that they are stretched out', 'legs and feet: as thick, long and large, and of the same kind']
const read = f => existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null
/// What is known about the drawing of one character.
export function seen(folder) {
  const at = join(folder, 'source/shape.json'), body = join(folder, 'source/body.png')
  const sha = () => existsSync(body) ? createHash('sha256').update(readFileSync(body)).digest('hex').slice(0, 16) : ''
  const me = { all: () => read(at) ?? { looks: [] }, put: o => writeFileSync(at, JSON.stringify(o, null, 2) + '\n'), again: () => me.all().again ?? '',
    // somebody looked at the very drawing that lies there now
    done: () => { const o = me.all(), last = o.looks.at(-1); return !!sha() && (o.good == sha() || last?.sheet == sha()) },
    good() { me.put({ ...me.all(), good: sha() }) },
    note(lost) { const o = me.all(); me.put({ ...o, looks: [...o.looks, { sheet: sha(), lost }] }) },
    /// Puts the drawing and all that was drawn from it away. Where to.
    away(again) { const old = join(folder, 'source/old'); mkdirSync(old, { recursive: true }); let n = 1; while (existsSync(join(old, `body-${n}.png`))) n++
      const gone = []; for (const f of ['body', 'body-normal', 'head', 'head-normal', 'hand', 'hand-normal', 'foot', 'foot-normal', 'hand-right', 'hand-right-normal', 'foot-right', 'foot-right-normal']) if (existsSync(join(folder, 'source', f + '.png')) && /^body/.test(f)) { renameSync(join(folder, 'source', f + '.png'), join(old, `${f}-${n}.png`)); gone.push(f) }
      me.put({ ...me.all(), again, good: undefined }); return { old: join(old, `body-${n}.png`), gone } } }
  return me
}
// what is worn or hangs on it is no reason for another drawing
const plainly = lost => lost.filter(l => l.much == 'plain' && l.part != 'something else')
/** Looks at a freshly drawn body, and has it drawn once more if something is plainly lost. draw(): orders it anew and answers true if it came. look(images, prompt, schema): answers a form. say(t, pictures). */
export async function guarded(folder, { brief, master, draw, look, say = () => {} }) {
  const me = seen(folder), body = join(folder, 'source/body.png'); let lost
  try { ({ lost } = await look([master, body], ask(brief), FORM())) } catch (e) { say(`Nobody compared the body with the first picture: ${e.message}. Look yourself before you go on`); return 'unseen' }
  me.note(lost); const bad = plainly(lost)
  if (!bad.length) { say(`The body was held against the first picture: ${lost.length ? 'the same creature, with small differences: ' + lost.map(l => l.what).join(' ') : 'nothing of its shape is lost'}`); return 'good' }
  if (me.again()) { say(`Of its shape this is still lost: ${bad.map(l => l.what).join(' ')} It was drawn twice already, so it stays. Tell the user`); return 'lost' }
  say(`The body lost something of the first picture, so this one drawing is made again, before anything is drawn from it: ${bad.map(l => l.what).join(' ')}`, [body])
  const { old } = me.away(bad.map(l => sentence(l.how)).join(' '))
  if (!await draw()) { renameSync(old, body); say('The second drawing did not come, so the first one stays'); return 'lost' }
  let second; try { second = await look([master, old, body], `${ask(brief).replace('The second is a sheet', 'The second and the third are two sheets').replace('drawn after that picture', 'each drawn after that picture')} Which of the two sheets keeps its shape better? For "lost" judge only that better one.`, (f => group('Which is better', { better: one('first is the second picture, second is the third', 'first', 'second'), ...f.properties }))(FORM())) } catch { second = { better: 'second', lost: [] } }
  if (second.better == 'first') { const o = me.all(), newer = old.replace(/\.png$/, '-again.png'); renameSync(body, newer); renameSync(old, body); me.put(o) }
  me.note(second.lost); const left = plainly(second.lost)
  say(`Of the two bodies the ${second.better} one stays, the other lies in source/old${left.length ? '. Still lost: ' + left.map(l => l.what).join(' ') + ' Tell the user' : ''}`, [body]); return left.length ? 'lost' : 'good'
}

// ---- the finished model beside its drawing ----
/// A PNG of 8 bits without interlace as { w, h, rgb(x, y) }, or null for any other kind.
export function png(b) {
  if (b.subarray(1, 4).toString() != 'PNG') return null
  let at = 8, w, h, kind, colours; const data = []
  while (at < b.length) { const n = b.readUInt32BE(at), t = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); at += 12 + n
    if (t == 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); kind = d[9]; if (d[8] != 8 || d[12]) return null } else if (t == 'PLTE') colours = d; else if (t == 'IDAT') data.push(d); else if (t == 'IEND') break }
  const many = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind], raw = inflateSync(Buffer.concat(data)), row = w * many, p = Buffer.alloc(row * h); if (!many) return null
  for (let y = 0; y < h; y++) { const f = raw[y * (row + 1)], from = y * (row + 1) + 1, to = y * row
    for (let x = 0; x < row; x++) { const l = x >= many ? p[to + x - many] : 0, u = y ? p[to + x - row] : 0, c = x >= many && y ? p[to + x - row - many] : 0
      let add = 0; if (f == 1) add = l; else if (f == 2) add = u; else if (f == 3) add = l + u >> 1; else if (f == 4) { const q = l + u - c, a = Math.abs(q - l), e = Math.abs(q - u), g = Math.abs(q - c); add = a <= e && a <= g ? l : e <= g ? u : c }
      p[to + x] = raw[from + x] + add } }
  return { w, h, rgb: (x, y) => { const i = y * row + x * many; if (kind == 3) return [0, 1, 2].map(c => colours[p[i] * 3 + c]); return many < 3 ? [p[i], p[i], p[i]] : [p[i], p[i + 1], p[i + 2]] } }
}
export function write(w, h, rgb) {
  const rows = Buffer.alloc(h * (1 + w * 3)); for (let y = 0; y < h; y++) rgb.copy(rows, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3)
  const part = (t, d) => { const a = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), s = Buffer.alloc(4); n.writeUInt32BE(d.length); s.writeUInt32BE(crc32(a)); return Buffer.concat([n, a, s]) }, head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))])
}
// every outline is brought to this many dots from sole to crown, in a field half as wide again on each side
const TALL = 240, WIDE = 400, HIGH = TALL + 20, FLOOR = HIGH - 10
/// One of the eight cells as { on, rgb }, its sole on FLOOR, its middle in the middle.
function drawn(sheet, cell) {
  const s = Math.min(sheet.w / 4, sheet.h / 2), x0 = Math.floor(cell % 4 * sheet.w / 4), y0 = Math.floor(cell / 4 | 0) * Math.floor(sheet.h / 2), n = Math.floor(s), back = [[3, 3], [n - 4, 3], [3, n - 4], [n - 4, n - 4]].map(([x, y]) => sheet.rgb(x0 + x, y0 + y)).sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])[1]
  const on = (x, y) => { if (x < 0 || y < 0 || x >= n || y >= n) return false; const c = sheet.rgb(x0 + x, y0 + y); return Math.hypot(c[0] - back[0], c[1] - back[1], c[2] - back[2]) > 70 }
  // a row or a column counts if more than a speck of it is body
  let top = n, low = 0, left = n, right = 0; const rows = new Int32Array(n), columns = new Int32Array(n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) { rows[y]++; columns[x]++ }
  for (let i = 0; i < n; i++) { if (rows[i] > 2) { top = Math.min(top, i); low = Math.max(low, i) } if (columns[i] > 2) { left = Math.min(left, i); right = Math.max(right, i) } } if (low - top < n / 4) return null
  const k = (low - top + 1) / TALL, mid = (left + right) / 2, out = new Uint8Array(WIDE * HIGH), rgb = Buffer.alloc(WIDE * HIGH * 3)
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) { const u = Math.round(mid + (x - WIDE / 2) * k), v = Math.round(low - (FLOOR - y) * k); if (on(u, v)) { out[y * WIDE + x] = 1; rgb.set(sheet.rgb(x0 + u, y0 + v), (y * WIDE + x) * 3) } }
  return { on: out, rgb }
}
/// The body of a model as triangles in metres, without what it carries or wears loosely. Skin rests as it was shaped, arms out.
export function body(b) {
  const n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n)), bin = b.subarray(28 + n), out = []
  const view = (a, size) => { const v = j.bufferViews[a.bufferView], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride || size; return i => from + i * step }
  for (const node of j.nodes) { if (node.mesh == null || !/^(body|arms|hands|feet|claws|skin|eye)/.test(node.name ?? '')) continue
    for (const p of j.meshes[node.mesh].primitives) { const a = j.accessors[p.attributes.POSITION], i = j.accessors[p.indices]; if (a?.componentType != 5126 || !i) continue
      const at = view(a, 12), size = { 5121: 1, 5123: 2, 5125: 4 }[i.componentType], to = view(i, size), get = k => size == 4 ? bin.readUInt32LE(to(k)) : size == 2 ? bin.readUInt16LE(to(k)) : bin[to(k)], spot = k => { const o = at(get(k)); return [bin.readFloatLE(o), bin.readFloatLE(o + 4), bin.readFloatLE(o + 8)] }
      for (let t = 0; t + 2 < i.count; t += 3) out.push([spot(t), spot(t + 1), spot(t + 2)]) } }
  return out
}
/// The model from one side, turned by eighths as the sheet is: { on, rgb }, grey and lit from the front.
function shot(triangles, cell, tall, floor) {
  const a = -cell * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), k = TALL / tall, deep = new Float32Array(WIDE * HIGH).fill(-1e9), on = new Uint8Array(WIDE * HIGH), rgb = Buffer.alloc(WIDE * HIGH * 3)
  let left = 1e9, right = -1e9; const flat = triangles.map(t => t.map(([x, y, z]) => { const u = (x * c + z * s) * k; left = Math.min(left, u); right = Math.max(right, u); return [u, FLOOR - (y - floor) * k, (z * c - x * s) * k] })), mid = (left + right) / 2
  for (const [p, q, r] of flat) { const [x1, x2, x3] = [p, q, r].map(v => v[0] - mid + WIDE / 2), area = (x2 - x1) * (r[1] - p[1]) - (x3 - x1) * (q[1] - p[1]); if (Math.abs(area) < 1e-9) continue
    const nx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), ny = (q[2] - p[2]) * (x3 - x1) - (x2 - x1) * (r[2] - p[2]), light = 70 + 150 * Math.abs(area) / (Math.hypot(nx, ny, area) || 1)
    for (let y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]) - .5)); y <= Math.min(HIGH - 1, Math.max(p[1], q[1], r[1]) + .5); y++) for (let x = Math.max(0, Math.ceil(Math.min(x1, x2, x3) - .5)); x <= Math.min(WIDE - 1, Math.max(x1, x2, x3) + .5); x++) {
      const e = ((x - x1) * (r[1] - p[1]) - (x3 - x1) * (y - p[1])) / area, f = ((x2 - x1) * (y - p[1]) - (x - x1) * (q[1] - p[1])) / area; if (e < -.02 || f < -.02 || e + f > 1.02) continue
      const z = p[2] + e * (q[2] - p[2]) + f * (r[2] - p[2]), i = y * WIDE + x; if (z <= deep[i]) continue; deep[i] = z; on[i] = 1; rgb.fill(light, i * 3, i * 3 + 3) } }
  return { on, rgb }
}
// which part of the height each looks at, from the sole up, and how far to each side of the middle; where nothing is said, all of it.
// The bones set the legs straight under the hips, so of legs and feet only how thick and long they are counts, row by row, and not where they stand
const ZONES = [{ part: 'feet', low: 0, high: .08, cells: [0, 2, 4, 6], moved: true }, { part: 'legs', low: .1, high: .4, cells: [0, 2, 4, 6], moved: true }, { part: 'trunk and back', low: .45, high: .8, cells: [2, 6], side: .5 }, { part: 'head and shoulders', low: .8, high: 1.02, cells: [0, 2, 4, 6], side: .22 }]
const MOST = { feet: .25, legs: .2, 'trunk and back': .18, 'head and shoulders': .2 }
/// How much of each part the model lacks and how much it has too much, as shares of what was drawn: [{ part, lacks, over, good }], with the views to paint. null if the sheet can't be read.
export function beside(sheet, triangles) {
  if (!sheet || !triangles.length) return null
  let low = 1e9, high = -1e9; for (const t of triangles) for (const p of t) { low = Math.min(low, p[1]); high = Math.max(high, p[1]) }
  const views = {}; for (const n of [0, 2, 4, 6]) { const a = drawn(sheet, n); if (!a) return null; const b = shot(triangles, n, high - low, low)
    // the middle of the field is that of hands or toes: the trunk says how far the two really lie apart
    let best = 0, most = -1; for (let d = -40; d <= 40; d++) { let same = 0; for (let y = FLOOR - Math.round(TALL * .95); y < FLOOR - TALL * .1; y += 3) for (let x = 60; x < WIDE - 60; x += 2) if (a.on[y * WIDE + x] && b.on[y * WIDE + x + d]) same++; if (same > most || same == most && Math.abs(d) < Math.abs(best)) { most = same; best = d } }
    views[n] = { a, b, d: best } }
  const zones = ZONES.map(z => { let all = 0, lacks = 0, over = 0
    for (const n of z.cells) { const { a, b, d } = views[n]; for (let y = Math.round(FLOOR - z.high * TALL); y <= Math.round(FLOOR - z.low * TALL); y++) { let drawn = 0, made = 0; for (let x = 41; x < WIDE - 41; x++) { if (z.side && Math.abs(x - WIDE / 2) > z.side * TALL) continue; const p = a.on[y * WIDE + x], q = b.on[y * WIDE + x + d]; drawn += p; made += q; if (z.moved) continue; if (p && !q) lacks++; if (q && !p) over++ }
      all += drawn; if (z.moved) { lacks += Math.max(0, drawn - made); over += Math.max(0, made - drawn) } } }
    const r = { part: z.part, lacks: round(lacks / (all || 1), 3), over: round(over / (all || 1), 3) }; return { ...r, good: r.lacks <= MOST[z.part] && r.over <= MOST[z.part] * 1.4 } })
  return { zones, views }
}
/// Above as it was drawn, in the middle the model, below what it lacks in red and what is too much in blue.
export function picture({ views }) {
  const cells = Object.values(views), w = WIDE * cells.length, h = HIGH * 3, out = Buffer.alloc(w * h * 3, 48)
  cells.forEach(({ a, b, d }, n) => { for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) { const i = y * WIDE + x, q = x + d >= 0 && x + d < WIDE ? i + d : -1, put = (row, c) => out.set(c, ((row * HIGH + y) * w + n * WIDE + x) * 3), m = q >= 0 && b.on[q]
    if (a.on[i]) put(0, a.rgb.subarray(i * 3, i * 3 + 3)); if (m) put(1, b.rgb.subarray(q * 3, q * 3 + 3)); if (a.on[i] || m) put(2, a.on[i] && m ? [150, 150, 150] : a.on[i] ? [230, 70, 60] : [70, 150, 240]) } })
  return write(w, h, out)
}
export const remark = z => `${z.part}: ${z.good ? `${Math.round(z.lacks * 100)} % missing and ${Math.round(z.over * 100)} % too much beside its drawing` : `not as they were drawn, ${Math.round(z.lacks * 100)} % missing and ${Math.round(z.over * 100)} % too much   NOT GOOD`}`

if (process.argv[1] && (process.platform == 'win32' ? resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase() : import.meta.url == pathToFileURL(process.argv[1]).href)) {
  const [what, folder, ...a] = process.argv.slice(2), stop = t => { console.error(t); process.exit(1) }; if (!folder) stop('shape.mjs look, again, good or model FOLDER')
  const name = basename(resolve(folder)), brief = JSON.parse(readFileSync(join(folder, 'brief.json'), 'utf8')), me = seen(folder), file = join(folder, 'source/body.png')
  if (what == 'model') {
    if (!existsSync(file) || !existsSync(a[0])) process.exit()
    const r = beside(png(readFileSync(file)), body(readFileSync(a[0]))); if (!r) { console.log('its shape was not held against the drawing: the sheet is of a kind this can\'t read'); process.exit() }
    for (const z of r.zones) console.log(remark(z)); if (a[1]) writeFileSync(a[1], picture(r)); process.exit()
  }
  if (!existsSync(file)) stop(`The drawing of the body comes first: ./bloodlathe orders ${name} body`)
  if (what == 'good') { me.good(); console.log('Noted: the body has kept its shape'); process.exit() }
  if (what == 'again') {
    const lost = a.find(t => t != '--anyway'); if (!lost) stop(`What is lost? ./bloodlathe shape ${name} "the shell stands a head higher than the crown, and shows from the front"`)
    if (me.again() && !a.includes('--anyway')) stop(`The body was drawn again once already, and every drawing costs the user. Build it, show it, and ask. If they want another one: ./bloodlathe shape ${name} "..." anyway`)
    me.away(sentence(lost)); console.log(`Put away into ${folder}/source/old/. Its order says now what was lost: ./bloodlathe orders ${name} body`)
    const from = ['head', 'hand', 'foot'].filter(n => existsSync(join(folder, 'source', n + '.png'))); if (from.length) console.log(`${from.join(', ')} stay. They were drawn from it, so look whether they still fit. No need to draw them again if they do`); process.exit()
  }
  if (what != 'look') stop('shape.mjs look, again, good or model FOLDER')
  const { answer, findCodex } = await import('../../../../tools/art/chatgpt.mjs'), codex = findCodex(), master = brief.references?.master && join(folder, brief.references.master)
  if (codex && master) try { const { lost } = await answer({ codex, images: [master, file], prompt: ask(brief), schema: FORM() }); me.note(lost)
    for (const l of lost) console.log(`${l.much == 'plain' ? 'LOST' : 'a little'}  ${l.part}: ${l.what}\n      to have it drawn: ${l.how}`); console.log(plainly(lost).length ? `Look yourself. If it is so, and nothing was drawn from it yet, have this one drawing made again: ./bloodlathe shape ${name} "what to draw"` : 'Nothing of its shape is plainly lost'); process.exit() } catch (e) { console.error(`The ChatGPT app gave no answer: ${e.message}`) }
  console.log(`Look at ${file} beside ${master ?? 'the words it was drawn from'}, before anything is drawn from it. Is its shape still there?`); for (const c of [...CHECK, ...(brief.shape?.keep ?? []).map(k => 'its own: ' + k)]) console.log('  - ' + c)
  console.log(`Arms out, empty eyes and things taken off are meant to be so. All there: ./bloodlathe shape ${name} good\nSomething plainly lost: ./bloodlathe shape ${name} "what to draw, with its size". That puts this drawing away and writes it into the order. Once: every drawing costs the user`)
}
