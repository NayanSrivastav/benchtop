/* Notes tab: a small rich text editor. Markdown-style shortcuts as you type, a selection toolbar, autosave.
   Notes save to this browser, and to files in a folder you pick once (~/tools/benchtop/notes, pushed to GitHub). */
(()=>{
  const p=$('#p-notes');
  p.innerHTML=`<div class="ne">
    <aside class="ne-side">
      <div class="ne-side-top"><input id="ne-q" type="search" placeholder="Filter notes" autocomplete="off"><button id="ne-new" title="New note">New</button><button id="ne-sel" title="Select notes to delete">Select</button></div>
      <div class="ne-bulk hide" id="ne-bulk">
        <span id="ne-count"></span><span class="sp"></span><button id="ne-done" title="Leave selection (Esc)">Done</button><i class="br"></i>
        <button id="ne-all">Select all</button><button id="ne-bdel" class="rm">Delete</button><button id="ne-wipe" class="rm">Delete all</button>
      </div>
      <div class="ne-list" id="ne-list"></div>
      <div class="ne-disk" id="ne-disk"></div>
    </aside>
    <div class="ne-main">
      <div class="bar">
        <button id="ne-side-t" title="Show or hide the note list (Cmd+\\)">Notes list</button>
        <span class="sp"></span>
        <button id="ne-md">Copy Markdown</button>
        <button id="ne-txt">Copy text</button>
        <button id="ne-dl">Download .md</button>
        <button id="ne-del">Delete</button>
      </div>
      <div class="ne-scroll" id="ne-scroll"><div class="ne-ed" id="ne-ed" contenteditable="true" spellcheck="true"></div></div>
      <footer id="ne-status"></footer>
    </div>
    <div class="ne-tb hide" id="ne-tb">
      <button data-c="bold" title="Bold (Cmd+B)"><b>B</b></button>
      <button data-c="italic" title="Italic (Cmd+I)"><i>I</i></button>
      <button data-c="underline" title="Underline (Cmd+U)"><u>U</u></button>
      <button data-c="strikeThrough" title="Strikethrough (Cmd+Shift+X)"><s>S</s></button>
      <button data-c="code" title="Inline code (Cmd+E)" class="mono">&lt;/&gt;</button>
      <button data-c="link" title="Link (Cmd+K)">Link</button>
      <i class="sep"></i>
      <button data-c="h1" title="Heading 1 (Cmd+Alt+1)">H1</button>
      <button data-c="h2" title="Heading 2 (Cmd+Alt+2)">H2</button>
      <button data-c="quote" title="Quote">&ldquo;</button>
      <button data-c="ul" title="Bulleted list (Cmd+Shift+8)">&bull;</button>
      <button data-c="ol" title="Numbered list (Cmd+Shift+7)">1.</button>
      <button data-c="todo" title="Checklist (Cmd+Shift+9)">&#9745;</button>
    </div>
  </div>`;

  const KEY='bench-notes';
  const WELCOME='<h1>Notes</h1><p>Type to start. Everything saves in this browser as you go, and nothing leaves this tab.</p>'
    +'<h3>Shortcuts as you type</h3><ul><li><code>#</code>, <code>##</code> or <code>###</code> then a space for a heading</li>'
    +'<li><code>-</code> or <code>1.</code> then a space for a list, <code>[]</code> for a checklist</li>'
    +'<li><code>&gt;</code> then a space for a quote, <code>```</code> for a code block</li>'
    +'<li><code>**bold**</code>, <code>*italic*</code>, <code>~~strike~~</code> and <code>`code`</code></li></ul>'
    +'<h3>Keys</h3><ul><li>Cmd+B, I, U for bold, italic, underline. Cmd+Shift+X strike, Cmd+E code, Cmd+K link</li>'
    +'<li>Cmd+Alt+1, 2, 3 for headings and Cmd+Alt+0 for plain text</li>'
    +'<li>Tab and Shift+Tab nest list items. Cmd+Enter starts a new paragraph below</li>'
    +'<li>Select text for the formatting bar. Cmd+click opens a link. Cmd+\\ hides the note list</li></ul>'
    +'<ul class="todo"><li class="done">Open the Notes tab</li><li>Write something</li></ul>';

  const ed=$('#ne-ed'),tb=$('#ne-tb'),scroller=$('#ne-scroll');
  let notes=[],cur=null,saveT=0,dirty=false,busy=false,lastRange=null,selecting=false;
  // Select mode: list clicks tick notes for bulk delete instead of opening them. Holds note ids.
  let picking=false;const picked=new Set();

  const cmd=(c,v)=>document.execCommand(c,false,v);
  const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const elOf=n=>n&&(n.nodeType===3?n.parentNode:n);
  const BLOCK=/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE)$/;
  function blockOf(n){for(n=elOf(n);n&&n!==ed;n=n.parentNode)if(BLOCK.test(n.nodeName))return n;return null}
  function sel(){const s=getSelection();return s.rangeCount&&ed.contains(s.anchorNode)?s:null}
  function selectRange(r){const s=getSelection();s.removeAllRanges();s.addRange(r)}
  function caretAt(node,atEnd){const r=document.createRange();r.selectNodeContents(node);r.collapse(!atEnd);selectRange(r)}
  function textBefore(block,s){const r=document.createRange();r.setStart(block,0);r.setEnd(s.anchorNode,s.anchorOffset);return r}
  function listOf(s){const l=elOf(s.anchorNode).closest('ul,ol');return l&&ed.contains(l)?l:null}

  // ---------- storage ----------
  // localStorage always holds a copy, so the tab opens instantly and other Benchtop windows stay in step.
  // `deleted` remembers notes removed while the notes folder was not available, so their files get removed later.
  let deleted={};
  function loadStore(){
    try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&Array.isArray(s.notes)){notes=s.notes;deleted=s.deleted||{};return s.cur}}catch(e){}
    return null;
  }
  function store(){
    try{localStorage.setItem(KEY,JSON.stringify({notes,cur:cur&&cur.id,deleted}))}
    catch(e){if(!online)toast('Could not save: browser storage is full or blocked')}
  }

  // ---------- disk ----------
  // You pick ~/tools/benchtop/notes once and Chrome remembers it. Each note is one .html file there, and update_zshrc
  // pushes the folder to GitHub. Chrome may ask again to allow access on a later visit; that is one click, not a picker.
  // Nothing runs in the background: the folder is read when the tab gains focus and written when a note saves.
  const FS='showDirectoryPicker' in window;
  let dir=null,online=false,syncing=null;const queue={};
  function idb(fn){
    return new Promise((ok,no)=>{
      const r=indexedDB.open('bench-notes',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('kv');
      r.onerror=()=>no(r.error);
      r.onsuccess=()=>{const t=r.result.transaction('kv','readwrite'),q=fn(t.objectStore('kv'));t.oncomplete=()=>ok(q.result);t.onerror=()=>no(t.error)};
    });
  }
  const savedDir=()=>idb(st=>st.get('dir')).catch(()=>null);

  const attr=t=>String(t).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  const unattr=t=>t.replace(/&lt;/g,'<').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  // A small standalone page, so a note also opens on its own in a browser.
  function toFile(n){
    return '<!doctype html>\n<html><head><meta charset="utf-8">\n<meta name="title" content="'+attr(n.title)+'">\n<meta name="updated" content="'+n.updated+'">\n'
      +'<title>'+attr(n.title||'Untitled')+'</title></head>\n<body>\n'+n.html+'\n</body></html>\n';
  }
  function fromFile(id,text,mtime){
    const meta=k=>(new RegExp('<meta name="'+k+'" content="([^"]*)">').exec(text)||[])[1];
    const m=/<body>\n([\s\S]*)\n<\/body>/.exec(text);
    return {id,title:unattr(meta('title')||''),updated:+meta('updated')||mtime,html:m?m[1]:''};
  }
  // Files are named after the title so they are easy to find, plus the note's id so names never clash and a
  // rename keeps the same note: "meeting-notes--mvlgbhhbcicj.html". Older files named just "<id>.html" still load.
  const FILE=/^(?:.*--)?([a-z0-9]{1,40})\.html$/;
  const slug=t=>(t||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,60).replace(/-+$/,'')||'untitled';
  const fileName=n=>slug(n.title)+'--'+n.id+'.html';
  const names={};   // note id -> its file name on disk right now
  const rmFile=async name=>{try{await dir.removeEntry(name)}catch(e){if(e.name!=='NotFoundError')throw e}};
  const api={
    async list(){
      const out=new Map();
      for await(const[name,fh]of dir.entries()){
        const m=FILE.exec(name);if(!m||fh.kind!=='file')continue;
        const f=await fh.getFile(),n=fromFile(m[1],await f.text(),f.lastModified),o=out.get(n.id);
        // Two files for one note means a rename was cut short. Keep the newer one.
        if(o&&o.updated>=n.updated){await rmFile(name);continue}
        if(o)await rmFile(names[n.id]);
        out.set(n.id,n);names[n.id]=name;
      }
      return [...out.values()];
    },
    // Writes the new name first and removes the old one after, so a failed rename never loses the note.
    async put(n){
      const name=fileName(n),old=names[n.id];
      const w=await(await dir.getFileHandle(name,{create:true})).createWritable();await w.write(toFile(n));await w.close();
      names[n.id]=name;
      if(old&&old!==name)await rmFile(old);
    },
    async del(id){if(names[id]){await rmFile(names[id]);delete names[id]}},
  };
  const body=n=>({id:n.id,title:n.title,updated:n.updated,html:n.html});
  // Writes for one note run in order. A failure usually means access was taken away; the next sync redoes what it missed.
  function send(id,job){queue[id]=(queue[id]||Promise.resolve()).then(job).catch(()=>{if(online){online=false;renderDisk()}})}
  function putNote(n){if(online){const b=body(n);send(n.id,()=>api.put(b))}}
  function dropNote(id){
    deleted[id]=1;
    if(online)send(id,()=>api.del(id).then(()=>{delete deleted[id];store()}));
  }

  // The button under the note list: set up the folder, or allow it again after Chrome asks.
  async function renderDisk(){
    const box=$('#ne-disk');box.replaceChildren();
    if(!FS)return;
    const d=dir||await savedDir();
    if(online){const t=h('span','note','Saving to '+d.name+'/');t.title='Each note is a file in this folder';box.append(t);return}
    const b=h('button','',d?'Allow notes folder':'Save notes to disk…');
    b.title=d?'Chrome needs your OK to use the '+d.name+' folder again':'Pick ~/tools/benchtop/notes. Chrome remembers it.';
    b.onclick=d?()=>allow(d):pick;
    box.append(b);
  }
  async function allow(d){
    if(await d.requestPermission({mode:'readwrite'})==='granted'){dir=d;sync()}
  }
  async function pick(){
    let d;
    try{d=await showDirectoryPicker({id:'bench-notes',mode:'readwrite',startIn:'documents'})}catch(e){return}
    if(d.name!=='notes'&&!confirm('Only ~/tools/benchtop/notes gets pushed to GitHub. Save notes in "'+d.name+'" anyway?'))return;
    await idb(st=>st.put(d,'dir')).catch(()=>toast('Could not remember the folder'));
    dir=d;sync();
  }
  async function reconnect(){
    const d=FS&&await savedDir();
    if(d&&await d.queryPermission({mode:'readwrite'})==='granted'){dir=d;sync()}
    else renderDisk();
  }

  // Merges this browser's notes with the files on disk. For a note on both sides the newer copy wins and is written back.
  function sync(){
    if(syncing)return syncing;
    return syncing=(async()=>{
      if(!dir)throw new Error('no folder');
      await Promise.all(Object.values(queue));
      const disk=(await api.list()).filter(d=>!deleted[d.id]);
      for(const id of Object.keys(deleted)){await api.del(id);delete deleted[id]}
      if(dirty)save();
      const mine=new Map(notes.map(n=>[n.id,n])),merged=[],up=[];
      for(const d of disk){
        const m=mine.get(d.id);mine.delete(d.id);
        if(m&&m.updated>d.updated){merged.push(m);up.push(m)}
        else{
          merged.push(m&&m.updated===d.updated?m:d);
          if(names[d.id]!==fileName(d))up.push(d);   // an older file name, or the title changed: rename it
        }
      }
      // Notes only this browser has. Blank ones stay local until something is typed in them.
      for(const m of mine.values()){merged.push(m);if(m.title)up.push(m)}
      for(const n of up)await api.put(body(n));
      online=true;
      const id=cur&&cur.id,before=cur&&cur.html;
      notes=merged;
      cur=notes.find(n=>n.id===id)||null;
      if(!cur)open(null);
      else{
        if(!dirty&&cur.html!==before){ed.innerHTML=cur.html;fixEmpty()}
        store();renderList();
      }
    })().catch(()=>{online=false}).finally(()=>{syncing=null;stats();renderDisk()});
  }
  const sorted=()=>notes.slice().sort((a,b)=>b.updated-a.updated);
  function titleOf(){
    for(const b of ed.children){const t=b.textContent.replace(/​/g,'').trim();if(t)return t.slice(0,80)}
    return '';
  }

  function schedule(){dirty=true;clearTimeout(saveT);saveT=setTimeout(save,400)}
  function save(){
    clearTimeout(saveT);
    if(!cur)return;
    const html=ed.innerHTML;
    if(html!==cur.html){cur.html=html;cur.title=titleOf();cur.updated=Date.now();store();putNote(cur);renderList()}
    dirty=false;stats();
  }
  function stats(){
    const t=ed.innerText.replace(/​/g,''),w=(t.match(/\S+/g)||[]).length;
    const st=$('#ne-status');
    st.textContent=w+(w===1?' word':' words')+' · '+t.replace(/\s/g,'').length+' characters'+(dirty?'':online?' · Saved to disk':' · Saved in this browser only');
    st.title=online?'Saved as a file in the notes folder. update_zshrc pushes it to GitHub when a shell starts'
      :'Use the button under the note list to save notes to disk';
  }

  function when(t){
    const d=new Date(t),n=new Date();
    if(d.toDateString()===n.toDateString())return d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
    return d.toLocaleDateString([],{month:'short',day:'numeric',year:d.getFullYear()===n.getFullYear()?undefined:'numeric'});
  }
  function visible(){
    const q=$('#ne-q').value.trim().toLowerCase();
    return sorted().filter(n=>!q||(n.title||'').toLowerCase().includes(q)||n.html.replace(/<[^>]+>/g,' ').toLowerCase().includes(q));
  }
  function renderList(){
    const list=$('#ne-list'),shown=visible();
    list.replaceChildren();
    for(const n of shown){
      const it=h('div','ne-item'+(n===cur?' on':'')+(picked.has(n.id)?' picked':''));
      it.append(h('b','',n.title||'Untitled'),h('span','',when(n.updated)));
      if(picking){
        const c=h('input','ne-pick');c.type='checkbox';c.checked=picked.has(n.id);c.tabIndex=-1;
        it.prepend(c);
        it.onclick=()=>{picked.has(n.id)?picked.delete(n.id):picked.add(n.id);renderList()};
      }else{
        const x=h('button','ne-x','×');
        x.title='Delete note';
        x.onclick=e=>{e.stopPropagation();del(n)};
        it.append(x);
        it.onclick=()=>open(n.id,true);
      }
      list.append(it);
    }
    if(!list.firstChild)list.append(h('div','note ne-none',$('#ne-q').value.trim()?'No matches':'No notes'));
    p.classList.toggle('picking',picking);
    $('#ne-bulk').classList.toggle('hide',!picking);
    if(!picking)return;
    // Ids can go stale when another window deletes notes, so count only notes that still exist.
    const k=notes.filter(n=>picked.has(n.id)).length;
    $('#ne-count').textContent=k+' selected';
    $('#ne-bdel').disabled=!k;
    $('#ne-bdel').textContent=k?'Delete '+k:'Delete';
    $('#ne-all').textContent=shown.length&&shown.every(n=>picked.has(n.id))?'Select none':'Select all';
  }
  function setPicking(on){picking=on;picked.clear();renderList()}

  function open(id,focus){
    if(dirty)save();
    if(!notes.length)notes.push({id:uid(),html:'<p><br></p>',title:'',updated:Date.now()});
    cur=notes.find(n=>n.id===id)||sorted()[0];
    ed.innerHTML=cur.html||'<p><br></p>';
    fixEmpty();lastRange=null;store();renderList();stats();
    scroller.scrollTop=0;
    if(focus){ed.focus();caretAt(ed.lastElementChild||ed,true)}
  }
  function newNote(){
    if(dirty)save();
    const n={id:uid(),html:'<p><br></p>',title:'',updated:Date.now()};
    notes.push(n);$('#ne-q').value='';
    open(n.id,true);
  }
  // Deletes the given notes after asking. They may include the open note or not.
  function removeNotes(list,question){
    if(!list.length||!confirm(question+' This cannot be undone.'))return;
    const gone=new Set(list);
    if(cur&&gone.has(cur)){clearTimeout(saveT);dirty=false}
    else if(dirty)save();
    notes=notes.filter(n=>!gone.has(n));
    for(const n of gone)dropNote(n.id);
    picking=false;picked.clear();
    if(!cur||gone.has(cur)){cur=null;open(null)}
    else{store();renderList()}
  }
  function del(n){
    if(n)removeNotes([n],'Delete "'+((n===cur?titleOf():n.title)||'Untitled')+'"?');
  }
  function delPicked(){
    const list=notes.filter(n=>picked.has(n.id));
    removeNotes(list,list.length===1?'Delete "'+(list[0].title||'Untitled')+'"?':'Delete '+list.length+' notes?');
  }
  function delAll(){
    removeNotes(notes.slice(),notes.length===1?'Delete your only note?':'Delete all '+notes.length+' notes?');
  }

  // Keeps at least one paragraph in the editor and drives the placeholder.
  function fixEmpty(){
    if(!ed.textContent&&!ed.querySelector('p,h1,h2,h3,ul,ol,pre,blockquote,li')){ed.innerHTML='<p><br></p>';caretAt(ed.firstChild,false)}
    const f=ed.firstElementChild;
    ed.classList.toggle('empty',ed.children.length===1&&f.nodeName==='P'&&!ed.textContent);
  }

  // ---------- markdown-style shortcuts while typing ----------
  function autoformat(ch){
    const s=sel();if(!s||!s.isCollapsed||s.anchorNode.nodeType!==3)return;
    const blk=blockOf(s.anchorNode);
    if(!blk||blk.closest('pre'))return;
    if(ch===' '){
      const m=/^(#{1,3}|[-*+]|1[.)]|>|\[[ xX]?\]) $/.exec(textBefore(blk,s).toString().replace(/ /g,' '));
      if(m&&blockRule(m[1],blk,s))return;
    }
    if(ch==='`'&&textBefore(blk,s).toString()==='```'&&blk.nodeName!=='LI'){
      selectRange(textBefore(blk,s));cmd('delete');toPre();return;
    }
    inlineRule(s.anchorNode,s.anchorOffset,ch);
  }

  function blockRule(tok,blk,s){
    const inLi=blk.nodeName==='LI'||!!blk.closest('li'),todo=tok[0]==='[';
    if(inLi&&!todo)return false;
    selectRange(textBefore(blk,s));cmd('delete');
    if(tok[0]==='#')cmd('formatBlock','<h'+tok.length+'>');
    else if(tok==='>')cmd('formatBlock','<blockquote>');
    else if(tok[0]==='1')cmd('insertOrderedList');
    else if(!todo)cmd('insertUnorderedList');
    else{
      const l=sel()&&listOf(sel());
      if(!l||l.nodeName!=='UL')cmd('insertUnorderedList');
      const ul=sel()&&listOf(sel()),li=sel()&&elOf(sel().anchorNode).closest('li');
      if(ul)ul.classList.add('todo');
      if(li&&/x/i.test(tok))li.classList.add('done');
    }
    return true;
  }

  function toPre(){
    cmd('formatBlock','<pre>');
    const pre=blockOf(getSelection().anchorNode);
    // A code block at the very end needs a paragraph after it, or there is nowhere to click below.
    if(pre&&pre.nodeName==='PRE'&&!pre.nextElementSibling){const np=h('p');np.innerHTML='<br>';pre.after(np)}
  }

  const INLINE=[
    ['*',/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/,'bold',2],
    ['*',/(?:^|[^*])\*([^*\s](?:[^*]*[^*\s])?)\*$/,'italic',1],
    ['~',/~~([^~\s](?:[^~]*[^~\s])?)~~$/,'strikeThrough',2],
    ['`',/`([^`]+)`$/,'code',1],
  ];
  function inlineRule(node,off,ch){
    const t=node.data.slice(0,off);
    for(const[c,re,kind,mk]of INLINE){
      if(c!==ch)continue;
      const m=re.exec(t);if(!m)continue;
      const inner=m[1],r=document.createRange();
      r.setStart(node,off-inner.length-2*mk);r.setEnd(node,off);selectRange(r);
      if(kind==='code'){cmd('insertHTML','<code>'+esc(inner)+'</code>​');return}
      cmd('insertText',inner);
      const s=getSelection(),n=s.anchorNode,o=s.anchorOffset;
      if(n.nodeType!==3||o<inner.length)return;
      const r2=document.createRange();r2.setStart(n,o-inner.length);r2.setEnd(n,o);selectRange(r2);
      cmd(kind);
      // Turn the style off again so the next character typed is plain.
      getSelection().collapseToEnd();cmd(kind);
      return;
    }
  }

  // ---------- commands shared by the toolbar and the keyboard ----------
  function act(c){
    ed.focus();
    const s=sel();if(!s)return;
    const blk=blockOf(s.anchorNode),list=listOf(s);
    if(/^(bold|italic|underline|strikeThrough)$/.test(c))cmd(c);
    else if(/^(h[123]|p)$/.test(c))cmd('formatBlock',blk&&blk.nodeName===c.toUpperCase()&&c!=='p'?'<p>':'<'+c+'>');
    else if(c==='quote')cmd('formatBlock',blk&&blk.closest('blockquote')?'<p>':'<blockquote>');
    else if(c==='ul'&&list&&list.classList.contains('todo'))list.classList.remove('todo');
    else if(c==='ul')cmd('insertUnorderedList');
    else if(c==='ol')cmd('insertOrderedList');
    else if(c==='todo'){
      if(list&&list.nodeName==='UL')list.classList.toggle('todo');
      else{cmd('insertUnorderedList');const l=sel()&&listOf(sel());if(l)l.classList.add('todo')}
    }
    else if(c==='code'){
      const code=elOf(s.anchorNode).closest('code');
      if(code&&ed.contains(code)){const r=document.createRange();r.selectNode(code);selectRange(r);cmd('insertText',code.textContent.replace(/​/g,''))}
      else if(!s.isCollapsed)cmd('insertHTML','<code>'+esc(s.toString())+'</code>');
    }
    else if(c==='link')link(s);
    schedule();updateTb();
  }

  function link(s){
    const a=elOf(s.anchorNode).closest('a'),r=s.getRangeAt(0).cloneRange();
    const url=prompt('Link address (leave empty to remove the link)',a?a.getAttribute('href'):'https://');
    ed.focus();selectRange(r);
    if(url===null)return;
    const u=url.trim();
    if(!u){if(a){const ar=document.createRange();ar.selectNode(a);selectRange(ar)}cmd('unlink');return}
    if(/^\s*(javascript|data|vbscript):/i.test(u)){toast('That kind of link is not allowed');return}
    if(r.collapsed)cmd('insertHTML','<a href="'+esc(u).replace(/"/g,'&quot;')+'">'+esc(u)+'</a>');
    else cmd('createLink',u);
  }

  function newParaBelow(){
    const s=sel();if(!s)return;
    let n=s.anchorNode;while(n.parentNode!==ed)n=n.parentNode;
    const np=h('p');np.innerHTML='<br>';n.after(np);caretAt(np,false);schedule();
  }

  // ---------- events ----------
  ed.addEventListener('input',e=>{
    if(!busy){
      busy=true;
      try{
        if(e.inputType==='insertText'&&e.data)autoformat(e.data);
        else if(e.inputType==='insertParagraph'){const s=sel(),li=s&&elOf(s.anchorNode).closest('li');if(li)li.classList.remove('done')}
      }finally{busy=false}
    }
    fixEmpty();schedule();
  });

  ed.addEventListener('keydown',e=>{
    const mod=e.metaKey||e.ctrlKey,k=e.key.toLowerCase();
    if(mod&&e.altKey){
      const i=['Digit0','Digit1','Digit2','Digit3'].indexOf(e.code);
      if(i>-1){e.preventDefault();act(i?'h'+i:'p')}
      return;
    }
    if(mod){
      const by={e:'code',k:'link'},shift={x:'strikeThrough',Digit7:'ol',Digit8:'ul',Digit9:'todo'};
      const c=e.shiftKey?shift[k]||shift[e.code]:by[k];
      if(c){e.preventDefault();act(c)}
      else if(e.key==='Enter'){e.preventDefault();newParaBelow()}
      return;
    }
    const s=sel();if(!s)return;
    const blk=blockOf(s.anchorNode),pre=blk&&blk.closest('pre');
    if(e.key==='Tab'){
      if(elOf(s.anchorNode).closest('li')){e.preventDefault();cmd(e.shiftKey?'outdent':'indent')}
      else if(pre&&!e.shiftKey){e.preventDefault();cmd('insertText','  ')}
    }else if(e.key==='Enter'&&!e.shiftKey&&pre){
      e.preventDefault();cmd('insertLineBreak');
    }else if(e.key==='Backspace'&&s.isCollapsed&&blk&&/^(H1|H2|H3|BLOCKQUOTE|PRE)$/.test(blk.nodeName)&&textBefore(blk,s).toString()===''){
      // Backspace at the start of a heading, quote or code block turns it back into plain text.
      e.preventDefault();cmd('formatBlock','<p>');
    }
  });

  ed.addEventListener('mousedown',e=>{
    const li=e.target.closest&&e.target.closest('ul.todo>li');
    // The checkbox is drawn in the item's left padding, so a click there toggles it.
    if(li&&e.target===li&&e.clientX<li.getBoundingClientRect().left+parseFloat(getComputedStyle(li).paddingLeft)){
      e.preventDefault();li.classList.toggle('done');schedule();return;
    }
    selecting=true;
  });
  addEventListener('mouseup',()=>{if(selecting){selecting=false;requestAnimationFrame(updateTb)}});
  ed.addEventListener('click',e=>{
    const a=e.target.closest&&e.target.closest('a');
    if(a&&(e.metaKey||e.ctrlKey)){e.preventDefault();window.open(a.href,'_blank','noopener')}
  });
  scroller.addEventListener('mousedown',e=>{if(e.target===scroller){e.preventDefault();ed.focus();caretAt(ed.lastElementChild||ed,true)}});

  ed.addEventListener('paste',e=>{
    const d=e.clipboardData,html=d.getData('text/html'),txt=d.getData('text/plain');
    e.preventDefault();
    const s=sel(),blk=s&&blockOf(s.anchorNode);
    if(blk&&blk.closest('pre')){cmd('insertText',txt);return}
    const clean=html&&sanitize(html);
    if(clean&&clean.trim())cmd('insertHTML',clean);
    else cmd('insertText',txt);
  });

  // Keeps only simple formatting from pasted HTML: no styles, classes, scripts, images or unsafe links.
  const KEEP={P:'p',DIV:'p',H1:'h1',H2:'h2',H3:'h3',H4:'h3',H5:'h3',H6:'h3',UL:'ul',OL:'ol',LI:'li',BLOCKQUOTE:'blockquote',PRE:'pre',
    B:'b',STRONG:'b',I:'i',EM:'i',U:'u',S:'s',STRIKE:'s',DEL:'s',CODE:'code',A:'a',BR:'br'};
  const DROP=/^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|EMBED|HEAD|TITLE|META|LINK|SVG|MATH|NOSCRIPT|IMG|VIDEO|AUDIO|BUTTON|INPUT|SELECT|TEXTAREA)$/;
  function sanitize(html){
    const doc=new DOMParser().parseFromString(html,'text/html');
    const walk=(src,dst)=>{
      for(const n of src.childNodes){
        if(n.nodeType===3){dst.append(n.data);continue}
        if(n.nodeType!==1||DROP.test(n.nodeName))continue;
        let tag=KEEP[n.nodeName];
        const st=n.style||{};
        // Google Docs wraps everything in <b style="font-weight:normal"> and marks real bold on spans.
        if(tag==='b'&&/normal|400/.test(st.fontWeight))tag=null;
        if(!tag&&n.nodeName==='SPAN'){
          let into=dst;
          if(+st.fontWeight>=600||st.fontWeight==='bold'){const b=h('b');into.append(b);into=b}
          if(st.fontStyle==='italic'){const i=h('i');into.append(i);into=i}
          walk(n,into);continue;
        }
        if(tag==='a'){
          const href=n.getAttribute('href')||'';
          if(!/^(https?:|mailto:)/i.test(href)){walk(n,dst);continue}
          const a=h('a');a.setAttribute('href',href);walk(n,a);dst.append(a);continue;
        }
        if(!tag){walk(n,dst);continue}
        const el=h(tag);walk(n,el);dst.append(el);
      }
    };
    const out=h('div');walk(doc.body,out);
    return out.innerHTML;
  }

  // ---------- selection toolbar ----------
  let raf=0;
  const queueTb=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(updateTb)};
  document.addEventListener('selectionchange',()=>{
    if(Bench.active!=='notes')return;
    const s=getSelection();
    if(s.rangeCount&&ed.contains(s.anchorNode))lastRange=s.getRangeAt(0).cloneRange();
    queueTb();
  });
  scroller.addEventListener('scroll',queueTb);
  function updateTb(){
    const s=getSelection();
    if(selecting||!s.rangeCount||s.isCollapsed||!ed.contains(s.anchorNode)||!ed.contains(s.focusNode)){tb.classList.add('hide');return}
    const r=s.getRangeAt(0).getBoundingClientRect(),pr=p.getBoundingClientRect();
    if(!r.width&&!r.height){tb.classList.add('hide');return}
    tb.classList.remove('hide');
    const w=tb.offsetWidth,ht=tb.offsetHeight;
    const x=Math.max(8,Math.min(r.left+r.width/2-w/2-pr.left,pr.width-w-8));
    let y=r.top-pr.top-ht-8;
    if(y<48)y=r.bottom-pr.top+8;
    tb.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';
    const blk=blockOf(s.anchorNode),list=listOf(s);
    const state={
      h1:blk&&blk.nodeName==='H1',h2:blk&&blk.nodeName==='H2',quote:!!(blk&&blk.closest('blockquote')),
      ul:!!list&&list.nodeName==='UL'&&!list.classList.contains('todo'),ol:!!list&&list.nodeName==='OL',
      todo:!!list&&list.classList.contains('todo'),code:!!elOf(s.anchorNode).closest('code'),link:!!elOf(s.anchorNode).closest('a'),
    };
    tb.querySelectorAll('[data-c]').forEach(b=>{
      const c=b.dataset.c;
      b.classList.toggle('on',c in state?!!state[c]:document.queryCommandState(c));
    });
  }
  tb.addEventListener('mousedown',e=>e.preventDefault());
  tb.querySelectorAll('[data-c]').forEach(b=>b.addEventListener('click',()=>act(b.dataset.c)));

  // ---------- export ----------
  const BLOCKS=/^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE)$/;
  const wrap=(t,m)=>t.trim()?t.replace(/^(\s*)([\s\S]*?)(\s*)$/,(_,a,b,c)=>a+m+b+m+c):t;
  const inline=n=>Array.from(n.childNodes,inl).join('');
  function inl(c){
    if(c.nodeType===3)return c.data.replace(/ /g,' ');
    if(c.nodeType!==1)return '';
    const t=c.nodeName;
    if(t==='BR')return '\n';
    if(t==='CODE')return '`'+c.textContent.replace(/​/g,'')+'`';
    const x=inline(c);
    if(t==='B'||t==='STRONG')return wrap(x,'**');
    if(t==='I'||t==='EM')return wrap(x,'*');
    if(t==='S'||t==='STRIKE'||t==='DEL')return wrap(x,'~~');
    if(t==='A')return '['+x+']('+(c.getAttribute('href')||'')+')';
    return x;
  }
  function preText(n){return Array.from(n.childNodes,c=>c.nodeType===3?c.data:c.nodeName==='BR'?'\n':c.nodeType===1?preText(c):'').join('')}
  function list(l,ind){
    const out=[];let i=1;
    for(const c of l.children){
      if(c.nodeName==='UL'||c.nodeName==='OL'){const s=list(c,ind+'  ');if(s)out.push(s);continue}
      if(c.nodeName!=='LI')continue;
      const mark=l.nodeName==='OL'?(i++)+'. ':l.classList.contains('todo')?(c.classList.contains('done')?'- [x] ':'- [ ] '):'- ';
      let txt='';const sub=[];
      for(const k of c.childNodes){if(k.nodeName==='UL'||k.nodeName==='OL')sub.push(list(k,ind+'  '));else txt+=inl(k)}
      out.push(ind+mark+txt.replace(/​/g,'').replace(/\s*\n\s*/g,' ').trim(),...sub.filter(Boolean));
    }
    return out.join('\n');
  }
  function blocks(n){
    const chunks=[];let buf='';
    const flush=()=>{const t=buf.replace(/​/g,'').trim();if(t)chunks.push(t);buf=''};
    for(const c of n.childNodes){
      const t=c.nodeName;
      if(c.nodeType!==1||!BLOCKS.test(t)){buf+=inl(c);continue}
      flush();
      if(/^H[1-6]$/.test(t)){const x=inline(c).replace(/​/g,'').trim();if(x)chunks.push('#'.repeat(Math.min(+t[1],3))+' '+x)}
      else if(t==='BLOCKQUOTE'){const q=blocks(c);if(q.length)chunks.push(q.map(ch=>ch.replace(/^/gm,'> ')).join('\n>\n'))}
      else if(t==='PRE')chunks.push('```\n'+preText(c).replace(/​/g,'').replace(/\n$/,'')+'\n```');
      else if(t==='UL'||t==='OL'){const l=list(c,'');if(l)chunks.push(l)}
      else chunks.push(...blocks(c));
    }
    flush();
    return chunks;
  }
  const toMd=()=>blocks(ed).join('\n\n')+'\n';

  $('#ne-md').onclick=()=>copy(toMd(),'Markdown copied');
  $('#ne-txt').onclick=()=>copy(ed.innerText.replace(/​/g,''),'Text copied');
  $('#ne-dl').onclick=()=>{
    const a=h('a');
    a.href=URL.createObjectURL(new Blob([toMd()],{type:'text/markdown'}));
    a.download=((cur&&cur.title)||'note').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-').slice(0,60)+'.md';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $('#ne-del').onclick=()=>del(cur);
  $('#ne-new').onclick=newNote;
  $('#ne-q').addEventListener('input',renderList);
  $('#ne-sel').onclick=()=>setPicking(!picking);
  $('#ne-done').onclick=()=>setPicking(false);
  $('#ne-all').onclick=()=>{
    const shown=visible(),all=shown.every(n=>picked.has(n.id));
    for(const n of shown)all?picked.delete(n.id):picked.add(n.id);
    renderList();
  };
  $('#ne-bdel').onclick=delPicked;
  $('#ne-wipe').onclick=delAll;
  function toggleSide(){
    const off=p.classList.toggle('noside');
    try{localStorage.setItem(KEY+'-side',off?'0':'1')}catch(e){}
  }
  $('#ne-side-t').onclick=toggleSide;
  document.addEventListener('keydown',e=>{
    if(Bench.active!=='notes')return;
    if((e.metaKey||e.ctrlKey)&&e.key==='\\'){e.preventDefault();toggleSide()}
    else if(picking&&e.key==='Escape'&&document.activeElement!==ed){e.preventDefault();setPicking(false)}
  });

  // Another Benchtop window changed the notes: pick up its list, and its text if we are not mid-edit.
  addEventListener('storage',e=>{
    if(e.key!==KEY)return;
    const id=cur&&cur.id;
    loadStore();
    cur=notes.find(n=>n.id===id)||null;
    if(!cur){open(null);return}
    if(!dirty&&document.activeElement!==ed&&ed.innerHTML!==cur.html){ed.innerHTML=cur.html;fixEmpty();stats()}
    renderList();
  });
  addEventListener('beforeunload',()=>{if(dirty)save()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(dirty)save()}else if(dir)sync()});
  // Picks up notes changed on disk, for example by another Benchtop window or a git pull.
  addEventListener('focus',()=>{if(dir)sync()});

  // ---------- start ----------
  cmd('defaultParagraphSeparator','p');
  try{if(localStorage.getItem(KEY+'-side')==='0')p.classList.add('noside')}catch(e){}
  const last=loadStore();
  if(!notes.length)notes.push({id:uid(),html:WELCOME,title:'Notes',updated:Date.now()});
  open(last);
  reconnect();
  // Used by the Cmd+K launcher.
  Bench.notes={list:()=>sorted().map(n=>({id:n.id,title:n.title||'Untitled',updated:n.updated})),open:id=>{Bench.show('notes');open(id,true)}};
  Bench.onShow.notes=()=>{
    ed.focus();
    if(lastRange&&ed.contains(lastRange.startContainer))selectRange(lastRange);
    stats();
  };
})();
