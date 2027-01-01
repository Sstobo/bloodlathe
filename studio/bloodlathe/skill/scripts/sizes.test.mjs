// node --test studio/bloodlathe/skill/scripts/sizes.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'
import { measured, question } from './sizes.mjs'; import { written } from './bodies.mjs'

const lengths = { high: 500, neck: 800, neck_thick: 200, head: 250, wing_arm: 0, wing_hand: 0 }
const beast = { shape: 'beast', who: 'the hydra', identity: 'A hydra.', alone: '', backdrop: 'blue', tall: 2, kilos: 9000, necks: 5, does: 'bite', wings: 'none', trunk: 'Squat', head: 'Long', neck: 'Long', tail: 'Scaly', fin: '', eyes: { iris: '#ff8000', white: '#804010', pupil: 'slit' } }
const of = a => written(a, { sha: 'x', line: 'it' })

test('lengths in the picture become metres of this creature', () => { assert.deepEqual(measured(lengths, { tall: 2 }), { neck_long: 3.2, neck_thick: .8, head_long: 1 }); assert.deepEqual(measured({ ...lengths, high: 50, neck: 80, neck_thick: 20, head: 25 }, { tall: 2 }), { neck_long: 3.2, neck_thick: .8, head_long: 1 }) })
test('what the picture does not show is left to the build', () => { assert.deepEqual(measured(undefined, { tall: 2 }), {}); assert.deepEqual(measured({ ...lengths, neck: 0, head: 0 }, { tall: 2 }), { neck_thick: .8 }); const c = []; assert.deepEqual(measured({ ...lengths, high: 0 }, { tall: 2 }, c), {}); assert.match(c.join(), /left out/); assert.deepEqual(measured({ high: 0, neck: 0 }, { tall: 2 }, []), {}) })
test('a spread wing is arm and hand, a folded one is told from its hand', () => {
  const span = (wing_arm, wing_hand, wings = 'feathers') => measured({ high: 100, wing_arm, wing_hand }, { tall: 1, wings }).span
  assert.equal(span(100, 130), 4.6); assert.equal(span(0, 114), 4); assert.equal(span(20, 114), 4); assert.equal(span(0, 106, 'bat'), 4); assert.equal(span(86, 0), 4); assert.equal(span(100, 130, 'none'), undefined) })
test('what nobody can build is brought near, and said', () => { const c = []; assert.equal(measured({ high: 100, wing_arm: 900, wing_hand: 900 }, { tall: 2, wings: 'bat' }, c).span, 20); assert.match(c.join(), /wing of 18\.00 heights is beyond/); assert.equal(measured({ high: 100, wing_arm: 200, wing_hand: 200 }, { tall: 2, wings: 'bat', person: true }).span, 8) })
test('they stand in the brief before the words for the drawings, and older answers work as before', () => {
  const b = of({ ...beast, wings: 'bat', sizes: { ...lengths, wing_arm: 500, wing_hand: 500 } }).brief; assert.equal(b.neck_long, 3.2); assert.equal(b.wings, 'bat span=8'); assert.ok(Object.keys(b).indexOf('head_long') < Object.keys(b).indexOf('sheets'))
  const old = of(beast).brief; assert.equal(old.neck_long, undefined); assert.equal(of({ ...beast, wings: 'bat' }).brief.wings, 'bat') })
test('only what a body can have is asked', () => { assert.deepEqual(question('its back', 'wing_arm', 'wing_hand').required, ['high', 'wing_arm', 'wing_hand']) })
