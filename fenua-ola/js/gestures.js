// Shared gesture engine. Used by both Quest 3 (WebXR hand joints) and desktop (MediaPipe world landmarks).
// It has no dependency on three.js or the browser, so it can be unit-tested in Node.
//
// A "hand frame" is a plain object of 3D points in metres (any consistent unit works):
//   { wrist, thumbTip, indexTip, middleTip, ringTip, pinkyTip, middleMCP }  each {x,y,z}
//
// Gestures
//   thumb + index pinch  -> walk forward
//   thumb + pinky pinch  -> turn right
//   thumb + ring pinch   -> turn left
//   no pinch             -> stop

export const DEFAULTS = {
  press: 0.30,      // pinch turns ON when (thumb-to-fingertip distance / hand size) drops below this
  release: 0.45,    // and turns OFF only when it rises above this (hysteresis)
  ambiguity: 0.80,  // if two pinches are on at once, the closest wins only if it is clearly closer
  minHandSize: 1e-4
};

export const FINGERS = ['index', 'ring', 'pinky'];
export const GESTURE_OF = { index: 'walk', pinky: 'turnRight', ring: 'turnLeft' };

export function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Hand size = wrist to middle-finger knuckle (about 9-10 cm for an adult). Normalising by it
// makes the thresholds work for small and large hands, and for any distance from the camera.
export function handSize(h) {
  return dist(h.wrist, h.middleMCP);
}

export function pinchRatios(h, opts = DEFAULTS) {
  if (!h || !h.wrist || !h.middleMCP || !h.thumbTip) return null;
  const s = handSize(h);
  if (!(s > opts.minHandSize)) return null;
  return {
    index: dist(h.thumbTip, h.indexTip) / s,
    ring: dist(h.thumbTip, h.ringTip) / s,
    pinky: dist(h.thumbTip, h.pinkyTip) / s
  };
}

// Pick at most one finger from those currently pinched.
// Rule: the finger whose tip is closest to the thumb wins, but only if it is clearly closer
// than the next one (ratio < next * ambiguity). Otherwise nothing is chosen, to avoid a wrong move
// when, for example, the ring and little fingers curl together.
export function choose(on, ratios, opts = DEFAULTS) {
  const act = FINGERS.filter(f => on[f]).sort((a, b) => ratios[a] - ratios[b]);
  if (act.length === 0) return null;
  if (act.length === 1) return act[0];
  return ratios[act[0]] < ratios[act[1]] * opts.ambiguity ? act[0] : null;
}

export class HandGestureState {
  constructor(opts = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    this.reset();
  }
  reset() {
    this.on = { index: false, ring: false, pinky: false };
    this.finger = null;
    this.ratios = null;
  }
  // Returns the chosen finger ('index' | 'ring' | 'pinky' | null). A missing hand resets everything.
  update(h) {
    const r = pinchRatios(h, this.opts);
    if (!r) { this.reset(); return null; }
    for (const f of FINGERS) {
      this.on[f] = this.on[f] ? r[f] < this.opts.release : r[f] < this.opts.press;
    }
    this.ratios = r;
    this.finger = choose(this.on, r, this.opts);
    return this.finger;
  }
}

// Combines both hands into one movement command.
// Within one hand only one gesture can be active (see choose()).
// Across hands: walking with one hand and turning with the other is allowed.
// Opposite turns from the two hands cancel out (turn = 0) instead of jittering.
export class GestureEngine {
  constructor(opts = {}) {
    this.hands = { left: new HandGestureState(opts), right: new HandGestureState(opts) };
    this.last = GestureEngine.idle();
  }
  static idle() {
    return { walk: false, turn: 0, active: null, hand: null, tracked: 0 };
  }
  reset() {
    this.hands.left.reset();
    this.hands.right.reset();
    this.last = GestureEngine.idle();
  }
  // frames = { left: handFrame|null, right: handFrame|null }
  update(frames = {}) {
    const out = GestureEngine.idle();
    let right = false, left = false;
    const activeHands = [];
    for (const side of ['left', 'right']) {
      const h = frames[side] || null;
      if (h) out.tracked++;
      const f = this.hands[side].update(h);
      if (!f) continue;
      activeHands.push(side);
      if (f === 'index') out.walk = true;
      if (f === 'pinky') right = true;
      if (f === 'ring') left = true;
    }
    out.turn = right && !left ? 1 : left && !right ? -1 : 0;
    const names = [];
    if (out.walk) names.push('index');
    if (out.turn === 1) names.push('pinky');
    if (out.turn === -1) names.push('ring');
    out.active = names.length ? names.join('+') : null;
    out.hand = activeHands.length === 2 ? 'both' : activeHands[0] || null;
    this.last = out;
    return out;
  }
}
