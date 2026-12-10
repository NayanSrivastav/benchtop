/* JSON tab: tree viewer, raw editor, search. Markup lives in index.html (#p-json). */
const CHUNK=200;
const VIEWMAX=600;
const JSONLIKE=/^\s*[\[{]/;
let parsedStr=false,root=null,curFmt='JSON',source='',matches=[],mi=-1;


// <parser>
// Hand-written parser so big integers (above 2^53) keep their exact digits.
// Numbers and strings stay as text, and objects keep key order and duplicate keys.
const NUM=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
function parseJSON(text){
  let i=0,count=0,maxDepth=0;
  const n=text.length;
  const fail=m=>{throw{pos:i,msg:m}};
  const ws=()=>{while(i<n){const c=text.charCodeAt(i);if(c===32||c===10||c===13||c===9)i++;else break}};
  function str(){
    const s=i;i++;let esc=false;
    for(;;){
      if(i>=n){i=s;fail('Unterminated string')}
      const c=text.charCodeAt(i);
      if(c===34)break;
      if(c===92){esc=true;i+=2;continue}
      i++;
    }
    const raw=text.slice(s+1,i);i++;
    if(!esc)return raw;
    try{return JSON.parse('"'+raw+'"')}catch(e){i=s;fail('Bad escape or control character in string')}
  }
  function val(depth){
    ws();if(i>=n)fail('Unexpected end of input');
    count++;if(depth>maxDepth)maxDepth=depth;
    const c=text[i];
    if(c==='{'){
      i++;const kids=[],node={t:'o',v:kids};
      ws();if(text[i]==='}'){i++;return node}
      for(;;){
        ws();if(text[i]!=='"')fail('Expected a quoted key');
        const k=str();ws();if(text[i]!==':')fail('Expected ":"');i++;
        const ch=val(depth+1);ch.k=k;ch.p=node;kids.push(ch);ws();
        if(text[i]===','){i++;continue}
        if(text[i]==='}'){i++;return node}
        fail('Expected "," or "}"');
      }
    }
    if(c==='['){
      i++;const kids=[],node={t:'a',v:kids};
      ws();if(text[i]===']'){i++;return node}
      for(;;){
        const ch=val(depth+1);ch.k=kids.length;ch.p=node;kids.push(ch);ws();
        if(text[i]===','){i++;continue}
        if(text[i]===']'){i++;return node}
        fail('Expected "," or "]"');
      }
    }
    if(c==='"')return{t:'s',v:str()};
    if(text.startsWith('true',i)){i+=4;return{t:'b',v:'true'}}
    if(text.startsWith('false',i)){i+=5;return{t:'b',v:'false'}}
    if(text.startsWith('null',i)){i+=4;return{t:'z',v:'null'}}
    NUM.lastIndex=i;const m=NUM.exec(text);
    if(m){
      i+=m[0].length;const node={t:'n',v:m[0]};
      if(/^-?\d+$/.test(m[0])&&!Number.isSafeInteger(Number(m[0])))node.big=true;
      return node;
    }
    fail('Unexpected character "'+c+'"');
  }
  const r=val(0);ws();
  if(i<n)fail('Unexpected content after the JSON value');
  return{root:r,count,maxDepth};
}

function parseJSONL(text){
  const kids=[],root={t:'a',v:kids};let count=1,depth=0;
  for(const line of text.split('\n')){
    if(!line.trim())continue;
    let r;try{r=parseJSON(line)}catch(e){return null}
    r.root.k=kids.length;r.root.p=root;kids.push(r.root);
    count+=r.count;if(r.maxDepth+1>depth)depth=r.maxDepth+1;
  }
  return kids.length>1?{root,count,maxDepth:depth}:null;
}

function ser(node,ind){
  const go=(n,lv)=>{
    if(n.t==='o'||n.t==='a'){
      if(!n.v.length)return n.t==='o'?'{}':'[]';
      const pad=ind?'\n'+' '.repeat(ind*(lv+1)):'',end=ind?'\n'+' '.repeat(ind*lv):'';
      const parts=n.v.map(c=>pad+(n.t==='o'?JSON.stringify(c.k)+(ind?': ':':'):'')+go(c,lv+1));
      return(n.t==='o'?'{':'[')+parts.join(',')+end+(n.t==='o'?'}':']');
    }
    return n.t==='s'?JSON.stringify(n.v):n.v;
  };
  return go(node,0);
}
// </parser>

const isC=n=>n.t==='o'||n.t==='a';

function pathOf(n){
  const p=[];
  for(let x=n;x&&x.p;x=x.p)p.push(typeof x.k==='number'?'['+x.k+']':/^[A-Za-z_$][\w$]*$/.test(x.k)?'.'+x.k:'['+JSON.stringify(x.k)+']');
  return'$'+p.reverse().join('');
}

// ---------- tree rendering (children are built lazily, 200 at a time) ----------
function build(n){
  const wrap=h('div','node'),row=h('div','row');
  row._n=n;n.row=row;n.wrap=wrap;
  fillRow(n);wrap.append(row);return wrap;
}

function fillRow(n){
  const r=n.row;r.replaceChildren();
  // The toggle stays in its own column and the text sits in a second one, so a long key or value wraps under itself.
  const body=h('span','rc');
  r.append(h('span','tog',isC(n)&&n.v.length?(n.open?'▾':'▸'):''),body);
  if(n.k!==undefined){
    body.append(h('span',typeof n.k==='number'?'idx':'key',String(n.k)),h('span','colon',':'));
  }
  if(isC(n)){
    const len=n.v.length;
    body.append(h('span','sum',n.t==='o'?'{'+len+'}':'['+len+']'));
    if(!n.open&&len){
      const pv=n.t==='o'?n.v.slice(0,5).map(c=>c.k).join(', ')+(len>5?', …':''):'';
      if(pv)body.append(h('span','pre',pv.length>120?pv.slice(0,120)+'…':pv));
    }
  }else{
    const cls=n.t==='s'?'str':n.t==='n'?'num':n.t==='b'?'bool':'null';
    if(n.t==='s'){
      const long=n.v.length>VIEWMAX&&!n.full;
      body.append(h('span',cls,'"'+(long?n.v.slice(0,VIEWMAX):n.v)+'"'));
      if(long){const m=h('span','more','… '+n.v.length.toLocaleString()+' chars, show all');m.dataset.a='full';body.append(m)}
    }else body.append(h('span',cls,n.v));
    if(n.big)body.append(h('span','badge','beyond 2^53, exact digits'));
  }
  const acts=h('span','acts');
  for(const[a,label]of[['path','path'],['copy','copy'],...(n.p?[['remove','remove']]:[])]){const b=h('span','act'+(a==='remove'?' rm':''),label);b.dataset.a=a;acts.append(b)}
  if(n.t==='s'&&JSONLIKE.test(n.v)){const b=h('span','act','parse as JSON');b.dataset.a='parse';acts.append(b)}
  body.append(acts);
}

function setOpen(n,open){
  if(!isC(n)||!n.v.length)return;
  n.open=open;
  if(open&&!n.kids){n.kids=h('div','kids');n.shown=0;n.wrap.append(n.kids);renderMore(n,CHUNK)}
  if(n.kids)n.kids.hidden=!open;
  fillRow(n);
}

function renderMore(n,upto){
  const end=Math.min(upto,n.v.length);
  if(n.moreEl){n.moreEl.remove();n.moreEl=null}
  const frag=document.createDocumentFragment();
  for(;n.shown<end;n.shown++)frag.append(build(n.v[n.shown]));
  n.kids.append(frag);
  if(n.shown<n.v.length){
    const left=n.v.length-n.shown;
    const m=h('div','moreRow','Show '+Math.min(CHUNK,left)+' more ('+left.toLocaleString()+' remaining)');
    m._n=n;n.moreEl=m;n.kids.append(m);
  }
}

function expandTo(n,depth,b){
  if(depth<=0||!isC(n)||!n.v.length||b.n<=0)return;
  setOpen(n,true);b.n-=Math.min(n.v.length,CHUNK);
  for(let i=0;i<n.shown;i++)expandTo(n.v[i],depth-1,b);
}

function collapseAll(n){
  if(n.kids)for(let i=0;i<n.shown;i++)collapseAll(n.v[i]);
  if(n.open)setOpen(n,false);
}

function reveal(n){
  const chain=[];for(let x=n;x;x=x.p)chain.unshift(x);
  for(let i=0;i<chain.length-1;i++){
    const par=chain[i],ch=chain[i+1];
    if(!par.open)setOpen(par,true);
    const idx=typeof ch.k==='number'?ch.k:par.v.indexOf(ch);
    if(par.shown<=idx)renderMore(par,idx+1);
  }
  const r=n.row;
  r.scrollIntoView({block:'center'});
  r.classList.remove('flash');void r.offsetWidth;r.classList.add('flash');
}

function removeNode(n){
  const par=n.p;if(!par)return;
  const i=par.v.indexOf(n);if(i<0)return;
  par.v.splice(i,1);n.wrap.remove();
  if(par.t==='a')for(let j=i;j<par.v.length;j++){par.v[j].k=j;if(par.v[j].row)fillRow(par.v[j])}
  if(i<par.shown)par.shown--;
  if(!par.v.length){if(par.kids){par.kids.remove();par.kids=null;par.moreEl=null}par.open=false}
  else if(par.kids)renderMore(par,par.shown);
  fillRow(par);
  const q=$('#q').value.trim();if(q)runSearch(q);
  if(parsedStr)toast('Removed from the view only. Raw pane unchanged because a string was expanded.');
  else if(curFmt==='JSON'){$('#ta').value=ser(root,2);renderHL(-1);toast('Removed '+pathOf(n))}
  else if(curFmt==='JSON Lines'){$('#ta').value=root.v.map(c=>ser(c,0)).join('\n');renderHL(-1);toast('Removed')}
  else toast('Removed from the view only. Raw pane unchanged.');
}

// Drops every null from the tree, then drops objects and arrays that the removal left empty.
// Containers that were already empty stay. The top value, and each JSON Lines row, stays even if it ends up empty.
function cleanNulls(){
  let nulls=0,emptied=0;
  const walk=n=>{
    // The tree is rebuilt afterwards, so forget the old DOM state of every container.
    n.kids=null;n.moreEl=null;n.open=false;n.shown=0;
    const kept=[];
    for(const c of n.v){
      if(c.t==='z'){nulls++;continue}
      if(isC(c)){
        const had=c.v.length;
        walk(c);
        if(had&&!c.v.length){emptied++;continue}
      }
      kept.push(c);
    }
    n.v=kept;
    if(n.t==='a')kept.forEach((c,i)=>c.k=i);
  };
  if(!isC(root))return{nulls:0,emptied:0};
  if(curFmt==='JSON Lines'){
    root.kids=null;root.moreEl=null;root.open=false;root.shown=0;
    const rows=[];
    for(const r of root.v){
      if(r.t==='z'){nulls++;continue}
      if(isC(r))walk(r);
      rows.push(r);
    }
    root.v=rows;rows.forEach((r,i)=>r.k=i);
  }else walk(root);
  return{nulls,emptied};
}

function syncRawAfterEdit(){
  if(parsedStr)return false;
  if(curFmt==='JSON'){$('#ta').value=ser(root,2);renderHL(-1);return true}
  if(curFmt==='JSON Lines'){$('#ta').value=root.v.map(c=>ser(c,0)).join('\n');renderHL(-1);return true}
  return false;
}

function removeNulls(){
  if(!root)return;
  const r=cleanNulls();
  if(!r.nulls){toast('No nulls found');return}
  const tree=$('#tree');
  tree.replaceChildren(build(root));
  expandTo(root,2,{n:300});
  const q=$('#q').value.trim();runSearch(q);
  const synced=syncRawAfterEdit();
  toast('Removed '+r.nulls.toLocaleString()+' null'+(r.nulls===1?'':'s')+(r.emptied?' and '+r.emptied.toLocaleString()+' emptied container'+(r.emptied===1?'':'s'):'')+(synced?'':'. View only, raw pane unchanged'));
}

function parseString(n){
  parsedStr=true;
  let r;try{r=parseJSON(n.v)}catch(e){toast('That string is not valid JSON');return}
  const c=r.root;
  if(n.kids){n.kids.remove();n.kids=null;n.moreEl=null}
  n.t=c.t;n.v=c.v;n.big=c.big;n.open=false;n.full=false;
  if(isC(c))c.v.forEach(ch=>ch.p=n);
  fillRow(n);
  if(isC(n))setOpen(n,true);
}

$('#tree').addEventListener('click',e=>{
  const more=e.target.closest('.moreRow');
  if(more){renderMore(more._n,more._n.shown+CHUNK);return}
  const row=e.target.closest('.row');if(!row)return;
  const n=row._n,a=e.target.dataset.a;
  if(a==='path')copy(pathOf(n),'Path copied: '+pathOf(n));
  else if(a==='copy')copy(n.t==='s'?n.v:ser(n,2),'Copied');
  else if(a==='parse')parseString(n);
  else if(a==='remove')removeNode(n);
  else if(a==='full'){n.full=true;fillRow(n)}
  else if(isC(n)&&n.v.length)setOpen(n,!n.open);
});

// ---------- search ----------
function runSearch(q){
  matches=[];mi=-1;
  if(root&&q){
    const needle=q.toLowerCase(),stack=[root];
    while(stack.length&&matches.length<1000){
      const n=stack.pop();
      const km=typeof n.k==='string'&&n.k.toLowerCase().includes(needle);
      const vm=!isC(n)&&n.v.toLowerCase().includes(needle);
      if(km||vm)matches.push(n);
      if(isC(n))for(let i=n.v.length-1;i>=0;i--)stack.push(n.v[i]);
    }
  }
  drawResults(q);
}

function drawResults(q){
  const box=$('#results');
  if(!q){box.classList.add('hide');box.replaceChildren();return}
  box.classList.remove('hide');box.replaceChildren();
  box.append(h('div','resHead',matches.length?(matches.length>=1000?'1000+ matches (showing the first 1000)':matches.length+' matches')+'. Enter for next, Shift+Enter for previous.':'No matches'));
  const frag=document.createDocumentFragment();
  matches.forEach((n,i)=>{
    const d=h('div','res');d.dataset.i=i;
    d.append(h('span','p',pathOf(n)),h('span','v',isC(n)?(n.t==='o'?'{…}':'[…]'):n.t==='s'?'"'+n.v.slice(0,120)+'"':n.v));
    frag.append(d);
  });
  box.append(frag);
}

function goMatch(i){
  if(!matches.length)return;
  mi=(i+matches.length)%matches.length;
  reveal(matches[mi]);
  const box=$('#results');
  box.querySelectorAll('.res.on').forEach(e=>e.classList.remove('on'));
  const el=box.querySelector('.res[data-i="'+mi+'"]');
  if(el){el.classList.add('on');el.scrollIntoView({block:'nearest'})}
}

$('#results').addEventListener('click',e=>{const d=e.target.closest('.res');if(d)goMatch(+d.dataset.i)});
let qt;
$('#q').addEventListener('input',e=>{clearTimeout(qt);qt=setTimeout(()=>runSearch(e.target.value.trim()),200)});
$('#q').addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();if(!matches.length)runSearch(e.target.value.trim());goMatch(e.shiftKey?mi-1:mi+1)}
  else if(e.key==='Escape'){e.target.value='';runSearch('');e.target.blur()}
});

// ---------- loading ----------
function showView(v){
  $('#tree').classList.toggle('hide',v!=='tree');
  $('#empty').classList.toggle('hide',v==='tree');
  $('#treeTools').classList.toggle('hide',v!=='tree');
  if(v!=='tree')$('#results').classList.add('hide');
}

// ---------- raw pane highlighting (colored <pre> under a transparent textarea) ----------
const TOK=/("(?:[^"\\\n]|\\.)*"?)(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}\[\]]/g;
function renderHL(errPos){
  if(window.rawFindRefresh)rawFindRefresh();
  const ta=$('#ta'),t=ta.value,ed=$('#editor');
  let lines=1;for(let i=t.indexOf('\n');i>-1;i=t.indexOf('\n',i+1))lines++;
  $('#gutter').textContent=Array.from({length:lines},(_,i)=>i+1).join('\n');
  if(t.length>300000){ed.classList.add('plain');return}
  ed.classList.remove('plain');
  const one=(s,c)=>s?(c?'<span class="'+c+'">'+esc(s)+'</span>':esc(s)):'';
  const emit=(seg,cls,start)=>{
    if(errPos>=start&&errPos<start+seg.length){
      const a=errPos-start;
      return one(seg.slice(0,a),cls)+'<span class="err">'+esc(seg.slice(a,a+1))+'</span>'+one(seg.slice(a+1),cls);
    }
    return one(seg,cls);
  };
  let out='',last=0,depth=0,m;TOK.lastIndex=0;
  while((m=TOK.exec(t))){
    if(m.index>last)out+=emit(t.slice(last,m.index),'',last);
    const tok=m[0];
    if(m[1]!==undefined){
      out+=emit(m[1],m[2]?'key':'str',m.index);
      if(m[2])out+=emit(m[2],'',m.index+m[1].length);
    }else if(tok==='{'||tok==='['){out+=emit(tok,'b'+(depth%4),m.index);depth++}
    else if(tok==='}'||tok===']'){depth=Math.max(0,depth-1);out+=emit(tok,'b'+(depth%4),m.index)}
    else out+=emit(tok,tok==='null'?'null':/^[tf]/.test(tok)?'bool':'num',m.index);
    last=m.index+tok.length;
  }
  if(last<t.length)out+=emit(t.slice(last),'',last);
  if(errPos===t.length)out+='<span class="err"> </span>';
  $('#hl').innerHTML=out+'\n';
}
$('#ta').addEventListener('scroll',()=>{const ta=$('#ta');$('#hl').scrollTop=$('#hl2').scrollTop=ta.scrollTop;$('#hl').scrollLeft=$('#hl2').scrollLeft=ta.scrollLeft;$('#gutter').scrollTop=ta.scrollTop});

function showError(text,e){
  let pos=e.pos||0,msg=e.msg||String(e.message||e);
  const before=text.slice(0,pos).split('\n');
  const line=before.length,col=before[before.length-1].length+1;
  const lineText=text.split('\n')[line-1]||'';
  const clip=lineText.length>160?lineText.slice(Math.max(0,col-60),col+60):lineText;
  $('#err').textContent='Line '+line+', column '+col+': '+msg+'\n'+clip;
  renderHL(pos);
  $('#status').textContent=root?'Parse error, showing the last valid result':'Parse error';
  if(!root)showView('input');
}

function fmtBytes(b){return b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(1)+' MB'}

function load(text){
  text=text.replace(/^﻿/,'');
  $('#err').textContent='';
  renderHL(-1);
  if(!text.trim()){root=null;$('#tree').replaceChildren();showView('input');$('#status').textContent='Ready';return}
  const t0=performance.now();
  let res=null,fmt='JSON',err=null;
  try{res=parseJSON(text)}catch(e){
    err=e instanceof RangeError?{pos:0,msg:'Nesting is too deep to parse'}:e;
    if(text.indexOf('\n')>-1){const j=parseJSONL(text);if(j){res=j;fmt='JSON Lines';err=null}}
  }
  if(err||!res){showError(text,err||{msg:'Unknown error'});return}
  if(res.root.t==='s'&&JSONLIKE.test(res.root.v)){
    try{const inner=parseJSON(res.root.v);res=inner;fmt='JSON (unwrapped from a string)'}catch(e){}
  }
  source=text;curFmt=fmt;parsedStr=false;root=res.root;root.p=null;delete root.k;
  const tree=$('#tree');tree.replaceChildren(build(root));
  expandTo(root,2,{n:300});
  $('#q').value='';runSearch('');
  showView('tree');tree.scrollTop=0;
  $('#status').textContent=fmt+'  ·  '+fmtBytes(new Blob([text]).size)+'  ·  '+res.count.toLocaleString()+' values  ·  depth '+res.maxDepth+'  ·  parsed in '+Math.round(performance.now()-t0)+' ms';
}

// ---------- misc ----------

$('#bFormat').onclick=()=>{
  if(!root)return;
  if(curFmt!=='JSON'){toast('Format only applies to plain JSON');return}
  $('#ta').value=ser(root,2);renderHL(-1);toast('Raw pane formatted');
};
$('#bNulls').onclick=removeNulls;
$('#bRaw').onclick=()=>{$('#left').classList.toggle('hide');$('#splitter').classList.toggle('hide',$('#left').classList.contains('hide'))};

// ---------- draggable divider between the raw pane and the tree ----------
(()=>{
  const left=$('#left'),sp=$('#splitter'),split=$('#split');
  const setW=px=>{const total=split.clientWidth;left.style.width=Math.min(Math.max(px,180),total-240)+'px'};
  try{const w=+localStorage.getItem('jv-left');if(w)setW(w)}catch(e){}
  sp.addEventListener('pointerdown',e=>{sp.setPointerCapture(e.pointerId);sp.classList.add('on');document.body.classList.add('resizing')});
  sp.addEventListener('pointermove',e=>{if(!sp.hasPointerCapture(e.pointerId))return;setW(e.clientX-split.getBoundingClientRect().left)});
  const end=e=>{
    if(!sp.hasPointerCapture(e.pointerId))return;
    sp.releasePointerCapture(e.pointerId);sp.classList.remove('on');document.body.classList.remove('resizing');
    try{localStorage.setItem('jv-left',left.getBoundingClientRect().width)}catch(x){}
  };
  sp.addEventListener('pointerup',end);sp.addEventListener('pointercancel',end);
  sp.addEventListener('dblclick',()=>{left.style.width='45%';try{localStorage.removeItem('jv-left')}catch(e){}});
  addEventListener('resize',()=>{if(left.style.width.endsWith('px'))setW(parseFloat(left.style.width))});
})();
$('#bExp').onclick=()=>{const b={n:5000};expandTo(root,Infinity,b);toast(b.n<=0?'Expanded the first ~5000 nodes, open the rest by hand':'Expanded')};
$('#bCol').onclick=()=>{collapseAll(root);setOpen(root,true)};
$('#bPretty').onclick=()=>copy(ser(root,2),'Pretty JSON copied');
$('#bMin').onclick=()=>copy(ser(root,0),'Minified JSON copied');

let at;
$('#ta').addEventListener('input',()=>{renderHL(-1);clearTimeout(at);at=setTimeout(()=>load($('#ta').value),300)});
$('#ta').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();load($('#ta').value)}});

document.addEventListener('paste',e=>{
  if(Bench.active!=='json')return;
  if(e.target===$('#ta')||e.target===$('#q'))return;
  const t=e.clipboardData.getData('text');
  if(t){e.preventDefault();$('#ta').value=t;load(t)}
});

document.addEventListener('keydown',e=>{
  if(Bench.active==='json'&&e.key==='/'&&!/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)&&root){e.preventDefault();$('#q').focus()}
});

async function openFile(f){if(!f)return;const t=await f.text();const big=t.length>2000000;$('#ta').value=big?'':t;$('#ta').placeholder=big?'File is '+fmtBytes(t.length)+', too large to show raw. Parsed view only.':'';load(t)}
$('#file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''};
let dc=0;
addEventListener('dragenter',e=>{e.preventDefault();if(Bench.active!=='json')return;dc++;document.body.classList.add('drag')});
addEventListener('dragleave',e=>{dc--;if(dc<=0){dc=0;document.body.classList.remove('drag')}});
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();if(Bench.active!=='json')return;dc=0;document.body.classList.remove('drag');openFile(e.dataTransfer.files[0])});

// The jv shell helper injects window.__PRELOAD__ (base64 text) into a temp copy of this page.
if(window.__PRELOAD__){
  try{
    const t=new TextDecoder().decode(Uint8Array.from(atob(window.__PRELOAD__.data),c=>c.charCodeAt(0)));
    const big=t.length>2000000;
    $('#ta').value=big?'':t;
    if(big)$('#ta').placeholder='Input is '+fmtBytes(t.length)+', too large to show raw. Parsed view only.';
    if(window.__PRELOAD__.name)document.title=window.__PRELOAD__.name+' - Benchtop';
    load(t);
  }catch(e){toast('Could not load the passed input')}
}

// ---------- find in the raw pane: Cmd+F while focus is in the raw text, highlights every match ----------
(()=>{
  const bar=$('#rfind'),q=$('#rq'),cnt=$('#rcount'),ta=$('#ta'),hl2=$('#hl2');
  const MAX=5000;
  let pos=[],cur=-1,matchCase=false;

  const isOpen=()=>!bar.classList.contains('hide');

  function scan(){
    pos=[];
    const n=q.value;if(!n)return;
    const hay=matchCase?ta.value:ta.value.toLowerCase(),nd=matchCase?n:n.toLowerCase();
    for(let i=hay.indexOf(nd);i>-1&&pos.length<MAX;i=hay.indexOf(nd,i+nd.length))pos.push(i);
  }

  function paint(){
    const t=ta.value,len=q.value.length;
    if(!pos.length){hl2.textContent='';cnt.textContent=q.value?'No matches':'';return}
    let out='',last=0;
    pos.forEach((p,i)=>{out+=esc(t.slice(last,p))+'<mark'+(i===cur?' class="cur"':'')+'>'+esc(t.slice(p,p+len))+'</mark>';last=p+len});
    hl2.innerHTML=out+esc(t.slice(last))+'\n';
    cnt.textContent=(cur+1)+' / '+pos.length+(pos.length>=MAX?'+':'');
  }

  function reveal(){
    const m=hl2.querySelector('mark.cur');if(!m)return;
    ta.scrollTop=Math.max(0,m.offsetTop-ta.clientHeight/2);
    ta.scrollLeft=Math.max(0,m.offsetLeft-ta.clientWidth/2);
    // keep the color layers and line numbers aligned right away instead of waiting for the scroll event
    $('#hl').scrollTop=hl2.scrollTop=$('#gutter').scrollTop=ta.scrollTop;
    $('#hl').scrollLeft=hl2.scrollLeft=ta.scrollLeft;
  }

  function go(i){
    if(!pos.length)return;
    cur=(i+pos.length)%pos.length;paint();reveal();
  }

  function search(){
    scan();
    // start at the first match at or after the caret
    cur=pos.length?Math.max(0,pos.findIndex(p=>p>=ta.selectionStart)):-1;
    if(cur<0&&pos.length)cur=0;
    paint();reveal();
  }

  function open(){
    bar.classList.remove('hide');
    const sel=ta.value.slice(ta.selectionStart,ta.selectionEnd);
    if(sel&&sel.length<100&&!sel.includes('\n'))q.value=sel;
    q.focus();q.select();
    if(q.value)search();
  }

  function close(){
    bar.classList.add('hide');pos=[];cur=-1;hl2.textContent='';cnt.textContent='';
    ta.focus();
  }

  // renderHL calls this on every change to the raw text so the marks never go stale
  window.rawFindRefresh=()=>{
    if(!isOpen())return;
    scan();
    if(cur>=pos.length)cur=pos.length-1;
    if(pos.length&&cur<0)cur=0;
    paint();
  };

  q.addEventListener('input',search);
  q.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();go(cur+(e.shiftKey?-1:1))}
    else if(e.key==='Escape'){e.preventDefault();close()}
  });
  $('#rnext').onclick=()=>go(cur+1);
  $('#rprev').onclick=()=>go(cur-1);
  $('#rx').onclick=close;
  $('#rcase').onclick=e=>{matchCase=!matchCase;e.currentTarget.classList.toggle('on',matchCase);search()};

  document.addEventListener('keydown',e=>{
    if(Bench.active!=='json'||!(e.metaKey||e.ctrlKey))return;
    const left=$('#left');
    if(e.key==='f'){
      // Raw pane focused (or no tree yet): find in raw text. Otherwise: the tree search box.
      if(left.contains(document.activeElement)||!root){
        if(left.classList.contains('hide'))return;
        e.preventDefault();open();
      }else{e.preventDefault();$('#q').focus();$('#q').select()}
    }else if(e.key==='g'&&isOpen()){e.preventDefault();go(cur+(e.shiftKey?-1:1))}
  });
})();
