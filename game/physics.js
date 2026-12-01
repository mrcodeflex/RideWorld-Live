/* physics.js - simple custom physics, no external library. Everything uses deltaTime (dt).
   Speeds are km/h for display, metres/second for world movement (km/h / 3.6). */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});

  // Spring = suspension / bump
  class Spring {
    constructor(k, c) { this.y = 0; this.v = 0; this.k = k || 140; this.c = c || 11; }
    kick(v) { this.v += v; }
    step(dt) { this.v += (-this.k * this.y - this.c * this.v) * dt; this.y += this.v * dt; return this.y; }
  }

  // Vehicle (bike / taxi): accel gets weaker near top speed, braking stronger than accel, friction when coasting,
  // turn radius grows with speed (slow = sharp, fast = wide), lean into turn.
  class Vehicle {
    constructor(o) {
      Object.assign(this, { max: 150, accelA: 34, brake: 70, friction: 6, latMax: 9, x: 0, v: 0, vx: 0, wheel: 0, crashT: 0, turn: 0, yaw: 0, lean: 0, by: 0 }, o || {});
      this.spring = new Spring(); this.bumpT = RW.rand(1.5, 3); this.bumped = false;
    }
    crash() { this.v = 0; this.crashT = 1.0; }                   // auto-resume after 1 sec
    step(dt, inp) {
      let th = inp.throttle == null ? 1 : inp.throttle, br = inp.brake || 0;
      const tx = inp.targetX == null ? this.x : inp.targetX;
      if (this.crashT > 0) { this.crashT -= dt; th = 0; br = 1; }
      if (th > 0) this.v += this.accelA * (1 - Math.pow(this.v / this.max, 2)) * th * dt;   // accel decreases as speed grows
      else this.v -= this.friction * dt;                                                    // friction
      if (br > 0) this.v -= this.brake * br * dt;                                           // braking
      this.v = RW.clamp(this.v, 0, this.max);
      const lat = this.latMax / (1 + this.v / 60), mv = Math.min(1, this.v / 12);          // no sideways slide when standing
      this.vx = RW.clamp((tx - this.x) * 1.8, -lat, lat) * mv;
      this.x += this.vx * dt;
      this.turn = RW.damp(this.turn, this.vx / this.latMax * 3, 8, dt);
      this.yaw = RW.clamp(-Math.atan2(this.vx, Math.max(this.v / 3.6, 1)), -.4, .4);
      this.lean = -this.turn * .3;                                                          // rotation.z = -turn * 0.3
      this.bumped = false; this.bumpT -= dt;
      if (this.bumpT <= 0 && this.v > 20) { this.spring.kick(RW.rand(1.2, 2.6)); this.bumpT = RW.rand(1.2, 3.5); this.bumped = true; }
      this.by = Math.max(0, this.spring.step(dt)) * .4;                                     // suspension / bump
      this.wheel += (this.v / 3.6) / .38 * dt;                                              // wheel rotation from speed
      return this;
    }
  }

  // Runner: gravity + jump + lane lerp (never teleports)
  class Runner {
    constructor() { this.y = 0; this.vy = 0; this.x = 0; this.onGround = true; this.g = 24; this.fallT = 0; this.lean = 0; this.landed = false; }
    jump() { if (this.onGround && this.fallT <= 0) { this.vy = 8; this.onGround = false; return true; } return false; }
    step(dt, tx) {
      const old = this.x; this.x = RW.damp(this.x, tx, 8, dt); this.lean = RW.clamp((this.x - old) / Math.max(dt, 1e-4) / 8, -1, 1);
      this.landed = false;
      if (!this.onGround) {
        this.vy -= this.g * dt; this.y += this.vy * dt;
        if (this.y <= 0) { this.y = 0; if (this.vy < -6) this.vy = -this.vy * .18; else { this.vy = 0; this.onGround = true; this.landed = true; } }   // small bounce on landing
      }
      if (this.fallT > 0) this.fallT -= dt;
    }
  }

  // Cricket ball: projectile with gravity, bounces once before the bat
  class Ball {
    constructor() { this.p = new T.Vector3(); this.v = new T.Vector3(); this.rest = .62; this.bounces = 0; this.rolling = false; }
    release(kmh) {
      const vz = kmh / 3.6, t1 = (3.5 + 9) / vz, g = 9.8;
      this.p.set(0, 2.1, -9); this.v.set(0, (0.11 - 2.1 + .5 * g * t1 * t1) / t1, vz); this.bounces = 0; this.rolling = false;
    }
    step(dt) {
      this.v.y -= 9.8 * dt; this.p.addScaledVector(this.v, dt);
      if (this.p.y <= .11 && this.v.y < 0) {
        this.p.y = .11; this.bounces++;
        if (this.rolling) { this.v.y = 0; const k = Math.max(0, 1 - .6 * dt); this.v.x *= k; this.v.z *= k; }
        else { this.v.y = -this.v.y * this.rest; this.v.z *= .86; this.v.x *= .86; if (this.v.y < .8) this.rolling = true; }
      }
    }
    // when does the ball reach the bat (z = 9)? simulate a copy
    predictReach(kmh) {
      const b = new Ball(); b.release(kmh); let t = 0;
      while (b.p.z < 9 && t < 3) { b.step(.005); t += .005; }
      return t;
    }
  }

  // Treasure-hunt walker: slow accel, footstep bob, smooth turning
  class Walker {
    constructor() { this.x = 0; this.z = 0; this.yaw = 0; this.v = 0; this.max = 2.6; this.t = 0; this.bob = 0; }
    step(dt, tx, tz, stop) {
      const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), want = Math.atan2(-dx, -dz);
      const diff = ((want - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.yaw += diff * Math.min(1, dt * 3);
      const target = stop || d < .8 ? 0 : this.max;
      this.v += (target - this.v) * Math.min(1, dt * 1.5);
      this.x += -Math.sin(this.yaw) * this.v * dt; this.z += -Math.cos(this.yaw) * this.v * dt;
      this.t += this.v * dt * 2.2; this.bob = Math.abs(Math.sin(this.t)) * .06;
      return d;
    }
  }

  // simple collision helper (AABB-ish distance check, no engine)
  const hit = (ax, az, bx, bz, hw, hl) => Math.abs(ax - bx) < hw && Math.abs(az - bz) < hl;

  RW.Phys = { Spring, Vehicle, Runner, Ball, Walker, hit };
})();
