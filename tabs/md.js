/* Markdown tab: paste, type or open a .md file and see it rendered.
   The renderer is a small GitHub-flavoured subset written here: headings, emphasis, strike, code spans and fenced code,
   lists (nested, ordered, task), block quotes with GitHub callouts, tables, links, images, rules, front matter.
   Raw HTML is shown as text, except a few harmless inline tags (kbd, sub, sup, br, b, i, em, strong, u, s, mark).
   The page CSP blocks remote images, so only data: images render; others show their alt text and a link. */
const MD=(()=>{
  const e2=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const reFence=/^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
  const reH=/^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
  const reHr=/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const reQ=/^ {0,3}> ?/;
  const reLi=/^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
  const reSep=/^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-*:?\s*)*\|?\s*$/;
  const blank=l=>/^\s*$/.test(l);
  const indent=l=>l.match(/^ */)[0].length;
  const INLINE_TAGS='kbd|sub|sup|br|b|i|em|strong|u|s|mark';
  let ids={};

  function url(u,img){
    u=u.replace(/&amp;/g,'&');
    if(/^\s*data:/i.test(u))return img&&/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(u)?u:null;
    if(/^\s*(javascript|vbscript|file):/i.test(u))return null;
    return u;
  }
  function slug(t){
    let s=t.replace(/<[^>]+>/g,'').replace(/&\w+;/g,'').toLowerCase().replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-')||'section';
    if(ids[s]!==undefined)s+='-'+(++ids[s]);else ids[s]=0;
    return s;
  }

  function inline(src){
    const stash=[],put=h=>'\u0000'+(stash.push(h)-1)+'\u0000';
    let s=src;
    s=s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g,(m,f,c)=>put('<code>'+e2(/^ .* $/.test(c)?c.slice(1,-1):c)+'</code>'));
    s=s.replace(/\\([\\`*_{}\[\]()#+\-.!|~<>])/g,(m,c)=>put(e2(c)));
    s=s.replace(/<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/g,(m,u)=>put(`<a href="${e2(u)}" target="_blank" rel="noopener noreferrer">${e2(u)}</a>`));
    s=s.replace(new RegExp('<(/?)('+INLINE_TAGS+')\\s*/?>','gi'),(m,sl,t)=>put('<'+sl+t.toLowerCase()+'>'));
    s=e2(s);
    s=s.replace(/!\[([^\]]*)\]\(\s*(?:&lt;)?([^\s)]+?)(?:&gt;)?(?:\s+&quot;(.*?)&quot;)?\s*\)/g,(m,alt,u,t)=>{
      const ok=url(u,true);
      if(ok&&/^data:/i.test(ok))return put(`<img src="${e2(ok)}" alt="${alt}"${t?` title="${t}"`:''}>`);
      return put(`<a class="md-img" href="${ok?e2(ok):'#'}" target="_blank" rel="noopener noreferrer" title="Remote images are blocked in Benchtop. Click to open.">🖼 ${alt||'image'}</a>`);
    });
    s=s.replace(/\[((?:[^\[\]]|\[[^\]]*\])+)\]\(\s*(?:&lt;)?([^\s)]*?)(?:&gt;)?(?:\s+&quot;(.*?)&quot;)?\s*\)/g,(m,text,u,t)=>{
      const ok=url(u,false);
      if(!ok)return text;
      const ext=!ok.startsWith('#');
      return put(`<a href="${e2(ok)}"${t?` title="${t}"`:''}${ext?' target="_blank" rel="noopener noreferrer"':''}>`)+text+put('</a>');
    });
    s=s.replace(/(^|[\s(])(https?:\/\/[^\s<\u0000]*[^\s<.,;:!?)\]'"\u0000])/g,(m,pre,u)=>pre+put(`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`));
    s=s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g,'<strong>$2</strong>');
    s=s.replace(/\*(?=[^\s*])([\s\S]*?[^\s*])\*/g,'<em>$1</em>');
    s=s.replace(/(^|[^\w])_(?=\S)([\s\S]*?\S)_(?!\w)/g,'$1<em>$2</em>');
    s=s.replace(/~~(?=\S)([\s\S]*?\S)~~/g,'<del>$1</del>');
    for(let n=0;n<5&&s.includes('\u0000');n++)s=s.replace(/\u0000(\d+)\u0000/g,(m,i)=>stash[+i]);
    return s;
  }
  function para(lines){
    const t=lines.join('\n').replace(/( {2,}|\\)\n/g,'\u0001');
    return inline(t).replace(/\u0001/g,'<br>');
  }
  function code(text,lang){
    const l=(lang||'').toLowerCase();
    return '<pre><code'+(l?' class="lang-'+e2(l)+'"':'')+'>'+(l==='json'?Bench.hl(text):e2(text))+'</code></pre>';
  }
  function heading(n,text){
    const html=inline(text.trim());
    return `<h${n} id="${slug(html)}">${html}</h${n}>`;
  }
  function cells(r){
    r=r.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'');
    return r.split(/(?<!\\)\|/).map(c=>c.trim().replace(/\\\|/g,'|'));
  }
  function table(lines,i){
    const head=cells(lines[i]),al=cells(lines[i+1]).map(c=>/^:-*:$/.test(c)?'center':/-:$/.test(c)?'right':/^:/.test(c)?'left':'');
    const td=(tag,c,k)=>`<${tag}${al[k]?` style="text-align:${al[k]}"`:''}>${inline(c)}</${tag}>`;
    let h='<table><thead><tr>'+head.map((c,k)=>td('th',c,k)).join('')+'</tr></thead><tbody>';
    i+=2;
    while(i<lines.length&&!blank(lines[i])&&lines[i].includes('|')){
      const r=cells(lines[i]);
      h+='<tr>'+head.map((_,k)=>td('td',r[k]||'',k)).join('')+'</tr>';
      i++;
    }
    return [h+'</tbody></table>',i];
  }
  function list(lines,i){
    const f=lines[i].match(reLi),ordered=/\d/.test(f[2]),base=f[1].length;
    const items=[];let loose=false;
    while(i<lines.length){
      const m=lines[i].match(reLi);
      if(!m||m[1].length>base+1||/\d/.test(m[2])!==ordered)break;
      const ci=m[1].length+m[2].length+Math.min(Math.max(m[3].length,1),4);
      const buf=[lines[i].slice(m[0].length)];i++;
      while(i<lines.length){
        const n=lines[i];
        if(blank(n)){
          let j=i;while(j<lines.length&&blank(lines[j]))j++;
          if(j<lines.length&&indent(lines[j])>=base+2){for(;i<j;i++)buf.push('');continue}
          break;
        }
        const ni=indent(n);
        if(ni>=base+2){buf.push(n.slice(Math.min(ni,ci)));i++;continue}
        if(reLi.test(n)||reFence.test(n)||reH.test(n)||reHr.test(n)||reQ.test(n))break;
        buf.push(n);i++;
      }
      items.push(buf);
      if(i<lines.length&&blank(lines[i])){
        let j=i;while(j<lines.length&&blank(lines[j]))j++;
        const mm=j<lines.length&&lines[j].match(reLi);
        if(mm&&mm[1].length<=base+1&&/\d/.test(mm[2])===ordered){loose=true;i=j;continue}
        break;
      }
    }
    const start=ordered?parseInt(f[2],10):1;
    let h=ordered?`<ol${start!==1?` start="${start}"`:''}>`:'<ul>';
    for(const buf of items){
      let task=null;
      const tm=buf[0].match(/^\[([ xX])\][ \t]+/);
      if(tm){task=tm[1]!==' ';buf[0]=buf[0].slice(tm[0].length)}
      let inner=parse(buf);
      if(!loose)inner=inner.replace(/^<p>([\s\S]*?)<\/p>/,'$1');
      h+=task===null?`<li>${inner}</li>`:`<li class="task"><input type="checkbox" disabled${task?' checked':''}>${inner}</li>`;
    }
    return [h+(ordered?'</ol>':'</ul>'),i];
  }
  function parse(lines){
    let out='',i=0,m;
    while(i<lines.length){
      const l=lines[i];
      if(blank(l)){i++;continue}
      if((m=l.match(reFence))){
        const fc=m[1][0],fl=m[1].length,close=new RegExp('^ {0,3}\\'+fc+'{'+fl+',}\\s*$'),buf=[];
        i++;
        while(i<lines.length&&!close.test(lines[i]))buf.push(lines[i++]);
        i++;out+=code(buf.join('\n'),m[2]);continue;
      }
      if((m=l.match(reH))){out+=heading(m[1].length,m[2]||'');i++;continue}
      if(reHr.test(l)){out+='<hr>';i++;continue}
      if(reQ.test(l)){
        const buf=[];
        while(i<lines.length&&!blank(lines[i]))buf.push(lines[i++].replace(reQ,''));
        const c=buf[0].match(/^\[!(note|tip|important|warning|caution)\]\s*$/i);
        if(c){const t=c[1].toLowerCase();out+=`<div class="md-callout md-${t}"><p class="md-ct">${t[0].toUpperCase()+t.slice(1)}</p>${parse(buf.slice(1))}</div>`}
        else out+='<blockquote>'+parse(buf)+'</blockquote>';
        continue;
      }
      if(reLi.test(l)){const r=list(lines,i);out+=r[0];i=r[1];continue}
      if(/^( {4}|\t)/.test(l)){
        const buf=[];
        while(i<lines.length&&(/^( {4}|\t)/.test(lines[i])||blank(lines[i])))buf.push(lines[i++].replace(/^( {4}|\t)/,''));
        while(buf.length&&blank(buf[buf.length-1]))buf.pop();
        out+=code(buf.join('\n'),'');continue;
      }
      if(l.includes('|')&&i+1<lines.length&&lines[i+1].includes('-')&&reSep.test(lines[i+1])){const r=table(lines,i);out+=r[0];i=r[1];continue}
      const buf=[l];i++;let setext=0;
      while(i<lines.length&&!blank(lines[i])){
        const n=lines[i];
        if(/^ {0,3}=+\s*$/.test(n)){setext=1;i++;break}
        if(/^ {0,3}-+\s*$/.test(n)){setext=2;i++;break}
        if(reFence.test(n)||reH.test(n)||reHr.test(n)||reQ.test(n)||reLi.test(n))break;
        buf.push(n);i++;
      }
      out+=setext?heading(setext,buf.join(' ')):'<p>'+para(buf)+'</p>';
    }
    return out;
  }
  return {
    render(src){
      ids={};
      let lines=src.replace(/\r\n?/g,'\n').split('\n'),fm='';
      if(lines[0]==='---'){
        const end=lines.indexOf('---',1);
        if(end>0){fm='<pre class="md-fm"><code>'+e2(lines.slice(1,end).join('\n'))+'</code></pre>';lines=lines.slice(end+1)}
      }
      return fm+parse(lines);
    }
  };
})();

(()=>{
  const K='bt-md';
  const p=$('#p-md');
  p.innerHTML=`<div class="bar">
      <div class="seg" id="md-view"><button data-v="split" class="on">Split</button><button data-v="preview">Preview</button><button data-v="source">Source</button></div>
      <label class="btn">Open file<input id="md-file" type="file" accept=".md,.markdown,.mdown,.txt,text/markdown,text/plain" hidden></label>
      <button id="md-rich" title="Copy the rendered page, ready to paste into Confluence, Jira, Google Docs or an email">Copy formatted</button>
      <button id="md-html">Copy HTML</button>
      <button id="md-print">Print / PDF</button>
      <span class="sp"></span>
      <span class="note" id="md-stat"></span>
    </div>
    <div class="md-wrap split" id="md-wrap">
      <textarea id="md-in" spellcheck="false" placeholder="Paste or type Markdown here, or drop a .md file. The preview updates as you type."></textarea>
      <div class="md-scroll" id="md-scroll"><div class="ne-ed md-prev" id="md-out"></div></div>
    </div>`;

  const ta=$('#md-in'),outEl=$('#md-out'),scroller=$('#md-scroll'),wrap=$('#md-wrap'),stat=$('#md-stat');
  let t=null,fileName='';

  function render(){
    const src=ta.value;
    outEl.innerHTML=src.trim()?MD.render(src):'<p class="hint">Nothing to show yet.</p>';
    const words=(src.match(/\S+/g)||[]).length;
    stat.textContent=(fileName?fileName+' · ':'')+words+' words · '+src.split('\n').length+' lines · '+Math.max(1,Math.round(words/220))+' min read';
    try{localStorage.setItem(K,JSON.stringify({src,fileName}))}catch(e){}
  }
  function setView(v){
    p.querySelectorAll('#md-view button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
    wrap.className='md-wrap '+v;
  }
  async function openFile(f){
    if(!f)return;
    ta.value=await f.text();fileName=f.name;render();scroller.scrollTop=0;ta.scrollTop=0;
    toast('Opened '+f.name);
  }

  ta.addEventListener('input',()=>{fileName=fileName&&fileName.replace(/( \(edited\))?$/,' (edited)');clearTimeout(t);t=setTimeout(render,120)});
  ta.addEventListener('scroll',()=>{
    if(!wrap.classList.contains('split'))return;
    const r=ta.scrollTop/Math.max(1,ta.scrollHeight-ta.clientHeight);
    scroller.scrollTop=r*(scroller.scrollHeight-scroller.clientHeight);
  });
  p.querySelectorAll('#md-view button').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.v)));
  $('#md-file').addEventListener('change',e=>{openFile(e.target.files[0]);e.target.value=''});
  $('#md-html').addEventListener('click',()=>copy(outEl.innerHTML,'HTML copied'));
  $('#md-rich').addEventListener('click',async()=>{
    try{
      await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([outEl.innerHTML],{type:'text/html'}),'text/plain':new Blob([ta.value],{type:'text/plain'})})]);
      toast('Formatted copy ready to paste');
    }catch(e){
      const r=document.createRange();r.selectNodeContents(outEl);const s=getSelection();s.removeAllRanges();s.addRange(r);
      document.execCommand('copy');s.removeAllRanges();toast('Formatted copy ready to paste');
    }
  });
  $('#md-print').addEventListener('click',()=>{
    document.body.classList.add('md-print');
    const done=()=>{document.body.classList.remove('md-print');removeEventListener('afterprint',done)};
    addEventListener('afterprint',done);
    print();
  });

  // Dropping a file while this tab is open loads it here. The JSON tab's own drop handler ignores other tabs.
  addEventListener('dragover',e=>{if(Bench.active==='md'){e.preventDefault();p.classList.add('dropping')}});
  addEventListener('dragleave',e=>{if(!e.relatedTarget)p.classList.remove('dropping')});
  addEventListener('drop',e=>{if(Bench.active!=='md')return;e.preventDefault();p.classList.remove('dropping');openFile(e.dataTransfer.files[0])});

  try{const s=JSON.parse(localStorage.getItem(K)||'null');if(s){ta.value=s.src||'';fileName=s.fileName||''}}catch(e){}
  render();
  Bench.md={load:text=>{Bench.show('md');ta.value=text;fileName='';render();scroller.scrollTop=0}};
})();
