/* Image tab: compress, resize and convert images in this tab with the browser's own encoders. Nothing is uploaded.
   Redrawing through a canvas also drops EXIF metadata such as GPS location and camera details.
   Animated GIFs keep only their first frame. */
(()=>{
  const p=$('#p-image');
  const probe=document.createElement('canvas');probe.width=probe.height=1;
  const AVIF=probe.toDataURL('image/avif').startsWith('data:image/avif');
  const ENC=new Set(['image/jpeg','image/png','image/webp'].concat(AVIF?['image/avif']:[]));
  const EXT={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'};
  const LOSSY=new Set(['image/jpeg','image/webp','image/avif']);

  p.innerHTML=`<div class="tool">
    <div class="opts">
      <span class="lbl">Format</span>
      <div class="seg" id="im-fmt"><button data-f="same" class="on" title="Keep JPEG, PNG and WebP as they are; other types become PNG">Same</button><button data-f="image/webp">WebP</button><button data-f="image/jpeg">JPEG</button><button data-f="image/png">PNG</button>${AVIF?'<button data-f="image/avif">AVIF</button>':''}</div>
      <label class="chk" id="im-ql">Quality <input type="range" id="im-q" min="10" max="100" value="80"> <b id="im-qv">80</b></label>
      <label class="chk">Max width <input type="text" id="im-w" placeholder="any" style="width:64px"></label>
      <label class="chk">Max height <input type="text" id="im-h" placeholder="any" style="width:64px"></label>
      <span class="sp"></span>
      <label class="btn">Add images<input type="file" id="im-file" accept="image/*" multiple hidden></label>
      <button id="im-all" class="primary">Download all</button>
      <button id="im-clr">Clear</button>
    </div>
    <div class="msg info" id="im-sum"></div>
    <div class="im-grid" id="im-list"></div>
  </div>`;

  const list=$('#im-list'),sum=$('#im-sum');
  let fmt='same',items=[],gen=0,timer=null;

  const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
  const opts=()=>({q:+$('#im-q').value/100,mw:parseInt($('#im-w').value,10)||Infinity,mh:parseInt($('#im-h').value,10)||Infinity});

  async function decode(file){
    try{return await createImageBitmap(file,{imageOrientation:'from-image'})}
    catch(e){ // SVG and a few other types need an <img> to decode
      const u=URL.createObjectURL(file),img=new Image();
      img.src=u;
      try{await img.decode()}finally{URL.revokeObjectURL(u)}
      if(!img.naturalWidth)throw new Error('This image has no size (an SVG without width and height?)');
      return img;
    }
  }

  async function encode(it,o,g){
    const type=fmt==='same'?(ENC.has(it.file.type)?it.file.type:'image/png'):fmt;
    const s=Math.min(1,o.mw/it.w,o.mh/it.h),w=Math.max(1,Math.round(it.w*s)),hh=Math.max(1,Math.round(it.h*s));
    const c=document.createElement('canvas');c.width=w;c.height=hh;
    const x=c.getContext('2d');
    if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,w,hh)} // JPEG has no transparency
    x.imageSmoothingQuality='high';
    x.drawImage(it.src,0,0,w,hh);
    const blob=await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('The browser could not encode '+type)),type,o.q));
    if(g!==gen)return;
    // Same type, same size and no smaller: the original is already the better file.
    const keep=blob.size>=it.file.size&&blob.type===it.file.type&&w===it.w&&hh===it.h;
    it.out=keep?it.file:blob;it.kept=keep;it.ow=w;it.oh=hh;it.err='';
    if(it.outUrl)URL.revokeObjectURL(it.outUrl);
    it.outUrl=URL.createObjectURL(it.out);
  }

  async function runAll(){
    const g=++gen,o=opts();
    $('#im-ql').style.opacity=fmt==='image/png'?.45:1;
    for(const it of items){
      if(!it.src)continue;
      try{await encode(it,o,g)}catch(e){it.err=e.message}
      if(g!==gen)return;
      renderCard(it);
    }
    renderSum();
  }
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(runAll,200)};

  function outName(it){
    const base=it.file.name.replace(/\.[^.]+$/,'')||'image',ext=EXT[it.out.type]||'img';
    return it.kept?it.file.name:base+(it.out.type===it.file.type?'-min':'')+'.'+ext;
  }
  function download(it){
    if(!it.out)return;
    const a=document.createElement('a');a.href=it.outUrl;a.download=outName(it);document.body.append(a);a.click();a.remove();
  }
  async function copyImg(it){
    try{
      let b=it.out;
      if(b.type!=='image/png'){ // the clipboard only takes PNG
        const bm=await createImageBitmap(b),c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;
        c.getContext('2d').drawImage(bm,0,0);b=await new Promise(r=>c.toBlob(r,'image/png'));
      }
      await navigator.clipboard.write([new ClipboardItem({'image/png':b})]);
      toast('Image copied (as PNG)');
    }catch(e){toast('Copy failed: '+e.message)}
  }

  function renderCard(it){
    let card=it.card;
    if(!card){
      card=it.card=h('div','im-card');
      card.innerHTML=`<div class="im-th" title="Click to compare with the original"><img alt=""><span class="im-tag">Optimized</span></div>
        <div class="im-info"><b></b><span class="im-d"></span><span class="im-s"></span></div>
        <div class="im-acts"><button class="im-dl">Download</button><button class="im-cp">Copy</button><span class="sp"></span><button class="im-x" title="Remove">&times;</button></div>`;
      card.querySelector('.im-th').addEventListener('click',()=>{it.showOrig=!it.showOrig;renderCard(it)});
      card.querySelector('.im-dl').addEventListener('click',()=>download(it));
      card.querySelector('.im-cp').addEventListener('click',()=>copyImg(it));
      card.querySelector('.im-x').addEventListener('click',()=>remove(it));
      list.append(card);
    }
    card.querySelector('b').textContent=it.file.name;
    card.querySelector('b').title=it.file.name;
    const img=card.querySelector('img'),tag=card.querySelector('.im-tag'),d=card.querySelector('.im-d'),s=card.querySelector('.im-s');
    if(it.err){d.textContent='';s.innerHTML='<span class="chip bad">Failed</span> '+esc(it.err);img.removeAttribute('src');return}
    if(!it.out){d.textContent='Working…';return}
    const want=it.showOrig?it.inUrl:it.outUrl;
    if(img.getAttribute('src')!==want)img.src=want;
    tag.textContent=it.showOrig?'Original':it.kept?'Original kept':'Optimized';
    d.textContent=`${it.w}×${it.h}${it.ow!==it.w||it.oh!==it.h?' → '+it.ow+'×'+it.oh:''} · ${(EXT[it.file.type]||it.file.type.replace('image/','')||'?').toUpperCase()} → ${(EXT[it.out.type]||'?').toUpperCase()}`;
    const pct=Math.round((1-it.out.size/it.file.size)*100);
    s.innerHTML=`${size(it.file.size)} → <b class="im-new">${size(it.out.size)}</b> `+(it.kept?'<span class="chip warn">already smaller than any re-encode</span>':`<span class="chip ${pct>0?'ok':'bad'}">${pct>0?'−'+pct:'+'+(-pct)}%</span>`);
  }
  function renderSum(){
    const done=items.filter(i=>i.out);
    if(!items.length){sum.textContent='';list.innerHTML='<div class="im-drop" id="im-drop">Drop, paste (Cmd+V) or add images.<br><span class="note">JPEG, PNG, WebP, GIF, SVG, BMP, AVIF. They are processed in this tab and never uploaded. Metadata such as GPS location is removed.</span></div>';$('#im-drop').addEventListener('click',()=>$('#im-file').click());return}
    const a=done.reduce((t,i)=>t+i.file.size,0),b=done.reduce((t,i)=>t+i.out.size,0);
    sum.textContent=`${items.length} image${items.length>1?'s':''} · ${size(a)} → ${size(b)}`+(a?` · saved ${Math.max(0,Math.round((1-b/a)*100))}%`:'')+(LOSSY.has(fmt)||fmt==='same'?'':' · PNG is lossless, so the quality slider does not apply');
  }

  async function add(files){
    const fresh=[...files].filter(f=>f&&/^image\//.test(f.type));
    if(!fresh.length){toast('No images found');return}
    if(!items.length)list.innerHTML='';
    for(const f of fresh){
      const it={file:f,inUrl:URL.createObjectURL(f)};
      items.push(it);renderCard(it);
      try{it.src=await decode(f);it.w=it.src.width||it.src.naturalWidth;it.h=it.src.height||it.src.naturalHeight}
      catch(e){it.err=e.message||'Could not read this image';renderCard(it)}
    }
    runAll();
  }
  function remove(it){
    items=items.filter(x=>x!==it);
    it.card.remove();
    URL.revokeObjectURL(it.inUrl);if(it.outUrl)URL.revokeObjectURL(it.outUrl);
    if(it.src&&it.src.close)it.src.close();
    renderSum();
  }

  p.querySelectorAll('#im-fmt button').forEach(b=>b.addEventListener('click',()=>{
    fmt=b.dataset.f;p.querySelectorAll('#im-fmt button').forEach(x=>x.classList.toggle('on',x===b));runAll();
  }));
  $('#im-q').addEventListener('input',()=>{$('#im-qv').textContent=$('#im-q').value;schedule()});
  $('#im-w').addEventListener('input',schedule);
  $('#im-h').addEventListener('input',schedule);
  $('#im-file').addEventListener('change',e=>{add(e.target.files);e.target.value=''});
  $('#im-clr').addEventListener('click',()=>{[...items].forEach(remove)});
  $('#im-all').addEventListener('click',async()=>{
    const ready=items.filter(i=>i.out);
    if(!ready.length){toast('Nothing to download yet');return}
    for(const it of ready){download(it);await new Promise(r=>setTimeout(r,250))}
  });

  document.addEventListener('paste',e=>{
    if(Bench.active!=='image')return;
    const files=[...(e.clipboardData?.items||[])].filter(i=>i.kind==='file').map(i=>i.getAsFile());
    if(files.length){e.preventDefault();add(files)}
  });
  addEventListener('dragover',e=>{if(Bench.active==='image'){e.preventDefault();p.classList.add('dropping')}});
  addEventListener('dragleave',e=>{if(!e.relatedTarget)p.classList.remove('dropping')});
  addEventListener('drop',e=>{if(Bench.active!=='image')return;e.preventDefault();p.classList.remove('dropping');add(e.dataTransfer.files)});

  renderSum();
  Bench.image={add:files=>{Bench.show('image');add(files)}};
})();
