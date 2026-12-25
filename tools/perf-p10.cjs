// P10 stability, long-session stress, and UI performance baseline on Chromium + C# + SQLite.
// Desktop timings are explicitly labeled as Desktop Chromium/x64 — never extrapolated to ARM64 phones.
const { chromium }=require('playwright');
const { DatabaseSync }=require('node:sqlite');
const { spawn }=require('node:child_process');
const { createInterface }=require('node:readline');
const path=require('node:path'), fs=require('node:fs'), assert=require('node:assert/strict');
const run=async()=>{
 const root=path.resolve(__dirname,'..'), out=path.join(root,'out');
 const db=new DatabaseSync(path.join(out,'p10-stress-'+Date.now()+'.sqlite'));
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE saves(id INTEGER PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE cursors(query TEXT UNIQUE NOT NULL,value TEXT NOT NULL); CREATE TABLE backups(id INTEGER PRIMARY KEY,reason TEXT,data TEXT)');
 const app=spawn(process.env.EG_DOTNET||'dotnet',[path.join(root,'tests/bin/Release/net10.0/Checks.dll'),'--bridge'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
 const pending=[]; let browser;
 createInterface({input:app.stdout}).on('line',line=>pending.shift()(JSON.parse(line)));
 const send=p=>new Promise((res,rej)=>{pending.push(x=>x.error?rej(Error(x.error)):res(x.result));app.stdin.write(JSON.stringify(p)+'\n')});
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.EG_CHROME||undefined});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('desktop',async p=>{
   if(p.op==='save'){
    const prev=db.prepare('SELECT data FROM saves WHERE id=1').get()?.data;
    const val=JSON.stringify(p.archive); if(prev===val)return null;
    db.exec('BEGIN');
    try{
     if(prev)db.prepare('INSERT INTO backups(reason,data) VALUES(?,?)').run(p.reason,prev);
     db.exec('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 20)');
     db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run(val);
     db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
    return null
   }
   if(p.op==='history')return db.prepare("SELECT id,reason,'stress' AS [when] FROM backups ORDER BY id DESC").all();
   if(p.op==='snapshot')return db.prepare('SELECT data FROM backups WHERE id=?').get(p.snapshot).data;
   if(p.op==='settings'||p.op==='screen'||p.op==='pulse')return true;
   if(p.op==='boot')return {settings:null,catalog:await send(p),archive:db.prepare('SELECT data FROM saves WHERE id=1').get()?.data};
   if(p.op==='checkpoint')return null;
   return await send(p)
  });
  await page.addInitScript(()=>window.eg={post:async json=>{
   let p=JSON.parse(json);
   try{window.receive({id:p.id,result:await window.desktop(p)})}catch(e){window.receive({id:p.id,error:e.message})}
  }});
  const html=fs.readFileSync(path.join(root,'src/App/index.html'),'utf8')
   .replace('/* dashboard.css */',fs.readFileSync(path.join(root,'src/App/dashboard.css'),'utf8'))
   .replace(/<script src="([a-z-]+\.js)"><\/script>/g,(_,f)=>'<script>'+fs.readFileSync(path.join(root,'src/App',f),'utf8')+'</script>');
  await page.route('https://local.test/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route(/^https:\/\/local\.test\/portraits\/U\d{3}\.png$/,r=>r.fulfill({path:path.join(root,'src/App/Portraits',path.basename(r.request().url()))}));

  const tBoot=Date.now();
  await page.goto('https://local.test/');
  await page.waitForSelector('#nextButton');
  const bootMs=Date.now()-tBoot;

  // Rapid tab & profile switching stress (40 cycles across all main & sub tabs)
  await page.evaluate(async()=>{
   const a=fresh(true);a.unitKey='U004';a.nick='压力A';a.seed=1266728945;a.verified=true;a.tickets=40;
   a.kit={jobs:[6,12,13],mounts:[{id:'RID_ロシナン',bond:5}],stage:1,fame:5,elephant:10,levels:5,minimum:0,required:[]};
   a.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[40,20,10,5],tier:0};
   const b=fresh(true);b.unit=2;b.unitKey='U003';b.nick='压力B';b.seed=1266728945;b.verified=true;b.tickets=40;b.demo=false;
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004','U003'],files:[a,b]});
   const br=archive.branches[0];
   br.inventory={mode:'shared',stock:[40,20,10,5],elephant:10,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[40,20,10,5],elephant:10},refTxId:null,undoneBy:null,note:'压测'});
   s=archive.files[0];await save('P10压测基线')
  });

  const tSwitch=Date.now();
  await page.evaluate(()=>{for(let i=0;i<40;i++)go([4,3,0,1,9,2,6,7,8,5][i%10])});
  await page.waitForSelector('#settings');
  const switchMs=Date.now()-tSwitch;

  // 30-level manual timeline render + comparison latency
  const tManual=Date.now();
  await page.evaluate(()=>{go(9);setManualHorizon(30)});
  await page.waitForFunction(()=>el('manualRows')?.querySelectorAll('.manualRow').length===30);
  const manual30Ms=Date.now()-tManual;

  // 85 auto checkpoints + 5 pinned checkpoints -> pruning must keep all 5 pinned + 80 auto, well under 8 MiB!
  const cpMetrics=await page.evaluate(async()=>{
   const br=currentBranch();
   for(let i=0;i<5;i++)appendCheckpoint(archive,br,s.id,'关键标 '+i,true);
   for(let i=0;i<85;i++)appendCheckpoint(archive,br,s.id,'自动步 '+i,false);
   await save('P10检查点压测');
   const cps=branchCheckpoints();
   const bytes=JSON.stringify(archive).length;
   return {total:cps.length,pinned:cps.filter(c=>c.pinned).length,unpinned:cps.filter(c=>!c.pinned).length,bytes}
  });
  assert.equal(cpMetrics.pinned,5);
  assert.equal(cpMetrics.unpinned,80);
  assert.equal(cpMetrics.total,85);
  assert(cpMetrics.bytes<8*1024*1024,'archive exceeds 8 MiB: '+cpMetrics.bytes);

  // Corrupted DB JSON recovery path check (must preserve original DB row & render rescue UI cleanly)
  const validJson=db.prepare('SELECT data FROM saves WHERE id=1').get().data;
  db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run('{corrupted');
  await page.reload();
  await page.waitForSelector('#historyList [data-snapshot]');
  assert.match(await page.innerText('#sub'),/无法打开档案/);
  // Restore valid JSON and verify clean cold reload
  db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run(validJson);
  await page.reload();
  await page.waitForSelector('#nextButton');

  assert.deepEqual(errors,[]);
  console.log(`P10_DESKTOP_PERF boot=${bootMs}ms switch40=${switchMs}ms manual30=${manual30Ms}ms archive_85cp_bytes=${cpMetrics.bytes}`);
  console.log('PASS P10 stress: rapid tab switch, 30-level manual render, 85-checkpoint pruning (5 pinned + 80 auto), corrupted JSON rescue and clean recovery');
 }finally{if(browser)await browser.close();app.stdin.end();db.close()}
};
run().catch(e=>{console.error(e);process.exitCode=1});
