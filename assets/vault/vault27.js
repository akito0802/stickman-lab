/* Special weapons vault: artwork, room projection and presentation only.
 * The existing simulation remains authoritative for movement and combat. */
window.StickmanVault27 = (() => {
  'use strict';
  const VERSION = '2.10.8.27';
  const SCALE = 0.4, FLOOR = 330, OFFSET_Y = FLOOR * (1 - SCALE);
  const preview = new URLSearchParams(location.search).get('room') === 'special-vault';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const assetURL = new URL('special-vault-v27.webp', document.currentScript.src).href;
  const art = new Image();
  art.decoding = 'async';
  let loaded = false, failed = false, requested = false, enabled = false;
  let resizeAt = 0, ratio = 1, ui = null, context = null, noticeUntil = 0;
  let pulse = { station: -1, until: 0 }, dialog = null, focusBefore = null;
  let frameCount = 0, frameWindow = 0, smooth = true, lastTime = 0;
  const stations = [
    { x: 520, color: '#72e7ff', name: '試作兵器保管エリア', code: '01 / PROTOTYPE',
      text: '多連装エネルギー砲。砲身の冷却経路と、固定アームの保持圧を確認する。',
      detail: '兵器固定：正常　／　冷却回路：待機', action: '冷却循環をテスト', result: '01 冷却循環・固定アームの保持圧を確認' },
    { x: 980, color: '#d49bff', name: '特殊エネルギー収容エリア', code: '02 / CONTAINMENT',
      text: '封じ込められた高密度エネルギー。位相を調整すると、コアの脈動が穏やかになる。',
      detail: '収容磁場：稼働中　／　位相：調整待ち', action: 'コアの位相を安定化', result: '02 エネルギーコアの位相を安定化' },
    { x: 1490, color: '#ff8e9b', name: '国家機密保管庫', code: '03 / CLASSIFIED',
      text: 'ORIGIN管理下の封印扉。認証署名とロックの整合性を照合する。保管庫の封印は維持される。',
      detail: '機密レベル：最上位　／　封印：有効', action: '封印の認証署名を照合', result: '03 ORIGINの認証署名・封印を確認' }
  ];
  const fog = document.createElement('canvas');
  fog.width = fog.height = 96;
  const fg = fog.getContext('2d');
  const gradient = fg.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'rgba(185,183,220,.25)');
  gradient.addColorStop(.4,'rgba(133,132,176,.12)');
  gradient.addColorStop(1,'rgba(106,101,150,0)');
  fg.fillStyle=gradient; fg.fillRect(0,0,96,96);

  function load() {
    if (requested) return;
    requested = true;
    art.onload = () => { loaded = true; failed = false; };
    art.onerror = () => { failed = true; };
    art.src = assetURL;
  }
  function state(h) {
    let v = h.vault27;
    if (!v || typeof v !== 'object' || Array.isArray(v)) v = h.vault27 = {};
    if (!Array.isArray(v.verified)) v.verified = [];
    v.verified = [...new Set(v.verified.filter(i => Number.isInteger(i) && i >= 0 && i < 3))];
    return v;
  }
  function el(tag, text, parent, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    if (parent) parent.append(node);
    return node;
  }
  function makeUI() {
    if (ui) return;
    const root = el('section', '', document.body, 'vault27-interface');
    root.setAttribute('aria-label','特殊兵器保管室');
    const top = el('div','',root,'vault27-top');
    const menu = el('button','☰',top,'vault27-menu');
    menu.setAttribute('aria-label','ゲームメニュー');
    menu.onclick=()=>document.getElementById('edenUnifiedMenu').click();
    const vitals=el('div','',top,'vault27-vitals');
    const level=el('div','RAVEN',vitals,'vault27-level');
    const bars=[];
    for (const [label,color] of [['HP','#62e5d2'],['SP','#8cc8ff']]) {
      const row=el('div','',vitals,'vault27-meter'); el('span',label,row);
      const track=el('div','',row,'vault27-track'), fill=el('i','',track);
      fill.style.background=color; const text=el('span','',track,'vault27-value');
      bars.push({fill,text});
    }
    const title=el('div','',top,'vault27-title');
    el('span','GENESIS / RESTRICTED SECTOR',title);
    el('strong','特殊兵器保管室',title);
    el('small','Stickman Lab  v'+VERSION,title);
    const objective=el('div','',top,'vault27-objective');
    el('small','◇ MAIN',objective); el('div','保管設備の封印状態を確認',objective);
    const progress=el('span','0 / 3',objective,'vault27-progress');
    const action=el('button','設備を調査',root,'vault27-action');
    action.hidden=true;
    action.onclick=()=>context?.activate();
    const bar=el('div','',root,'vault27-bottom');
    const hint=el('span','移動 ← → / WASD　攻撃 L　調査 E',bar,'vault27-key-hint');
    const inspect=el('button','鑑賞',bar,'vault27-view-button');
    inspect.setAttribute('aria-pressed','false');
    inspect.onclick=()=>{ const on=document.body.classList.toggle('vault27-view'); inspect.textContent=on?'操作に戻る':'鑑賞'; inspect.setAttribute('aria-pressed',String(on)); };
    if (preview) {
      const leave=el('a','体験を終了',bar,'vault27-exit');
      const target=new URL(location.href); target.searchParams.delete('room'); leave.href=target.href;
      el('span','体験モード・進行は保存されません',bar,'vault27-preview-label');
    }
    const notice=el('div','',root,'vault27-notice'); notice.setAttribute('role','status');
    ui={root,level,bars,progress,action,notice,hint};
    document.addEventListener('keydown',event=>{
      if(!enabled || event.repeat || event.ctrlKey || event.metaKey || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName))return;
      if(event.key==='Escape'&&dialog){event.preventDefault();closeDialog();return;}
      if((event.key==='e'||event.key==='E')&&!dialog&&!ui.action.hidden){event.preventDefault();context?.activate();}
    });
  }
  function setRoom(value) {
    const next=!!value;
    if(next===enabled)return;
    enabled=next;
    document.body.classList.toggle('vault27',enabled);
    if(enabled){load();makeUI();resizeAt=0;frameWindow=0;}
    else {closeDialog();context=null;document.body.classList.remove('vault27-view');}
  }
  function prepare(canvas, ctx, time) {
    if(enabled && time>=resizeAt){
      const rect=canvas.getBoundingClientRect();
      const display=Math.min(rect.width,rect.height*1.8);
      ratio=Math.max(1,Math.min(3,Math.ceil(display/720*(devicePixelRatio||1))));
      resizeAt=time+1000;
    }
    if(!enabled)ratio=1;
    const w=720*ratio,h=400*ratio;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    if(enabled){
      lastTime=time;
      if(!frameWindow)frameWindow=time;
      frameCount++;
      if(time-frameWindow>2400){smooth=frameCount*1000/(time-frameWindow)>42;frameWindow=time;frameCount=0;}
    }
  }
  function project(ctx) {if(enabled){ctx.translate(0,OFFSET_Y);ctx.scale(SCALE,SCALE);}}
  function pointer(px,py) {return enabled?{x:px/SCALE,y:(py-OFFSET_Y)/SCALE}:{x:px,y:py};}
  function halo(ctx,x,y,r,color,alpha=1) {
    ctx.save();ctx.globalAlpha=alpha;
    const grad=ctx.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color);grad.addColorStop(1,'transparent');
    ctx.fillStyle=grad;ctx.fillRect(x-r,y-r,r*2,r*2);ctx.restore();
  }
  function fallback(ctx) {
    ctx.fillStyle='#07101b';ctx.fillRect(0,0,720,400);
    stations.forEach((s,i)=>{
      const left=30+i*230;
      const metal=ctx.createLinearGradient(left,0,left+205,0);
      metal.addColorStop(0,'#13232e');metal.addColorStop(.5,'#233a49');metal.addColorStop(1,'#0c1420');
      ctx.fillStyle=metal;ctx.fillRect(left,85,205,240);ctx.strokeStyle=s.color+'55';ctx.strokeRect(left,85,205,240);
      ctx.fillStyle=s.color;ctx.font='10px sans-serif';ctx.fillText(s.code,left+10,108);
    });
    ctx.strokeStyle='#d6a2ff';ctx.lineWidth=3;ctx.beginPath();ctx.arc(383,208,36,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='#7396a4';ctx.lineWidth=12;ctx.beginPath();ctx.arc(624,214,61,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#162632';ctx.fillRect(0,330,720,70);
    ctx.fillStyle='#adbecd';ctx.font='9px sans-serif';
    ctx.fillText(failed?'背景の読み込みに失敗しました。再読み込みで再試行できます。':'背景を読み込み中…',18,385);
  }
  function draw(ctx,ev) {
    if(!enabled)return false;
    load();
    const h=ev.armory,v=state(h),time=reducedMotion.matches?0:lastTime/1000;
    ctx.save();
    if(loaded)ctx.drawImage(art,0,0,720,400);else fallback(ctx);
    // The source art already provides static lighting; keep dynamic light restrained.
    const stable=v.verified.includes(1),tempo=stable?.55:1;
    const breathing=.55+.25*Math.sin(time*1.6*tempo);
    ctx.globalCompositeOperation='screen';
    halo(ctx,383,208,49,'#a447e8',.12*breathing);
    for(let ring=0;ring<3;ring++){
      ctx.save();ctx.translate(383,208);ctx.rotate(time*.17*tempo+ring*1.03);
      ctx.beginPath();ctx.ellipse(0,0,36+ring*2,9+ring*5,0,0,Math.PI*2);
      ctx.strokeStyle=ring===0?'#f7c1ff66':'#b16fff4d';ctx.lineWidth=.5;ctx.stroke();
      const angle=time*(.6+ring*.15)*tempo;
      ctx.fillStyle='#f8d2ff';ctx.beginPath();ctx.arc(Math.cos(angle)*(36+ring*2),Math.sin(angle)*(9+ring*5),1,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    // Tiny drifting motes and LED activity, no per-frame blur filters.
    const count=smooth?18:8;
    for(let i=0;i<count;i++){
      const px=296+(i*47.3+time*(2+i%3))%178,py=140+((i*29.9-time*(3+i%4))%144+144)%144;
      ctx.globalAlpha=.18+.18*Math.sin(time*.7+i)**2;ctx.fillStyle=i%3?'#d7abff':'#baf2ff';ctx.fillRect(px,py, .65,.65);
    }
    ctx.globalAlpha=1;
    for(const lamp of [[554,139],[682,139]])halo(ctx,lamp[0],lamp[1],11,'#ff274b',.15+.13*Math.sin(time*2.1)**2);
    const scan=reducedMotion.matches?90:((time*17)%105);
    ctx.strokeStyle='#a0f4ff33';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(78,165+scan);ctx.lineTo(240,165+scan);ctx.stroke();
    // The crane is part of the detailed artwork; its working indicator cycles.
    halo(ctx,216,110,5,'#ffc075',.25+.12*Math.sin(time*2));
    if(pulse.until>lastTime){
      const i=pulse.station,cx=[158,383,624][i],cy=[215,208,214][i];
      const phase=(pulse.until-lastTime)/3000,rad=16+(1-phase)*72;
      ctx.strokeStyle=stations[i].color;ctx.globalAlpha=phase*.6;ctx.lineWidth=.7;
      ctx.beginPath();ctx.ellipse(cx,cy,rad,rad*.75,0,0,Math.PI*2);ctx.stroke();
      halo(ctx,cx,cy,80,stations[i].color,.12*phase);ctx.globalAlpha=1;
    }
    ctx.globalCompositeOperation='source-over';
    const mistCount=smooth?10:5;
    for(let i=0;i<mistCount;i++){
      const px=265+(i*51+time*7)%215,py=292+Math.sin(time*.4+i)*4;
      ctx.globalAlpha=.25;ctx.drawImage(fog,px-24,py,62,19);
    }
    ctx.globalAlpha=1;
    // Small floor glints follow the core rather than repainting the floor.
    ctx.globalCompositeOperation='screen';
    for(let i=0;i<9;i++){
      ctx.fillStyle=`rgba(200,133,255,${.06+.025*Math.sin(time+i)})`;
      ctx.fillRect(340+i%3*7,306+i*2.4,75-i*4,.5);
    }
    ctx.restore();return true;
  }
  function foreground(ctx,time,stats) {
    if(!enabled||!ui)return;
    const h=context?.h;
    ctx.save();
    // Contact shadow is drawn before the actor by shadow(); only low mist passes in front.
    if(!document.body.classList.contains('vault27-view')){
      const points=[208,392,596],v=h?state(h):{verified:[]};
      points.forEach((px,i)=>{
        const done=v.verified.includes(i),near=context?.target===i;
        ctx.strokeStyle=done?'#80e3bf':stations[i].color;ctx.fillStyle=ctx.strokeStyle;ctx.globalAlpha=near?1:.65;
        ctx.beginPath();ctx.moveTo(px,292);ctx.lineTo(px+2.5,296);ctx.lineTo(px,300);ctx.lineTo(px-2.5,296);ctx.closePath();
        done?ctx.fill():ctx.stroke();
      });
    }
    ctx.restore();
    const levelText='RAVEN  /  LV.'+stats.level;if(ui.level.textContent!==levelText)ui.level.textContent=levelText;
    const values=[[stats.hp,stats.maxHP],[stats.stamina,100]];
    values.forEach(([value,max],i)=>{const width=Math.max(0,Math.min(100,value/max*100))+'%',text=Math.ceil(value)+' / '+max;if(ui.bars[i].fill.style.width!==width)ui.bars[i].fill.style.width=width;if(ui.bars[i].text.textContent!==text)ui.bars[i].text.textContent=text;});
    const progress=(h?state(h).verified.length:0)+' / 3';if(ui.progress.textContent!==progress)ui.progress.textContent=progress;
    ui.notice.hidden=time>noticeUntil;
  }
  function shadow(ctx,actorX,actorY) {
    if(!enabled)return;
    ctx.save();ctx.globalAlpha=Math.max(.04,.3-(330-actorY)*.001);
    ctx.fillStyle='#02040a';ctx.beginPath();ctx.ellipse(actorX*SCALE,330,8,1.8,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function notify(text) {if(ui){ui.notice.textContent=text;noticeUntil=performance.now()+4200;ui.notice.hidden=false;}}
  function closeDialog(){
    if(!dialog)return;
    dialog.remove();dialog=null;
    const current=context;current?.resume();focusBefore?.focus();focusBefore=null;
  }
  function openStation(index) {
    if(!context||dialog||context.paused())return;
    const current=context,station=stations[index];
    current.pause();focusBefore=document.activeElement;
    dialog=el('div','',document.body,'vault27-dialog');
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','vault27-dialog-title');
    const card=el('section','',dialog);card.style.setProperty('--station-color',station.color);
    el('small',station.code,card);const title=el('h2',station.name,card);title.id='vault27-dialog-title';
    el('p',station.text,card);el('p',station.detail,card,'vault27-readout');
    if(state(current.h).verified.includes(index))el('p','✓ 確認済み。再度テストできます。',card,'vault27-confirmed');
    const row=el('div','',card,'vault27-dialog-buttons');
    const cancel=el('button','探索に戻る',row);cancel.onclick=closeDialog;
    const run=el('button',station.action,row,'vault27-primary');
    run.onclick=()=>{
      const v=state(current.h);if(!v.verified.includes(index))v.verified.push(index);
      current.record();current.save();pulse={station:index,until:performance.now()+3000};
      closeDialog();notify(station.result+(v.verified.length===3?' — 全3設備の確認完了':''));
    };
    dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog();});
    dialog.addEventListener('keydown',e=>{
      if(e.key==='Tab'){e.preventDefault();(document.activeElement===run?cancel:run).focus();}
    });
    run.focus();
  }
  function interact(h,actorX,callbacks) {
    makeUI();state(h);
    let target=stations.findIndex(s=>Math.abs(actorX-s.x)<110);
    const exit=actorX<185;
    context={...callbacks,h,target,activate(){if(callbacks.paused())return;if(exit)callbacks.back();else if(target>=0)openStation(target);}};
    ui.action.hidden=!(exit||target>=0)||!!dialog;
    ui.action.textContent=exit?'← 中央通路へ':target>=0?stations[target].name+'を調査':'';
  }
  const api={preview,version:VERSION,active:()=>enabled,setRoom,prepare,project,pointer,draw,foreground,shadow,interact,state,notify,
    assetStatus:()=>({loaded,failed,width:art.naturalWidth,height:art.naturalHeight}),launch:null};
  if(preview)window.addEventListener('load',()=>{if(api.launch)api.launch();},{once:true});
  return api;
})();
