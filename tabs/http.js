/* HTTP tab: a light Postman. Builds a request, sends it through the local proxy (proxy.py on 127.0.0.1),
   and shows the response. Also imports and exports cURL and writes Python requests code.
   The page CSP allows network calls only to the proxy, so every other tab stays offline. */
(()=>{
  const PROXY='http://127.0.0.1:8765';
  const START_CMD='python3 -u proxy.py'; // run from the Benchtop folder
  const K={draft:'bt-http-draft',vars:'bt-http-vars',hist:'bt-http-hist'};
  const HIST_MAX=50;

  const p=$('#p-http');
  p.innerHTML=`<div class="tool">
    <div class="ht-line">
      <select id="ht-m">${'GET POST PUT PATCH DELETE HEAD OPTIONS'.split(' ').map(m=>`<option>${m}</option>`).join('')}</select>
      <input id="ht-url" type="text" spellcheck="false" autocomplete="off" placeholder="https://api.example.com/v1/items?limit=10   ·   {{vars}} work anywhere   ·   paste a curl command here to import it">
      <button id="ht-send" class="primary" title="Cmd+Enter">Send</button>
    </div>
    <div class="opts">
      <div class="seg" id="ht-sub"><button data-s="headers" class="on">Headers</button><button data-s="body">Body</button><button data-s="auth">Auth</button><button data-s="vars">Vars</button></div>
      <label class="chk"><input type="checkbox" id="ht-follow" checked> Follow redirects</label>
      <label class="chk"><input type="checkbox" id="ht-insecure"> Skip TLS check</label>
      <label class="chk">Timeout <input type="text" id="ht-timeout" value="60" style="width:46px"> s</label>
      <span class="sp"></span>
      <button id="ht-imp">Import cURL</button>
      <button id="ht-curl">Copy cURL</button>
      <button id="ht-py">Copy Python</button>
      <button id="ht-hbtn">History</button>
      <span id="ht-px" class="chip warn" title="Checked when you press Send. Click to copy the start command.">proxy: checked on Send</span>
    </div>
    <div id="ht-hist" class="ht-hist hide"></div>
    <div class="cols">
      <div class="col">
        <div class="ht-pane" data-s="headers">
          <div class="lbl">Headers<span class="sp"></span><span class="note">One per line as Key: value. Start a line with # to turn it off.</span></div>
          <textarea id="ht-h" spellcheck="false" placeholder="Accept: application/json&#10;X-Tenant-Id: {{tenant}}"></textarea>
        </div>
        <div class="ht-pane hide" data-s="body">
          <div class="lbl">Body<span class="sp"></span>
            <div class="seg" id="ht-bt"><button data-b="none" class="on">None</button><button data-b="json">JSON</button><button data-b="text">Text</button><button data-b="form">Form</button></div>
            <button id="ht-bfmt">Format JSON</button></div>
          <textarea id="ht-b" spellcheck="false" placeholder="JSON or text body. For Form, one key=value per line."></textarea>
        </div>
        <div class="ht-pane hide" data-s="auth">
          <div class="lbl">Auth<span class="sp"></span>
            <div class="seg" id="ht-at"><button data-a="none" class="on">None</button><button data-a="bearer">Bearer</button><button data-a="basic">Basic</button></div></div>
          <div id="ht-a-bearer" class="hide ht-auth"><input type="text" id="ht-tok" spellcheck="false" placeholder="Token, or {{token}}"></div>
          <div id="ht-a-basic" class="hide ht-auth"><input type="text" id="ht-user" spellcheck="false" placeholder="User"><input type="text" id="ht-pass" spellcheck="false" placeholder="Password"></div>
          <div class="note">An Authorization line in Headers wins over this.</div>
        </div>
        <div class="ht-pane hide" data-s="vars">
          <div class="lbl">Variables<span class="sp"></span><span class="note">One per line as name=value. Use them as {{name}}. Saved in this browser.</span></div>
          <textarea id="ht-v" spellcheck="false" placeholder="base=https://stage.example.com&#10;tenant=3045&#10;token=..."></textarea>
        </div>
      </div>
      <div class="col">
        <div class="lbl">Response<span id="ht-stat"></span><span class="sp"></span>
          <div class="seg" id="ht-rv"><button data-r="body" class="on">Body</button><button data-r="headers">Headers</button></div>
          <button id="ht-json" class="hide">Open in JSON tab</button><button id="ht-copy">Copy</button></div>
        <pre class="box jhl" id="ht-out"><span class="hint">Send a request to see the response here.</span></pre>
        <div class="msg" id="ht-msg"></div>
      </div>
    </div>
  </div>`;

  const m=$('#ht-m'),url=$('#ht-url'),hTa=$('#ht-h'),bTa=$('#ht-b'),vTa=$('#ht-v'),out=$('#ht-out'),msg=$('#ht-msg'),stat=$('#ht-stat'),px=$('#ht-px');
  let bodyType='none',authType='none',resView='body',last=null,busy=false;

  const setMsg=(kind,text)=>{msg.className='msg '+kind;msg.textContent=text};
  const seg=(sel,attr,val)=>p.querySelectorAll(sel+' button').forEach(b=>b.classList.toggle('on',b.dataset[attr]===val));

  /* ---------- state: draft, vars, history ---------- */
  function state(){
    return {method:m.value,url:url.value,headers:hTa.value,bodyType,body:bTa.value,authType,
      token:$('#ht-tok').value,user:$('#ht-user').value,pass:$('#ht-pass').value,
      follow:$('#ht-follow').checked,insecure:$('#ht-insecure').checked,timeout:$('#ht-timeout').value};
  }
  function apply(s){
    if(!s)return;
    m.value=s.method||'GET';url.value=s.url||'';hTa.value=s.headers||'';bTa.value=s.body||'';
    $('#ht-tok').value=s.token||'';$('#ht-user').value=s.user||'';$('#ht-pass').value=s.pass||'';
    $('#ht-follow').checked=s.follow!==false;$('#ht-insecure').checked=!!s.insecure;$('#ht-timeout').value=s.timeout||'60';
    setBody(s.bodyType||'none');setAuth(s.authType||'none');
  }
  const save=()=>{try{localStorage.setItem(K.draft,JSON.stringify(state()))}catch(e){}};
  const load=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};

  function vars(){
    const o={};
    vTa.value.split('\n').forEach(l=>{const i=l.indexOf('=');if(i>0&&!/^\s*#/.test(l))o[l.slice(0,i).trim()]=l.slice(i+1).trim()});
    return o;
  }

  /* ---------- build the request ---------- */
  function build(){
    const v=vars(),missing=new Set();
    const r=t=>(t||'').replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(all,k)=>k in v?v[k]:(missing.add(k),all));
    const s=state();
    let u=r(s.url).trim();
    if(u&&!/^[a-z]+:\/\//i.test(u))u='https://'+u;
    const headers=[];
    s.headers.split('\n').forEach(l=>{
      if(!l.trim()||/^\s*#/.test(l))return;
      const i=l.indexOf(':');if(i<1)return;
      headers.push([l.slice(0,i).trim(),r(l.slice(i+1).trim())]);
    });
    const has=n=>headers.some(([k])=>k.toLowerCase()===n);
    if(!has('authorization')){
      if(s.authType==='bearer'&&s.token.trim())headers.push(['Authorization','Bearer '+r(s.token.trim())]);
      if(s.authType==='basic'&&(s.user||s.pass)){
        const bytes=new TextEncoder().encode(r(s.user)+':'+r(s.pass));let bin='';bytes.forEach(b=>bin+=String.fromCharCode(b));
        headers.push(['Authorization','Basic '+btoa(bin)]);
      }
    }
    let body='';
    if(s.bodyType!=='none'){
      if(s.bodyType==='form'){
        body=s.body.split('\n').filter(l=>l.trim()&&!/^\s*#/.test(l)).map(l=>{
          const i=l.indexOf('=');const k=i<0?l:l.slice(0,i),val=i<0?'':l.slice(i+1);
          return encodeURIComponent(r(k.trim()))+'='+encodeURIComponent(r(val.trim()));
        }).join('&');
        if(!has('content-type'))headers.push(['Content-Type','application/x-www-form-urlencoded']);
      }else if(s.bodyType!=='none'){
        body=r(s.body);
        if(s.bodyType==='json'&&!has('content-type'))headers.push(['Content-Type','application/json']);
      }
    }
    return {method:s.method,url:u,headers,body,follow:s.follow,insecure:s.insecure,
      timeout:Math.max(1,parseFloat(s.timeout)||60),missing:[...missing]};
  }

  /* ---------- proxy ---------- */
  async function ping(){
    try{
      const res=await fetch(PROXY+'/health',{headers:{'X-Benchtop':'1'}});
      const ok=res.ok&&(await res.json()).ok;
      px.textContent=ok?'proxy on':'proxy off';px.className='chip '+(ok?'ok':'bad');
      return ok;
    }catch(e){px.textContent='proxy off';px.className='chip bad';return false}
  }
  px.addEventListener('click',()=>copy(START_CMD,'Start command copied. Run it in a terminal.'));

  async function send(){
    if(busy)return;
    const q=build();
    if(!q.url){setMsg('','Enter a URL');url.focus();return}
    if(q.missing.length){setMsg('','Unknown variable: '+q.missing.map(k=>'{{'+k+'}}').join(', ')+'. Add it in the Vars pane.');return}
    if(!(await ping())){
      setMsg('','The local proxy is not running. Start it in a terminal, from the Benchtop folder:\n'+START_CMD+'\n(Click the red "proxy off" chip to copy this.)');
      return;
    }
    busy=true;$('#ht-send').textContent='Sending…';setMsg('info','');stat.innerHTML='';
    const t0=performance.now();
    try{
      const res=await fetch(PROXY+'/send',{method:'POST',headers:{'Content-Type':'application/json','X-Benchtop':'1'},
        body:JSON.stringify({method:q.method,url:q.url,headers:q.headers,body:q.body,follow:q.follow,insecure:q.insecure,timeout:q.timeout})});
      const j=await res.json();
      if(!j.ok){last=null;out.innerHTML='';setMsg('','Request failed: '+j.error);addHist(null);return}
      last=j;show();addHist(j.status);
      setMsg('info',(j.url!==q.url?'Final URL: '+j.url+'\n':'')+(j.truncated?'Response cut at 20 MB.':'')+' Round trip '+Math.round(performance.now()-t0)+' ms.');
    }catch(e){setMsg('','Could not reach the proxy: '+e.message)}
    finally{busy=false;$('#ht-send').textContent='Send'}
  }

  /* ---------- response ---------- */
  function fmtSize(n){return n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'}
  function bodyText(){
    const bin=atob(last.bodyB64),bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  function show(){
    if(!last)return;
    const st=last.status,cls=st<300?'ok':st<400?'warn':'bad';
    stat.innerHTML=` <span class="chip ${cls}">${st} ${esc(last.reason||'')}</span> <span class="note">${last.ms} ms · ${fmtSize(last.size)}</span>`;
    $('#ht-json').classList.add('hide');
    if(resView==='headers'){
      out.innerHTML='<table class="kv">'+last.headers.map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')+'</table>';
      return;
    }
    const text=bodyText();
    if(!text){out.innerHTML='<span class="hint">Empty body</span>';return}
    let pretty=null;
    try{if(/^\s*[\[{]/.test(text))pretty=JSON.stringify(JSON.parse(text),null,2)}catch(e){}
    if(pretty!==null){
      out.innerHTML=pretty.length<1.5e6?Bench.hl(pretty):esc(pretty);
      $('#ht-json').classList.remove('hide');
    }else out.textContent=text;
  }

  /* ---------- history ---------- */
  function addHist(status){
    const h=load(K.hist)||[];
    const s=state();s.status=status;s.at=Date.now();
    const dup=h.findIndex(x=>x.method===s.method&&x.url===s.url&&x.body===s.body&&x.headers===s.headers);
    if(dup>-1)h.splice(dup,1);
    h.unshift(s);
    try{localStorage.setItem(K.hist,JSON.stringify(h.slice(0,HIST_MAX)))}catch(e){}
    if(!$('#ht-hist').classList.contains('hide'))renderHist();
  }
  function renderHist(){
    const box=$('#ht-hist'),h=load(K.hist)||[];
    if(!h.length){box.innerHTML='<div class="hint" style="padding:8px">No requests yet.</div>';return}
    box.innerHTML='<div class="ht-hhead"><span>Recent requests (newest first)</span><span class="sp"></span><button id="ht-hclr">Clear</button></div>'+
      h.map((x,i)=>{const st=x.status,c=st==null?'bad':st<300?'ok':st<400?'warn':'bad';
        return `<div class="ht-hi" data-i="${i}"><b class="ht-hm">${esc(x.method)}</b><span class="ht-hu">${esc(x.url)}</span><span class="chip ${c}">${st==null?'failed':st}</span><span class="note">${new Date(x.at).toLocaleString()}</span></div>`}).join('');
    box.querySelectorAll('.ht-hi').forEach(d=>d.addEventListener('click',()=>{apply(h[+d.dataset.i]);save();box.classList.add('hide');url.focus()}));
    $('#ht-hclr').addEventListener('click',e=>{e.stopPropagation();if(confirm('Clear all request history?')){localStorage.removeItem(K.hist);renderHist()}});
  }
  $('#ht-hbtn').addEventListener('click',()=>{const b=$('#ht-hist');b.classList.toggle('hide');if(!b.classList.contains('hide'))renderHist()});

  /* ---------- cURL import ---------- */
  function shellSplit(s){
    const out=[];let cur='',q=null,any=false;
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(q==="'"){if(c==="'")q=null;else cur+=c;continue}
      if(q==='"'){if(c==='"')q=null;else if(c==='\\'&&'"\\$`\n'.includes(s[i+1])){cur+=s[++i]}else cur+=c;continue}
      if(c==='$'&&s[i+1]==="'"){ // $'..' ANSI-C quoting, common in Chrome's "Copy as cURL"
        i+=2;any=true;
        while(i<s.length&&s[i]!=="'"){
          if(s[i]==='\\'){const n=s[++i];cur+=({n:'\n',t:'\t',r:'\r',"'":"'",'\\':'\\'})[n]??('\\'+n)}else cur+=s[i];
          i++;
        }
        continue;
      }
      if(c==="'"||c==='"'){q=c;any=true;continue}
      // A backslash before whitespace is a line continuation (or one flattened by a paste), so it just separates words.
      if(c==='\\'){const n=s[i+1];if(n===undefined)continue;if(/\s/.test(n)){i++;if(cur||any){out.push(cur);cur='';any=false}continue}cur+=n;i++;any=true;continue}
      if(/\s/.test(c)){if(cur||any){out.push(cur);cur='';any=false}continue}
      cur+=c;any=true;
    }
    if(cur||any)out.push(cur);
    return out;
  }
  function importCurl(text){
    const a=shellSplit(text.trim());
    if(a[0]!=='curl'){setMsg('','That does not start with curl');return false}
    let method=null,u='',headers=[],data=[],user=null,insecure=false,follow=false,get=false;
    const takesArg=new Set(['-X','--request','-H','--header','-d','--data','--data-raw','--data-binary','--data-ascii','--data-urlencode','-u','--user','-A','--user-agent','-b','--cookie','-e','--referer','--url','-o','--output','-m','--max-time','--connect-timeout','-w','--write-out','-x','--proxy','--json']);
    for(let i=1;i<a.length;i++){
      let t=a[i],v;
      const eq=t.startsWith('--')&&t.indexOf('=');
      if(eq>2&&takesArg.has(t.slice(0,eq))){v=t.slice(eq+1);t=t.slice(0,eq)}
      else if(takesArg.has(t))v=a[++i];
      else if(/^-[XHdu][^-]/.test(t)&&t.length>2){v=t.slice(2);t=t.slice(0,2)}
      switch(t){
        case '-X':case '--request':method=v.toUpperCase();break;
        case '-H':case '--header':headers.push(v);break;
        case '-d':case '--data':case '--data-raw':case '--data-binary':case '--data-ascii':data.push(v);break;
        case '--data-urlencode':{const i2=v.indexOf('=');data.push(i2<0?encodeURIComponent(v):v.slice(0,i2+1)+encodeURIComponent(v.slice(i2+1)));break}
        case '--json':data.push(v);headers.push('Content-Type: application/json','Accept: application/json');break;
        case '-u':case '--user':user=v;break;
        case '-A':case '--user-agent':headers.push('User-Agent: '+v);break;
        case '-b':case '--cookie':headers.push('Cookie: '+v);break;
        case '-e':case '--referer':headers.push('Referer: '+v);break;
        case '--url':u=v;break;
        case '-k':case '--insecure':insecure=true;break;
        case '-L':case '--location':follow=true;break;
        case '-I':case '--head':method='HEAD';break;
        case '-G':case '--get':get=true;break;
        default:if(!t.startsWith('-')&&!u)u=t;
      }
    }
    let body=data.join('&');
    if(get&&body){u+=(u.includes('?')?'&':'?')+body;body=''}
    if(!method)method=body?'POST':'GET';
    const ct=(headers.find(h=>/^content-type\s*:/i.test(h))||'').toLowerCase();
    let bt='none';
    if(body){
      if(ct.includes('json'))bt='json';
      else{try{JSON.parse(body);bt='json'}catch(e){bt='text'}}
      if(bt==='json'){try{body=JSON.stringify(JSON.parse(body),null,2)}catch(e){}}
    }
    let at='none',tok='',us='',pw='';
    if(user!==null){const i=user.indexOf(':');at='basic';us=i<0?user:user.slice(0,i);pw=i<0?'':user.slice(i+1)}
    apply({method,url:u,headers:headers.join('\n'),bodyType:bt,body,authType:at,token:tok,user:us,pass:pw,follow,insecure,timeout:$('#ht-timeout').value});
    save();
    setMsg('ok','Imported '+method+' '+u+(headers.length?' with '+headers.length+' header'+(headers.length>1?'s':''):''));
    subTab(body?'body':'headers');
    return true;
  }
  $('#ht-imp').addEventListener('click',()=>{const t=prompt('Paste a curl command');if(t)importCurl(t)});
  url.addEventListener('paste',e=>{
    const t=(e.clipboardData||window.clipboardData).getData('text');
    if(/^\s*curl\s/.test(t)){e.preventDefault();importCurl(t)}
  });

  /* ---------- cURL and Python export ---------- */
  const sq=t=>"'"+String(t).replace(/'/g,"'\\''")+"'";
  function toCurl(){
    const q=build();
    const parts=['curl'];
    if(!(q.method==='GET'||q.method==='POST'&&q.body))parts.push('-X '+q.method);
    parts.push(sq(q.url));
    q.headers.forEach(([k,v])=>parts.push('-H '+sq(k+': '+v)));
    if(q.body)parts.push('--data-raw '+sq(q.body));
    if(q.follow)parts.push('-L');
    if(q.insecure)parts.push('-k');
    return {text:parts.join(' \\\n  '),missing:q.missing};
  }
  function toPython(){
    const q=build();
    const L=['import requests','','resp = requests.request(','    '+JSON.stringify(q.method)+',','    '+JSON.stringify(q.url)+','];
    if(q.headers.length){
      const o={};q.headers.forEach(([k,v])=>o[k]=v);
      L.push('    headers='+JSON.stringify(o,null,4).replace(/\n/g,'\n    ')+',');
    }
    if(q.body){
      let isJson=false;try{JSON.parse(q.body);isJson=q.headers.some(([k,v])=>/^content-type$/i.test(k)&&/json/i.test(v))}catch(e){}
      L.push('    data='+JSON.stringify(q.body)+(isJson?'  # JSON text, sent as is':'')+',');
    }
    if(!q.follow)L.push('    allow_redirects=False,');
    if(q.insecure)L.push('    verify=False,');
    L.push('    timeout='+q.timeout+',',')','print(resp.status_code)','print(resp.text)');
    return {text:L.join('\n'),missing:q.missing};
  }
  const exp=(f,what)=>{const r=f();copy(r.text,what+' copied'+(r.missing.length?' (unknown vars left as {{…}})':''))};
  $('#ht-curl').addEventListener('click',()=>exp(toCurl,'cURL'));
  $('#ht-py').addEventListener('click',()=>exp(toPython,'Python'));

  /* ---------- panes and toggles ---------- */
  function subTab(s){seg('#ht-sub','s',s);p.querySelectorAll('.ht-pane').forEach(x=>x.classList.toggle('hide',x.dataset.s!==s))}
  function setBody(b){bodyType=b;seg('#ht-bt','b',b);bTa.disabled=b==='none';$('#ht-bfmt').classList.toggle('hide',b!=='json')}
  function setAuth(a){authType=a;seg('#ht-at','a',a);$('#ht-a-bearer').classList.toggle('hide',a!=='bearer');$('#ht-a-basic').classList.toggle('hide',a!=='basic')}
  p.querySelectorAll('#ht-sub button').forEach(b=>b.addEventListener('click',()=>subTab(b.dataset.s)));
  p.querySelectorAll('#ht-bt button').forEach(b=>b.addEventListener('click',()=>{setBody(b.dataset.b);save()}));
  p.querySelectorAll('#ht-at button').forEach(b=>b.addEventListener('click',()=>{setAuth(b.dataset.a);save()}));
  p.querySelectorAll('#ht-rv button').forEach(b=>b.addEventListener('click',()=>{resView=b.dataset.r;seg('#ht-rv','r',resView);show()}));
  $('#ht-bfmt').addEventListener('click',()=>{try{bTa.value=JSON.stringify(JSON.parse(bTa.value),null,2);save();setMsg('','')}catch(e){setMsg('','Body is not valid JSON: '+e.message)}});
  $('#ht-send').addEventListener('click',send);
  $('#ht-copy').addEventListener('click',()=>{
    if(!last)return;
    copy(resView==='headers'?last.headers.map(([k,v])=>k+': '+v).join('\n'):(()=>{const t=bodyText();try{return JSON.stringify(JSON.parse(t),null,2)}catch(e){return t}})(),'Response copied');
  });
  $('#ht-json').addEventListener('click',()=>{if(last)Bench.toJson(bodyText())});
  p.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();send()}});
  url.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.metaKey&&!e.ctrlKey){e.preventDefault();send()}});
  p.addEventListener('input',e=>{if(e.target===vTa){try{localStorage.setItem(K.vars,vTa.value)}catch(err){}}else save()});
  p.addEventListener('change',save);

  apply(load(K.draft));
  try{vTa.value=localStorage.getItem(K.vars)||''}catch(e){}
  // Do not contact the proxy just because the tab opened. On the hosted page the browser asks for
  // local-network permission the first time it is contacted, so that should happen only on Send.
  Bench.onShow.http=()=>{url.focus()};
  // Used by the Cmd+K launcher and smart paste.
  Bench.http={
    importCurl:t=>{Bench.show('http');importCurl(t)},
    open:u=>{Bench.show('http');apply({...state(),method:'GET',url:u,bodyType:'none'});save();setMsg('info','Press Enter to send')},
    history:()=>load(K.hist)||[],
    restore:x=>{Bench.show('http');apply(x);save()}
  };
})();
