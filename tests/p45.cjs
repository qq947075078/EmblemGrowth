'use strict';
// All data in this suite belongs to the temporary SQLite DB created by mobile.cjs.
module.exports=async({page,assert,check,db})=>{
 const wait=sel=>page.waitForSelector(sel,{timeout:6000});
 const tap=sel=>page.click(sel,{timeout:6000});
 const blank=async()=>{
  db.exec('DELETE FROM saves');
  await page.reload();await wait('#welcomeHome')
 };
 const saved=()=>db.prepare('SELECT data FROM saves WHERE id=1').get()?.data;
 const accessible=async sel=>assert(await page.evaluate(sel=>{
  const el=document.querySelector(sel),b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;
  return b.top>=0&&b.bottom<=innerHeight+1&&el.contains(document.elementFromPoint(x,y))
 },sel),sel+' must be visible and tappable');
 assert.equal(await page.locator('#welcomeHome').count(),0);
 await blank();
 for(const [width,height] of [[320,568],[360,740],[390,844],[960,540]]){
  await page.setViewportSize({width,height});
  await accessible('#nextButton');await accessible('#importFile');
  await check('p45-start-'+width)
 }
 await page.setViewportSize({width:360,height:740});
 await tap('#tryExample');await wait('#backStart');
 await page.setViewportSize({width:540,height:936});
 await page.evaluate(()=>{s.seed=1266728945;s.verified=true;go(4)});
 await tap('#homeMismatch');await tap('#fixMany');
 for(const i of [0,2,3,4,6,7])await tap('#syncTap'+i);
 await tap('#syncTapAddBtn');await page.selectOption('#syncKeep','1');await tap('#findProgress');
 await page.waitForFunction(()=>el('syncMatches').textContent.includes('匹配 2 个位置'));
 await page.evaluate(()=>el('p9Modal').scrollTop=el('p9Modal').scrollHeight);
 const tapY=()=>page.evaluate(()=>el('syncTap0').getBoundingClientRect().top);
 const y0=await tapY();await tap('#syncTap0');
 assert(Math.abs(await tapY()-y0)<2,'the grid must stay in place when the first correction invalidates old matches');
 assert(!await page.isVisible('#useSync'));
 for(const i of [3,4,5,7,8])await tap('#syncTap'+i);
 await tap('#syncTapAddBtn');assert.equal(await page.inputValue('#syncKeep'),'');
 await page.selectOption('#syncKeep','1');await tap('#findProgress');await wait('#useSync');
 await accessible('#useSync');await tap('#useSync');await page.waitForFunction(()=>!savingAction&&lv()===16);
 assert.deepEqual(await page.evaluate(()=>[s.seed,s.trial,archive.files.length]),[2070513986,true,2]);
 await tap('#backStart');await wait('#welcomeHome');assert.equal(saved(),undefined);
 await tap('#tryExample');
 console.log('PASS P50 MuMu example 2 matches to 1, grid stays fixed, ranged choice reset, isolated Lv.16');
 await page.evaluate(async()=>{
  s.seed=1266728945;s.verified=true;await save('示例试算');
  await commitArchive(a=>{a.files[0].nick='示例临时改名'},'临时档案',{go:0})
 });
 assert.equal(await page.evaluate(()=>s.nick),'示例临时改名');
 await tap('#backStart');await wait('#welcomeHome');
 assert.deepEqual(await page.evaluate(()=>[s.rows.length,s.nick,s.seed,exampleOpen]),[6,'',null,false]);
 assert.equal(saved(),undefined);
 await tap('#startPictures');await tap('#dismiss');await wait('#welcomeHome');
 assert.equal(saved(),undefined);
 await tap('#startSeed');await tap('#apply');await wait('#given');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'given');
 assert.deepEqual(await page.evaluate(()=>[archive.files.length,s.demo,s.rows.length]),[1,false,0]);
 await blank();await tap('#startPictures');await tap('#apply');await wait('#ocrPreset');
 assert.equal(await page.evaluate(()=>tab),0);
 await blank();await tap('#nextButton');await wait('#apply');
 db.exec("CREATE TRIGGER no_create BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'test'); END");
 await tap('#apply');await page.waitForFunction(()=>!savingAction&&!el('toast').hidden);
 assert.equal(saved(),undefined);await wait('#apply');db.exec('DROP TRIGGER no_create');
 await tap('#apply');await wait('#recordEntry');
 assert.deepEqual(await page.evaluate(()=>[archive.files.length,s.demo,s.rows.length,tab]),[1,false,0,0]);
 await page.reload();await wait('#nextButton');
 assert.equal(await page.locator('#welcomeHome').count(),0);
 console.log('PASS P45/P46 empty DB, legacy DB, isolated example, cancel, all three starts, failed create and retry, reload');
 await page.evaluate(()=>{Object.assign(s,{base:21,rows:[],seed:1266728945,verified:true,goal:null,tickets:4,levels:3,
  limits:{stock:[15,15,10,0],tier:1,stats:[39,25,13,22,25,15,11,20,27],caps:names.map(()=>99),minimums:zero()},
  kit:{...draftKit(),levels:3,stage:1,route:1,fame:7,jobs:[6,12,13],mounts:[]}});go(4)});
 await wait('#homeMismatch');assert.match(await page.innerText('#next'),/考试跳点[\s\S]+不自动登记资格[\s\S]+升到 Lv.22/);
 for(const [width,height] of [[320,568],[390,844],[960,540]]){
  await page.setViewportSize({width,height});
  await page.locator('#nextButton').scrollIntoViewIfNeeded();
  await accessible('#nextButton');await accessible('#homeMismatch');
  await check('p45-next-'+width)
 }
 const state=()=>page.evaluate(()=>JSON.stringify([s,lv(),currentBranch().inventory]));
 const old=await state();
 await page.setViewportSize({width:390,height:844});
 await tap('#homeMismatch');await check('p45-correct');await tap('#fixOne');await wait('#fix[open]');
 await page.evaluate(()=>el('fix').close());
 await tap('#homeMismatch');await tap('#fixMany');await wait('#syncForm');
 await page.evaluate(()=>closeP9Modal());
 assert.equal(await state(),old);
 await page.evaluate(()=>{s.goal={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[1],limited:false};go(4)});
 await wait('#homeMismatch');const locked=await state();
 await tap('#homeMismatch');assert.equal(await page.locator('#fixOne').count(),0);
 await tap('#fixMany');await wait('#syncForm');await page.evaluate(()=>closeP9Modal());
 assert.equal(await state(),locked);
 await page.evaluate(()=>{s.goal=null;s.tickets=0;go(4)});
 await wait('#homeMismatch');assert.equal(await page.innerText('#homeMismatch'),'涨点不符');
 console.log('PASS P45 action, next upgrade class, correction choices, lock, read-only cancel, CTA hit tests');
 await page.evaluate(()=>{Object.assign(s,{seed:null,verified:false,base:1,rows:Array.from({length:98},(_,i)=>zero().map((v,j)=>Number(i%9===j)))});go(0)});
 const rows=page.locator('#historyList .row');
 assert.equal(await rows.count(),12);assert.match(await rows.first().innerText(),/98 → 99/);
 await tap('#historyMore');assert.equal(await rows.count(),24);
 await page.setViewportSize({width:320,height:568});await check('p50-history');
 for(let n=0;n<7;n++)await tap('#historyMore');
 assert.equal(await rows.count(),98);assert.equal(await page.locator('#historyMore').count(),0);
 assert.match(await rows.last().innerText(),/1 → 2/);await rows.last().locator('button').click();
 assert.deepEqual(await page.evaluate(()=>[editing,ob[0],s.rows.length]),[0,1,98]);
 console.log('PASS P50 98 levels, initial 12, append through oldest row and preserve edit index')
};
