/* Checksum: a short timed number puzzle for a break.
   Drag a chain through touching tiles (diagonals count) so the digits add up to the target.
   Each target is made from a real chain on the board, so it is always solvable.
   Longer chains score more, quick solves build a combo, and a wrong sum costs time.
   The clock pauses when you switch to another tool or tab. */
(()=>{
  const N=6,START=60,CAP=60,GAIN=2,PENALTY=3,COMBO_WINDOW=5,COMBO_MAX=5,BEST='bt-game-best';
  const p=$('#p-game');
  p.innerHTML=`<div class="gm">
    <div class="gm-top">
      <div class="gm-stat gm-big"><span>Target</span><b id="gm-target">–</b></div>
      <div class="gm-stat"><span>Chain sum</span><b id="gm-sum">0</b></div>
      <div class="gm-stat"><span>Score</span><b id="gm-score">0</b></div>
      <div class="gm-stat"><span>Combo</span><b id="gm-combo">×1</b></div>
      <div class="gm-stat"><span>Best</span><b id="gm-best">0</b></div>
    </div>
    <div class="gm-bar"><i id="gm-time"></i><span id="gm-secs"></span></div>
    <div class="gm-wrap">
      <div class="gm-board" id="gm-board"></div>
      <div class="gm-over" id="gm-over"></div>
    </div>
    <p class="note gm-help">Drag through touching tiles, diagonals included, so they add up to the target. Drag back to undo a step. Longer chains score more. Solving within ${COMBO_WINDOW} s of the last one raises the combo. A wrong sum costs ${PENALTY} s.</p>
  </div>`;

  const board=$('#gm-board'),over=$('#gm-over');
  let grid=[],tiles=[],path=[],target=0,score=0,combo=1,lastSolve=0,timeLeft=START,running=false,chains=0,longest=0,uid=0,raf=0,prev=0;
  let best=+(localStorage.getItem(BEST)||0);
  $('#gm-best').textContent=best;

  const rnd=n=>Math.floor(Math.random()*n);
  // Small digits a bit more often, so long chains stay possible.
  const digit=()=>[1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,9][rnd(16)];
  const adj=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))===1;
  const inPath=(r,c)=>path.findIndex(([pr,pc])=>pr===r&&pc===c);

  function newTarget(){
    const maxLen=Math.min(6,3+Math.floor(chains/4)),minLen=chains<3?2:3;
    for(let t=0;t<400;t++){
      const len=minLen+rnd(maxLen-minLen+1);
      const walk=[[rnd(N),rnd(N)]];
      while(walk.length<len){
        const [r,c]=walk[walk.length-1],opts=[];
        for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
          const nr=r+dr,nc=c+dc;
          if((dr||dc)&&nr>=0&&nr<N&&nc>=0&&nc<N&&!walk.some(([a,b])=>a===nr&&b===nc))opts.push([nr,nc]);
        }
        if(!opts.length)break;
        walk.push(opts[rnd(opts.length)]);
      }
      if(walk.length===len){target=walk.reduce((s,[r,c])=>s+grid[r][c].v,0);break}
    }
    const el=$('#gm-target');el.textContent=target;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');
  }

  function render(drops){
    board.innerHTML='';tiles=[];
    for(let r=0;r<N;r++){
      tiles.push([]);
      for(let c=0;c<N;c++){
        const t=h('div','gm-t',String(grid[r][c].v));
        t.dataset.r=r;t.dataset.c=c;
        const d=drops&&drops[grid[r][c].id];
        if(d){t.style.setProperty('--d',d);t.classList.add('fall')}
        board.append(t);tiles[r].push(t);
      }
    }
    paint();
  }
  function paint(){
    const sum=path.reduce((s,[r,c])=>s+grid[r][c].v,0);
    tiles.flat().forEach(t=>t.classList.remove('sel','head'));
    path.forEach(([r,c],i)=>{tiles[r][c].classList.add('sel');if(i===path.length-1)tiles[r][c].classList.add('head')});
    const s=$('#gm-sum');s.textContent=sum;
    s.className=!path.length?'':sum===target?'ok':sum>target?'bad':'';
  }
  function hud(){
    $('#gm-score').textContent=score.toLocaleString();
    $('#gm-combo').textContent='×'+combo;
    $('#gm-combo').classList.toggle('hot',combo>1);
    $('#gm-time').style.width=Math.max(0,timeLeft/CAP*100)+'%';
    $('#gm-time').classList.toggle('low',timeLeft<10);
    $('#gm-secs').textContent=Math.ceil(Math.max(0,timeLeft))+' s';
  }
  function float(text,cls,r,c){
    const f=h('div','gm-float '+cls,text);
    f.style.left=((c+.5)/N*100)+'%';f.style.top=((r+.5)/N*100)+'%';
    board.parentNode.append(f);setTimeout(()=>f.remove(),900);
  }

  function submit(){
    if(!running||!path.length)return;
    const sum=path.reduce((s,[r,c])=>s+grid[r][c].v,0),[hr,hc]=path[path.length-1];
    if(path.length<2){path=[];paint();return}
    if(sum!==target){
      timeLeft-=PENALTY;combo=1;
      board.classList.remove('shake');void board.offsetWidth;board.classList.add('shake');
      float('−'+PENALTY+' s','bad',hr,hc);
      path=[];paint();hud();return;
    }
    const now=performance.now();
    combo=now-lastSolve<COMBO_WINDOW*1000&&lastSolve?Math.min(COMBO_MAX,combo+1):1;
    lastSolve=now;
    const pts=sum*path.length*combo;
    score+=pts;chains++;longest=Math.max(longest,path.length);
    timeLeft=Math.min(CAP,timeLeft+GAIN+Math.max(0,path.length-3));
    float('+'+pts,'ok',hr,hc);
    // Remove the chain, let each column fall, and fill from the top.
    const gone=new Set(path.map(([r,c])=>r*N+c)),drops={};
    for(let c=0;c<N;c++){
      const keep=[]; // surviving tiles, top to bottom, with the row they were in
      for(let r=0;r<N;r++)if(!gone.has(r*N+c))keep.push({cell:grid[r][c],r});
      const fresh=N-keep.length;
      for(let i=0;i<fresh;i++){const cell={v:digit(),id:++uid};grid[i][c]=cell;drops[cell.id]=fresh}
      keep.forEach(({cell,r},i)=>{const nr=fresh+i;grid[nr][c]=cell;if(nr>r)drops[cell.id]=nr-r});
    }
    path=[];render(drops);newTarget();hud();
  }

  // Pointer input. A tile counts only when the pointer is near its middle, so diagonal moves do not catch a neighbour by accident.
  function tileAt(x,y){
    const el=document.elementFromPoint(x,y)?.closest('.gm-t');
    if(!el||!board.contains(el))return null;
    const b=el.getBoundingClientRect(),fx=(x-b.left)/b.width,fy=(y-b.top)/b.height;
    if(fx<.18||fx>.82||fy<.18||fy>.82)return null;
    return [+el.dataset.r,+el.dataset.c];
  }
  function step(rc){
    if(!rc)return;
    const i=inPath(rc[0],rc[1]);
    if(!path.length){path=[rc];paint();return}
    if(i>-1&&i===path.length-2){path.pop();paint();return} // moved back onto the previous tile: undo one step
    if(i===-1&&adj(path[path.length-1],rc)){path.push(rc);paint()}
  }
  let dragging=false;
  board.addEventListener('pointerdown',e=>{
    if(!running)return;
    e.preventDefault();dragging=true;path=[];
    board.setPointerCapture(e.pointerId);
    const el=e.target.closest('.gm-t');if(el)step([+el.dataset.r,+el.dataset.c]);
  });
  board.addEventListener('pointermove',e=>{if(dragging)step(tileAt(e.clientX,e.clientY))});
  const end=()=>{if(!dragging)return;dragging=false;submit()};
  board.addEventListener('pointerup',end);
  board.addEventListener('pointercancel',()=>{dragging=false;path=[];paint()});

  function loop(t){
    const dt=prev?(t-prev)/1000:0;prev=t;
    if(running&&Bench.active==='game'&&!document.hidden){
      timeLeft-=dt;
      if(timeLeft<=0){timeLeft=0;hud();finish();return}
      hud();
    }
    raf=requestAnimationFrame(loop);
  }
  function start(){
    grid=[...Array(N)].map(()=>[...Array(N)].map(()=>({v:digit(),id:++uid})));
    score=0;combo=1;lastSolve=0;timeLeft=START;chains=0;longest=0;path=[];
    over.classList.add('hide');
    render();newTarget();hud();
    running=true;prev=0;cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);
  }
  function finish(){
    running=false;dragging=false;path=[];paint();
    const isBest=score>best;
    if(isBest){best=score;try{localStorage.setItem(BEST,best)}catch(e){};$('#gm-best').textContent=best}
    screen(`<h2>${isBest&&score?'New best':'Time'}</h2>
      <div class="gm-final">${score.toLocaleString()}</div>
      <p>${chains} chain${chains===1?'':'s'} · longest ${longest} · best ${best.toLocaleString()}</p>`,'Play again');
  }
  function screen(body,btn){
    over.innerHTML=`<div class="gm-card">${body}<button class="primary" id="gm-go">${btn}</button><div class="note">or press Space</div></div>`;
    over.classList.remove('hide');
    $('#gm-go').addEventListener('click',start);
  }
  addEventListener('keydown',e=>{
    if(Bench.active!=='game'||over.classList.contains('hide')||/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))return;
    if(e.key===' '||e.key==='Enter'){e.preventDefault();start()}
  });

  // Idle board behind the start card.
  grid=[...Array(N)].map(()=>[...Array(N)].map(()=>({v:digit(),id:++uid})));
  render();hud();
  screen(`<h2>Checksum</h2><p>Chain touching digits to hit the target.<br>${START} seconds. Each solve adds time.</p>`,'Start');
})();
