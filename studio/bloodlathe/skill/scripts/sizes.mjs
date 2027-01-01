// How large wings, necks and heads are, measured in the first picture: nobody draws the wings, and a neck or a head is drawn alone on its sheet, where nothing shows its size.
// Whoever sees the picture gives plain lengths in one unit of their own. The sums are done here, and a length the picture doesn't show is 0: then the build takes a usual one.
const number = description => ({ type: 'number', description })
const LENGTHS = { neck: 'How long that one neck is, from where it leaves the shoulders to the back of the skull, along its bends', neck_thick: 'How thick that neck is in its middle, across', head: 'How long its head is, from the tip of the snout to the back of the skull, without horns',
  wing_arm: 'One wing from its shoulder to its bend. 0 if it has none, or if this part is folded away or hidden', wing_hand: 'The same wing from its bend to its farthest tip. 0 if it has none' }
/** The question. high: what its height is called here. */
export const question = (high, ...of) => { const properties = Object.fromEntries([['high', number(high)], ...of.map(n => [n, number(LENGTHS[n])])]); return { type: 'object', description: `Lengths measured in the first picture, all with the same ruler, such as thousandths of the picture's width. Measure, don't guess from what such a creature usually has: the build makes them as large as you say. ${of.includes('neck') ? 'Of several necks or wings take one that is about as near to the viewer as the body and lies across the view' : 'Take the wing that lies more across the view'}, not one that points at the viewer. 0 for what the picture doesn't show well enough`, properties, required: Object.keys(properties), additionalProperties: false } }

// in heights of the back, or of a whole person: what can be built
const BEAST = { neck: [.3, 6], neck_thick: [.08, .8], head: [.12, 1.6], wing: [.5, 5] }, PERSON = { wing: [.3, 2] }
// folded, a wing hides its arm behind its hand: so much of its length is hand
const HAND = { feathers: .57, bat: .53 }
/** Metres: { neck_long, neck_thick, head_long, span }, each only if the picture showed it. tall: the height in metres. */
export function measured(m, { tall, wings = 'none', person = false }, changed = []) {
  const out = {}; if (!m || !Object.entries(m).some(([k, x]) => k != 'high' && x > 0)) return out
  if (!(m.high > 0)) { changed.push('sizes: without its height in the same unit the other lengths say nothing, so they are left out and it gets the usual sizes'); return out }
  const limits = person ? PERSON : BEAST, put = (to, name, x, times = 1) => { if (!(x > 0)) return; const r = x / m.high, [low, high] = limits[name], v = Math.min(high, Math.max(low, r)); if (v != r) changed.push(`sizes: ${name.replace('_', ' ')} of ${r.toFixed(2)} heights is beyond what can be made, ${low} to ${high}, so it gets ${v}`); out[to] = +(v * tall * times).toFixed(2) }
  if (!person) { put('neck_long', 'neck', m.neck); put('neck_thick', 'neck_thick', m.neck_thick); put('head_long', 'head', m.head) }
  if (HAND[wings]) { const arm = Math.max(0, m.wing_arm || 0), hand = Math.max(0, m.wing_hand || 0); put('span', 'wing', Math.max(hand ? arm + hand : arm / (1 - HAND[wings]), hand / HAND[wings]), 2) }
  return out
}
