/* Lemma, one idea a day. Static shell, data-driven cards, no build step. */
(() => {
  'use strict';
  const model = window.LemmaProgress, locale = window.LEMMA_LOCALES;
  const app = document.querySelector('#app');
  const days = [1,3,7], routes = ['today','review','profile'];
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
  let statusTimer, storageOkay=true, audioFailed=false;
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
  const dateLabel=(k,options)=>new Intl.DateTimeFormat(uiLanguage(),options).format(asDate(k));
  const dateShort=k=>dateLabel(k,{weekday:'long',month:'short',day:'numeric'});
  const save=()=>storageOkay=model.persist(state);
  const status=(key)=>{const box=document.querySelector('#toast');if(!box)return;clearTimeout(statusTimer);box.innerHTML=t(key);box.classList.add('show');statusTimer=setTimeout(()=>box.classList.remove('show'),3600);};
  const svg=key=>icon[key]||'';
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
  function stopAudio(refresh=true){audioToken++;reading=false;if('speechSynthesis'in window)speechSynthesis.cancel();if(refresh)syncListen();}
  // Male voices worth having, best first: Apple, then Google (Android and Chrome), then Windows.
  const MALE_VOICES=['daniel','arthur','alex','aaron','fred','gordon','oliver','rishi','google uk english male','google us english','microsoft guy','microsoft david'];
  // Named voices that are known to be female, so the fallback never settles on one while anything else exists.
  const FEMALE_VOICES=['samantha','susan','karen','moira','tessa','fiona','victoria','serena','allison','ava','zira','kate','stephanie','emma','google uk english female','google us english female','google australian english female'];
  function allVoices(){if(!('speechSynthesis'in window))return [];try{return Array.from(speechSynthesis.getVoices()||[])}catch(_){return []}}
  const voiceEngine=()=>'speechSynthesis'in window&&!!window.SpeechSynthesisUtterance;
  let voiceCount=-1;
  // Android Chrome reports an empty list until its engine answers, and only then fires voiceschanged,
  // so the list is refreshed on mount, on the event, on a first tap, and while a check is running.
  function syncVoices(){
    const n=allVoices().length,changed=n!==voiceCount;voiceCount=n;
    if(changed&&(route==='voices'||route==='profile'))render();
    return n;
  }
  const voiceId=v=>v?String(v.voiceURI||v.name||''):'';
  function pickVoice(){
    const voices=allVoices();if(!voices.length)return null;
    if(state?.voice){const want=state.voice;const hit=voices.find(v=>voiceId(v)===want)||voices.find(v=>v.name===want);if(hit)return hit;}
    const nameOf=v=>String(v.name||'').trim().toLowerCase();
    for(const want of MALE_VOICES){
      const hit=voices.find(v=>nameOf(v)===want)||voices.find(v=>nameOf(v).startsWith(want));
      if(hit)return hit;
    }
    const english=voices.filter(v=>/^en([-_]|$)/i.test(String(v.lang||'').replace('_','-')));
    // Any voice that names itself male (Samsung, Pico and other engines do this), then anything not known to be female.
    const anyMale=english.find(v=>/male/i.test(v.name||'')&&!/female/i.test(v.name||''));
    if(anyMale)return anyMale;
    const notFemale=english.filter(v=>!FEMALE_VOICES.some(f=>nameOf(v).includes(f)));
    return notFemale.find(v=>/^en-GB/i.test(String(v.lang||'').replace('_','-')))
      ||notFemale.find(v=>v.localService)||notFemale[0]
      ||english.find(v=>v.localService)||english[0]||null;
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
    if(note){note.hidden=!audioFailed;if(audioFailed)note.innerHTML=t('audioError');}
  }
  // iOS Safari only lets speech start from inside the tap, and its voice list can arrive later,
  // so the first utterance is spoken synchronously and a missing voice is reported in plain words.
  function speakCard(token) {
    if(token!==audioToken || !current)return;
    const synth=window.speechSynthesis;
    if(!synth || !window.SpeechSynthesisUtterance){audioFailed=true;reading=false;syncListen();return;}
    const q=current.q;
    const segments=[['headline',q.headline],['idea',q.body],['why',q.why],['words',q.quote],['question',q.question.prompt]].filter(([,v])=>v);
    let i=0, started=false;
    const watchdog=setTimeout(()=>{
      if(token!==audioToken||started)return;
      let busy=false;try{busy=synth.speaking||synth.pending}catch(_){}
      if(!busy){audioFailed=true;stopAudio();}
    },3000);
    const speak=()=>{
      if(token!==audioToken)return;
      if(i===segments.length){
        clearTimeout(watchdog);
        const next=nextTarget();
        if(next){openCard(next.q,next.mode,null,true);window.scrollTo(0,0);speakCard(token);}
        else{reading=false;syncListen();status('audioDone');}
        return;
      }
      const [section,text]=segments[i++], utterance=new SpeechSynthesisUtterance(text);
      utterance.rate=0.92;
      utterance.pitch=0.9;
      const voice=pickVoice();
      if(voice){utterance.voice=voice;utterance.lang=voice.lang;}else{utterance.lang='en-US';}
      const sectionEl=app.querySelector(`[data-audio="${section}"]`);
      utterance.onstart=()=>{if(token!==audioToken)return;started=true;clearTimeout(watchdog);audioFailed=false;app.querySelector('.reading')?.classList.remove('reading');sectionEl?.classList.add('reading');};
      utterance.onend=()=>{sectionEl?.classList.remove('reading');speak();};
      utterance.onerror=event=>{if(token!==audioToken)return;sectionEl?.classList.remove('reading');if(/interrupt|cancel/i.test(event?.error||''))return;audioFailed=true;clearTimeout(watchdog);stopAudio();};
      synth.speak(utterance);
    };speak();
  }
  const btn=(key,act,extra='',className='btn ghost')=>`<button class="${className}" data-act="${act}" ${extra}>${t(key)}</button>`;
  const label=(key)=>`<span class="label">${t(key)}</span>`;
  const title=key=>`<h1 id="page-title" tabindex="-1">${t(key)}</h1>`;
  const cite=c=>[c.author,c.work,c.translator?(locale[uiLanguage()]?.translator||locale.en.translator)+' '+c.translator+(c.year?` (${c.year})`:''):c.year,c.locator].filter(Boolean).join(' · ');
  const entry=(id,action,sub)=>{const q=byId.get(id);return `<button class="entry" data-act="${action}" data-id="${esc(id)}"><span lang="en" dir="ltr">${esc(q.headline)}</span>${sub?`<small>${sub}</small>`:''}<span class="entry-arrow" aria-hidden="true">›</span></button>`;};
  function header(){return `<header class="topbar"><button class="brand" data-act="go" data-route="today">${svg('mark')}<span class="brand-name">Lemma</span></button><button class="pill" data-act="languages" aria-label="${t('language')}">${svg('language')}<span>${esc(state.lang.toUpperCase())}</span></button></header>`;}
  function nav(){return `<nav class="nav" aria-label="${t('navigation')}"><div class="nav-inner">${routes.map(r=>`<button data-act="go" data-route="${r}" ${route===r||(route==='card'&&current.mode===r)?'aria-current="page"':''}>${svg(r)}<span>${t(r)}${r==='review'&&due().length?` (${n(due().length)})`:''}</span></button>`).join('')}</div></nav>`;}
  function footer(){const count=streak(),key=count===1?'streakOne':'streakCount';return `<div class="card-foot"><span>${t(key,{n:n(count)})}</span><button data-act="go" data-route="review">${t('dueCount',{n:n(due().length)})}</button></div>`;}
  const nextScheduled=()=>Object.entries(state.reviews).filter(([id,r])=>byId.has(id)&&r.due>today()).map(([,r])=>r.due).sort()[0];
  const finishedAll=()=>cards.every(q=>state.understood.includes(q.id));
  function finishNote(){return `<aside class="finish-note"><strong>${t('doneToday')}</strong><p>${t('tomorrow',{date:dateShort(shift(today(),1))})}</p></aside>`;}
  function quoteBox(q){return `<figure class="quote-block" data-audio="words"><figcaption>${label(q.quote?'words':'source')}</figcaption>${q.quote?`<blockquote lang="en" dir="ltr">${esc(q.quote)}</blockquote>`:`<p class="paraphrase">${t('paraphrase')}</p>`}<cite class="src">${esc(cite(q.citation))}</cite></figure>`;}
  function renderCard() {
    const {q,mode,day}=current,text=q.question,saved=state.saved.includes(q.id),next=nextTarget();
    const tag=mode==='today'?t('today'):t(mode);
    return `<div class="eyebrow"><span>${tag}</span><span class="dot"></span><span>${mode==='today'?esc(dateLabel(day,{month:'short',day:'numeric'})):t('cardNumber',{n:n(cards.indexOf(q)+1)})}</span></div>
      ${state.lang!=='en'?`<p class="fallback">${t('fallback')}</p>`:''}
      ${mode==='today'&&finishedAll()?`<p class="note completed-bank">${t('allDone')}</p>`:''}
      <article class="daily-card" data-card="${esc(q.id)}">
      <h1 id="page-title" tabindex="-1" data-audio="headline" lang="en" dir="ltr">${esc(q.headline)}</h1>
      <p class="premise" data-audio="idea" lang="en" dir="ltr">${esc(q.body)}</p>
      <div class="why" data-audio="why">${label('why')}<p lang="en" dir="ltr">${esc(q.why)}</p></div>
      ${quoteBox(q)}
      ${q.alternate?`<details class="edition"><summary>${t('alternate')}</summary><blockquote lang="en" dir="ltr">${esc(q.alternate.quote)}</blockquote><cite>${esc(cite(q.alternate.citation))}</cite></details>`:''}
      <div class="tools"><button class="pill" data-act="listen" aria-pressed="false" aria-describedby="voice-note">${svg('audio')}<span>${t('listen')}</span></button><button class="pill" data-act="save" aria-pressed="${saved}">${svg('save')}<span>${t(saved?'savedOn':'save')}</span></button></div><p class="voice-note" id="voice-note" aria-live="polite" hidden>${t('audioError')}</p>
      <section class="recall" data-audio="question"><h2>${t('question')}</h2><p lang="en" dir="ltr">${esc(text.prompt)}</p>
      ${!result&&text.options?`<div class="options">${text.options.map((s,i)=>`<button class="option" data-act="choose" data-i="${i}" aria-pressed="${selected===i}" data-state="${selected===i?'picked':''}" lang="en" dir="ltr"><span class="key">${'ABCD'[i]}</span><span>${esc(s)}</span></button>`).join('')}</div>`:''}
      ${result?`<div class="answer" id="answer" tabindex="-1"><span class="label">${t(result.right===null?'answer':result.right?'right':'notQuite')}</span><p lang="en" dir="ltr">${esc(text.answer)}</p>${text.explanation&&text.explanation!==q.body?`<p lang="en" dir="ltr">${esc(text.explanation)}</p>`:''}</div>`:
        `<div class="actions">${text.options?btn('check','check',selected===null?'disabled':'','btn'):''}${btn('reveal','reveal','',text.options?'btn ghost':'btn')}</div>`}
      ${result&&!text.options&&result.right===null&&result.canRate&&['today','review'].includes(mode)?`<div class="actions assess">${btn('knew','knew')}${btn('again','again')}</div>`:''}
      </section></article>
      ${mode==='today'&&result?finishNote():''}${next?`<div class="actions next">${btn('next','next')}</div>`:''}${footer()}`;
  }
  function renderReview(){const items=due(), upcoming=nextScheduled();return `${title('review')}<p class="sub">${t('reviewHelp')}</p>${items.length?items.map(([id,r])=>entry(id,'openReview',esc(dateLabel(r.due,{month:'short',day:'numeric'})))).join(''):`<p class="note">${t('noReview')}${upcoming?`<br><strong>${t('nextReview',{date:dateShort(upcoming)})}</strong>`:''}</p>`}`;}
  function weekly(){const k=today(),span=Math.min(7,Math.max(1,diff(k,state.start)+1));return Array.from({length:span},(_,i)=>{const date=shift(k,-span+i+1);return {date,q:cardFor(date)};});}
  const appearance=()=>`<section class="setting"><span class="label">${t('appearance')}</span><div class="seg" role="group" aria-label="${t('appearance')}">${['auto','light','dark'].map(v=>`<button data-act="setTheme" data-theme="${v}" aria-pressed="${themeMode()===v}">${t(v)}</button>`).join('')}</div></section>`;
  function renderProfile(){const identity=model.identity();return `${title('profile')}${appearance()}<p class="sub">${t('device')}</p><div class="stats"><div class="tile"><span>${t('streak')}</span><strong>${n(streak())}</strong></div><div class="tile"><span>${t('best')}</span><strong>${n(state.best)}</strong></div><div class="tile"><span>${t('understood')}</span><strong>${n(state.understood.length)} <small>/ ${n(cards.length)}</small></strong></div><div class="tile"><span>${t('review')}</span><strong>${n(due().length)}</strong></div></div>
    ${state.rests.includes(shift(today(),-1))?`<p class="note">${t('rest')}</p>`:''}<div class="profileLinks">${btn('saved','go','data-route="saved"')}${model.entitlements().archive?btn('week','go','data-route="week"'):''}${btn('voice','voices')}${btn('about','go','data-route="about"')}</div>
    ${model.insidePi()?`<section class="pi"><p>${t(identity.provider==='pi-preview'?'piConnected':'piHelp',{name:identity.name||''})}</p>${btn(identity.provider==='pi-preview'?'piDisconnect':'piConnect',identity.provider==='pi-preview'?'disconnect':'connect',pendingPi?'disabled':'')}</section>`:''}`;}
  function render(){const focus=arguments[0];if(!state)return;document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==='ar'?'rtl':'ltr';
    let page='';switch(route){
      case 'today':case 'card':page=renderCard();break;
      case 'profile':page=renderProfile();break;
      case 'review':page=renderReview();break;
      case 'saved':page=`${title('saved')}<p class="sub">${t('device')}</p>${listIds('saved').length?listIds('saved').map(id=>entry(id,'openSaved')).join(''):`<p class="note">${t('nothingSaved')}</p>`}`;break;
      case 'week':page=`${title('week')}<p class="sub">${t('weekHelp')}</p><div class="actions">${btn('print','print')}</div><ol class="weekly">${weekly().map(({q,date})=>`<li><small>${esc(dateLabel(date,{month:'short',day:'numeric'}))}</small><h2 lang="en" dir="ltr">${esc(q.headline)}</h2><p lang="en" dir="ltr">${esc(q.body)}</p><cite>${esc(cite(q.citation))}</cite></li>`).join('')}</ol>`;break;
      case 'about':page=`${title('about')}<p class="sub">${t('tagline')}</p><p>${t('aboutText')}</p><p>${t('device')}</p>${btn('share','share')}`;break;
      case 'voices':{const voices=allVoices(),engine=voiceEngine();
        const list=voices.length?`<div class="voice-list">${[`<button class="entry" data-act="setVoice" data-voice="" aria-pressed="${!state.voice}"><span>${t('voiceAuto')}</span><span class="entry-arrow" aria-hidden="true">›</span></button>`,...voices.map(v=>`<button class="entry" data-act="setVoice" data-voice="${esc(voiceId(v))}" aria-pressed="${state.voice===voiceId(v)}"><span lang="en" dir="ltr">${esc(v.name)}</span><small>${esc(v.lang)}</small><span class="entry-arrow" aria-hidden="true">›</span></button>`)].join('')}</div>`
          :`<p class="note">${t(engine?'voiceEmpty':'voiceNoEngine')}</p>${engine?`<div class="actions">${btn('voiceRetry','checkVoices')}</div>`:''}`;
        page=`${title('voice')}<p class="sub">${t('voiceHelp')}</p>${list}${btn('back','back')}`;}break;
      case 'languages':page=`${title('language')}<p class="sub">${t('fallback')}</p><div class="lang-grid">${Object.entries(locale).map(([code,L])=>`<button data-act="setLang" data-lang="${esc(code)}" lang="${esc(code)}" ${code===state.lang?'aria-pressed="true"':'aria-pressed="false"'}>${esc(L.name)}<em>${esc(code)}</em></button>`).join('')}</div>${btn('back','back')}`;break;
    }
    app.innerHTML=header()+`<main class="screen" id="main">${page}</main>`+nav();syncListen();
    if(focus){
      const target=document.getElementById(focus);
      if(focus==='answer'){
        // keep the question in view: focus without scrolling, then bring the recall block to the top
        target?.focus({preventScroll:true});
        const recall=document.querySelector('.recall');
        if(recall){const top=recall.getBoundingClientRect().top+window.scrollY-10;window.scrollTo({top:Math.max(0,top)});}
      } else target?.focus({preventScroll:false});
    }
  }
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
      case 'listen':if(reading){stopAudio();app.querySelector('.reading')?.classList.remove('reading');}else{audioFailed=false;reading=true;syncListen();speakCard(++audioToken);}break;
      case 'languages':if(route!=='languages'){previous=route;stopAudio(false);route='languages';render('page-title');window.scrollTo(0,0);}break;
      case 'setTheme':state.theme=b.dataset.theme;save();applyTheme();app.querySelectorAll('[data-act="setTheme"]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.theme===state.theme)));break;
      case 'voices':if(route!=='voices'){previous=route;stopAudio(false);route='voices';render('page-title');window.scrollTo(0,0);}break;
      case 'setVoice':state.voice=b.dataset.voice||null;save();render();break;
      case 'checkVoices':{if(voiceEngine()){try{speechSynthesis.speak(new SpeechSynthesisUtterance(' '))}catch(_){}}
        syncVoices();render();
        let tries=0;
        const poll=setInterval(()=>{tries++;const n=syncVoices();if(n||tries>8)clearInterval(poll);},400);
        break;}
      case 'setLang':if(locale[b.dataset.lang]){state.lang=b.dataset.lang;save();route=previous;render();window.scrollTo(0,0);}break;
      case 'back':route=previous;render();break;
      case 'print':window.print();break;
      case 'share':try{const share={title:'Lemma',text:`Lemma · ${locale[state.lang].tagline}`,url:new URL('./',location.href).href};if(navigator.share)await navigator.share(share);else{await navigator.clipboard.writeText(`${share.text}\n${share.url}`);status('copied');}}catch(err){if(err.name!=='AbortError')status('shareError');}break;
      case 'connect':if(!pendingPi){pendingPi=true;b.disabled=true;try{await model.connectPi();}catch(_){status('piError');}finally{pendingPi=false;render();}}break;
      case 'disconnect':model.disconnect();render();break;
    }
  });
  themeMedia.addEventListener('change',()=>{if(themeMode()==='auto')applyTheme();});
  if('speechSynthesis'in window&&speechSynthesis.addEventListener)speechSynthesis.addEventListener('voiceschanged',()=>{syncVoices();if(route==='voices')render();});
  if(voiceEngine()){
    [400,1500,4000].forEach(ms=>setTimeout(syncVoices,ms));
    const firstGesture=()=>{syncVoices();};
    ['pointerdown','touchstart','keydown'].forEach(t=>document.addEventListener(t,firstGesture,{once:true,capture:true}));
  }
  let activeDay=today();
  function checkDay(){const k=today();if(state&&k!==activeDay){activeDay=k;restDay();if(route==='today')move('today');else if(route!=='card')render();}}
  window.addEventListener('focus',checkDay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});setInterval(checkDay,30_000);
  fetch('./cards.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Cannot load cards');return r.json();}).then(data=>{
    if(data.schema!==1||!data.cards?.length)throw Error('Cannot load cards');
    cards=data.cards;byId=new Map(cards.map(card=>[card.id,card]));
    const aliases=Object.fromEntries(cards.flatMap(c=>[c.id,...(c.legacy_ids||[])].map(id=>[id,c.id])));
    state=model.load(aliases);if(!Object.hasOwn(locale,state.lang))state.lang='en';applyTheme();
    if(!state.start)state.start=today();restDay();move('today');
    if('serviceWorker'in navigator){
      const hadController=!!navigator.serviceWorker.controller;let reloaded=false;
      navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hadController||reloaded)return;reloaded=true;if(!reading)location.reload();});
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
    }
  }).catch(()=>{const lang=uiLanguage();document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';app.innerHTML=`<main class="screen"><h1>Lemma</h1><p>${t('loadError')}</p><button id="reload" class="btn">${t('reload')}</button></main>`;app.querySelector('#reload').addEventListener('click',()=>location.reload());});
})();
