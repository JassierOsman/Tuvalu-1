// Desktop hand tracking with a webcam, using MediaPipe Hand Landmarker (loaded only when the user starts the camera).
import { fromMediaPipe, MP_CONNECTIONS } from './hand-tracking.js';

export const MP_VERSION = '0.10.14';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class DesktopHands {
  constructor({ video, canvas, onStatus }) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onStatus = onStatus || (() => {});
    this.running = false;
    this.landmarker = null;
    this.stream = null;
    this.frames = { left: null, right: null };
    this.lastVideoTime = -1;
  }

  async start() {
    if (this.running) return;
    if (!window.isSecureContext) throw new Error('The camera needs a secure page (https). GitHub Pages is https.');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser cannot use a camera.');
    this.onStatus('Asking for camera permission…');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    } catch (e) {
      if (e && e.name === 'NotAllowedError') throw new Error('Camera permission was refused. Allow the camera in the browser settings to use hand control.');
      if (e && e.name === 'NotFoundError') throw new Error('No camera was found on this computer.');
      throw new Error('The camera could not start (' + (e && e.name || 'error') + ').');
    }
    this.video.srcObject = this.stream;
    await this.video.play();
    if (!this.landmarker) {
      this.onStatus('Loading the hand model…');
      const { FilesetResolver, HandLandmarker } = await import(`${BASE}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
      const opts = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5 });
      try { this.landmarker = await HandLandmarker.createFromOptions(files, opts('GPU')); }
      catch (e) { this.landmarker = await HandLandmarker.createFromOptions(files, opts('CPU')); }
    }
    this.running = true;
    this.onStatus('Camera on: show your hands');
  }

  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.frames = { left: null, right: null };
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.onStatus('Camera off');
  }

  // Call once per animation frame. Returns { left, right } hand frames (or nulls).
  update() {
    if (!this.running || !this.landmarker || this.video.readyState < 2) return this.frames;
    if (this.video.currentTime === this.lastVideoTime) return this.frames;
    this.lastVideoTime = this.video.currentTime;
    const r = this.landmarker.detectForVideo(this.video, performance.now());
    const frames = { left: null, right: null };
    const hd = r.handednesses || r.handedness || [];
    (r.worldLandmarks || []).forEach((w, i) => {
      // MediaPipe labels hands as if the image were mirrored; the raw webcam image is not, so swap.
      const label = hd[i] && hd[i][0] && hd[i][0].categoryName;
      let side = label === 'Left' ? 'right' : 'left';
      if (frames[side]) side = side === 'left' ? 'right' : 'left';
      frames[side] = fromMediaPipe(w);
    });
    this.frames = frames;
    this.draw(r.landmarks || []);
    return frames;
  }

  draw(hands) {
    const c = this.canvas, g = this.ctx;
    const w = this.video.videoWidth || 640, h = this.video.videoHeight || 480;
    if (c.width !== w) { c.width = w; c.height = h; }
    g.clearRect(0, 0, w, h);
    for (const lm of hands) {
      g.strokeStyle = '#ecece4'; g.lineWidth = 3;
      for (const [a, b] of MP_CONNECTIONS) { g.beginPath(); g.moveTo(lm[a].x * w, lm[a].y * h); g.lineTo(lm[b].x * w, lm[b].y * h); g.stroke(); }
      for (let i = 0; i < lm.length; i++) {
        g.fillStyle = [4, 8, 16, 20].includes(i) ? '#7fd09a' : '#a6473b';
        g.beginPath(); g.arc(lm[i].x * w, lm[i].y * h, [4, 8, 16, 20].includes(i) ? 6 : 4, 0, 7); g.fill();
      }
    }
  }
}
