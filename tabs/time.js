/* World time tab: live clocks for any country or city, as cards or a timeline. Search by country, city, zone name, abbreviation or UTC offset. Click a clock's time to set it. */
(()=>{
  const p=$('#p-time');
  p.innerHTML=`<div class="tool">
    <div class="tm-bar">
      <div class="tm-search"><input id="tm-add" type="text" autocomplete="off" spellcheck="false"><div class="tm-pop hide" id="tm-pop"></div></div>
      <div class="seg" id="tm-mode"><button data-m="live" title="Clocks tick with the current time"><i class="tm-dot"></i>Live</button><button data-m="fix" title="Freeze the clocks. Setting a time or using the slider also freezes them">Fixed</button></div>
      <button id="tm-now" title="Back to the current time">Now</button>
      <label class="tm-scrub" title="Slide to see every clock at another time, up to 24 hours either way. This freezes the clocks."><span class="note">Shift</span><input type="range" id="tm-shift" min="-96" max="96" step="1" value="0"><span id="tm-shiftl">now</span></label>
    </div>
    <div class="tm-bar2">
      <div class="seg" id="tm-view"><button data-v="cards">Cards</button><button data-v="tl">Timeline</button></div>
      <div class="seg" id="tm-fmt"><button data-f="24">24h</button><button data-f="12">12h</button></div>
      <div class="seg" id="tm-sort"><button data-s="added" title="Your order, newest last">Added</button><button data-s="time" title="West to east by UTC offset">By offset</button></div>
      <span class="sp"></span>
      <button id="tm-reset" title="Go back to the default list of zones">Reset list</button>
      <button id="tm-epoch" title="Open this moment in the Epoch tab">Open in Epoch</button>
      <button id="tm-copy" title="Copy one line per clock, handy for chat">Copy summary</button>
    </div>
    <div class="msg" id="tm-msg"></div>
    <div id="tm-body"></div>
    <div class="tm-legend hide" id="tm-legend"><span><i style="background:color-mix(in srgb,var(--str) 38%,transparent)"></i>09:00 to 18:00</span><span><i style="background:color-mix(in srgb,var(--bool) 32%,transparent)"></i>07:00 to 09:00, 18:00 to 22:00</span><span><i style="background:var(--panel)"></i>Night</span><span><i style="background:color-mix(in srgb,var(--key) 28%,transparent)"></i>Midnight, shows the weekday</span><span><i style="outline:2px solid var(--acc);outline-offset:-2px"></i>The hour shown</span></div>
  </div>`;

  const pad=TZ.pad;
  const body=$('#tm-body'),msg=$('#tm-msg'),addIn=$('#tm-add'),pop=$('#tm-pop'),shift=$('#tm-shift'),shiftL=$('#tm-shiftl'),legend=$('#tm-legend');
  const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const ICON={dawn:'🌅',day:'☀️',dusk:'🌇',night:'🌙'};
  const DEFAULT=['UTC','America/Los_Angeles','America/New_York','Europe/London','Asia/Dubai','Asia/Singapore','Asia/Tokyo','Australia/Sydney'];
  const POPULAR=['America/New_York','America/Los_Angeles','America/Chicago','America/Toronto','Europe/London','Europe/Paris','Europe/Berlin','Asia/Dubai','Asia/Kolkata','Asia/Singapore','Asia/Tokyo','Australia/Sydney','Pacific/Auckland'];
  // Abbreviations are ambiguous (IST could be India, Ireland or Israel), so each one points at the most common zone.
  const ALIAS={utc:'UTC',gmt:'UTC',z:'UTC',ist:'Asia/Kolkata',pst:'America/Los_Angeles',pdt:'America/Los_Angeles',pt:'America/Los_Angeles',
    est:'America/New_York',edt:'America/New_York',et:'America/New_York',cst:'America/Chicago',cdt:'America/Chicago',ct:'America/Chicago',
    mst:'America/Denver',mdt:'America/Denver',mt:'America/Denver',akst:'America/Anchorage',hst:'Pacific/Honolulu',
    cet:'Europe/Paris',cest:'Europe/Paris',eet:'Europe/Athens',eest:'Europe/Athens',bst:'Europe/London',msk:'Europe/Moscow',
    jst:'Asia/Tokyo',kst:'Asia/Seoul',sgt:'Asia/Singapore',hkt:'Asia/Hong_Kong',pkt:'Asia/Karachi',gst:'Asia/Dubai',
    aest:'Australia/Sydney',aedt:'Australia/Sydney',acst:'Australia/Adelaide',awst:'Australia/Perth',nzst:'Pacific/Auckland',nzdt:'Pacific/Auckland',
    sast:'Africa/Johannesburg',cat:'Africa/Maputo',eat:'Africa/Nairobi',wat:'Africa/Lagos',brt:'America/Sao_Paulo'};
  // Other names people type for a country.
  const ALT={us:'usa america',gb:'uk england britain scotland wales',ae:'uae emirates',nl:'holland',mm:'burma',ci:'ivory',cz:'czech',
    kr:'korea',ru:'russia',vn:'vietnam',tr:'turkey turkiye',in:'bharat',cd:'drc',sz:'swaziland',mk:'macedonia',rs:'kosovo'};
  // Retired country codes (East Germany, USSR, Yugoslavia and so on) that the browser's data still carries. They would take zones from the real countries.
  const OBSOLETE=['AN','BU','CS','CT','DD','DY','FQ','FX','HV','JT','MI','NH','NQ','NT','PC','PU','PZ','RH','SU','TP','UK','VD','WK','YD','YU','ZR'];
  // Old zone names some browsers still report.
  const RENAME={Calcutta:'Kolkata',Katmandu:'Kathmandu',Saigon:'Ho Chi Minh City',Rangoon:'Yangon',Kiev:'Kyiv',Macao:'Macau',Thimbu:'Thimphu',
    'Ujung Pandang':'Makassar',Dacca:'Dhaka','Ulan Bator':'Ulaanbaatar',Faeroe:'Faroe',Godthab:'Nuuk',Istanbul:'Istanbul'};

  const store={get(k,d){try{const v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
  const cityOf=id=>{const s=id.split('/').pop().replace(/_/g,' ');return RENAME[s]||s};
  const flagOf=cc=>String.fromCodePoint(0x1F1E6+cc.charCodeAt(0)-65,0x1F1E6+cc.charCodeAt(1)-65);
  const hm=min=>{const a=Math.abs(min);return a<60?a+'m':Math.floor(a/60)+'h'+(a%60?' '+a%60+'m':'')};
  const span=min=>Math.abs(min)>=2880?Math.round(Math.abs(min)/1440)+' days':hm(min);
  // For countries with several zones, the one people usually mean comes first. The rest keep the browser's order.
  const MAIN={US:'America/New_York',CA:'America/Toronto',BR:'America/Sao_Paulo',RU:'Europe/Moscow',AU:'Australia/Sydney',MX:'America/Mexico_City',
    AR:'America/Argentina/Buenos_Aires',CN:'Asia/Shanghai',ID:'Asia/Jakarta',KZ:'Asia/Almaty',CD:'Africa/Kinshasa',CL:'America/Santiago',ES:'Europe/Madrid',
    PT:'Europe/Lisbon',EC:'America/Guayaquil',NZ:'Pacific/Auckland',MN:'Asia/Ulaanbaatar',UA:'Europe/Kyiv',DE:'Europe/Berlin',MY:'Asia/Kuala_Lumpur',
    PG:'Pacific/Port_Moresby',FM:'Pacific/Pohnpei',KI:'Pacific/Tarawa',PF:'Pacific/Tahiti',GL:'America/Nuuk',AQ:'Antarctica/McMurdo',UM:'Pacific/Wake',
    FR:'Europe/Paris',GB:'Europe/London',NL:'Europe/Amsterdam',IN:'Asia/Kolkata',SJ:'Arctic/Longyearbyen'};
  const dayWord=n=>n===1?'Tomorrow':n===-1?'Yesterday':(n>0?'+':'')+n+' days';

  // ---- Zone directory: every country with its zones, from the browser's own data ----
  const ENTRIES=[],BYCANON={};
  let HAS_REGIONS=false;
  (()=>{
    let dn;
    try{dn=new Intl.DisplayNames(['en'],{type:'region'})}catch(e){}
    const put=(id,cc,country,main)=>{
      const c=TZ.canon(id);
      if(BYCANON[c]||!TZ.valid(id))return;
      const city=cityOf(id);
      const e={id,cc,country,city,main:main?1:0,alt:(ALT[cc.toLowerCase()]||'').split(' '),flag:cc?flagOf(cc):'🌐',hay:[city,country,id.replace(/[_/]/g,' '),ALT[cc.toLowerCase()]||''].join(' ').toLowerCase()};
      BYCANON[c]=e;ENTRIES.push(e);
    };
    put('UTC','','Coordinated Universal Time');
    for(let a=65;a<91;a++)for(let b=65;b<91;b++){
      const cc=String.fromCharCode(a,b);
      if(OBSOLETE.includes(cc))continue;
      let zs;
      try{const L=new Intl.Locale('und-'+cc);zs=L.getTimeZones?L.getTimeZones():L.timeZones}catch(e){}
      if(!zs||!zs.length)continue;
      HAS_REGIONS=true;
      let name=cc;try{name=(dn&&dn.of(cc))||cc}catch(e){}
      if(name===cc)continue;
      const main=MAIN[cc]?TZ.canon(MAIN[cc]):null;
      zs.forEach((z,i)=>put(z,cc,name,main?TZ.canon(z)===main:i===0));
    }
    if(!HAS_REGIONS){
      // This browser cannot map zones to countries, so fall back to its plain zone list.
      let all=[];try{all=Intl.supportedValuesOf('timeZone')}catch(e){}
      all.concat(DEFAULT,POPULAR).forEach(z=>put(z,'',''));
    }
  })();
  const infoOf=id=>BYCANON[TZ.canon(id)]||{id,cc:'',country:'',city:cityOf(id),flag:'🌐',hay:''};
  addIn.placeholder=HAS_REGIONS?'Search any country, city or zone: Japan, Lagos, PST, UTC+5:30':'Search a city or zone: Tokyo, America/Chicago, PST (country search needs Chrome or Safari)';

  // ---- State ----
  const cleanList=z=>{
    const seen=new Set([TZ.canon(TZ.local)]);
    return z.filter(x=>{
      if(typeof x!=='string'||!TZ.valid(x)||seen.has(TZ.canon(x)))return false;
      seen.add(TZ.canon(x));return true;
    });
  };
  let zones;
  try{zones=JSON.parse(store.get('bt-zones','null'))}catch(e){}
  zones=cleanList(Array.isArray(zones)?zones:DEFAULT);
  const save=()=>store.set('bt-zones',JSON.stringify(zones));

  let live=true,ref=Date.now(),items=[];
  let view=store.get('bt-view','cards')==='tl'?'tl':'cards';
  let h12=store.get('bt-fmt','24')==='12';
  let sort=store.get('bt-sort','added')==='time'?'time':'added';

  function setMsg(kind,text){msg.className='msg '+kind;msg.textContent=text}

  function setLive(v){
    live=v;
    p.querySelectorAll('#tm-mode button').forEach(b=>b.classList.toggle('on',(b.dataset.m==='live')===v));
    if(v){shift.value=0;shiftL.textContent='now'}
  }

  // After the time is set some other way (a clock edit, a handoff), show how far from now it is.
  function syncShift(){
    if(live)return;
    const d=Math.round((ref-Date.now())/60000);
    shift.value=Math.max(-96,Math.min(96,Math.round(d/15)));
    shiftL.textContent=Math.abs(d)<2?'now (frozen)':(d>0?'+':'-')+span(d)+' from now';
  }

  // ---- Clock cards and timeline rows ----
  const TICKS=Array.from({length:12},(_,i)=>`<line class="tk" x1="0" y1="-44" x2="0" y2="${i%3?-40:-37}" transform="rotate(${i*30})"/>`).join('');
  const CLOCK=`<svg class="tm-clock" viewBox="-50 -50 100 100" aria-hidden="true"><circle class="face" r="48"/>${TICKS}<line class="hh" y2="-24"/><line class="mh" y2="-35"/><line class="sh" y2="-40"/><circle class="pin" r="2.6"/></svg>`;
  const TIME=`<div class="tw tm-tw"><div class="tm-time" title="Click to set this clock's time"><span class="tm-hm"></span><span class="tm-sec"></span><span class="tm-ap"></span></div><input class="tm-edit hide" type="datetime-local" step="1"><div class="tm-date"></div></div>`;
  const CARD=`<div class="tm-top"><span class="tm-flag"></span><div class="tm-nm"><b class="tm-city"></b><span class="tm-sub"></span></div><span class="tm-badge">Home</span><button class="tm-x">×</button></div>
    <div class="tm-mid">${TIME}${CLOCK}</div>
    <div class="tm-meta"><span class="chip tm-off"></span><span class="chip warn tm-dst">DST</span><span class="tm-diff"></span><span class="tm-ph"></span></div>`;
  const ROW=`<div class="tm-nmcell"><span class="tm-flag"></span><div class="tm-nm"><b class="tm-city"></b><span class="tm-sub"></span></div><span class="tm-badge">Home</span></div>
    ${TIME}
    <div class="tm-meta"><span class="chip tm-off"></span><span class="chip warn tm-dst">DST</span><span class="tm-diff"></span></div>
    <div class="tm-strip">${'<div class="tm-h"></div>'.repeat(24)}</div>
    <button class="tm-x">×</button>`;

  function make(id,home){
    const info=infoOf(id),tl=view==='tl';
    const el=h('div',tl?'tm-tr':'tm-card');
    el.innerHTML=tl?ROW:CARD;
    if(home)el.classList.add('home');
    el.title=id;
    const q=s=>el.querySelector(s);
    q('.tm-flag').textContent=info.flag;
    q('.tm-city').textContent=info.city;
    q('.tm-sub').textContent=info.country||id;
    q('.tm-badge').classList.toggle('hide',!home);
    const x=q('.tm-x');
    if(home)x.style.visibility='hidden';
    else{
      x.title='Remove '+info.city;
      x.addEventListener('click',()=>{zones=zones.filter(z=>TZ.canon(z)!==TZ.canon(id));save();build()});
    }

    const hmE=q('.tm-hm'),secE=q('.tm-sec'),apE=q('.tm-ap'),dateE=q('.tm-date'),offE=q('.tm-off'),dstE=q('.tm-dst'),diffE=q('.tm-diff'),phE=q('.tm-ph');
    const hh=q('.hh'),mh=q('.mh'),sh=q('.sh'),cells=[...el.querySelectorAll('.tm-h')];
    let stripKey=null,lastPh='';

    // Click the time to type a new one for this zone. Every other clock follows.
    const timeE=q('.tm-time'),inp=q('.tm-edit');
    timeE.addEventListener('click',()=>{inp.value=TZ.wall(id,ref,'T');timeE.classList.add('hide');inp.classList.remove('hide');inp.focus()});
    inp.addEventListener('input',()=>{
      const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(inp.value);
      if(!m)return;
      ref=TZ.at(id,+m[1],+m[2],+m[3],+m[4],+m[5],+(m[6]||0));
      setLive(false);syncShift();update(true);
    });
    inp.addEventListener('blur',()=>{inp.classList.add('hide');timeE.classList.remove('hide')});
    inp.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key==='Escape')inp.blur()});

    function upd(lf,lo,force){
      const f=TZ.fields(id,ref),o=TZ.offset(id,ref),hr=f.hour;
      hmE.textContent=(h12?hr%12||12:pad(hr))+':'+pad(f.minute);
      secE.textContent=':'+pad(f.second);
      apE.textContent=h12?(hr<12?'AM':'PM'):'';
      const dd=Math.round((Date.UTC(f.year,f.month-1,f.day)-Date.UTC(lf.year,lf.month-1,lf.day))/864e5);
      dateE.textContent=DAYS[f.dow]+', '+f.day+' '+MONTHS[f.month-1]+(f.year!==lf.year?' '+f.year:'')+(dd&&!home?' · '+dayWord(dd):'');
      offE.textContent=TZ.off(o);
      dstE.classList.toggle('hide',!TZ.dst(id,ref));
      const d=o-lo;
      diffE.textContent=home?'your time':d===0?'same as you':(d>0?'+':'-')+hm(d)+' vs you';

      const ph=hr>=5&&hr<8?'dawn':hr>=8&&hr<17?'day':hr>=17&&hr<20?'dusk':'night';
      if(ph!==lastPh){
        if(lastPh)el.classList.remove('ph-'+lastPh);
        el.classList.add('ph-'+ph);lastPh=ph;
        if(phE){phE.textContent=ICON[ph];phE.title=ph[0].toUpperCase()+ph.slice(1)}
      }
      if(hh){
        hh.setAttribute('transform','rotate('+((hr%12+f.minute/60+f.second/3600)*30)+')');
        mh.setAttribute('transform','rotate('+((f.minute+f.second/60)*6)+')');
        sh.setAttribute('transform','rotate('+(f.second*6)+')');
      }
      if(cells.length){
        // One cell per hour, aligned by real time so every row lines up. Half-hour zones show the minutes.
        const key=Math.floor(ref/3600000);
        if(force||key!==stripKey){
          stripKey=key;
          cells.forEach((c,k)=>{
            const ff=TZ.fields(id,(key-12+k)*3600000),hr2=ff.hour;
            c.className='tm-h '+(hr2>=9&&hr2<18?'w':(hr2>=7&&hr2<9)||(hr2>=18&&hr2<22)?'e':'n')+(hr2===0?' d':'')+(k===12?' cur':'');
            c.textContent=hr2===0?DAYS[ff.dow]:pad(hr2)+(ff.minute?':'+pad(ff.minute):'');
            c.title=DAYS[ff.dow]+' '+ff.day+' '+MONTHS[ff.month-1]+', '+pad(hr2)+':'+pad(ff.minute);
          });
        }
      }
    }
    return{id,el,upd};
  }

  function order(){
    const ids=[TZ.local,...zones];
    return sort==='time'?ids.slice().sort((a,b)=>TZ.offset(a,ref)-TZ.offset(b,ref)):ids;
  }

  function build(){
    body.className=view==='tl'?'tm-tl':'tm-grid';
    legend.classList.toggle('hide',view!=='tl');
    items=order().map(id=>make(id,id===TZ.local));
    body.replaceChildren(...items.map(i=>i.el));
    update(true);
  }

  function update(force){
    if(live)ref=Date.now();
    const lf=TZ.fields(TZ.local,ref),lo=TZ.offset(TZ.local,ref);
    items.forEach(i=>i.upd(lf,lo,force));
  }

  // ---- Search ----
  const has=id=>{const c=TZ.canon(id);return c===TZ.canon(TZ.local)||zones.some(z=>TZ.canon(z)===c)};

  function score(e,t){
    const c=e.city.toLowerCase(),n=e.country.toLowerCase();
    if(c===t||n===t||e.alt.includes(t))return 1;
    if(t.length===2&&e.cc.toLowerCase()===t)return 2;
    if(c.startsWith(t)||n.startsWith(t))return 2;
    if(e.hay.split(/[\s,()-]+/).some(w=>w.startsWith(t)))return 3;
    return e.hay.includes(t)?4:9;
  }

  function query(raw){
    const t=raw.trim().toLowerCase().replace(/_/g,' ');
    if(!t)return{head:'Popular',hits:POPULAR.map(infoOf)};
    const out=[],seen=new Set(),push=(e,s)=>{if(!seen.has(e.id)){seen.add(e.id);out.push({e,s})}};
    const al=ALIAS[t.replace(/\s+/g,'_')];
    if(al)push(infoOf(al),0);
    const om=/^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/.exec(t);
    if(om){
      const mins=(om[1]==='-'?-1:1)*(+om[2]*60+(+om[3]||0));
      ENTRIES.forEach(e=>{if(TZ.offset(e.id,ref)===mins)push(e,5)});
    }
    ENTRIES.forEach(e=>{const s=score(e,t);if(s<9)push(e,s)});
    out.sort((a,b)=>a.s-b.s||b.e.main-a.e.main||a.e.city.localeCompare(b.e.city));
    return{head:'',hits:out.slice(0,80).map(o=>o.e)};
  }

  let hits=[],sel=0;
  function renderPop(){
    const r=query(addIn.value);
    hits=r.hits;sel=Math.min(sel,Math.max(hits.length-1,0));
    pop.replaceChildren();
    if(r.head)pop.append(h('div','tm-pophead',r.head));
    if(!hits.length)pop.append(h('div','tm-pophead','No match. Try a country, a city, an IANA name (America/Chicago) or an offset (+5:30).'));
    hits.forEach((e,i)=>{
      const o=h('div','tm-opt'+(has(e.id)?' added':'')+(i===sel?' on':''));
      const mid=h('div','tm-o');
      mid.append(h('b','',e.city),h('span','',(e.country?e.country+' · ':'')+e.id+(has(e.id)?' · on the board':'')));
      const r2=h('div','tm-r',TZ.wall(e.id,ref).slice(11,16));
      r2.append(h('span','',TZ.off(TZ.offset(e.id,ref))));
      o.append(h('span','tm-flag',e.flag),mid,r2);
      // mousedown, not click, so the search box keeps focus and the list does not close first.
      o.addEventListener('mousedown',ev=>{ev.preventDefault();pick(i)});
      pop.append(o);
    });
    pop.classList.remove('hide');
  }
  const closePop=()=>pop.classList.add('hide');

  function add(id){
    if(has(id)){setMsg('warn',infoOf(id).city+' is already on the board.');return false}
    zones.push(id);save();build();setMsg('','');return true;
  }
  function pick(i){
    const e=hits[i];
    if(!e)return;
    if(add(e.id)){addIn.value='';sel=0;closePop()}
  }

  addIn.addEventListener('input',()=>{sel=0;renderPop()});
  addIn.addEventListener('focus',renderPop);
  addIn.addEventListener('keydown',e=>{
    if(e.key==='Escape'){closePop();addIn.blur();return}
    if(pop.classList.contains('hide')&&(e.key==='ArrowDown'||e.key==='Enter')){renderPop();e.preventDefault();return}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      if(!hits.length)return;
      sel=(sel+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length;
      renderPop();
      const on=pop.querySelector('.tm-opt.on');if(on)on.scrollIntoView({block:'nearest'});
    }else if(e.key==='Enter'){e.preventDefault();pick(sel)}
  });
  document.addEventListener('mousedown',e=>{if(!e.target.closest('.tm-search'))closePop()});
  document.addEventListener('keydown',e=>{
    if(Bench.active==='time'&&e.key==='/'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)){e.preventDefault();addIn.focus()}
  });

  // ---- Controls ----
  function seg(sel,attr,get,set){
    const bs=p.querySelectorAll(sel+' button');
    const mark=()=>bs.forEach(b=>b.classList.toggle('on',b.dataset[attr]===get()));
    bs.forEach(b=>b.addEventListener('click',()=>{set(b.dataset[attr]);mark()}));
    mark();
  }
  seg('#tm-view','v',()=>view,v=>{view=v;store.set('bt-view',v);build()});
  seg('#tm-fmt','f',()=>h12?'12':'24',v=>{h12=v==='12';store.set('bt-fmt',v);update(true)});
  seg('#tm-sort','s',()=>sort,v=>{sort=v;store.set('bt-sort',v);build()});
  p.querySelectorAll('#tm-mode button').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.m==='live')setLive(true);
    else{setLive(false);syncShift()}
    update(true);
  }));
  $('#tm-now').addEventListener('click',()=>{setLive(true);update(true)});
  shift.addEventListener('input',()=>{
    const v=+shift.value;
    setLive(false);
    ref=Math.floor(Date.now()/60000)*60000+v*900000;
    shiftL.textContent=v===0?'now (frozen)':(v>0?'+':'-')+hm(Math.abs(v)*15)+' from now';
    update(true);
  });
  $('#tm-reset').addEventListener('click',()=>{zones=cleanList(DEFAULT);save();build();setMsg('info','Back to the default list.')});
  $('#tm-epoch').addEventListener('click',()=>Bench.toEpoch(String(Math.floor(ref/1000))));
  $('#tm-copy').addEventListener('click',()=>{
    const names=items.map(i=>{const e=infoOf(i.id);return e.city+(e.country?', '+e.country:'')});
    const w=Math.max(...names.map(n=>n.length));
    const lines=items.map((i,k)=>{
      const f=TZ.fields(i.id,ref);
      return names[k].padEnd(w)+'  '+DAYS[f.dow]+' '+TZ.wall(i.id,ref).slice(0,16)+'  '+TZ.off(TZ.offset(i.id,ref));
    });
    copy(['As of '+new Date(ref).toISOString()].concat(lines).join('\n'),'Summary copied');
  });

  // Tick on the second, so the clocks change exactly when the real second does.
  (function loop(){
    if(Bench.active==='time'&&live)update(false);
    setTimeout(loop,1000-Date.now()%1000+10);
  })();
  // A background tab slows its timers, so catch up as soon as the tab is shown again.
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Bench.active==='time')update(true)});

  // Used by the Epoch tab to send an instant here.
  Bench.toTime=ms=>{setLive(false);ref=ms;syncShift();Bench.show('time');update(true)};
  Bench.onShow.time=()=>update(true);
  setLive(true);
  build();
})();
