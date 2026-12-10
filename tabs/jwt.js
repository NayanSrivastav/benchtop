/* JWT tab: decode a token, show readable expiry times, and check HS256/384/512 signatures locally. */
(()=>{
  const p=$('#p-jwt');
  p.innerHTML=`<div class="tool"><div class="cols">
    <div class="col">
      <div class="lbl">Token<span class="sp"></span><button id="jwt-clear">Clear</button></div>
      <textarea id="jwt-in" spellcheck="false" placeholder="Paste a JWT, or a whole Authorization: Bearer line"></textarea>
      <div id="jwt-status"></div>
      <div class="lbl">Signature check (HS256, HS384, HS512)</div>
      <div class="opts">
        <input type="text" id="jwt-secret" placeholder="Secret" autocomplete="off" spellcheck="false" style="flex:1">
        <label class="chk"><input type="checkbox" id="jwt-b64"> Secret is Base64</label>
      </div>
      <div class="msg info" id="jwt-vmsg"></div>
    </div>
    <div class="stack">
      <div><div class="lbl">Header<span class="sp"></span><button id="jwt-hcopy">Copy</button></div><pre class="box jhl" id="jwt-h"></pre></div>
      <div><div class="lbl">Payload<span class="sp"></span><button id="jwt-tojson">Open in JSON tab</button><button id="jwt-pcopy">Copy</button></div><pre class="box jhl" id="jwt-p"></pre></div>
      <div id="jwt-times"></div>
      <div><div class="lbl">Signature</div><pre class="box" id="jwt-s"></pre></div>
    </div>
  </div></div>`;

  const tok=$('#jwt-in'),status=$('#jwt-status'),vmsg=$('#jwt-vmsg'),secret=$('#jwt-secret');
  const boxH=$('#jwt-h'),boxP=$('#jwt-p'),boxS=$('#jwt-s'),times=$('#jwt-times');
  let headerText='',payloadText='',ticket=0;

  const b64Bytes=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/').replace(/\s+/g,'');s+='='.repeat((4-s.length%4)%4);return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
  const b64urlOf=bytes=>{let b='';bytes.forEach(x=>b+=String.fromCharCode(x));return btoa(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
  const decodeJson=s=>JSON.parse(new TextDecoder().decode(b64Bytes(s)));

  function rel(sec){
    const a=Math.abs(sec);
    const units=[['day',86400],['hour',3600],['minute',60],['second',1]];
    for(const[n,s]of units)if(a>=s){const v=Math.floor(a/s);return v+' '+n+(v===1?'':'s')}
    return '0 seconds';
  }

  function chip(kind,text){return h('span','chip '+kind,text)}

  function clearAll(){
    boxH.textContent=boxP.textContent=boxS.textContent='';
    status.replaceChildren();times.replaceChildren();vmsg.textContent='';headerText=payloadText='';
  }

  function fail(text){clearAll();const m=h('div','msg',text);status.append(m)}

  function render(){
    const raw=tok.value.trim()
      .replace(/^authorization:\s*/i,'').replace(/^bearer\s+/i,'')
      .replace(/^["']|["']$/g,'').replace(/\s+/g,'');
    if(!raw){clearAll();return}
    const segs=raw.split('.');
    if(segs.length===5){fail('This looks like an encrypted token (JWE, 5 parts). Its contents cannot be read without the key.');return}
    if(segs.length<2||segs.length>3){fail('A JWT has 3 parts separated by dots (header.payload.signature). This has '+segs.length+'.');return}

    let header,payload;
    try{header=decodeJson(segs[0])}catch(e){fail('The first part is not valid Base64URL JSON, so this is not a JWT header.');return}
    status.replaceChildren();
    headerText=JSON.stringify(header,null,2);
    boxH.innerHTML=Bench.hl(headerText);
    try{payload=decodeJson(segs[1]);payloadText=JSON.stringify(payload,null,2);boxP.innerHTML=Bench.hl(payloadText)}
    catch(e){
      payload=null;
      try{payloadText=new TextDecoder().decode(b64Bytes(segs[1]))}catch(x){payloadText='(could not decode)'}
      boxP.textContent=payloadText;
    }
    let sigBytes='';
    try{sigBytes='\n('+b64Bytes(segs[2]).length+' bytes)'}catch(e){sigBytes='\n(not valid Base64URL)'}
    boxS.textContent=segs[2]?segs[2]+sigBytes:'(none, this token is unsigned)';

    // Status chips and readable times.
    const now=Math.floor(Date.now()/1000);
    const chips=h('div','opts');
    if(typeof header.alg==='string'){
      chips.append(chip(header.alg.toLowerCase()==='none'?'bad':'ok','alg: '+header.alg));
      if(header.alg.toLowerCase()==='none')chips.append(chip('bad','unsigned'));
    }
    if(payload&&typeof payload==='object'){
      const exp=payload.exp,nbf=payload.nbf;
      if(typeof exp==='number'){
        if(exp<now)chips.append(chip('bad','Expired '+rel(now-exp)+' ago'));
        else if(typeof nbf==='number'&&nbf>now)chips.append(chip('warn','Not valid yet, starts in '+rel(nbf-now)));
        else chips.append(chip('ok','Valid, expires in '+rel(exp-now)));
      }else if(typeof nbf==='number'&&nbf>now)chips.append(chip('warn','Not valid yet, starts in '+rel(nbf-now)));
      else chips.append(chip('warn','No expiry (exp) claim'));
    }
    status.append(chips);

    times.replaceChildren();
    if(payload&&typeof payload==='object'){
      const rows=[];
      for(const k of['iat','nbf','exp','auth_time']){
        if(typeof payload[k]==='number'){
          const d=new Date(payload[k]*1000);
          if(!isNaN(d))rows.push([k,d.toLocaleString()+'   ('+d.toISOString()+')']);
        }
      }
      if(rows.length){
        times.append(h('div','lbl','Times'));
        const t=h('table','kv');
        for(const[k,v]of rows){const tr=h('tr');tr.append(h('td','',k),h('td','',v));t.append(tr)}
        times.append(t);
      }
    }
    verify(segs,header);
  }

  async function verify(segs,header){
    const my=++ticket;
    const say=(kind,text)=>{if(my!==ticket)return;vmsg.className='msg '+kind;vmsg.textContent=text};
    if(!segs[2]){say('info','No signature part to check.');return}
    const m=/^HS(256|384|512)$/.exec(header.alg||'');
    if(!m){say('info','This token uses '+(header.alg||'an unknown algorithm')+'. Only HS256, HS384 and HS512 can be checked here.');return}
    if(!secret.value){say('info','Enter the secret to check the signature.');return}
    if(!(window.crypto&&crypto.subtle)){say('warn','This browser context has no Web Crypto, so the signature cannot be checked.');return}
    try{
      const keyBytes=$('#jwt-b64').checked?b64Bytes(secret.value):new TextEncoder().encode(secret.value);
      const key=await crypto.subtle.importKey('raw',keyBytes,{name:'HMAC',hash:'SHA-'+m[1]},false,['sign']);
      const sig=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(segs[0]+'.'+segs[1])));
      if(b64urlOf(sig)===segs[2])say('ok','Signature is valid for this secret.');
      else say('','Signature does not match this secret.');
    }catch(e){say('','Could not check the signature: '+e.message)}
  }

  tok.addEventListener('input',render);
  secret.addEventListener('input',render);
  $('#jwt-b64').addEventListener('change',render);
  $('#jwt-clear').addEventListener('click',()=>{tok.value='';render();tok.focus()});
  $('#jwt-hcopy').addEventListener('click',()=>{if(headerText)copy(headerText,'Header copied')});
  $('#jwt-pcopy').addEventListener('click',()=>{if(payloadText)copy(payloadText,'Payload copied')});
  $('#jwt-tojson').addEventListener('click',()=>{if(payloadText)Bench.toJson(payloadText)});
})();
