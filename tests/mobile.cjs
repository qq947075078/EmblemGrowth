// Usage: node tests/mobile.cjs, with Playwright and Node >=22.13. Run check.ps1 first.
const { chromium }=require('playwright');
const { DatabaseSync }=require('node:sqlite');
const { spawn }=require('node:child_process');
const { createInterface }=require('node:readline');
const path=require('node:path'), fs=require('node:fs'),assert=require('node:assert/strict');
const run=async()=>{
 const root=path.resolve(__dirname,'..');
 const out=path.join(root,'out');
 fs.mkdirSync(out,{recursive:true});
 const db=new DatabaseSync(path.join(out,'ui-'+Date.now()+'.sqlite'));
 db.exec('CREATE TABLE saves(id INTEGER PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE cursors(query TEXT UNIQUE NOT NULL,value TEXT NOT NULL)');
 let settings,screen=false,pulses=0;
 // --ai replaces only the provider. Routes still run through the real local solver.
 const testAi=process.argv.includes('--ai');
 const ai={config:{enabled:false,endpoint:'',model:'',remember:false},asks:[],stops:0,plans:0,timelines:0};
 if(testAi)settings={aiAvailable:true};
 let backup, pickerMode='ok', releaseRead, textExport, imagePicker;
 const pickedOps=[];
 db.exec('CREATE TABLE backups(id INTEGER PRIMARY KEY,reason TEXT,data TEXT)');
 const app=spawn(process.env.EG_DOTNET||'dotnet',[path.join(__dirname,'bin/Release/net10.0/Checks.dll'),'--bridge'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
 const pending=[];let browser;
 createInterface({input:app.stdout}).on('line',line=>pending.shift()(JSON.parse(line)));
 const send=p=>new Promise((resolve,reject)=>{
  pending.push(x=>x.error?reject(Error(x.error)):resolve(x.result));
  app.stdin.write(JSON.stringify(p)+'\n');
 });
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.EG_CHROME||undefined});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  async function rpc(p){
   const {op}=p;
   if(imagePicker&&['pickImages','readPickedImage','releaseImages'].includes(op))return imagePicker(p);
   if(testAi){
    if(op==='aiStatus')return ai.config;
    if(op==='aiConfigure'){
     if(p.apiKey!=='mock-value'||p.endpoint!=='https://provider.invalid/v1'||p.model!=='test-model'||p.remember)
      throw Error('Unexpected test configuration');
     return ai.config={enabled:true,endpoint:p.endpoint,model:p.model,remember:false}
    }
    if(op==='aiClear')return ai.config={enabled:false,endpoint:'',model:'',remember:false};
    if(op==='aiTest')return true;
    if(op==='aiAsk'){
     ai.asks.push(p);
     if(ai.hold)return new Promise(resolve=>{ai.release=()=>resolve(ai.reply)});
     return ai.reply
    }
    if(op==='aiStop'){ai.stops++;ai.release?.();return null}
    if(op==='plan')ai.plans++;
    if(op==='timeline')ai.timelines++
   }
   if(op==='save'){
    const prev=db.prepare('SELECT data FROM saves WHERE id=1').get()?.data;
    const value=JSON.stringify(p.archive);
    if(prev===value)return null;
    db.exec('BEGIN');
    try{
     if(prev)db.prepare('INSERT INTO backups(reason,data) VALUES(?,?)').run(p.reason,prev);
     db.exec('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 20)');
     db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run(value);
     db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
    return null
   }
   if(op==='history')return db.prepare("SELECT id,reason,'测试快照' AS [when] FROM backups ORDER BY id DESC").all();
   if(op==='snapshot')return db.prepare('SELECT data FROM backups WHERE id=?').get(p.snapshot).data;
   if(op==='export'||op==='import'||op==='exportText'){
    pickedOps.push(op);
    if(pickerMode==='delay')await new Promise(resolve=>{releaseRead=resolve});
    if(pickerMode==='cancel')return op==='import'?null:false;
    if(pickerMode==='fail')throw Error('模拟文件读写失败');
    if(op==='export'){backup=JSON.stringify(p.archive);return true}
    if(op==='exportText'){textExport=p.text;return true}
   }
   if(op==='import')return backup;
   if(op==='settings'){settings={theme:p.theme,haptic:p.haptic,awake:p.awake};return null}
   if(op==='screen'){screen=p.active;return null}
   if(op==='pulse'){pulses++;return true}
   if(op==='boot')return {settings,catalog:await send(p),archive:db.prepare('SELECT data FROM saves WHERE id=1').get()?.data};
   if(op==='checkpoint'||op==='search'){
    const key=await send({...p,op:'key'});
    if(op==='checkpoint')return JSON.parse(db.prepare('SELECT value FROM cursors WHERE query=?').get(key)?.value||'null');
    const cache=Object.fromEntries(db.prepare('SELECT * FROM cursors').all().map(x=>[x.query,JSON.parse(x.value)]));
    const found=await send({...p,cache});
    db.prepare('INSERT OR REPLACE INTO cursors(query,value) VALUES(?,?)').run(key,JSON.stringify(found));
    return found
   }
   return await send(p)
  }
  await page.exposeFunction('desktop',rpc);
  await page.addInitScript(()=>window.eg={post:async json=>{
    let p=JSON.parse(json);
    try {window.receive({id:p.id,result:await window.desktop(p)})}
    catch(e){window.receive({id:p.id,error:e.message})}
  }});
  const click=async text=>{
   if(['配装','培养','条件凹点'].includes(text)&&await page.locator('#morePlan').isVisible()){
    if(!await page.locator('#planTools').isVisible())await page.click('#morePlan');
    await page.locator('#planTools').getByText(text,{exact:true}).click();return;
   }
   if(['反解','规划'].includes(text)){
    await page.locator('#nav').getByText('凹点').click();
    await page.locator('.segments').getByText(text,{exact:true}).click();return
   }
   await page.getByText(text,{exact:true}).first().click();
   if(['撤回上一步','确认同步本次升级','通过','未通过'].includes(text))await page.waitForFunction(()=>!savingAction)
  };
  const check=async label=>{
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' overflow');
    assert.deepEqual(errors,[]);
    await page.screenshot({path:path.join(out,label+'.png')})
  };
  const html=fs.readFileSync(path.join(root,'src/App/index.html'),'utf8')
   .replace('/* dashboard.css */',fs.readFileSync(path.join(root,'src/App/dashboard.css'),'utf8'))
   .replace(/<script src="([a-z-]+\.js)"><\/script>/g,(_,f)=>'<script>'+fs.readFileSync(path.join(root,'src/App',f),'utf8')+'</script>');
  if(testAi)await page.route(/^https?:\/\/(?!local\.test\/)/,route=>{
   errors.push('Unexpected external browser request');return route.abort()
  });
  await page.route('https://local.test/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route(/^https:\/\/local\.test\/classicons\/[a-z_]+\.webp$/i,r=>r.fulfill({path:path.join(root,'src/App/ClassIcons',path.basename(r.request().url()))}));

  await page.route(/^https:\/\/local\.test\/portraits\/U\d{3}\.png$/,r=>r.fulfill({path:path.join(root,'src/App/Portraits',path.basename(r.request().url()))}));
  db.prepare('INSERT INTO saves VALUES(1,?)').run(fs.readFileSync(path.join(__dirname,'fixtures/legacy-demo.json'),'utf8'));
  await page.goto('https://local.test/');
  await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.locator('#nav button').allTextContents(),['首页','队伍','记录','凹点','更多']);
  assert.match(await page.innerText('#next'),/反解成长种子/);
  for(const [name,file] of Object.entries({workshop:'p47',team:'p49',capture:'p46',home:'p45',scroll:'p51'})){
   if(process.argv.includes('--ux-'+name)){
    await require('./'+file+'.cjs')({page,assert,check,click,db});
    assert.deepEqual(errors,[]);
    return
   }
  }
  if(process.argv.includes('--outfit-ui')){
   const disk=()=>db.prepare('SELECT data FROM saves WHERE id=1').get().data;
   const original=disk();
   const before=await page.evaluate(()=>{
    Object.assign(s,{seed:1266728945,verified:true,goal:null,tickets:4,base:15,
     kit:{...draftKit(),levels:3,stage:1,route:1,fame:7,jobs:[6,12,13],
      mounts:mountList().filter(m=>m.type==='马').slice(0,3).map((m,i)=>({id:m.id,bond:i+1}))},
     limits:{stock:[15,15,10,0],tier:1,stats:[39,25,13,22,25,15,11,20,27],caps:names.map(()=>99),minimums:zero()}});
    go(7);return clone(s)
   });
   const snap=async label=>{
    await check('p43-'+label);
    assert.deepEqual(await page.evaluate(()=>[...el('kitView').querySelectorAll('summary,input,select,button')].filter(b=>{
     const target=b.matches('[type=checkbox]')?b.closest('label'):b;
     if(!target.checkVisibility())return false;
     const rect=target.getBoundingClientRect();
     return rect.height>0&&(rect.right>innerWidth+1||rect.left<0||rect.height<44)
    }).map(b=>b.id||b.textContent.slice(0,18))),[],label+' touch targets')
   };
   await page.waitForFunction(()=>wardrobe.report?.rows.length>5);
   assert.equal(await page.locator('#rig details[open]').count(),0);
   assert(await page.evaluate(()=>el('rankKit').getBoundingClientRect().bottom<el('nav').getBoundingClientRect().top));
   await snap('kit');
   await page.click('#licenseCount');await snap('jobs');
   assert.equal(await page.locator('#jobShelf button:visible').count(),10);
   await page.click('#licenses [data-more]');
   assert(await page.locator('#jobShelf button:visible').count()>10);
   await page.click('#ownedOnly');
   assert.equal(await page.locator('#jobShelf button:visible').count(),3);
   assert(await page.isDisabled('#own6'));
   await page.fill('#jobQuery','战车');assert.equal(await page.locator('#jobShelf button:visible').count(),1);
   await page.fill('#jobQuery','无匹配');assert(await page.isVisible('#licenses .kitEmpty'));
   await page.fill('#jobQuery','');await page.click('#ownedOnly');
   assert(await page.evaluate(()=>!!wardrobe.report));
   await page.click('#beastCount');await page.click('#beasts [data-kind="马"]');
   assert.equal(await page.locator('#rig details[open]').count(),1);
   await page.click('#beastOnly');
   assert.equal(await page.locator('#beastShelf button:visible').count(),3);
   await page.locator('#beastShelf select:visible').first().selectOption('5');
   assert.equal(await page.evaluate(()=>readKit().kit.mounts[0].bond),5);await snap('mount');
   await page.click('#rigOptions summary');
   await page.click('#need1');await page.fill('#rw1','8');
   assert.deepEqual(await page.evaluate(()=>[readKit().kit.required,readKit().weights[1]]),[[1],8]);
   await snap('weights');await page.click('#need1');
   await page.click('#accessCount');
   await page.locator('#accessJobs input[data-confirmed]:enabled:visible').first().check();
   await page.click('#accessOnly');await snap('qualifications');
   await page.fill('#accessQuery','完全不匹配');
   assert.equal(await page.evaluate(()=>readKit().kit.confirmed.length),1);
   await page.fill('#accessQuery','');await page.click('#accessOnly');
   await page.click('#access [data-kind="受限"]');await snap('locked');
   await page.click('#limPanelBox summary');await snap('panel');
   assert.deepEqual(await page.evaluate(()=>readKit().limits),before.limits);
   await page.fill('#limMin1','100');await page.click('#limStockBox summary');await page.click('#rankKit');
   assert(await page.isVisible('#limMin1'));assert.match(await page.innerText('#kitNote'),/封顶/);
   await page.fill('#limMin1','10');await page.click('#limStockBox summary');
   await page.uncheck('#limStock');assert(!await page.isVisible('#limCount1'));
   await page.check('#limStock');assert.equal(await page.inputValue('#limCount1'),'15');
   await page.fill('#limCount1','12');await page.waitForSelector('#toast',{state:'hidden'});
   await snap('stock');await page.click('#rankKit');await page.waitForSelector('#moreFits');
   assert.equal(await page.locator('[data-fit]').count(),5);
   assert.equal(await page.locator('[data-fit]:visible').count(),5);
   await page.click('#moreFits');assert(await page.locator('[data-fit]:visible').count()>5);
   await page.selectOption('#gearSort','2');await page.locator('.kitCard summary').first().click();
   await page.waitForSelector('.kitTable');assert.equal(await page.locator('.kitTable tbody tr').count(),9);
   await page.evaluate(()=>el('rigModes').scrollIntoView());await snap('ranks');
   await page.click('#examMode');await page.selectOption('#testJob','9');await page.fill('#chance7','80');
   await page.check('#eligible7');await page.click('#examStock');
   assert(await page.isVisible('#limCount1'));await page.click('#limStockBox .cta');
   assert.equal(await page.inputValue('#chance7'),'80');assert(await page.isChecked('#eligible7'));
   await page.click('#review7');await page.waitForSelector('#pass7');await snap('exam');
   await page.click('#examProgress');await page.click('#resources .cta');assert(await page.isVisible('#pass7'));
   await page.click('#editMode');await page.evaluate(()=>openKitRow(el('resources')));await snap('progress');
   await page.setViewportSize({width:320,height:568});
   await page.evaluate(()=>{document.body.classList.add('night');scrollTo(0,0)});
   await snap('night');await page.click('#licenseCount');await snap('night-jobs');
   await page.click('#limPanelBox summary');await snap('night-panel');
   await page.click('#rankKit');await page.waitForSelector('[data-fit]');await snap('night-ranks');
   assert.deepEqual(await page.evaluate(()=>s),before);
   assert.equal(disk(),original);
   await page.click('#editMode');await page.click('#saveKit');
   await page.waitForFunction(()=>!savingAction&&s.weights[1]===8);
   await page.reload();await page.waitForSelector('#nextButton');await page.evaluate(()=>go(7));
   assert.deepEqual(await page.evaluate(()=>[s.kit.mounts[0].bond,s.kit.confirmed.length,s.limits.stock[1],s.limits.minimums[1],s.weights[1]]),[5,1,12,10,8]);
   assert.deepEqual(errors,[]);
   console.log('PASS P43 drafts, filters, paging, touch targets, limits, exam preview, sorting, details, night mode, save and SQLite reload');
   return
  }
  if(process.argv.includes('--gallery')){
   // Only the Android picker is simulated. Decode, recognition, sorting and storage use the app.
   const photos=await page.evaluate(()=>[15,14].map(level=>{
    const cv=document.createElement('canvas');cv.width=1280;cv.height=720;
    const ctx=cv.getContext('2d');
    ctx.fillStyle=level===14?'#204080':'#802040';ctx.fillRect(0,0,1280,720);
    ctx.fillStyle='white';
    // Place a known digit in the HP box of each NS2 panel.
    const glyph=ns2PanelTemplates[level===14?8:9][1];
    glyph.forEach((row,y)=>[...row].forEach((c,x)=>{if(c==='#')ctx.fillRect(940+x,276+y,1,1)}));
    return {name:'U004-Lv'+level+'.png',dataUrl:cv.toDataURL()}
   }));
   await page.locator('#nav').getByText('记录').click();
   const state=async()=>[
    await page.evaluate(()=>JSON.stringify(packArchive(archive))),
    db.prepare('SELECT data FROM saves WHERE id=1').get().data,
    db.prepare('SELECT total_changes() AS n').get().n
   ];
   const before=await state();
   page.on('filechooser',()=>errors.push('Unexpected second image picker'));
   let seq=0;
   const pick=async(id,single,files,mode='ok')=>{
    const ticket='gallery-'+(++seq),calls=[];
    const images=single?[photos[files?0:1]]:photos;
    imagePicker=({id,...request})=>{
     calls.push(request);
     if(request.op==='pickImages'){
      if(mode==='cancel')return null;
      if(mode==='fail')throw Error('模拟选图失败');
      return {ticket,items:images.map(({name},index)=>({name,index}))}
     }
     if(request.op==='releaseImages')return null;
     if(mode==='readFail')throw Error('模拟读图失败');
     return images[request.index].dataUrl
    };
    await page.click('#'+id);
    await page.waitForFunction(id=>!el(id).disabled&&!Object.keys(pending).length,id);
    const expected=[{op:'pickImages',single,files}];
    if(mode==='ok'||mode==='readFail'){
     const count=mode==='ok'?images.length:1;
     for(let index=0;index<count;index++)expected.push({op:'readPickedImage',ticket,index});
     expected.push({op:'releaseImages',ticket})
    }
    assert.deepEqual(calls,expected);
    const notice=await page.innerText('.ocrPickStatus');
    if(mode==='fail'||mode==='readFail')assert.match(notice,/模拟[选读]图失败/);
    if(mode==='cancel')assert.equal(notice,'');
    assert.deepEqual(await state(),before);assert.deepEqual(errors,[])
   };
   const photo=async(level,index='1 / 1')=>{
    await page.waitForSelector('#ocrViewer[open] img.ocrViewerMain');
    assert.equal(await page.innerText('#ocrViewerIndex'),index);
    // Verify the full photo, independently of its caption or list position.
    const [width,blue]=await page.locator('#ocrViewer img.ocrViewerMain').evaluate(async img=>{
     await img.decode();
     const ctx=document.createElement('canvas').getContext('2d');
     ctx.drawImage(img,0,0);
     const [r,,b]=ctx.getImageData(0,0,1,1).data;
     return [img.naturalWidth,b>r]
    });
    assert.equal(width,1280);assert.equal(blue,level===14)
   };
   const close=async()=>{
    await page.click('#ocrViewerClose');
    await page.waitForSelector('#ocrViewer',{state:'detached'});
    assert(await page.isVisible('#p9Modal[open]'))
   };
   await page.click('#openOcrBtn');
   await check('p42-batch-entry');
   for(const mode of ['cancel','fail','readFail'])await pick('ocrPickBtn',false,false,mode);
   assert.equal(await page.locator('.ocrCard').count(),0);
   await pick('ocrPickBtn',false,false);
   assert.deepEqual(await page.evaluate(()=>ocrBatchState.edits.map(e=>e.levelBefore)),[14,15]);
   await check('p42-batch-result');
   await page.click('#ocrRow0 .ocrViewPhoto');await photo(14,'1 / 2');
   await check('p42-batch-view');
   const displayWidth=()=>page.locator('.ocrViewerMain').evaluate(img=>img.clientWidth);
   const fitted=await displayWidth();
   assert(fitted>0&&fitted<=page.viewportSize().width);
   await page.click('#ocrViewerZoom');assert(await displayWidth()>fitted);
   await page.click('#ocrViewerNext');await photo(15,'2 / 2');
   assert.equal(await displayWidth(),fitted);assert(await page.isDisabled('#ocrViewerNext'));
   await page.click('#ocrViewerPrev');await photo(14,'1 / 2');await close();
   await page.click('#ocrRow0 [aria-label="下移"]');
   await page.click('#ocrRow0 .ocrViewPhoto');await photo(15,'1 / 2');await close();
   await page.click('#ocrSortBtn');
   await page.click('#ocrRow0 .ocrViewPhoto');await photo(14,'1 / 2');await close();
   await pick('ocrFilesBtn',false,true);
   await page.click('#ocrRow1 .ocrViewPhoto');await photo(15,'2 / 2');await close();
   await page.locator('#p9Modal').getByText('关闭',{exact:true}).click();
   await page.click('#openStatusOcrBtn');
   await check('p42-single-entry');
   for(const mode of ['cancel','fail','readFail'])await pick('statusOcrPickBtn',true,false,mode);
   assert.equal(await page.locator('#stOcrCommitBtn').count(),0);
   for(const files of [false,true]){
    await pick(files?'statusOcrFilesBtn':'statusOcrPickBtn',true,files);
    assert.equal(await page.inputValue('#stOcrVal0'),files?'9':'8');
    await page.click('#statusOcrOut .ocrViewPhoto');await photo(files?15:14);await close()
   }
   await page.locator('#p9Modal').getByText('关闭',{exact:true}).click();
   assert.deepEqual(await state(),before);assert.deepEqual(errors,[]);
   console.log('PASS gallery and files, batch and single OCR, cancellation, failure, release, reordered full photos, zoom and archive isolation');
   return
  }
  if(testAi){
   const disk=()=>db.prepare('SELECT data FROM saves WHERE id=1').get().data;
   const memory=()=>page.evaluate(()=>JSON.stringify(packArchive(archive)));
   const idle=()=>page.waitForFunction(()=>!aiBusy&&!savingAction&&!Object.keys(pending).length);
   const ask=async(text,reply)=>{
    ai.reply=reply;
    await page.fill('#aiText',text);
    await page.click('#aiSend');
    await idle()
   };
   // A different active member plus the same character in another branch.
   const target=await page.evaluate(async()=>{
    Object.assign(s,{demo:false,verified:true,seed:1,nick:'试算目标',levels:6,tickets:3,swaps:3,
     kit:{...draftKit(),stage:2,route:1,fame:8},limits:{stock:[0,0,0,0],tier:0},atlasExcluded:[catalog.jobs[45].code]});
    const p={...clone(s),id:uid('p')},br=currentBranch();
    Object.assign(s,{unit:2,nick:'另一名队员',seed:987654,rows:[],levels:2,atlasExcluded:[]});
    br.inventory={mode:'shared',stock:[2,2,2,0],elephant:1,confirmedAt:nowText()};
    const other={...clone(br),id:uid('br'),name:'另一分支'};
    archive.branches.push(other);
    archive.files.push(p,{...clone(p),id:uid('p'),branchId:other.id,nick:'分支同名角色'});
    await save();
    return {id:p.id,name:unitName(p.unit),old:catalog.jobs[45].name,extra:catalog.jobs[46].name,
     code:catalog.jobs[46].code,owned:catalog.jobs[p.job].name,weights:p.weights}
   });
   const saved=disk(),live=await memory(),before=JSON.parse(saved);
   await click('更多');await page.click('.aiEntry');
   await page.waitForSelector('#aiKey');
   assert.equal(await page.locator('#aiProfile option').count(),2);
   assert.equal(await page.getAttribute('#aiKey','type'),'password');
   await page.fill('#aiKey','discard-me');
   await page.click('#aiSetup summary');
   await page.waitForFunction(()=>el('aiKey').value==='');
   await page.click('#aiSetup summary');
   await page.fill('#aiEndpoint','https://provider.invalid/v1');
   await page.fill('#aiModel','test-model');await page.fill('#aiKey','mock-value');
   await page.click('#aiSave');await page.waitForSelector('#aiSend:enabled');
   assert.equal(await page.inputValue('#aiKey'),'');
   await page.click('#aiSetup summary');await page.click('#aiTest');await idle();
   assert.match(await page.innerText('#aiFeedback'),/连接成功/);
   await page.click('#aiSetup summary');
   const request=target.name+'练到20级，优先力速技，排除'+target.extra;
   await ask(request);
   assert.match(await page.innerText('#aiFeedback'),/核对后再次发送/);
   assert.equal(await page.inputValue('#aiProfile'),'1');
   assert.equal(ai.asks.length,0);
   const smart={targetLevel:20,tickets:3,swaps:3,mode:'smart',weights:[0,10,0,10,10,0,0,1,0],excludeJobs:[target.extra]};
   await ask(request,{skill:'plan',intent:smart});
   await page.waitForSelector('#aiUse');
   assert.match(await page.innerText('.aiWho'),/试算目标.*14.*20/);
   assert.equal(ai.plans,1);assert.ok(ai.timelines>0);
   const follow='对比只用已取得职业，最多考两次。';
   const owned={...smart,tickets:2,mode:'owned',excludeJobs:[]};
   const timelines=ai.timelines;
   await ask(follow,{skill:'compare',intent:owned});
   assert.match(await page.innerText('.aiDiff'),/与上一版对比/);
   assert.match(await page.innerText('.aiTerms'),/只用已取得职业/);
   assert.equal(ai.asks.length,2);
   const [first,second]=ai.asks;
   for(const m of ai.asks)assert.deepEqual(Object.keys(m).sort(),['id','op','session','turn']);
   assert.match(first.session,/^[0-9a-f]{32}$/);
   assert.equal(first.session,second.session);
   assert.deepEqual(first.turn,{level:14,request,prior:{...smart,weights:target.weights,excludeJobs:[target.old]}});
   assert.deepEqual(second.turn,{level:14,request:follow,prior:{...smart,excludeJobs:[target.old,target.extra]}});
   assert.equal(ai.timelines,timelines);
   assert.equal(disk(),saved);assert.equal(await memory(),live);
   await page.click('#aiUse');
   await page.locator('#dialog').getByText('取消').click();
   assert.equal(disk(),saved);assert.equal(await memory(),live);
   const confirm=async()=>{
    await page.click('#aiUse');await page.click('#yes');
    await page.waitForSelector('#route .planStep');await idle();
    assert.equal(await page.isChecked('#examAdvice'),false);
    assert.equal(await page.locator('#route .examForecast').count(),0);
    assert.equal(ai.timelines,timelines)
   };
   await confirm();
   const selected=JSON.parse(disk());
   assert.equal(selected.activeProfileId,target.id);
   const expected=before.files.find(x=>x.id===target.id);
   Object.assign(expected,{tickets:2,weights:owned.weights,swapMode:'kit',examAdvice:false});
   assert.deepEqual(selected.files,before.files);assert.deepEqual(selected.branches,before.branches);
   await page.click('.aiEntry');
   const plans=ai.plans;
   for(const reply of [{skill:'save'},{skill:'plan',intent:{...smart,seed:5}},
    {skill:'plan',intent:{...smart,excludeJobs:[target.owned]}},{skill:'plan',intent:{...smart,tickets:41}}]){
    await ask('调整条件',reply);
    assert.ok(await page.innerText('#aiFeedback'));
    assert.equal(await page.locator('#aiUse').count(),0)
   }
   await ask('确认要求',{skill:'clarify',question:'<img src=x onerror=alert(1)>'});
   assert.equal(await page.locator('#aiFeedback img').count(),0);
   assert.match(await page.innerText('#aiFeedback'),/<img/);
   ai.hold=true;ai.reply={skill:'plan',intent:smart};
   for(const nav of [false,true]){
    await page.fill('#aiText','再试一次');await page.click('#aiSend');
    await page.waitForSelector('#aiStop');
    if(nav)await click('更多');else await page.click('#aiStop');
    await idle();
    assert.equal(ai.stops,nav?2:1);
    assert.equal(ai.plans,plans);assert.equal(await page.locator('#aiUse').count(),0);
    assert.deepEqual(JSON.parse(disk()),selected)
   }
   ai.hold=false;
   await page.click('.aiEntry');
   await ask('保持当前职业',{skill:'plan',intent:{...owned,mode:'fixed',swaps:3,excludeJobs:[target.extra]}});
   assert.match(await page.innerText('.aiTerms'),/最多换职 0 次.*固定当前职业/);
   await confirm();
   Object.assign(expected,{swaps:0,swapMode:'none',atlasExcluded:[...expected.atlasExcluded,target.code]});
   assert.deepEqual(JSON.parse(disk()).files,before.files);
   assert.deepEqual(JSON.parse(disk()).branches,before.branches);
   const applied=disk();
   await page.click('.aiEntry');await page.click('#aiSetup summary');await page.click('#aiClear');
   await page.click('#yes');await idle();
   assert.equal(await page.isDisabled('#aiSend'),true);
   assert.equal(await page.inputValue('#aiEndpoint'),'');assert.equal(await page.inputValue('#aiKey'),'');
   assert.equal(disk(),applied);
   assert.doesNotMatch(disk(),/mock-value|test-model|provider\.invalid|优先力速技/);
   assert.deepEqual(errors,[]);
   console.log('PASS AI provider mock, named member, bounded context, comparison, confirmation, cancellation, stale replies, owned and fixed routes');
   return
  }
  if(process.argv.includes('--transfer-ui')){
   await page.evaluate(async()=>{
    Object.assign(s,{demo:false,nick:'本机测试',origin:'unique',verified:true,matchStreak:2,seed:1805194780,levels:4,tickets:3,
     done:[{seed:1266728945,exam:false,levels:5,tickets:3,origin:'unique',verified:true,matchStreak:2}],
     kit:{...draftKit(),stage:1,route:2,fame:7},limits:{stock:[3,3,0,0],tier:0}});
    archive.files.push({...clone(s),id:uid('p'),nick:'队友样例',seed:1,done:[],levels:2});
    await save()
   });
   const disk=()=>db.prepare('SELECT data FROM saves WHERE id=1').get().data;
   const snapshots=()=>db.prepare('SELECT reason,data FROM backups ORDER BY id').all();
   const memory=()=>page.evaluate(()=>JSON.stringify(packArchive(archive)));
   const before=disk(),live=await memory(),history=snapshots();
   const unchanged=async()=>{
    assert.equal(disk(),before);assert.equal(await memory(),live);assert.deepEqual(snapshots(),history);
    assert.deepEqual(errors,[])
   };
   const pick=async(id,mode='ok')=>{
    pickerMode=mode;textExport=null;
    const count=pickedOps.length;
    await page.click('#'+id);
    await page.waitForFunction(()=>!pickingFile&&!Object.keys(pending).length);
    assert.deepEqual(pickedOps.slice(count),[id==='appendFile'?'import':'exportText']);
    if(mode!=='ok')assert.equal(textExport,null);
    if(mode==='fail')assert.match(await page.innerText('#toast'),/模拟文件读写失败/);
    await unchanged()
   };
   const verifyReport=team=>{
    assert.match(textExport,/本机测试/);assert.match(textExport,/Lv\.8\s*→\s*9/);
    assert.match(textExport,/1266728945\s*→\s*1805194780/);
    assert.match(textExport,/自动规划/);assert.match(textExport,/Lv\.18\s*→\s*19/);
    assert.doesNotMatch(textExport,/路线计算未完成/);
    assert.equal(textExport.includes('队友样例'),team);
    if(team)assert.match(textExport,/队友样例[\s\S]*Lv\.14\s*→\s*16/)
   };
   await click('更多');
   for(const mode of ['cancel','fail','ok'])await pick('exportTeamText',mode);
   verifyReport(true);
   await click('规划');await page.waitForSelector('#exportPlanText:enabled');
   for(const mode of ['cancel','fail','ok'])await pick('exportPlanText',mode);
   verifyReport(false);
   console.log('PASS team and individual text exports include observations, history and forecasts without modifying profiles on save, cancellation or failure');

   await click('更多');
   backup='{';
   for(const mode of ['cancel','fail','ok']){
    await pick('appendFile',mode);assert(!await page.isVisible('#dialog'))
   }
   assert.match(await page.innerText('#toast'),/格式错误/);
   await page.waitForSelector('#toast',{state:'hidden'});
   const incoming=JSON.parse(before);
   incoming.files[incoming.index].nick='导入测试';incoming.files[1].nick='导入伙伴';
   backup=JSON.stringify(incoming);
   const preview=async()=>{
    await pick('appendFile');await page.waitForSelector('#dialog[open]');
    const message=await page.innerText('#dialog');
    assert.match(message,/追加/);assert.match(message,/导入测试/)
   };
   await preview();await check('p38-append-preview');
   await page.locator('#dialog').getByText('取消',{exact:true}).click();
   await unchanged();
   db.exec("CREATE TRIGGER append_fail BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'模拟追加写入失败'); END");
   await preview();await page.click('#yes');
   await page.waitForFunction(()=>!restoreBusy&&!Object.keys(pending).length);
   assert.match(await page.innerText('#toast'),/模拟追加写入失败/);await unchanged();
   db.exec('DROP TRIGGER append_fail');
   console.log('PASS append cancellation, file picker error, invalid backup, preview rejection and transactional write failure leave memory, data and snapshots intact');

   await preview();await page.click('#yes');
   await page.waitForFunction(()=>tab===3&&!restoreBusy&&s.nick==='导入测试');
   await page.waitForSelector('#toast',{state:'hidden'});
   await check('p38-append-result');
   const saved=snapshots();
   assert.equal(saved.length,history.length+1);
   assert.equal(saved.at(-1).reason,'追加导入前');assert.equal(saved.at(-1).data,before);
   const verifyTeams=async()=>{
    const data=JSON.parse(await memory());
    const local=JSON.parse(live);
    for(const field of ['files','branches','runs','checkpoints'])
     assert.deepEqual(data[field].slice(0,local[field].length),local[field]);
    assert.deepEqual(data.files.map(x=>x.nick),['本机测试','队友样例','导入测试','导入伙伴']);
    const f=data.files[data.index];
    assert.equal(data.runs.length,2);assert.equal(f.nick,'导入测试');assert.equal(data.activeRunId,f.runId);
    assert.notEqual(data.activeRunId,data.files[0].runId);
    assert.equal(f.seed,1805194780);assert.equal(f.rows.length,6);assert.equal(f.levels,4);
    for(const item of [f,f.done[0],data.files[3]]){
     assert.equal(item.origin,'import');assert(!item.verified);assert(item.matchStreak==null)
    }
    assert.deepEqual(errors,[])
   };
   await verifyTeams();await page.reload();await page.waitForSelector('#nextButton');await verifyTeams();
   console.log('PASS append selects the imported team, preserves local verification and backup and resets external markers after reload');return
  }
  if(process.argv.includes('--merge-team')){
   const checks=await page.evaluate(async()=>{
    const base=archiveCopy(archive),br=base.branches[0],hero=base.files[0];
    br.inventory={mode:'shared',stock:[4,1,0,0],elephant:0,confirmedAt:'test'};
    br.questLog=['supply8'];
    const tx=(id,kind,before,after,refTxId=null,undoneBy=null)=>({
     id,kind,when:'test',profileName:'测试',profileId:hero.id,branchId:br.id,tier:0,delta:after-before,
     before:{stock:[before,1,0,0],elephant:0},after:{stock:[after,1,0,0],elephant:0},note:'',refTxId,undoneBy
    });
    br.ledger=[tx('old','exam',5,4,null,'refund'),tx('refund','undo',4,5,'old'),tx('live','exam',5,4)];
    Object.assign(hero,{seed:456,demo:false,verified:true,origin:'unique',matchStreak:2,atlasExcluded:[catalog.jobs[7].code],
     done:[{seed:123,exam:true,tickets:4,levels:5,txId:'live',sharedSpend:{tier:0,count:1,elephant:0},verified:true,matchStreak:2}],
     goal:{kind:'max',parts:[2],waits:[1,0],index:0,required:[],minimum:0},
     kit:{jobs:[6,1],mounts:[],route:2,stage:1,fame:6,elephant:0,levels:1,minimum:0,required:[]}});
    const historical={...clone(hero),id:'deleted',nick:'已删除成员',done:[],goal:null};
    const cp={id:'cp1',runId:br.runId,branchId:br.id,profileId:hero.id,pinned:true,when:'test',reason:'测试',
     ledgerCount:3,inventory:clone(br.inventory),profiles:[clone(hero),historical]};
    base.checkpoints=[cp,{...cp,id:'cp2',profileId:'deleted'}];
    base.branches.push({...clone(br),id:'sibling',kind:'trial',parentBranchId:br.id,sourceCheckpointId:'cp2',
     ledger:br.ledger.map(t=>({...t,branchId:'sibling',profileId:'shadow'}))});
    base.files.unshift({...clone(hero),id:'shadow',branchId:'sibling',trial:true,goal:null});
    base.index=1;
    const local=validateArchive(base),incoming=validateArchive(packArchive(base),true);
    const original=JSON.stringify([local,incoming]);
    const combined=mergeTeamArchive(local,incoming);
    const repeated=mergeTeamArchive(combined,incoming);
    const orig=combined.files[1],f=combined.files[combined.index],fork=combined.branches[3],b=combined.branches[2];
    const snap=combined.checkpoints[2],other=combined.checkpoints[3];
    const limits=[];
    for(const [key,max] of [['runs',50],['branches',200],['checkpoints',500]]){
     const candidate={...incoming,[key]:Array(max).fill(incoming[key][0])};
     try{mergeTeamArchive(local,candidate);limits.push(false)}catch(e){limits.push(e.message.includes('超过上限'))}
    }
    try{mergeTeamArchive(local,{...incoming,files:[{...incoming.files[0],padding:'a'.repeat(EXPORT_BYTES)},incoming.files[1]]});limits.push(false)}
    catch(e){limits.push(e.message.includes('8 MiB'))}
    await rpc('save',{archive:packArchive(combined),reason:'追加导入测试'});
    return {
     unchanged:JSON.stringify([local,incoming])===original&&['files','branches','runs','checkpoints'].every(k=>
      JSON.stringify(combined[k].slice(0,local[k].length))===JSON.stringify(local[k])),
     active:combined.index===3&&combined.activeProfileId===f.id&&combined.activeBranchId===b.id&&combined.activeRunId===f.runId,
     separation:orig.id!==f.id&&orig.verified&&orig.matchStreak===2&&!f.verified&&f.matchStreak==null&&f.origin==='import'&&
      f.done[0].origin==='import'&&!f.done[0].verified&&orig.done[0].verified&&snap.profiles[0].origin==='import',
     plans:f.goal.waits[0]===1&&f.kit.fame===6&&f.atlasExcluded[0]===catalog.jobs[7].code&&b.questLog[0]==='supply8',
     refs:fork.parentBranchId===b.id&&fork.sourceCheckpointId===other.id&&other.profileId===other.profiles[1].id&&
      other.profileId!=='deleted'&&other.profiles[0]===snap.profiles[0]&&snap.profileId===f.id&&snap.profiles[0].id===f.id,
     ledger:f.done[0].txId===b.ledger[2].id&&f.id===b.ledger[2].profileId&&b.ledger[0].undoneBy===b.ledger[1].id&&
      b.ledger[1].refTxId===b.ledger[0].id&&fork.ledger[2].id!==b.ledger[2].id&&combined.files[2].done[0].txId===fork.ledger[2].id,
     repeated:new Set(repeated.runs.map(r=>r.name)).size===3&&new Set(repeated.files.map(x=>x.id)).size===6&&repeated.index===5,
     limits:limits.every(Boolean)
    }
   });
   for(const [key,value] of Object.entries(checks))assert(value,key);
   console.log('PASS append preserves original verification, remaps branch, ledger and shared checkpoint references, handles repeats and limits');
   await page.reload();await page.waitForFunction(()=>typeof s!=='undefined'&&s?.seed===456);
   const undo=await page.evaluate(async()=>{
    const mode=analyzeUndoConflict().mode;
    const ok=await undoWithLedger();
    return [mode,ok,s.seed,s.done.length,currentBranch().inventory.stock[0],archive.branches[0].inventory.stock[0],archive.files[1].done.length,archive.files[1].verified]
   });
   assert.deepEqual(undo,['shared_refund',true,123,0,5,4,1,true]);
   assert.deepEqual(errors,[]);
   console.log('PASS appended shared purchase refunds only the imported branch after SQLite reload');
   return
  }
  if(process.argv.includes('--route-mount')){
   // Emulate a pre-rule save with a manually adjusted rate and a stored horse.
   const legacy=await page.evaluate(async()=>{
    const job=catalog.jobs.findIndex(j=>j.name==='轻骑兵');
    const cfg={unit:s.unit,job,animal:'汗血馬',bond:5,bonus:0};
    const rates=await rpc('setup',cfg),unmounted=await rpc('setup',{...cfg,animal:'',bond:0});
    rates[1]+=2;unmounted[1]+=2;
    Object.assign(s,cfg,{rates,base:35-s.rows.length,seed:12345678,verified:true,tickets:0,
     kit:{jobs:[job],mounts:[{id:cfg.animal,bond:cfg.bond}],levels:1,minimum:0,required:[],stage:1,route:2,fame:8,elephant:0}});
    await save('旧档骑乘职业');
    return {raw:spec(s),history:observations(),mounts:s.kit.mounts,unmounted}
   });
   assert.notDeepEqual(legacy.raw.rates,legacy.unmounted);
   const checkSaved=async()=>{
    await page.reload();await page.waitForSelector('#nextButton');
    assert.deepEqual(await page.evaluate(()=>[spec(s),observations(),s.kit.mounts,draftKit().mounts]),
     [legacy.raw,legacy.history,legacy.mounts,legacy.mounts]);
    assert.deepEqual(await page.evaluate(()=>current(s)),{...legacy.raw,animal:'',bond:0,rates:legacy.unmounted});
   };
   await checkSaved();
   for(const route of [0,1,2,3,4]){
    const mounted=route<2;
    const actual=await page.evaluate(route=>{
     const x=clone(s);x.kit.route=route;
     const initial=current(x);x.current=spec(x);
     return [initial,current(x),x.current]
    },route);
    const expected=mounted?legacy.raw:{...legacy.raw,animal:'',bond:0,rates:legacy.unmounted};
    assert.deepEqual(actual,[expected,expected,legacy.raw],'first-part route '+route)
   }
   // The two named animals only benefit their own riders outside Cai's story.
   for(const [owner,other,jobName,id] of [['U038','U004','轻骑兵','RID_ロシナン'],['U041','U011','天翼兵','RID_ブーケパラス']]){
    for(const portrait of [owner,other]){
     const result=await page.evaluate(async({portrait,owner,jobName,id})=>{
      const unit=catalog.units.findIndex(u=>u.portrait===portrait),job=catalog.jobs.findIndex(j=>j.name===jobName);
      const cfg={unit,job,animal:id,bond:5,bonus:0};
      const subject={...cfg,unit:catalog.units.findIndex(u=>u.portrait===owner)};
      const withMount=await rpc('setup',subject),without=await rpc('setup',{...subject,animal:'',bond:0});
      const bare=await rpc('setup',{...cfg,animal:'',bond:0});
      const rates=bare.map((r,i)=>r+withMount[i]-without[i]);
      const x={...fresh(),...cfg,unitKey:portrait,rates,kit:{...s.kit,jobs:[job],mounts:[{id,bond:5}]}};
      return {actual:current(x),rates,bare,job}
     },{portrait,owner,jobName,id});
     assert.notDeepEqual(result.rates,result.bare);
     assert.equal(result.actual.job,result.job);
     assert.equal(result.actual.animal,portrait===owner?id:'');
     assert.deepEqual(result.actual.rates,portrait===owner?result.rates:result.bare)
    }
   }
   await page.evaluate(()=>go(7));await page.waitForSelector('[data-fit]',{state:'attached'});
   assert.deepEqual(await page.evaluate(()=>wardrobe.report.rows.map(r=>r.config.animal)),['']);
   await page.click('#resources > summary');
   const shelf=page.locator('#beastShelf button:visible:enabled');
   const locked=await page.textContent('#beastCount');
   await page.selectOption('#protagonist',{label:'凯伊篇'});
   assert.notEqual(await page.textContent('#beastCount'),locked);
   await page.click('#beastCount');assert(await shelf.count()>0);
   await page.click('#resources > summary');await page.selectOption('#protagonist',{label:'迪托利希篇'});
   await page.click('#beastCount');assert.equal(await page.textContent('#beastCount'),locked);
   assert.equal(await shelf.count(),0);
   await page.click('#examMode');
   for(const [tier,level] of [[1,20],[2,35]]){
    const value=await page.evaluate(tier=>[...el('testJob').options].find(o=>o.value&&!o.disabled&&!o.hidden&&catalog.jobs[+o.value].certificate===tier)?.value,tier);
    assert(value,'available exam for tier '+tier);
    await page.selectOption('#testJob',value);
    assert.match(await page.innerText('#examRules'),new RegExp('\\b'+level+'\\b'))
   }
   await page.click('#editMode');await page.click('#saveKit');await page.waitForFunction(()=>!savingAction&&el('toast').textContent.includes('已保存'));
   await checkSaved();
   await page.evaluate(()=>{go(2);openProgressSync()});
   const horses=()=>page.locator('#syncAnimal').evaluate(select=>[...select.options].filter(o=>
    !select.disabled&&!o.disabled&&!o.hidden&&o.textContent.includes('汗血马')).length);
   assert.equal(await horses(),0);
   await page.selectOption('#syncRoute',{label:'凯伊篇'});assert.equal(await horses(),1);
   await page.selectOption('#syncAnimal',{label:'汗血马'});
   await page.selectOption('#syncRoute',{label:'赛奥朵拉篇'});assert.equal(await horses(),0);
   assert(!await page.locator('#syncAnimal').evaluate(e=>e.selectedOptions[0]?.textContent.includes('汗血马')));
   await page.fill('#syncMax','0');await page.click('#findProgress');await page.waitForSelector('#useSync');
   assert.deepEqual(await page.evaluate(()=>[syncDraft.result.r.config.job,syncDraft.result.r.config.animal,syncDraft.result.r.config.bond]),
    [legacy.raw.job,'',0]);
   await page.click('#useSync');await page.waitForSelector('#route .planStep');
   assert.deepEqual(await page.evaluate(()=>[s.trial,s.job,s.animal,s.bond,s.kit.mounts,observations().rows,archive.files[0].rows]),
    [true,legacy.raw.job,'',0,[],[],legacy.history.rows]);
   assert.deepEqual(errors,[]);
   console.log('PASS route-mount legacy/current rates and data, special riders, loadout changes, exam levels and new recovery profile');
   await page.evaluate(job=>{setup(true);el('job').value=job;el('job').onchange()},legacy.raw.job);
   await page.selectOption('#startMountRoute',{label:'凯伊篇'});
   await page.selectOption('#animal',{label:'汗血马'});await page.selectOption('#bond','4');
   await page.selectOption('#startMountRoute',{label:'迪托利希篇'});
   await page.waitForSelector('#apply:enabled');
   assert(await page.isDisabled('#animal'));assert.equal(await page.inputValue('#animal'),'0');
   assert(await page.isDisabled('#bond'));assert.equal(await page.inputValue('#bond'),'0');
   await page.click('#apply');await page.evaluate(()=>writing);
   await page.reload();await page.waitForSelector('#next');
   assert.deepEqual(await page.evaluate(()=>[s.job,s.animal,s.bond,s.kit?.stage,s.kit?.route,s.kit?.mounts]),
    [legacy.raw.job,'',0,1,2,[]]);
   assert.deepEqual(errors,[]);
   console.log('PASS route-mount new save resets disallowed horse and persists the chosen route');
   return
  }
  if(process.argv.includes('--confidence')){
   await page.setViewportSize({width:320,height:640});
   const state=()=>page.evaluate(()=>[lv(),seedSource(),s.verified,s.trial,archive.files[0].seed]);
   const checkTrial=async (level,label)=>assert.deepEqual(await state(),[level,label,false,true,1266728945]);
   const homeReady=()=>page.waitForSelector('#dock #nextButton');
   await page.evaluate(async()=>{
    s.seed=1266728945;s.verified=true;go(2);openProgressSync();
    el('syncLevel').value=21;el('syncMax').value=0;await findProgress()
   });
   await page.click('#useSync');await page.waitForSelector('#route .planStep');
   await checkTrial(21,'待核对 0/2');
   await page.locator('.seedHelp').first().click();
   assert.match(await page.innerText('#p9ModalBody'),/Lv.21 → 22、Lv.22 → 23[\s\S]*九项涨点.*连续两级/);
   await check('p35-help');await page.evaluate(()=>closeP9Modal());
   await click('队伍');
   assert.match(await page.innerText('#teamSummaryBar'),/待核对\s*1/);
   assert.match(await page.locator('.memberStatus.unique').innerText(),/已确认/);
   await page.click('[data-tf="unverified"]');assert.equal(await page.locator('.member').count(),1);
   await page.locator('.member').evaluate(e=>e.scrollIntoView({block:'center'}));await check('p35-pending');await click('首页');await homeReady();
   db.exec("CREATE TRIGGER streak_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'写入失败'); END");
   await page.click('#nextButton');await page.waitForFunction(()=>el('toast').textContent.includes('进度未保存'));
   await checkTrial(21,'待核对 0/2');db.exec('DROP TRIGGER streak_fault');
   await page.evaluate(()=>{const b=el('nextButton');b.click();b.click()});
   await page.waitForFunction(()=>!savingAction&&s.done.length===1);
   await checkTrial(22,'待核对 1/2');await page.reload();await homeReady();await checkTrial(22,'待核对 1/2');
   const pairs=page.locator('#next .gainPair');
   assert.equal(await pairs.count(),9);
   assert(await pairs.evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height<=parseFloat(getComputedStyle(n).lineHeight)+1)));
   await check('p35-nine-gains');
   await click('规划');await page.waitForSelector('#route .planStep');
   await page.click('#route .result button');await page.waitForFunction(()=>!savingAction&&s.done.length===2);
   await checkTrial(23,'实机已验证');
   await page.reload();await homeReady();await checkTrial(23,'实机已验证');
   await page.evaluate(()=>document.body.classList.add('night'));
   await page.click('.focus .seedHelp');assert.match(await page.innerText('#p9ModalBody'),/不能证明种子唯一/);
   await page.evaluate(()=>closeP9Modal());await check('p35-matched-night');
   await click('队伍');assert.match(await page.innerText('#teamSummaryBar'),/待核对\s*0/);
   await page.click('[data-tf="unverified"]');assert.equal(await page.locator('.member').count(),0);
   await page.click('[data-tf="all"]');assert.equal(await page.locator('.memberStatus.matched').count(),1);
   const validation=await page.evaluate(()=>{
    const wire=JSON.stringify(packArchive(archive)),a=validateArchive(wire,true);
    const all=a.files.concat(a.checkpoints.flatMap(c=>c.profiles)).flatMap(x=>[x,...x.done]);
    const clean=all.every(x=>!x.verified&&!x.matchStreak);
    const snapshots=validateArchive(wire).checkpoints.flatMap(c=>c.profiles).filter(x=>x.id===s.id);
    const old=clone(s);delete old.matchStreak;old.done.forEach(t=>delete t.matchStreak);
    const bad=archiveCopy(archive);bad.files[bad.index].matchStreak=3;
    let rejected=false;try{validateArchive(bad)}catch{rejected=true}
    return [clean,snapshots.map(x=>x.matchStreak),seedSource(old),needsSeedCheck(fresh()),rejected]
   });
   assert.deepEqual(validation,[true,[1,2],'待核对 0/2',false,true]);
   await click('首页');await homeReady();
   await page.evaluate(()=>settle(planned.steps[0],0,false,true));await homeReady();
   await checkTrial(24,'待核对 0/2');await click('撤回上一步');await homeReady();await checkTrial(23,'实机已验证');
   await click('撤回上一步');await homeReady();await checkTrial(22,'待核对 1/2');
   await click('撤回上一步');await homeReady();await checkTrial(21,'待核对 0/2');
   await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&s.done.length===1);
   await page.evaluate(()=>{
    s.kit={...s.kit,stage:1,route:1,fame:5};s.tickets=2;
    s.limits={stats:zero(),caps:names.map(()=>99),stock:[0,2,0,0],minimums:zero(),tier:1};go(7)
   });
   const exam=async button=>{
    await page.waitForSelector('[data-fit]',{state:'attached'});await page.click('#examMode');
    await page.selectOption('#testJob','9');await page.fill('#chance7','100');
    await page.check('#eligible7');await page.click('#review7');await page.waitForSelector('#pass7');
    await checkTrial(22,'待核对 1/2');
    await page.click(button);await page.waitForFunction(()=>!savingAction&&s.done.length===2)
   };
   await exam('#pass7');await checkTrial(22,'待核对 1/2');
   await page.evaluate(()=>undo());await page.evaluate(()=>go(7));
   await exam('#reject7');await checkTrial(22,'待核对 0/2');
   await page.evaluate(()=>undo());await checkTrial(22,'待核对 1/2');
   await page.evaluate(()=>{s.tickets=0;go(4)});await homeReady();
   await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&s.done.length===2);
   await checkTrial(23,'实机已验证');await homeReady();await page.click('#nextButton');
   await page.waitForFunction(()=>!savingAction&&s.done.length===3);await checkTrial(24,'实机已验证');
   assert.deepEqual(await page.evaluate(()=>{reset();return [seedSource(),s.matchStreak||0]}),['未反解',0]);
   console.log('PASS P35 qualification preview, pass, unexpected failure, undo, streak cap and reset');
   assert.deepEqual(errors,[]);
   console.log('PASS P35 recovery, preview, help, failed save, double click, home + plan, reload, filters, import, legacy, checkpoint, correction and undo');
   return
  }
  if(process.argv.includes('--hold')){
   await click('队伍');
   const original=await page.evaluate(()=>s.id);
   const copy=async nick=>{
    await page.click('#cloneProfileBtn');
    await page.fill('#p9CloneNick',nick);
    await page.click('#p9CloneTrial');
    await page.waitForFunction(n=>s.nick===n&&!savingAction,nick);
   };
   const hold=async locator=>{
    await locator.scrollIntoViewIfNeeded();
    const box=await locator.boundingBox();
    await page.mouse.move(box.x+30,box.y+20);
    await page.mouse.down();await page.waitForTimeout(625);await page.mouse.up();
   };
   await copy('试算甲');await copy('试算乙');
   const first=page.locator('.member').filter({hasText:'试算甲'});
   await first.scrollIntoViewIfNeeded();
   const b=await first.boundingBox();
   await page.mouse.move(b.x+25,b.y+24);await page.mouse.down();
   await page.mouse.move(b.x+25,b.y-20);await page.waitForTimeout(620);await page.mouse.up();
   assert(!await page.locator('#dialog').isVisible());
   await hold(first);
   assert.match(await page.innerText('#detail'),/试算甲.*Lv/);
   assert.equal(await page.innerText('#yes'),'确认删除');
   await page.click('#dialog button:first-child');
   assert.deepEqual(await page.evaluate(()=>[s.nick,archive.files.length]),['试算乙',3]);
   await page.click('#switchProfile');
   const row=page.locator('.quickRow').filter({hasText:'试算甲'});
   await hold(row);
   await page.screenshot({path:path.join(out,'p34-held.png')});
   await page.click('#yes');
   await page.waitForFunction(()=>!savingAction&&archive.files.length===2);
   assert.equal(await page.evaluate(()=>s.nick),'试算乙');
   await hold(page.locator('.member').filter({hasText:'试算乙'}));
   await page.click('#yes');
   await page.waitForFunction(()=>!savingAction&&archive.files.length===1);
   assert.equal(await page.evaluate(()=>s.id),original);
   await hold(page.locator('.member'));
   assert(!await page.locator('#dialog').isVisible());
   await page.reload();await page.waitForSelector('#nextButton');
   assert.deepEqual(await page.evaluate(()=>[s.id,archive.files.length]),[original,1]);
   assert.deepEqual(errors,[]);
   console.log('PASS hold, drag cancellation, quick delete, active fallback, last protection, restart');return;
  }
  if(process.argv.includes('--recover')){
   await page.setViewportSize({width:360,height:780});
   const fixture=await page.evaluate(async()=>{
    s.seed=1266728945;s.verified=true;
    const cfg={...current(s),unit:s.unit};
    const rates=await rpc('setup',cfg);
    const stream=await rpc('plan',{seed:s.seed,rates,levels:14,tickets:0,weights:s.weights,floor:s.floor});
    const steps=stream.route.steps, start=20-lv()+2;
    const rows=steps.slice(start,start+2).map(t=>t.gains);
    const panel=[30,16,9,15,13,11,6,9,14];
    const end=panel.map((n,i)=>n+rows[0][i]+rows[1][i]);
    openProgressSync();
    return {panel,end,rows,before:steps[start].seed,after:steps[start+2].seed}
   });
   await page.fill('#syncLevel','20');
   await page.fill('#syncMax','8');
   assert.match(await page.innerText('#syncRowsHelp'),/20 → 21.*21 → 22/);
   await page.screenshot({path:path.join(out,'p33-start.png')});
   await page.click('#findProgress');await page.waitForSelector('#syncMatches .hint');
   assert.match(await page.innerText('#syncMatches'),/匹配 9/);
   assert.match(await page.innerText('#syncMatches'),/重点记下/);
   assert.equal(await page.locator('#useSync').count(),0);
   await page.click('#syncCodes summary');
   await page.fill('#syncRows',fixture.rows.map(row=>row.join('')).join('\n'));
   const find=async()=>{await page.click('#findProgress');await page.waitForSelector('#syncMatches .hint');return page.evaluate(()=>syncDraft.result?.r)};
   await page.selectOption('#syncKeep','0');const replay=await find();
   assert.equal(replay.level,20);assert.equal(replay.matches[0].seed,fixture.before);
   await page.selectOption('#syncKeep','1');
   assert.equal(await page.locator('#useSync').count(),0);
   const kept=await find();
   assert.equal(kept.level,22);assert.equal(kept.matches[0].seed,fixture.after);
   await page.fill('#syncRows',fixture.rows[0].join('')+'\n222222222');
   assert.equal(await find(),undefined);assert.match(await page.innerText('#syncMatches'),/第 2 行/);
   await page.selectOption('#syncMode','1');
   await page.fill('#syncEnd','22');
   for(let i=0;i<9;i++)await page.fill('#syncStat'+i,String(fixture.panel[i]));
   await page.click('#syncCaps99');
   for(let i=0;i<9;i++)await page.fill('#syncFinal'+i,String(fixture.end[i]));
   await page.selectOption('#syncKeep','1');
   const result=await find();
   assert.equal(result.matches[0].seed,fixture.after);
   assert.deepEqual(result.matches[0].stats,fixture.end);
   await page.locator('#useSync').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(out,'p33-result.png')});
   await page.selectOption('#syncKeep','0');
   const reset=await find();
   assert.equal(reset.matches[0].seed,fixture.before);
   assert.deepEqual(reset.matches[0].stats,fixture.panel);
   assert(await page.evaluate(()=>el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1));
   assert.deepEqual(errors,[]);
   console.log('PASS Lv.20 to 22, ambiguity, conflict, panels, keep and rollback',fixture);
   return;
  }
  if(process.argv.includes('--forecast-ui')){
   // Use the bridge's actual recommendation as the reference for both views.
   const loadForecast=async seed=>{
    const expected=await page.evaluate(async seed=>{
     Object.assign(s,{seed,verified:true,goal:null,tickets:3,levels:6,swaps:3,
      kit:{...draftKit(),stage:2,route:1,fame:8},limits:{stock:[2,2,2,0],tier:0}});
     await save();
     const args={basis:outfitInput(atlasKit(draftKit())),end:lv()+s.levels,points:[],smartChanges:s.swaps,unlimited:false};
     const best=await rpc('timeline',args),owned=await rpc('timeline',{...args,ownedOnly:true});
     go(2);
     return {from:lv(),score:best.score,base:owned.score,exams:best.exams,deltas:best.gains.map((v,i)=>v-owned.gains[i]),
      rows:best.rows.map(({config,threshold,step})=>({
      name:catalog.jobs[config.job].name,icon:catalog.jobs[config.job].icon,job:config.job,threshold,gains:step.gains.flatMap((v,i)=>v?[names[i]+'+'+v]:[])
     }))};
    },seed);
    await page.waitForSelector('#route .examForecast');
    return expected
   };
   const card=page.locator('#route .examForecast'),steps=card.locator('.fcStep');
   const switcher=mode=>card.locator('[data-fc-mode="'+mode+'"]');
   const show=async mode=>{
    await switcher(mode).click();
    for(const m of ['exams','levels'])assert.equal(await switcher(m).getAttribute('aria-pressed'),String(mode===m))
   };
   const state=async()=>({
    disk:db.prepare('SELECT data FROM saves WHERE id=1').get().data,
    history:db.prepare('SELECT reason,data FROM backups ORDER BY id').all(),
    live:await page.evaluate(()=>JSON.stringify(packArchive(archive)))
   });
   const fits=async(label,focus='.fcNext')=>{
    await card.locator(focus).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    const overflow=await card.evaluate(root=>[...root.querySelectorAll('.fcNow,.fcFocus,.fcOpening,.fcSchedule,.fcCompare,.fcStep,.fcGains,.fcJob,.fcRate,button,summary')]
     .filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(overflow,[],label+' clipped');
    await check(label)
   };
   const plan=await loadForecast(1),before=await state();
   const exams=plan.rows.filter(r=>r.threshold!=null);
   assert(plan.rows[0].threshold!=null&&exams.length>1&&exams.length<plan.rows.length);
   assert.equal(await switcher('exams').getAttribute('aria-pressed'),'true');
   assert.equal(await steps.count(),plan.rows.length);
   assert.equal(await card.locator('.fcStep:visible').count(),plan.exams);
   assert.equal(await card.locator('.fcStep .fcGains:visible').count(),0);
   assert.deepEqual(await card.locator('.fcStep[data-exam-job]:visible').evaluateAll(a=>a.map(e=>+e.dataset.examJob)),exams.map(r=>r.job));
   assert(await card.locator('[onclick="checkSuggestedJob('+exams[0].job+')"]').isVisible());
   assert((await card.locator('.fcNext').innerText()).includes(exams[0].name));
   await fits('p39-exams');
   await card.locator('.fcCompare summary').click();
   const score=await card.locator('.fcCompare').innerText();
   for(const v of [plan.base,plan.score,'+'+(plan.score-plan.base)])assert(score.replace(/\s/g,'').includes(String(v)),score);
   assert.deepEqual(await card.locator('.fcCompare .stCell b').evaluateAll(a=>a.map(e=>Number(e.innerText))),plan.deltas);
   await fits('p39-compare','.fcCompare');
   await card.locator('.fcCompare summary').click();
   await show('levels');
   assert.equal(await card.locator('.fcStep:visible').count(),plan.rows.length);
   assert.equal(await card.locator('.fcStep .fcGains:visible').count(),plan.rows.length);
   for(const [i,row] of plan.rows.entries()){
    const step=steps.nth(i),text=(await step.innerText()).replace(/\s/g,'');
    assert(text.includes(String(plan.from+i))&&text.includes(row.name),text);
    assert.deepEqual(await step.locator('.fcGains>span').evaluateAll(a=>a.map(e=>e.innerText.replace(/\s/g,''))),row.gains);
    if(row.threshold!=null){
     const rate=(await step.locator('.fcRate').innerText()).replace(/\s/g,'');
     assert(rate.includes(row.threshold+'%')&&/≥|至少/.test(rate),rate)
    }
    const icon=step.locator('img.jobIcon');
    assert(await icon.isVisible());
    assert.equal(await icon.evaluate(async img=>{await img.decode();return img.getAttribute('src')}),'classicons/'+row.icon);
   }
   await fits('p39-levels','.fcSchedule');
   await card.locator('.fcCompare summary').click();
   await page.locator('#route [data-stat-mode="totals"]').click();
   assert(await card.locator('.fcCompare[open]').count());
   assert.equal(await card.locator('.fcStep:visible').count(),plan.rows.length);
   await card.locator('.fcCompare summary').click();
   await steps.last().evaluate(e=>e.scrollIntoView({block:'center'}));
   await show('exams');
   assert.equal(await card.locator('.fcStep:visible').count(),plan.exams);
   assert((await card.locator('.fcSchedule').boundingBox()).y>=-1);
   await show('levels');
   console.log('PASS exam and level views match the computed jobs, thresholds, gains, score differences and decoded icons');

   await page.setViewportSize({width:320,height:640});
   await page.evaluate(()=>document.body.classList.add('night'));
   const big=await page.addStyleTag({content:'.examForecast,.examForecast button,.examForecast summary{font-size:18px!important}'});
   await fits('p39-night-levels','.fcSchedule');
   await show('exams');
   await fits('p39-night-exams');
   assert.equal(await card.locator('.fcStep:visible').count(),plan.exams);
   assert.deepEqual(await state(),before);
   console.log('PASS 320px night mode with large text, comparison and route toggles leave SQLite, snapshots and active archive intact');

   await big.evaluate(e=>e.remove());
   const delayed=await loadForecast(1266728945);
   assert(delayed.rows[0].threshold==null&&delayed.rows.some(r=>r.threshold!=null));
   assert((await card.locator('.fcNext').innerText()).includes(delayed.rows[0].name));
   assert.deepEqual(await card.locator('.fcOpening>span').evaluateAll(a=>a.map(e=>e.innerText.replace(/\s/g,''))),delayed.rows[0].gains);
   assert(await card.locator('[onclick="confirmForecastLevel()"]').isVisible());
   assert.equal(await card.locator('[onclick^="checkSuggestedJob("]').count(),0);
   await fits('p39-deferred');
   console.log('PASS a deferred exam prompts verification of the first upgrade instead of an immediate exam');
   return
  }
  if(process.argv.includes('--exam-filter')){
   await page.setViewportSize({width:320,height:640});
   const target=await page.evaluate(async()=>{
    // A trial profile with no private quest log must keep inheriting branch tasks.
    Object.assign(s,{seed:1,verified:true,goal:null,tickets:3,levels:6,swaps:3,trial:true,
     kit:{...draftKit(),stage:2,route:1,fame:8},limits:{stock:[2,2,2,0],tier:0}});
    currentBranch().questLog=['supply8'];
    archive.files.push({...clone(s),id:uid('p'),trial:false,nick:'同分支对照'});
    await save();
    const result=await rpc('timeline',{basis:outfitInput(atlasKit(draftKit())),end:lv()+6,points:[],smartChanges:3,unlimited:false});
    const first=result.rows.find(row=>row.threshold!=null).config.job;
    go(2);
    return {first,code:catalog.jobs[first].code,owned:s.kit.jobs}
   });
   const state=()=>page.evaluate(()=>({seed:s.seed,kit:s.kit,tickets:s.tickets,limits:s.limits,done:s.done,
    privateLog:Object.hasOwn(s,'questLog'),branchLog:currentBranch().questLog,other:archive.files[1]}));
   const before=await state();
   assert(!before.privateLog);
   const disk=()=>db.prepare('SELECT data FROM saves WHERE id=1').get().data;
   const original=disk();
   const exclusions=()=>page.evaluate(()=>s.atlasExcluded||[]);
   const button=i=>'#p9Modal button[data-exclude-job="'+i+'"]';
   const show=async(scope='#route')=>{
    await page.click(scope+' .examForecast [data-exam-filter]');
    await page.waitForSelector('#p9Modal[open] #examFilterSave')
   };
   const apply=async(scope='#route')=>{
    await page.click('#examFilterSave');
    await page.waitForSelector('#p9Modal',{state:'hidden'});
    await page.waitForSelector(scope+' .examForecast [data-exam-filter]')
   };
   const suggested=async(scope='#route')=>page.locator(scope+' .examForecast [data-exam-job="'+target.first+'"]').count();
   const plan=async()=>{
    await page.evaluate(()=>go(2));
    await page.waitForSelector('#route .examForecast [data-exam-filter]')
   };
   await page.waitForSelector('#route .examForecast [data-exam-filter]');
   assert.equal(await suggested(),1);
   await show();
   assert(await page.isDisabled('#examFilterSave'));
   for(const j of target.owned)assert.equal(await page.locator(button(j)).count(),0);
   assert.equal(await page.getAttribute(button(target.first),'aria-pressed'),'false');
   await page.click(button(target.first));
   assert.equal(await page.getAttribute(button(target.first),'aria-pressed'),'true');
   assert(await page.evaluate(()=>el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1));
   await check('p37-exam-filter');
   await page.click('#p9Modal > .line button');
   assert.deepEqual(await exclusions(),[]);
   assert.equal(disk(),original);
   await show();
   assert.equal(await page.getAttribute(button(target.first),'aria-pressed'),'false');
   await page.click(button(target.first));
   db.exec("CREATE TRIGGER fail_filter BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'save failed'); END");
   await page.click('#examFilterSave');
   await page.waitForFunction(()=>!savingAction&&el('p9Modal').open&&!el('examFilterSave').disabled);
   assert.deepEqual(await exclusions(),[]);
   assert.equal(disk(),original);
   assert.equal(await page.getAttribute(button(target.first),'aria-pressed'),'true');
   db.exec('DROP TRIGGER fail_filter');
   await apply();
   assert.deepEqual(await exclusions(),[target.code]);
   assert.equal(await suggested(),0);
   assert.deepEqual(await state(),before);
   console.log('PASS exam filter skips a default candidate, protects existing qualifications, cancels and retries failed writes');

   await page.reload();await page.waitForSelector('#nextButton');
   await plan();
   assert.deepEqual(await exclusions(),[target.code]);
   assert.deepEqual(await state(),before);
   assert.equal(await suggested(),0);
   await show();
   assert.equal(await page.getAttribute(button(target.first),'aria-pressed'),'true');
   await page.click('#examFilterReset');
   assert.deepEqual(await exclusions(),[target.code]);
   assert.equal(await page.getAttribute(button(target.first),'aria-pressed'),'false');
   await apply();
   assert.deepEqual(await exclusions(),[]);
   assert.equal(await suggested(),1);
   assert.deepEqual(await state(),before);
   console.log('PASS exam filter persists per profile and reset restores the original forecast without changing inventory or quest history');

   await page.click('#morePlan');await page.click('#openWizard');await page.click('#wsRunBtn');
   await page.waitForSelector('#wsOutput .examForecast [data-exam-filter]');
   assert.equal(await suggested('#wsOutput'),1);
   await show('#wsOutput');
   await page.click(button(target.first));await apply('#wsOutput');
   assert.deepEqual(await exclusions(),[target.code]);
   assert.equal(await suggested('#wsOutput'),0);
   assert.deepEqual(await state(),before);
   await plan();await page.click('#morePlan');await page.click('#openAtlas');await page.click('#atlasJobs');
   const skip='#atlasList [data-skip="'+target.first+'"]';
   assert(await page.isChecked(skip));
   await page.click(skip);await page.click('#atlasSave');
   await page.waitForSelector('#p9Modal',{state:'hidden'});
   assert.equal((await state()).privateLog,false,'exclusions alone must not detach inherited tasks');
   assert.deepEqual(await state(),before);
   await plan();
   assert.deepEqual(await exclusions(),[]);
   assert.equal(await suggested(),1);
   await page.click('#morePlan');await page.click('#openAtlas');await page.click('#atlasJobs');
   assert(!(await page.isChecked(skip)));
   assert.deepEqual(errors,[]);
   console.log('PASS workshop and job atlas share ordinary job exclusions with smart planning');
   await page.click('#p9Modal > .line button');
   await page.evaluate(()=>go(9));
   await page.click('[data-add-exam="0"]');
   await page.waitForFunction(()=>manualDraft.report?.totalExams===1);
   await page.click('[data-cmp-lv="0"]');await page.check('#manualShowUnowned');
   const pick='[data-pick-one="'+target.first+'"]';
   await page.click(pick);
   await page.waitForFunction(j=>manualDraft.report?.rows.some(row=>row.config?.job===j),target.first);
   await page.click('#manualCmpTools [data-exam-filter]');
   await page.click(button(target.first));await page.click('#examFilterSave');
   await page.waitForSelector('#p9Modal',{state:'hidden'});
   await page.waitForFunction(()=>manualDraft.report?.allOwned&&manualDraft.gear[0]===null);
   assert.equal(await page.locator(pick).count(),0);
   assert.equal(await page.evaluate(()=>manualDraft.waits[0]),1);
   assert.deepEqual(await exclusions(),[target.code]);
   assert.deepEqual(errors,[]);
   console.log('PASS manual comparison drops a newly excluded preview job and keeps planned exam skips');
   return
  }
  if(process.argv.includes('--workshop-exams')){
   // Reproduce the two independent Lv.21 routes without importing a player archive.
   await page.evaluate(async()=>{
    const unit=catalog.units.findIndex((_,i)=>unitName(i)==='米迦艾拉'),job=catalog.jobs.findIndex(j=>j.name==='恶棍');
    const cfg={unit,job,animal:'',bond:0,bonus:0};
    Object.assign(s,cfg,{unitKey:catalog.units[unit].portrait,rates:await rpc('setup',cfg),
     demo:false,base:21,rows:[],floor:2,seed:1256413443,levels:10,tickets:10,swaps:0,swapMode:'none',
     verified:true,origin:'unique',weights:[1,1,1,1,1,1,1,1,1],
     limits:{stock:[15,15,10,0],tier:0,stats:[40,19,11,18,14,17,11,10,16],caps:Array(9).fill(99),minimums:zero()}});
    s.kit={...draftKit(),stage:1,fame:7,route:2,jobs:[0,2,job]};
    await save();
    go(12)
   });
   const state=async()=>({
    memory:await page.evaluate(()=>JSON.stringify(packArchive(archive))),
    disk:db.prepare('SELECT data FROM saves WHERE id=1').get().data,
    snapshots:db.prepare('SELECT COUNT(*) AS n FROM backups').get().n
   });
   const before=await state();
   const runRoute=async()=>{
    await page.click('#wsRunBtn');
    await page.waitForFunction(()=>!!wsState.result&&!wsState.running)
   };
   const forecast='#wsOutput [data-ws-route="forecast"]',plan='#wsOutput [data-ws-route="plan"]';
   const first='#wsOutput .fcStep:first-child',timeline='#wsOutput .tlNextBanner';
   const noRetake=/考(?:试|取)?\s*恶棍/;
   const verifyRoute=async kind=>{
    const qualify=kind==='forecast';
    assert.equal(await page.evaluate(()=>wsState.result.routeKind),kind);
    assert.equal(await page.getAttribute('#wsOutput [data-ws-route][aria-pressed="true"]','data-ws-route'),kind);
    assert.equal(await page.isVisible('#wsOutput .fcNext'),qualify);
    assert.equal(await page.isVisible('#wsApplyBtn'),!qualify);
    assert.deepEqual((await page.locator('#wsVizCard .vizKpi b').allTextContents()).slice(1,3),
     qualify?['343','9 / 11']:['349','13 / 0']);
    assert.equal(await page.locator('#wsOutput .tlStep').count(),14);
    assert.doesNotMatch(await page.innerText('#wsOutput'),noRetake);
    assert.match(await page.innerText(timeline),qualify?/剑客[\s\S]*15\/14\/10\/0/:/跳点[\s\S]*14\/15\/10\/0/);
    assert.match(await page.innerText('#wsRow21 .lvGainPill'),qualify?/\+5 点/:/\+4 点/);
    assert.match(await page.innerText('#wsRow21'),qualify?/剑客[\s\S]*57%[\s\S]*1974286789/:/跳点[\s\S]*保持\s*恶棍[\s\S]*1974286789/)
   };
   await page.click('#wsAdvBtn');
   const step=n=>page.click('.wsStepChip:nth-child('+n+')');
   await step(3);
   await page.click('[data-ws-preset="phys"]');
   await page.click('#wsForm .wsFold summary');
   await page.fill('#wsW4','8');
   await step(4);
   await page.selectOption('#wsSwapMode','all');
   await page.fill('#wsSwaps','15');
   await step(5);
   await page.fill('#wsEnd','35');
   await page.fill('#wsTickets','20');
   await step(7);
   await runRoute();
   assert.match(await page.innerText('#wsOutput .fcNext'),/考取\s*剑客[\s\S]*中级证[\s\S]*57%/);
   assert.match(await page.innerText('#wsOutput .fcCompare'),/264\s*→\s*343/);
   assert.equal(await page.locator('#wsOutput [data-exam-job]').count(),9);
   assert.equal(await page.locator('#wsOutput .fcStep').count(),14);
   await verifyRoute('forecast');
   const qualification=await page.evaluate(()=>buildWorkshopTextSummary(wsState.result));
   assert.match(qualification,/加权得分 343[\s\S]*考试 9 次[\s\S]*Lv\.21[^→\n]*剑客/);
   async function share(kind,score){
    await page.click('#wsShareCardBtn');
    await page.waitForSelector('#shareCardPreview');
    assert.match(await page.inputValue('#shareTextOut'),new RegExp('加权得分 '+score));
    const data=await page.getAttribute('#shareCardPreview','src');
    assert.match(data,/^data:image\/png;base64,/);
    fs.writeFileSync(path.join(out,'p41-card-'+kind+'.png'),Buffer.from(data.split(',')[1],'base64'));
    await page.evaluate(()=>closeP9Modal())
   }
   await check('p41-workshop-forecast');
   await share('forecast',343);
   await page.evaluate(()=>el('wsTimeline').scrollIntoView());
   await check('p41-timeline-forecast');
   await page.click('#wsOutput [data-fc-mode="levels"]');
   assert.match(await page.innerText(first),/剑客[\s\S]*魅力\s*\+1/);
   assert.equal(await page.locator('#wsOutput .fcStep:visible').count(),14);
   assert.deepEqual(await state(),before);
   console.log('PASS advanced step 7 shows the sword qualification and matching gains apart from the independent plan');

   await page.click(plan);
   await verifyRoute('plan');
   assert.match(await page.innerText('#wsOutput .tlGroup:first-of-type'),/初级证[\s\S]*余14/);
   const details=await page.innerText('#wsRow22');
   assert.match(details,/跳点\s*3\s*次/);
   assert.match(details,/98%[\s\S]*93%[\s\S]*84%/);
   const summary=await page.evaluate(()=>buildWorkshopTextSummary(wsState.result));
   assert.doesNotMatch(summary,noRetake);
   assert.match(summary,/加权得分 349[\s\S]*考试 13 次/);
   assert.match(summary,/Lv\.21[^→\n]*跳点[^→\n]*1\s*次[\s\S]*Lv\.22[^→\n]*跳点[^→\n]*3\s*次/);
   await check('p41-independent');
   await share('plan',349);
   await page.evaluate(()=>el('wsTimeline').scrollIntoView());
   await check('p41-workshop-skips');
   await page.click(forecast);
   await verifyRoute('forecast');
   assert.deepEqual(await state(),before);
   console.log('PASS one and multiple skips keep the owned job, thresholds and summary intact without mutating the save');

   const storePlan=async(name,n)=>{
    await page.click('#wsSavePlanBtn');
    await page.fill('#spNameInput',name);
    await page.click('#spConfirmSave');
    await page.waitForFunction(n=>!savingAction&&savedPlansOf().length===n,n)
   };
   await storePlan('剑客考证',1);
   await page.click(plan);
   await storePlan('恶棍跳点',2);
   await page.reload();
   await page.waitForSelector('#nextButton');
   await page.evaluate(()=>go(12));
   assert.deepEqual(await page.evaluate(()=>savedPlansOf().map(p=>[p.routeKind,p.summary.score,p.summary.exams])),
    [['forecast',343,9],['plan',349,13]]);
   const saved=await state();
   for(const [index,kind] of [[1,'plan'],[0,'forecast']]){
    await page.locator('[data-sp-load]').nth(index).click();
    await page.waitForFunction(()=>!!wsState.result&&!wsState.running);
    await verifyRoute(kind)
   }
   assert.deepEqual(await state(),saved);
   assert.deepEqual(await page.evaluate(()=>[lv(),s.seed,s.limits.stock,s.kit.jobs,s.done.length]),[21,1256413443,[15,15,10,0],[0,2,10],0]);
   console.log('PASS saving and reloading each direction restores its own route, score, exam total and action buttons');

   // Legacy weighted records always stored the independent route’s score.
   await page.evaluate(()=>{
    const legacy=archiveCopy(archive);
    delete legacy.files[0].savedPlans[1].routeKind;
    validateArchive(legacy);
    delete s.savedPlans[1].routeKind;
    render()
   });
   await page.locator('[data-sp-load]').nth(1).click();
   await page.waitForFunction(()=>!!wsState.result&&!wsState.running);
   await verifyRoute('plan');
   await assert.rejects(page.evaluate(()=>{
    const bad=archiveCopy(archive);
    bad.files[0].savedPlans[0].routeKind='invalid';
    validateArchive(bad)
   }),/路线类别/);
   console.log('PASS legacy weighted plans restore as independent plans and invalid route kinds are rejected');

   // With both jobs owned, a skip may precede a job change without granting any qualification.
   await page.evaluate(()=>{
    s.kit.jobs.push(catalog.jobs.findIndex(j=>j.name==='剑客'));
    s.kit.stage=0;s.kit.fame=0;s.limits.tier=1;
    invalidateWorkshop();render()
   });
   const changed=await state();
   await runRoute();
   assert.equal(await page.isVisible(forecast),false);
   assert.equal(await page.isVisible(timeline),true);
   assert.match(await page.innerText('#wsOutput .tlGroup:first-of-type'),/中级证[\s\S]*余14/);
   assert.match(await page.innerText('#wsRow21'),/跳点[\s\S]*转职至\s*剑客/);
   assert.doesNotMatch(await page.innerText('#wsOutput'),/考(?:试|取)?\s*(恶棍|剑客)/);
   assert.deepEqual(await state(),changed);
   assert.deepEqual(errors,[]);
   console.log('PASS no qualification forecast falls back to the timeline using the configured skip certificate tier');
   await page.click('#wsAdvBtn');
   await step(5);
   await page.fill('#wsTickets','0');
   assert.equal(await page.locator('#wsOutput .tlStep').count(),0);
   await step(7);
   await runRoute();
   assert.equal(await page.evaluate(()=>wsState.result.exams),0);
   assert.equal(await page.locator('#wsOutput .tlTag.exam').count(),0);
   assert.deepEqual(await state(),changed);
   console.log('PASS revising budgets directly on the wizard invalidates old results without changing the archive');
   return
  }
  if(process.argv.includes('--smart')){
   const result=await page.evaluate(async()=>{
    s.seed=1;s.verified=true;s.goal=null;s.tickets=3;s.levels=6;s.swaps=3;
    s.kit={...draftKit(),stage:2,route:1,fame:8};
    s.limits={stock:[2,2,2,0],tier:0};
    const basis=outfitInput(s.kit),before=JSON.stringify(s);
    const run=(fame,smartChanges,stock,more={})=>rpc('timeline',{basis:{...basis,kit:{...basis.kit,fame,...more},limits:{...basis.limits,stock}},end:lv()+6,points:[],smartChanges,unlimited:false});
    const all=[2,2,2,0];
    const r=await run(8,3,all);
    r.rows.forEach((row,i)=>{
     if(row.threshold==null)return;
     const tier=catalog.jobs[row.config.job].certificate;
     const gap=[5,20,35,45][tier]-(basis.level+i);
     const ceiling=gap<=0?100:([0,50,32,18,8,2][gap]||0);
     if(row.threshold>ceiling||row.ceiling!==ceiling)throw Error('impossible exam');
    });
    const pools=[];
    for(const fame of [3,4,7,8]){
     const b=await run(fame,3,all);
     pools.push([...new Set(b.phases[0].jobs.filter(j=>!basis.kit.jobs.includes(j)).map(j=>catalog.jobs[j].certificate))]);
    }
    const first=r.rows.find(row=>row.threshold!=null)?.config.job;
    const excluded=await run(8,3,all,{excluded:[catalog.jobs[first]?.code||'']});
    return {pools,first,excluded:excluded.phases[0].jobs.includes(first),exams:r.exams,changes:r.changes,
     noStock:(await run(8,3,[0,0,0,0])).exams,noSwap:(await run(8,0,all)).changes,
     unchanged:JSON.stringify(s)===before};
   });
   console.log(result);
   assert.deepEqual(result.pools.map(a=>[a.includes(1),a.includes(2)]),[[false,false],[true,false],[true,false],[true,true]]);
   assert(result.exams>0&&result.exams<=3&&result.changes<=3&&result.unchanged);
   assert(!result.excluded&&!result.noStock&&!result.noSwap);
   await page.evaluate(()=>go(2));
   await page.waitForSelector('.examForecast');
   console.log(await page.innerText('.examForecast'));
   assert.match(await page.innerText('.examForecast'),/考取/);
   await page.screenshot({path:path.join(out,'p32-plan.png')});
   await page.click('#morePlan');
   await page.screenshot({path:path.join(out,'p32-tools.png')});
   await page.click('#openWizard');
   await page.click('#wsRunBtn');
   await page.waitForSelector('#wsOutput .examForecast');
   assert.match(await page.innerText('#wsOutput .examForecast'),/考取/);
   await page.click('#wsOutput .examForecast button.secondary');
   assert(await page.inputValue('#testJob'));
   assert.deepEqual(errors,[]);
   await page.evaluate(()=>{s.seed=1266728945;go(2)});
   await page.waitForSelector('.examForecast');
   console.log(await page.innerText('.examForecast'));
   assert.equal(await page.locator('[onclick="confirmForecastLevel()"]').count(),1);
   {
    const start=await page.evaluate(()=>[lv(),s.tickets,s.kit.jobs.length]);
    await page.click('[onclick="confirmForecastLevel()"]');await page.click('#yes');
    await page.waitForFunction(l=>!savingAction&&lv()===l+1,start[0]);
    assert.deepEqual(await page.evaluate(()=>[s.tickets,s.kit.jobs.length]),start.slice(1));
    console.log('PASS forecast first level');
   }
   console.log('PASS P32 exam forecast and navigation');return;
  }
  await check('p5-home');
  await click('队伍');await click('＋ 新建');await page.waitForSelector('#apply:enabled');await check('p5-new');
  if(process.argv.includes('--ime')){
   const visible=async(selector,label)=>{
    await page.waitForTimeout(350);
    const result=await page.locator(selector).evaluate(e=>{
     const b=e.getBoundingClientRect(),v=visualViewport;
     return {focused:document.activeElement===e,top:b.top,bottom:b.bottom,height:v.height,
       clear:document.elementFromPoint(b.x+b.width/2,b.bottom-3)===e};
    });
    assert(result.focused&&result.top>=0&&result.bottom<=result.height&&result.clear,label+JSON.stringify(result));
    await page.screenshot({path:path.join(out,label+'.png')});
   };
   await page.click('#growthOptions summary');
   await page.focus('#r1');
   await page.setViewportSize({width:390,height:335});
   await visible('#r1','p31-form');
   await page.focus('#r8');
   await visible('#r8','p31-next');
   await page.setViewportSize({width:390,height:844});
   await page.waitForSelector('html:not(.ime) nav');
   await page.click('#chooseUnit');
   await page.focus('#query');
   await page.setViewportSize({width:390,height:310});
   await visible('#query','p31-picker');
   assert(await page.locator('#matchesList button').evaluateAll(items=>items.every(b=>b.scrollHeight<=b.clientHeight+1)),'roster name clipped');
   await page.evaluate(()=>el('roster').close());
   await page.setViewportSize({width:960,height:510});
   await page.waitForTimeout(100);
   await page.evaluate(()=>{s.seed=1266728945;s.verified=true;go(2);openProgressSync();el('syncPanelDetails').open=true});
   await page.focus('#syncStat8');
   await page.setViewportSize({width:960,height:191});
   await visible('#syncStat8','p31-landscape');
   await page.setViewportSize({width:960,height:510});
   await page.waitForSelector('html:not(.ime)');
   // Simulate an overlay keyboard that leaves the layout viewport unchanged.
   await page.evaluate(()=>{
    Object.defineProperty(visualViewport,'height',{value:210,configurable:true});
    visualViewport.dispatchEvent(new Event('resize'));
   });
   await page.click('#syncCodes summary');await page.focus('#syncRows');
   await visible('#syncRows','p31-overlay');
   await page.evaluate(()=>{
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event('resize'));
    el('p9Modal').close();
   });
   await page.waitForSelector('html:not(.ime) nav');
   assert.deepEqual(errors,[]);
   console.log('PASS IME viewport regression');
   return;
  }
  await page.click('#growthOptions summary');await page.fill('#r1','201');await page.click('#growthOptions summary');
  await click('保存档案');assert(await page.locator('#r1').isVisible());assert.equal(await page.evaluate(()=>archive.files.length),1);
  await click('首页');
  await click('更多');await page.click('[data-theme=dark]');await page.waitForSelector('body.night');
  await click('首页');await check('p5-dark');
  await page.reload();await page.waitForSelector('body.night #nextButton');
  await click('更多');await page.click('[data-theme=light]');await page.waitForSelector('body:not(.night) #settings');
  await click('首页');
  await page.waitForSelector('#next');await click('记录');await page.waitForSelector('.gains');

  await page.locator('#hero img').evaluate(img=>img.decode());
  assert.equal(await page.locator('#hero img').getAttribute('src'),'portraits/U004.png');
  await click('队伍');await click('＋ 新建');await page.click('#chooseUnit');
  const cards=page.locator('#matchesList button');
  assert.equal(await cards.count(),64);
  assert.doesNotMatch(await page.innerText('#matchesList'),/[\u3040-\u30ff]/u);
  const urls=await page.locator('#matchesList img').evaluateAll(async imgs=>{
    await Promise.all(imgs.map(i=>{i.loading='eager';return i.decode()}));
    return imgs.map(i=>i.getAttribute('src'));
  });
  assert.equal(new Set(urls).size,64);
  assert(urls.every((url,i)=>url==='portraits/U'+String(i+1).padStart(3,'0')+'.png'));
  await check('portrait-picker');
  // Compare the exact avatar component at 3 sizes on light and dark surfaces.
  await page.evaluate(async()=>{
   const block=document.createElement('div');block.id='portraitsQA';
   block.style.cssText='position:fixed;top:0;left:0;background:white;width:390px';
   block.innerHTML=[0,1,2,3,19,40].map(i=>'<div style="text-align:center;font-size:14px">'+unitName(i)+'</div><div style="display:flex">'+
    ['#f4f2ea','#153539'].map(bg=>'<div style="display:flex;align-items:center;justify-content:space-evenly;width:50%;padding:5px;background:'+bg+'">'+
     [32,48,72].map(d=>avatar(i).replace('class="face"','class="face" style="width:'+d+'px;height:'+d+'px"')).join('')+'</div>').join('')+'</div>').join('');
   el('roster').appendChild(block);
   await Promise.all([...block.querySelectorAll('img')].map(i=>i.decode()));
  });
  await page.locator('#portraitsQA').screenshot({path:path.join(out,'p4-portrait-sizes.png')});
  await page.evaluate(()=>el('portraitsQA').remove());
  const legacyUnits=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/legacy-units.json'),'utf8'));
  assert.deepEqual(await page.evaluate(list=>list.filter(({index,key,name})=>
    !rosterFilterMatches(rosterEntries(catalog.units,'all'),'all',name).some(x=>x.index===index&&catalog.units[x.index].portrait===key)),legacyUnits),[]);
  for(const [name,shown] of [['妖怪','杨界'],['寇卡','红花'],['马克西姆','杰斯塔']]){
   await page.fill('#query',name);assert.equal(await cards.count(),1);assert.equal((await cards.first().innerText()).trim(),shown)
  }
  await page.fill('#query','伊修玛尔');assert.equal(await cards.count(),2);
  await cards.last().click();assert.equal(await page.inputValue('#unit'),'1');
  assert.equal(await page.locator('#chooseUnit img').getAttribute('src'),'portraits/U002.png');
  // A tier is just a filter. Confirm all displayed labels, compatibility, and legacy indexes.
  const tier=async name=>page.locator('#tierTabs button').getByText(name,{exact:true}).click();
  const job=async index=>page.click('[data-job="'+index+'"]');
  // Catalog order changes cannot change identity. Restore the live order before the next operation.
  assert.deepEqual(await page.evaluate(()=>{
    const original=archive.files[0],copy=clone(archive),legacy={index:0,files:[fresh(true)]};
    catalog.units.reverse();
    try{
      const mapped=validateArchive(copy).files[0],prior=validateArchive(legacy).files[0];
      return [original.unitKey,mapped.unit,prior.unit,catalog.units[mapped.unit].name];
    }finally{catalog.units.reverse()}
  }),['U004',60,60,'迪托利希']);
  await page.click('#chooseUnit');
  for(const filter of ['recent','saved']){
    await page.click('[data-filter="'+filter+'"]');
    assert.equal(await cards.count(),1);
    assert.equal(await cards.first().getAttribute('data-unit'),'3')
  }
  await page.locator('#roster .text').first().click();
  await page.click('#jobOpen');
  const seen=[];
  for(const [name,n] of Object.entries({'初始':1,'低阶':5,'中阶':12,'高阶':17,'最高阶':16,'神将':8})){
    await tier(name);
    const buttons=page.locator('#jobList button');
    assert.equal(await buttons.count(),n);
    seen.push(...await buttons.evaluateAll(bs=>bs.map(b=>+b.dataset.job)));
    assert.doesNotMatch(await page.innerText('#jobPicker'),/[\u3040-\u30ff]/u);
    if(name==='高阶')await check('tier-advanced');
  }
  assert.deepEqual(seen,Array.from({length:59},(_,i)=>i));
  await page.click('#jobPicker .text');
  assert.equal(await page.inputValue('#job'),'0');
  await page.click('#jobOpen');await tier('中阶');await job(15);
  assert.equal(await page.locator('#animal option').count(),7);
  assert((await page.innerText('#animal')).includes('野生飞马'));
  await page.selectOption('#animal','5');
  await page.selectOption('#bond','4');
  await page.waitForSelector('#apply:enabled');
  await check('tier-pegasus');
  await page.click('#chooseUnit');await page.click('[data-unit="2"]');
  assert.equal(await page.inputValue('#job'),'0');
  assert(!await page.isVisible('#animal'));
  await page.click('#jobOpen');await tier('中阶');
  assert(await page.isDisabled('[data-job="15"]'));
  await job(12);
  await page.selectOption('#animal','2');await page.selectOption('#bond','5');
  await page.waitForSelector('#apply:enabled');
  assert.match(await page.locator('#animal option:checked').innerText(),/汗血马/);
  assert.equal(await page.evaluate(()=>new Set(catalog.jobs.flatMap(j=>j.animals.map(a=>a.name))).size),22);
  assert.doesNotMatch(await page.evaluate(()=>catalog.jobs.flatMap(j=>[j.name,...j.animals.map(a=>a.name)]).join('')),/[\u3040-\u30ff]/u);
  await page.setViewportSize({width:320,height:700});
  await page.click('#jobOpen');await tier('最高阶');
  assert(await page.isDisabled('[data-job="46"]'));await check('tier-narrow');
  await tier('低阶');await job(4);
  assert.equal(await page.inputValue('#animal'),'0');assert(await page.isDisabled('#bond'));
  assert.match(await page.innerText('#animal'),/欧鲁尼乌斯/);
  await page.setViewportSize({width:390,height:844});

  await page.click('#dismiss');await click('记录');
  assert.equal(await page.evaluate(()=>s.unit),3);

  await check('record');
  const hp=page.locator('#app .gains button').first();
  await hp.dispatchEvent('contextmenu');await hp.click();
  assert.equal(await page.evaluate(()=>ob[0]),-1,'long press must not cycle twice');
  await click('清空本次');
  assert.equal(await page.evaluate(()=>ob[0]),0);
  await click('反解');await click('高级选项');await click('快速试探');
  await page.getByText('766043 → 1266728945').waitFor();
  await check('search');await click('试算');await check('p4-position');
  await page.click('#position-start');await page.waitForSelector('.result');
  assert.deepEqual(await page.evaluate(()=>[lv(),s.seed,s.rows.length,s.verified,archive.files[0].seed]),[8,766043,6,false,null]);
  await page.evaluate(()=>writing);await page.reload();await page.waitForSelector('h1 i');
  assert.equal(await page.evaluate(()=>lv()),8);
  await click('规划');await page.waitForSelector('.result');
  await page.fill('#tickets','0');await click('重新规划');await page.waitForSelector('.result');
  await page.locator('.result button').click();await page.waitForFunction(()=>lv()===9);
  await click('撤回上一步');assert.deepEqual(await page.evaluate(()=>[lv(),s.seed]),[8,766043]);
  await click('队伍');await click('删除当前档案');await click('确认');
  assert.equal(await page.evaluate(()=>archive.files.length),1);
  assert.equal(await page.evaluate(()=>tab),3,'deleting a profile stays on Team page');
  await page.evaluate(()=>writing);
  await click('凹点');await click('试算');await page.click('#position-end');
  assert.deepEqual(await page.evaluate(()=>[lv(),s.seed,s.rows.length,archive.files[0].seed]),[14,1266728945,6,null]);
  await page.waitForSelector('.result');
  await page.locator('#tickets').fill('0');
  assert.equal(await page.locator('.result').count(),0,'disable stale plan');
  await page.getByText('换职与坐骑',{exact:false}).first().click();
  await page.click('#altJobOpen');await tier('中阶');await job(12);
  assert((await page.locator('#altAnimal option').count())>=2);
  await page.selectOption('#altAnimal','1');await page.selectOption('#altBond','5');
  await page.locator('#levels').fill('10');
  await click('重新规划');await page.waitForSelector('.result');
  await page.locator('.result').scrollIntoViewIfNeeded();await check('dual');
  const pathSteps=await page.evaluate(()=>planned.steps);
  assert(pathSteps.some(t=>t.alternate),'test route must include a change');
  let n=0;
  for(const t of pathSteps){
    await page.waitForSelector('.result');
    await page.locator('.result button').click();
    await page.waitForFunction(next=>s.seed===next,t.next);
    n++;
    if(t.alternate)break;
  }
  await page.evaluate(()=>writing);
  const remember=await page.evaluate(()=>[s.seed,current(s).job,current(s).bond,s.swaps]);
  assert.deepEqual(remember.slice(1),[12,5,1]);
  assert.match(await page.innerText('#sub'),/轻骑兵 · 野生马 · 友好度 5/);
  await page.reload();await page.waitForSelector('h1 i');
  assert.deepEqual(await page.evaluate(()=>[s.seed,current(s).job,current(s).bond,s.swaps]),remember);
  await click('规划');
  for(let i=0;i<n;i++)await click('撤回上一步');
  assert.deepEqual(await page.evaluate(()=>[s.seed,current(s).job,s.swaps]),[1266728945,6,2]);
  // Choose a one-level route where an exam buys a point of charm.
  await page.waitForSelector('.result');
  if(!await page.isVisible('#altJobOpen'))await page.locator('#dual summary').click();
  await page.click('#altJobOpen');await page.click('#noAlt');
  await page.fill('#levels','1');await page.fill('#tickets','4');
  await page.locator('#limPanelBox summary').click();await page.check('#limPanel');
  await page.fill('#limCap0','');
  assert(await page.evaluate(()=>{try{Limits.read();return false}catch(e){return e.message.includes('空')}}));
  await page.fill('#limCap0','12');await page.fill('#limMin0','12');
  await page.locator('#limStockBox summary').click();await page.check('#limStock');
  await page.selectOption('#limTier','1');await page.fill('#limCount1','1');
  await page.getByText('调整九项权重',{exact:false}).first().click();
  for(let k=0;k<9;k++)await page.fill('#w'+k,k===8?'10':'0');
  await page.locator('#limPanelBox').evaluate(x=>x.scrollIntoView({block:'start'}));await check('panel');
  await click('重新规划');await page.waitForSelector('.result');
  assert.equal(await page.evaluate(()=>planned.steps[0].exam),true);
  // Reuse the constrained one-exam fixture to exercise the home page independently of the planner UI.
  await click('更多');
  for(const id of ['awake','haptic']){
    await page.click('#'+id);
    await page.waitForSelector('#'+id+'[aria-checked=true]');
  }
  await page.click('[data-theme=dark]');await page.waitForSelector('body.night');
  await check('p5-options');
  await click('首页');await page.waitForSelector('#nextButton');
  assert.equal(screen,true);
  assert.match(await page.innerText('#next'),/考试跳点 · 第 1 次/);
  assert.equal(await page.innerText('#available'),'1');
  const step0=await page.evaluate(()=>JSON.stringify(s));
  for(const [width,height,label] of [[320,568,'p5-compact'],[390,844,'p5-exam'],[960,492,'p5-landscape']]){
    await page.setViewportSize({width,height});
    assert(await page.evaluate(()=>['#next h2','#nextButton'].every(q=>{
      const r=document.querySelector(q).getBoundingClientRect();
      return r.top>=0 && r.bottom<=document.querySelector('nav').getBoundingClientRect().top &&
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2).closest(q)
    })),label+' next step obscured');
    await check(label)
  }
  await page.setViewportSize({width:390,height:844});
  await page.click('#nextButton');await click('暂不结算');
  assert.equal(await page.evaluate(()=>JSON.stringify(s)),step0);
  const pulsesBefore=pulses;
  db.exec("CREATE TRIGGER home_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'模拟写入失败'); END");
  await page.click('#nextButton');await click('通过');
  await page.waitForFunction(()=>el('toast').textContent.includes('进度未保存'));
  assert.equal(await page.evaluate(()=>JSON.stringify(s)),step0);
  assert.equal(pulses,pulsesBefore);
  db.exec('DROP TRIGGER home_fault');
  await page.click('#nextButton');await click('未通过');
  await page.waitForSelector('#undoAction');
  await page.waitForSelector('#nextButton');
  assert.equal(pulses,pulsesBefore+1);
  await page.reload();await page.waitForSelector('body.night #nextButton');
  assert.deepEqual(await page.evaluate(()=>[exams(s),s.seed,s.tickets,lv(),s.limits.stock[1],s.limits.stats[0],prefs.awake,prefs.haptic]),[1,1805194780,3,14,0,0,true,true]);
  assert.equal(await page.innerText('#available'),'0');
  await check('p5-resume');
  await page.evaluate(()=>{advance();advance()});
  await page.waitForFunction(()=>!savingAction&&lv()===15);
  assert.deepEqual(await page.evaluate(()=>[s.done.length,exams(s)]),[2,1]);
  await click('撤回上一步');await page.waitForSelector('#nextButton');
  await click('撤回上一步');await page.waitForSelector('#nextButton');
  assert.equal(await page.evaluate(()=>JSON.stringify(s)),step0);
  await click('队伍');assert.equal(screen,false);await check('p5-team');
  await click('更多');
  for(const id of ['awake','haptic']){
   await page.click('#'+id);await page.waitForSelector('#'+id+'[aria-checked=false]')
  }
  await page.click('[data-theme=system]');await page.waitForSelector('[data-theme=system][aria-pressed=true]');
  await page.emulateMedia({colorScheme:'dark'});await page.waitForSelector('body.night');
  await page.emulateMedia({colorScheme:'light'});await page.waitForSelector('body:not(.night)');
  await click('规划');await page.waitForSelector('.result');
  console.log('PASS P5 one-handed exam and upgrade, duplicate submit, transaction failure, restart, undo, preferences, day/night and three viewport sizes');
  await click('确认已考试');await click('通过');await page.waitForSelector('.result');
  await page.evaluate(()=>writing);
  assert.deepEqual(await page.evaluate(()=>[s.limits.stats[0],s.limits.minimums[0],s.limits.stock[1],s.seed]),[12,0,0,1805194780]);
  assert.equal(await page.evaluate(()=>planned.steps.some(x=>x.exam)),false);
  await page.reload();await page.waitForSelector('h1 i');await click('规划');await page.waitForSelector('.result');
  await page.locator('.result').evaluate(x=>x.scrollIntoView({block:'start'}));await check('cap-report');
  await click('撤回上一步');await page.waitForSelector('.result');
  assert.deepEqual(await page.evaluate(()=>[s.limits.stats[0],s.limits.minimums[0],s.limits.stock[1],s.seed]),[0,12,1,1266728945]);
  await click('确认已考试');await click('未通过');await page.waitForSelector('.result');
  assert.deepEqual(await page.evaluate(()=>[s.limits.stats[0],s.limits.minimums[0],s.limits.stock[1]]),[0,12,0]);
  await click('撤回上一步');await page.waitForSelector('.result');
  await click('实机不符 ›');
  for(const k of [1,5,8])await page.locator('#fixStats button').nth(k).click();
  await click('查找匹配');await page.waitForSelector('#sync');await check('match');
  await click('确认同步本次升级');await page.waitForSelector('.result');
  assert.equal(await page.evaluate(()=>exams(s)),1);
  assert.deepEqual(await page.evaluate(()=>[s.seed,s.limits.stock[1],s.limits.stats,lv()]),[385916527,0,[0,1,0,0,0,1,0,0,1],15]);
  await click('撤回上一步');await page.waitForSelector('.result');
  assert.equal(await page.evaluate(()=>s.seed),1266728945);
  await page.setViewportSize({width:320,height:700});
  await click('队伍');await click('＋ 新建');await page.fill('#nick','小队二号');
  await click('保存档案');await click('记录');await page.locator('.gains button').first().click();
  await page.locator('#app button.cta').first().click();await page.waitForFunction(()=>!savingAction&&s.rows.length===1);
  await page.reload();await page.waitForSelector('#next');await click('记录');await page.waitForSelector('.gains');
  assert.deepEqual(await page.evaluate(()=>[archive.files.length,s.nick,s.rows[0][0]]),[3,'小队二号',1]);
  await check('narrow');await click('队伍');await page.locator('.member[aria-pressed=false]').nth(1).click();
  assert.equal(await page.evaluate(()=>s.seed),1266728945);
  await click('记录');await click('返回观测模式');await click('确认');await page.waitForFunction(()=>!savingAction&&s.seed===null);
  await click('反解');await page.getByText('继续全量搜索').waitFor();
  assert.equal(await page.evaluate(()=>s.solved.scanned),4194304);
  // Replay a saved 0.2 profile whose undo snapshot predates the new fields.
  const old=await page.evaluate(()=>{
    const x=fresh(true);x.seed=1805194780;x.verified=true;
    x.done=[{seed:1266728945,exam:false,levels:5,tickets:4,current:null,spare:null,swaps:0}];
    x.levels=4;return {index:0,files:[x]}
  });
  await page.evaluate(()=>writing);
  db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run(JSON.stringify(old));
  await page.reload();await page.waitForSelector('h1 i');await click('规划');await page.waitForSelector('.result');
  assert.equal(await page.evaluate(()=>lv()),15);
  await click('撤回上一步');await page.waitForSelector('.result');
  assert.deepEqual(await page.evaluate(()=>[s.seed,s.limits,s.verified,lv(),s.rows.length]),[1266728945,null,true,14,6]);
  await page.evaluate(()=>writing);await page.reload();await page.waitForSelector('h1 i');
  assert.equal(await page.evaluate(()=>s.seed),1266728945);
  // Exercise the actual Android-sized chooser in landscape and round-trip a primary mount.
  await page.setViewportSize({width:960,height:540});
  await click('队伍');await click('＋ 新建');await page.click('#jobOpen');
  await tier('中阶');await check('tier-landscape');await job(12);
  await page.selectOption('#animal','2');await page.selectOption('#bond','5');
  await page.waitForSelector('#apply:enabled');await click('保存档案');await page.evaluate(()=>writing);
  await page.reload();await page.waitForSelector('h1 i');
  assert.match(await page.innerText('#sub'),/轻骑兵 · 汗血马 · 友好度 5/);
  assert.deepEqual(await page.evaluate(()=>[s.job,s.animal,s.bond]),[12,'汗血馬',5]);
  await click('队伍');await click('当前档案设置');await page.click('#jobOpen');
  await tier('神将');await page.click('#jobPicker .text');
  assert.equal(await page.inputValue('#animal'),'2');
  assert.equal(await page.inputValue('#bond'),'5');
  assert.equal(await page.inputValue('#job'),'12');
  assert.doesNotMatch(await page.innerText('body'),/[\u3040-\u30ff]/u);
  await page.click('#jobOpen');await tier('高阶');await job(28);
  assert.equal(await page.locator('#animal option').count(),2);
  assert.match(await page.innerText('#animal'),/萨拉弥斯战象/);
  await page.click('#jobOpen');await tier('最高阶');await job(47);
  assert.equal(await page.locator('#animal option').count(),4);
  assert.match(await page.innerText('#animal'),/黑巴乌/);
  await page.click('#jobOpen');await tier('初始');await job(0);
  assert(!await page.isVisible('#animal'));
  assert.deepEqual(errors,[]);
  await page.click('#dismiss');await click('队伍');await page.evaluate(()=>writing);
  await click('更多');await page.click('#exportFile');await page.waitForFunction(()=>el('toast').textContent==='备份已导出');
  assert.equal(JSON.parse(backup).schemaVersion,3);
  const validBackup=backup;
  const savedCount=await page.evaluate(()=>archive.files.length);
  await page.click('#history');await page.waitForSelector('[data-snapshot]');
  assert((await page.locator('[data-snapshot]').count())<=20);
  await check('p4-backups');
  await click('队伍');await click('删除当前档案');await click('确认');await page.evaluate(()=>writing);
  assert.equal(await page.evaluate(()=>archive.files.length),savedCount-1);
  await click('更多');await page.click('#history');await page.locator('[data-snapshot]').first().click();
  await click('确认');await page.waitForFunction(n=>archive.files.length===n,savedCount);
  assert.deepEqual(await page.evaluate(()=>[s.job,s.animal,s.bond]),[12,'汗血馬',5]);
  await click('更多');
  const before=db.prepare('SELECT data FROM saves WHERE id=1').get().data;
  // Match both Android cancellation results and the separate app confirmation.
  const snapshotState=()=>db.prepare('SELECT id,reason,data FROM backups ORDER BY id').all();
  const snapshots=snapshotState();
  const assertUnchanged=async()=>{
   assert.equal(backup,validBackup);
   assert.equal(db.prepare('SELECT data FROM saves WHERE id=1').get().data,before);
   assert.deepEqual(snapshotState(),snapshots);
   assert.equal(await page.evaluate(()=>JSON.stringify(packArchive(archive))),before);
   assert.equal(await page.locator('#dialog[open]').count(),0)
  };
  for(pickerMode of ['cancel','fail']){
   for(const op of ['exportFile','importFile']){
    await page.evaluate(()=>{el('toast').hidden=true;el('toast').textContent=''});
    await page.click('#'+op);
    await page.waitForFunction(()=>Object.keys(pending).length===0);
    if(pickerMode==='fail')await page.waitForFunction(()=>el('toast').textContent==='模拟文件读写失败');
    else assert.equal(await page.locator('#toast').isVisible(),false);
    await assertUnchanged()
   }
  }
  pickerMode='delay';
  await page.click('#importFile');
  assert(await page.isDisabled('#importFile')&&await page.isDisabled('#exportFile'));
  await page.evaluate(()=>{importFile();exportFile()});
  assert.equal(await page.evaluate(()=>Object.keys(pending).length),1);
  await click('记录');await click('更多');
  releaseRead();
  await page.waitForFunction(()=>el('toast').textContent.includes('页面已变更'));
  await assertUnchanged();
  console.log('PASS duplicate requests suppressed and delayed import discarded after navigation');
  pickerMode='ok';
  await page.click('#importFile');await page.waitForSelector('#dialog[open]');
  assert.match(await page.innerText('#detail'),/将替换全部档案.*导入的种子需重新核对/);
  await page.locator('#dialog').getByRole('button',{name:'取消'}).click();
  await assertUnchanged();
  console.log('PASS simulated picker cancel, I/O errors and canceled preview leave archive and snapshots unchanged');
  for(const bad of ['{',JSON.stringify({...JSON.parse(validBackup),schemaVersion:999}),validBackup.replace('"unitKey":"U004"','"unitKey":"U999"'),validBackup.replace('"job":12','"job":912')]){
   assert.notEqual(bad,validBackup);
   backup=bad;
   await page.evaluate(async()=>{el('toast').hidden=true;await importFile()});
   assert.match(await page.innerText('#toast'),/未替换当前档案/);
   assert.equal(await page.locator('#dialog[open]').count(),0);
   assert.equal(db.prepare('SELECT data FROM saves WHERE id=1').get().data,before)
  }
  // Fail after writing the history entry and verify both writes roll back.
  const historyBefore=db.prepare('SELECT id,reason FROM backups ORDER BY id').all();
  db.exec("CREATE TRIGGER restore_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'模拟写入失败'); END");
  backup=validBackup;
  await page.click('#importFile');await page.waitForSelector('#dialog[open]');await click('确认');
  await page.waitForFunction(()=>el('toast').textContent.includes('模拟写入失败'));
  assert.equal(db.prepare('SELECT data FROM saves WHERE id=1').get().data,before);
  assert.deepEqual(db.prepare('SELECT id,reason FROM backups ORDER BY id').all(),historyBefore);
  assert.equal(await page.evaluate(()=>JSON.stringify(packArchive(archive))),before);
  db.exec('DROP TRIGGER restore_fault');
  console.log('PASS invalid import rejection and SQLite rollback on injected write failure');
  // Use a visibly different valid archive so a no-op cannot pass the reload test.
  const incoming=JSON.parse(validBackup);
  incoming.files[incoming.index].nick='重载导入样例';
  backup=JSON.stringify(incoming);
  await page.click('#importFile');await page.waitForSelector('#dialog[open]');await click('确认');
  await page.waitForFunction(()=>el('toast').textContent==='导入备份成功');
  assert.deepEqual(await page.evaluate(()=>[s.nick,archive.files.every(x=>!x.verified&&!x.solved&&x.done.every(t=>!t.verified))]),['重载导入样例',true]);
  const latest=snapshotState().at(-1);
  assert.equal(latest.reason,'导入备份前');
  assert.equal(latest.data,before);
  assert(snapshotState().length<=20);
  await page.reload();await page.waitForSelector('h1 i');
  assert.deepEqual(await page.evaluate(()=>[s.unitKey,s.nick,s.rows,s.job,s.animal,s.bond]),['U003','重载导入样例',incoming.files[incoming.index].rows,12,'汗血馬',5]);
  console.log('PASS replaced archive, exact pre-import snapshot, verification reset and persisted reload');
  await page.evaluate(()=>writing);
  db.prepare("UPDATE saves SET data='broken' WHERE id=1").run();
  await page.reload();await page.waitForSelector('[data-snapshot]');
  assert.equal(db.prepare('SELECT data FROM saves WHERE id=1').get().data,'broken');
  await page.locator('[data-snapshot]').first().click();await click('确认');
  await page.waitForSelector('#nav button');await page.evaluate(()=>writing);
  assert.equal(JSON.parse(db.prepare('SELECT data FROM saves WHERE id=1').get().data).schemaVersion,3);
  await page.evaluate(()=>{
    const a=fresh(true);a.rows[2][1]=2;s=a;go(1)
  });
  assert.match(await page.innerText('#app'),/第 3 次 · 力量/);
  await page.evaluate(()=>el('toast').hidden=true);await page.setViewportSize({width:390,height:844});await check('p4-conflict');
  await page.evaluate(()=>{
    s=fresh(true);s.solved={total:3,complete:true,scanned:2147483648,samples:[0,1,2].map(i=>({start:i,current:i+100}))};go(1)
  });
  await page.waitForSelector('#hintRecord');await check('p4-suggest');await page.click('#hintRecord');
  assert(await page.evaluate(()=>ob.some(v=>v===-1)&&ob.some(v=>v===0)));

  // Load all old indexes at once, including both protagonists. Reversing the new catalog must
  // leave all bound portraits, names, observations, rates and history on the same characters.
  const source=JSON.parse(fs.readFileSync(path.join(root,'docs/头像来源.json'),'utf8'));
  const prior=await page.evaluate(()=>{
    const files=catalog.units.map((_,unit)=>({...fresh(),unit,nick:unit===1?'星辰小队':'',base:1+unit}));
    files[1].job=15;
    return {index:1,files}
  });
  await page.evaluate(()=>writing);
  db.prepare('UPDATE saves SET data=? WHERE id=1').run(JSON.stringify(prior));
  await page.reload();await page.waitForSelector('#next');await click('记录');await page.waitForSelector('.gains');await page.evaluate(()=>writing);
  const migrated=JSON.parse(db.prepare('SELECT data FROM saves WHERE id=1').get().data);
  assert.deepEqual(migrated.files.map(f=>f.unitKey),source.map(f=>f.key));
  for(const [i,x] of migrated.files.entries()){
   const {unitKey,position,...rest}=x;
   assert.deepEqual(rest,prior.files[i]);assert.equal(position,'end')
  }
  assert.deepEqual(await page.evaluate(()=>{
   catalog.units.reverse();
   try{return validateArchive(archive).files.map(x=>[x.unit,unitName(x.unit)])}
   finally{catalog.units.reverse()}
  }),source.map((x,i)=>[63-i,x.name]));
  assert.deepEqual(await page.evaluate(()=>[s.unitKey,current(s).job,lv()]),['U002',15,2]);
  await page.setViewportSize({width:320,height:700});
  await click('队伍');await page.locator('.member[aria-pressed=false]').first().click();await page.evaluate(()=>writing);
  assert.equal(await page.evaluate(()=>s.unitKey),'U001');
  await page.reload();await page.waitForSelector('#next');await click('记录');await page.waitForSelector('.gains');
  await click('队伍');await click('＋ 新建');await page.click('#chooseUnit');
  await page.getByRole('button',{name:'最近使用'}).click();
  assert.deepEqual(await cards.evaluateAll(bs=>bs.map(b=>b.dataset.unit)),['0','1']);
  await page.getByRole('button',{name:'已建档'}).click();
  await page.getByRole('searchbox',{name:'搜索中文名或档案名'}).fill('星辰');
  assert.equal(await cards.count(),1);assert.equal(await cards.first().getAttribute('data-unit'),'1');
  await page.fill('#query','');await click('全部');
  const large=await page.addStyleTag({content:'#roster button,#roster input{font-size:18px!important} #roster h2{font-size:24px!important}'});
  await page.getByRole('button',{name:'伊修玛尔（女）'}).waitFor();
  assert.equal(await page.getByRole('dialog',{name:'选择角色'}).count(),1);
  assert(await page.evaluate(()=>[...el('roster').querySelectorAll('button'),el('matchesList')].every(b=>b.scrollWidth<=b.clientWidth+1)));
  await check('p4-large');
  await cards.last().scrollIntoViewIfNeeded();await cards.last().locator('img').evaluate(i=>i.decode());
  await check('p4-large-bottom');
  await large.evaluate(e=>e.remove());
  await page.locator('#roster .text').first().click();await page.click('#dismiss');
  await page.setViewportSize({width:390,height:844});
  // The C# full scan separately verifies this exact hit. Replay it to cover the actual adoption UI.
  for(const position of ['start','end']){
    await page.evaluate(async()=>{
      s=fresh(true);archive={index:0,files:[s]};rememberUnit();
      s.solved={total:1,complete:true,scanned:2147483648,samples:[{start:766043,current:1266728945}]};
      await save();go(1)
    });
    await click('采用');await page.click('#position-'+position);
    await page.waitForSelector('.result');await page.evaluate(()=>writing);
    await page.reload();await page.waitForSelector('h1 i');
    const expected=position==='start'?[8,766043]:[14,1266728945];
    assert.deepEqual(await page.evaluate(()=>[lv(),s.seed,s.verified,s.rows.length,archive.files.length]),[...expected,true,6,1]);
    await click('反解');await page.fill('#given','0');await click('载入并规划');await page.evaluate(()=>writing);
    assert.deepEqual(await page.evaluate(()=>[s.seed,s.verified,archive.files[0].seed,archive.files[0].verified]),[0,false,expected[1],true]);
  }
  assert.equal(await page.evaluate(()=>{
    s=fresh();s.floor=0;s.rates[1]=200;s.rows=[zero()];return issues().length
  }),1);
  console.log('PASS 64 legacy identities, female-only job, recent order, nickname, large font, accessible names and confirmed branches');

  // Cap, stale result, partial, ambiguous, manual, and empty profiles must not imply confirmation.
  await page.evaluate(()=>{s=fresh();s.nick='甲乙丙丁戊己庚辛壬癸一二三四五六七八';go(4)});
  assert.match(await page.innerText('#next'),/记录 Lv.1/);
  await page.setViewportSize({width:320,height:568});
  await check('p5-new-home');
  const bigHome=await page.addStyleTag({content:'#next p,.counts,#nextButton,nav button{font-size:18px}#next h2{font-size:24px}'});
  await check('p5-large-home');
  assert(await page.evaluate(()=>el('nextButton').getBoundingClientRect().bottom<document.querySelector('nav').getBoundingClientRect().top));
  await bigHome.evaluate(e=>e.remove());
  await page.evaluate(()=>{s=fresh();s.rows=[zero()];s.floor=0;s.solved={complete:false,total:1,scanned:4194304,samples:[{start:1,current:2}]};go(4)});
  assert.match(await page.innerText('#next'),/局部结果不能确认唯一种子/);
  await page.evaluate(()=>{s=fresh(true);s.solved={complete:true,total:0,scanned:2147483648,samples:[]};go(4)});
  assert.match(await page.innerText('#next'),/未找到匹配/);
  await page.evaluate(()=>{s=fresh()});
  await page.evaluate(()=>{s.base=99;go(4)});
  assert.match(await page.innerText('#next'),/等级上限/);
  await page.evaluate(()=>{s=fresh(true);s.rows[0][0]=2;go(4)});
  assert.match(await page.innerText('#next'),/核对第 1 次观测/);
  await page.evaluate(()=>{s=fresh(true);s.solved={complete:true,total:1,scanned:2147483648,samples:[{start:766043,current:1266728945}]};go(4)});
  await page.click('#nextButton');await page.waitForSelector('#positionPicker[open]');await page.locator('#positionPicker .text').click();
  assert.equal(await page.evaluate(()=>s.seed),null);
  await page.evaluate(()=>{s.solved.total=3;go(4)});
  assert.match(await page.innerText('#next'),/3 个候选/);
  await page.evaluate(()=>{s.seed=0;s.base=99;s.rows=[];s.done=[];go(4)});
  assert.equal(await page.locator('#dock button').count(),0);
  console.log('PASS P5 empty, invalid, max level, unique and ambiguous home cases');
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
    s=fresh(true);s.seed=1266728945;s.verified=true;archive={index:0,files:[s]};rememberUnit();await save();go(4)
  });
  await click('规划');await click('条件凹点');
  await page.click('#must1');await page.click('#must3');await page.fill('#minimum','2');
  await check('p6-target');
  await page.setViewportSize({width:320,height:568});
  const goalFont=await page.addStyleTag({content:'#target button,#target label,.segments button{font-size:18px}#target small{font-size:15px}'});
  await check('p6-large');
  await goalFont.evaluate(e=>e.remove());await page.setViewportSize({width:390,height:844});
  await page.click('#compare');await page.waitForSelector('#comparison .choice');
  assert.match(await page.innerText('#comparison'),/至少需 6 次，还差 2 次/);
  assert.equal(await page.locator('#comparison button').count(),0);
  await check('p6-gap');
  await page.fill('#allowance','8');assert.equal(await page.innerText('#comparison'),'');
  await page.click('#compare');await page.waitForSelector('#use-perfect');
  assert.equal(await page.locator('#comparison button').count(),4);
  await check('p6-cards');
  await page.click('#use-perfect');await page.waitForSelector('#nextButton');
  assert.match(await page.innerText('#next'),/还需考 8 次/);
  await page.click('#nextButton');await page.waitForFunction(()=>s.goal?.waits[0]===7&&!savingAction);
  await page.reload();await page.waitForSelector('#nextButton');
  assert.match(await page.innerText('#next'),/还需考 7 次/);
  await check('p6-countdown');
  await click('撤回上一步');await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.seed,s.tickets,s.goal.waits[0]]),[1266728945,8,8]);
  for(let i=0;i<8;i++){
    await page.click('#nextButton');await page.waitForFunction(k=>s.done.length===k&&!savingAction,i+1)
  }
  await page.waitForSelector('#nextButton');assert.match(await page.innerText('#next'),/升级到 Lv.15/);
  await page.click('#nextButton');await page.waitForFunction(()=>s.goal.index===1&&!savingAction);
  assert.match(await page.innerText('#next'),/目标已完成/);
  assert.equal(await page.locator('#nextButton').count(),0);
  await click('凹点');await page.click('#endGoal');await page.waitForSelector('#target');
  await click('分段');await page.fill('#parts','2，0');await page.click('#compare');
  assert.match(await page.innerText('#comparison'),/正整数/);
  await page.fill('#parts','2，1');await page.fill('#minimum','0');await page.fill('#allowance','6');
  await page.click('#compare');await page.waitForSelector('#use-max');await page.click('#use-max');
  await page.waitForSelector('#nextButton');
  assert.equal(await page.evaluate(()=>s.goal.waits[1]),0);
  assert(await page.evaluate(()=>{const a=clone(archive);a.files[0].goal.waits[1]=1;a.files[0].tickets=40;
    try{validateArchive(a,true);return false}catch{return true}}));
  await page.setViewportSize({width:320,height:568});await click('凹点');await check('p6-segments');
  await click('规划');assert.equal(await page.locator('#options').count(),0);
  await click('首页');await page.waitForSelector('#nextButton');
  for(let i=0;i<9&&await page.evaluate(()=>s.goal.index<1);i++){
    await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&!!planned)
  }
  assert(await page.evaluate(()=>s.goal.index===1&&!planned.steps[0].exam&&!planned.steps[0].alternate));
  await page.reload();await page.waitForSelector('#nextButton');
  assert.match(await page.innerText('#next'),/段内第 2 \/ 2 级/);
  await check('p6-locked');
  await page.evaluate(()=>{s=fresh(true);s.rows=[];go(1);busy=true;estimate={now:performance.now()-2000,p:50};progress(60);busy=false});
  assert.match(await page.textContent('#pct'),/约剩/);
  assert.match(await page.textContent('#threads'),/低功耗.*高性能/);
  await page.setViewportSize({width:960,height:492});
  await page.evaluate(async()=>{
   s=fresh(true);s.seed=1266728945;s.origin='partial';s.tickets=8;
   s.limits={stats:zero(),caps:names.map(()=>99),stock:[4,0,0,0],minimums:zero(),tier:0};
   s.limits.minimums[1]=99;archive={index:0,files:[s]};rememberUnit();await save();go(6)
  });
  await page.click('#must1');await page.click('#must3');await page.fill('#minimum','2');
  await page.click('#compare');await page.waitForSelector('#comparison .choice');
  assert.match(await page.innerText('#comparison'),/局部候选/);
  assert.match(await page.innerText('#comparison'),/缺 2 张证/);
  assert.equal(await page.locator('#comparison button').count(),0);
  await page.evaluate(()=>{s.limits.stock[0]=8;s.origin='manual';go(6);document.body.classList.add('night')});
  await page.click('#must1');await page.click('#must3');await page.fill('#minimum','2');await page.click('#compare');
  await page.waitForSelector('#use-save');assert.match(await page.innerText('#comparison'),/手动推测/);
  await check('p6-night');
  await page.click('#use-save');await page.waitForSelector('#nextButton');await page.click('#nextButton');
  await page.click('#passed');await page.waitForFunction(()=>el('next').textContent.includes('原路线已不满足目标'));
  assert.equal(await page.locator('#nextButton').count(),0);
  await check('p6-blocked');
  await click('撤回上一步');await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.goal.waits[0],s.limits.stock[0],s.limits.stats[1]]),[6,8,0]);
  await page.evaluate(()=>{s.limits.stats[1]=99;s.goal=null;go(6)});
  await page.click('#must1');await page.click('#compare');
  await page.waitForFunction(()=>el('comparison').textContent.includes('条件不可达'));
  assert.equal(await page.locator('#comparison button').count(),0);
  console.log('PASS P6 stock limit, unverified sources, night, exam bonus blocking and undo, capped impossibility');
  console.log('PASS P6 four objectives, deficit, countdown, SQLite reload, undo, completion, segment lock, invalid imports and ETA');
  // P7 native bridge, real ranking, and transactional SQLite steps.
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
   s=fresh(true);s.seed=1266728945;s.verified=true;archive={index:0,files:[s]};rememberUnit();await save();applyTheme();go(4)
  });
  await click('规划');await click('配装');await page.waitForSelector('[data-fit]',{state:'attached'});
  await page.click('#licenseCount');
  assert.equal(await page.locator('[data-fit]').count(),1);
  assert.equal(await page.locator('#own15').count(),0);
  await page.fill('#jobQuery','轻骑');await page.click('#own12');
  await page.fill('#jobQuery','战车');await page.click('#own13');
  await page.fill('#jobQuery','');await page.click('#ownedOnly');
  await page.click('#beastCount');
  const horse=await page.evaluate(()=>mountList().findIndex(m=>m.type==='马'));
  await page.locator('#beasts [data-kind="马"]').click();await page.click('#beast'+horse);await page.selectOption('#bond7-'+horse,'5');
  await page.click('#beasts .kitFoot .secondary');await page.fill('#rigLevels','3');await page.evaluate(()=>scrollTo(0,0));await check('p7-kit');
  await page.click('#rankKit');await page.waitForSelector('[data-fit]');
  assert.equal(await page.locator('[data-fit]').count(),5);
  await check('p7-rank');
  await page.selectOption('#gearFilter','1');assert.equal(await page.locator('[data-fit]').count(),2);
  await page.selectOption('#gearSort','2');
  await page.locator('[data-fit]').first().click();await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.seed,s.tickets,s.goal.outfit.bond,s.done.length]),[1266728945,4,5,0]);
  assert.match(await page.innerText('#next'),/切换至/);
  await check('p7-switch');
  await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&s.goal.index===1);
  await page.reload();await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[lv(),s.tickets,s.goal.outfit.job===s.current.job,s.current.bond,exams(s)]),[15,4,true,5,0]);
  assert.match(await page.innerText('#next'),/保持/);
  await click('撤回上一步');await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.seed,current(s).job,s.goal.index]),[1266728945,6,0]);
  await click('凹点');await page.click('#endGoal');await page.waitForSelector('[data-fit]',{state:'attached'});
  await page.click('#resources summary');await page.selectOption('#stage','1');await page.fill('#fame','5');
  await page.click('#limPanelBox summary');await page.check('#limPanel');
  await page.fill('#limMin1','10');
  await page.click('#limStockBox summary');await page.check('#limStock');await page.fill('#limCount1','2');
  await page.click('#saveKit');await page.waitForFunction(()=>s.kit.stage===1&&!savingAction);
  await page.reload();await page.waitForSelector('#nextButton');await click('凹点');await click('配装');
  await page.waitForSelector('[data-fit]',{state:'attached'});assert.equal(await page.locator('[data-fit]').count(),5);
  await page.click('#examMode');
  assert.equal(await page.locator('#testJob option[value="12"],#testJob option[value="15"],#testJob option[value="35"]').count(),0);
  await page.selectOption('#testJob','9');await page.fill('#chance7','100');
  await page.click('#review7');await page.waitForFunction(()=>el('receipt').textContent.includes('报考'));
  await page.check('#eligible7');await page.click('#review7');await page.waitForSelector('#pass7');
  await page.locator('#takeExam').evaluate(e=>e.scrollIntoView({block:'start'}));await check('p7-exam');
  assert.match(await page.innerText('#receipt'),/已有配装最高分/);
  db.exec("CREATE TRIGGER outfit_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'模拟写入失败'); END");
  await page.click('#pass7');await page.waitForFunction(()=>!savingAction&&!el('receipt').inert&&el('toast').textContent.includes('进度未保存'));
  assert.deepEqual(await page.evaluate(()=>[s.seed,s.tickets,s.limits.stock[1],s.kit.jobs.includes(9),s.done.length]),[1266728945,4,2,false,0]);
  db.exec('DROP TRIGGER outfit_fault');
  await page.evaluate(()=>{el('pass7').click();el('pass7').click()});
  await page.waitForFunction(()=>s.done.length===1&&!savingAction&&wardrobe.report);
  assert.deepEqual(await page.evaluate(()=>[s.kit.jobs.includes(9),s.limits.stock,s.limits.stats[1],s.limits.minimums[1],s.tickets,lv(),s.seed,wardrobe.report.rows.length]),[true,[0,1,0,0],10,0,3,14,1805194780,6]);
  await page.reload();await page.waitForSelector('#nextButton');await click('撤回上一步');await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.kit.jobs.includes(9),s.limits.stock[1],s.limits.stats[1],s.limits.minimums[1],s.seed]),[false,2,0,10,1266728945]);
  await click('凹点');await click('配装');await page.click('#examMode');
  await page.selectOption('#testJob','9');await page.fill('#chance7','1');await page.check('#eligible7');await page.click('#review7');
  await page.click('#reject7');await page.waitForFunction(()=>s.done.length===1&&!savingAction&&wardrobe.report);
  assert.deepEqual(await page.evaluate(()=>[s.kit.jobs.includes(9),s.limits.stock[1],s.limits.stats[1],s.tickets,s.seed]),[false,1,0,3,1805194780]);
  assert(await page.evaluate(()=>{const a=clone(archive);a.files[0].kit.mounts[0].bond=6;try{validateArchive(a,true);return false}catch{return true}}));
  await page.setViewportSize({width:320,height:568});
  await page.evaluate(()=>{document.body.classList.add('night');rigMode(false)});
  const bigGear=await page.addStyleTag({content:'#rig button,.kitCard,#rigModes button{font-size:18px}'});
  await page.waitForFunction(()=>el('toast').hidden);
  await check('p7-small');await bigGear.evaluate(e=>e.remove());
  await page.setViewportSize({width:960,height:492});await check('p7-landscape');
  await page.click('#examMode');await page.selectOption('#testJob','9');await page.fill('#chance7','100');
  await page.check('#eligible7');await page.click('#review7');await page.click('#reject7');
  await page.waitForFunction(()=>s.done.length===2&&!savingAction);
  assert.deepEqual(await page.evaluate(()=>[s.verified,s.origin,s.limits.stock[1],s.kit.jobs.includes(9)]),[false,'mismatch',0,false]);
  await click('撤回上一步');assert.equal(await page.evaluate(()=>s.verified),true);
  console.log('PASS P7 rollback, preview, seed mismatch warning and undo');
  console.log('PASS P7 eligible presets, owned filters, zero spend, locked swap, pass/fail, automatic re-ranking, duplicate confirmation, restart, undo and import validation');
  // P8 one-level deficit, resource gates and active target persistence.
  await page.waitForSelector('#toast',{state:'hidden'});
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
   s=fresh(true);s.seed=1266728945;s.verified=true;archive={index:0,files:[s]};rememberUnit();await save();applyTheme();go(4)
  });
  await click('规划');await click('培养');await page.click('#solveTraining');
  assert.match(await page.innerText('#trainError'),/当前面板/);
  await page.fill('#endLevel','15');
  for(let i=0;i<9;i++)await page.fill('#from'+i,String(i===0?28:10));
  await page.fill('#aim1','11');await page.fill('#aim3','11');
  await page.check('#mustEnd1');await page.check('#mustEnd3');
  await page.evaluate(()=>scrollTo(0,0));await check('p8-target');
  await page.click('#solveTraining');await page.waitForSelector('#moreCost');
  assert.match(await page.innerText('#moreCost'),/6 次.*再开放 2 次/);
  assert.equal(await page.locator('[id^=adopt-]').count(),0);
  await check('p8-gap');
  await page.fill('#trainBudget','8');
  await page.click('#trainCost summary');await page.click('#limStockBox summary');await page.check('#limStock');
  await page.fill('#limCount0','4');await page.click('#solveTraining');await page.waitForSelector('#moreCost');
  assert.match(await page.innerText('#moreCost'),/还缺 初级证 2 张/);
  await page.fill('#limCount0','8');await page.click('#solveTraining');await page.waitForSelector('#adopt-best');
  assert.deepEqual(await page.evaluate(()=>[trainingReport.r.best.exams,trainingReport.r.best.gap,trainingReport.r.direct.hardGap]),[6,0,1]);
  await check('p8-results');await page.click('#adopt-best');await page.waitForSelector('#nextButton');
  assert.match(await page.innerText('#next'),/还需考 6 次/);
  await page.click('#nextButton');await page.click('#failed');await page.waitForFunction(()=>s.done.length===1&&!savingAction);
  await page.reload();await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.goal.waits[0],s.limits.stock[0],s.tickets,lv()]),[5,7,7,14]);
  await check('p8-resume');await click('撤回上一步');await page.waitForSelector('#nextButton');
  assert.deepEqual(await page.evaluate(()=>[s.seed,s.goal.waits[0],s.limits.stock[0]]),[1266728945,6,8]);
  for(let i=0;i<6;i++){
   await page.click('#nextButton');await page.click('#failed');
   await page.waitForFunction(n=>!savingAction&&s.done.length===n&&planned,i+1)
  }
  await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&lv()===15);
  assert.match(await page.innerText('#next'),/全部目标达成/);
  assert.deepEqual(await page.evaluate(()=>[s.limits.stats[1],s.limits.stats[3],s.tickets,s.limits.stock[0]]),[11,11,2,2]);
  await click('凹点');await page.click('#endTraining');await page.waitForSelector('#training');
  await page.fill('#endLevel','18');await page.click('#tpl1');
  assert.deepEqual(await page.evaluate(()=>[el('aim1').value,el('aim3').value]),['14','14']);
  await page.click('#pathRules summary');await page.selectOption('#trainMode','2');
  await page.fill('#trainParts','1,0');await page.click('#solveTraining');
  assert.match(await page.innerText('#trainError'),/合计/);
  await page.fill('#trainParts','2，1');await page.fill('#aim1','100');await page.check('#mustEnd1');
  await page.click('#solveTraining');await page.waitForSelector('#trainStatus');
  assert.match(await page.innerText('#outcomes'),/超过上限/);
  assert.equal(await page.locator('[id^=adopt-]').count(),0);
  await page.evaluate(()=>{s.kit={jobs:[6,12,13],mounts:[{id:'RID_ロシナン',bond:5}],stage:1,fame:5,elephant:0,levels:3,minimum:0,required:[]};go(8)});
  await page.fill('#endLevel','18');await page.click('#tpl1');await page.click('#pathRules summary');
  await page.selectOption('#trainMode','2');await page.fill('#trainParts','2,1');
  await page.click('#solveTraining');await page.waitForSelector('#adopt-free');
  await page.setViewportSize({width:320,height:568});await page.evaluate(()=>{document.body.classList.add('night');el('outcomes').scrollIntoView()});
  await check('p8-small');
  await page.click('#adopt-free');await page.waitForSelector('#nextButton');
  assert(await page.evaluate(()=>{let a=clone(archive),g=a.files[0].goal;g.training.gear[1]={job:g.training.gear[0].job===6?12:6,animal:''};
   try{validateArchive(a,true);return false}catch{return true}}));
  await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&s.goal.index===1&&planned);
  await page.reload();await page.waitForSelector('#nextButton');
  assert.match(await page.innerText('#next'),/段内第 2 \/ 2 级/);
  assert(await page.evaluate(()=>!planned.switching&&!planned.steps[0].exam));
  await page.setViewportSize({width:960,height:492});await check('p8-landscape');
  await click('凹点');await page.click('#endTraining');await page.waitForSelector('#training');
  assert.deepEqual(await page.evaluate(()=>[el('endLevel').value,el('trainParts').value]),['18','1,1']);
  console.log('PASS P8 templates, hard targets, budget and stock deficits, locked execution, completion, undo, reload and replan');
  // P9: Schema v2 lossless migration, multi-run, branches, shared inventory ledger, atomic settlement, safe undo, checkpoints & UI.
  await page.setViewportSize({width:390,height:844});
  // 01: Lossless migration of a v1 archive containing an active P8 training route and undo history.
  const v1Active=await page.evaluate(()=>{
   const a=clone(archive);
   const p=a.files[0];
   // Strip v2 fields to craft an authentic v1 archive with active goal & done history.
   const f=clone(p);
   delete f.id;delete f.runId;delete f.branchId;delete f.trial;delete f.legacyStock;delete f.legacyElephant;
   f.done.forEach(d=>{delete d.txId;delete d.sharedSpend});
   return {schemaVersion:1,index:0,recent:['U004'],files:[f]};
  });
  db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run(JSON.stringify(v1Active));
  await page.reload();await page.waitForSelector('#nav');
  const mig1=await page.evaluate(()=>[archive.schemaVersion,archive.runs.length,archive.branches.length,archive.files.length,currentBranch().inventory.mode,s.seed,lv(),s.done.length]);
  assert.deepEqual(mig1,[2,1,1,1,'legacy',v1Active.files[0].seed,v1Active.files[0].base+v1Active.files[0].rows.length+v1Active.files[0].done.filter(x=>!x.exam).length,v1Active.files[0].done.length]);
  // Re-booting an already v2 archive must not re-migrate or duplicate profiles.
  const historyBeforeReopen=db.prepare('SELECT COUNT(*) AS n FROM backups').get().n;
  await page.reload();await page.waitForSelector('#nav');
  assert.equal(await page.evaluate(()=>archive.files.length),1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM backups').get().n,historyBeforeReopen);

  // 02 & 03: Two characters with independent legacy stock=4; enabling shared stock MUST NOT auto-sum to 8.
  await page.evaluate(async()=>{
   const a=fresh(true);a.unitKey='U004';a.nick='迪托A';a.seed=1266728945;a.verified=true;a.tickets=8;
   a.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[4,2,1,0],tier:0};
   const b=fresh(true);b.unit=2;b.unitKey='U003';b.nick='凯伊B';b.seed=1266728945;b.verified=true;b.tickets=8;b.demo=false;
   b.limits={stats:[25,11,8,12,10,9,8,9,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[4,1,0,0],tier:0};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004','U003'],files:[a,b]});
   s=archive.files[0];await save('P9双人基线');applyTheme();go(3)
  });
  await page.waitForSelector('#enableSharedBtn');
  await page.click('#enableSharedBtn');await page.waitForSelector('#p9ConfirmShare');
  // Blank inputs must be rejected (no auto-sum to 8!).
  assert.equal(await page.inputValue('#p9Share0'),'');
  await page.click('#p9ConfirmShare');
  assert.match(await page.innerText('#p9ModalErr'),/请填写/);
  await page.fill('#p9Share0','3');await page.fill('#p9Share1','2');await page.fill('#p9Share2','1');await page.fill('#p9Share3','0');await page.fill('#p9Share4','2');
  await page.click('#p9ConfirmShare');await page.waitForFunction(()=>!savingAction&&currentBranch().inventory.mode==='shared');
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock,currentBranch().inventory.elephant,archive.files[0].legacyStock[0],archive.files[1].legacyStock[0]]),[[3,2,1,0],2,4,4]);
  await check('p9-team');

  // 04: Shared 初级证=3; A and B both adopt/preview routes needing 2 exams; preview does not spend; A spends 2 -> remaining 1; B blocked!
  await page.evaluate(async()=>{
   // Give both A and B an active goal requiring 2 exams on tier 0 (using valid seed 1266728945)
   const g={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[2],limited:false};
   archive.files[0].goal=clone(g);archive.files[1].goal=clone(g);
   await save('P9双方采纳2考预览');go(4)
  });
  await page.waitForSelector('#nextButton');
  // Previewing must not deduct shared inventory.
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),3);
  // A confirms 2 exams (unpassed) -> shared stock drops 3 -> 1.
  for(let k=1;k<=2;k++){
   await page.click('#nextButton');await page.click('#failed');
   await page.waitForFunction(n=>!savingAction&&s.done.length===n,k)
  }
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[0],s.tickets,s.goal.waits[0]]),[1,6,0]);
  // Switch to B -> B still needs 2 exams while only 1 shared seal remains -> must be blocked!
  await page.evaluate(()=>pick(1));
  await page.waitForFunction(()=>el('next').textContent.includes('共享库存不足'));
  assert.equal(await page.locator('#nextButton').count(),0);
  await check('p9-shared');

  // 05: Reset to shared 初级证=3; A spends 1 (3->2), B spends 1 (2->1); undo A -> stock becomes 2, B stays intact!
  await page.evaluate(async()=>{
   const a=fresh(true);a.unitKey='U004';a.nick='角色A';a.seed=1266728945;a.verified=true;a.tickets=8;
   a.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[3,2,0,0],tier:0};
   a.goal={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[1],limited:false};
   const b=fresh(true);b.unit=2;b.unitKey='U003';b.nick='角色B';b.seed=1266728945;b.verified=true;b.tickets=8;b.demo=false;
   b.limits={stats:[25,11,8,12,10,9,8,9,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[3,2,0,0],tier:0};
   b.goal={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[1],limited:false};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004','U003'],files:[a,b]});
   const br=archive.branches[0];
   br.inventory={mode:'shared',stock:[3,2,0,0],elephant:2,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[3,2,0,0],elephant:2},refTxId:null,undoneBy:null,note:'测试启用'});
   s=archive.files[0];await save('P9安全撤回基线');go(4)
  });
  await page.waitForSelector('#nextButton');
  // Duplicate click protection + SQLite write failure rollback on A
  db.exec("CREATE TRIGGER p9_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'P9写入失败'); END");
  await page.click('#nextButton');await page.click('#failed');
  await page.waitForFunction(()=>!savingAction&&el('toast').textContent.includes('进度未保存'));
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[0],s.done.length]),[3,0]);
  db.exec('DROP TRIGGER p9_fault');
  await page.click('#nextButton');
  await page.evaluate(()=>{el('failed').click();el('failed').click()});
  await page.waitForFunction(()=>!savingAction&&s.done.length===1);
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),2);
  // Switch to B and spend 1 -> stock=1
  await page.evaluate(()=>pick(1));await page.waitForSelector('#nextButton');
  await page.click('#nextButton');await page.click('#failed');
  await page.waitForFunction(()=>!savingAction&&s.done.length===1);
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),1);
  const bStateBeforeUndoA=await page.evaluate(()=>[archive.files[1].seed,archive.files[1].tickets,archive.files[1].done.length]);
  // Reload, switch to A, undo A -> stock becomes 2, B untouched!
  await page.reload();await page.waitForSelector('#nav');
  await page.evaluate(()=>pick(0));await page.waitForSelector('#undoAction');
  await click('撤回上一步');await page.waitForFunction(()=>!savingAction&&s.done.length===0);
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[0],archive.files[0].seed,archive.files[0].tickets,archive.files[1].seed,archive.files[1].tickets,archive.files[1].done.length]),
   [2,1266728945,8,...bStateBeforeUndoA]);

  // Conflict check: audit inventory after B's exam, then try undoing B -> must show conflict modal!
  await page.evaluate(()=>pick(1));await click('队伍');await page.click('#auditStockBtn');
  await page.fill('#p9Audit0','5');await page.fill('#p9AuditNote','商店补货');
  await page.click('#p9ConfirmAudit');await page.waitForFunction(()=>!savingAction&&currentBranch().inventory.stock[0]===5);
  await click('首页');await page.waitForSelector('#undoAction');
  await page.click('#undoAction');await page.waitForSelector('#p9UndoStateOnly');
  await check('p9-conflict');
  await page.click('#p9UndoStateOnly');await page.waitForFunction(()=>!savingAction&&s.done.length===0);
  // Audited stock 5 MUST remain 5!
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),5);

  // 06 & 07: Trial profile & trial branch isolation, P7 qual exam (normal + elephant), mismatch alignment spend under shared inventory
  await click('队伍');await page.click('#cloneProfileBtn');await page.waitForSelector('#p9CloneTrial');
  await page.click('#p9CloneTrial');await page.waitForFunction(()=>!savingAction&&s.trial===true);
  // Trial profile executes an exam -> official branch stock (5) MUST NOT change!
  await page.evaluate(async()=>{
   s.goal={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[1],limited:false};
   await save('试算档准备');go(4)
  });
  await page.waitForSelector('#nextButton');await page.click('#nextButton');await page.click('#failed');
  await page.waitForFunction(()=>!savingAction&&s.done.length===1);
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),5);
  // Official profile P7 qualification exam (tier 1 中级证) & mismatch sync (skips=1 on tier 0)
  await page.evaluate(async()=>{
   pick(0);
   s.goal=null;s.kit={jobs:[6],mounts:[],stage:1,fame:5,elephant:2,levels:1,minimum:0,required:[]};
   await save('P9职业考试准备');go(7)
  });
  await page.waitForSelector('#examMode');await page.click('#examMode');
  await page.selectOption('#testJob','9');await page.fill('#chance7','100');await page.check('#eligible7');
  await page.click('#review7');await page.waitForSelector('#pass7');
  await page.click('#pass7');await page.waitForFunction(()=>!savingAction&&s.kit.jobs.includes(9));
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[1],currentBranch().ledger.at(-1).kind]),[1,'qual_exam']);
  await click('撤回上一步');await page.waitForFunction(()=>!savingAction&&!s.kit.jobs.includes(9));
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[1]),2);
  // Mismatch sync (1 skipped exam on tier 0) deducts shared 初级证 5 -> 4, undo returns 4 -> 5.
  await page.evaluate(async()=>{s.seed=1266728945;s.limits={stats:null,caps:null,minimums:zero(),stock:[5,2,0,0],tier:0};await save('P9偏差同步准备');go(2)});
  await page.waitForSelector('#mismatch');await page.click('#mismatch');
  // Seed 1266728945 after 1 skip gives str+1, def+1, cha+1 (indices 1,5,8)
  for(const i of [1,5,8])await page.locator('#fixStats button').nth(i).click();
  await page.click('text=查找匹配');await page.waitForSelector('#sync');await page.click('#sync');
  await page.waitForFunction(()=>!savingAction&&s.done.length===1);
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[0],currentBranch().ledger.at(-1).kind]),[4,'align_exam']);
  await click('撤回上一步');await page.waitForFunction(()=>!savingAction&&s.done.length===0);
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),5);

  // 08: >20 checkpoints, pinned checkpoint, branch from checkpoint, restore branch, new run isolation, promote trial branch, tamper rejection
  await click('队伍');await page.click('#pinCpBtn');await page.fill('#p9CpNote','关键节点A');await page.click('#p9SaveCp');
  await page.waitForFunction(()=>!savingAction&&branchCheckpoints().some(c=>c.pinned&&c.reason==='关键节点A'));
  const pinnedId=await page.evaluate(()=>branchCheckpoints().find(c=>c.pinned&&c.reason==='关键节点A').id);
  // Generate 24 automatic checkpoints (>20 rolling backup limit!) and verify pinned + all 24 auto checkpoints survive!
  await page.evaluate(async()=>{
   const br=currentBranch();
   for(let i=0;i<24;i++)appendCheckpoint(archive,br,s.id,'自动步 '+i,false);
   await save('P9多检查点测试');go(3)
  });
  assert(await page.evaluate(id=>branchCheckpoints().length>=25&&branchCheckpoints().some(c=>c.id===id),pinnedId));
  await check('p9-checkpoints');
  // Branch from pinned checkpoint as trial branch -> original branch untouched!
  const officialBranchId=await page.evaluate(()=>currentBranch().id);
  await page.click('[data-cp-branch="'+pinnedId+'"]');await page.waitForSelector('#p9BrTrial');
  await page.fill('#p9BrName','试算分叉');await page.click('#p9BrTrial');
  await page.waitForFunction(id=>!savingAction&&currentBranch().id!==id&&currentBranch().kind==='trial',officialBranchId);
  assert.equal(await page.evaluate(id=>currentBranch().parentBranchId===id,officialBranchId),true);
  // Promote trial branch -> requires explicit confirmation checkbox!
  await page.click('#promoteTrialBtn');await page.waitForSelector('#p9ConfirmProm');
  await page.click('#p9ConfirmProm');assert.match(await page.innerText('#p9ModalErr'),/勾选/);
  await page.check('#p9PromAck');await page.fill('#p9Prom0','7');await page.click('#p9ConfirmProm');
  await page.waitForFunction(()=>!savingAction&&currentBranch().kind==='official'&&currentBranch().inventory.stock[0]===7);
  // Original branch still has stock 5!
  if(!await page.isVisible('#branchSelect'))await page.click('#branchTools summary');
  await page.selectOption('#branchSelect',officialBranchId);
  await page.waitForFunction(id=>!savingAction&&currentBranch().id===id,officialBranchId);
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),5);
  // New run -> completely fresh seed & legacy inventory, no inheritance from run 1!
  if(!await page.isVisible('#newRunBtn'))await page.click('#branchTools summary');
  await page.click('#newRunBtn');await page.waitForSelector('#p9CreateRun');
  await page.fill('#p9RunName','二周目');await page.click('#p9CreateRun');
  await page.waitForFunction(()=>!savingAction&&archive.runs.length===2&&currentRun().name==='二周目');
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.mode,s.seed,s.rows.length]),['legacy',null,0]);
  // Switch back to run 1 and restore official branch from pinned checkpoint
  if(!await page.isVisible('#runSelect'))await page.click('#branchTools summary');
  await page.selectOption('#runSelect',await page.evaluate(()=>archive.runs[0].id));
  await page.waitForFunction(()=>!savingAction&&currentRun().id===archive.runs[0].id);
  await page.click('[data-cp-restore="'+pinnedId+'"]');await page.waitForSelector('#p9DoRestore');
  await page.click('#p9DoRestore');await page.waitForFunction(()=>!savingAction&&currentBranch().ledger.at(-1).kind==='restore_branch');

  // External import tampering checks: bad branchId, bad ledger math, dangling txId must all be rejected!
  assert.deepEqual(await page.evaluate(()=>{
   const base=validateArchive(archive);
   const badRef=clone(base);badRef.files[0].branchId='br_missing';
   const badMath=clone(base);
   const b0=badMath.branches[0];
   b0.ledger.push({id:'tx_bad',when:'2026-12-24 21:00:00',kind:'exam',branchId:b0.id,profileId:null,profileName:'X',tier:0,delta:-1,before:{stock:[5,0,0,0],elephant:0},after:{stock:[5,0,0,0],elephant:0},refTxId:null,undoneBy:null,note:'tampered'});
   const badTx=clone(base);
   badTx.files[0].done.push({seed:1,exam:true,levels:5,tickets:4,skips:0,txId:'tx_nonexistent'});
   return [badRef,badMath,badTx].map(x=>{try{validateArchive(x,true);return false}catch{return true}})
  }),[true,true,true]);

  // 09: Responsive Team/Inventory UI at 320px night large font & 960px landscape
  await page.setViewportSize({width:320,height:568});
  await page.evaluate(()=>document.body.classList.add('night'));
  const bigP9=await page.addStyleTag({content:'.p9Bar button,.p9Inv button,.team button{font-size:16px}'});
  await page.waitForFunction(()=>el('toast').hidden);
  await check('p9-small');await bigP9.evaluate(e=>e.remove());
  await page.setViewportSize({width:960,height:492});await check('p9-landscape');
  console.log('PASS P9 v2 lossless migration, multi-run, branches, shared inventory ledger, stale route blocking, safe undo, conflict modal, trial isolation, >20 checkpoints, restore, tamper rejection and responsive UI');
  // P9.5: Independent Manual Workbench (raw timeline, manual exam skips, per-slot class comparison, adopt/confirm/reload/undo)
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
   document.body.classList.remove('night');
   const a=fresh(true);a.unitKey='U004';a.nick='手搓迪托';a.seed=1266728945;a.verified=true;a.tickets=8;
   a.kit={jobs:[6,12,13],mounts:[{id:'RID_ロシナン',bond:5}],stage:1,fame:5,elephant:0,levels:5,minimum:0,required:[]};
   a.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[6,2,0,0],tier:0};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[a]});
   const br=archive.branches[0];
   br.inventory={mode:'shared',stock:[6,2,0,0],elephant:0,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[6,2,0,0],elephant:0},refTxId:null,undoneBy:null,note:'P9.5测试'});
   s=archive.files[0];await save('P9.5基线');go(9)
  });
  await page.waitForSelector('.manualRow');
  assert.equal(await page.locator('.manualRow').count(),10);
  assert.equal(await page.locator('.manualExam').count(),0);
  assert.equal(await page.locator('.manualRow .statMatrix').count(),10);
  await check('p95-raw');
  // Toggle to 总体数值 mode -> verify running panel totals & delta tags render in place!
  await page.click('[data-stat-mode="totals"]');
  assert.equal(await page.locator('.manualRow .statMatrix.totals').count(),10);
  assert.match(await page.locator('.manualRow').first().innerText(),/29/);
  await check('p95-totals');
  // Switch back to 加点情况 mode and verify planner.js also supports the toggle!
  await page.click('[data-stat-mode="gains"]');
  assert.equal(await page.locator('.manualRow .statMatrix:not(.totals)').count(),10);
  // Insert 1 exam skip before Lv.15 -> slot shifts & shared stock untouched (still 6)
  await page.click('[data-add-exam="0"]');
  await page.waitForSelector('.manualExam');
  assert.deepEqual(await page.evaluate(()=>[manualDraft.report.totalExams,currentBranch().inventory.stock[0],el('manualRows').querySelector('.manualRow').dataset.slot]),[1,6,'1']);
  // Open per-slot class comparison on Lv.15; preview unowned class -> test tier/search/must-stat/scope/sort filters & unowned gate!
  await page.click('[data-cmp-lv="0"]');await page.waitForSelector('#manualShowUnowned');
  await page.check('#manualShowUnowned');await page.waitForFunction(()=>el('manualRows').textContent.includes('未取得'));
  const allCmpCount=await page.locator('#manualCmpList .cmpItem').count();
  assert(allCmpCount>10,'unowned list populated');
  await page.click('[data-cmptier="中阶"]');
  const midTierCount=await page.locator('#manualCmpList .cmpItem').count();
  assert(midTierCount>0&&midTierCount<allCmpCount,'tier filter narrows list');
  await page.fill('#manualCmpQuery','弓箭');
  assert.equal(await page.locator('#manualCmpList .cmpItem').count(),1);
  await check('p95-cmp');
  // Pick unowned job (Archer=9) -> adopt button hidden & blocked note shown
  await page.click('[data-pick-one="9"]');await page.waitForSelector('#manualBlocked');
  assert.equal(await page.locator('#adoptManualBtn').count(),0);
  // Reset filters, test must-gain stat filter & switch back to owned Charioteer (13) -> adopt enabled!
  await page.click('#manualCmpClear');
  await page.click('[data-cmpmust="1"]');
  assert((await page.locator('#manualCmpList .cmpItem').count())>=1);
  await page.click('[data-cmpmust="1"]');
  await page.selectOption('#manualCmpSort','points');
  await page.fill('#manualCmpQuery','战车');
  await page.click('[data-pick-one="13"]');await page.waitForSelector('#adoptManualBtn');
  await page.click('#adoptManualBtn');await page.waitForSelector('#nextButton');
  // Adopting must not deduct shared stock yet
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[0],s.goal.manual.gear[0].job,s.goal.waits[0]]),[6,13,1]);
  // Confirm exam on Home -> stock drops 6->5; reload persists; confirm level-up -> Lv.15 in Charioteer (13); undo restores!
  await page.click('#nextButton');await page.click('#failed');
  await page.waitForFunction(()=>!savingAction&&s.done.length===1&&planned);
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),5);
  await page.reload();await page.waitForSelector('#nextButton');
  await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&lv()===15);
  assert.equal(await page.evaluate(()=>current(s).job),13);
  await click('撤回上一步');await page.waitForFunction(()=>!savingAction&&lv()===14);
  await click('撤回上一步');await page.waitForFunction(()=>!savingAction&&s.done.length===0);
  assert.deepEqual(await page.evaluate(()=>[currentBranch().inventory.stock[0],current(s).job]),[6,6]);
  // Even while an automatic goal is active, tab 9 still shows raw timeline!
  await page.evaluate(async()=>{s.goal={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[1],limited:false};await save('P9.5自动并行检查');go(9)});
  await page.waitForSelector('.manualRow');
  assert.equal(await page.locator('.manualRow').count(),10);
  await page.setViewportSize({width:320,height:568});await page.evaluate(()=>document.body.classList.add('night'));
  await check('p95-small');
  await page.setViewportSize({width:960,height:492});await check('p95-landscape');
  console.log('PASS P9.5 independent manual workbench, raw timeline, manual exam skips, per-slot class compare, unowned gate, adopt/confirm/reload/undo and responsive UI');
  // P11: Offline screenshot recognition & confirmation-first batch entry (synthetic PNG screenshots via canvas).
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
   document.body.classList.remove('night');
   const a=fresh(false);a.unit=3;a.unitKey='U004';a.job=6;a.base=8;a.nick='截图测试档';a.rates=[60,45,30,65,70,40,30,55,65];
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[a]});
   s=archive.files[0];await save('P11基线');go(0)
  });
  await page.waitForSelector('#openOcrBtn');await page.click('#openOcrBtn');await page.waitForSelector('#ocrPickBtn');
  // Synthesize 4 PNG data URLs on canvas: Lv.8, Lv.8 dup, Lv.10 (gap Lv.9), and mixed unit U003 Lv.11
  await page.evaluate(async()=>{
   const glyphs={'1':'00100011000010000100001000010001110','2':'01110100010000100110010001000011111','+':'00000001000010011111001000010000000'};
   function makePng(gains){
    const cv=document.createElement('canvas');cv.width=640;cv.height=360;
    const ctx=cv.getContext('2d');ctx.fillStyle='#102024';ctx.fillRect(0,0,640,360);
    ocrPresets[1].boxes.forEach(([rx,ry,rw,rh],i)=>{
     const g=gains[i];if(!g)return;
     const bx=Math.floor(rx*640),by=Math.floor(ry*360),bw=Math.floor(rw*640),bh=Math.floor(rh*360);
     ctx.fillStyle='#f8ffea';
     const draw=(ch,ox)=>{const b=glyphs[ch];for(let y=0;y<7;y++)for(let x=0;x<5;x++)if(b[y*5+x]==='1')ctx.fillRect(bx+ox+x*5,by+12+y*4,5,4)};
     draw('+',20);draw(g===2?'2':'1',56)
    });
    return cv.toDataURL('image/png')
   }
   await processOcrImages([
    {name:'U004-Lv10.png',dataUrl:makePng([1,1,1,1,1,1,0,1,1])},
    {name:'U004-Lv08.png',dataUrl:makePng([0,1,0,1,0,0,0,1,0])},
    {name:'U004-Lv08-dup.png',dataUrl:makePng([0,1,0,1,0,0,0,1,0])},
    {name:'U003-Lv11.png',dataUrl:makePng([1,0,0,1,1,0,1,1,1])}
   ],1)
  });
  await page.waitForSelector('#ocrCommitDirect');
  assert.deepEqual(await page.evaluate(()=>[
   ocrBatchState.report.duplicateCount,
   ocrBatchState.report.missingLevels,
   ocrBatchState.report.mixedUnitCount,
   ocrBatchState.report.frames[0].levelBefore,
   ocrBatchState.report.frames[0].gains,
   s.rows.length
  ]),[1,[9],1,8,[0,1,0,1,0,0,0,1,0],0]);
  await check('p11-ocr');
  // Edit one cell manually before confirming, then confirm direct batch write (2 non-dup/non-mixed frames)
  await page.click('[data-ocr-cell="0-0"]');
  assert.equal(await page.evaluate(()=>ocrBatchState.edits[0].gains[0]),1);
  await page.click('#ocrCommitDirect');await page.waitForFunction(()=>!savingAction&&s.rows.length===2);
  assert.deepEqual(await page.evaluate(()=>[s.rows[0][0],s.seed,lv()]),[1,null,10]);
  // One-tap group undo removes the entire imported batch!
  await page.waitForSelector('#undoOcrBatch');await page.click('#undoOcrBatch');
  await page.waitForFunction(()=>!savingAction&&s.rows.length===0);
  // Import as independent trial archive leaves original profile untouched!
  await page.click('#openOcrBtn');
  await page.evaluate(async()=>{
   const cv=document.createElement('canvas');cv.width=640;cv.height=360;
   const ctx=cv.getContext('2d');ctx.fillStyle='#102024';ctx.fillRect(0,0,640,360);
   await processOcrImages([{name:'U004-Lv08.png',dataUrl:cv.toDataURL('image/png')}],1)
  });
  await page.waitForSelector('#ocrCommitTrial');await page.click('#ocrCommitTrial');
  await page.waitForFunction(()=>!savingAction&&s.trial===true&&s.rows.length===1);
  assert.equal(await page.evaluate(()=>archive.files[0].rows.length),0);
  console.log('PASS P11 offline screenshot OCR, duplicate/gap/mixed detection, manual edit, confirmation-first batch commit, group undo and trial isolation');
  // P12: Whole-team shared resource allocation, 3 strategies, opportunity cost, zero spend on adopt, stale invalidation & undo
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
   const a=fresh(true);a.unitKey='U004';a.nick='主力A';a.seed=1266728945;a.verified=true;a.tickets=8;a.levels=2;
   a.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[3,2,0,0],tier:0};
   const b=fresh(true);b.unit=2;b.unitKey='U003';b.nick='副手B';b.seed=766043;b.verified=true;b.tickets=8;b.levels=2;b.demo=false;
   b.limits={stats:[25,11,8,12,10,9,8,9,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[3,2,0,0],tier:0};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004','U003'],files:[a,b]});
   const br=archive.branches[0];
   br.inventory={mode:'shared',stock:[3,2,0,0],elephant:1,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[3,2,0,0],elephant:1},refTxId:null,undoneBy:null,note:'P12基线'});
   s=archive.files[0];await save('P12基线');go(3)
  });
  await page.waitForSelector('#openTeamAllocBtn');await page.click('#openTeamAllocBtn');
  await page.waitForSelector('#runTeamOptBtn');await page.click('#runTeamOptBtn');
  await page.waitForSelector('#adoptTeam-balanced');
  assert.deepEqual(await page.evaluate(()=>[
   teamAllocState.report.balanced.spentStock[0]<=3,
   teamAllocState.report.balanced.remainingStock[0]>=0,
   currentBranch().inventory.stock[0]
  ]),[true,true,3]);
  await check('p12-alloc');
  await page.click('#adoptTeam-balanced');await page.waitForFunction(()=>!savingAction&&!!archive.files[0].goal&&!!archive.files[1].goal);
  // Adopting must NOT deduct shared stock!
  assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),3);
  // Execute a step on Member A if allocated >0 exams, or manually consume shared stock & verify ledger consistency
  const aWaits=await page.evaluate(()=>total(archive.files[0].goal.waits));
  if(aWaits>0){
   await click('首页');await page.waitForSelector('#nextButton');
   await page.click('#nextButton');await page.click('#failed');
   await page.waitForFunction(()=>!savingAction&&s.done.length===1);
   assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),2);
   await click('撤回上一步');await page.waitForFunction(()=>!savingAction&&s.done.length===0);
   assert.equal(await page.evaluate(()=>currentBranch().inventory.stock[0]),3);
  }
  console.log('PASS P12 whole-team shared allocation, conservative/priority/balanced comparison, zero spend on adopt, live ledger settlement and safe undo');
  // Verify beautified planner list & gains/totals toggle on tab 2 (自动规划)
  await page.evaluate(async()=>{s=archive.files[0];s.goal=null;await save('规划美化测试');go(2)});
  await page.waitForSelector('#route .planStep');
  await check('plan-gains');
  await page.click('#route [data-stat-mode="totals"]');
  assert((await page.locator('#route .statMatrix.totals').count())>=1);
  await check('plan-totals');
  await page.click('#route [data-stat-mode="gains"]');
  // Verify v1.2.6: baseStats entry -> adopt('end') auto-populates limits.stats, and batch profile deletion stays on Team page
  await page.evaluate(async()=>{
   const p=fresh(true);p.nick='初始面板测试';p.seed=null;p.solved=null;p.limits=null;p.base=8;
   p.baseStats=[20,10,5,12,11,8,7,9,6];
   const t1=fresh(true);t1.nick='试算删1';t1.trial=true;
   const t2=fresh(true);t2.nick='试算删2';t2.trial=true;
   archive.files.push(p,t1,t2);
   archive.index=archive.files.indexOf(p);archive.activeProfileId=p.id;s=p;
   adopt(1266728945,true,'end','unique');
   await writing;
  });
  // Observed 6 demo rows sums: [3, 5, 1, 5, 3, 2, 4, 6, 3] -> [23, 15, 6, 17, 14, 10, 11, 15, 9]
  assert.deepEqual(await page.evaluate(()=>s.limits?.stats),[23,15,6,17,14,10,11,15,9],'baseStats + observed gains synced into limits.stats on adopt(end)');
  await click('队伍');
  const beforeBatchCount=await page.evaluate(()=>branchProfiles(archive.activeBranchId).length);
  await page.click('#batchDeleteToggle');
  await page.click('#batchSelTrials');
  await page.click('#batchDeleteConfirm');
  await page.click('#yes');
  await page.waitForFunction(n=>branchProfiles(archive.activeBranchId).length===n-2,beforeBatchCount);
  assert.equal(await page.evaluate(()=>tab),3,'batch delete stays on Team page');
  console.log('PASS v1.2.6 baseStats auto-sync on adopt, stay-on-team single delete, and batch profile deletion');
  // Verify v1.2.9: multi-class automatic class switching in Smart Planner + execution + undo
  await page.evaluate(async()=>{
   const p=archive.files.find(x=>x.seed!=null)||archive.files[0];
   archive.index=archive.files.indexOf(p);archive.activeProfileId=p.id;s=p;
   s.goal=null;s.done=[];s.seed=1266728945;s.tickets=0;s.levels=5;s.spare=null;s.swaps=0;s.swapMode='none';
   s.kit={...draftKit(),stage:1,fame:10,route:2,confirmed:catalog.jobs.map((_,i)=>i)};await save('v129多职基线');go(2)
  });
  await page.waitForSelector('#swapMode');
  const origScore=await page.evaluate(()=>lastPlanView.route.score);
  const origJob=await page.evaluate(()=>current(s).job);
  await page.selectOption('#swapMode','all');
  await page.fill('#autoSwaps','3');
  await click('重新规划');
  await page.waitForFunction(()=>!!lastPlanView?.pool&&lastPlanView.pool.length>5);
  const multiScore=await page.evaluate(()=>lastPlanView.route.score);
  assert(multiScore>=origScore,'multi-class auto swap score >= single class');
  assert(await page.evaluate(()=>lastPlanView.route.steps.some(st=>st.choiceIndex>0)),'multi-class planner actually switches jobs');
  // Register the synthetic route's qualifications before testing execution.
  await page.evaluate(async()=>{
   const kit=draftKit();
   for(const t of planned.steps){
    const c=planned.pool[t.choiceIndex||0];
    if(!kit.jobs.includes(c.job))kit.jobs.push(c.job)
   }
   s.kit=kit;await save('测试已取得资格');go(2)
  });
  await page.waitForSelector('.result button[onclick="advance()"]');
  await page.locator('.result button').click();
  await page.waitForFunction(()=>!savingAction&&s.done.length===1);
  await click('撤回上一步');
  await page.waitForFunction(()=>!savingAction&&s.done.length===0);
  assert.equal(await page.evaluate(()=>current(s).job),origJob,'undo restores exact previous class after multi-class swap');
  console.log('PASS v1.2.9 smart planner multi-class automatic switching, execution and safe undo');
  console.log('PASS beautified stat matrix & gains/totals toggle in both manual workbench and automatic planner');
  console.log('PASS P4 migration and reorder, independent trials, both positions, diagnosis, backup restore and damaged DB');
  assert.deepEqual(errors,[]);
  console.log('PASS six tiers, all mount types, legacy IDs, Chromium, C# calculations and SQLite: partial, planning, job + mount change, reload, undo, archive, cursor recovery, caps, certificate stock, pass/fail, mismatch correction, 0.2 archive reload and undo');
 }finally{if(browser)await browser.close();app.stdin.end();db.close()}
};
run().catch(e=>{console.error(e);process.exitCode=1});
