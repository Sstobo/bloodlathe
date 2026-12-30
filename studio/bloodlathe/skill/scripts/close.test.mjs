import assert from 'node:assert/strict'; import { test } from 'node:test'; import { LIST, kindOf, order } from './close.mjs'
const brief = { identity: 'A captain in a red coat.', references: { master: 'source/master.png' }, sheets: { who: 'the captain' } }
test('which pictures a body has', () => { assert.equal(kindOf(brief, true), 'person'); assert.equal(kindOf(brief, false), 'whole'); assert.equal(kindOf({ sheets: { beast: {} } }, true), 'beast'); assert.equal(kindOf({ chain: 'many=4' }, false), 'chain'); assert.equal(Object.keys(LIST.person).length, 6); assert.equal(Object.keys(LIST.beast).length, 4) })
test('front and back go by the photograph and the master, the others by them too', () => {
  assert.deepEqual(order(brief, 'c', 'person', 'front').refs, ['c/close/front-photo.png', 'c/source/master.png'])
  assert.deepEqual(order(brief, 'c', 'person', 'left').refs, ['c/close/left-photo.png', 'c/close/front.png', 'c/close/back.png', 'c/source/master.png']) })
test('a machine is asked for plates, a person for cloth', () => { assert.match(order({ ...brief, machine: true }, 'c', 'person', 'back').words, /flat plates/); assert.match(order(brief, 'c', 'person', 'back').words, /single threads.*the captain/s) })
