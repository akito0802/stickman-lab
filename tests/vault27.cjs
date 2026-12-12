// Browser-level regressions for the room's projection, input, persistence and fallback.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'test-results');
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const [i,m] of [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].entries())new vm.Script(m[1],{filename:'inline-'+i});
new vm.Script(fs.readFileSync(path.join(root,'assets/vault/vault27.js'),'utf8'));
let before='';try{before=execFileSync('git',['-c','safe.directory='+root,'show','ff3ce9e:index.html'],{cwd:root,encoding:'utf8'});}catch{}
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://local').pathname);
  if(pathname==='/__before.html'&&before){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(before);return;}
  const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const errors=[],results=[];
let browser,current;
const KEY='stickmanLab.eden.profile.v1';
const seed={schema:1,level:7,xp:0,hp:100,maxHP:100,rank:'E',corruption:0,faction:null,chapter:1,flags:{chapter01:{schema:1,area:4,done:[0,1,2,3],visited:[0,1,2,3,4],x:890,events:{armoryGear:true,armoryWon:true,armoryRecord:true,armory:{room:8,visited:[0,8],read:[],claimed:[]}},checkpoint:{area:4,room:8,x:890},complete:false}},relationships:{},inventory:[],unlocks:[]};
function watch(page,name){page.on('pageerror',e=>errors.push(name+': '+e.stack));return page;}
async function position(page,value){await page.evaluate(v=>{x=v;vx=0;},value);await page.waitForTimeout(80);}
async function inspect(page,i){
  await position(page,[520,980,1490][i]);
  await page.locator('.vault27-action').click();
  assert.equal(await page.locator('.vault27-dialog').count(),1);
  assert.equal(await page.evaluate(()=>!!edenPausedAt),true);
  await page.locator('.vault27-primary').click();
  await page.waitForTimeout(80);
  assert.equal(await page.locator('.vault27-dialog').count(),0);
  assert.equal(await page.evaluate(()=>!!edenPausedAt),false);
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const desktop=await browser.newContext({viewport:{width:1440,height:800},deviceScaleFactor:1,locale:'ja-JP'});
  const page=current=watch(await desktop.newPage(),'desktop');
  await page.goto(base);
  await page.evaluate(({KEY,seed})=>{localStorage.setItem(KEY,JSON.stringify(seed));localStorage.setItem(KEY+'.previous','unchanged-backup');},{KEY,seed});
  if(before){
    await page.goto(base+'/__before.html');await page.locator('#menuStory').click();await page.waitForTimeout(300);
    await page.locator('#battleCanvas').screenshot({path:path.join(out,'vault-before.png')});
    await page.evaluate(({KEY,seed})=>{localStorage.setItem(KEY,JSON.stringify(seed));localStorage.setItem(KEY+'.previous','unchanged-backup');},{KEY,seed});
  }
  await page.goto(base+'/?room=special-vault');
  await page.waitForFunction(()=>window.StickmanVault27.active()&&window.StickmanVault27.assetStatus().loaded);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>screen),'story');
  assert.equal(await page.evaluate(()=>cam),0);
  assert.equal(await page.evaluate(()=>c.width),1440);
  await page.screenshot({path:path.join(out,'vault-desktop.png')});
  await page.locator('#battleCanvas').screenshot({path:path.join(out,'vault-gameplay.png')});
  results.push('High-resolution room loads; all three bays share one camera.');
  await page.locator('.vault27-menu').click();
  assert.equal(await page.locator('#edenOverlay').isVisible(),true);
  await page.locator('#edenResume').click();
  assert.equal(await page.evaluate(()=>!!edenPausedAt),false);
  const start=await page.evaluate(()=>x);
  await page.keyboard.down('ArrowRight');await page.waitForTimeout(420);await page.keyboard.up('ArrowRight');
  assert.ok(await page.evaluate(()=>x)>start+12,'keyboard movement');
  await page.keyboard.down('ArrowUp');await page.waitForTimeout(100);
  assert.ok(await page.evaluate(()=>y)<325,'jump physics');await page.keyboard.up('ArrowUp');
  await page.keyboard.down('l');await page.waitForTimeout(70);
  assert.ok(await page.evaluate(()=>attack)>0,'weapon attack');await page.keyboard.up('l');
  await page.waitForTimeout(500);
  results.push('Keyboard movement, jump and attack remain active under the room projection.');
  for(let i=0;i<3;i++)await inspect(page,i);
  assert.equal(await page.locator('.vault27-progress').textContent(),'3 / 3');
  const storage=await page.evaluate(KEY=>[localStorage.getItem(KEY),localStorage.getItem(KEY+'.previous')],KEY);
  assert.equal(storage[0],JSON.stringify(seed));assert.equal(storage[1],'unchanged-backup');
  results.push('All three terminals respond; preview preserves the existing profile and backup byte for byte.');
  await page.locator('.vault27-view-button').click();
  assert.equal(await page.locator('.vault27-top').isVisible(),false);
  assert.equal(await page.locator('#controls').isVisible(),false);
  await page.screenshot({path:path.join(out,'vault-cinematic.png')});
  await page.locator('.vault27-view-button').click();
  await position(page,120);await page.locator('.vault27-action').click();
  await page.waitForFunction(()=>!window.StickmanVault27.active());
  assert.equal(await page.evaluate(()=>c.width),720);
  await position(page,1480);await page.locator('#corridorAction').click();
  await page.waitForFunction(()=>window.StickmanVault27.active());
  await page.evaluate(()=>selectScreen('practice'));await page.waitForTimeout(120);
  assert.equal(await page.evaluate(()=>c.width),720);
  assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('vault27')),false);
  results.push('Room exit/re-entry and practice mode restore the original projection and UI.');

  const normal=watch(await desktop.newPage(),'normal-story');current=normal;
  await normal.goto(base);await normal.locator('#menuStory').click();
  await normal.waitForFunction(()=>window.StickmanVault27.active());
  for(let i=0;i<3;i++)await inspect(normal,i);
  const saved=await normal.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)),KEY);
  assert.deepEqual([...saved.flags.chapter01.events.armory.vault27.verified].sort(),[0,1,2]);
  assert.ok(saved.flags.chapter01.events.armory.read.includes(8));
  assert.equal(saved.inventory.filter(v=>v.id==='armory:room:8').length,1);
  await normal.reload();await normal.locator('#menuStory').click();
  await normal.waitForFunction(()=>window.StickmanVault27.active());
  assert.equal(await normal.locator('.vault27-progress').textContent(),'3 / 3');
  results.push('Normal story progress, the unique room record and position survive reload.');

  for(const [label,viewport] of [['landscape',{width:844,height:390}],['portrait',{width:390,height:844}]]){
    const mobile=await browser.newContext({viewport,deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'ja-JP'});
    const mp=current=watch(await mobile.newPage(),label);
    await mp.goto(base+'/?room=special-vault');await mp.waitForFunction(()=>window.StickmanVault27.active()&&window.StickmanVault27.assetStatus().loaded);
    await mp.waitForTimeout(200);
    const rects=await mp.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,stick:document.getElementById('stickBase').getBoundingClientRect().toJSON(),attack:document.querySelector('[data-k="weapon"]').getBoundingClientRect().toJSON()}));
    assert.ok(rects.scroll<=rects.width+1,label+' overflow');
    for(const r of [rects.stick,rects.attack]){assert.ok(r.x>=0&&r.y>=0&&r.right<=viewport.width+1&&r.bottom<=viewport.height+1,label+' control bounds');}
    const beforeX=await mp.evaluate(()=>x);
    const r=rects.stick;await mp.mouse.move(r.x+r.width/2,r.y+r.height/2);await mp.mouse.down();await mp.mouse.move(r.x+r.width/2+30,r.y+r.height/2);await mp.waitForTimeout(220);await mp.mouse.up();
    assert.ok(await mp.evaluate(()=>x)>beforeX+3,label+' joystick input');
    await mp.screenshot({path:path.join(out,'vault-'+label+'.png')});
    results.push(label+' viewport: controls remain in bounds and joystick movement works.');
    await mobile.close();
  }
  const fallbackCtx=await browser.newContext({viewport:{width:900,height:500},reducedMotion:'reduce'});
  const fp=current=watch(await fallbackCtx.newPage(),'fallback');
  await fp.route('**/special-vault-v27.webp',route=>route.abort());
  await fp.goto(base+'/?room=special-vault');await fp.waitForFunction(()=>window.StickmanVault27.assetStatus().failed);
  await fp.waitForTimeout(150);
  assert.equal(await fp.evaluate(()=>window.StickmanVault27.active()),true);
  await inspect(fp,1);
  results.push('Missing artwork and reduced-motion settings retain an interactive fallback.');
  assert.deepEqual(errors,[],'No browser runtime errors');
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:results.length,results,errors},null,2));
  console.log(JSON.stringify({passed:results.length,results},null,2));
})().catch(async error=>{
  console.error(error);
  fs.writeFileSync(path.join(out,'failure.txt'),String(error.stack)+'\n'+errors.join('\n'));
  if(current&&!current.isClosed()){
    await current.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});
    fs.writeFileSync(path.join(out,'failure-dom.txt'),await current.locator('body').innerText().catch(()=>''));
  }
  process.exitCode=1;
}).finally(async()=>{await browser?.close();server.close();});
