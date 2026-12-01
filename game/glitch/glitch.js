/* glitch/glitch.js - "Human glitch break": the avatar says "Ek second guys..." and a FAKE screen appears for 30-60 sec.
   All screens are our own HTML pages inside the game (no real browsing). Numbers come from real data only (server /stats, /chat). */
(function () {
  const RW = (window.RW = window.RW || {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const KINDS = ['browser', 'channel', 'comments', 'map', 'desktop', 'trending', 'notify', 'settings', 'telegram', 'glitchscreen'];
  const get = (u) => fetch(u).then((r) => r.json()).catch(() => null);

  async function frame(src) {
    const L = RW.$('glitch-layer'); if (!L) return;
    L.innerHTML = '<iframe src="' + src + '" scrolling="no"></iframe>'; L.classList.add('on');
  }
  function closeFrame() { const L = RW.$('glitch-layer'); if (L) { L.classList.remove('on'); L.innerHTML = ''; } }

  RW.glitch = {
    kinds: KINDS, busy: false, last: '',
    pick() { let k; do { k = RW.pick(KINDS); } while (k === this.last && KINDS.length > 1); this.last = k; return k; },
    async run(kind, sec) {
      this.busy = true; kind = kind || this.pick(); sec = sec || RW.rand(30, 60);
      const city = encodeURIComponent((RW.city && RW.city.name) || ''), t0 = performance.now();
      RW.event('glitch', { kind });
      const chat = (await get('/chat')) || [], stats = (await get('/stats')) || {}, topics = (RW.plan && RW.plan.topics) || [];
      await RW.voice.say('Ek second guys, ekta jinish check kori...', { prio: true });
      let talk = null;
      if (kind === 'browser') { frame('glitch/browser.html?page=search&city=' + city); talk = ['Dekhi ' + ((RW.city && RW.city.name) || 'city') + ' niye ki ki ache...']; }
      else if (kind === 'channel') { frame('glitch/browser.html?page=channel' + (stats.subs ? '&subs=' + stats.subs : '')); talk = [stats.subs ? 'Channel e ekhon ' + stats.subs + ' subscriber! Thanks guys!' : 'Channel ta ekbar dekhi. Subscribe korte bhulben na!']; }
      else if (kind === 'trending') { frame('glitch/browser.html?page=trending'); talk = [topics.length ? 'Trending e dekhi ki cholche...' : 'Trending page ta dekhi...']; }
      else if (kind === 'comments' || kind === 'telegram') {
        frame('glitch/comments.html?mode=' + (kind === 'telegram' ? 'telegram' : 'youtube'));
        const pick = chat.slice(-3);
        talk = pick.length ? pick.map((c) => c.user + ' likhse: ' + c.text.slice(0, 80)) : ['Ekhono kono message nai. Comment korun guys, ami porbo!'];
      }
      else if (kind === 'map') { frame('glitch/map.html?city=' + city); talk = ['Route ta ekbar dekhe nei.']; }
      else if (kind === 'desktop') { frame('glitch/desktop.html'); talk = ['Ektu desktop e kaj ache.']; }
      else if (kind === 'settings') { frame('glitch/desktop.html?app=settings'); talk = ['Music ar camera setting ektu change kori.']; setTimeout(() => { RW.music.next(); }, 8000); }
      else if (kind === 'notify') {
        const n = RW.$('phone-notif'), who = stats.recent;
        if (n) {
          n.replaceChildren();
          const label = document.createElement('b'); label.textContent = 'YouTube';
          const message = document.createElement('span');
          message.textContent = who ? 'New subscriber: ' + String(who).slice(0, 100) : 'Thanks for watching RideWorld Live!';
          n.append(label, message); n.classList.add('on');
          setTimeout(() => n.classList.remove('on'), 7000);
        }
        RW.sfx.coin(); talk = [who ? 'Wow, notification! ' + who + ' subscribe korse! Thanks bhai!' : 'Phone e notification ashche. Thanks guys, sobai ke bhalobasha!'];
      }
      else if (kind === 'glitchscreen') { await this.glitchScreen(sec); talk = []; }
      if (talk) (async () => { for (const l of talk) { await sleep(1200); await RW.voice.say(l); } })();
      const left = sec * 1000 - (performance.now() - t0); if (kind !== 'glitchscreen') await sleep(Math.max(8000, left));
      closeFrame();
      await RW.voice.say('Okay, back!', { prio: true });
      this.busy = false;
    },
    async glitchScreen(sec) {                                    // screen glitch -> black "Reconnecting..." -> back
      const v = RW.$('view'), rc = RW.$('reconnect');
      v.classList.add('glitching'); RW.sfx.crash(); await sleep(2500);
      if (rc) rc.classList.add('on'); v.classList.remove('glitching'); v.style.visibility = 'hidden';
      await sleep(Math.max(6000, sec * 1000 - 6500));
      v.style.visibility = 'visible'; if (rc) rc.classList.remove('on'); v.classList.add('glitching'); await sleep(900); v.classList.remove('glitching');
    }
  };
})();
