// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureEngine, HandGestureState, pinchRatios, choose, DEFAULTS } from '../js/gestures.js';
import { SCALE, EYE_IN_MODEL, rigScaleFor } from '../js/locomotion.js';
import { fromMediaPipe } from '../js/hand-tracking.js';

// A simple synthetic hand: hand size (wrist -> middle knuckle) = 0.09 m.
// Fingertips spread far from the thumb unless "pinched" toward it.
function hand({ pinch = null, near = 0.015, k = 1, also = null, alsoDist = 0.02 } = {}) {
  const P = (x, y, z = 0) => ({ x: x * k, y: y * k, z: z * k });
  const h = {
    wrist: P(0, 0), middleMCP: P(0, 0.09),
    thumbTip: P(-0.06, 0.08),
    indexTip: P(-0.02, 0.17), middleTip: P(0, 0.18), ringTip: P(0.02, 0.17), pinkyTip: P(0.04, 0.15)
  };
  const t = h.thumbTip;
  const put = (f, d) => { h[f + 'Tip'] = { x: t.x + d * k, y: t.y, z: t.z }; };
  if (pinch) put(pinch, near);
  if (also) put(also, alsoDist);
  return h;
}

test('open hand: no gesture', () => {
  const e = new GestureEngine();
  const c = e.update({ right: hand() });
  assert.equal(c.walk, false); assert.equal(c.turn, 0); assert.equal(c.active, null); assert.equal(c.tracked, 1);
});

test('thumb + index pinch walks forward', () => {
  const e = new GestureEngine();
  assert.equal(e.update({ right: hand({ pinch: 'index' }) }).walk, true);
});

test('thumb + pinky turns right, thumb + ring turns left', () => {
  assert.equal(new GestureEngine().update({ right: hand({ pinch: 'pinky' }) }).turn, 1);
  assert.equal(new GestureEngine().update({ left: hand({ pinch: 'ring' }) }).turn, -1);
});

test('releasing the pinch stops movement immediately', () => {
  const e = new GestureEngine();
  e.update({ right: hand({ pinch: 'index' }) });
  const c = e.update({ right: hand() });
  assert.equal(c.walk, false); assert.equal(c.active, null);
});

test('hysteresis: stays on between press and release thresholds, then turns off', () => {
  const s = new HandGestureState();
  const size = 0.09;
  assert.equal(s.update(hand({ pinch: 'index', near: 0.2 * size })), 'index');          // below press 0.30
  assert.equal(s.update(hand({ pinch: 'index', near: 0.40 * size })), 'index');         // between 0.30 and 0.45: still on
  assert.equal(s.update(hand({ pinch: 'index', near: 0.50 * size })), null);            // above release: off
  assert.equal(s.update(hand({ pinch: 'index', near: 0.40 * size })), null);            // between: stays off
});

test('normalised by hand size: a larger or closer hand gives the same result', () => {
  for (const k of [0.6, 1, 1.8, 25]) {
    const e = new GestureEngine();
    assert.equal(e.update({ right: hand({ pinch: 'index', k }) }).walk, true, 'k=' + k);
    const e2 = new GestureEngine();
    assert.equal(e2.update({ right: hand({ k }) }).walk, false, 'open k=' + k);
  }
});

test('two pinches on one hand: the clearly closer finger wins', () => {
  const e = new GestureEngine();
  const c = e.update({ right: hand({ pinch: 'pinky', near: 0.005, also: 'ring', alsoDist: 0.02 }) });
  assert.equal(c.turn, 1);
});

test('two pinches on one hand that are equally close: no movement (ambiguous)', () => {
  const e = new GestureEngine();
  const c = e.update({ right: hand({ pinch: 'pinky', near: 0.012, also: 'ring', alsoDist: 0.0125 }) });
  assert.equal(c.turn, 0); assert.equal(c.walk, false);
});

test('two hands: walk with one and turn with the other', () => {
  const e = new GestureEngine();
  const c = e.update({ left: hand({ pinch: 'index' }), right: hand({ pinch: 'pinky' }) });
  assert.equal(c.walk, true); assert.equal(c.turn, 1); assert.equal(c.hand, 'both');
});

test('opposite turns from two hands cancel', () => {
  const e = new GestureEngine();
  assert.equal(e.update({ left: hand({ pinch: 'ring' }), right: hand({ pinch: 'pinky' }) }).turn, 0);
});

test('hands lost: everything stops and state resets', () => {
  const e = new GestureEngine();
  e.update({ right: hand({ pinch: 'index' }) });
  const c = e.update({ left: null, right: null });
  assert.equal(c.walk, false); assert.equal(c.tracked, 0);
  assert.equal(e.hands.right.on.index, false);
});

test('invalid hand data is ignored', () => {
  assert.equal(pinchRatios(null), null);
  assert.equal(pinchRatios({ wrist: { x: 0, y: 0, z: 0 }, middleMCP: { x: 0, y: 0, z: 0 }, thumbTip: { x: 0, y: 0, z: 0 } }), null);
});

test('choose() with no active fingers returns null', () => {
  assert.equal(choose({ index: false, ring: false, pinky: false }, { index: 1, ring: 1, pinky: 1 }, DEFAULTS), null);
});

test('MediaPipe adapter maps landmark indices', () => {
  const lm = Array.from({ length: 21 }, (_, i) => ({ x: i, y: 0, z: 0 }));
  const f = fromMediaPipe(lm);
  assert.equal(f.thumbTip.x, 4); assert.equal(f.indexTip.x, 8); assert.equal(f.middleMCP.x, 9); assert.equal(f.ringTip.x, 16); assert.equal(f.pinkyTip.x, 20);
});

test('1:70 scale constants', () => {
  assert.ok(Math.abs(SCALE - 1 / 70) < 1e-12);
  assert.ok(Math.abs(EYE_IN_MODEL - 0.022857) < 1e-5);
  assert.equal(rigScaleFor('eye'), 1);
  assert.equal(rigScaleFor('model'), 70);
});
