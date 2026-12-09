// WebXR session, rig, controllers and Quest 3 hand tracking.
import { readXRHand, TIP_JOINTS } from './hand-tracking.js';
import { GestureEngine } from './gestures.js';
import { Locomotion, rigScaleFor, EYE_HEIGHT, TABLE_HEIGHT, SCALE } from './locomotion.js';

export function initXR(ctx) {
  const { THREE, renderer, scene, camera, dolly, water, standY, groundY, startSpot, getGroundMeshes } = ctx;
  const $ = id => document.getElementById(id);
  const vrBtn = $('vrBtn'), vrMsg = $('vrMsg');
  const say = (t, warn) => { vrMsg.textContent = t; vrMsg.className = warn ? 'msg warn' : 'msg'; };

  renderer.xr.enabled = true;
  let refType = 'local-floor';
  let session = null;
  let handWarnTimer = 0;

  if (navigator.xr && navigator.xr.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-vr').then(ok => {
      if (!ok) { vrBtn.textContent = 'VR not available here'; vrBtn.title = 'This browser or device has no immersive VR'; }
    }).catch(() => { vrBtn.textContent = 'VR blocked here'; });
  } else {
    vrBtn.textContent = 'VR needs a WebXR browser';
  }

  const engine = new GestureEngine();
  const loco = new Locomotion({ THREE, canStand: (x, z) => standY(x, z) !== null, groundY });

  // ---------- 3D status indicator (small, below the line of sight) ----------
  const stCan = document.createElement('canvas'); stCan.width = 512; stCan.height = 96;
  const stCtx = stCan.getContext('2d');
  const stTex = new THREE.CanvasTexture(stCan); stTex.encoding = THREE.sRGBEncoding;
  const status = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.045),
    new THREE.MeshBasicMaterial({ map: stTex, transparent: true, depthTest: false, depthWrite: false }));
  status.renderOrder = 20; status.position.set(0, -0.26, -0.7); status.rotation.x = -0.35; status.visible = false;
  camera.add(status);
  let lastStatus = '';
  function drawStatus(text, color) {
    const key = text + color; if (key === lastStatus) return; lastStatus = key;
    stCtx.clearRect(0, 0, 512, 96);
    stCtx.fillStyle = 'rgba(18,30,31,.72)'; roundRect(stCtx, 0, 8, 512, 80, 40); stCtx.fill();
    stCtx.fillStyle = color; stCtx.beginPath(); stCtx.arc(48, 48, 18, 0, 7); stCtx.fill();
    stCtx.fillStyle = '#ecece4'; stCtx.font = '600 36px "Inter Variable",Inter,system-ui,sans-serif';
    stCtx.fillText(text, 84, 61); stTex.needsUpdate = true;
  }
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  // ---------- info panel on the left controller ----------
  const hudCan = document.createElement('canvas'); hudCan.width = 640; hudCan.height = 300;
  const hctx = hudCan.getContext('2d');
  const hudTex = new THREE.CanvasTexture(hudCan); hudTex.encoding = THREE.sRGBEncoding;
  const hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.15), new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthTest: false }));
  hudMesh.renderOrder = 10; hudMesh.position.set(0, 0.08, -0.05); hudMesh.rotation.x = -0.6;
  function refreshHud() {
    const d = ctx.getHud(); if (!d) return;
    const F = '"Inter Variable",Inter,system-ui,sans-serif';
    hctx.clearRect(0, 0, 640, 300); hctx.fillStyle = 'rgba(18,30,31,.9)'; hctx.fillRect(0, 0, 640, 300);
    hctx.fillStyle = '#ecece4'; hctx.font = `700 44px ${F}`; hctx.fillText(d.title, 24, 64);
    hctx.font = `32px ${F}`; hctx.fillText(d.l1, 24, 120); hctx.fillText(d.l2, 24, 170);
    hctx.fillStyle = '#b4c1c1'; hctx.font = `26px ${F}`;
    hctx.fillText('Left grip: year · Right grip: water', 24, 230);
    hctx.fillText('Trigger: jump (green ring only) · Sticks: walk, turn', 24, 270);
    hudTex.needsUpdate = true;
  }

  // ---------- controllers ----------
  const ctrls = [], tmpM = new THREE.Matrix4(), rO = new THREE.Vector3(), rD = new THREE.Vector3(), ray = new THREE.Raycaster();
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xa6473b, depthTest: false }));
  marker.visible = false; marker.renderOrder = 9; scene.add(marker);
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xecece4 }));
    line.scale.z = 40; c.add(line);
    const g = renderer.xr.getControllerGrip(i);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.12), new THREE.MeshLambertMaterial({ color: 0x51767c })));
    c.userData.hit = null;
    c.addEventListener('connected', e => {
      c.userData.src = e.data; c.userData.hand = e.data.handedness; c.userData.isHand = !!e.data.hand;
      line.visible = !e.data.hand; g.visible = !e.data.hand;          // hands: no laser, no controller box
      if (e.data.handedness === 'left' && !e.data.hand) g.add(hudMesh);
    });
    c.addEventListener('disconnected', () => { c.userData.src = null; c.userData.isHand = false; });
    // A hand pinch also fires 'select' in WebXR. Ignore it for hands: pinches are handled by the gesture engine.
    c.addEventListener('selectstart', () => { if (c.userData.isHand) return; const h = c.userData.hit; if (h) dolly.position.copy(h); });
    c.addEventListener('squeezestart', () => { if (c.userData.isHand) return; if (c.userData.hand === 'left') ctx.cycleYear(); else ctx.cycleEvent(); });
    dolly.add(c); dolly.add(g); ctrls.push(c);
  }

  // ---------- hands ----------
  const hands = [renderer.xr.getHand(0), renderer.xr.getHand(1)];
  const tipGeo = new THREE.SphereGeometry(0.008, 10, 8);
  const tipMat = new THREE.MeshBasicMaterial({ color: 0xecece4 }), tipOn = new THREE.MeshBasicMaterial({ color: 0x7fd09a });
  for (const h of hands) {
    h.userData.isHand = false;
    h.addEventListener('connected', e => { h.userData.handedness = e.data.handedness; h.userData.isHand = !!e.data.hand; });
    h.addEventListener('disconnected', () => { h.userData.isHand = false; });
    dolly.add(h);
  }
  const FINGER_TIP = { index: 'index-finger-tip', ring: 'ring-finger-tip', pinky: 'pinky-finger-tip' };
  function decorateHand(h, finger) {
    for (const name of TIP_JOINTS) {
      const j = h.joints && h.joints[name]; if (!j) continue;
      if (!j.userData.tip) { j.userData.tip = new THREE.Mesh(tipGeo, tipMat); j.add(j.userData.tip); }
      const lit = name === 'thumb-tip' ? !!finger : FINGER_TIP[finger] === name;
      j.userData.tip.material = lit ? tipOn : tipMat;
    }
  }

  // ---------- rig placement and the 1:70 scale ----------
  function placeRig() {
    const mode = ctx.getScaleMode();
    const s = rigScaleFor(mode);
    const floorLift = refType === 'local' ? EYE_HEIGHT : 0;   // 'local' puts the origin at the head, not the floor
    dolly.scale.setScalar(s);
    dolly.rotation.set(0, 0, 0);
    if (mode === 'model') {
      // Stand 1 physical metre outside the lagoon edge of the model, facing the island.
      dolly.position.set(-500 - 1.0 * s, (-TABLE_HEIGHT + floorLift) * s, 0);
      dolly.rotation.y = -Math.PI / 2;
    } else {
      const p = startSpot();
      dolly.position.set(p[0], groundY(p[0], p[1]) + floorLift, p[1]);
    }
    engine.reset();
  }

  async function enter() {
    if (renderer.xr.isPresenting) { renderer.xr.getSession().end(); return; }
    if (!navigator.xr) { say('This browser has no WebXR. Open the page in the Meta Quest Browser over https.', true); return; }
    try {
      session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
      try { await session.requestReferenceSpace('local-floor'); refType = 'local-floor'; } catch (e) { refType = 'local'; }
      renderer.xr.setReferenceSpaceType(refType);
      ctx.onEnter();
      await renderer.xr.setSession(session);
      camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
      placeRig();
      status.visible = true; lastStatus = ''; drawStatus('Starting…', '#b4c1c1');
      vrBtn.textContent = 'Exit VR';
      say('In VR. Take off the headset or press Exit VR to return.');
      refreshHud();
      handWarnTimer = 4;
      session.addEventListener('end', onEnd);
    } catch (err) {
      say('VR could not start here (' + (err && err.name || 'error') + '). Open this page directly in the Meta Quest Browser over https.', true);
    }
  }
  function onEnd() {
    session = null; status.visible = false; engine.reset();
    dolly.scale.setScalar(1); dolly.rotation.set(0, 0, 0); dolly.position.set(0, 0, 0);
    vrBtn.textContent = 'Enter VR'; say('VR closed.');
    ctx.debug({ xr: 'ended', hands: '—', hand: '—', pinch: '—', speed: 0, turn: 0 });
    ctx.onExit();
  }
  vrBtn.addEventListener('click', enter);

  // ---------- per-frame ----------
  let snapCd = 0;
  const cmdIdle = { walk: false, turn: 0 };
  function step(dt) {
    const sess = renderer.xr.getSession();
    const mode = ctx.getScaleMode();
    const eye = mode !== 'model';
    marker.visible = false;

    // Hands -> shared gesture engine
    const frames = { left: null, right: null };
    let handSources = 0;
    for (const h of hands) {
      if (!h.userData.isHand) continue;
      handSources++;
      const f = readXRHand(h);
      if (f) frames[h.userData.handedness === 'left' ? 'left' : 'right'] = f;
    }
    const cmd = handSources ? engine.update(frames) : (engine.reset(), cmdIdle);
    for (const h of hands) if (h.userData.isHand) {
      const st = engine.hands[h.userData.handedness === 'left' ? 'left' : 'right'];
      decorateHand(h, st.finger);
    }

    // Controllers: teleport ray (eye level only) and thumbsticks, converted to the same command format.
    let stick = { walk: 0, turn: 0, strafe: 0 };
    for (const c of ctrls) {
      c.userData.hit = null;
      if (!c.userData.src || c.userData.isHand || !eye) continue;
      tmpM.identity().extractRotation(c.matrixWorld); rO.setFromMatrixPosition(c.matrixWorld); rD.set(0, 0, -1).applyMatrix4(tmpM);
      ray.set(rO, rD); ray.far = 400;
      const hit = ray.intersectObjects(getGroundMeshes(), false)[0];
      const lv = water.position.y;
      let p = null;
      if (hit) p = hit.point.clone(); else { const tW = (lv - rO.y) / rD.y; if (tW > 0 && tW < 400) p = rO.clone().addScaledVector(rD, tW); }
      if (p) {
        const sy = standY(p.x, p.z);
        if (sy !== null) { p.y = sy + (refType === 'local' ? EYE_HEIGHT : 0); c.userData.hit = p; } else p.y = Math.max(p.y, lv + 0.05);
        if (c.userData.hand !== 'left' || !marker.visible) { marker.position.set(p.x, sy !== null ? sy : p.y, p.z); marker.visible = true; marker.material.color.set(sy !== null ? 0x7fd09a : 0xa6473b); }
      }
    }
    snapCd -= dt;
    if (sess) for (const src of sess.inputSources) {
      const gp = src.gamepad; if (!gp || src.hand || gp.axes.length < 4) continue;
      const ax = gp.axes[2], ay = gp.axes[3];
      if (src.handedness === 'left' && Math.abs(ay) > 0.2) stick.walk = -ay;
      if (src.handedness === 'right' && Math.abs(ax) > 0.7 && snapCd <= 0) {
        const xc = renderer.xr.getCamera(), hp = new THREE.Vector3().setFromMatrixPosition(xc.matrixWorld), a = -Math.sign(ax) * Math.PI / 4;
        dolly.position.sub(hp).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(hp); dolly.rotation.y += a; snapCd = 0.35;
      }
    }

    const xrCam = renderer.xr.getCamera();
    if (cmd.walk || cmd.turn) loco.stepXR(dolly, xrCam, dt, cmd, eye);
    else if (stick.walk > 0) loco.stepXR(dolly, xrCam, dt * stick.walk * 3, { walk: true, turn: 0 }, eye);
    else { loco.speed = 0; loco.turnSpeed = 0; loco.blocked = false; }

    // Warn once if no hands and no controllers appear.
    if (handWarnTimer > 0) {
      handWarnTimer -= dt;
      if (handWarnTimer <= 0 && sess && ![...sess.inputSources].some(s => s.hand) ) {
        const anyPad = [...sess.inputSources].some(s => s.gamepad);
        say(anyPad ? 'Hand tracking is not active: using controllers. To use hands, put the controllers down (Quest Settings > Movement tracking > Hand tracking).'
                   : 'Hand tracking not detected. Turn it on in Quest Settings > Movement tracking > Hand tracking, or pick up the controllers.', true);
        drawStatus(anyPad ? 'Controllers' : 'No hands found', '#e7a093');
      }
    }

    // Status indicator
    if (handSources || cmd.walk || cmd.turn) {
      if (loco.blocked) drawStatus('Open water: follow a boardwalk', '#a6473b');
      else if (cmd.walk && cmd.turn) drawStatus(cmd.turn > 0 ? 'Walking · turning right' : 'Walking · turning left', '#7fd09a');
      else if (cmd.walk) drawStatus('Walking forward', '#7fd09a');
      else if (cmd.turn) drawStatus(cmd.turn > 0 ? 'Turning right ▶' : '◀ Turning left', '#8fb8bd');
      else drawStatus(cmd.tracked ? `Hands: ${cmd.tracked} · pinch to move` : 'Hands lost · stopped', cmd.tracked ? '#b4c1c1' : '#e7a093');
    }

    ctx.debug({
      xr: `active (${refType})`,
      hands: handSources ? `Quest hands: ${cmd.tracked} tracked` : 'no hands (controllers or none)',
      hand: cmd.hand || '—', pinch: cmd.active || 'none',
      speed: loco.speed, turn: loco.turnSpeed,
      scale: `1:${Math.round(1 / SCALE)} · ${eye ? 'eye level (rig ×1)' : 'tabletop (rig ×70)'}`
    });
  }

  return { step, refreshHud, resetRig: () => { if (renderer.xr.isPresenting) placeRig(); }, isPresenting: () => renderer.xr.isPresenting };
}
