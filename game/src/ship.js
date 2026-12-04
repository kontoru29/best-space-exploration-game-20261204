// ship.js — the survey ship: thrust, drift and autopilot.
//
// The ship flies with real drift: thrust adds velocity, nothing stops it
// except a gentle drag and a counter burn, so every route costs fuel and
// every arrival needs a plan to slow down.

export const SHIP = {
  thrustAccel: 260, // world units per second squared
  turnRate: 3.4, // radians per second
  burnPerSecond: 7, // fuel units burned while thrusting
  brakePerSecond: 5,
  drag: 0.12, // velocity kept per second lost to drag
  maxSpeed: 320,
};

export class SurveyShip {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = -Math.PI / 2; // nose up
    this.fuel = 100;
    this.thrusting = false;
    this.braking = false;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  /** Burn the main engine along the nose. Returns true while burning. */
  thrust(dt) {
    if (this.fuel <= 0) {
      this.thrusting = false;
      return false;
    }
    this.vx += Math.cos(this.angle) * SHIP.thrustAccel * dt;
    this.vy += Math.sin(this.angle) * SHIP.thrustAccel * dt;
    this.fuel = Math.max(0, this.fuel - SHIP.burnPerSecond * dt);
    this.thrusting = true;
    return true;
  }

  /** Counter-burn against the current velocity. */
  brake(dt) {
    if (this.fuel <= 0) {
      this.braking = false;
      return;
    }
    // Slow enough to call it stopped: kill the last drift outright so the
    // ship parks instead of creeping forever.
    if (this.speed < 4) {
      this.vx = 0;
      this.vy = 0;
      this.braking = false;
      return;
    }
    const s = this.speed;
    this.vx -= (this.vx / s) * SHIP.thrustAccel * 0.9 * dt;
    this.vy -= (this.vy / s) * SHIP.thrustAccel * 0.9 * dt;
    this.fuel = Math.max(0, this.fuel - SHIP.brakePerSecond * dt);
    this.braking = true;
  }

  turn(direction, dt) {
    this.angle += direction * SHIP.turnRate * dt;
  }

  /** Coast, drift and stay inside the surveyed sector. */
  update(dt) {
    this.thrusting = false;
    this.braking = false;
    const keep = Math.max(0, 1 - SHIP.drag * dt);
    this.vx *= keep;
    this.vy *= keep;
    const s = this.speed;
    if (s > SHIP.maxSpeed) {
      this.vx = (this.vx / s) * SHIP.maxSpeed;
      this.vy = (this.vy / s) * SHIP.maxSpeed;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.x = Math.max(30, Math.min(2170, this.x));
    this.y = Math.max(30, Math.min(1470, this.y));
    if (this.x <= 30 || this.x >= 2170) this.vx *= -0.4;
    if (this.y <= 30 || this.y >= 1470) this.vy *= -0.4;
  }

  /**
   * Fly themselves toward a target: turn to face it, burn while far away,
   * brake as they arrive. Returns 'arrived' once close and slow.
   */
  autopilot(target, dt) {
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const dist = Math.hypot(dx, dy);
    const stopAt = target.radius + 95;
    if (dist < stopAt && this.speed < 26) return 'arrived';
    const want = Math.atan2(dy, dx);
    let diff = want - this.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = Math.max(-1, Math.min(1, diff * 2.2));
    this.turn(turn, dt);
    if (dist > stopAt + 60 && Math.abs(diff) < 0.7) this.thrust(dt);
    else if (dist < stopAt + 140 && this.speed > 60) this.brake(dt);
    return 'flying';
  }
}
