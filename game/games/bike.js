/* games/bike.js - Game 1: Bike Ride. Avatar rides, delivers missions, auto-ride with sometimes-mistakes (crashes make good Shorts).
   Chat: !rain !night !music !horn */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  RW.games = RW.games || {};
  const fmt = (s) => Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);

  // Shared autopilot (bike + taxi): uses time-to-collision, changes to a SAFE lane, brakes, and rarely "misjudges" (-> crash)
  RW.autoLane = function (st, ph, P, dt, crashChance) {
    const cars = RW.traffic.cars, vm = ph.v / 3.6, lanes = [-3.5, 0, 3.5]; let blocker = null, bt = 1e9, brake = 0;
    st.laneCD -= dt; st.chg -= dt;
    const safe = (l) => !cars.some((c) => c.visible && Math.abs(c.position.x - l) < 2.4 && (P.pos.z - c.position.z) > -10 && (P.pos.z - c.position.z) < 30 + Math.max(0, vm - c.userData.v) * 3.5);
    for (const c of cars) {
      if (!c.visible) continue; const dz = P.pos.z - c.position.z;
      if (dz <= 0 || dz > 160 || Math.abs(c.position.x - ph.x) > 2.3) continue;
      const ttc = (dz - 4) / Math.max(.5, vm - c.userData.v); if (ttc < bt) { bt = ttc; blocker = c; }
    }
    if (blocker) {
      if (st.blockId !== blocker.id) { st.blockId = blocker.id; st.mistake = Math.random() < crashChance; st.laneCD = Math.min(st.laneCD, 0); }   // roll the dice ONCE per car
      if (!st.mistake) {
        if (bt < 8 && (st.laneCD <= 0 || bt < 3.5)) {
          const clear = (l) => lanes.every((q) => Math.abs(q - ph.x) < 1 || q < Math.min(ph.x, l) - .5 || q > Math.max(ph.x, l) + .5 || safe(q));   // lanes we cross must be free too
          const free = lanes.filter((l) => Math.abs(l - ph.x) > 1 && clear(l)).sort((p, q) => Math.abs(p - ph.x) - Math.abs(q - ph.x));
          if (free.length) { st.target = free[0]; st.laneCD = 1.6; } else st.laneCD = .6;              // nearest safe lane
        }
        if (bt < 2.8) brake = .95; else if (bt < 4.5) brake = .4;                                       // always slow down if it gets close
      }
    } else {
      st.mistake = false; st.blockId = null;
      if (st.chg <= 0) { const free = lanes.filter(safe); if (free.length) st.target = RW.pick(free); st.chg = RW.rand(5, 9); }
    }
    return brake;
  };

  RW.games.bike = {
    title: 'BIKE RIDE', badge: 'B', hint: '!rain   !night   !music   !horn', mode: 'city',
    init() {
      const c = RW.city;
      this.bike = RW.makeBike(c.bikeKey); RW.scene.add(this.bike);
      this.ph = new RW.Phys.Vehicle({ max: c.bikeMax || 150, accelA: 34, brake: 70, friction: 6, latMax: 9 });
      this.st = { laneCD: 0, chg: 5, target: 0, mistake: false };
      this.smokeT = 0; this.ending = false;
    },
    start() {
      const P = RW.player; P.pos.set(0, 0, 0); P.v = 0; this.ph.x = 0; this.ph.v = 0; this.ph.crashT = 0; this.st.target = 0; this.ending = false;
      RW.world.reset(0); RW.traffic.init(7, ['#c0392b', '#2c7be5', '#e0e0e0', '#2d9d4a', '#f1c40f', '#7a3db8', '#333'], -1);
      this.bike.visible = true;
      const av = RW.avatar; av.mount(this.bike, 0, 0, .3); av.root.scale.setScalar(1); av.setPose('ride'); av.setGun(true); av.setBat(false); av.baseY = 0; av.lean = 0; av.jumping = false;
      RW.cam.ready = false; this.newMission();
    },
    stop() { this.bike.visible = false; this.bike.userData.headlight.intensity = 0; RW.fx_.dustOn(null, false); RW.traffic.hide(); },
    newMission() {
      const ms = RW.city.missions || [{ n: 'City ride', l: 'Mission: city ta ghure dekhi!' }], m = RW.pick(ms);
      this.m = { name: m.n, target: RW.rand(5500, 9000), done: 0, limit: 0, left: 0, finished: false, wait: 0 };
      this.m.limit = this.m.left = this.m.target / 20;
      RW.voice.say(m.l);
    },
    update(dt) {
      const P = RW.player, ph = this.ph, st = this.st, m = this.m, bike = this.bike;
      let brake = RW.autoLane(st, ph, P, dt, RW.city.crashChance == null ? .025 : RW.city.crashChance), th = 1;
      if (this.ending) { th = 0; brake = Math.max(brake, .45); }                        // outro: bike stops
      ph.step(dt, { throttle: th, brake, targetX: st.target });
      P.v = ph.v; P.pos.x = ph.x; P.pos.z -= ph.v / 3.6 * dt; m.done += ph.v / 3.6 * dt;
      // collisions: traffic car or leaving the road
      if (ph.crashT <= 0) {
        for (const c of RW.traffic.cars) if (c.visible && RW.Phys.hit(ph.x, P.pos.z, c.position.x, c.position.z, 1.2, 3.0)) { this.crash(c); break; }
        if (Math.abs(ph.x) > 11.8) this.crash(null);
      }
      bike.position.set(ph.x, ph.by, P.pos.z); bike.rotation.set(0, ph.yaw, ph.lean);
      bike.userData.wheels.forEach((w) => (w.rotation.x -= (ph.v / 3.6) / .38 * dt));
      bike.userData.headlight.intensity = RW.night && RW.fx.headlight ? 2 : 0;           // headlight only at night
      RW.fx_.dustOn(bike, RW.night && RW.fx.headlight);
      if (ph.bumped) RW.cam.shake = Math.max(RW.cam.shake, .12);
      this.smokeT -= dt; if (this.smokeT <= 0 && ph.v > 5) { this.smokeT = .08; RW.fx_.smoke(bike.localToWorld(bike.userData.exhaust.clone())); }
      RW.follow(dt, bike.position, ph.yaw * .5, ph.v, ph.turn, { off: [0, 2.8, 6.5], look: [0, 1.2, -10] });
      // mission
      if (!this.ending && !m.finished) {
        m.left -= dt;
        if (m.done >= m.target) {
          m.finished = true; m.wait = 4; P.score += 500 + Math.round(Math.max(0, m.left) * 5);
          RW.fx_.confetti(); RW.sfx.coin(); RW.hud.toast('MISSION COMPLETE!', 2500); RW.event('mission_finish');
          RW.voice.say('Mission complete guys! Darun hoyeche!');
        } else if (m.left <= 0) { m.finished = true; m.wait = 3; RW.hud.toast('TIME UP!', 2000); RW.voice.say('Time shesh! Next mission e jai.'); }
      } else if (m.finished && !this.ending) { m.wait -= dt; if (m.wait <= 0) this.newMission(); }
      RW.hud.mission(m.left / m.limit, 'MISSION: ' + m.name.toUpperCase(), fmt(Math.max(0, m.left)));
      RW.hud.set('speedVal', Math.round(P.v)); RW.hud.set('score', 'SCORE ' + P.score);
      RW.hud.html('stats', '<div>DIST <b>' + (m.done / 1000).toFixed(1) + ' / ' + (m.target / 1000).toFixed(1) + ' km</b></div>');
    },
    crash(c) {
      const P = RW.player, ph = this.ph; ph.crash();
      RW.fx_.crash(this.bike.position); RW.sfx.crash(); RW.sfx.horn(); RW.hud.toast('CRASH!', 1500); RW.event('crash');
      RW.voice.say('Oopss! Crash!', { prio: true }); P.score = Math.max(0, P.score - 50);
      if (c) RW.traffic.spawn(c, P.pos.z, false);                // the car we hit leaves; respawns far ahead
      this.st.laneCD = 0; this.st.target = ph.x;
    },
    cmd(c) {
      if (c === '!rain') RW.setRain(!RW.rainOn);
      else if (c === '!night') RW.toggleNight();
      else if (c === '!music') RW.music.next();
      else if (c === '!horn') { RW.sfx.horn(); RW.hud.toast('HORN!', 900); }
    }
  };
})();
