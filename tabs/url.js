/* URL tab: percent-encode and decode, plus a breakdown of any URL or query string you paste. */
(()=>{
  const p=$('#p-url');
  p.innerHTML=`<div class="tool">
    <div class="opts">
      <div class="seg" id="url-mode"><button data-m="e" class="on">Encode</button><button data-m="d">Decode</button></div>
      <div class="seg" id="url-scope">
        <button data-s="c" class="on" title="encodeURIComponent: also escapes / ? &amp; = # so the text is safe inside a single value">Component</button>
        <button data-s="f" title="encodeURI: leaves / ? &amp; = # alone so a whole URL keeps its shape">Full URL</button>
      </div>
      <label class="chk"><input type="checkbox" id="url-plus"> Form style (+ means space)</label>
      <span class="sp"></span>
      <button id="url-swap" title="Move the output into the input and flip the mode">Swap</button>
    </div>
    <div class="cols">
      <div class="col"><div class="lbl">Input</div><textarea id="url-in" spellcheck="false" placeholder="Type or paste text, a URL, or a query string"></textarea></div>
      <div class="col">
        <div class="lbl">Output<span class="sp"></span><button id="url-json" class="hide">Open in JSON tab</button><button id="url-copy">Copy</button></div>
        <textarea id="url-out" readonly spellcheck="false"></textarea>
        <div class="msg" id="url-msg"></div>
      </div>
    </div>
    <div>
      <div class="lbl">Breakdown</div>
      <div id="url-parts" class="note">Paste a full URL or a query string (a=1&amp;b=2) to see its parts.</div>
    </div>
  </div>`;

  const inp=$('#url-in'),out=$('#url-out'),msg=$('#url-msg'),parts=$('#url-parts'),jsonBtn=$('#url-json');
  const EMPTY='Paste a full URL or a query string (a=1&b=2) to see its parts.';
  let mode='e',scope='c';

  function setMsg(kind,text){msg.className='msg '+kind;msg.textContent=text}

  function encode(v){
    let o=scope==='c'?encodeURIComponent(v):encodeURI(v);
    if($('#url-plus').checked)o=o.replace(/%20/g,'+');
    return o;
  }

  function decode(v){
    if($('#url-plus').checked)v=v.replace(/\+/g,' ');
    const f=scope==='c'?decodeURIComponent:decodeURI;
    try{return{text:f(v)}}
    catch(e){
      // Malformed input: decode each valid run of %XX escapes and leave the broken ones as they are.
      return{text:v.replace(/(?:%[0-9A-Fa-f]{2})+/g,m=>{try{return f(m)}catch(x){return m}}),lossy:true};
    }
  }

  function table(rows){
    const t=h('table','kv');
    for(const[k,v]of rows){const tr=h('tr');tr.append(h('td','',k),h('td','',v));t.append(tr)}
    return t;
  }

  function breakdown(text){
    parts.replaceChildren();parts.className='';
    const t=text.trim();
    let rows=[],params=[];
    if(/^[a-z][a-z0-9+.-]*:\/\//i.test(t)){
      try{
        const u=new URL(t);
        rows.push(['scheme',u.protocol.replace(':','')]);
        if(u.username)rows.push(['user',decodeURIComponent(u.username)]);
        if(u.password)rows.push(['password','(present)']);
        rows.push(['host',u.hostname]);
        if(u.port)rows.push(['port',u.port]);
        rows.push(['path',u.pathname]);
        if(u.hash)rows.push(['fragment',u.hash.slice(1)]);
        params=[...u.searchParams];
      }catch(e){}
    }else{
      const q=t.replace(/^\?/,'');
      if(/^[^\s=&]+=/.test(q))params=[...new URLSearchParams(q)];
    }
    if(!rows.length&&!params.length){parts.className='note';parts.textContent=EMPTY;return}
    if(rows.length)parts.append(table(rows));
    if(params.length){
      parts.append(h('div','lbl','Query parameters ('+params.length+', decoded)'));
      parts.append(table(params));
    }
  }

  function run(){
    setMsg('','');jsonBtn.classList.add('hide');
    const v=inp.value;
    breakdown(v);
    if(!v){out.value='';return}
    try{
      if(mode==='e'){
        out.value=encode(v);
        setMsg('info',v.length+' characters in, '+out.value.length+' out');
      }else{
        const r=decode(v);
        out.value=r.text;
        if(r.lossy)setMsg('warn','Some %-sequences were malformed and were left as they are.');
        else if(/%[0-9a-f]{2}/i.test(r.text))setMsg('info','The output still has %-escapes. It may be double-encoded: use Swap, then Decode again.');
        else setMsg('info',v.length+' characters in, '+r.text.length+' out');
        if(/^\s*[\[{]/.test(r.text))jsonBtn.classList.remove('hide');
      }
    }catch(e){out.value='';setMsg('',e.message)}
  }

  function setMode(m){
    mode=m;
    p.querySelectorAll('#url-mode button').forEach(b=>b.classList.toggle('on',b.dataset.m===m));
    run();
  }

  p.querySelectorAll('#url-mode button').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.m)));
  p.querySelectorAll('#url-scope button').forEach(b=>b.addEventListener('click',()=>{
    scope=b.dataset.s;
    p.querySelectorAll('#url-scope button').forEach(x=>x.classList.toggle('on',x===b));
    run();
  }));
  inp.addEventListener('input',run);
  $('#url-plus').addEventListener('change',run);
  $('#url-swap').addEventListener('click',()=>{inp.value=out.value;setMode(mode==='e'?'d':'e')});
  $('#url-copy').addEventListener('click',()=>{if(out.value)copy(out.value,'Output copied')});
  jsonBtn.addEventListener('click',()=>Bench.toJson(out.value));
})();
