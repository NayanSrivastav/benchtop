/* Base64 tab: encode and decode text, UTF-8 safe, with URL-safe and padding options. */
(()=>{
  const p=$('#p-b64');
  p.innerHTML=`<div class="tool">
    <div class="opts">
      <div class="seg" id="b64-mode"><button data-m="e" class="on">Encode</button><button data-m="d">Decode</button></div>
      <label class="chk"><input type="checkbox" id="b64-url"> URL-safe (- and _)</label>
      <label class="chk"><input type="checkbox" id="b64-pad" checked> Padding (=)</label>
      <span class="sp"></span>
      <button id="b64-swap" title="Move the output into the input and flip the mode">Swap</button>
    </div>
    <div class="cols">
      <div class="col"><div class="lbl">Input</div><textarea id="b64-in" spellcheck="false" placeholder="Type or paste text to encode, or Base64 to decode"></textarea></div>
      <div class="col">
        <div class="lbl">Output<span class="sp"></span><button id="b64-json" class="hide">Open in JSON tab</button><button id="b64-copy">Copy</button></div>
        <textarea id="b64-out" readonly spellcheck="false"></textarea>
        <div class="msg" id="b64-msg"></div>
      </div>
    </div>
  </div>`;

  const inp=$('#b64-in'),out=$('#b64-out'),msg=$('#b64-msg'),jsonBtn=$('#b64-json');
  let mode='e';

  function bytesToB64(bytes){
    let bin='';
    for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
    return btoa(bin);
  }

  function setMsg(kind,text){msg.className='msg '+kind;msg.textContent=text}

  function run(){
    setMsg('','');jsonBtn.classList.add('hide');
    const v=inp.value;
    if(!v){out.value='';return}
    try{
      if(mode==='e'){
        const bytes=new TextEncoder().encode(v);
        let b=bytesToB64(bytes);
        if($('#b64-url').checked)b=b.replace(/\+/g,'-').replace(/\//g,'_');
        if(!$('#b64-pad').checked)b=b.replace(/=+$/,'');
        out.value=b;
        setMsg('info',bytes.length+' bytes in, '+b.length+' characters out');
      }else{
        let s=v.trim().replace(/^data:[^,]*;base64,/i,'').replace(/\s+/g,'');
        s=s.replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
        if(/[^A-Za-z0-9+/]/.test(s))throw new Error('Not valid Base64: found a character outside A-Z a-z 0-9 + / - _ =');
        if(s.length%4===1)throw new Error('Not valid Base64: the length is impossible (one stray character at the end)');
        s+='='.repeat((4-s.length%4)%4);
        const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        let text,lossy=false;
        try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
        catch(e){text=new TextDecoder().decode(bytes);lossy=true}
        out.value=text;
        setMsg(lossy?'warn':'info',lossy?bytes.length+' bytes, but not valid UTF-8 (probably binary). Bad bytes show as the replacement character.':bytes.length+' bytes decoded');
        if(!lossy&&/^\s*[\[{]/.test(text))jsonBtn.classList.remove('hide');
      }
    }catch(e){out.value='';setMsg('',e.message)}
  }

  function setMode(m){
    mode=m;
    p.querySelectorAll('#b64-mode button').forEach(b=>b.classList.toggle('on',b.dataset.m===m));
    $('#b64-url').disabled=$('#b64-pad').disabled=m==='d';
    run();
  }

  p.querySelectorAll('#b64-mode button').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.m)));
  inp.addEventListener('input',run);
  $('#b64-url').addEventListener('change',run);
  $('#b64-pad').addEventListener('change',run);
  $('#b64-swap').addEventListener('click',()=>{inp.value=out.value;setMode(mode==='e'?'d':'e')});
  $('#b64-copy').addEventListener('click',()=>{if(out.value)copy(out.value,'Output copied')});
  jsonBtn.addEventListener('click',()=>Bench.toJson(out.value));
})();
