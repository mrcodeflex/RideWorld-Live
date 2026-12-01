/* voice.js - Piper TTS voice (served by live/server.py at /tts), sound effects and procedural music.
   Sob sound code diye banano (WebAudio) - kono mp3 lagbe na, copyright problem o nai.
   Piper is robotic and Bangla words (written in English letters) may be mispronounced - that is expected. */
(function () {
  const RW = (window.RW = window.RW || {});
  let ctx = null, master, musicG, sfxG, voiceG, analyser, abuf, noiseBuf;

  function AC() {
    if (ctx) return ctx;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination);
    musicG = ctx.createGain(); musicG.gain.value = .22; musicG.connect(master);
    sfxG = ctx.createGain(); sfxG.gain.value = .7; sfxG.connect(master);
    voiceG = ctx.createGain(); voiceG.gain.value = 1.0; voiceG.connect(master);
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; voiceG.connect(analyser); abuf = new Uint8Array(analyser.fftSize);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    return ctx;
  }
  RW.audio = { init: AC };

  // ---------- tiny synth ----------
  function tone(f, type, dur, vol, slide, dest, when) {
    const c = AC(); if (!c) return; const t0 = when || c.currentTime;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
    o.connect(g); g.connect(dest || sfxG); o.start(t0); o.stop(t0 + dur + .05);
  }
  function noise(dur, vol, freq, ftype, dest, when) {
    const c = AC(); if (!c) return; const t0 = when || c.currentTime;
    const s = c.createBufferSource(); s.buffer = noiseBuf; const f = c.createBiquadFilter(); f.type = ftype || 'lowpass'; f.frequency.value = freq || 1000;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(dest || sfxG); s.start(t0, Math.random()); s.stop(t0 + dur + .05);
  }
  let rainNode = null;
  RW.sfx = {
    horn() { tone(400, 'square', .35, .22); tone(500, 'square', .35, .22); },
    coin() { tone(988, 'sine', .08, .3); tone(1319, 'sine', .2, .3, 0, null, (AC() ? ctx.currentTime + .07 : 0)); },
    jump() { tone(300, 'sine', .18, .25, 650); },
    box() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 'triangle', .35, .25, 0, null, AC() ? ctx.currentTime + i * .09 : 0)); noise(.6, .12, 6000, 'highpass'); },
    crash() { noise(.5, .6, 500, 'lowpass'); tone(90, 'sawtooth', .3, .4, 40); },
    cheer() { noise(1.6, .35, 1800, 'bandpass'); },
    six() { this.cheer(); this.horn(); },
    hit() { noise(.08, .5, 2500, 'bandpass'); tone(180, 'square', .08, .3, 90); },
    rain(on) {
      const c = AC(); if (!c) return;
      if (on && !rainNode) { const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500; const g = c.createGain(); g.gain.value = .07; s.connect(f); f.connect(g); g.connect(sfxG); s.start(); rainNode = s; }
      else if (!on && rainNode) { rainNode.stop(); rainNode = null; }
    }
  };

  // ---------- procedural music (per city mood) ----------
  const M = {
    sylhet:  { bpm: 78,  root: 57, sc: [0, 3, 5, 7, 10],       ch: [[0, 3, 7], [5, 8, 12], [7, 10, 14], [3, 7, 10]], lead: 'sine',     pad: 'sine',     dr: 'soft' },
    dhaka:   { bpm: 140, root: 50, sc: [0, 3, 5, 7, 10],       ch: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 10, 14]], lead: 'triangle', pad: 'sine',     dr: 'trap' },
    dubai:   { bpm: 128, root: 50, sc: [0, 1, 4, 5, 7, 8, 10], ch: [[0, 4, 7], [1, 5, 8], [0, 4, 7], [5, 8, 12]],     lead: 'sawtooth', pad: 'triangle', dr: 'trap' },
    tokyo:   { bpm: 100, root: 48, sc: [0, 2, 3, 7, 8],        ch: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [10, 14, 17]], lead: 'sawtooth', pad: 'sawtooth', dr: 'four' },
    paris:   { bpm: 82,  root: 53, sc: [0, 2, 4, 7, 9],        ch: [[0, 4, 7, 11], [5, 9, 12, 16], [7, 11, 14, 17], [2, 5, 9, 12]], lead: 'triangle', pad: 'triangle', dr: 'brush' },
    newyork: { bpm: 90,  root: 45, sc: [0, 3, 5, 7, 10],       ch: [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [7, 10, 14, 17]], lead: 'triangle', pad: 'sine', dr: 'boombap' }
  };
  const DR = {
    soft:    { k: 'x.......x.......', s: '................', h: '..x...x...x...x.' },
    trap:    { k: 'x.....x...x.....', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx' },
    four:    { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' },
    brush:   { k: 'x.....x.........', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    boombap: { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.xxx.' }
  };
  const mhz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  RW.music = {
    on: false, style: 'dhaka', list: [], idx: 0, n: 0, tempo: 1, timer: null, next_t: 0, deg: 2, file: null,
    start(cityKey) {
      const c = AC(); if (!c) return;
      if (RW.cfg && RW.cfg.music_file === 'on') { this.file = new Audio('music.mp3'); this.file.loop = true; this.file.volume = .5; this.file.play().catch(() => {}); this.on = true; return; }
      const all = Object.keys(M); this.list = [cityKey].concat(all.filter((k) => k !== cityKey).slice(0, 2)); this.idx = 0; this.style = cityKey;
      this.on = true; this.n = 0; this.next_t = c.currentTime + .1;
      clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 25);
    },
    next() {                                  // !music command: switch mood
      if (this.file) return; this.idx = (this.idx + 1) % this.list.length; this.style = this.list[this.idx]; RW.hud.toast('MUSIC: ' + this.style.toUpperCase(), 1800);
    },
    slow(f) { this.tempo = f; },              // outro = slower music
    stop() { this.on = false; clearInterval(this.timer); if (this.file) this.file.pause(); },
    tick() {
      if (!this.on || !ctx) return;
      const m = M[this.style] || M.dhaka, step = 60 / (m.bpm * this.tempo) / 4;
      while (this.next_t < ctx.currentTime + .15) { this.step(m, this.n++, this.next_t, step); this.next_t += step; }
    },
    step(m, n, t, st) {
      const dr = DR[m.dr], i = n % 16, bar = Math.floor(n / 16), chord = m.ch[bar % m.ch.length];
      if (i === 0) chord.forEach((x) => tone(mhz(m.root + 12 + x), m.pad, st * 16, .035, 0, musicG, t));       // pad
      if (i % 8 === 0) tone(mhz(m.root - 12 + chord[0]), 'sine', st * 7, .2, 0, musicG, t);                     // bass
      if (dr.k[i] === 'x') tone(130, 'sine', .18, .5, 42, musicG, t);                                            // kick
      if (dr.s[i] === 'x') noise(.12, .18, 1800, 'bandpass', musicG, t);                                         // snare
      if (dr.h[i] === 'x' && (m.dr !== 'trap' || Math.random() > .15)) noise(.04, .07, 7000, 'highpass', musicG, t); // hat
      if (i % 2 === 0 && Math.random() < .38) {                                                                  // lead melody (random walk)
        this.deg = RW.clamp(this.deg + RW.pick([-2, -1, 0, 1, 2]), 0, m.sc.length * 2 - 1);
        const note = m.root + 24 + m.sc[this.deg % m.sc.length] + 12 * Math.floor(this.deg / m.sc.length);
        tone(mhz(note), m.lead, st * 3, .06, 0, musicG, t);
      }
    }
  };

  // ---------- voice (Piper TTS through local server) ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const subEl = () => RW.$ && RW.$('subtitle');
  RW.voice = {
    speaking: false, level: 0, q: [], busy: false, fake: false,
    say(text, o) {                                   // returns a Promise that resolves when the line is finished
      o = o || {};
      return new Promise((res) => {
        if (o.prio) this.q.unshift({ text, res, o });
        else { if (this.q.length >= 4) { res(); return; } this.q.push({ text, res, o }); }
        this.pump();
      });
    },
    clear() { this.q.forEach((i) => i.res()); this.q = []; },
    preload(text) { try { fetch('/tts?text=' + encodeURIComponent(text)).catch(() => {}); } catch (e) {} },
    async pump() {
      if (this.busy) return; const it = this.q.shift(); if (!it) return;
      this.busy = true; this.speaking = true;
      const e = subEl(); if (e) { e.textContent = it.text; e.classList.add('on'); }
      if (musicG) musicG.gain.value = .1;                           // duck music while talking
      try { await this.play(it.text); } catch (err) { this.fake = true; await sleep(Math.min(9000, 700 + it.text.length * 65)); this.fake = false; }
      this.speaking = false; this.level = 0; this.busy = false;
      if (musicG) musicG.gain.value = .22;
      setTimeout(() => { if (!this.busy && e) e.classList.remove('on'); }, 600);
      it.res(); this.pump();
    },
    async play(text) {
      const c = AC(); if (!c) throw new Error('no audio');
      const r = await fetch('/tts?text=' + encodeURIComponent(text)); if (!r.ok) throw new Error('tts');
      const b = await c.decodeAudioData(await r.arrayBuffer());
      const s = c.createBufferSource(); s.buffer = b; s.connect(voiceG);
      await new Promise((res) => { s.onended = res; s.start(); setTimeout(res, b.duration * 1000 + 1500); });
    },
    tick() {
      if (this.fake) this.level = Math.random() * .7;
      else if (analyser && this.speaking) { analyser.getByteTimeDomainData(abuf); let s = 0; for (const v of abuf) { const x = (v - 128) / 128; s += x * x; } this.level = Math.min(1, Math.sqrt(s / abuf.length) * 4); }
    }
  };
})();
