// node --test studio/bloodlathe/skill/scripts/shape.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { beside, body, guarded, picture, png, posed, remark, seen, told, words, write } from './shape.mjs'

const person = { high: 800, head: 108, shoulders: 210, legs: 380, feet: 'usual', stance: '', back: ' ', keep: [] }
const ogre = { high: 600, head: 150, shoulders: 420, legs: 180, feet: 'huge', stance: 'Hunched, the chin at the height of the armpits', back: 'A shell, a head higher than the crown', keep: ['No neck.', 'a barrel of a belly', ''] }

test('an ordinary person is ordered as before, an ogre by its own measures', () => {
  assert.equal(told(person), null); assert.equal(told(undefined), null); assert.equal(words(undefined, ''), ''); assert.equal(posed('The figure stands upright, legs apart.', null), 'The figure stands upright, legs apart.')
  const s = told(ogre), w = words(s, ''); assert.equal(s.feet, 'huge'); assert.deepEqual(s.keep, ['No neck', 'a barrel of a belly'])
  assert.match(w, /only 4 times as high as its own head/); assert.match(w, /70 % as wide/); assert.match(w, /only 30 % of its height/); assert.match(w, /a quarter as long/); assert.match(w, /a head higher than the crown\./)
  const p = posed('The figure stands upright, legs apart with clear blue, feet pointing forward, head upright looking straight ahead, mouth closed', s); assert.match(p, /IN ITS OWN POSTURE.*Hunched/); assert.doesNotMatch(p, /stands upright|head upright/)
})
test('arms longer or shorter than a person\'s are ordered so, and older answers have none', () => { assert.equal(told({ ...person, arms: 350 }), null); assert.match(told({ ...person, arms: 520 }).build[0], /^each arm, stretched out, is 65 % as long/); assert.match(told({ ...person, arms: 200 }).build[0], /only 25 %/) })
test('what the picture does not show is not made up', () => { assert.equal(told({ ...person, high: 0 }), null); assert.equal(told({ ...person, head: 0, shoulders: 0, legs: 0 }), null) })

// a folder with a first drawing, and a painter and a judge who do as they are told
const scene = (t, answers, comes = true) => {
  const folder = mkdtempSync(join(tmpdir(), 'shape-')); t.after(() => rmSync(folder, { recursive: true })); mkdirSync(join(folder, 'source')); const file = join(folder, 'source/body.png'); writeFileSync(file, 'first')
  const went = { drawn: 0, asked: 0, said: [] }
  return { folder, file, went, go: () => guarded(folder, { brief: { sheets: { who: 'the ogre' } }, master: 'm.png', draw: async () => { went.drawn++; if (comes) writeFileSync(file, 'second'); return comes }, look: async () => { went.asked++; const a = answers.shift(); if (a instanceof Error) throw a; return a }, say: t => went.said.push(t) }) }
}
const loss = much => ({ part: 'back', what: 'The shell is gone.', how: 'Draw the shell a head higher than the crown', much })

test('a good drawing costs one look and no picture, and so does one with small differences', async t => {
  for (const lost of [[], [loss('little')]]) { const s = scene(t, [{ lost }]); assert.equal(await s.go(), 'good'); assert.equal(s.went.drawn, 0); assert.equal(s.went.asked, 1); assert.ok(seen(s.folder).done()) } })
test('what is plainly lost is drawn once more, with the loss in the order', async t => {
  const s = scene(t, [{ lost: [loss('plain')] }, { better: 'second', lost: [] }]); assert.equal(await s.go(), 'good'); assert.equal(s.went.drawn, 1); assert.equal(readFileSync(s.file, 'utf8'), 'second'); assert.equal(readFileSync(join(s.folder, 'source/old/body-1.png'), 'utf8'), 'first'); assert.match(words(null, seen(s.folder).again()), /a head higher than the crown/) })
test('never a third time, and the better of the two stays', async t => {
  const s = scene(t, [{ lost: [loss('plain')] }, { better: 'first', lost: [loss('plain')] }, { lost: [loss('plain')] }]); assert.equal(await s.go(), 'lost'); assert.equal(readFileSync(s.file, 'utf8'), 'first'); assert.ok(existsSync(join(s.folder, 'source/old/body-1-again.png')))
  assert.equal(await s.go(), 'lost'); assert.equal(s.went.drawn, 1) })
test('no second drawing or no answer leaves the first where it was', async t => {
  const s = scene(t, [{ lost: [loss('plain')] }], false); assert.equal(await s.go(), 'lost'); assert.equal(readFileSync(s.file, 'utf8'), 'first')
  const q = scene(t, [new Error('the allowance is spent')]); assert.equal(await q.go(), 'unseen'); assert.equal(q.went.drawn, 0); assert.match(q.went.said[0], /allowance is spent/) })

// a figure of boxes, on a sheet and as a model: left and right, low and high, back and front
const boxes = (foot, hump) => [[-.9, .9, 1.3, 1.45, -.08, .08], [-.35, .35, .7, 1.6, -.25, .25], [-.12, .12, 1.6, 2, -.12, .12], [-.3, -.1, 0, .7, -.1, .1], [.1, .3, 0, .7, -.1, .1], [-.3, -.1, 0, .12, -.1, foot], [.1, .3, 0, .12, -.1, foot], ...(hump ? [[-.3, .3, 1.1, 1.9, -.6, -.2]] : [])]
const model = parts => { const t = []; for (const [a, b, c, d, e, f] of parts) { const p = [[a, c, e], [b, c, e], [b, d, e], [a, d, e], [a, c, f], [b, c, f], [b, d, f], [a, d, f]]; for (const [i, j, k, l] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]) t.push([p[i], p[j], p[k]], [p[i], p[k], p[l]]) } return t }
const sheet = parts => { const W = 1200, H = 600, rgb = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) rgb.set([31, 63, 208], i * 3)
  for (let n = 0; n < 8; n += 2) for (const [a, b, c, d, e, f] of parts) { const [l, r] = [[a, b], [-f, -e], [-b, -a], [e, f]][n / 2]; for (let y = 275 - d * 110; y < 275 - c * 110; y++) for (let x = 150 + l * 110; x < 150 + r * 110; x++) rgb.set([120, 90, 60], ((Math.round(y) + (n > 3 ? 300 : 0)) * W + n % 4 * 300 + Math.round(x)) * 3) }
  return png(write(W, H, rgb)) }
const bad = (drawn, made) => beside(sheet(drawn), model(made)).zones.filter(z => !z.good).map(z => z.part)

test('a model like its drawing is fine, and a small foot or a missing hump is told', () => {
  assert.deepEqual(bad(boxes(.4, true), boxes(.4, true)), []); assert.deepEqual(bad(boxes(.5), boxes(.15)), ['feet']); assert.ok(bad(boxes(.4, true), boxes(.4)).includes('trunk and back'))
  const r = beside(sheet(boxes(.5)), model(boxes(.15))); assert.match(remark(r.zones[0]), /^feet: not as they were drawn, .*NOT GOOD$/); assert.equal(png(picture(r)).h, 780); assert.equal(beside(null, model(boxes(.4))), null)
})
test('legs that were set straight under the hips are still the same legs', () => { const apart = boxes(.4).map(b => b[3] <= .7 ? [b[0] + Math.sign(b[0]) * .1, b[1] + Math.sign(b[0]) * .1, ...b.slice(2)] : b); assert.deepEqual(bad(apart, boxes(.4)), []) })
test('the body is read out of a model, and what it carries is not', () => {
  const t = model([[0, 1, 0, 1, 0, 1]]).slice(0, 1), spots = Buffer.from(new Float32Array(t.flat(2)).buffer), order = Buffer.from(new Uint16Array([0, 1, 2, 0]).buffer), bin = Buffer.concat([spots, order])
  const j = Buffer.from(JSON.stringify({ nodes: [{ name: 'body', mesh: 0 }, { name: 'tool', mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], accessors: [{ bufferView: 0, componentType: 5126, count: 3 }, { bufferView: 1, componentType: 5123, count: 3 }], bufferViews: [{ byteOffset: 0 }, { byteOffset: 36 }] })), head = Buffer.alloc(20), next = Buffer.alloc(8); head.writeUInt32LE(j.length, 12)
  assert.deepEqual(body(Buffer.concat([head, j, next, bin])), t) })
