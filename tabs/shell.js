/* Shell: grouped sidebar, Cmd+K launcher, smart paste and the About dialog. Loaded after every tab, so all Bench hooks exist. */
(()=>{
  const VERSION='1.2.0'; // kept in step with the VERSION file by scripts/release.sh
  const REPO='https://github.com/NayanSrivastav/benchtop';
  const I={ // 24px line icons
    json:'<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
    diff:'<path d="M12 3v14"/><path d="M5 10h14"/><path d="M5 21h14"/>',
    md:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>',
    b64:'<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    url:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    jwt:'<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    epoch:'<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="M16 3l-2 18"/>',
    time:'<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    http:'<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3-3a2 2 0 0 0-2.8 0L6 21"/>',
    pdf:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    game:'<path d="M18 7V4H6l6 8-6 8h12v-3"/>',
    notes:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    theme:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
    paste:'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    redact:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M8 11h8"/><path d="M8 14h5"/>',
    hist:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'
  };
  const svg=k=>`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]||''}</svg>`;

  const TOOLS=[
    {id:'json',name:'JSON',g:'Data',k:'1',kw:'format pretty tree viewer validate'},
    {id:'diff',name:'JSON diff',g:'Data',k:'8',kw:'diff compare text json changes'},
    {id:'md',name:'Markdown',g:'Data',k:'0',kw:'md readme preview render'},
    {id:'b64',name:'Base64',g:'Encode',k:'2',kw:'encode decode base64'},
    {id:'url',name:'URL',g:'Encode',k:'3',kw:'encode decode percent query string'},
    {id:'jwt',name:'JWT',g:'Encode',k:'4',kw:'token decode bearer claims'},
    {id:'redact',name:'Redact',g:'Privacy',k:'',kw:'redact pii secrets mask scrub sanitize personal data tokens passwords logs'},
    {id:'epoch',name:'Epoch',g:'Time',k:'6',kw:'unix timestamp seconds millis date'},
    {id:'time',name:'World time',g:'Time',k:'7',kw:'timezone ist utc clock zones'},
    {id:'http',name:'HTTP',g:'Network',k:'9',kw:'request api postman curl rest'},
    {id:'image',name:'Image',g:'Media',k:'',kw:'compress resize convert webp jpeg png optimize'},
    {id:'pdf',name:'PDF unlock',g:'Media',k:'',kw:'pdf password remove unlock decrypt protected restrictions'},
    {id:'notes',name:'Notes',g:'Write',k:'5',kw:'note write scratch todo'},
    {id:'game',name:'Checksum',g:'Break',k:'',kw:'game play break puzzle numbers fun'}
  ];
  const byId=Object.fromEntries(TOOLS.map(t=>[t.id,t]));

  /* ---------- sidebar ---------- */
  const side=$('#side'),listEl=$('#sd-list');
  let html='',g='';
  for(const t of TOOLS){
    if(t.g!==g){g=t.g;html+=`<div class="sd-g">${g}</div>`}
    html+=`<button class="sd-i" data-tab="${t.id}" title="${t.name}${t.k?'  (Alt+'+t.k+')':''}">${svg(t.id)}<span>${t.name}</span>${t.k?`<kbd>⌥${t.k}</kbd>`:''}</button>`;
  }
  listEl.innerHTML=html;
  $('#sd-k').insertAdjacentHTML('afterbegin',svg('search'));
  $('#bTheme').innerHTML=svg('theme');
  $('#sd-info').innerHTML=svg('info');
  $('#sd-ver').textContent='v'+VERSION;
  listEl.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>Bench.show(b.dataset.tab)));
  const setCol=on=>{side.classList.toggle('col',on);try{localStorage.setItem('bt-side-col',on?'1':'0')}catch(e){}};
  $('#sd-col').addEventListener('click',()=>setCol(!side.classList.contains('col')));
  try{if(localStorage.getItem('bt-side-col')==='1')side.classList.add('col')}catch(e){}

  // Remember the last tool and reopen it next time.
  const show0=Bench.show;
  Bench.show=id=>{show0(id);try{localStorage.setItem('bt-last',id)}catch(e){}};
  try{const last=localStorage.getItem('bt-last');if(last&&byId[last]&&last!=='json')Bench.show(last)}catch(e){}
  listEl.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===Bench.active));

  /* ---------- smart paste: work out which tool a pasted text belongs to ---------- */
  function utf8(b64){
    try{
      let s=b64.replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
      if(s.length%4===1)return null;
      s+='='.repeat((4-s.length%4)%4);
      const t=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
      const bad=(t.match(/[\u0000-\u0008\u000e-\u001f�]/g)||[]).length;
      return bad/Math.max(1,t.length)<.02?t:null;
    }catch(e){return null}
  }
  const setIn=(tab,sel,text,mode)=>{
    Bench.show(tab);
    const i=$(sel);i.value=text;
    if(mode){const b=document.querySelector(`#${tab}-mode button[data-m="${mode}"]`);if(b){b.click();return}}
    i.dispatchEvent(new Event('input',{bubbles:true}));
  };
  // Returns every tool that fits, best first. Each has a label and a run() that opens the tool with the text.
  function detect(raw){
    const t=raw.trim(),out=[];
    if(!t)return out;
    const one=!/\n/.test(t);
    if(/^curl\s/.test(t))out.push({id:'http',label:'Import curl into HTTP',run:()=>Bench.http.importCurl(t)});
    const jwt=t.replace(/^Bearer\s+/i,'');
    if(one&&/^eyJ[\w-]*\.[\w-]+\.[\w-]*$/.test(jwt))out.push({id:'jwt',label:'Decode JWT',run:()=>setIn('jwt','#jwt-in',jwt)});
    if(/^[\[{]/.test(t)){try{JSON.parse(t);out.push({id:'json',label:'Open JSON',run:()=>Bench.toJson(t)})}catch(e){}}
    if(one&&/^\d{9,16}(\.\d+)?$/.test(t))out.push({id:'epoch',label:'Convert timestamp',run:()=>Bench.toEpoch(t)});
    if(one&&/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t))out.push({id:'epoch',label:'Convert date to epoch',run:()=>Bench.toEpoch(t)});
    if(one&&/^https?:\/\/\S+$/.test(t))out.push({id:'http',label:'Send request to this URL',run:()=>Bench.http.open(t)});
    if(/%[0-9A-Fa-f]{2}/.test(t)){try{if(decodeURIComponent(t)!==t)out.push({id:'url',label:'URL-decode',run:()=>setIn('url','#url-in',t,'d')})}catch(e){}}
    if(one&&t.length>=12&&/^[A-Za-z0-9+/_-]+={0,2}$/.test(t)&&/[A-Z]/.test(t)&&/[a-z0-9+/]/.test(t)&&!out.some(x=>x.id==='jwt')&&utf8(t)!==null)
      out.push({id:'b64',label:'Base64-decode',run:()=>setIn('b64','#b64-in',t,'d')});
    if(!one&&!out.some(x=>x.id==='json')&&/(^|\n)(#{1,6}\s|\s*[-*+]\s|\s*\d+\.\s|>\s|```)|\[[^\]]+\]\([^)]+\)/.test(t))
      out.push({id:'md',label:'Preview Markdown',run:()=>Bench.md.load(raw)});
    // Text holding secrets or personal data: offer Redact. It comes last, so it never takes over a paste another tool fits.
    if(Bench.redact&&t.length<200000&&Bench.redact.count(raw)>0)out.push({id:'redact',label:'Redact secrets and personal data',run:()=>Bench.redact.load(raw)});
    return out;
  }
  const imageFiles=dt=>[...(dt?.items||[])].filter(i=>i.kind==='file'&&/^image\//.test(i.type)).map(i=>i.getAsFile());
  const editable=el=>el&&(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)||el.isContentEditable);

  // Pasting with nothing focused sends the text to the tool it fits, when that is not the open tool.
  // Capture phase, so this runs before the JSON and Image tabs' own paste handlers.
  addEventListener('paste',e=>{
    if(!pal.classList.contains('hide')||editable(document.activeElement))return;
    const imgs=imageFiles(e.clipboardData);
    if(imgs.length){if(Bench.active!=='image'){e.preventDefault();e.stopImmediatePropagation();Bench.image.add(imgs);toast('Image pasted → Image')}return}
    const hit=detect(e.clipboardData.getData('text'))[0];
    if(!hit||hit.id===Bench.active)return;
    e.preventDefault();e.stopImmediatePropagation();
    hit.run();toast(hit.label+' → '+byId[hit.id].name);
  },true);

  /* ---------- Cmd+K launcher ---------- */
  document.body.insertAdjacentHTML('beforeend',`<div id="pal" class="hide"><div class="pal-box" role="dialog" aria-label="Launcher">
    <div class="pal-in">${svg('search')}<input id="pal-q" type="text" autocomplete="off" spellcheck="false" placeholder="Jump to a tool, or paste anything (JWT, curl, JSON, timestamp, image…)"></div>
    <div id="pal-list"></div>
    <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
  </div></div>`);
  const pal=$('#pal'),q=$('#pal-q'),pl=$('#pal-list');
  let rows=[],sel=0,pasted=null;

  function score(text,query){
    text=text.toLowerCase();
    if(!query)return 1;
    if(text.startsWith(query))return 100;
    const i=text.indexOf(query);if(i>-1)return 80-Math.min(i,40);
    let j=0;for(const c of text)if(c===query[j])j++;
    return j===query.length?20:0;
  }
  const ago=t=>{const s=(Date.now()-t)/1000;return s<60?'just now':s<3600?Math.floor(s/60)+' min ago':s<86400?Math.floor(s/3600)+' h ago':Math.floor(s/86400)+' d ago'};

  function build(){
    const raw=pasted!==null?pasted:q.value,query=q.value.trim().toLowerCase();
    rows=[];
    const hits=detect(raw);
    if(hits.length)hits.forEach(hh=>rows.push({sec:'Paste',icon:hh.id,label:hh.label,sub:byId[hh.id].name,run:hh.run}));
    if(pasted===null){
      TOOLS.map(t=>({t,s:Math.max(score(t.name,query),score(t.kw,query)*.6,score(t.g,query)*.5)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s)
        .forEach(({t})=>rows.push({sec:'Tools',icon:t.id,label:t.name,sub:t.g+(t.k?' · ⌥'+t.k:''),run:()=>Bench.show(t.id),on:t.id===Bench.active}));
      const lim=query?6:3;
      (Bench.http?.history()||[]).filter(x=>score(x.method+' '+x.url,query)>0).slice(0,lim)
        .forEach(x=>rows.push({sec:'Recent requests',icon:'hist',label:x.method+' '+x.url,sub:(x.status??'failed')+' · '+ago(x.at),run:()=>Bench.http.restore(x),mono:true}));
      (Bench.notes?.list()||[]).filter(n=>score(n.title,query)>0).slice(0,lim)
        .forEach(n=>rows.push({sec:'Notes',icon:'notes',label:n.title,sub:ago(n.updated),run:()=>Bench.notes.open(n.id)}));
      if(score('about benchtop help license privacy version shortcuts keyboard',query)>0)
        rows.push({sec:'Benchtop',icon:'info',label:'About Benchtop',sub:'v'+VERSION+' · MIT',run:openAbout});
    }
    sel=Math.min(sel,Math.max(0,rows.length-1));
    let h='',sec='';
    rows.forEach((r,i)=>{
      if(r.sec!==sec){sec=r.sec;h+=`<div class="pal-sec">${sec}</div>`}
      h+=`<div class="pal-row${i===sel?' sel':''}" data-i="${i}">${svg(r.icon)}<span class="pal-l${r.mono?' mono':''}">${esc(r.label)}</span>${r.on?'<span class="pal-on">open</span>':''}<span class="pal-s">${esc(String(r.sub))}</span></div>`;
    });
    if(!rows.length)h=`<div class="pal-none">${pasted!==null?'Not sure which tool this is. Pick one with the keyboard after clearing, or paste it into a tool.':'No match'}</div>`;
    pl.innerHTML=h;
    pl.querySelector('.sel')?.scrollIntoView({block:'nearest'});
  }
  function openPal(){pasted=null;q.value='';sel=0;pal.classList.remove('hide');build();q.focus()}
  function closePal(){pal.classList.add('hide');pasted=null}
  function go(i){const r=rows[i];if(!r)return;closePal();r.run()}

  q.addEventListener('input',()=>{pasted=null;sel=0;build()});
  q.addEventListener('paste',e=>{
    e.stopPropagation(); // keep the JSON and Image tabs' page-wide paste handlers from also taking it
    const imgs=imageFiles(e.clipboardData);
    if(imgs.length){e.preventDefault();closePal();Bench.image.add(imgs);return}
    const t=e.clipboardData.getData('text');
    if(/\n/.test(t.trim())||detect(t).length){
      e.preventDefault();pasted=t;sel=0;
      q.value=t.trim().split('\n')[0].slice(0,200)+(/\n/.test(t.trim())?'  …':'');
      build();
    }
  });
  q.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'){e.preventDefault();sel=Math.min(rows.length-1,sel+1);build()}
    else if(e.key==='ArrowUp'){e.preventDefault();sel=Math.max(0,sel-1);build()}
    else if(e.key==='Enter'){e.preventDefault();go(sel)}
    else if(e.key==='Escape'){e.preventDefault();closePal()}
  });
  pl.addEventListener('mousemove',e=>{const r=e.target.closest('.pal-row');if(r&&+r.dataset.i!==sel){sel=+r.dataset.i;pl.querySelectorAll('.pal-row').forEach(x=>x.classList.toggle('sel',x===r))}});
  pl.addEventListener('click',e=>{const r=e.target.closest('.pal-row');if(r)go(+r.dataset.i)});
  pal.addEventListener('mousedown',e=>{if(e.target===pal)closePal()});
  $('#sd-k').addEventListener('click',openPal);
  addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'){e.preventDefault();pal.classList.contains('hide')?openPal():closePal()}
  },true);
  /* ---------- About ---------- */
  const mac=/Mac|iPhone|iPad/.test(navigator.platform),K=mac?'⌘':'Ctrl ';
  document.body.insertAdjacentHTML('beforeend',`<div id="about" class="hide" style="position:fixed;inset:0;z-index:85;background:color-mix(in srgb,#000 35%,transparent);backdrop-filter:blur(3px);display:flex;justify-content:center;align-items:center">
    <div class="ab-box" role="dialog" aria-modal="true" aria-labelledby="ab-t">
      <div class="ab-head">${document.querySelector('.sd-brand .logo').outerHTML}<h2 id="ab-t">Benchtop</h2><span class="chip">v${VERSION}</span><span class="sp"></span><button class="ab-x" title="Close (Esc)">&times;</button></div>
      <p>Everyday developer tools in one page: JSON, JSON diff, Markdown, Base64, URL, JWT, Redact, Epoch, World time, HTTP, Image, PDF unlock and Notes, plus a small puzzle for a break.</p>
      <h3>100% local. Your data never leaves your machine.</h3>
      <ul>
        <li>Every tool runs inside this browser tab. Nothing you paste, type or drop is uploaded.</li>
        <li>The page blocks all network requests. The one exception is the HTTP tool, which talks only to <code>proxy.py</code> running on your own computer.</li>
        <li>Settings, notes and request history are saved in this browser's local storage. Clearing site data removes them.</li>
        <li>No accounts, no analytics, no cookies, no ads.</li>
      </ul>
      <h3>Getting around</h3>
      <ul>
        <li><kbd>${K}K</kbd> opens the launcher: jump to a tool, a recent request or a note.</li>
        <li>Paste anything with nothing selected, such as a JWT, a curl command, a timestamp or an image, and Benchtop opens the right tool.</li>
        <li><kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>0</kbd> switch between the first ten tools.</li>
      </ul>
      <div class="ab-links">
        <a href="${REPO}" target="_blank" rel="noopener noreferrer">Source on GitHub</a>
        <a href="${REPO}/blob/develop/CHANGELOG.md" target="_blank" rel="noopener noreferrer">What's new</a>
        <a href="${REPO}/issues/new" target="_blank" rel="noopener noreferrer">Report an issue</a>
        <a href="${REPO}#the-http-tool-and-its-local-proxy" target="_blank" rel="noopener noreferrer">Set up the HTTP proxy</a>
      </div>
      <div class="ab-foot">Free and open source under the <a href="${REPO}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>. © 2026 <a href="https://github.com/NayanSrivastav" target="_blank" rel="noopener noreferrer">Nayan Srivastava</a>. Provided as is, without warranty.</div>
    </div></div>`);
  const about=$('#about');
  function openAbout(){
    closePal();about.classList.remove('hide');about.querySelector('.ab-x').focus();
    $('#sd-info').classList.remove('new');
    try{localStorage.setItem('bt-about-seen',VERSION)}catch(e){}
  }
  const closeAbout=()=>about.classList.add('hide');
  about.querySelector('.ab-x').addEventListener('click',closeAbout);
  about.addEventListener('mousedown',e=>{if(e.target===about)closeAbout()});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&!about.classList.contains('hide')){e.preventDefault();closeAbout()}});
  $('#sd-info').addEventListener('click',openAbout);
  $('#sd-about-l').addEventListener('click',e=>{e.preventDefault();openAbout()});
  // A small dot on the info button until the About box has been seen for this version.
  try{if(localStorage.getItem('bt-about-seen')!==VERSION)$('#sd-info').classList.add('new')}catch(e){}

  if(!/Mac|iPhone|iPad/.test(navigator.platform))document.querySelectorAll('#sd-k kbd').forEach(k=>k.textContent='Ctrl K');
})();
