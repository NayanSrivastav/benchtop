/* Epoch tab: turn Unix timestamps (seconds to nanoseconds) into dates, and dates into timestamps, one per line. */
(()=>{
  const p=$('#p-epoch');
  p.innerHTML=`<div class="tool">
    <div class="opts">
      <div class="ep-now" id="ep-now"></div>
      <span class="sp"></span>
      <button id="ep-use" title="Put the current time in the input">Use now</button>
    </div>
    <div class="opts">
      <span class="note">A number is</span>
      <div class="seg" id="ep-unit">
        <button data-u="auto" class="on" title="Guess from the size: up to 11 digits is seconds, 12 to 14 is ms, 15 to 17 is µs, more is ns">Auto</button><button data-u="s">s</button><button data-u="ms">ms</button><button data-u="us">µs</button><button data-u="ns">ns</button>
      </div>
      <span class="note">A date with no zone is</span>
      <div class="seg" id="ep-zone"><button data-z="local" class="on">Local</button><button data-z="utc">UTC</button></div>
      <span class="sp"></span>
      <button id="ep-tsv" class="hide">Copy as TSV</button>
      <button id="ep-clear">Clear</button>
    </div>
    <div class="cols">
      <div class="col"><div class="lbl">Input, one per line</div><textarea id="ep-in" spellcheck="false"></textarea></div>
      <div class="col">
        <div class="lbl">Result<span class="sp"></span><button id="ep-world" class="hide">Open in World time</button></div>
        <div id="ep-out" class="epout"></div>
        <div class="msg" id="ep-msg"></div>
      </div>
    </div>
  </div>`;

  const inp=$('#ep-in'),out=$('#ep-out'),msg=$('#ep-msg'),tsvBtn=$('#ep-tsv'),worldBtn=$('#ep-world'),nowBox=$('#ep-now');
  const UNITS={s:1000000000n,ms:1000000n,us:1000n,ns:1n};
  const UNAME={s:'seconds',ms:'milliseconds',us:'microseconds',ns:'nanoseconds'};
  const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  let unit='auto',zmode='local',tsv='',lastMs=null;

  const t0=Date.now();
  inp.placeholder=[Math.floor(t0/1000),t0,TZ.wall(TZ.local,t0),new Date(t0).toISOString(),'now'].join('\n');

  // Floor division, so negative values (dates before 1970) round the right way.
  const fdiv=(a,b)=>{let q=a/b;if(a%b<0n)q-=1n;return q};

  function setMsg(kind,text){msg.className='msg '+kind;msg.textContent=text}

  // Live "now" buttons. Each copies its value.
  const nowVals=[['sec',()=>String(Math.floor(Date.now()/1000))],['ms',()=>String(Date.now())],['iso',()=>new Date().toISOString()]];
  const nowEls=nowVals.map(([k,f])=>{
    const b=h('button','mono'),v=h('span');
    b.append(h('b','',k),v);
    b.title='Click to copy';
    b.addEventListener('click',()=>copy(f(),'Copied '+k));
    nowBox.append(b);
    return v;
  });
  function tick(){nowVals.forEach(([k,f],i)=>nowEls[i].textContent=f())}
  tick();
  setInterval(()=>{if(Bench.active==='epoch')tick()},1000);

  // Date text to ms since epoch, or NaN. A zone in the text (Z, +05:30, UTC) always wins over the Local/UTC switch.
  function parseDate(s){
    const m=/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|UTC|GMT|[+-]\d{2}(?::?\d{2})?)?$/i.exec(s);
    if(m){
      const[y,mo,d,hh,mi,ss]=[m[1],m[2],m[3],m[4]||0,m[5]||0,m[6]||0].map(Number);
      const frac=Number((m[7]||'').padEnd(3,'0').slice(0,3));
      if(mo<1||mo>12||hh>23||mi>59||ss>59||new Date(Date.UTC(y,mo-1,d)).getUTCDate()!==d)return NaN;
      const z=m[8];
      if(z){
        let off=0;
        if(/^[+-]/.test(z)){const dg=z.slice(1).replace(':','');off=(z[0]==='-'?-1:1)*(+dg.slice(0,2)*60+(+dg.slice(2)||0))}
        return Date.UTC(y,mo-1,d,hh,mi,ss,frac)-off*60000;
      }
      return zmode==='utc'?Date.UTC(y,mo-1,d,hh,mi,ss,frac):TZ.at(TZ.local,y,mo,d,hh,mi,ss,frac);
    }
    // Other shapes ("Oct 27, 2026 1:24 PM", RFC 2822) go to the browser. Insist on a 4-digit year so stray text is not read as a date.
    return /\d{4}/.test(s)?Date.parse(s):NaN;
  }

  // One input line to nanoseconds since epoch (exact, as a BigInt).
  function parse(s){
    if(/^now$/i.test(s))return{ns:BigInt(Date.now())*1000000n,how:'current time'};
    const m=/^([+-]?)(\d+)(?:\.(\d+))?$/.exec(s.replace(/[_,\s]/g,''));
    if(m){
      let u=unit;
      if(u==='auto'){const n=Number(m[2]);u=n<1e11?'s':n<1e14?'ms':n<1e17?'us':'ns'}
      let ns=BigInt(m[2])*UNITS[u];
      if(m[3])ns+=BigInt(m[3])*UNITS[u]/(10n**BigInt(m[3].length));
      if(m[1]==='-')ns=-ns;
      return{ns,how:UNAME[u]+(unit==='auto'?' (auto, '+m[2].length+' digits)':'')};
    }
    const ms=parseDate(s);
    if(isNaN(ms))throw new Error('Not a number or a date I can read');
    return{ns:BigInt(ms)*1000000n,how:'date'};
  }

  function rel(ms){
    const d=(ms-Date.now())/1000,a=Math.abs(d);
    const rtf=new Intl.RelativeTimeFormat('en',{numeric:'always'});
    for(const[u,s]of[['year',31557600],['month',2629800],['day',86400],['hour',3600],['minute',60],['second',1]])
      if(a>=s)return rtf.format(Math.trunc(d/s),u);
    return 'now';
  }

  function isoWeek(y,m,d){
    const t=new Date(Date.UTC(y,m-1,d));
    t.setUTCDate(t.getUTCDate()-((t.getUTCDay()+6)%7)+3);
    const thu=t.valueOf();
    t.setUTCMonth(0,1);
    if(t.getUTCDay()!==4)t.setUTCMonth(0,1+((4-t.getUTCDay())+7)%7);
    return 1+Math.ceil((thu-t)/604800000);
  }

  // Everything we show for one instant.
  function describe(ns){
    const ms=fdiv(ns,1000000n),n=Number(ms);
    if(Math.abs(n)>8.64e15)throw new Error('Out of range: dates stop at about year 275760');
    const u=TZ.fields('UTC',n),loc=TZ.fields(TZ.local,n);
    const doy=Math.round((Date.UTC(u.year,u.month-1,u.day)-Date.UTC(u.year,0,1))/864e5)+1;
    const sub=TZ.pad(((n%1000)+1000)%1000,3);
    return{
      ms:n,
      sec:String(fdiv(ns,1000000000n)),msS:String(ms),us:String(fdiv(ns,1000n)),ns:String(ns),
      utc:new Date(n).toISOString(),
      local:TZ.wall(TZ.local,n)+'.'+sub,
      zone:TZ.local+'  ('+TZ.off(TZ.offset(TZ.local,n))+')',
      rel:rel(n),
      cal:DAYS[u.dow]+', ISO week '+isoWeek(u.year,u.month,u.day)+', day '+doy+' of the year (UTC)'
    };
  }

  function table(head,rows,cls){
    const t=h('table','kv'+(cls?' '+cls:''));
    if(head){const tr=h('tr');head.forEach(x=>tr.append(h('th','',x)));t.append(tr)}
    for(const r of rows){
      const tr=h('tr');
      r.forEach((c,i)=>{
        const td=h('td',i?'cp':'',c.text??c);
        if(i){td.title='Click to copy';td.addEventListener('click',()=>copy(c.text??c))}
        if(c.bad){td.className='bad';td.title=''}
        tr.append(td);
      });
      t.append(tr);
    }
    return t;
  }

  function run(){
    out.replaceChildren();tsv='';lastMs=null;
    tsvBtn.classList.add('hide');worldBtn.classList.add('hide');setMsg('','');
    const lines=inp.value.split('\n').map(s=>s.trim()).filter(Boolean);
    if(!lines.length)return;
    const res=lines.map(s=>{try{const r=parse(s);return{s,how:r.how,d:describe(r.ns)}}catch(e){return{s,err:e.message}}});

    if(res.length===1){
      const r=res[0];
      if(r.err){setMsg('',r.err);return}
      const d=r.d;
      out.append(table(null,[
        ['Seconds',d.sec],['Milliseconds',d.msS],['Microseconds',d.us],['Nanoseconds',d.ns],
        ['UTC',d.utc],['Local',d.local+'  '+d.zone],['Relative',d.rel],['Calendar',d.cal]
      ]));
      setMsg('info','Read as '+r.how);
      lastMs=d.ms;worldBtn.classList.remove('hide');
      return;
    }

    out.append(table(['Input','Seconds','UTC','Local','Relative'],res.map(r=>r.err
      ?[r.s,{text:r.err,bad:1},'','','']
      :[r.s,r.d.sec,r.d.utc,r.d.local,r.d.rel])));
    tsv=['input\tseconds\tmilliseconds\tutc\tlocal\trelative'].concat(res.map(r=>r.err
      ?r.s+'\t(error: '+r.err+')'
      :[r.s,r.d.sec,r.d.msS,r.d.utc,r.d.local,r.d.rel].join('\t'))).join('\n');
    tsvBtn.classList.remove('hide');
    const bad=res.filter(r=>r.err).length;
    setMsg(bad?'warn':'info',res.length+' lines'+(bad?', '+bad+' could not be read':''));
  }

  function pick(sel,attr,set){
    p.querySelectorAll(sel+' button').forEach(b=>b.addEventListener('click',()=>{
      set(b.dataset[attr]);
      p.querySelectorAll(sel+' button').forEach(x=>x.classList.toggle('on',x===b));
      run();
    }));
  }
  pick('#ep-unit','u',v=>unit=v);
  pick('#ep-zone','z',v=>zmode=v);

  inp.addEventListener('input',run);
  $('#ep-clear').addEventListener('click',()=>{inp.value='';run();inp.focus()});
  $('#ep-use').addEventListener('click',()=>{
    const n=Date.now();
    inp.value=unit==='ms'?String(n):unit==='us'?String(n*1000):unit==='ns'?String(BigInt(n)*1000000n):String(Math.floor(n/1000));
    run();inp.focus();
  });
  tsvBtn.addEventListener('click',()=>{if(tsv)copy(tsv,'Table copied')});
  worldBtn.addEventListener('click',()=>{if(lastMs!==null)Bench.toTime(lastMs)});

  // Used by the World time tab to send a timestamp here.
  Bench.toEpoch=text=>{Bench.show('epoch');inp.value=text;run()};
  Bench.onShow.epoch=()=>{tick();inp.focus()};
})();
