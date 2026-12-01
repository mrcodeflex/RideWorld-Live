/* games/runner.js - Game 2: City Runner. Avatar runs on foot, jumps barriers, collects coins, dodges oncoming traffic.
   Chat: !jump !left !right !coin */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  RW.games = RW.games || {};
  const LANES = [-3.5, 0, 3.5];
  const fmt = (s) => Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);

  RW.games.runner = {
    title: 'CITY RUNNER', badge: 'R', hint: '!jump   !left   !right   !coin', mode: 'city',
    init() {
      this.run = new RW.Phys.Runner();
      const gold = new T.MeshLambertMaterial({ color: '#ffcc00', emissive: '#8a6a00' }), red = new T.MeshLambertMaterial({ color: '#c8312b' }), wh = new T.MeshLambertMaterial({ color: '#f4f4f4' });
      this.coins = []; this.bars = [];
      for (let i = 0; i < 40; i++) { const g = new T.Group(), m = new T.Mesh(new T.CylinderGeometry(.35, .35, .08, 12), gold); m.rotation.x = Math.PI / 2; g.add(m); g.visible = false; RW.scene.add(g); this.coins.push({ o: g, alive: false }); }
      for (let i = 0; i < 8; i++) {
        const g = new T.Group(); g.add(new T.Mesh(new T.BoxGeometry(2.4, .7, .3), red), new T.Mesh(new T.BoxGeometry(2.4, .2, .32), wh)); g.children[0].position.y = .45; g.children[1].position.y = .45;
        const l1 = new T.Mesh(new T.BoxGeometry(.1, .5, .1), wh), l2 = l1.clone(); l1.position.set(-1, .25, 0); l2.position.set(1, .25, 0); g.add(l1, l2);
        RW.shadowize(g, true, false); g.visible = false; RW.scene.add(g); this.bars.push({ o: g, alive: false });
      }
      this.st = { laneCD: 0 };
    },
    start() {
      const P = RW.player; P.pos.set(0, 0, 0); P.v = 0; this.run.x = 0; this.run.y = 0; this.run.vy = 0; this.run.onGround = true; this.run.fallT = 0;
      this.laneX = 0; this.sp = 0; this.magnet = 0; this.nextZ = -30; this.manual = 0; this.ending = false; this.stepT = 0;
      this.coins.forEach((c) => { c.alive = false; c.o.visible = false; }); this.bars.forEach((c) => { c.alive = false; c.o.visible = false; });
      RW.world.reset(0); RW.traffic.init(4, ['#c0392b', '#2c7be5', '#e0e0e0', '#2d9d4a'], 1);
      const av = RW.avatar; av.mount(RW.scene, 0, 0, 0); av.root.scale.setScalar(1); av.setPose('run'); av.setGun(true); av.setBat(false); av.jumping = false; av.lean = 0; av.baseY = 0;
      RW.cam.ready = false; this.newMission();
    },
    stop() { this.coins.forEach((c) => (c.o.visible = false)); this.bars.forEach((c) => (c.o.visible = false)); RW.traffic.hide(); RW.avatar.jumping = false; },
    newMission() {
      const goal = RW.rint(60, 90);
      this.m = { goal, got: 0, limit: 240, left: 240, finished: false, wait: 0 };
      RW.voice.say('Mission: ' + goal + 'ta coin collect korte hobe. Traffic theke bachte hobe!');
    },
    spawn(P) {
      while (this.nextZ > P.pos.z - 130) {
        const r = Math.random(), lane = RW.pick(LANES), z = this.nextZ;
        if (r < .6) { for (let k = 0; k < 5; k++) { const c = this.coins.find((x) => !x.alive); if (!c) break; c.alive = true; c.x = lane; c.z = z - k * 2.2; c.y = 1; c.o.visible = true; } }
        else if (r < .85) { const b = this.bars.find((x) => !x.alive); if (b) { b.alive = true; b.x = lane; b.z = z; b.o.position.set(lane, 0, z); b.o.visible = true; } }
        this.nextZ -= RW.rand(12, 18);
      }
    },
    update(dt) {
      const P = RW.player, run = this.run, av = RW.avatar, m = this.m, cars = RW.traffic.cars;
      this.spawn(P);
      // ---- autopilot ----
      const st = this.st; st.laneCD -= dt; this.manual -= dt;
      const lx = run.x;
      let jumpNow = false;
      for (const b of this.bars) if (b.alive) { const dz = P.pos.z - b.z; if (dz > 0 && dz < 4 && Math.abs(b.x - lx) < 1.4) jumpNow = true; }
      let threat = cars.find((c) => c.visible && P.pos.z - c.position.z > 0 && P.pos.z - c.position.z < 45 && Math.abs(c.position.x - lx) < 2.2);
      if (threat && (st.laneCD <= 0 || P.pos.z - threat.position.z < 24)) {
        const carFree = (l) => !cars.some((c) => c.visible && Math.abs(c.position.x - l) < 2.2 && P.pos.z - c.position.z > -6 && P.pos.z - c.position.z < 60);
        const barFree = (l) => !this.bars.some((b) => b.alive && Math.abs(b.x - l) < 1.4 && P.pos.z - b.z > 0 && P.pos.z - b.z < 12);
        const cross = (l) => LANES.every((q) => q < Math.min(lx, l) - .5 || q > Math.max(lx, l) + .5 || Math.abs(q - lx) < 1 || carFree(q));   // lanes we cross must be free
        const free = LANES.filter((l) => Math.abs(l - lx) > 1 && carFree(l) && barFree(l) && cross(l)).sort((p, q) => Math.abs(p - lx) - Math.abs(q - lx));
        if (free.length && Math.random() > .03) { this.laneX = free[0]; st.laneCD = 1.2; } else st.laneCD = 2.5;   // rare mistake -> hit traffic
      } else if (!threat && this.manual <= 0) {
        const near = this.coins.filter((c) => c.alive && P.pos.z - c.z > 4 && P.pos.z - c.z < 40).sort((a, b) => b.z - a.z)[0];
        if (near && st.laneCD <= 0 && !this.bars.some((b) => b.alive && Math.abs(b.x - near.x) < 1.4 && Math.abs(b.z - near.z) < 14)) this.laneX = near.x;
      }
      if (jumpNow && run.jump()) { av.jumping = true; RW.sfx.jump(); }
      // ---- physics ----
      const down = run.fallT > 0;
      this.sp = RW.damp(this.sp, this.ending ? 0 : down ? 0 : 9, down ? 8 : 1.6, dt);
      run.step(dt, this.laneX);
      if (run.landed) av.jumping = false;
      P.v = this.sp * 3.6; P.pos.z -= this.sp * dt; P.pos.x = run.x; P.pos.y = run.y;
      // ---- collisions + coins ----
      if (run.fallT <= 0) {
        for (const b of this.bars) if (b.alive && Math.abs(b.x - run.x) < 1.3 && Math.abs(b.z - P.pos.z) < .7 && run.y < .55) { b.alive = false; b.o.visible = false; this.hit('barrier'); }
        for (const c of cars) if (c.visible && Math.abs(c.position.x - run.x) < 1.2 && Math.abs(c.position.z - P.pos.z) < 2.4 && run.y < 1.2) { RW.traffic.spawn(c, P.pos.z, false); this.hit('car'); }
      }
      this.magnet -= dt; const mr = this.magnet > 0 ? 6 : 1.5;                        // coin magnet
      for (const c of this.coins) if (c.alive) {
        const dx = run.x - c.x, dz = P.pos.z - c.z, dy = run.y + 1 - c.y, d = Math.hypot(dx, dz, dy);
        if (d < mr) { c.x += dx / d * 14 * dt; c.z += dz / d * 14 * dt; c.y += dy / d * 14 * dt; }
        if (d < .7) { c.alive = false; c.o.visible = false; P.coins++; P.score += 10; m.got++; RW.sfx.coin(); }
        else if (c.z > P.pos.z + 8) { c.alive = false; c.o.visible = false; }
        c.o.position.set(c.x, c.y, c.z); c.o.rotation.y += dt * 4;
      }
      for (const b of this.bars) if (b.alive && b.z > P.pos.z + 8) { b.alive = false; b.o.visible = false; }
      // ---- avatar + camera ----
      av.root.position.x = run.x; av.root.position.z = P.pos.z; av.baseY = run.y; av.speed = this.sp; av.lean = run.lean;
      av.setPose(this.sp < .5 ? 'idle' : 'run');
      RW.follow(dt, { x: run.x * .6, y: run.y * .6, z: P.pos.z }, 0, P.v * 2, run.lean, { off: [0, 2.2, 5], look: [0, 1.2, -8] });
      // ---- mission ----
      if (!this.ending && !m.finished) {
        m.left -= dt;
        if (m.got >= m.goal) { m.finished = true; m.wait = 4; P.score += 300; RW.fx_.confetti(); RW.hud.toast('MISSION COMPLETE!', 2500); RW.event('mission_finish'); RW.voice.say('Mission complete! Shabash!'); }
        else if (m.left <= 0) { m.finished = true; m.wait = 3; RW.hud.toast('TIME UP!', 2000); RW.voice.say('Time shesh! Abar chesta kori.'); }
      } else if (m.finished && !this.ending) { m.wait -= dt; if (m.wait <= 0) this.newMission(); }
      RW.hud.mission(m.left / m.limit, 'COINS ' + m.got + ' / ' + m.goal, fmt(Math.max(0, m.left)));
      RW.hud.set('speedVal', Math.round(P.v)); RW.hud.set('score', 'SCORE ' + P.score);
      RW.hud.html('stats', '<div>COINS <b>' + P.coins + '</b></div>');
    },
    hit(what) {
      const P = RW.player, run = this.run;
      run.fallT = 1.4; RW.avatar.fall = 1.4; RW.avatar.jumping = false; P.score = Math.max(0, P.score - 50);
      RW.sfx.crash(); RW.hud.toast('OUCH! -50', 1500); RW.event('crash'); RW.voice.say(what === 'car' ? 'Oopss! Gari te dhakka!' : 'Aww! Jump dite parlam na!', { prio: true });
      RW.cam.shake = .6;
    },
    cmd(c) {
      const run = this.run;
      if (c === '!jump') { if (run.jump()) { RW.avatar.jumping = true; RW.sfx.jump(); } }
      else if (c === '!left') { this.laneX = Math.max(-3.5, this.laneX - 3.5); this.manual = 2.5; }
      else if (c === '!right') { this.laneX = Math.min(3.5, this.laneX + 3.5); this.manual = 2.5; }
      else if (c === '!coin') { this.magnet = 6; RW.hud.toast('COIN MAGNET 6s!', 1800); }
    }
  };
})();
