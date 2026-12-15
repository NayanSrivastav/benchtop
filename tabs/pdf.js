/* PDF tab: remove the password from a PDF when you know it. Everything runs in this tab; the file and the password are never uploaded or saved.
   The page loads no libraries, so this file carries its own PDF reader and the ciphers PDFs use:
   RC4 40 and 128 bit, AES-128 and AES-256 (security handler revisions 2 to 6). SHA-2 comes from the browser (crypto.subtle).
   How it works: read every object in the file, decrypt its strings and streams with the file key, unpack object streams,
   and write a new PDF with a plain cross-reference table and no /Encrypt entry. Page content is copied byte for byte. */
const PdfUnlock=(()=>{
  const enc=s=>{const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b};
  const cat=(...a)=>{let n=0;for(const x of a)n+=x.length;const o=new Uint8Array(n);let p=0;for(const x of a){o.set(x,p);p+=x.length}return o};
  const latin=(b,s,e)=>{let r='';for(let i=s;i<e;i++)r+=String.fromCharCode(b[i]);return r};
  const binStr=b=>{let r='';for(let i=0;i<b.length;i+=0x8000)r+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return r};
  const HEX=[...Array(256)].map((_,i)=>i.toString(16).padStart(2,'0'));
  const fail=(code,msg)=>Object.assign(new Error(msg),{code});

  /* ---------- MD5 ---------- */
  const MK=new Int32Array(64).map((_,i)=>Math.floor(Math.abs(Math.sin(i+1))*2**32)|0);
  const MS=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  function md5(d){
    const n=d.length,len=Math.ceil((n+9)/64)*64,m=new Uint8Array(len);
    m.set(d);m[n]=0x80;
    const dv=new DataView(m.buffer);
    dv.setUint32(len-8,(n*8)>>>0,true);dv.setUint32(len-4,Math.floor(n/0x20000000),true);
    let a0=0x67452301,b0=0xefcdab89|0,c0=0x98badcfe|0,d0=0x10325476;
    const w=new Int32Array(16);
    for(let o=0;o<len;o+=64){
      for(let i=0;i<16;i++)w[i]=dv.getInt32(o+i*4,true);
      let a=a0,b=b0,c=c0,e=d0;
      for(let i=0;i<64;i++){
        let f,g;
        if(i<16){f=(b&c)|(~b&e);g=i}
        else if(i<32){f=(e&b)|(~e&c);g=(5*i+1)&15}
        else if(i<48){f=b^c^e;g=(3*i+5)&15}
        else{f=c^(b|~e);g=(7*i)&15}
        const s=MS[(i>>4)*4+(i&3)],t=(a+f+MK[i]+w[g])|0;
        a=e;e=c;c=b;b=(b+((t<<s)|(t>>>(32-s))))|0;
      }
      a0=(a0+a)|0;b0=(b0+b)|0;c0=(c0+c)|0;d0=(d0+e)|0;
    }
    const out=new Uint8Array(16),ov=new DataView(out.buffer);
    ov.setInt32(0,a0,true);ov.setInt32(4,b0,true);ov.setInt32(8,c0,true);ov.setInt32(12,d0,true);
    return out;
  }

  /* ---------- RC4 ---------- */
  function rc4(key,data){
    const s=new Uint8Array(256);for(let i=0;i<256;i++)s[i]=i;
    for(let i=0,j=0;i<256;i++){j=(j+s[i]+key[i%key.length])&255;const t=s[i];s[i]=s[j];s[j]=t}
    const o=new Uint8Array(data.length);
    for(let k=0,i=0,j=0;k<data.length;k++){i=(i+1)&255;j=(j+s[i])&255;const t=s[i];s[i]=s[j];s[j]=t;o[k]=data[k]^s[(s[i]+s[j])&255]}
    return o;
  }

  /* ---------- AES (128 and 256 bit keys, CBC) ---------- */
  const SB=new Uint8Array(256),IS=new Uint8Array(256);
  (()=>{let p=1,q=1;const r=(x,k)=>((x<<k)|(x>>(8-k)))&255;
    do{p=(p^(p<<1)^(p&0x80?0x1b:0))&255;q=(q^(q<<1))&255;q=(q^(q<<2))&255;q=(q^(q<<4))&255;if(q&0x80)q^=0x09;
      const x=q^r(q,1)^r(q,2)^r(q,3)^r(q,4)^0x63;SB[p]=x;IS[x]=p}while(p!==1);
    SB[0]=0x63;IS[0x63]=0})();
  const xt=x=>((x<<1)^(x&0x80?0x1b:0))&255;
  const mul=(a,b)=>{let r=0;while(b){if(b&1)r^=a;a=xt(a);b>>=1}return r};
  const M9=new Uint8Array(256),M11=new Uint8Array(256),M13=new Uint8Array(256),M14=new Uint8Array(256),M2=new Uint8Array(256);
  for(let i=0;i<256;i++){M2[i]=xt(i);M9[i]=mul(i,9);M11[i]=mul(i,11);M13[i]=mul(i,13);M14[i]=mul(i,14)}
  function expand(key){
    const nk=key.length/4,nr=nk+6,w=new Uint8Array(16*(nr+1));w.set(key);let rc=1;
    for(let i=nk;i<4*(nr+1);i++){
      let t0=w[4*i-4],t1=w[4*i-3],t2=w[4*i-2],t3=w[4*i-1];
      if(i%nk===0){const x=t0;t0=SB[t1]^rc;t1=SB[t2];t2=SB[t3];t3=SB[x];rc=xt(rc)}
      else if(nk>6&&i%nk===4){t0=SB[t0];t1=SB[t1];t2=SB[t2];t3=SB[t3]}
      w[4*i]=w[4*i-4*nk]^t0;w[4*i+1]=w[4*i-4*nk+1]^t1;w[4*i+2]=w[4*i-4*nk+2]^t2;w[4*i+3]=w[4*i-4*nk+3]^t3;
    }
    return {w,nr};
  }
  function encBlock({w,nr},s){
    for(let i=0;i<16;i++)s[i]^=w[i];
    const t=new Uint8Array(16);
    for(let r=1;r<=nr;r++){
      for(let c=0;c<4;c++)for(let row=0;row<4;row++)t[row+4*c]=SB[s[row+4*((c+row)&3)]]; // SubBytes and ShiftRows
      if(r<nr)for(let c=0;c<4;c++){const a0=t[4*c],a1=t[4*c+1],a2=t[4*c+2],a3=t[4*c+3];
        s[4*c]=M2[a0]^M2[a1]^a1^a2^a3;s[4*c+1]=a0^M2[a1]^M2[a2]^a2^a3;s[4*c+2]=a0^a1^M2[a2]^M2[a3]^a3;s[4*c+3]=M2[a0]^a0^a1^a2^M2[a3]}
      else s.set(t);
      for(let i=0;i<16;i++)s[i]^=w[16*r+i];
    }
    return s;
  }
  function decBlock({w,nr},s){
    for(let i=0;i<16;i++)s[i]^=w[16*nr+i];
    const t=new Uint8Array(16);
    for(let r=nr-1;r>=0;r--){
      for(let c=0;c<4;c++)for(let row=0;row<4;row++)t[row+4*((c+row)&3)]=IS[s[row+4*c]]; // inverse ShiftRows and SubBytes
      for(let i=0;i<16;i++)t[i]^=w[16*r+i];
      if(r>0)for(let c=0;c<4;c++){const a0=t[4*c],a1=t[4*c+1],a2=t[4*c+2],a3=t[4*c+3];
        s[4*c]=M14[a0]^M11[a1]^M13[a2]^M9[a3];s[4*c+1]=M9[a0]^M14[a1]^M11[a2]^M13[a3];
        s[4*c+2]=M13[a0]^M9[a1]^M14[a2]^M11[a3];s[4*c+3]=M11[a0]^M13[a1]^M9[a2]^M14[a3]}
      else s.set(t);
    }
    return s;
  }
  function cbcDec(key,iv,data){
    const k=expand(key),n=data.length-data.length%16,o=new Uint8Array(n),b=new Uint8Array(16);let prev=iv;
    for(let i=0;i<n;i+=16){b.set(data.subarray(i,i+16));decBlock(k,b);for(let j=0;j<16;j++)o[i+j]=b[j]^prev[j];prev=data.subarray(i,i+16)}
    return o;
  }
  function cbcEnc(key,iv,data){
    const k=expand(key),o=new Uint8Array(data.length),b=new Uint8Array(16);let prev=iv;
    for(let i=0;i<data.length;i+=16){for(let j=0;j<16;j++)b[j]=data[i+j]^prev[j];encBlock(k,b);o.set(b,i);prev=o.subarray(i,i+16)}
    return o;
  }
  // AES strings and streams: a 16-byte IV, then CBC data with PKCS#5 padding. Bad padding is left as is rather than failing.
  function aesObj(key,d){
    if(d.length<32)return new Uint8Array(0);
    const p=cbcDec(key,d.subarray(0,16),d.subarray(16)),n=p[p.length-1];
    if(n>=1&&n<=16&&p.subarray(p.length-n).every(x=>x===n))return p.subarray(0,p.length-n);
    return p;
  }
  const sha=async(alg,d)=>new Uint8Array(await crypto.subtle.digest(alg,d));

  /* ---------- PDF lexer and parser ---------- */
  const WS=new Uint8Array(256);for(const c of [0,9,10,12,13,32])WS[c]=1;
  const DL=new Uint8Array(256);for(const c of '()<>[]{}/%')DL[c.charCodeAt(0)]=1;
  const NUM=/^[+-]?(\d+\.?\d*|\.\d+)$/;
  class Lexer{
    constructor(b,p=0){this.b=b;this.p=p}
    skip(){const b=this.b;for(;;){while(this.p<b.length&&WS[b[this.p]])this.p++;if(b[this.p]!==37)return;while(this.p<b.length&&b[this.p]!==10&&b[this.p]!==13)this.p++}}
    tok(){
      this.skip();const b=this.b;if(this.p>=b.length)return {k:'eof'};
      const c=b[this.p];
      if(c===40)return {k:'str',v:this.lit()};
      if(c===60){if(b[this.p+1]===60){this.p+=2;return {k:'<<'}}return {k:'str',v:this.hex()}}
      if(c===62){if(b[this.p+1]===62){this.p+=2;return {k:'>>'}}this.p++;return {k:'junk'}}
      if(c===91||c===93||c===123||c===125){this.p++;return {k:String.fromCharCode(c)}}
      if(c===41){this.p++;return {k:'junk'}}
      if(c===47){const s=++this.p;while(this.p<b.length&&!WS[b[this.p]]&&!DL[b[this.p]])this.p++;return {k:'name',v:latin(b,s,this.p)}}
      const s=this.p;while(this.p<b.length&&!WS[b[this.p]]&&!DL[b[this.p]])this.p++;
      const w=latin(b,s,this.p);
      return NUM.test(w)?{k:'num',v:w}:{k:'kw',v:w};
    }
    lit(){
      const b=this.b,o=[];let depth=1;this.p++;
      while(this.p<b.length){
        let c=b[this.p++];
        if(c===92){
          c=b[this.p++];
          if(c===110)o.push(10);else if(c===114)o.push(13);else if(c===116)o.push(9);else if(c===98)o.push(8);else if(c===102)o.push(12);
          else if(c===13){if(b[this.p]===10)this.p++}
          else if(c===10){}
          else if(c>=48&&c<=55){let v=c-48;for(let k=0;k<2&&b[this.p]>=48&&b[this.p]<=55;k++)v=v*8+b[this.p++]-48;o.push(v&255)}
          else o.push(c);
          continue;
        }
        if(c===40)depth++;else if(c===41&&--depth===0)break;
        o.push(c);
      }
      return Uint8Array.from(o);
    }
    hex(){
      const b=this.b,o=[];let hi=-1;this.p++;
      while(this.p<b.length){
        const c=b[this.p++];if(c===62)break;
        const v=c>=48&&c<=57?c-48:c>=65&&c<=70?c-55:c>=97&&c<=102?c-87:-1;
        if(v<0)continue;
        if(hi<0)hi=v;else{o.push(hi*16+v);hi=-1}
      }
      if(hi>=0)o.push(hi*16);
      return Uint8Array.from(o);
    }
    // One value. Values are {num}, {name}, {str}, {kw}, {ref:[n,g]}, {dict:Map} or an array.
    obj(t=this.tok()){
      switch(t.k){
        case '<<':{const m=new Map();for(;;){const k=this.tok();if(k.k==='>>'||k.k==='eof')break;if(k.k==='name')m.set(k.v,this.obj())}return {dict:m}}
        case '[':{const a=[];for(;;){const x=this.tok();if(x.k===']'||x.k==='eof')break;a.push(this.obj(x))}return a}
        case 'str':return {str:t.v};
        case 'name':return {name:t.v};
        case 'num':{
          if(/^\d+$/.test(t.v)){const save=this.p,g=this.tok();
            if(g.k==='num'&&/^\d+$/.test(g.v)){const r=this.tok();if(r.k==='kw'&&r.v==='R')return {ref:[+t.v,+g.v]}}
            this.p=save}
          return {num:t.v};
        }
        case 'kw':return {kw:t.v};
        default:return {kw:'null'};
      }
    }
  }

  const dget=(v,k)=>v&&v.dict?v.dict.get(k):undefined;
  const isName=(v,n)=>!!v&&v.name===n;

  // Reads the whole file in order: every "n g obj" (later copies win, as in an incremental update) and every trailer.
  function scan(b){
    const bin=binStr(b),L=new Lexer(b),objs=new Map(),trailers=[],lenCache=new Map();
    const intOf=v=>{
      if(!v)return null;
      if(v.num!==undefined)return parseInt(v.num,10);
      if(v.ref){
        const o=objs.get(v.ref[0]);if(o&&o.val.num!==undefined)return parseInt(o.val.num,10);
        if(lenCache.has(v.ref[0]))return lenCache.get(v.ref[0]);
        const re=new RegExp('(?:^|[^0-9])'+v.ref[0]+'\\s+'+v.ref[1]+'\\s+obj\\s*(\\d+)\\s','g');
        const m=re.exec(bin),n=m?parseInt(m[1],10):null;lenCache.set(v.ref[0],n);return n;
      }
      return null;
    };
    function readStream(val){
      let p=L.p;
      if(b[p]===13)p++;
      if(b[p]===10)p++;
      const start=p,len=intOf(dget(val,'Length'));
      if(len!==null&&len>=0&&start+len<=b.length){
        let q=start+len;while(q<b.length&&WS[b[q]])q++;
        if(bin.startsWith('endstream',q)){L.p=q+9;return b.subarray(start,start+len)}
      }
      // /Length is missing or wrong: end the data at the next "endstream" and drop the line break before it.
      const q=bin.indexOf('endstream',start);
      if(q<0){L.p=b.length;return b.subarray(start)}
      let e=q;if(b[e-1]===10)e--;if(b[e-1]===13)e--;
      L.p=q+9;return b.subarray(start,Math.max(start,e));
    }
    let t1=null,t2=null;
    for(;;){
      const at=L.p,t=L.tok();
      if(t.k==='eof')break;
      if(t.k==='kw'&&t.v==='obj'&&t1&&t2&&t1.k==='num'&&t2.k==='num'){
        const num=+t2.v,gen=+t1.v,val=L.obj();
        const save=L.p,nt=L.tok();let stream=null;
        if(nt.k==='kw'&&nt.v==='stream')stream=readStream(val);else L.p=save;
        objs.set(num,{num,gen,val,stream,pos:at});
        if(stream&&isName(dget(val,'Type'),'XRef'))trailers.push(val.dict);
        t1=t2=null;continue;
      }
      if(t.k==='kw'&&t.v==='trailer'){const v=L.obj();if(v.dict)trailers.push(v.dict);t1=t2=null;continue}
      t2=t1;t1=t;
    }
    const tr=new Map();for(const d of trailers)for(const k of ['Root','Info','ID','Encrypt'])if(d.has(k))tr.set(k,d.get(k));
    const header=(bin.slice(0,1024).match(/%PDF-\d\.\d/)||['%PDF-1.7'])[0];
    return {objs,tr,header,intOf};
  }

  async function inflate(d){
    const ds=new DecompressionStream('deflate'),w=ds.writable.getWriter();
    w.write(d).catch(()=>{});w.close().catch(()=>{});
    const r=ds.readable.getReader(),parts=[];
    try{for(;;){const {done,value}=await r.read();if(done)break;parts.push(value)}}
    catch(e){if(!parts.length)throw e} // keep what was decoded before trailing junk
    return cat(...parts);
  }

  const PAD=Uint8Array.from([0x28,0xBF,0x4E,0x5E,0x4E,0x75,0x8A,0x41,0x64,0x00,0x4E,0x56,0xFF,0xFA,0x01,0x08,0x2E,0x2E,0x00,0xB6,0xD0,0x68,0x3E,0x80,0x2F,0x0C,0xA9,0xFE,0x64,0x53,0x69,0x7A]);
  const pad32=p=>{const o=new Uint8Array(32),n=Math.min(32,p.length);o.set(p.subarray(0,n));o.set(PAD.subarray(0,32-n),n);return o};
  const same=(a,b,n)=>{if(a.length<n||b.length<n)return false;for(let i=0;i<n;i++)if(a[i]!==b[i])return false;return true};

  // Opens a PDF. Returns {encrypted, method, tryPassword(pw) -> bool, save() -> Uint8Array without encryption}.
  function open(bytes){
    const {objs,tr,header,intOf}=scan(bytes);
    if(!tr.has('Root'))throw fail('notpdf','This does not look like a PDF, or it is damaged.');
    const encRef=tr.get('Encrypt');
    if(!encRef)return {encrypted:false};
    const ed=encRef.ref?(objs.get(encRef.ref[0])||{}).val:encRef;
    if(!ed||!ed.dict)throw fail('damaged','The encryption settings in this PDF cannot be read.');
    if(!isName(dget(ed,'Filter'),'Standard'))throw fail('unsupported','This PDF is locked with a certificate, not a password. Only password-locked PDFs are supported.');
    const id=tr.get('ID');
    const E={V:intOf(dget(ed,'V'))||0,R:intOf(dget(ed,'R'))||2,P:intOf(dget(ed,'P'))||0,
      O:(dget(ed,'O')||{}).str||new Uint8Array(0),U:(dget(ed,'U')||{}).str||new Uint8Array(0),
      OE:(dget(ed,'OE')||{}).str||new Uint8Array(0),UE:(dget(ed,'UE')||{}).str||new Uint8Array(0),
      encMeta:!(dget(ed,'EncryptMetadata')&&dget(ed,'EncryptMetadata').kw==='false'),
      id0:Array.isArray(id)&&id[0]&&id[0].str?id[0].str:new Uint8Array(0)};
    const bits=intOf(dget(ed,'Length'));
    E.n=E.R===2?5:Math.min(16,Math.max(5,(bits||(E.V>=4?128:40))/8));
    // Which cipher strings and streams use: V1 and V2 always RC4; V4 and V5 name a crypt filter.
    const cf=dget(ed,'CF');
    const method=fname=>{
      if(E.V<4)return 'rc4';
      const n=fname&&fname.name||'Identity';if(n==='Identity')return 'none';
      const m=(dget(cf&&cf.dict?cf.dict.get(n):null,'CFM')||{}).name;
      return m==='V2'?'rc4':m==='AESV2'?'aes':m==='AESV3'?'aes256':'none';
    };
    const stmM=method(dget(ed,'StmF')),strM=method(dget(ed,'StrF'));
    if(E.V===0||E.V===3||E.V>5||E.R>6)throw fail('unsupported',`This PDF uses an encryption type Benchtop does not support (V${E.V}, R${E.R}).`);
    const label=E.R>=5?'AES-256':stmM==='aes'?'AES-128':`RC4 ${E.n*8}-bit`;
    let key=null;

    async function fileKey(pwText){
      if(E.R>=5){
        const p=new TextEncoder().encode(pwText.normalize('NFKC')).subarray(0,127),U=E.U.subarray(0,48),none=new Uint8Array(0);
        const H=async(salt,u)=>E.R===5?sha('SHA-256',cat(p,salt,u)):hash6(p,salt,u);
        if(same(await H(E.O.subarray(32,40),U),E.O,32))return cbcDec(await H(E.O.subarray(40,48),U),new Uint8Array(16),E.OE.subarray(0,32));
        if(same(await H(U.subarray(32,40),none),U,32))return cbcDec(await H(U.subarray(40,48),none),new Uint8Array(16),E.UE.subarray(0,32));
        return null;
      }
      const p=[...pwText].every(c=>c.charCodeAt(0)<256)?enc(pwText):new TextEncoder().encode(pwText);
      return userKey(pad32(p))||userKey(ownerToUser(p));
    }
    // Algorithm 2.B (revision 6): SHA-256/384/512 rounds mixed with AES-128 until the stop rule holds.
    async function hash6(p,salt,u){
      let K=await sha('SHA-256',cat(p,salt,u));
      for(let i=0;;){
        const k1=cat(p,K,u),big=new Uint8Array(k1.length*64);
        for(let j=0;j<64;j++)big.set(k1,j*k1.length);
        const e=cbcEnc(K.subarray(0,16),K.subarray(16,32),big);
        let s=0;for(let j=0;j<16;j++)s+=e[j];
        K=await sha(['SHA-256','SHA-384','SHA-512'][s%3],e);
        i++;
        if(i>63&&e[e.length-1]<=i-32)break;
      }
      return K.subarray(0,32);
    }
    // Algorithms 2, 4 and 5: the RC4 and AES-128 file key from a padded user password, checked against /U.
    function userKey(padded){
      const pb=new Uint8Array(4);new DataView(pb.buffer).setInt32(0,E.P,true);
      let h=md5(cat(padded,E.O.subarray(0,32),pb,E.id0,E.R>=4&&!E.encMeta?Uint8Array.from([255,255,255,255]):new Uint8Array(0)));
      if(E.R>=3)for(let i=0;i<50;i++)h=md5(h.subarray(0,E.n));
      const k=h.slice(0,E.n);
      if(E.R===2)return same(rc4(k,PAD),E.U,32)?k:null;
      let u=md5(cat(PAD,E.id0));
      for(let i=0;i<20;i++)u=rc4(k.map(x=>x^i),u);
      return same(u,E.U,16)?k:null;
    }
    // Algorithm 7: the owner password decrypts /O into the padded user password.
    function ownerToUser(p){
      let h=md5(pad32(p));if(E.R>=3)for(let i=0;i<50;i++)h=md5(h);
      const k=h.subarray(0,E.n);let u=E.O.subarray(0,32);
      if(E.R===2)return rc4(k,u);
      for(let i=19;i>=0;i--)u=rc4(k.map(x=>x^i),u);
      return u;
    }

    const objKey=(num,gen,aes)=>{
      const k=cat(key,Uint8Array.from([num&255,(num>>8)&255,(num>>16)&255,gen&255,(gen>>8)&255]),aes?enc('sAlT'):new Uint8Array(0));
      return md5(k).subarray(0,Math.min(16,key.length+5));
    };
    const decrypt=(m,num,gen,d)=>m==='rc4'?rc4(objKey(num,gen,false),d):m==='aes'?aesObj(objKey(num,gen,true),d):m==='aes256'?aesObj(key,d):d;
    const walk=(v,f)=>Array.isArray(v)?v.map(x=>walk(x,f)):v.dict?{dict:new Map([...v.dict].map(([k,x])=>[k,walk(x,f)]))}:v.str?{str:f(v.str)}:v;

    function ser(v){
      if(Array.isArray(v))return '['+v.map(ser).join(' ')+']';
      if(v.dict){let s='<<';for(const [k,x] of v.dict)s+='/'+k+' '+ser(x);return s+'>>'}
      if(v.str){let s='<';for(const x of v.str)s+=HEX[x];return s+'>'}
      if(v.name!==undefined)return '/'+v.name;
      if(v.ref)return v.ref[0]+' '+v.ref[1]+' R';
      if(v.num!==undefined)return v.num;
      return v.kw||'null';
    }

    async function save(){
      if(!key)throw fail('locked','Enter the password first.');
      const encNum=encRef.ref?encRef.ref[0]:-1,out=new Map();
      for(const o of objs.values()){
        if(o.num===encNum)continue;
        const type=dget(o.val,'Type');
        if(o.stream&&isName(type,'XRef'))continue;   // replaced by a plain xref table
        if(dget(o.val,'Linearized'))continue;        // the new file is not linearized
        const val=walk(o.val,s=>decrypt(strM,o.num,o.gen,s));
        let data=o.stream;
        if(data&&!(isName(type,'Metadata')&&!E.encMeta))data=decrypt(stmM,o.num,o.gen,data);
        if(data&&isName(type,'ObjStm')){await unpack(val,data,o.pos,out);continue}
        const cur=out.get(o.num);
        if(!cur||cur.pos<o.pos)out.set(o.num,{num:o.num,gen:o.gen,val,data,pos:o.pos});
      }
      const parts=[];let at=0;
      const push=x=>{const u=typeof x==='string'?enc(x):x;parts.push(u);at+=u.length};
      push(header+'\n%\xE2\xE3\xCF\xD3\n');
      const nums=[...out.keys()].sort((a,b)=>a-b),offs=new Map();
      for(const n of nums){
        const o=out.get(n);offs.set(n,at);
        if(o.data&&o.val.dict){
          o.val.dict.set('Length',{num:String(o.data.length)});
          push(`${n} ${o.gen} obj\n${ser(o.val)}\nstream\n`);push(o.data);push('\nendstream\nendobj\n');
        }else push(`${n} ${o.gen} obj\n${ser(o.val)}\nendobj\n`);
      }
      const size=(nums.length?nums[nums.length-1]:0)+1,xref=at;
      let x=`xref\n0 ${size}\n`;
      for(let i=0;i<size;i++)x+=offs.has(i)?String(offs.get(i)).padStart(10,'0')+' '+String(out.get(i).gen).padStart(5,'0')+' n\r\n':'0000000000 65535 f\r\n';
      const trailer=new Map([['Size',{num:String(size)}],['Root',tr.get('Root')]]);
      if(tr.has('Info'))trailer.set('Info',tr.get('Info'));
      if(tr.has('ID'))trailer.set('ID',tr.get('ID'));
      push(x+'trailer\n'+ser({dict:trailer})+`\nstartxref\n${xref}\n%%EOF\n`);
      return cat(...parts);
    }
    // An object stream packs many small objects into one compressed stream. They are written out as normal objects.
    async function unpack(val,data,pos,out){
      let f=dget(val,'Filter');f=f?(Array.isArray(f)?f:[f]):[];
      for(const x of f){
        if(x.name!=='FlateDecode')throw fail('unsupported','This PDF packs objects with the '+x.name+' filter, which Benchtop cannot unpack.');
        const pr=dget(dget(val,'DecodeParms'),'Predictor');
        if(pr&&intOf(pr)>1)throw fail('unsupported','This PDF packs objects with a predictor Benchtop cannot unpack.');
        data=await inflate(data);
      }
      const n=intOf(dget(val,'N'))||0,first=intOf(dget(val,'First'))||0,L=new Lexer(data),idx=[];
      for(let i=0;i<n;i++){const a=L.tok(),b=L.tok();if(a.k!=='num'||b.k!=='num')break;idx.push([+a.v,+b.v])}
      for(const [num,off] of idx){
        L.p=first+off;
        const cur=out.get(num),top=objs.get(num);
        if(cur&&cur.pos>pos)continue;
        if(top&&top.pos>pos&&!(top.stream&&isName(dget(top.val,'Type'),'ObjStm')))continue; // a later top-level copy wins
        out.set(num,{num,gen:0,val:L.obj(),data:null,pos});
      }
    }

    return {
      encrypted:true,method:label,revision:E.R,
      async tryPassword(pw){const k=await fileKey(pw||'');if(k){key=k;return true}return false},
      save
    };
  }

  return {open,_t:{md5,rc4,cbcEnc,cbcDec}};
})();

if(typeof document!=='undefined')(()=>{
  const p=$('#p-pdf');
  p.innerHTML=`<div class="tool">
    <div class="opts">
      <label class="btn">Choose PDF<input type="file" id="pd-file" accept="application/pdf,.pdf" hidden></label>
      <span class="note" id="pd-name"></span>
    </div>
    <div class="im-drop" id="pd-drop">Drop a password-protected PDF here, or click to choose one.<br><span class="note">It is unlocked in this tab. The file and the password are never uploaded or saved.</span></div>
    <form class="opts hide" id="pd-form" autocomplete="off" onsubmit="return false">
      <label class="chk">Password <input type="password" id="pd-pw" autocomplete="off" spellcheck="false" style="width:240px"></label>
      <button class="primary" id="pd-go" type="submit">Remove password</button>
    </form>
    <div class="msg info" id="pd-msg"></div>
    <div class="opts hide" id="pd-out"><button class="primary" id="pd-dl">Download unlocked PDF</button><span class="note" id="pd-sz"></span></div>
    <div class="note">Use this only on PDFs you are allowed to unlock. The new file has no password and no print or copy restrictions. Page content is copied unchanged; digital signatures stop being valid.</div>
  </div>`;

  const msg=$('#pd-msg'),form=$('#pd-form'),pw=$('#pd-pw'),out=$('#pd-out');
  let file=null,doc=null,url=null,gen=0;
  const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
  const say=(t,cls='info')=>{msg.className='msg '+cls;msg.textContent=t};
  const outName=()=>(file.name.replace(/\.pdf$/i,'')||'document')+'-unlocked.pdf';
  const reset=()=>{doc=null;if(url){URL.revokeObjectURL(url);url=null}out.classList.add('hide');form.classList.add('hide');pw.value=''};

  async function load(f){
    if(!f)return;
    if(!/\.pdf$/i.test(f.name)&&f.type!=='application/pdf'){toast('That is not a PDF');return}
    const g=++gen;reset();file=f;
    $('#pd-name').textContent=f.name+' · '+size(f.size);
    say('Reading…');
    try{
      const d=PdfUnlock.open(new Uint8Array(await f.arrayBuffer()));
      if(g!==gen)return;
      if(!d.encrypted){say('This PDF has no password. There is nothing to remove.','warn');return}
      doc=d;
      if(await d.tryPassword('')){
        say(`This PDF opens without a password but has an owner password (${d.method}) that limits printing or copying. Press Remove password to make a copy without it.`,'warn');
        form.classList.remove('hide');pw.placeholder='not needed';
      }else{
        say(`This PDF is locked with ${d.method}. Enter its password.`);
        form.classList.remove('hide');pw.placeholder='';pw.focus();
      }
    }catch(e){if(g===gen)say(e.message||'Could not read this PDF','')}
  }

  async function unlock(){
    if(!doc)return;
    const g=gen;
    say('Unlocking…');$('#pd-go').disabled=true;
    await new Promise(r=>setTimeout(r,20)); // let the message paint before the heavy work
    try{
      if(!await doc.tryPassword(pw.value)){if(g===gen){say('Wrong password. Try again; either the open password or the owner password works.','');pw.select()}return}
      const bytes=await doc.save();
      if(g!==gen)return;
      pw.value='';
      if(url)URL.revokeObjectURL(url);
      url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      $('#pd-sz').textContent=`${outName()} · ${size(bytes.length)}`;
      out.classList.remove('hide');form.classList.add('hide');
      say('Password removed. The download has started; use the button if it did not.','ok');
      download();
    }catch(e){if(g===gen)say('Could not unlock: '+(e.message||e),'')}
    finally{$('#pd-go').disabled=false}
  }
  function download(){if(!url)return;const a=document.createElement('a');a.href=url;a.download=outName();document.body.append(a);a.click();a.remove()}

  $('#pd-file').addEventListener('change',e=>{load(e.target.files[0]);e.target.value=''});
  $('#pd-drop').addEventListener('click',()=>$('#pd-file').click());
  form.addEventListener('submit',e=>{e.preventDefault();unlock()});
  $('#pd-dl').addEventListener('click',download);
  addEventListener('dragover',e=>{if(Bench.active==='pdf'){e.preventDefault();p.classList.add('dropping')}});
  addEventListener('dragleave',e=>{if(!e.relatedTarget)p.classList.remove('dropping')});
  addEventListener('drop',e=>{if(Bench.active!=='pdf')return;e.preventDefault();p.classList.remove('dropping');load(e.dataTransfer.files[0])});

  Bench.pdf={load:f=>{Bench.show('pdf');load(f)}};
})();
