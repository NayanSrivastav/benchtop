/* Shared helpers, theme, and tab switching. Loaded first, so every tab file can use these. */
const $=s=>document.querySelector(s);
const h=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');

let _toastTimer;
function toast(msg){
  const t=$('#toast');t.textContent=msg;t.classList.add('on');
  clearTimeout(_toastTimer);_toastTimer=setTimeout(()=>t.classList.remove('on'),1600);
}

async function copy(text,msg){
  try{await navigator.clipboard.writeText(text)}
  catch(e){const t=document.createElement('textarea');t.value=text;t.style.cssText='position:fixed;opacity:0';document.body.append(t);t.select();document.execCommand('copy');t.remove()}
  toast(msg||'Copied');
}

const Bench={
  active:'json',
  // Tabs can register a function here to restore their own focus and caret when shown.
  onShow:{},
  show(id){
    Bench.active=id;
    document.querySelectorAll('#side [data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===id));
    document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('hide',p.id!=='p-'+id));
    if(Bench.onShow[id]){Bench.onShow[id]();return}
    const f=id==='json'?$('#ta'):document.querySelector('#p-'+id+' textarea');
    if(f)f.focus();
  },
  // Send text to the JSON tab and switch to it.
  toJson(text){Bench.show('json');$('#ta').value=text;load(text)},
  // Colors pretty-printed JSON for the read-only boxes (keys, strings, numbers, booleans, null).
  hl(text){
    const re=/("(?:[^"\\\n]|\\.)*")(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b/g;
    let out='',last=0,m;
    while((m=re.exec(text))){
      out+=esc(text.slice(last,m.index));
      if(m[1]!==undefined)out+='<span class="'+(m[2]?'key':'str')+'">'+esc(m[1])+'</span>'+esc(m[2]||'');
      else out+='<span class="'+(m[0]==='null'?'null':/^[tf]/.test(m[0])?'bool':'num')+'">'+m[0]+'</span>';
      last=m.index+m[0].length;
    }
    return out+esc(text.slice(last));
  }
};

// Time zone helpers for the Epoch and World time tabs. Every calculation goes through Intl, so the browser's zone database handles DST.
const TZ={
  local:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
  _f:{},
  pad:(n,w=2)=>String(n).padStart(w,'0'),
  valid(zone){try{new Intl.DateTimeFormat('en-US',{timeZone:zone});return true}catch(e){return false}},
  // The browser's own name for a zone, so old and new names for one place (Asia/Calcutta, Asia/Kolkata) compare equal.
  canon(zone){try{return new Intl.DateTimeFormat('en-US',{timeZone:zone}).resolvedOptions().timeZone}catch(e){return zone}},
  // Wall-clock fields (year, month 1-12, day, hour, minute, second, dow 0=Sunday) of an instant as seen in a zone.
  fields(zone,ms){
    const f=TZ._f[zone]||(TZ._f[zone]=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}));
    const o={};
    for(const p of f.formatToParts(ms))if(p.type!=='literal')o[p.type]=+p.value;
    o.dow=new Date(Date.UTC(o.year,o.month-1,o.day)).getUTCDay();
    return o;
  },
  // Minutes the zone is ahead of UTC at that instant.
  offset(zone,ms){
    const f=TZ.fields(zone,ms);
    return (Date.UTC(f.year,f.month-1,f.day,f.hour,f.minute,f.second)-Math.floor(ms/1000)*1000)/60000;
  },
  // The instant when a zone's wall clock reads these values. It tries the offset from a day before and a day after, then keeps the one that is really in force at the result.
  // A time that happens twice (clocks go back) gives the first one. A time that never happens (clocks go forward) moves forward, so 02:30 in the gap becomes 03:30.
  at(zone,y,mo,d,h,mi,s,ms){
    const guess=Date.UTC(y,mo-1,d,h,mi,s||0,ms||0);
    const a=guess-TZ.offset(zone,guess-864e5)*60000,b=guess-TZ.offset(zone,guess+864e5)*60000;
    const ok=c=>TZ.offset(zone,c)===(guess-c)/60000;
    if(ok(a)&&ok(b))return Math.min(a,b);
    return ok(b)&&!ok(a)?b:a;
  },
  // 'UTC+5:30' for 330 minutes.
  off(min){const a=Math.abs(min);return 'UTC'+(min<0?'-':'+')+Math.floor(a/60)+(a%60?':'+TZ.pad(a%60):'')},
  // 'YYYY-MM-DD HH:mm:ss' in a zone. Pass 'T' as sep for the format a datetime-local input wants.
  wall(zone,ms,sep=' '){
    const f=TZ.fields(zone,ms),p=TZ.pad;
    return p(f.year,4)+'-'+p(f.month)+'-'+p(f.day)+sep+p(f.hour)+':'+p(f.minute)+':'+p(f.second);
  },
  // True when the zone is on daylight saving time at that instant (DST is always the larger of the year's two offsets).
  dst(zone,ms){
    const y=new Date(ms).getUTCFullYear(),a=TZ.offset(zone,Date.UTC(y,0,1)),b=TZ.offset(zone,Date.UTC(y,6,1));
    return a!==b&&TZ.offset(zone,ms)===Math.max(a,b);
  }
};

// The sidebar buttons are built and wired in shell.js.
addEventListener('keydown',e=>{
  if(!e.altKey||e.metaKey||e.ctrlKey)return;
  const i='Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0'.split(' ').indexOf(e.code);
  if(i>-1){e.preventDefault();Bench.show(['json','b64','url','jwt','notes','epoch','time','diff','http','md'][i])}
});

// Theme: follows the system until you click the button, then remembers your choice.
$('#bTheme').onclick=()=>{
  const cur=document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  const next=cur==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem('jv-theme',next)}catch(e){}
};
try{const t=localStorage.getItem('jv-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}
