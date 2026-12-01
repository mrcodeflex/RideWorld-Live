/* games/taxi.js - Game 3: Car Taxi. Yellow taxi, picks up a passenger at the curb, drops at the airport in time.
   Heavier than the bike: slow accel, long braking distance, wide turns. Chat: !left !right !horn !speed */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  RW.games = RW.games || {};
  const fmt = (s) => Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);

  RW.games.taxi = {
    title: 'CAR TAXI', badge: 'T', hint: '!left   !right   !horn   !speed', mode: 'city',
    init() {
      const car = (this.car = RW.makeCar('#f4c20d'));
      car.children[1].material = new T.MeshLambertMaterial({ color: '#9fd0ff', transparent: true, opacity: .35 });   // see-through cabin
      car.add(RW.at(new T.Mesh(new T.BoxGeometry(.8, .25, .35), new T.MeshBasicMaterial({ color: '#fff6a0' })), 0, 1.75, .25));
      const door = (this.door = new T.Group()); door.position.set(.97, .9, -.5);
      const dm = new T.Mesh(new T.BoxGeometry(.05, .7, 1.1), new T.MeshLambertMaterial({ color: '#d9a90a' })); dm.position.z = .55; door.add(dm); car.add(door);
      RW.scene.add(car);
      this.ph = new RW.Phys.Vehicle({ max: 110, accelA: 16, brake: 45, friction: 4, latMax: 5 });   // heavier car
      this.pax = RW.makeAvatar({ jacket: '#8a2a2a', jacketDark: '#5a1a1a', helmet: '#000', nohelmet: true }); this.pax.setGun(false); RW.scene.add(this.pax.root); this.pax.root.visible = false;
      this.marker = new T.Mesh(new T.CylinderGeometry(.5, .5, 14, 12), new T.MeshBasicMaterial({ color: '#ffe600', transparent: true, opacity: .35 })); this.marker.visible = false; RW.scene.add(this.marker);
      const ap = (this.airport = new T.Group());
      ap.add(RW.at(new T.Mesh(new T.BoxGeometry(18, 12, 30), new T.MeshLambertMaterial({ color: '#cfd8e6' })), 0, 6, 0));
      const sgn = new T.Mesh(new T.PlaneGeometry(10, 2.4), new T.MeshBasicMaterial(RW.fx.tex ? { map: RW.tex.sign('AIRPORT', '#39d0ff') } : { color: '#39d0ff' }));
      sgn.position.set(-9.1, 9, 0); sgn.rotation.y = -Math.PI / 2; ap.add(sgn); ap.visible = false; RW.scene.add(ap);
      this.st = { laneCD: 0, chg: 5, target: 3.5, mistake: false };
    },
    start() {
      const P = RW.player; P.pos.set(0, 0, 0); P.v = 0; this.ph.x = 3.5; this.ph.v = 0; this.ph.crashT = 0; this.st.target = 3.5; this.boost = 0; this.manual = 0; this.ending = false;
      RW.world.reset(0); RW.traffic.init(6, ['#c0392b', '#2c7be5', '#e0e0e0', '#2d9d4a', '#333', '#7a3db8'], -1);
      this.car.visible = true; this.door.rotation.y = 0;
      const av = RW.avatar; av.mount(this.car, -.4, 0, .25); av.root.scale.setScalar(.6); av.baseY = .32; av.setPose('sit'); av.setGun(false); av.setBat(false); av.jumping = false; av.lean = 0;
      RW.cam.ready = false; this.newMission();
    },
    stop() { this.car.visible = false; this.pax.root.visible = false; this.marker.visible = false; this.airport.visible = false; RW.avatar.root.scale.setScalar(1); RW.avatar.baseY = 0; RW.traffic.hide(); },
    newMission() {
      const P = RW.player, pz = P.pos.z - RW.rand(220, 320), az = pz - RW.rand(420, 520);
      this.m = { st: 'pickup', pz, az, t: 0, left: 0, limit: 0, finished: false };
      this.pax.root.parent !== RW.scene && RW.scene.add(this.pax.root);
      this.pax.root.scale.setScalar(1); this.pax.baseY = 0; this.pax.root.position.set(8.6, 0, pz); this.pax.root.rotation.set(0, Math.PI / 2, 0); this.pax.setPose('idle'); this.pax.root.visible = true; this.pax.wave(3);
      this.marker.position.set(8.6, 7, pz); this.marker.visible = true;
      this.airport.position.set(21, 0, az); this.airport.visible = true;
      RW.voice.say('Ekjon passenger sidewalk e dariye ase. Taratari tulte hobe!');
    },
    update(dt) {
      const P = RW.player, ph = this.ph, st = this.st, car = this.car, m = this.m, av = RW.avatar, pax = this.pax;
      this.boost -= dt; this.manual -= dt;
      ph.max = this.boost > 0 ? 125 : 110; ph.accelA = this.boost > 0 ? 26 : 16;
      let th = 1, brake = 0, tx = st.target, vt = 70;
      const stopZ = m.st === 'pickup' ? m.pz : m.st === 'ride' ? m.az : null;
      if (stopZ != null) {
        const d = P.pos.z - stopZ;
        if (d < 90) { vt = RW.clamp(d * 1.6, 0, 70); tx = 5; st.target = 5; }                  // pull over to the curb
        else { brake = RW.autoLane(st, ph, P, dt, .03); tx = this.manual > 0 && m.st === 'ride' ? this.manualX : st.target; }
        if (ph.v > vt + 2) { th = 0; brake = Math.max(brake, ph.v > vt + 12 ? .9 : .4); }
        if (d < 3 && ph.v < 2 && ph.crashT <= 0) { m.st = m.st === 'pickup' ? 'board' : 'drop'; m.t = 0; if (m.st === 'board') RW.voice.say('Bhai, taratari chalan! Airport e jabo!'); }
      } else { th = 0; brake = 1; }                                                            // boarding / dropping: stand still
      if (this.ending) { th = 0; brake = Math.max(brake, .5); }
      ph.step(dt, { throttle: th, brake, targetX: tx });
      P.v = ph.v; P.pos.x = ph.x; P.pos.z -= ph.v / 3.6 * dt;
      if (ph.crashT <= 0) for (const c of RW.traffic.cars) if (c.visible && RW.Phys.hit(ph.x, P.pos.z, c.position.x, c.position.z, 1.5, 3.4)) { this.crash(c); break; }
      car.position.set(ph.x, ph.by * .4, P.pos.z); car.rotation.set(0, ph.yaw, ph.lean * .35);
      RW.follow(dt, car.position, ph.yaw * .4, ph.v, ph.turn, { off: [0, 3.4, 8.5], look: [0, 1, -10] });

      // ---- mission states ----
      m.t += dt;
      if (m.st === 'board') {
        this.door.rotation.y = RW.damp(this.door.rotation.y, m.t < 2 ? 1.1 : 0, 6, dt);
        if (m.t < 1.6) pax.root.position.x = RW.lerp(8.6, 2.2, Math.max(0, (m.t - .2) / 1.4));
        else if (pax.root.parent !== car) { car.add(pax.root); pax.root.position.set(.4, 0, .9); pax.root.rotation.set(0, 0, 0); pax.root.scale.setScalar(.6); pax.baseY = .32; pax.setPose('sit'); this.marker.visible = false; }
        if (m.t > 2.8) { m.st = 'ride'; m.limit = m.left = Math.abs(m.az - P.pos.z) / 13 + 15; }
      } else if (m.st === 'ride') {
        m.left -= dt;
        if (m.left <= 0 && !this.ending) this.endRide(false);
      } else if (m.st === 'drop') {
        this.door.rotation.y = RW.damp(this.door.rotation.y, m.t < 2 ? 1.1 : 0, 6, dt);
        if (m.t < .3 && pax.root.parent === car) { RW.scene.add(pax.root); pax.root.position.set(ph.x + 1.4, 0, P.pos.z - .3); pax.root.rotation.set(0, -Math.PI / 2, 0); pax.root.scale.setScalar(1); pax.baseY = 0; pax.setPose('walk'); pax.speed = 2; }
        if (m.t >= .3 && m.t < 2.6) pax.root.position.x += 3.2 * dt;
        if (m.t > 2.6 && !m.finished) this.endRide(true);
      } else if (m.st === 'wait') { if (m.t > 3 && !this.ending) this.newMission(); }
      if (m.st === 'wait' || m.st === 'pickup') pax.root.visible = m.st === 'pickup' || m.t < 3;
      pax.update(dt);
      this.marker.material.opacity = .25 + Math.sin(performance.now() / 200) * .1;

      // ---- HUD ----
      const lbl = m.st === 'pickup' ? 'PICK UP PASSENGER' : m.st === 'board' ? 'BOARDING...' : m.st === 'drop' ? 'ARRIVED' : m.st === 'ride' ? 'DROP AT AIRPORT' : 'NEXT PASSENGER';
      const dist = stopZ != null ? Math.max(0, Math.round(P.pos.z - stopZ)) : 0;
      RW.hud.mission(m.st === 'ride' ? m.left / m.limit : 1, lbl, m.st === 'ride' ? fmt(Math.max(0, m.left)) : (stopZ != null ? dist + ' m' : ''));
      RW.hud.set('speedVal', Math.round(P.v)); RW.hud.set('score', 'MONEY TK ' + P.money);
      RW.hud.html('stats', '<div>FARES <b>' + (P.fares || 0) + '</b></div>');
    },
    endRide(ok) {
      const P = RW.player, m = this.m; m.finished = true; m.st = 'wait'; m.t = 0;
      if (ok) {
        const fare = RW.rint(250, 600); P.money += fare; P.fares = (P.fares || 0) + 1; RW.sfx.coin(); RW.fx_.confetti(); RW.hud.toast('FARE +TK ' + fare, 2400);
        RW.voice.say('Thanks bhai! Eta nen apnar vara.'); RW.event('mission_finish');
      } else {
        RW.hud.toast('LATE! NO FARE', 2200); RW.voice.say('Late hoye gelo bhai! Next passenger khuji.');
        if (this.pax.root.parent === this.car) { RW.scene.add(this.pax.root); this.pax.root.visible = false; }
      }
    },
    crash(c) {
      const P = RW.player; this.ph.crash();
      RW.fx_.crash(this.car.position); RW.sfx.crash(); RW.sfx.horn(); RW.hud.toast('CRASH!', 1500); RW.event('crash');
      RW.voice.say('Oopss! Crash!', { prio: true }); P.money = Math.max(0, P.money - 30); RW.traffic.spawn(c, P.pos.z, false); this.st.laneCD = 0; this.st.target = this.ph.x;
    },
    cmd(c) {
      if (c === '!left') { this.manualX = -3.5; this.manual = 4; }
      else if (c === '!right') { this.manualX = 3.5; this.manual = 4; }
      else if (c === '!horn') { RW.sfx.horn(); RW.hud.toast('HORN!', 900); }
      else if (c === '!speed') { this.boost = 6; RW.hud.toast('SPEED BOOST!', 1500); }
    }
  };
})();
