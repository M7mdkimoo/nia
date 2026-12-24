/* The only place Lemma reads or writes persistent storage. Replace this provider for verified Pi sync. */
(() => {
  'use strict';
  const key = 'lemma.progress.v2', legacyKey = 'nia.state.v1';
  const blank = () => ({schema:2, lang:'en', theme:'auto', voice:null, start:null, assigned:{}, daily:{}, understood:[], saved:[], reviews:{}, rests:[], best:0});
  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; } }
  const validId = (id, aliases) => Object.hasOwn(aliases, id) ? aliases[id] : null;
  function load(aliases) {
    const current = read(key);
    if (current?.schema === 2) return {...blank(), ...current};
    const old = read(legacyKey), state = blank();
    if (!old) return state;
    state.lang = old.lang || 'en';
    for (const [day, entry] of Object.entries(old.answers || {})) {
      const id = validId(entry?.qid, aliases);
      if (id) { state.daily[day] = {id, correct:entry.correct === true}; state.assigned[day] = id; if (entry.correct && !state.understood.includes(id)) state.understood.push(id); }
    }
    for (const r of old.reviews || []) {
      const id = validId(r.qid, aliases);
      if (id && r.due) state.reviews[id] = {stage:Math.min(2, Math.max(0, +r.stage || 0)), due:r.due, anchor:null};
    }
    state.rests = Array.isArray(old.restDays) ? old.restDays : [];
    state.best = Number(old.best) || 0;
    return state;
  }
  let identity = {provider:'device', uid:'local', name:null};
  let sdkLoad;
  const insidePi = () => /PiBrowser/i.test(navigator.userAgent);
  async function getPi() {
    if (!insidePi()) throw Error('Pi Browser required');
    if (!window.Pi) {
      sdkLoad ||= new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = 'https://sdk.minepi.com/pi-sdk.js';
        const timer = setTimeout(fail,10000);
        function fail() { clearTimeout(timer); script.remove(); sdkLoad = null; reject(Error('Pi SDK unavailable')); }
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = fail;
        document.head.append(script);
      });
      await sdkLoad;
    }
    if (!window.Pi) throw Error('Pi SDK unavailable');
    return window.Pi;
  }
  let initialized = false;
  window.LemmaProgress = Object.freeze({
    load,
    preferredLanguage() { return read(key)?.lang || read(legacyKey)?.lang || 'en'; },
    persist(state) { try { localStorage.setItem(key,JSON.stringify(state)); return true; } catch (_) { return false; } },
    entitlements: () => ({archive:true, since:null}),
    shop() { return read('lemma.shop.v1') || {balance:0, equipped:'rule', owned:['rule'], at:0}; },
    saveShop(data) { try { localStorage.setItem('lemma.shop.v1', JSON.stringify(data)); return true; } catch (_) { return false; } },
    identity: () => ({...identity}),
    insidePi,
    async connectPi() {
      const pi = await getPi();
      if (!initialized) { await pi.init({version:'2.0'}); initialized = true; }
      const result = await pi.authenticate(['username'], () => {});
      if (!result?.user?.uid) throw Error('Pi identity unavailable');
      // Unverified client identity is for display only. Never store the token, grant access, or imply sync.
      identity = {provider:'pi-preview', uid:result.user.uid, name:result.user.username || null};
      return {...identity};
    },
    disconnect() { identity = {provider:'device', uid:'local', name:null}; }
  });
})();
