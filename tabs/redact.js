/* Redact tab: find secrets and personal data in pasted text and replace them, so logs, configs and JSON can be shared safely.
   Everything runs in this tab. The text is never saved; only the settings (rules, style, extra terms) are kept.
   Detection is pattern based, so it can miss things and can flag harmless values. Always read the result before sharing it. */
const Redact=(()=>{
  // Luhn check, so random 16-digit numbers are not taken for card numbers.
  const luhn=d=>{let s=0,alt=false;for(let i=d.length-1;i>=0;i--){let n=+d[i];if(alt){n*=2;if(n>9)n-=9}s+=n;alt=!alt}return s%10===0};
  const entropy=t=>{const f={};for(const c of t)f[c]=(f[c]||0)+1;return Object.values(f).reduce((e,n)=>e-n/t.length*Math.log2(n/t.length),0)};

  // Each rule: id, group, name, regex, optional g (capture group to redact), optional check, label for the placeholder.
  // Order matters: earlier rules win when two matches overlap, so the most specific come first.
  const RULES=[
    {id:'pkey',grp:'Secrets',name:'Private keys',label:'PRIVATE_KEY',re:/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g},
    {id:'jwt',grp:'Secrets',name:'JWTs',label:'JWT',re:/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g},
    {id:'cloud',grp:'Secrets',name:'Cloud and API keys',label:'API_KEY',re:new RegExp([
      '\\b(?:AKIA|ASIA)[0-9A-Z]{16}\\b',                   // AWS access key id
      '\\bgh[pousr]_[A-Za-z0-9]{36,}\\b','\\bgithub_pat_[A-Za-z0-9_]{40,}',  // GitHub
      '\\bglpat-[A-Za-z0-9_-]{20,}',                       // GitLab
      '\\bxox[abprs]-[A-Za-z0-9-]{10,}',                    // Slack token
      'https://hooks\\.slack\\.com/services/[A-Za-z0-9/]+', // Slack webhook
      '\\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}',            // Stripe
      '\\bAIza[0-9A-Za-z_-]{35}',                          // Google API key
      '\\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}',            // OpenAI and Anthropic style
      '\\bnpm_[A-Za-z0-9]{36}','\\bSG\\.[\\w-]{22}\\.[\\w-]{43}' // npm, SendGrid
    ].join('|'),'g')},
    {id:'auth',grp:'Secrets',name:'Authorization headers',label:'TOKEN',re:/\b(?:Bearer|Basic|Token)\s+([A-Za-z0-9._~+\/-]{12,}=*)/g,g:1},
    {id:'urlpw',grp:'Secrets',name:'Passwords in URLs',label:'PASSWORD',re:/\b[a-z][a-z0-9+.-]*:\/\/[^\s:@\/]+:([^\s@\/]+)@/gi,g:1},
    {id:'kv',grp:'Secrets',name:'Secret fields (password=, "token": …)',label:'SECRET',
      re:/(["']?)\b(?:[\w.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|credentials?|auth))\1\s*[:=]\s*(["']?)([^\s"',;&}<>]{3,})\2/gi,g:3,
      check:v=>!/^(?:null|true|false|none|undefined|\*+|x+|\[[A-Z_]+\d*\])$/i.test(v)},
    {id:'entropy',grp:'Secrets',name:'Long random strings',label:'SECRET',off:true,
      re:/\b[A-Za-z0-9+\/_=-]{32,}\b/g,check:v=>entropy(v)>4.2&&/[a-z]/.test(v)&&/[A-Z]/.test(v)&&/\d/.test(v)},
    {id:'email',grp:'Personal data',name:'Email addresses',label:'EMAIL',re:/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g},
    {id:'card',grp:'Personal data',name:'Card numbers',label:'CARD',re:/\b(?:\d[ -]?){12,18}\d\b/g,check:v=>{const d=v.replace(/\D/g,'');return d.length>=13&&d.length<=19&&luhn(d)}},
    {id:'ssn',grp:'Personal data',name:'US SSNs',label:'SSN',re:/\b\d{3}-\d{2}-\d{4}\b/g},
    {id:'aadhaar',grp:'Personal data',name:'Aadhaar numbers',label:'AADHAAR',re:/\b[2-9]\d{3}[ -]\d{4}[ -]\d{4}\b/g},
    {id:'pan',grp:'Personal data',name:'PAN numbers',label:'PAN',re:/\b[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z]\b/g},
    {id:'phone',grp:'Personal data',name:'Phone numbers',label:'PHONE',
      re:/(?<![\w+.\/-])(?:\+\d{1,3}[ .-]?\(?\d{1,4}\)?(?:[ .-]?\d{2,5}){1,3}|\(\d{2,4}\)[ .-]?\d{3,4}[ .-]?\d{3,4}|\d{3}[ .-]\d{3}[ .-]\d{4}|\b[6-9]\d{9})(?![\w.\/-])/g,
      check:v=>{const n=v.replace(/\D/g,'').length;return n>=10&&n<=15}},
    {id:'ip',grp:'Personal data',name:'IP addresses',label:'IP',
      re:/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b(?![-.]\w)|\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b|\b(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4}:?){1,6}\b/gi,
      check:v=>!/^(?:127\.0\.0\.1|0\.0\.0\.0|255\.255\.255\.\d+)$/.test(v)}
  ];

  // Finds every match of the enabled rules plus the extra terms. Returns non-overlapping hits sorted by position.
  function scan(text,on,terms){
    const hits=[],taken=[];
    const free=(s,e)=>!taken.some(([a,b])=>s<b&&e>a);
    const add=(s,e,rule)=>{if(e>s&&free(s,e)){taken.push([s,e]);hits.push({s,e,rule,val:text.slice(s,e)})}};
    for(const t of terms){
      if(!t)continue;
      const re=new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');let m;
      while((m=re.exec(text)))add(m.index,m.index+m[0].length,{id:'term',label:'REDACTED',name:'Your terms'});
    }
    for(const r of RULES){
      if(!on[r.id])continue;
      r.re.lastIndex=0;let m;
      while((m=r.re.exec(text))){
        if(!m[0]){r.re.lastIndex++;continue}
        let s=m.index,e=s+m[0].length,v=m[0];
        if(r.g){v=m[r.g];if(v===undefined)continue;s=m.index+m[0].lastIndexOf(v);e=s+v.length}
        if(r.check&&!r.check(v))continue;
        add(s,e,r);
      }
    }
    return hits.sort((a,b)=>a.s-b.s);
  }
  return {RULES,scan};
})();

(()=>{
  const K='bt-redact';
  const p=$('#p-redact');
  const saved=(()=>{try{return JSON.parse(localStorage.getItem(K)||'null')}catch(e){return null}})()||{};
  const on=saved.on||Object.fromEntries(Redact.RULES.map(r=>[r.id,!r.off]));
  let style=saved.style||'label';

  const groups=[...new Set(Redact.RULES.map(r=>r.grp))];
  p.innerHTML=`<div class="tool">
    <div class="rd-banner">Runs only in this tab. Your text is never uploaded or saved. Detection uses patterns, so read the result before you share it.</div>
    <div class="rd-rules">${groups.map(g=>`<div class="rd-grp"><span class="lbl">${g}</span>${Redact.RULES.filter(r=>r.grp===g).map(r=>
      `<label class="rd-rule" title="${esc(r.name)}"><input type="checkbox" data-r="${r.id}"${on[r.id]?' checked':''}> ${esc(r.name)} <b class="rd-n" data-n="${r.id}"></b></label>`).join('')}</div>`).join('')}
    </div>
    <div class="opts">
      <span class="lbl">Replace with</span>
      <div class="seg" id="rd-style"><button data-s="label" title="[EMAIL_1]: the same value always gets the same number, so you can still follow it through a log">Labels</button><button data-s="mask" title="Keeps the first and last characters">Mask</button><button data-s="block" title="Solid blocks">Blocks</button></div>
      <label class="chk">Also redact <input type="text" id="rd-terms" placeholder="customer names, hostnames… (comma separated)" style="width:280px"></label>
      <span class="sp"></span>
      <button id="rd-clear">Clear</button>
      <button id="rd-copy" class="primary">Copy redacted</button>
    </div>
    <div class="cols">
      <div class="col"><div class="lbl">Input<span class="sp"></span><span class="note">Paste logs, JSON, configs or any text</span></div>
        <textarea id="rd-in" spellcheck="false" placeholder="Paste text with secrets or personal data. Example:\nuser=jane.doe@example.com password=hunter2 Authorization: Bearer abc123def456ghi789"></textarea></div>
      <div class="col"><div class="lbl">Redacted<span class="sp"></span><span class="note" id="rd-sum"></span></div>
        <pre class="box rd-out" id="rd-out"><span class="hint">The redacted text appears here as you type.</span></pre>
        <div class="msg info" id="rd-msg"></div></div>
    </div>
  </div>`;

  const inp=$('#rd-in'),out=$('#rd-out'),sum=$('#rd-sum'),msg=$('#rd-msg'),termsEl=$('#rd-terms');
  termsEl.value=saved.terms||'';
  let result='',timer=null;

  const save=()=>{try{localStorage.setItem(K,JSON.stringify({on,style,terms:termsEl.value}))}catch(e){}};
  const terms=()=>termsEl.value.split(',').map(t=>t.trim()).filter(t=>t.length>1);

  function replacement(hit,n){
    const v=hit.val;
    if(style==='block')return '█'.repeat(Math.min(12,Math.max(4,v.length)));
    if(style==='mask'){
      if(hit.rule.id==='email'){const [a,d]=v.split('@');return a[0]+'***@'+d.replace(/^[^.]+/,x=>x[0]+'***')}
      return v.length<=6?'*'.repeat(v.length):v.slice(0,2)+'*'.repeat(Math.min(10,v.length-4))+v.slice(-2);
    }
    return '['+hit.rule.label+'_'+n+']';
  }

  function run(){
    const text=inp.value;
    p.querySelectorAll('.rd-n').forEach(b=>b.textContent='');
    if(!text){out.innerHTML='<span class="hint">The redacted text appears here as you type.</span>';sum.textContent='';msg.textContent='';result='';return}
    const hits=Redact.scan(text,on,terms());
    const ids={},count={};let html='',plain='',last=0;
    for(const h of hits){
      const key=h.rule.label+'\u0000'+h.val;
      if(!(key in ids)){count[h.rule.label]=(count[h.rule.label]||0)+1;ids[key]=count[h.rule.label]}
      const rep=replacement(h,ids[key]);
      plain+=text.slice(last,h.s)+rep;
      html+=esc(text.slice(last,h.s))+`<mark class="rd-hit rd-${h.rule.id==='term'?'term':Redact.RULES.find(r=>r.id===h.rule.id).grp==='Secrets'?'sec':'pii'}" title="${esc(h.rule.name)}">${esc(rep)}</mark>`;
      last=h.e;
    }
    plain+=text.slice(last);html+=esc(text.slice(last));
    result=plain;out.innerHTML=html;
    const per={};hits.forEach(h=>per[h.rule.id]=(per[h.rule.id]||0)+1);
    Object.entries(per).forEach(([id,n])=>{const b=p.querySelector(`.rd-n[data-n="${id}"]`);if(b)b.textContent=n});
    sum.textContent=hits.length?hits.length+' item'+(hits.length>1?'s':'')+' redacted':'Nothing found';
    msg.textContent=hits.length?'':'No secrets or personal data found by the enabled rules. That does not prove there are none.';
  }
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(run,120)};

  function setStyle(s){style=s;p.querySelectorAll('#rd-style button').forEach(b=>b.classList.toggle('on',b.dataset.s===s));save();run()}
  p.querySelectorAll('#rd-style button').forEach(b=>b.addEventListener('click',()=>setStyle(b.dataset.s)));
  p.querySelectorAll('.rd-rule input').forEach(c=>c.addEventListener('change',()=>{on[c.dataset.r]=c.checked;save();run()}));
  inp.addEventListener('input',schedule);
  termsEl.addEventListener('input',()=>{save();schedule()});
  $('#rd-copy').addEventListener('click',()=>{if(result)copy(result,'Redacted text copied');else toast('Nothing to copy')});
  $('#rd-clear').addEventListener('click',()=>{inp.value='';run();inp.focus()});
  setStyle(style);

  Bench.redact={load:t=>{Bench.show('redact');inp.value=t;run()},count:t=>Redact.scan(t,on,terms()).length};
})();
