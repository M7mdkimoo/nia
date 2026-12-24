/* Lemma, one idea a day. Static shell, data-driven cards, no build step. */
(() => {
  'use strict';
  const model = window.LemmaProgress, locale = window.LEMMA_LOCALES;
  const app = document.querySelector('#app');
  const days = [1,3,7], routes = ['today','review','profile'];
  let shopPending = null;                 // the frame waiting for a yes
  const frames = () => window.LemmaFrames;
  const icon={
    mark:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" stroke-dasharray="43 8" transform="rotate(-60 12 12)"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></svg>',
    language:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/></svg>',
    today:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></svg>',
    review:'<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 1 2 5.3M4 7v5h5M12 8v4l3 2"/></svg>',
    profile:'<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/></svg>',
    audio:'<svg viewBox="0 0 24 24"><path d="m4 9 4 0 5-4v14l-5-4H4zM17 9c2 2 2 4 0 6m2-8c3 3 3 7 0 10"/></svg>',
    stop:'<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="1"/></svg>',
    save:'<svg viewBox="0 0 24 24"><path d="M7 4h10v16l-5-4-5 4z"/></svg>',
    share:'<svg viewBox="0 0 24 24"><path d="M12 15V3m-4 4 4-4 4 4m2 5h2v8H4v-8h2"/></svg>'
  };
  let cards=[], byId=new Map(), state, route='today', previous='today', current=null, result=null, selected=null, audioToken=0, reading=false, pendingPi=false;
  let statusTimer, storageOkay=true, audioFailed=false, voiceProbe=null;
  const themeMedia=window.matchMedia('(prefers-color-scheme: dark)');
  const esc=value=>String(value??'').replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const t=(key,vars={})=>esc((locale[uiLanguage()]?.[key] || locale.en[key] || key).replace(/\{(\w+)\}/g,(_,k)=>vars[k]??''));
  const n=value=>new Intl.NumberFormat(state?.lang || 'en').format(value);
  const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today=()=>dateKey(new Date());
  const asDate=k=>new Date(`${k}T12:00:00`);
  const shift=(k,n)=>{const d=asDate(k);d.setDate(d.getDate()+n);return dateKey(d);};
  const diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
  const week=k=>shift(k,-((asDate(k).getDay()+6)%7));
  const uiLanguage=()=>{const lang=state?.lang||model.preferredLanguage();return Object.hasOwn(locale,lang)?lang:'en';};
  /* Chrome ships CLDR data for fifteen of our sixteen locales but not Hausa, and a missing
     locale silently formats in English. Where the runtime has no data, the names come from
     i18n.js instead, so the date line is translated like every other string. */
  const intlHas=(lang)=>{try{return Intl.DateTimeFormat.supportedLocalesOf([lang]).length>0;}catch(_){return false;}};
  const dateNames=(lang)=>{const block=locale[lang]?.dates;return block&&!intlHas(lang)?block:null;};
  const dateLabel=(k,options)=>{
    const lang=uiLanguage(), d=asDate(k), block=dateNames(lang);
    if(block){
      const wd=options?.weekday?block.weekdays[d.getDay()]+' ':'';
      const mon=options?.month?block.months[d.getMonth()]:'';
      return `${wd}${d.getDate()} ${mon}`.trim();
    }
    return new Intl.DateTimeFormat(lang,options).format(d);
  };
  const dateShort=k=>dateLabel(k,{weekday:'long',month:'short',day:'numeric'});
  const save=()=>storageOkay=model.persist(state);
  const status=(key)=>{const box=document.querySelector('#toast');if(!box)return;clearTimeout(statusTimer);box.innerHTML=t(key);box.classList.add('show');statusTimer=setTimeout(()=>box.classList.remove('show'),3600);};
  const svg=key=>icon[key]||'';
  const keptUp=()=>Object.keys(state.daily||{}).length;
  const due=(k=today())=>Object.entries(state.reviews).filter(([id,r])=>byId.has(id)&&r.due<=k).sort(([a,x],[b,y])=>x.due.localeCompare(y.due)||a.localeCompare(b));
  const listIds=(mode)=>mode==='review'?due().map(([id])=>id):mode==='saved'?state.saved.filter(id=>byId.has(id)):[];
  function cardFor(k=today()) {
    if (state.assigned[k] && byId.has(state.assigned[k])) return byId.get(state.assigned[k]);
    const pos=Math.max(0,diff(k,state.start));
    const q=cards[pos%cards.length];
    if (k===today()) {state.assigned[k]=q.id;save();}
    return q;
  }
  function streak(k=today()) {
    let at=state.daily[k]||state.rests.includes(k)?k:shift(k,-1), count=0;
    for(let i=0;i<36525 && (state.daily[at]||state.rests.includes(at));i++,at=shift(at,-1)){if(state.daily[at])count++;}
    return count;
  }
  function restDay(k=today()) {
    const y=shift(k,-1), before=shift(k,-2);
    if(state.daily[k] || !state.daily[before] || k<=state.start)return;
    if (!state.daily[y] && !state.rests.includes(y) && (state.daily[before]||state.rests.includes(before)) && !state.rests.some(r=>week(r)===week(y))) { state.rests.push(y); save(); }
  }
  function updateReview(id, right, mode, k) {
    const r=state.reviews[id];
    if (!right) {state.reviews[id]={stage:0,anchor:k,due:shift(k,days[0])};return;}
    if (!r || r.due>k || !['review','today'].includes(mode)) return;
    const stage=r.stage+1;
    if(stage>=days.length){delete state.reviews[id];return;}
    const anchor=r.anchor||shift(r.due,-days[r.stage]);
    state.reviews[id]={stage,anchor,due:[shift(anchor,days[stage]),shift(k,1)].sort().pop()};
  }
  function reveal(right=null) {
    if (result || !current) return;
    const q=current.q, mode=current.mode, k=today();
    if(mode==='today' && current.day!==k){checkDay();return;}
    result={right, prior:state.reviews[q.id] ? {...state.reviews[q.id]} : null, canRate:true};
    if (mode==='today' && current.day===k && !state.daily[k]) {
      restDay(k);state.daily[k]={id:q.id,correct:right===true,display:right,pendingRecall:right===null&&!q.question.options};updateReview(q.id,right===true,mode,k);
      state.best=Math.max(state.best,streak(k));
    } else if (mode==='review' && due().some(([id])=>id===q.id)) updateReview(q.id,right===true,mode,k);
    if (right===true && ['today','review'].includes(mode) && !state.understood.includes(q.id)) state.understood.push(q.id);
    save();render('answer');
    if(!storageOkay)status('storage');
  }
  function openCard(q,mode,day=null,keepAudio=false) {
    if(!q)return;
    if(!keepAudio)stopAudio(false);
    current={q,mode,day}; selected=null;result=null;
    if(mode==='today' && state.daily[day]?.id===q.id){
      const entry=state.daily[day];result={right:entry.display??(entry.correct?true:null),canRate:entry.pendingRecall===true};
    }
    route=mode==='today'?'today':'card'; render();
    if(!keepAudio)window.scrollTo(0,0);
  }
  function move(newRoute){stopAudio(false);route=newRoute;current=null;result=null;selected=null;if(newRoute==='today')openCard(cardFor(),'today',today());else{render('page-title');window.scrollTo(0,0);}}
  function nextTarget(){
    if(!current)return null;
    const mode=current.mode==='today'?'review':current.mode;
    const ids=listIds(mode),i=ids.indexOf(current.q.id);
    const next=i===-1?ids[0]:ids[i+1];
    return next?{q:byId.get(next),mode}:null;
  }
  // ---------- narration: audio files ship with the app, no speech API, no device voices ----------
  let audioEl=null, audioManifest=null;
  async function loadManifest(){
    try{
      const r=await fetch('./audio/manifest.json',{cache:'no-cache'});
      if(!r.ok)throw Error('no manifest');
      const m=await r.json();
      audioManifest=Array.isArray(m.voices)?m:{voices:[{id:m.voice||'alan',name:m.display_name||m.voice||'Alan',cards:m.cards||{}}]};
    }catch(_){audioManifest={voices:[]}}
    return audioManifest;
  }
  const voices=()=>audioManifest?.voices||[];
  function currentVoice(){const v=voices();if(!v.length)return null;return v.find(x=>x.id===state.voice)||v[0];}
  const cardAudio=(v,id)=>`./audio/${v.id}/${id}.webm`;
  function stopAudio(refresh=true){
    audioToken++;reading=false;
    if(audioEl){try{audioEl.pause();audioEl.removeAttribute('src');audioEl.load()}catch(_){}}
    if(refresh)syncListen();
  }
  function player(){
    if(audioEl)return audioEl;
    audioEl=new Audio();audioEl.preload='none';audioEl.setAttribute('playsinline','');
    audioEl.addEventListener('ended',()=>{reading=false;syncListen();});
    audioEl.addEventListener('error',()=>{if(!reading)return;audioFailed=true;reading=false;syncListen();});
    return audioEl;
  }
  function playCard(){
    const v=currentVoice(),q=current?.q;
    if(!v||!q){audioFailed=true;reading=false;syncListen();return;}
    audioFailed=false;reading=true;syncListen();
    const el=player();
    el.src=cardAudio(v,q.id);
    const played=el.play();
    if(played&&played.catch)played.catch(()=>{audioFailed=true;reading=false;syncListen();});
  }
  const themeMode=()=>['light','dark'].includes(state?.theme)?state.theme:'auto';
  function applyTheme(){
    const mode=themeMode(),dark=mode==='dark'||(mode==='auto'&&themeMedia.matches);
    document.documentElement.dataset.theme=dark?'dark':'light';
    const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?'#12140f':'#f2ebda';
  }
  function syncListen(){
    const b=app.querySelector('[data-act="listen"]');if(!b)return;
    b.innerHTML=(reading?svg('stop'):svg('audio'))+`<span>${t(reading?'stop':'listen')}</span>`;
    b.setAttribute('aria-pressed',String(reading));
    b.disabled=false;
    const note=app.querySelector('#voice-note');
    if(note){note.hidden=!audioFailed;if(audioFailed)note.innerHTML=`${t('audioMissing')} <button data-act="listen" class="linkish">${t('retry')}</button>`;}
  }
  const btn=(key,act,extra='',className='btn ghost')=>`<button class="${className}" data-act="${act}" ${extra}>${t(key)}</button>`;
  const label=(key)=>`<span class="label">${t(key)}</span>`;
  const title=key=>`<h1 id="page-title" tabindex="-1">${t(key)}</h1>`;
  /* A card carries its own language. English is the base; a translation overrides field by field,
     and whatever is missing falls back to English rather than showing a blank card. */
  const cl=q=>q?.textLang||'en';
  const cd=q=>cl(q)==='ar'?'rtl':'ltr';
  const optionKeys=q=>cl(q)==='ar'?'أبجد':'ABCD';
  const cite=c=>[c.author,c.work,c.translator?(locale[uiLanguage()]?.translator||locale.en.translator)+' '+c.translator+(c.year?` (${c.year})`:''):c.year,c.locator].filter(Boolean).join(' · ');
  const entry=(id,action,sub)=>{const q=byId.get(id);return `<button class="entry" data-act="${action}" data-id="${esc(id)}"><span lang="${cl(q)}" dir="${cd(q)}">${esc(q.headline)}</span>${sub?`<small>${sub}</small>`:''}<span class="entry-arrow" aria-hidden="true">›</span></button>`;};
  function header(){return `<header class="topbar"><button class="brand" data-act="go" data-route="today">${svg('mark')}<span class="brand-name">Lemma</span></button><button class="pill" data-act="languages" aria-label="${t('language')}">${svg('language')}<span>${esc(state.lang.toUpperCase())}</span></button></header>`;}
  function nav(){return `<nav class="nav" aria-label="${t('navigation')}"><div class="nav-inner">${routes.map(r=>`<button data-act="go" data-route="${r}" ${route===r||(route==='card'&&current.mode===r)?'aria-current="page"':''}>${svg(r)}<span>${t(r)}${r==='review'&&due().length?` (${n(due().length)})`:''}</span></button>`).join('')}</div></nav>`;}
  function footer(){const count=streak(),key=count===1?'streakOne':'streakCount';return `<div class="card-foot"><span>${t(key,{n:n(count)})}</span><button data-act="go" data-route="review">${t('dueCount',{n:n(due().length)})}</button></div>`;}
  const nextScheduled=()=>Object.entries(state.reviews).filter(([id,r])=>byId.has(id)&&r.due>today()).map(([,r])=>r.due).sort()[0];
  const finishedAll=()=>cards.every(q=>state.understood.includes(q.id));
  function finishNote(){return `<aside class="finish-note"><strong>${t('doneToday')}</strong><p>${t('tomorrow',{date:dateShort(shift(today(),1))})}</p></aside>`;}
  function quoteBox(q){const tr=!!q.quoteCredit;
    return `<figure class="quote-block" data-audio="words"><figcaption>${label(q.quote?(tr?'wordsTranslated':'words'):'source')}</figcaption>${q.quote?`<blockquote lang="${cl(q)}" dir="${cd(q)}">${esc(q.quote)}</blockquote>`:`<p class="paraphrase">${t('paraphrase')}</p>`}<cite class="src">${esc(cite(q.citation))}</cite>${tr?`<span class="credit">${t('translatedFor')}</span>`:''}</figure>`;}
  function renderCard() {
    const {q,mode,day}=current,text=q.question,saved=state.saved.includes(q.id),next=nextTarget();
    const tag=mode==='today'?t('today'):t(mode);
    return `<div class="eyebrow"><span>${tag}</span><span class="dot"></span><span>${mode==='today'?esc(dateLabel(day,{month:'short',day:'numeric'})):t('cardNumber',{n:n(cards.indexOf(q)+1)})}</span></div>
      ${state.lang!=='en'&&!cards.some(c=>c.textLang)?`<p class="fallback">${t('fallback')}</p>`:''}
      ${mode==='today'&&finishedAll()?`<p class="note completed-bank">${t('allDone')}</p>`:''}
      <article class="daily-card" data-card="${esc(q.id)}">
      <h1 id="page-title" tabindex="-1" data-audio="headline" lang="${cl(q)}" dir="${cd(q)}">${esc(q.headline)}</h1>
      <p class="premise" data-audio="idea" lang="${cl(q)}" dir="${cd(q)}">${esc(q.body)}</p>
      <div class="why" data-audio="why">${label('why')}<p lang="${cl(q)}" dir="${cd(q)}">${esc(q.why)}</p></div>
      ${quoteBox(q)}
      ${q.alternate?`<details class="edition"><summary>${t('alternate')}</summary><blockquote lang="${q.alternate.lang||'en'}" dir="${(q.alternate.lang||'en')==='ar'?'rtl':'ltr'}">${esc(q.alternate.quote)}</blockquote><cite>${esc(cite(q.alternate.citation))}</cite></details>`:''}
      <div class="tools"><button class="pill" data-act="listen" aria-pressed="false" aria-describedby="voice-note">${svg('audio')}<span>${t('listen')}</span></button><button class="pill" data-act="save" aria-pressed="${saved}">${svg('save')}<span>${t(saved?'savedOn':'save')}</span></button></div><p class="voice-note" id="voice-note" aria-live="polite" hidden>${t('audioError')}</p>
      <section class="recall" data-audio="question"><h2>${t('question')}</h2><p lang="${cl(q)}" dir="${cd(q)}">${esc(text.prompt)}</p>
      ${!result&&text.options?`<div class="options">${text.options.map((s,i)=>`<button class="option" data-act="choose" data-i="${i}" aria-pressed="${selected===i}" data-state="${selected===i?'picked':''}" lang="${cl(q)}" dir="${cd(q)}"><span class="key">${optionKeys(q)[i]}</span><span>${esc(s)}</span></button>`).join('')}</div>`:''}
      ${result?`<div class="answer" id="answer" tabindex="-1"><span class="label">${t(result.right===null?'answer':result.right?'right':'notQuite')}</span><p lang="${cl(q)}" dir="${cd(q)}">${esc(text.answer)}</p>${text.explanation&&text.explanation!==q.body?`<p lang="${cl(q)}" dir="${cd(q)}">${esc(text.explanation)}</p>`:''}</div>`:
        `<div class="actions">${text.options?btn('check','check',selected===null?'disabled':'','btn'):''}${btn('reveal','reveal','',text.options?'btn ghost':'btn')}</div>`}
      ${result&&!text.options&&result.right===null&&result.canRate&&['today','review'].includes(mode)?`<div class="actions assess">${btn('knew','knew')}${btn('again','again')}</div>`:''}
      </section></article>
      ${mode==='today'&&result?finishNote():''}${next?`<div class="actions next">${btn('next','next')}</div>`:''}${footer()}`;
  }
  function renderReview(){const items=due(), upcoming=nextScheduled();return `${title('review')}<p class="sub">${t('reviewHelp')}</p>${items.length?items.map(([id,r])=>entry(id,'openReview',esc(dateLabel(r.due,{month:'short',day:'numeric'})))).join(''):`<p class="note">${t('noReview')}${upcoming?`<br><strong>${t('nextReview',{date:dateShort(upcoming)})}</strong>`:''}</p>`}`;}
  function weekly(){const k=today(),span=Math.min(7,Math.max(1,diff(k,state.start)+1));return Array.from({length:span},(_,i)=>{const date=shift(k,-span+i+1);return {date,q:cardFor(date)};});}
  const appearance=()=>`<section class="setting"><span class="label">${t('appearance')}</span><div class="seg" role="group" aria-label="${t('appearance')}">${['auto','light','dark'].map(v=>`<button data-act="setTheme" data-theme="${v}" aria-pressed="${themeMode()===v}">${t(v)}</button>`).join('')}</div></section>`;
  const priceOf=(kind,id)=>(kind==='avatar'?frames().avatars:frames().list).find(x=>x.id===id)?.price??0;
  const nameOf=(kind,id)=>t((kind==='avatar'?'mark_':'frame_')+id);
  const shopState=()=>{const c=model.shop()||{};return {balance:Number(c.balance)||0,equipped:c.equipped||'rule',
    owned:new Set(c.owned||['rule']),avatar:c.avatar||null,avatarsOwned:new Set(c.avatarsOwned||[]),photo:c.photo||null};};
  const connected=()=>!!(window.LemmaAuth&&window.LemmaAuth.token&&window.LemmaAuth.token());
  const avatarOf=s=>s.photo&&s.avatar==='photo'?{photoSrc:s.photo}:{avatarId:s.avatar||null};
  function identityLine(){
    const id=model.identity(), s=shopState(), name=id.name||t('reader'), mono=(name||'L').slice(0,1).toUpperCase();
    return `<div class="ident">${frames().html({frame:s.equipped,mono,days:keptUp(),...avatarOf(s)})}<div class="ident-txt"><span class="ident-name">${esc(name)}</span><span class="ident-sub">${esc(nameOf('frame',s.equipped))}</span></div></div>`;
  }
  function renderShop(){
    const s=shopState(), mono=((model.identity().name)||'L').slice(0,1).toUpperCase();
    const frameCells=frames().list.map(f=>{
      const mine=s.owned.has(f.id), inUse=s.equipped===f.id;
      const label=inUse?t('inUse'):(f.price===0?t('free'):`${n(f.price)} ${t('points')}`);
      return `<button class="frame-cell" data-act="frame" data-frame="${f.id}" aria-pressed="${inUse}">${frames().html({frame:f.id,mono,days:keptUp(),...avatarOf(s)})}<span class="frame-name">${nameOf('frame',f.id)}</span><small>${label}</small></button>`;
    }).join('');
    const initials=`<button class="mark-cell" data-act="initials" aria-pressed="${!s.avatar}"><span class="mark plain letter">${esc(mono)}</span><span class="frame-name">${t('initials')}</span><small>${t('free')}</small></button>`;
    const photoCell=s.photo
      ? `<button class="mark-cell" data-act="photoWear" aria-pressed="${s.avatar==='photo'}"><span class="mark plain photo"><img alt="" src="${s.photo}"></span><span class="frame-name">${t('yourPhoto')}</span><small>${s.avatar==='photo'?t('inUse'):t('free')}</small></button>`
      : `<button class="mark-cell" data-act="photo" aria-pressed="false"><span class="mark plain letter" aria-hidden="true">+</span><span class="frame-name">${t('yourPhoto')}</span><small>${t('free')}</small></button>`;
    const avatarCells=frames().avatars.map(a=>{
      const mine=s.avatarsOwned.has(a.id), inUse=s.avatar===a.id;
      const label=inUse?t('inUse'):`${n(a.price)} ${t('points')}`;
      return `<button class="mark-cell" data-act="avatar" data-avatar="${a.id}" aria-pressed="${inUse}">${frames().mark({id:a.id,size:44})}<span class="frame-name">${nameOf('avatar',a.id)}</span><small>${label}</small></button>`;
    }).join('');
    const confirm=shopPending?`<div class="confirm"><p>${t('confirmBuy',{n:n(priceOf(shopPending.kind,shopPending.id))})}</p><div class="actions"><button class="btn" data-act="buyYes">${t('buyFor',{n:n(priceOf(shopPending.kind,shopPending.id))})}</button><button class="btn ghost" data-act="buyNo">${t('notNow')}</button></div></div>`:'';
    return `${title('frames')}<p class="sub">${t('framesHelp')}</p><div class="balance"><strong>${n(s.balance)}</strong> <span>${t('points')}</span></div>${confirm}
      <h2 class="section-label">${t('mark')}</h2>
      <div class="mark-grid">${initials}${photoCell}${avatarCells}</div>
      ${s.photo?`<div class="actions">${btn('removePhoto','photoRemove','btn ghost')}</div>`:''}
      <p class="note">${t('photoHelp')}</p>
      <h2 class="section-label">${t('frames')}</h2>
      <div class="frame-grid">${frameCells}</div>
      <p class="note">${t('pointsFrom')}</p>
      ${connected()?'':`<p class="note">${t('needPi')}</p>`}
      <input id="photo-input" type="file" accept="image/*" hidden>
      ${btn('back','back')}`;
  }
  function renderProfile(){const identity=model.identity();return `${title('profile')}${identityLine()}${appearance()}<p class="sub">${t('device')}</p><div class="stats"><div class="tile"><span>${t('streak')}</span><strong>${n(streak())}</strong></div><div class="tile"><span>${t('best')}</span><strong>${n(state.best)}</strong></div><div class="tile"><span>${t('understood')}</span><strong>${n(state.understood.length)} <small>/ ${n(cards.length)}</small></strong></div><div class="tile"><span>${t('review')}</span><strong>${n(due().length)}</strong></div></div>
    ${state.rests.includes(shift(today(),-1))?`<p class="note">${t('rest')}</p>`:''}<div class="profileLinks">${btn('frames','go','data-route="shop"')}${btn('saved','go','data-route="saved"')}${model.entitlements().archive?btn('week','go','data-route="week"'):''}${voices().length?btn('voice','voices'):''}${btn('about','go','data-route="about"')}</div>
    ${model.insidePi()?`<section class="pi"><p>${t(identity.provider==='pi-preview'?'piConnected':'piHelp',{name:identity.name||''})}</p>${btn(identity.provider==='pi-preview'?'piDisconnect':'piConnect',identity.provider==='pi-preview'?'disconnect':'connect',pendingPi?'disabled':'')}</section>`:''}`;}
  function render(){const focus=arguments[0];if(!state)return;document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==='ar'?'rtl':'ltr';
    let page='';switch(route){
      case 'today':case 'card':page=renderCard();break;
      case 'profile':page=renderProfile();break;
      case 'shop':page=renderShop();break;
      case 'review':page=renderReview();break;
      case 'saved':page=`${title('saved')}<p class="sub">${t('device')}</p>${listIds('saved').length?listIds('saved').map(id=>entry(id,'openSaved')).join(''):`<p class="note">${t('nothingSaved')}</p>`}`;break;
      case 'week':page=`${title('week')}<p class="sub">${t('weekHelp')}</p><div class="actions">${btn('print','print')}</div><ol class="weekly">${weekly().map(({q,date})=>`<li><small>${esc(dateLabel(date,{month:'short',day:'numeric'}))}</small><h2 lang="${cl(q)}" dir="${cd(q)}">${esc(q.headline)}</h2><p lang="${cl(q)}" dir="${cd(q)}">${esc(q.body)}</p><cite>${esc(cite(q.citation))}</cite></li>`).join('')}</ol>`;break;
      case 'about':page=`${title('about')}<p class="sub">${t('tagline')}</p><p>${t('aboutText')}</p><p>${t('device')}</p>${btn('share','share')}`;break;
      case 'voices':{const vs=voices(),cur=currentVoice();
        const list=vs.length?`<div class="voice-list">${vs.map(v=>`<button class="entry" data-act="setVoice" data-voice="${esc(v.id)}" aria-pressed="${!!cur&&cur.id===v.id}"><span lang="en" dir="ltr">${esc(v.name||v.id)}</span><small>${esc(v.accent||'English')}</small><span class="entry-arrow" aria-hidden="true">›</span></button>`).join('')}</div>`
          :`<p class="note">${t('voiceNone')}</p>`;
        page=`${title('voice')}<p class="sub">${t('voiceHelp')}</p>${list}${btn('back','back')}`;}break;
      case 'languages':page=`${title('language')}<p class="sub">${t('fallback')}</p><div class="lang-grid">${Object.entries(locale).map(([code,L])=>`<button data-act="setLang" data-lang="${esc(code)}" lang="${esc(code)}" ${code===state.lang?'aria-pressed="true"':'aria-pressed="false"'}>${esc(L.name)}<em>${esc(code)}</em></button>`).join('')}</div>${btn('back','back')}`;break;
    }
    app.innerHTML=header()+`<main class="screen" id="main">${page}</main>`+nav();syncListen();
    if(focus){
      const target=document.getElementById(focus);
      // the revealed answer never moves the card: focus it for screen readers without scrolling
      if(focus==='answer')target?.focus({preventScroll:true});
      else target?.focus({preventScroll:false});
    }
  }
  /* A chosen photo never leaves the device: it is downscaled here, stored in the local
     cache, and there is no code anywhere that uploads it. The board carries names and frames. */
  function storePhoto(file){
    if(!file||!/^image\//.test(file.type)){status('photoError');return;}
    const reader=new FileReader();
    reader.onload=()=>{const img=new Image();
      img.onload=()=>{
        const side=Math.min(img.width,img.height), c=document.createElement('canvas');
        c.width=c.height=160;
        const g=c.getContext('2d');
        g.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,160,160);
        const data=c.toDataURL('image/jpeg',0.82);
        const cache=model.shop();
        model.saveShop({...cache,photo:data,avatar:'photo'});
        render(); status('frameInUse');
      };
      img.onerror=()=>status('photoError');
      img.src=String(reader.result);};
    reader.onerror=()=>status('photoError');
    reader.readAsDataURL(file);
  }
  async function equipItem(kind,id){
    const cache=model.shop();
    model.saveShop(kind==='avatar'?{...cache,avatar:id}:{...cache,equipped:id});
    render(); status(kind==='avatar'?'avatarInUse':'frameInUse');
    try{ await fetch('/api/equip',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+window.LemmaAuth.token()},body:JSON.stringify({kind,id})}); }
    catch(_){ /* the local choice stands; the server catches up on the next sync */ }
  }
  async function buyItem(kind,id){
    if(!connected()){ status('needPi'); render(); return; }
    try{
      const r=await fetch('/api/buy',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+window.LemmaAuth.token()},body:JSON.stringify({kind,id})});
      const data=await r.json().catch(()=>({}));
      if(!r.ok) throw Error(data.error||'buy failed');
      const cache=model.shop(), owned=new Set(cache.owned||['rule']), avatars=new Set(cache.avatarsOwned||[]);
      if(kind==='avatar'){ avatars.add(id); model.saveShop({...cache,balance:Number(data.balance)||0,avatarsOwned:[...avatars],avatar:id}); }
      else { owned.add(id); model.saveShop({...cache,balance:Number(data.balance)||0,owned:[...owned],equipped:id}); }
      render(); status(kind==='avatar'?'avatarKept':'frameKept');
    }catch(e){ status('buyError'); render(); }
  }
  app.addEventListener('change',e=>{
    if(e.target&&e.target.id==='photo-input'){ storePhoto(e.target.files&&e.target.files[0]); e.target.value=''; }
  });
  app.addEventListener('click',async e=>{
    const b=e.target.closest('button[data-act]');if(!b||!state)return;
    const act=b.dataset.act;
    switch(act){
      case 'go':move(b.dataset.route);break;
      case 'openReview':case 'openSaved':openCard(byId.get(b.dataset.id),act==='openReview'?'review':'saved');break;
      case 'next':{const next=nextTarget();if(next)openCard(next.q,next.mode);break;}
      case 'choose':selected=+b.dataset.i;app.querySelectorAll('[data-act="choose"]').forEach((option,i)=>{option.dataset.state=i===selected?'picked':'';option.setAttribute('aria-pressed',String(i===selected));});app.querySelector('[data-act="check"]').disabled=false;break;
      case 'check':if(selected!==null)reveal(selected===current.q.question.correct);break;
      case 'reveal':reveal();break;
      case 'knew':{
        if(current.mode==='today'&&current.day!==today()){checkDay();break;}
        const {q,mode,day}=current;result.right=true;
        if(mode==='today'&&state.daily[day]){state.daily[day].correct=true;state.daily[day].display=true;state.daily[day].pendingRecall=false;}
        if(mode==='today' && state.reviews[q.id]?.anchor===today() && state.reviews[q.id]?.stage===0)delete state.reviews[q.id];
        if(mode==='review'&&result.prior){state.reviews[q.id]=result.prior;updateReview(q.id,true,mode,today());}
        if(!state.understood.includes(q.id))state.understood.push(q.id);save();render('answer');break;}
      case 'again':result.right=false;if(current.mode==='today'&&state.daily[current.day]){state.daily[current.day].display=false;state.daily[current.day].pendingRecall=false;save();}render('answer');break;
      case 'save':{const id=current.q.id,i=state.saved.indexOf(id);if(i<0)state.saved.unshift(id);else state.saved.splice(i,1);save();b.setAttribute('aria-pressed',String(i<0));b.querySelector('span').innerHTML=t(i<0?'savedOn':'save');status(storageOkay?(i<0?'savedOn':'removed'):'storage');break;}
      case 'listen':if(reading)stopAudio();else playCard();break;
      case 'languages':if(route!=='languages'){previous=route;stopAudio(false);route='languages';render('page-title');window.scrollTo(0,0);}break;
      case 'setTheme':state.theme=b.dataset.theme;save();applyTheme();app.querySelectorAll('[data-act="setTheme"]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.theme===state.theme)));break;
      case 'voices':if(route!=='voices'){previous=route;stopAudio(false);route='voices';render('page-title');window.scrollTo(0,0);}break;
      case 'setVoice':state.voice=b.dataset.voice||null;save();stopAudio();render();break;
      case 'setLang':if(locale[b.dataset.lang]){
        state.lang=b.dataset.lang;save();
        await loadTranslations(state.lang);
        cards=merged();byId=new Map(cards.map(c=>[c.id,c]));
        // the open card is a copy: take the freshly merged one, or the old language stays on screen
        if(current&&current.q&&byId.has(current.q.id)) current={...current,q:byId.get(current.q.id)};
        route=previous;render();window.scrollTo(0,0);}break;
      case 'back':route=previous;render();break;
      case 'print':window.print();break;
      case 'share':try{const share={title:'Lemma',text:`Lemma · ${locale[state.lang].tagline}`,url:new URL('./',location.href).href};if(navigator.share)await navigator.share(share);else{await navigator.clipboard.writeText(`${share.text}\n${share.url}`);status('copied');}}catch(err){if(err.name!=='AbortError')status('shareError');}break;
      case 'connect':if(!pendingPi){pendingPi=true;b.disabled=true;try{await model.connectPi();}catch(_){status('piError');}finally{pendingPi=false;render();}}break;
      case 'disconnect':model.disconnect();render();break;
      case 'frame':{const id=b.dataset.frame,s=shopState();
        if(s.owned.has(id)){ equipItem('frame',id); }
        else if(s.balance<priceOf('frame',id)){ shopPending=null; render(); status('notEnough'); }
        else { shopPending={kind:'frame',id}; render(); }
        break;}
      case 'avatar':{const id=b.dataset.avatar,s=shopState();
        if(s.avatarsOwned.has(id)){ equipItem('avatar',id); }
        else if(s.balance<priceOf('avatar',id)){ shopPending=null; render(); status('notEnough'); }
        else { shopPending={kind:'avatar',id}; render(); }
        break;}
      case 'initials':{const c=model.shop();model.saveShop({...c,avatar:null});render();break;}
      case 'photo':document.getElementById('photo-input')?.click();break;
      case 'photoWear':{const c=model.shop();model.saveShop({...c,avatar:'photo'});render();status('frameInUse');break;}
      case 'photoRemove':{const c=model.shop();model.saveShop({...c,avatar:c.avatar==='photo'?null:c.avatar,photo:null});render();break;}
      case 'buyYes':{const p=shopPending;shopPending=null;if(p)buyItem(p.kind,p.id);break;}
      case 'buyNo':shopPending=null;render();break;
    }
  });
  themeMedia.addEventListener('change',()=>{if(themeMode()==='auto')applyTheme();});
  loadManifest().then(()=>{if(route==='voices'||route==='profile')render();});
  let activeDay=today();
  function checkDay(){const k=today();if(state&&k!==activeDay){activeDay=k;restDay();if(route==='today')move('today');else if(route!=='card')render();}}
  window.addEventListener('focus',checkDay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});setInterval(checkDay,30_000);
  /* Per-language card files. A card appears in another language only when it is complete:
     headline, body, why, the question and its answer, the same number of options, and the
     quotation if the English card has one. A half-translated card would be the same mismatch
     the interface used to have, so a partial card stays English until it is finished. */
  let base=[], translations={lang:'en',cards:{}};
  const complete=(c,tr)=>{
    if(!tr) return false;
    if(!['headline','body','why'].every(k=>typeof tr[k]==='string'&&tr[k].trim())) return false;
    if(!tr.question||!tr.question.prompt||!tr.question.answer) return false;
    const want=(c.question.options||[]).length;
    if(want&&(!Array.isArray(tr.question.options)||tr.question.options.length!==want)) return false;
    if(c.quote&&!(typeof tr.quote==='string'&&tr.quote.trim())) return false;
    return true;
  };
  const mergeCard=(c,tr)=>{
    if(!complete(c,tr)) return c;
    const out={...c,question:{...c.question}};
    out.headline=tr.headline;out.body=tr.body;out.why=tr.why;
    out.question.prompt=tr.question.prompt;out.question.answer=tr.question.answer;
    if(wantOpts(c)) out.question.options=tr.question.options.slice();
    if(tr.question.explanation) out.question.explanation=tr.question.explanation;
    if(tr.quote){out.quote=tr.quote;out.quoteCredit=tr.credit||true;
      if(c.quote) out.alternate={quote:c.quote,citation:c.citation,lang:'en'};}
    out.textLang=translations.lang;
    return out;
  };
  const wantOpts=c=>(c.question.options||[]).length>0;
  const merged=()=>base.map(c=>mergeCard(c,translations.cards[c.id]));
  async function loadTranslations(lang){
    translations={lang,cards:{}};
    if(!lang||lang==='en') return translations;
    try{
      const r=await fetch('./cards.'+lang+'.json',{cache:'no-cache'});
      if(!r.ok) return translations;
      const d=await r.json();
      translations={lang,cards:(d&&d.cards)||{}};
    }catch(_){}
    return translations;
  }

  fetch('./cards.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Cannot load cards');return r.json();}).then(async data=>{
    if(data.schema!==1||!data.cards?.length)throw Error('Cannot load cards');
    base=data.cards;
    await loadTranslations(model.preferredLanguage());
    cards=merged();byId=new Map(cards.map(card=>[card.id,card]));
    const aliases=Object.fromEntries(cards.flatMap(c=>[c.id,...(c.legacy_ids||[])].map(id=>[id,c.id])));
    state=model.load(aliases);if(!Object.hasOwn(locale,state.lang))state.lang='en';applyTheme();
    if(!state.start)state.start=today();restDay();move('today');
    if('serviceWorker'in navigator){
      const hadController=!!navigator.serviceWorker.controller;let reloaded=false;
      navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hadController||reloaded)return;reloaded=true;if(!reading)location.reload();});
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
    }
  }).catch(err=>{const lang=uiLanguage();document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';app.innerHTML=`<main class="screen"><h1>Lemma</h1><p>${t('loadError')}</p><button id="reload" class="btn">${t('reload')}</button></main>`;app.querySelector('#reload').addEventListener('click',()=>location.reload());});
})();
