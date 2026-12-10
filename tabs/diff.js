/* Diff tab: compare two JSON documents by value, and list every added, removed and changed path. Uses parseJSON from json.js. */
(()=>{
  const p=$('#p-diff');
  p.innerHTML=`<div class="tool">
    <div class="opts">
      <label class="chk"><input type="checkbox" id="df-order"> Ignore array order</label>
      <span class="sp"></span>
      <button id="df-swap" title="Swap A and B">Swap</button>
      <button id="df-copy">Copy diff</button>
      <button id="df-clear">Clear</button>
    </div>
    <div class="cols">
      <div class="col">
        <div class="lbl">A (before)<span class="sp"></span><button id="df-ajson" title="Replace A with the JSON tab's value">From JSON tab</button></div>
        <textarea id="df-a" spellcheck="false" placeholder="Paste the first JSON here"></textarea>
        <div class="msg" id="df-aerr"></div>
      </div>
      <div class="col">
        <div class="lbl">B (after)<span class="sp"></span><button id="df-bjson" title="Replace B with the JSON tab's value">From JSON tab</button></div>
        <textarea id="df-b" spellcheck="false" placeholder="Paste the second JSON here"></textarea>
        <div class="msg" id="df-berr"></div>
      </div>
    </div>
    <div class="lbl">Differences<span class="sp"></span><span id="df-sum"></span></div>
    <div class="box df-res" id="df-res"></div>
  </div>`;

  const ta=$('#df-a'),tb=$('#df-b'),res=$('#df-res'),sum=$('#df-sum'),order=$('#df-order');
  const MAXROWS=2000;
  let diffs=[];

  const isC=n=>n.t==='o'||n.t==='a';
  // Numbers compare by value, except integers beyond 2^53, which compare by their exact digits.
  const numKey=n=>n.big?n.v:String(Number(n.v));

  // A string that is equal for equal values: object keys sorted, numbers normalized, and arrays sorted too when order is ignored.
  function canon(n,ignoreOrder){
    if(n.t==='o')return'{'+n.v.map(c=>JSON.stringify(c.k)+':'+canon(c,ignoreOrder)).sort().join(',')+'}';
    if(n.t==='a'){const parts=n.v.map(c=>canon(c,ignoreOrder));if(ignoreOrder)parts.sort();return'['+parts.join(',')+']'}
    if(n.t==='n')return'n'+numKey(n);
    return n.t+(n.t==='s'?JSON.stringify(n.v):n.v);
  }

  function diffNodes(a,b,ignoreOrder,out){
    if(a.t!==b.t){out.push({kind:'~',a,b,path:pathOf(a)});return}
    if(a.t==='o'){
      const bm=new Map();for(const c of b.v)bm.set(c.k,c);
      const seen=new Set();
      for(const c of a.v){
        seen.add(c.k);
        const o=bm.get(c.k);
        if(o)diffNodes(c,o,ignoreOrder,out);else out.push({kind:'-',a:c,path:pathOf(c)});
      }
      for(const c of b.v)if(!seen.has(c.k))out.push({kind:'+',b:c,path:pathOf(c)});
      return;
    }
    if(a.t==='a'){
      if(ignoreOrder){
        // Pair each element of A with an unused equal element of B. What is left over was removed or added.
        const pool=new Map();
        b.v.forEach((c,i)=>{const k=canon(c,true);(pool.get(k)||pool.set(k,[]).get(k)).push(i)});
        const used=new Set();
        for(const c of a.v){
          const list=pool.get(canon(c,true));
          if(list&&list.length)used.add(list.shift());else out.push({kind:'-',a:c,path:pathOf(c)});
        }
        b.v.forEach((c,i)=>{if(!used.has(i))out.push({kind:'+',b:c,path:pathOf(c)})});
        return;
      }
      const common=Math.min(a.v.length,b.v.length);
      for(let i=0;i<common;i++)diffNodes(a.v[i],b.v[i],ignoreOrder,out);
      for(let i=common;i<a.v.length;i++)out.push({kind:'-',a:a.v[i],path:pathOf(a.v[i])});
      for(let i=common;i<b.v.length;i++)out.push({kind:'+',b:b.v[i],path:pathOf(b.v[i])});
      return;
    }
    const same=a.t==='n'?numKey(a)===numKey(b):a.v===b.v;
    if(!same)out.push({kind:'~',a,b,path:pathOf(a)});
  }

  // Short text for a value: strings quoted, objects and arrays on one line and clipped.
  function show(n){
    const t=n.t==='s'?JSON.stringify(n.v):isC(n)?ser(n,0):n.v;
    return t.length>240?t.slice(0,240)+'… ('+t.length.toLocaleString()+' chars)':t;
  }

  function parseSide(text,errBox,name){
    errBox.textContent='';
    text=text.replace(/^﻿/,'');
    if(!text.trim())return null;
    try{return parseJSON(text).root}
    catch(e){
      const pos=e.pos||0,before=text.slice(0,pos).split('\n');
      errBox.textContent=name+': line '+before.length+', column '+(before[before.length-1].length+1)+': '+(e instanceof RangeError?'Nesting is too deep to parse':e.msg||String(e.message||e));
      return undefined;
    }
  }

  function line(d){
    const r=h('div','dfrow '+(d.kind==='+'?'add':d.kind==='-'?'del':'chg'));
    r.title='Click to copy the path';r.dataset.path=d.path;
    r.append(h('span','dfk',d.kind==='+'?'+':d.kind==='-'?'−':'~'),h('span','dfp',d.path));
    const v=h('span','dfv');
    if(d.kind==='~'){
      v.append(h('span','dfa',show(d.a)),h('span','dfarrow',' → '),h('span','dfb',show(d.b)));
      if(d.a.t!==d.b.t)v.append(h('span','badge','type changed'));
    }else v.append(h('span','',show(d.kind==='+'?d.b:d.a)));
    r.append(v);
    return r;
  }

  function render(){
    diffs=[];res.replaceChildren();sum.replaceChildren();
    const a=parseSide(ta.value,$('#df-aerr'),'A'),b=parseSide(tb.value,$('#df-berr'),'B');
    if(a===undefined||b===undefined){res.append(h('div','hint','Fix the parse error to see the differences.'));return}
    if(!a||!b){res.append(h('div','hint','Paste JSON into both boxes to compare them.'));return}
    const t0=performance.now();
    diffNodes(a,b,order.checked,diffs);
    const count=k=>diffs.filter(d=>d.kind===k).length;
    if(!diffs.length){
      sum.append(h('span','chip ok','Identical'));
      res.append(h('div','hint','No differences. Key order and number formatting (1 and 1.0) are ignored.'));
      return;
    }
    for(const[k,label,cls]of[['+','added','ok'],['-','removed','bad'],['~','changed','warn']]){
      const c=count(k);if(c)sum.append(h('span','chip '+cls,c.toLocaleString()+' '+label),document.createTextNode(' '));
    }
    sum.append(h('span','hint',Math.round(performance.now()-t0)+' ms'));
    const frag=document.createDocumentFragment();
    diffs.slice(0,MAXROWS).forEach(d=>frag.append(line(d)));
    res.append(frag);
    if(diffs.length>MAXROWS)res.append(h('div','hint','Showing the first '+MAXROWS.toLocaleString()+' of '+diffs.length.toLocaleString()+' differences. "Copy diff" copies all of them.'));
  }

  let t;
  const later=()=>{clearTimeout(t);t=setTimeout(render,250)};
  ta.addEventListener('input',later);
  tb.addEventListener('input',later);
  order.addEventListener('change',render);

  res.addEventListener('click',e=>{const r=e.target.closest('.dfrow');if(r)copy(r.dataset.path,'Path copied: '+r.dataset.path)});
  $('#df-swap').onclick=()=>{const x=ta.value;ta.value=tb.value;tb.value=x;render()};
  $('#df-clear').onclick=()=>{ta.value=tb.value='';render();ta.focus()};
  $('#df-copy').onclick=()=>{
    if(!diffs.length){toast('Nothing to copy');return}
    const text=diffs.map(d=>d.kind==='~'?'~ '+d.path+': '+show(d.a)+' -> '+show(d.b):d.kind+' '+d.path+': '+show(d.kind==='+'?d.b:d.a)).join('\n');
    copy(text,diffs.length.toLocaleString()+' difference'+(diffs.length===1?'':'s')+' copied');
  };
  // The JSON tab's current text, so a document that is already open there can be one side of the diff.
  const fromJson=box=>()=>{
    const text=$('#ta').value||source;
    if(!text.trim()){toast('The JSON tab is empty');return}
    box.value=text;render();
  };
  $('#df-ajson').onclick=fromJson(ta);
  $('#df-bjson').onclick=fromJson(tb);
  render();
})();
