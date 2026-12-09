// Adapters that turn tracking data into the shared "hand frame" format used by gestures.js.

// WebXR joint names (W3C WebXR Hand Input). The middle-finger proximal phalanx joint sits at the
// knuckle, which matches MediaPipe landmark 9 (MIDDLE_FINGER_MCP).
export const XR_JOINTS = {
  wrist: 'wrist',
  thumbTip: 'thumb-tip',
  indexTip: 'index-finger-tip',
  middleTip: 'middle-finger-tip',
  ringTip: 'ring-finger-tip',
  pinkyTip: 'pinky-finger-tip',
  middleMCP: 'middle-finger-phalanx-proximal'
};

export const TIP_JOINTS = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'];

// hand = the Group returned by renderer.xr.getHand(i). three.js fills hand.joints[name] each XR frame
// with the joint pose (in the reference space, metres) and sets joint.visible = false when a joint is lost.
export function readXRHand(hand) {
  if (!hand || !hand.joints || !hand.userData.isHand) return null;
  const out = {};
  for (const key in XR_JOINTS) {
    const j = hand.joints[XR_JOINTS[key]];
    if (!j || !j.visible) return null;
    out[key] = { x: j.position.x, y: j.position.y, z: j.position.z };
  }
  return out;
}

// MediaPipe Hand Landmarker world landmarks: 21 points in metres, origin near the hand centre.
export const MP = { wrist: 0, thumbTip: 4, indexTip: 8, middleMCP: 9, middleTip: 12, ringTip: 16, pinkyTip: 20 };

export function fromMediaPipe(world) {
  if (!world || world.length < 21) return null;
  const p = i => ({ x: world[i].x, y: world[i].y, z: world[i].z });
  const out = {};
  for (const key in MP) out[key] = p(MP[key]);
  return out;
}

// Connections for drawing a MediaPipe hand skeleton.
export const MP_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
];
