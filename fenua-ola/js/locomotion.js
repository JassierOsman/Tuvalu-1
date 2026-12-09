// Locomotion and scale.
//
// SCALE LOGIC (see README for the full explanation)
// - Scene units are metres of the REAL island that the model represents (1 unit = 1 m of Fongafale).
// - The architectural model is at 1:70, so 1 unit = 1/70 m of physical model.
// - Quest 3 head tracking is always in real metres and is never multiplied or forced to a fixed height.
// - The only thing that changes between views is the uniform scale of the XR rig (the "dolly" group
//   that holds the camera, controllers and hands):
//     eye level:  rig scale 1   -> 1 real head-metre = 1 island metre = 1/70 m of model.
//                                  Your real 1.60 m eye height = 1.60 island metres = 0.02286 m on the model,
//                                  i.e. a human's view inside the 1:70 model.
//     tabletop:   rig scale 70  -> 1 real head-metre = 70 island metres = 1 m of model.
//                                  You see the 1:70 model at its true physical size, standing beside it.

export const SCALE = 1 / 70;
export const MODEL_FACTOR = 1 / SCALE;                 // 70
export const HUMAN_HEIGHT = 1.70;                      // reference person, metres
export const EYE_HEIGHT = 1.60;                        // reference eye height, metres
export const EYE_IN_MODEL = EYE_HEIGHT * SCALE;        // 0.02286 m on the physical 1:70 model
export const TABLE_HEIGHT = 0.75;                      // tabletop view: model base at 75 cm (physical metres)
export const WALK_SPEED = 1.4;                         // metres per second of the represented world (walking pace)
export const TURN_RATE = Math.PI / 4;                  // 45 degrees per second

export function rigScaleFor(mode) {
  return mode === 'model' ? MODEL_FACTOR : 1;
}

export class Locomotion {
  // canStand(x,z) -> boolean, groundY(x,z) -> number (world units). Used only at eye level.
  constructor({ THREE, canStand, groundY }) {
    this.THREE = THREE;
    this.canStand = canStand;
    this.groundY = groundY;
    this.Y = new THREE.Vector3(0, 1, 0);
    this._d = new THREE.Vector3();
    this._h = new THREE.Vector3();
    this.speed = 0;      // m/s of represented world, for the debug panel
    this.turnSpeed = 0;  // degrees per second
    this.blocked = false;
  }

  // Moves the XR rig. dt in seconds (frame-rate independent). cmd = { walk:boolean, turn:-1|0|1 }
  // constrain = true keeps the user on land, boardwalks and decks (eye-level view).
  stepXR(rig, xrCamera, dt, cmd, constrain) {
    const s = rig.scale.x;
    this.speed = 0; this.turnSpeed = 0; this.blocked = false;
    xrCamera.updateMatrixWorld();
    const head = this._h.setFromMatrixPosition(xrCamera.matrixWorld);

    if (cmd.turn) {
      // Rotate the rig around the vertical axis through the user's head, so the view turns in place.
      const a = -cmd.turn * TURN_RATE * dt;
      rig.position.sub(head).applyAxisAngle(this.Y, a).add(head);
      rig.rotation.y += a;
      this.turnSpeed = cmd.turn * TURN_RATE * 180 / Math.PI;
    }

    if (cmd.walk) {
      // Horizontal look direction only: looking up or down does not change walking.
      const d = this._d;
      xrCamera.getWorldDirection(d);
      d.y = 0;
      if (d.lengthSq() < 1e-8) return;
      d.normalize();
      const step = WALK_SPEED * s * dt;
      const nx = head.x + d.x * step, nz = head.z + d.z * step;
      if (constrain) {
        const ok = this.canStand(nx, nz) || !this.canStand(head.x, head.z);
        if (!ok) { this.blocked = true; return; }
        const dy = this.groundY(nx, nz) - this.groundY(head.x, head.z);
        rig.position.y += dy;
      }
      rig.position.x += d.x * step;
      rig.position.z += d.z * step;
      this.speed = WALK_SPEED;
    }
  }
}
