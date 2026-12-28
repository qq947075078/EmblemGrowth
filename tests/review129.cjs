// Run after tools/check.ps1 with the same environment as tests/mobile.cjs.
// Uses synthetic profiles and an in-memory DB. No installed app or user files touched.
const {chromium}=require('playwright');
const {DatabaseSync}=require('node:sqlite');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'out');
const appFile=f=>fs.readFileSync(path.join(root,'src/App',f),'utf8');
async function run(){
 const browser=await chromium.launch({executablePath:process.env.EG_CHROME||undefined});
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE saves(id INTEGER PRIMARY KEY,data TEXT NOT NULL)');
 const bridge=spawn(process.env.EG_DOTNET||'dotnet',[path.join(__dirname,'bin/Release/net10.0/Checks.dll'),'--bridge'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
 const pending=[];
 createInterface({input:bridge.stdout}).on('line',line=>pending.shift()(JSON.parse(line)));
 const rpc=p=>new Promise((ok,fail)=>{pending.push(v=>v.error?fail(Error(v.error)):ok(v.result));bridge.stdin.write(JSON.stringify(p)+'\n')});
 const results=[],errors=[];
 const p14=process.argv.includes('--p14');
 const p13=process.argv.includes('--p13');
 const check=(name,pass,detail)=>{const row={name,pass:!!pass,detail};results.push(row);console.log(pass?'PASS':'FAIL',name,JSON.stringify(detail))};
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  let exported;
  await page.exposeFunction('desktop',async p=>{
   if(p.op==='export'){exported=JSON.stringify(p.archive);return true}
   if(p.op==='boot')return {catalog:await rpc(p),archive:db.prepare('SELECT data FROM saves WHERE id=1').get()?.data};
   if(p.op==='save'){db.prepare('INSERT OR REPLACE INTO saves VALUES(1,?)').run(JSON.stringify(p.archive));return null}
   if(['pulse','settings','screen','checkpoint'].includes(p.op))return null;
   return rpc(p)
  });
  await page.addInitScript(()=>window.eg={post:async json=>{let p=JSON.parse(json);
   try{window.receive({id:p.id,result:await window.desktop(p)})}catch(e){window.receive({id:p.id,error:e.message})}
  }});
  const html=appFile('index.html').replace('/* dashboard.css */',appFile('dashboard.css'))
   .replace(/<script src="([a-z-]+\.js)"><\/script>/g,(_,f)=>'<script>'+appFile(f)+'</script>');
  await page.route('https://local.test/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route(/^https:\/\/local\.test\/classicons\/[a-z_]+\.webp$/i,r=>r.fulfill({path:path.join(root,'src/App/ClassIcons',path.basename(r.request().url()))}));

  await page.route(/^https:\/\/local\.test\/portraits\/U\d{3}\.png$/,r=>r.fulfill({path:path.join(root,'src/App/Portraits',path.basename(r.request().url()))}));
  await page.goto('https://local.test/');await page.waitForSelector('#nextButton');
  const setup=()=>{
   window.resetCase=async(n=1)=>{
    closeP9Modal();teamAllocState=null;await writing;
    const files=Array.from({length:n},(_,i)=>({...fresh(true),unitKey:'U004',nick:'测试队员'+(i+1),seed:1266728945+i,verified:true,tickets:8,levels:2,
     limits:{stats:[28,10,10,10,10,10,10,10,10],caps:Array(9).fill(99),minimums:zero(),stock:[8,0,0,0],tier:0}}));
    archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files});
    s=archive.files[0];const b=currentBranch();
    b.inventory={mode:'shared',stock:[8,0,0,0],elephant:8,confirmedAt:nowText()};
    b.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:b.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
     before:{stock:[0,0,0,0],elephant:0},after:invPair(b.inventory),refTxId:null,undoneBy:null,note:'review'});
    await save('测试');go(3);el('toast').hidden=true
   }
  };
  await page.addInitScript(setup);await page.evaluate(setup);
  if(process.argv.includes('--icons')){
   await page.evaluate(()=>{create();el('unit').value=catalog.units.findIndex(u=>!u.footOnly);el('unit').dispatchEvent(new Event('change'))});
   await page.click('#jobOpen');
   const icons=await page.evaluate(async()=>{
    const rows=[];
    for(const tab of el('tierTabs').children){
     tab.click();
     for(const b of el('jobList').children){
      const i=b.querySelector('img'),j=catalog.jobs[+b.dataset.job];
      await i.decode();
      rows.push(i.naturalWidth===32&&i.naturalHeight===32&&i.src.endsWith('/'+j.icon)?j.icon:null);
     }
    }
    return rows;
   });
   check('59 个职业图标逐个解码',icons.length===59&&!icons.includes(null)&&new Set(icons).size===59,icons.length);
   const mount=await page.evaluate(()=>{const id=catalog.jobs.findIndex(j=>j.mountType&&!j.femaleOnly&&j.tier==='高阶');el('tierTabs').querySelector('[data-tier="高阶"]').click();return id});
   for(const [width,height,night] of [[390,844,false],[320,650,true],[960,540,false]]){
    await page.setViewportSize({width,height});
    await page.evaluate(async night=>{document.body.classList.toggle('night',night);await Promise.all([...el('jobList').querySelectorAll('img')].map(i=>i.decode()))},night);
    await page.screenshot({path:path.join(out,'class-picker'+(width===390?'':'-'+width)+'.png')});
    const over=await page.evaluate(()=>[el('jobList'),...el('jobList').children].filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.innerText));
    check(width+'px 无横向溢出',!over.length,over)
   }
   await page.click('[data-job="'+mount+'"] img');
   check('点击图标同步职业',await page.evaluate(id=>+el('job').value===id&&el('jobLabel').querySelector('img').src.endsWith('/'+catalog.jobs[id].icon),mount),mount);
   const ok=await page.evaluate(id=>{
    el('unit').value=catalog.units.findIndex(u=>u.footOnly);el('unit').dispatchEvent(new Event('change'));
    el('jobOpen').click();el('tierTabs').querySelector('[data-tier="高阶"]').click();
    return +el('job').value===0&&+el('animal').value===0&&el('jobList').querySelector('[data-job="'+id+'"]').disabled
   },mount);
   check('步行限定清除并禁用骑乘职业',ok,mount);
   let reason='';
   try{await rpc({op:'setup',unit:await page.evaluate(()=>+el('unit').value),job:mount,animal:'',bond:0,bonus:0})}catch(e){reason=e.message}
   check('核心拒绝步行角色的骑乘请求',reason.includes('仅支持步行职业'),reason);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'class-icons-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p29')){
   await page.setViewportSize({width:390,height:844});
   await page.evaluate(async()=>{
    await resetCase();
    const br=currentBranch();
    br.inventory={mode:'shared',stock:[1,0,0,0],elephant:0,confirmedAt:nowText()};
    br.ledger[0].after=invPair(br.inventory);
    const m2={...fresh(false),id:uid('p'),runId:br.runId,branchId:br.id,unit:1,unitKey:catalog.units[1].portrait,
     nick:'延后补给员',seed:1266728946,verified:true,tickets:4,levels:3,limits:{stats:null,caps:null,minimums:zero(),stock:[1,0,0,0],tier:0}};
    archive.files.push(m2);
    await save('P29初始化');go(0);
   });

   // 1. P29-01: Synthetic 3x3 Status Panel Screenshot OCR (with one glare unknown cell + explicit confirm)
   await page.click('#openStatusOcrBtn');
   await page.waitForSelector('#statusOcrPreset');
   // Exercise the default pixel reader, not just the synthetic grid or explicit RPC.
   const sampleDir=path.join(root,'docs/实机样本/截图');
   const firstJpeg=fs.readdirSync(sampleDir).filter(n=>/\.jpg$/i.test(n)).sort()[0];
   const statusPixels=await page.evaluate(async url=>{
    const beforeStatus=JSON.stringify(archive);
    await analyzeStatusDataUrl(url,'right-panel.jpg');
    return {values:statusOcrState.report.stats,noWrite:beforeStatus===JSON.stringify(archive)}
   },'data:image/jpeg;base64,'+fs.readFileSync(path.join(sampleDir,firstJpeg)).toString('base64'));
   check('默认右侧面板从 JPEG 读取九维且不自动写入',statusPixels.values.join()==='35,18,6,15,10,11,4,11,10'&&statusPixels.noWrite,statusPixels);
   await page.selectOption('#statusOcrPreset','1');
   const ocrRep=await page.evaluate(async()=>{
    const cv=document.createElement('canvas');cv.width=600;cv.height=400;
    const ctx=cv.getContext('2d');
    ctx.fillStyle='#101818';ctx.fillRect(0,0,600,400);
    const tpls={
     '0':'01110100011001110101110011000101110','1':'00100011000010000100001000010001110',
     '2':'01110100010000100110010001000011111','3':'11110000010000101110000010000111110',
     '4':'00010001100101010010111110001000010','5':'11111100001111000001000011000101110',
     '6':'01110100001111010001100011000101110','7':'11111000010001000100010000100001000',
     '8':'01110100011000101110100011000101110','9':'01110100011000101111000010000101110'
    };
    const drawNum=(box,str,glare=false)=>{
     const x0=Math.floor(box[0]*600),y0=Math.floor(box[1]*400),bw=Math.floor(box[2]*600),bh=Math.floor(box[3]*400);
     if(glare){ctx.fillStyle='#ffffff';ctx.fillRect(x0,y0,bw,bh);return}
     ctx.fillStyle='#f8f8f0';
     let ox=x0+6;
     for(const ch of str){
      const bits=tpls[ch];
      for(let gy=0;gy<7;gy++)for(let gx=0;gx<5;gx++)if(bits[gy*5+gx]==='1')ctx.fillRect(ox+gx*4,y0+8+gy*4,4,4);
      ox+=26;
     }
    };
    const preset=statusOcrPresets[1];
    const stVals=[38,24,15,29,27,21,16,22,19], capVals=[62,46,38,48,45,42,36,40,44];
    for(let i=0;i<9;i++){
     drawNum(preset.statBoxes[i],String(stVals[i]),i===2); // stat[2] glared -> must be unknown (-1)
     drawNum(preset.capBoxes[i],String(capVals[i]),false);
    }
    return await runStatusOcrOnCanvas(cv,'synth-status.png',1);
   });
   check('角色状态面板 OCR 精确识别九维当前/上限并将强光格标未知',
    ocrRep.stats[0]===38&&ocrRep.stats[1]===24&&ocrRep.stats[2]===-1&&ocrRep.stats[3]===29&&ocrRep.caps[0]===62&&ocrRep.lowConfidenceCount===1,ocrRep);
   // Fill the unknown cell manually and confirm write
   await page.fill('#stOcrVal2','15');
   await page.click('#stOcrCommitBtn');
   await page.waitForSelector('#p9Modal',{state:'hidden'});
   check('确认后写入当前面板与上限且未改写种子/账本',
    await page.evaluate(()=>s.limits?.stats?.[0]===38&&s.limits?.stats?.[2]===15&&s.limits?.caps?.[0]===62&&currentBranch().inventory.stock[0]===1),true);

   // 2. P29-02: Cross-stage whole-team scheduling with future supply window (zero spend)
   await page.evaluate(()=>{go(3);openTeamAllocate()});
   await page.waitForSelector('#allocSupplyBox');
   await page.evaluate(async()=>{
    el('allocSupplyBox').open=true;
    el('allocSup0').value='3';el('allocSup0').dispatchEvent(new Event('change'));
    el('allocStage1').checked=true;el('allocStage1').dispatchEvent(new Event('change'));
    await runTeamOptimize();
   });
   await page.waitForSelector('#allocPlan0');
   const alloc29=await page.evaluate(()=>({
    totalExams:teamAllocState.report.balanced.totalExams,
    stockNow:currentBranch().inventory.stock[0],
    hasReadOnlyHint:el('teamOptResults').innerText.includes('未来预计补给')||el('teamOptResults').innerText.includes('共考'),
    overflow:el('p9Modal').scrollWidth-el('p9Modal').clientWidth
   }));
   check('跨篇章全队分证试算支持未来补给窗口且零扣证',alloc29.totalExams>=1&&alloc29.stockNow===1&&alloc29.overflow<=1,alloc29);
   await page.evaluate(()=>closeP9Modal());

   // 3. P29-03: Offline Vector Crest Avatar toggle (no external requests, instant refresh)
   await page.evaluate(()=>go(5));
   await page.waitForSelector('#vectorAvatar');
   await page.click('#vectorAvatar');
   await page.waitForFunction(()=>prefs.vectorAvatar===true&&!!document.querySelector('#hero svg.crestSvg'));
   await page.evaluate(()=>go(3));
   const crestInfo=await page.evaluate(()=>({
    heroCrest:!!document.querySelector('#hero svg.crestSvg'),
    memberCrests:document.querySelectorAll('.team .member svg.crestSvg').length,
    memberImgs:document.querySelectorAll('.team .member img').length,
    overflow:document.documentElement.scrollWidth-innerWidth
   }));
   check('纯矢量纹章头像模式无外部图片且无溢出',crestInfo.heroCrest&&crestInfo.memberCrests===2&&crestInfo.memberImgs===0&&crestInfo.overflow<=0,crestInfo);
   await page.screenshot({path:path.join(out,'p29-crest-light-390.png'),fullPage:true});
   // Toggle back off cleanly
   await page.evaluate(()=>go(5));
   await page.click('#vectorAvatar');
   await page.waitForFunction(()=>prefs.vectorAvatar===false&&!!document.querySelector('#hero img'));

   // 4. ProgressSync 9-stat direct input grid + tap-to-add observation row
   await page.evaluate(()=>{go(4);openProgressSync();el('syncPanelDetails').open=true;el('syncTapDetails').open=true});
   await page.click('#syncFillPanel');
   await page.click('#syncTap0');await page.click('#syncTap1');await page.click('#syncTapAddBtn');
   const syncGridOk=await page.evaluate(()=>({
    stat0:el('syncStat0')?.value,
    cap0:el('syncCap0')?.value,
    row0:el('syncRows')?.value.trim(),
    overflow:el('p9Modal').scrollWidth-el('p9Modal').clientWidth
   }));
   check('找回进度 9 格直填面板与点按追加观测正常且无溢出',syncGridOk.stat0==='38'&&syncGridOk.cap0==='62'&&syncGridOk.row0==='110000000'&&syncGridOk.overflow<=1,syncGridOk);
   await page.screenshot({path:path.join(out,'p29-sync-panel-390.png')});
   await page.evaluate(()=>closeP9Modal());

   check('无页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p29-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p28')){
   await page.setViewportSize({width:390,height:844});
   // 1. P28-01: Unsolved profile Home 5-step onboarding stepper + unique seed -> direct Workbench jump
   await page.evaluate(async()=>{
    const f=fresh(true);f.unitKey='U004';
    f.solved={total:1,scanned:2147483648,complete:true,samples:[{start:766043,current:1266728945}]};
    archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[f]});
    s=archive.files[0];await save('P28引导测试');go(4)
   });
   const obInfo=await page.evaluate(()=>({
    steps:document.querySelectorAll('#onboardStepper .obStep').length,
    curText:document.querySelector('#onboardStepper .obStep.cur')?.innerText||'',
    nextVisible:el('nextButton').getBoundingClientRect().bottom<=innerHeight,
    overflow:document.documentElement.scrollWidth-innerWidth
   }));
   check('首页未定种 5 步可视化进度条渲染且不遮挡主按钮',obInfo.steps===5&&obInfo.curText.includes('反解')&&obInfo.nextVisible&&obInfo.overflow<=0,obInfo);
   await page.screenshot({path:path.join(out,'p28-onboard-light-390.png'),fullPage:true});

   // Confirm unique seed directly to Workbench via #position-end-ws
   await page.click('#nextButton');
   await page.waitForSelector('#position-end-ws:not([hidden])');
   await page.click('#position-end-ws');
   await page.waitForSelector('#wsForm');
   check('确认唯一种子后可一键直达培养工作台',await page.evaluate(()=>tab===12&&s.seed===1266728945&&s.verified),true);

   // 2. P28-02: Offline <canvas> Share Card PNG & Text Summary (0 network requests)
   await page.evaluate(async()=>{
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[],confirmed:[9]};
    s.limits={stats:[28,16,10,16,14,12,10,11,12],caps:[44,36,30,36,34,30,28,30,32],minimums:zero(),stock:[6,2,1,0],tier:0};
    await save('P28工作台');go(12);
    el('wsEnd').value='25';
    await runWorkshop();
   });
   await page.waitForSelector('#wsShareCardBtn');
   const beforeShare=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('#wsShareCardBtn');
   await page.waitForSelector('#shareCardPreview');
   const shareInfo=await page.evaluate(()=>{
    const img=el('shareCardPreview');
    return {
     isPng:img.src.startsWith('data:image/png;base64,'),
     len:img.src.length,
     summary:el('shareTextOut')?.value||'',
     modalOverflow:el('p9Modal').scrollWidth-el('p9Modal').clientWidth
    };
   });
   check('纯离线 Canvas 生成战报 PNG 与文本摘要且无溢出',shareInfo.isPng&&shareInfo.len>5000&&shareInfo.summary.includes('【纹章助手战报】')&&shareInfo.modalOverflow<=1,shareInfo.len);
   await page.screenshot({path:path.join(out,'p28-share-light-390.png')});
   await page.evaluate(()=>closeP9Modal());
   check('生成战报与复制摘要零改写档案',beforeShare===await page.evaluate(()=>JSON.stringify(archive)),true);

   // 3. P28-03: Team top summary strip + next-action countdown + shared-stock shortage warning (12 members)
   await page.evaluate(async()=>{
    await resetCase();
    const br=currentBranch();
    br.inventory={mode:'shared',stock:[1,1,0,0],elephant:0,confirmedAt:nowText()};
    br.ledger[0].after=invPair(br.inventory);
    const list=[s];
    for(let i=1;i<12;i++){
     const m={...fresh(false),id:uid('p'),runId:br.runId,branchId:br.id,unit:i%64,unitKey:catalog.units[i%64].portrait,
      nick:'队员'+(i+1),seed:i<8?1266728945+i:null,verified:i<6,tickets:4,limits:{stats:null,caps:null,minimums:zero(),stock:[1,1,0,0],tier:0}};
     if(i===1)m.goal={kind:'max',parts:[1,1,1],required:[],minimum:0,index:0,waits:[3,0,0],limited:false};
     if(i===2)m.limits.tier=1; // The second route has separate intermediate stock.
     if(i===2)m.goal={kind:'max',parts:[1,1,1],required:[],minimum:0,index:0,waits:[0,1,0],limited:false};
     list.push(m);
    }
    archive.files=list;archive.index=0;archive.activeProfileId=list[0].id;s=list[0];
    await save('P28队伍12人');go(3);
   });
   const team28=await page.evaluate(()=>({
    summaryText:el('teamSummaryBar')?.innerText||'',
    cards:document.querySelectorAll('.team .member').length,
    hasWarn:!!document.querySelector('.team .p9Tag.warn'),
    hasOk:!!document.querySelector('.team .p9Tag.ok'),
    hasCountdown:document.body.innerText.includes('本级需考 3 次')&&document.body.innerText.includes('距下次考 1 级'),
    overflow390:document.documentElement.scrollWidth-innerWidth
   }));
   check('12 人队伍顶汇总条、下次考倒计时与共享缺证预警正常',team28.cards===12&&team28.hasWarn&&team28.hasOk&&team28.hasCountdown&&team28.summaryText.includes('缺证预警')&&team28.overflow390<=0,team28);
   await page.screenshot({path:path.join(out,'p28-team-light-390.png'),fullPage:true});

   // Responsive 320 / 820 + dark mode verification
   await page.setViewportSize({width:320,height:568});
   const ov320=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   await page.screenshot({path:path.join(out,'p28-team-light-320.png'),fullPage:true});
   await page.evaluate(()=>{prefs.theme='dark';applyTheme()});
   await page.setViewportSize({width:390,height:844});
   await page.screenshot({path:path.join(out,'p28-team-dark-390.png'),fullPage:true});
   await page.setViewportSize({width:820,height:640});
   const ov820=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   await page.screenshot({path:path.join(out,'p28-team-dark-820.png'),fullPage:true});
   await page.evaluate(()=>{prefs.theme='light';applyTheme()});
   check('P28 320/820 浅深色零横向溢出',ov320<=0&&ov820<=0,{ov320,ov820});
   check('无页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p28-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p27')){
   await page.setViewportSize({width:390,height:844});
   await page.evaluate(async()=>{
    await resetCase();s.floor=2;
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[],confirmed:[9]};
    s.limits={stats:[28,16,10,16,14,12,10,11,12],caps:[44,36,30,36,34,30,28,30,32],minimums:zero(),stock:[6,3,2,0],tier:0};
    const b=currentBranch();b.inventory.stock=[6,3,2,0];b.ledger[0].after=invPair(b.inventory);
    await save('P27初始化');go(11)
   });
   // 1. P27-02: Staged timeline with graduation Targets + Hard lock + AllowExtraExam
   await page.evaluate(async()=>{
    el('tlEnd').value='32';
    addTimelinePoint();
    el('tlLevel0').value='23';el('tlFame0').value='8';el('tlSupply0_2').value='1';
    document.querySelector('[data-tjob="30"]').click();
    el('tlAdvOpts').open=true;
    el('tlExtraExam').checked=true;
    el('tlExtraTier').value='0';
    el('tlTarget1').value='24';el('tlHard1').checked=true;
    el('tlTarget3').value='24';
    await runTimeline(true);
   });
   const tlP27=await page.evaluate(()=>({
    saved:!!s.timeline?.allowExtraExam&&s.timeline?.targets?.[1]===24&&s.timeline?.hard?.includes(1),
    exams:tlSession?.report?.exams||0,
    qualCount:tlSession?.report?.rows?.filter(r=>r.threshold!=null).length||0,
    hasViz:!!document.querySelector('#tlResult #wsVizCard .radarSvg'),
    width:document.documentElement.scrollWidth<=innerWidth
   }));
   check('分阶段毕业目标/必达硬条件/主动刷种子考试计算并持久化',tlP27.saved&&tlP27.hasViz&&tlP27.width,tlP27);

   // 2. P27-03: Multi-exam joint probability tree risk analysis (read-only)
   const snapBefore=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('#tlRiskBox summary');
   await page.fill('#riskRate','75');
   await page.click('#runRiskEvalBtn');
   await page.waitForSelector('#riskEvalOut .riskKpiGrid');
   const risk27=await page.evaluate(()=>({
    kpis:el('riskEvalOut').querySelectorAll('.riskKpiGrid .vizKpi').length,
    rows:el('riskEvalOut').querySelectorAll('tbody tr').length,
    text:el('riskEvalOut').innerText,
    width:document.documentElement.scrollWidth<=innerWidth
   }));
   check('多场考试联合风险树输出全通率/EV/期望证耗/90%缓冲证且无溢出',
    risk27.kpis===4&&risk27.rows>=5&&risk27.text.includes('一次全通率')&&risk27.text.includes('建议缓冲证(90%)')&&risk27.width,risk27);
   check('联合风险树零改写档案',snapBefore===await page.evaluate(()=>JSON.stringify(archive)),true);
   await page.screenshot({path:path.join(out,'p27-risk-390.png'),fullPage:true});

   // 3. P27-04: Atlas 120ms debounce search
   await page.evaluate(()=>openAtlas());
   await page.waitForSelector('#atlasJobs');
   await page.click('#atlasJobs');
   await page.fill('#atlasQuery','驭龙');
   await page.waitForTimeout(220);
   const atlasRes=await page.evaluate(()=>({
    count:el('atlasList').querySelectorAll('.atlasRow').length,
    text:el('atlasList').innerText
   }));
   check('职业图鉴 120ms 防抖检索正常过滤',atlasRes.count>0&&atlasRes.count<10&&atlasRes.text.includes('驭龙'),atlasRes.count);
   await page.evaluate(()=>closeP9Modal());

   // 4. Narrow 320px + Workbench staged target/extra-exam check
   await page.setViewportSize({width:320,height:568});
   await page.evaluate(()=>{go(12);setWsGoal('staged')});
   await page.waitForSelector('#wsForm');
   await page.evaluate(()=>{el('wsAdvancedFold').open=true});
   const ws27=await page.evaluate(()=>({
    hasExtra:!!el('wsExtraExam'),
    hasStTarget:!!el('wsStT1'),
    width:document.documentElement.scrollWidth<=innerWidth
   }));
   check('320px 工作台分阶段目标与刷种子控件无溢出',ws27.hasExtra&&ws27.hasStTarget&&ws27.width,ws27);
   await page.screenshot({path:path.join(out,'p27-ws-320.png'),fullPage:true});
   check('无页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p27-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p26')){
   await page.setViewportSize({width:390,height:844});
   await page.evaluate(async()=>{
    await resetCase();s.floor=2;
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[]};
    s.limits={stats:[28,16,10,16,14,12,10,11,12],caps:[44,36,30,36,34,30,28,30,32],minimums:zero(),stock:[8,2,2,0],tier:0};
    const b=currentBranch();b.inventory.stock=[8,2,2,0];b.ledger[0].after=invPair(b.inventory);
    await save('P26初始化');go(11)
   });
   // 1. Verify nav DOM node reuse across tab switches (WebView render optimization)
   const navReuse=await page.evaluate(()=>{
    const firstBtn=el('nav').children[0];
    go(2);go(12);go(11);
    return el('nav').children[0]===firstBtn;
   });
   check('底部导航 DOM 复用不重复重建 SVG',navReuse,navReuse);

   // 2. Run staged timeline with supply & 2 advanced seals
   await page.evaluate(async()=>{
    el('tlEnd').value='40';addTimelinePoint();
    el('tlLevel0').value='23';el('tlFame0').value='8';el('tlSupply0_2').value='1';
    document.querySelector('[data-tjob="30"]').click();
    await runTimeline(true);
   });
   const beforeP26=await page.evaluate(()=>JSON.stringify(archive));

   // 3. Test Risk-Adjusted EV Analysis (0-exam vs Pass vs 1-Fail vs 2-Fail)
   await page.click('#tlRiskBox summary');
   await page.fill('#riskRate','75');
   await page.click('#runRiskEvalBtn');
   await page.waitForSelector('#riskEvalOut table');
   const riskInfo=await page.evaluate(()=>({
    text:el('riskEvalOut').innerText,
    rows:el('riskEvalOut').querySelectorAll('tbody tr').length,
    width:document.documentElement.scrollWidth<=innerWidth
   }));
   check('考试合格率风险收益评估输出完整且无溢出',riskInfo.rows===5&&riskInfo.text.includes('0 考稳健路线')&&riskInfo.text.includes('期望得分（75% 合格）')&&riskInfo.width,riskInfo.rows);
   await page.screenshot({path:path.join(out,'p26-risk-390.png'),fullPage:true});

   // 4. Test Consecutive Exam Failure Fallback (1 / 2 / 3 consecutive failures)
   await page.click('[data-fail]');await page.waitForSelector('#tlFailure .tlDiff');
   const f1Text=await page.innerText('#tlFailure');
   await page.click('[data-fail-n="2"]');await page.waitForFunction(()=>el('tlFailure').innerText.includes('连续未通过 2 次'));
   const f2Text=await page.innerText('#tlFailure');
   await page.click('[data-fail-n="3"]');await page.waitForFunction(()=>el('tlFailure').innerText.includes('连续未通过 3 次')||el('tlFailure').innerText.includes('不足'));
   const f3Text=await page.innerText('#tlFailure');
   check('连续 1/2/3 次考试失败预案切换正常',f1Text.includes('连续未通过 1 次')&&f2Text.includes('连续未通过 2 次')&&(f3Text.includes('连续未通过 3 次')||f3Text.includes('不足')),true);
   await page.evaluate(()=>closeP9Modal());

   // 5. Verify strict read-only isolation
   check('风险分析与连续失败预演零改写档案',beforeP26===await page.evaluate(()=>JSON.stringify(archive)),true);

   // 6. Verify cancel buttons cleanly restore UI
   const cancelOk=await page.evaluate(()=>{
    go(12);cancelWorkshop();
    const ok1=el('wsStatus').textContent.includes('已取消')&&!el('wsRunBtn').disabled;
    go(11);cancelTimeline();
    const ok2=el('tlNote').textContent.includes('已取消')&&!el('tlRun').disabled;
    return ok1&&ok2;
   });
   check('长计算取消入口恢复状态',cancelOk,cancelOk);
   check('无页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p26-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p25')){
   await page.setViewportSize({width:390,height:844});
   await page.evaluate(async()=>{
    await resetCase();s.floor=2;
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[]};
    s.limits={stats:[28,16,10,16,14,12,10,11,12],caps:[42,35,30,36,34,30,28,30,32],minimums:zero(),stock:[8,2,1,0],tier:0};
    const b=currentBranch();b.inventory.stock=[8,2,1,0];b.ledger[0].after=invPair(b.inventory);
    await save('P25初始化');go(2)
   });
   await page.click('#morePlan');await page.waitForSelector('#openWizard');
   check('统一规划入口工具栏无堆叠溢出',await page.evaluate(()=>!!el('openWizard')&&!!el('openFree')&&!!el('openTimeline')&&!!el('openAtlas')&&document.documentElement.scrollWidth<=innerWidth),true);
   await page.click('#openWizard');await page.waitForSelector('#wsForm');
   check('快速模式默认折叠高级配置',await page.evaluate(()=>el('wsQuickBtn').getAttribute('aria-pressed')==='true'&&!el('wsAdvancedFold').open),true);
   await page.click('#wsAdvBtn');await page.waitForSelector('.wsStepper');
   check('高级向导 8 步切换正常',await page.evaluate(()=>document.querySelectorAll('.wsStepChip').length===8),true);
   await page.screenshot({path:path.join(out,'p25-wizard-390.png'),fullPage:true});
   await page.click('#wsQuickBtn');await page.waitForSelector('[data-ws-goal="staged"]');
   await page.click('[data-ws-goal="staged"]');
   await page.click('[data-ws-preset="phys"]');
   await page.evaluate(()=>{
    el('wsEnd').value='40';
    el('wsAdvancedFold').open=true;
    addWsPoint();
    el('wsPtLv0').value='23';el('wsPtFame0').value='8';el('wsPtSup0_2').value='1';
    document.querySelector('[data-wsjob="30"]').click();
    addWsPoint();
    el('wsPtLv1').value='35';el('wsPtStage1').value='3';
   });
   const baselineLedger=await page.evaluate(()=>({seed:s.seed,done:s.done.length,jobs:s.kit.jobs.slice(),stock:currentBranch().inventory.stock.slice(),ledger:currentBranch().ledger.length}));
   await page.click('#wsRunBtn');await page.waitForSelector('#wsVizCard .radarSvg');
   const vizInfo=await page.evaluate(()=>({
    svg:!!document.querySelector('#wsVizCard svg.radarSvg'),
    axes:document.querySelectorAll('#wsVizCard .radarLabel').length,
    groups:document.querySelectorAll('#wsOutput details.tlGroup').length,
    steps:document.querySelectorAll('#wsOutput .tlStep').length,
    nextBanner:!!document.querySelector('#wsOutput .tlNextBanner'),
    hasCap:!!document.querySelector('#wsVizCard .capAlert')||!!document.querySelector('#wsVizCard .vizCap')
   }));
   check('离线 SVG 雷达图与可折叠时间轴渲染',vizInfo.svg&&vizInfo.axes===9&&vizInfo.groups>=2&&vizInfo.steps===26&&vizInfo.nextBanner,vizInfo);
   await page.click('#wsCollapseBtn');
   check('一键展开折叠连续职业段',await page.evaluate(()=>[...document.querySelectorAll('#wsOutput details.tlGroup')].every(d=>d.open)),true);
   // Save Plan A
   await page.click('#wsSavePlanBtn');await page.waitForSelector('#spNameInput');
   await page.fill('#spNameInput','物理驭龙方案');await page.click('#spConfirmSave');
   await page.waitForFunction(()=>!savingAction&&savedPlansOf().length===1);
   // Switch to Balanced preset, re-run, Save Plan B
   await page.click('[data-ws-preset="bal"]');
   await page.click('#wsRunBtn');await page.waitForSelector('#wsVizCard .radarSvg');
   await page.click('#wsSavePlanBtn');await page.waitForSelector('#spNameInput');
   await page.fill('#spNameInput','均衡发展方案');await page.click('#spConfirmSave');
   await page.waitForFunction(()=>!savingAction&&savedPlansOf().length===2);
   // Duplicate Plan A and rename Plan B
   const planIds=await page.evaluate(()=>savedPlansOf().map(p=>p.id));
   await page.evaluate(id=>duplicateSavedPlan(id),planIds[0]);
   await page.waitForFunction(()=>!savingAction&&savedPlansOf().length===3);
   await page.evaluate(id=>renameSavedPlan(id),planIds[1]);await page.waitForSelector('#spRenameInput');
   await page.fill('#spRenameInput','均衡精修版');await page.click('#spConfirmRename');
   await page.waitForFunction(()=>!savingAction&&savedPlansOf()[1].name==='均衡精修版');
   // Side-by-side compare 2 plans
   await page.evaluate(ids=>{togglePlanCompare(ids[0]);togglePlanCompare(ids[1])},planIds);
   await page.waitForSelector('#wsPlanCompare .radarSvg');
   const cmpOk=await page.evaluate(()=>document.querySelectorAll('#wsPlanCompare .radarSvg polygon:not(.radarGrid)').length===2&&document.querySelectorAll('#wsPlanCompare tbody tr').length===13);
   check('多套方案保存、复制、改名与横向雷达对比',cmpOk,cmpOk);
   // Switch direction & restore original plan
   await page.evaluate(id=>loadSavedPlan(id),planIds[0]);
   await page.waitForSelector('#wsRestoreOrig');
   await page.click('#wsRestoreOrig');
   check('切换培养方向并恢复原方案',await page.evaluate(()=>!el('wsRestoreOrig')&&wsState.activePlanId===null),true);
   // Delete duplicate plan
   const dupId=await page.evaluate(()=>savedPlansOf()[2].id);
   await page.evaluate(id=>deleteSavedPlan(id),dupId);await page.waitForSelector('#yes');await page.click('#yes');
   await page.waitForFunction(()=>!savingAction&&savedPlansOf().length===2);
   // Strict isolation check
   const afterLedger=await page.evaluate(()=>({seed:s.seed,done:s.done.length,jobs:s.kit.jobs.slice(),stock:currentBranch().inventory.stock.slice(),ledger:currentBranch().ledger.length}));
   check('试算与多方案操作零污染真实档案与账本',JSON.stringify(baselineLedger)===JSON.stringify(afterLedger),afterLedger);
   // Persistence across reload + legacy compatibility + tamper rejection
   await page.reload();await page.waitForSelector('#nextButton');
   await page.evaluate(()=>go(12));await page.waitForSelector('#wsPlansCard');
   const persisted=await page.evaluate(()=>{
    const names=savedPlansOf().map(p=>p.name);
    const legacy=archiveCopy(archive);delete legacy.files[0].savedPlans;
    const legacyOk=!!validateArchive(legacy);
    const bad=archiveCopy(archive);bad.files[0].savedPlans[0].mode='bogus';
    let rejected=false;try{validateArchive(bad)}catch{rejected=true}
    return {names,legacyOk,rejected};
   });
   check('重启保留方案与旧档兼容、异常拦截',persisted.names.length===2&&persisted.names[1]==='均衡精修版'&&persisted.legacyOk&&persisted.rejected,persisted);
   // Re-run and capture responsive Light & Dark screenshots at 320, 390, 820 (tablet)
   await page.click('#wsRunBtn');await page.waitForSelector('#wsVizCard .radarSvg');
   await page.evaluate(()=>{const ids=savedPlansOf().map(p=>p.id);wsState.compareIds=[ids[0],ids[1]];render()});
   await page.waitForSelector('#wsPlanCompare .radarSvg');
   for(const [theme,w,h,tag] of [
    ['light',320,690,'p25-light-320'],
    ['light',390,844,'p25-light-390'],
    ['dark',390,844,'p25-dark-390'],
    ['light',820,900,'p25-light-820'],
    ['dark',820,900,'p25-dark-820']
   ]){
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(t=>{prefs.theme=t;applyTheme()},theme);
    const ov=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    check('布局适配 '+tag,ov<=1,{width:w,overflow:ov});
    await page.screenshot({path:path.join(out,tag+'.png'),fullPage:true});
   }
   check('无页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p25-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p24')){
   await page.setViewportSize({width:320,height:690});
   const setupPlan=async()=>{
    await page.evaluate(async()=>{
     await resetCase();s.floor=2;
     s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[]};
     await save();go(11);el('tlEnd').value=40;addTimelinePoint();el('tlLevel0').value=23;el('tlFame0').value=8;
     document.querySelector('[data-tjob="30"]').click();
     addTimelinePoint();el('tlLevel1').value=35;el('tlStage1').value=3;
     await runTimeline(false)
    })
   };
   await setupPlan();
   check('零高阶库存',await page.evaluate(()=>tlSession?.report.exams===0),true);
   await page.evaluate(async()=>{el('tlSupply0_2').value=1;await runTimeline(true)});
   const supplies=await page.evaluate(()=>({first:tlSession.report.rows.findIndex(r=>r.threshold!=null),stock:currentBranch().inventory.stock,save:s.timeline.points[0].supply}));
   check('到期生效的补给不入账',supplies.first>=9&&!supplies.stock[2]&&supplies.save[2]===1,supplies);
   const old=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('[data-fail]');await page.waitForSelector('#tlFailure .tlDiff');
   const alt=await page.evaluate(()=>({text:el('tlFailure').innerText.slice(0,190),width:el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1,exams:el('tlFailure').innerText.includes('资格考试 0 次'),jumps:el('tlFailure').querySelectorAll('[data-fail]').length}));
   check('失败后重算、差异及窄屏',alt.width&&alt.exams&&!alt.jumps,alt);
   check('失败预演不写档',old===await page.evaluate(()=>JSON.stringify(archive)),true);
   await page.screenshot({path:path.join(out,'p24-failure.png')});
   await page.reload();await page.waitForSelector('#nextButton');await page.evaluate(()=>go(11));
   check('重启保留补给与基准',await page.evaluate(()=>+el('tlSupply0_2').value===1&&s.timeline.reference.final.length===9),true);
   const exam=async pass=>page.evaluate(async passed=>{
    currentBranch().inventory.stock[1]=1;s.limits.minimums[1]=16;await save();go(7);rigMode(true);
    el('testJob').value=9;examRules();el('chance7').value=passed?100:1;el('eligible7').checked=true;
    await reviewExam();await finishExam(passed);
    return {tab,msg:el('tlNote')?.textContent,stats:s.limits.stats,stock:currentBranch().inventory.stock[1],count:s.done.length,job:s.kit.jobs.includes(9),diff:!!document.querySelector('.tlDiff'),seed:tlSession?.basis.seed===s.seed,unspent:currentBranch().inventory.stock[2]}
   },pass);
   const fail=await exam(false);
   check('真实失败只扣一次并自动重算',fail.tab===11&&fail.diff&&fail.count===1&&!fail.job&&fail.stock===0&&fail.stats[1]===10&&fail.seed&&fail.unspent===0,fail);
   await setupPlan();await page.evaluate(()=>runTimeline(true));
   const pass=await exam(true);
   check('通过考试使用补正后面板',pass.tab===11&&pass.diff&&pass.count===1&&pass.job&&pass.stock===0&&pass.stats[1]===16&&pass.seed,pass);
   await page.click('#tlNote button');await page.waitForFunction(()=>!savingAction&&!s.done.length);
   check('撤回考试还原资格、库存和补正前面板',await page.evaluate(()=>!s.kit.jobs.includes(9)&&s.limits.stats[1]===10&&currentBranch().inventory.stock[1]===1&&s.seed===1266728945),true);
   await setupPlan();await page.evaluate(async()=>{s.floor=0;await save();await runTimeline(true)});
   await page.click('#tlFix');
   for(const i of [1,5,8])await page.locator('#fixStats button').nth(i).click();
   await page.waitForSelector('#sync');await page.click('#sync');await page.waitForFunction(()=>s.done.length===1&&!!el('tlNote')?.textContent.includes('已同步'));
   const synced=await page.evaluate(()=>({lvl:lv(),skips:s.done[0].skips,stock:currentBranch().inventory.stock[0],diff:!!document.querySelector('.tlDiff')}));
   check('自动定位漏记考试并确认后重算',synced.lvl===15&&synced.skips===1&&synced.stock===7&&synced.diff,synced);
   const ambiguous=await page.evaluate(async()=>{
    s.limits.caps=s.limits.stats.slice();openFix();await findFix();const state={msg:el('matches').textContent,blocked:!el('sync')};el('fix').close();return state
   });
   check('多个可能位置禁止误同步',ambiguous.blocked&&ambiguous.msg.includes('可能'),ambiguous);
   const multi=await page.evaluate(async()=>{
    const source=archiveCopy(archive);
    delete source.files[0].timeline.reference;
    for(const m of source.files[0].timeline.points)delete m.supply;
    const legacy=!!validateArchive(source).files[0].timeline;
    await resetCase();
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:8,route:1,elephant:0,minimum:0,required:[],confirmed:[9]};
    s.tickets=5;
    currentBranch().inventory.stock=[0,1,0,0];
    await save();go(11);
    el('tlEnd').value=40;
    addTimelinePoint();el('tlLevel0').value=20;el('tlFame0').value=10;
    for(const n of [19,29,30])document.querySelector('[data-tjob="'+n+'"]').click();
    el('tlSupply0_2').value=2;await runTimeline(true);
    const q=tlSession;
    let seen=0,ok=true;
    q.report.rows.forEach((r,i)=>{
     if(r.threshold==null)return;
     seen++;
     const {basis,points}=failureInput(q,i);
     ok&&=basis.tickets===5-seen&&basis.seed===r.step.seed&&basis.kit.jobs.length===seen&&!basis.kit.jobs.includes(r.config.job)
       &&total(basis.limits.stock)===(i>=6?3:1)-seen&&points.length===(i>=6?0:1)
    });
    const trial=await rpc('timeline',{basis:{...q.basis,tickets:0},points:q.points,end:q.end,unlimited:false});
    return {legacy,ok,seen,noBudget:trial.exams}
   });
   check('多场预演仅扣已用证、未到期补给不提前使用',multi.ok&&multi.seen>=2&&multi.noBudget===0,multi);
   check('旧版节点可读取',multi.legacy,true);
   check('异常补给拒绝导入',await page.evaluate(()=>{const a=archiveCopy(archive);a.files[0].timeline.points[0].supply=[-1,0,0,0,0];try{validateArchive(a);return false}catch{return true}}),true);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p24-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p23')){
   await page.setViewportSize({width:320,height:690});
   await page.evaluate(async()=>{
    await resetCase();s.floor=2;
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[]};
    await save();go(2)
   });
   await page.click('#morePlan');await page.click('#openTimeline');
   await page.fill('#tlEnd','40');await page.click('#tlAdd');
   await page.fill('#tlLevel0','23');await page.fill('#tlFame0','8');
   await page.evaluate(()=>document.querySelector('[data-tjob="30"]').click());
   await page.click('#tlAdd');await page.fill('#tlLevel1','35');await page.selectOption('#tlStage1','3');
   await page.selectOption('#tlBudget','1');
   const before=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('#tlRun');await page.waitForFunction(()=>!el('tlRun').disabled);
   const ui=await page.evaluate(()=>({msg:el('tlNote').innerText,rows:document.querySelectorAll('.tlStep').length,stages:Array.from(document.querySelectorAll('.tlPhase'),x=>x.innerText),width:document.documentElement.scrollWidth}));
   check('逐级路线与第三部保底',ui.rows===26&&ui.stages[2].includes('无保底')&&ui.stages[0].includes('保底两项'),ui);
   check('窄屏与只读试算',ui.width<=320&&before===await page.evaluate(()=>JSON.stringify(archive)),ui.width);
   await page.screenshot({path:path.join(out,'p23-output.png')});
   await page.locator('.tlJump').first().click();
   check('关键操作跳转',await page.evaluate(()=>document.querySelector('.tlJump').innerText.includes('考试')),true);
   await page.click('#tlSave');await page.waitForFunction(()=>!el('tlSave').disabled);
   await page.reload();await page.waitForSelector('#nextButton');await page.evaluate(()=>go(11));
   check('重启恢复节点',await page.evaluate(()=>el('tlLevel0')?.value==='23'&&el('tlStage1')?.value==='3'&&document.querySelector('[data-tjob="30"]').checked&&s.kit.fame===6&&s.kit.stage===1&&s.kit.jobs.length===1),true);
   const audit=await page.evaluate(async()=>{
    const basis=outfitInput(atlasKit(draftKit()));
    const calc=(patch={})=>rpc('timeline',{basis,...s.timeline,...patch});
    const r=await calc(),zeroStock=await calc({unlimited:false});
    const stream=await rpc('plan',{seed:s.seed,rates:current(s).rates,levels:40,tickets:0,weights:s.weights,floor:2});
    const stock=structuredClone(basis);stock.limits.stock[2]=1;
    const one=await calc({basis:stock,unlimited:false});
    const test=structuredClone(stock);test.kit.confirmed=catalog.jobs.map((_,i)=>i);
    const long=await calc({basis:test,end:99});
    let exams=0,ok=true,newJobs=new Set([6]);
    for(const [i,row] of r.rows.entries()){
     if(row.threshold!=null){
      ok&&=row.examSeed===stream.route.steps[i+exams].seed&&!newJobs.has(row.config.job)&&i>=9;
      newJobs.add(row.config.job);exams++
     }
     ok&&=newJobs.has(row.config.job)&&row.step.seed===stream.route.steps[i+exams].seed
    }
    let rejected=0;
    for(const points of [[{level:13,stage:1,fame:8,jobs:[]}],[{level:17,stage:1,fame:5,jobs:[]}],s.timeline.points.slice().reverse()]){
     try{await calc({points})}catch{rejected++}
    }
    const capped=structuredClone(stock);capped.limits.caps=capped.limits.stats.slice();capped.limits.minimums=zero();
    const cap=await calc({basis:capped});
    return {exams,ok,distinct:newJobs.size,rejected,phases:r.phases,zeroStock:zeroStock.exams,one:one.exams,identical:r.score===one.score,cap:cap.score,long:long.rows.length,limited:long.limited}
   });
   check('跨节点资格考试只扣一次且种子连续',audit.ok&&audit.exams===1&&audit.distinct===2,audit);
   check('名声门槛与库存',audit.zeroStock===0&&audit.one===1&&audit.identical&&!audit.phases[0].jobs.includes(30)&&audit.phases[1].jobs.includes(30),audit);
   check('封顶与非法节点',audit.cap===0&&audit.rejected===3,audit);
   const brute=await page.evaluate(async()=>{
    const basis=outfitInput(atlasKit(draftKit())),rates=[basis.current.rates,await rpc('setup',{unit:s.unit,job:30,animal:'',bond:0,bonus:0})];
    const errors=[];
    for(let n=0;n<12;n++){
     basis.seed=1266728945+n;
     const points=[{level:15,stage:1,fame:8,jobs:[catalog.jobs[30].code]},{level:17,stage:3,fame:8,jobs:[]}];
     const actual=await rpc('timeline',{basis,end:20,points,unlimited:true});
     const streams=[];
     for(const floor of [2,0])for(const rate of rates){
      const route=await rpc('plan',{seed:basis.seed,rates:rate,levels:7,tickets:0,weights:s.weights,floor});
      streams.push(route.route.steps.map(st=>st.gains.reduce((v,g,i)=>v+g*s.weights[i],0)))
     }
     const options=[];
     for(let path=0;path<32;path++){
      let last=0,exams=0,score=0,changes=0;
      for(let l=0;l<6;l++){
       const job=l?path>>(l-1)&1:0;
       if(job)exams=1;
       if(job!==last)changes++;
       last=job;score+=streams[(l<3?0:2)+job][l+exams]
      }
      options.push({score,changes,exams})
     }
     const best=options.sort((a,b)=>b.score-a.score||a.exams-b.exams||a.changes-b.changes)[0];
     if(actual.score!==best.score||actual.changes!==best.changes||actual.exams!==best.exams)errors.push({n,best,actual:actual.score})
    }
    return errors
   });
   check('12 个起点各 32 条路径独立穷举，含两次条件变化',!brute.length,brute);
   check('长线到99级标注截断',audit.long===85&&audit.limited,true);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p23-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p22')){
   await page.setViewportSize({width:320,height:640});
   await page.evaluate(async()=>{
    await resetCase(2);
    for(const f of archive.files)f.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:8,route:1,elephant:0,minimum:0,required:[]};
    await save();go(7);el('fame').value=9
   });
   const pool=()=>page.evaluate(async()=>{
    const results=[];
    for(const f of archive.files){
     const rep=await rpc('plan',buildPlanRpc(f,{levels:2,tickets:0,weights:f.weights,limits:null,swaps:2,swapMode:'all'}));
     results.push(rep.pool.map(c=>catalog.jobs[c.job].name))
    }
    return results
   });
   const toggle=key=>page.locator('[data-quest="'+key+'"]').click();
   const open=async r=>{if(!await page.locator('#openAtlas').isVisible())await page.click('#morePlan');await page.click('#openAtlas');await page.selectOption('#atlasRoute',String(r))};
   const save=async()=>{await page.click('#atlasSave');await page.waitForSelector('#p9Modal',{state:'hidden'})};
   await open(0);
   check('职业任务引用完整',await page.evaluate(()=>catalog.quests.length===17&&catalog.quests.every(q=>q.jobs.every(id=>catalog.jobs.some(j=>j.code===id&&j.gate)))),true);
   await page.screenshot({path:path.join(out,'p22-atlas.png')});
   await toggle('supply14');
   check('战备累计',await page.evaluate(()=>atlas.log.size===3),true);
   await toggle('supply8');await toggle('goods4');
   await page.click('#atlasJobs');
   check('图鉴全职业与窄屏',await page.evaluate(()=>document.querySelectorAll('#atlasList .atlasRow').length===59&&el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1),true);
   await page.fill('#atlasQuery','游唱诗人');
   check('搜索与解锁说明',(await page.innerText('#atlasList')).includes('任务已解锁'),await page.innerText('#atlasList'));
   await save();
   check('保留配装草稿',await page.evaluate(()=>el('fame').value==='9'&&s.kit.fame===8&&currentBranch().inventory.stock[0]===8&&s.kit.jobs.length===1),true);
   const both=await pool();
   check('一任务两职业与跨角色共享',both.every(names=>names.length===3&&names.includes('游侠')&&names.includes('游唱诗人')),both);
   await open(4);await page.click('#atlasJobs');await page.fill('#atlasQuery','游侠');
   await page.locator('#atlasList [data-skip]').click();await save();
   await page.reload();await page.waitForSelector('#nextButton');
   const after=await pool();
   check('个人排除和重启',after[0].length===2&&!after[0].includes('游侠')&&after[1].length===3,after);
   await page.evaluate(async()=>{go(10);el('freeLevels').value=1;await runFree()});
   check('无限制规划复用图鉴',await page.evaluate(()=>freeSession.best.rows[0].options===2),await page.innerText('#freeResult').then(x=>x.slice(0,100)));
   await page.evaluate(()=>{s.trial=true;go(2)});
   await open(4);await toggle('goods4');await save();
   const trial=await pool();
   await open(1);await toggle('kai7');
   db.exec("CREATE TRIGGER fail_atlas BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'save failed'); END");
   await page.click('#atlasSave');await page.waitForFunction(()=>el('atlasError').textContent.length>0);
   check('保存失败不污染旧档、保留勾选',await page.evaluate(()=>!atlasLog(s).length&&atlas.log.has('kai7')&&!el('atlasSave').disabled),true);
   db.exec('DROP TRIGGER fail_atlas');await save();
   check('重试后仅当前试算档获得神鸵兵',await pool().then(r=>r[0].includes('神鸵兵')&&!r[1].includes('神鸵兵')),true);
   const limits=await page.evaluate(async()=>{
    const copy=archiveCopy(archive),br=copy.branches[0];
    const cp=appendCheckpoint(copy,br,s.id,'图鉴进度');br.questLog=[];
    const jobs=async(stage,fame,route,quests)=>{
     const req=buildPlanRpc(s,{levels:2,tickets:0,weights:s.weights,limits:null,swaps:2,swapMode:'all'});
     req.kit={...req.kit,stage,fame,route,quests,excluded:[]};
     return (await rpc('plan',req)).pool.map(c=>catalog.jobs[c.job].name)
    };
    return {snapshot:cp.questLog,low:await jobs(1,7,1,['kai7']),local:await jobs(1,8,4,['goods4','dance']),late:await jobs(4,0,0,['mars']),early:await jobs(3,0,0,['mars'])}
   });
   check('任务不能跳过名声、舞者与救世篇区间',limits.low.length===1&&limits.local.length===1&&limits.late.includes('刀剑将领')&&limits.early.length===1,limits);
   check('检查点保存任务快照',limits.snapshot.includes('goods4'),true);
   check('撤销任务及试算档隔离',trial[0].length===1&&trial[1].length===3,trial);
   check('非法任务拒绝导入',await page.evaluate(()=>{const a=archiveCopy(archive);a.branches[0].questLog=['bogus'];try{validateArchive(a);return false}catch{return true}}),true);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p22-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;return
  }
  if(process.argv.includes('--p21')){
   await page.setViewportSize({width:320,height:650});
   const data=await page.evaluate(async()=>{
    await resetCase();go(2);
    el('wStyle').value=1;suggestWeights('w');el('wUse').click();
    const physical=+el('w1').value>+el('w2').value;
    openProgressSync();el('syncLevel').value=17;el('syncMin').value=0;el('syncMax').value=5;
    await findProgress();const many=el('syncMatches').innerText,blocked=!el('useSync');
    const cfg={...current(s),unit:s.unit};
    const rates=await rpc('setup',cfg);
    const stream=await rpc('plan',{seed:s.seed,rates,levels:10,tickets:0,weights:s.weights,floor:s.floor});
    const steps=stream.route.steps;
    el('syncRows').value=steps.slice(5,8).map(st=>st.gains.join('')).join('\n');
    el('syncKeep').value='0';await findProgress();const one=el('syncMatches').innerText,preview=syncDraft.result?.r.matches[0].seed;
    el('syncKeep').value=1;await findProgress();
    const narrow=document.documentElement.scrollWidth<=320;
    await useProgress();
    return {physical,many,blocked,one,preview,expected:steps[5].seed,narrow,kept:s.seed===steps[8].seed&&s.trial&&lv()===20,old:archive.files[0].seed===1266728945&&currentBranch().inventory.stock[0]===8}
   });
   check('多解禁止应用',data.blocked&&data.many.includes('匹配 6'),data);
   check('跨过三次升级两次考试及三次新观测',data.preview===data.expected&&data.kept&&data.old,data);
   check('培养建议与窄屏',data.physical&&data.narrow,data);
   await page.reload();await page.waitForSelector('#nextButton');
   check('续算独立保存',await page.evaluate(()=>s.trial&&lv()===20&&!s.verified),true);
   const pools=await page.evaluate(async()=>{
    await resetCase();go(7);
    el('stage').value=1;el('stage').dispatchEvent(new Event('change'));
    el('protagonist').value=2;el('protagonist').dispatchEvent(new Event('change'));
    el('fame').value=6;el('fame').dispatchEvent(new Event('input'));updateProgress();
    document.querySelector('[data-confirmed="9"]').click();await saveKit();
    async function pool(patch){
     Object.assign(s.kit,patch);
     const rep=await rpc('plan',buildPlanRpc(s,{levels:2,tickets:0,weights:s.weights,limits:null,swaps:2,swapMode:'all'}));
     return rep.pool.map(c=>c.job)
    }
    const low=await pool({}),all=catalog.jobs.map((_,i)=>i);
    const six=await pool({confirmed:all}),eight=await pool({fame:8}),shared=await pool({inherited:[30]}),kai=await pool({inherited:[],route:1});
    const special=['神鸵兵','驭龙兵','游唱诗人','卫士','游侠','锻造师','铁甲骑兵'];
    const byName=n=>catalog.jobs.findIndex(j=>j.name===n);
    const matrix=[];
    for(const stage of [1,2])for(const route of [1,2,3,4])for(const fame of [7,8,9,10]){
     const choices=await pool({stage,route,fame,inherited:[]});
     const actual=special.filter(n=>choices.includes(byName(n)));
     const wanted=fame<8?[]:special.filter((n,i)=>[[1],[1,3],[1,4],[2,3],[2,4],[2],[3]][i].includes(route)&&(![2,4].includes(i)||fame>=10));
     if(actual.join()!==wanted.join())matrix.push({stage,route,fame,actual,wanted})
    }
    const bard=byName('游唱诗人');
    const inherit8=(await pool({route:1,fame:8,inherited:[bard]})).includes(bard);
    const inherit7=(await pool({fame:7})).includes(bard);
    const draft={...s.kit,route:1,fame:8,inherited:[]};
    const reason=jobBlock(catalog.jobs[bard],draft);
    const dancer=catalog.jobs.findIndex(j=>j.certificate===5);
    s.unit=catalog.units.findIndex(u=>u.portrait==='U006');
    const other=await pool({jobs:[6,dancer],route:1,fame:10,inherited:[]}),leda=await pool({route:4}),unknown=await pool({jobs:[6],stage:0});
    return {matrix,inherit8,inherit7,reason,dance:!other.includes(dancer)&&leda.includes(dancer),dancer,unknown,low,six,eight,shared,kai,invalid:six.some(i=>[2,5].includes(catalog.jobs[i].certificate))}
   });
   check('一二部四条路线名声 7～10 共 32 组',!pools.matrix.length,pools.matrix);
   check('跨线解锁不绕过高阶报考名声',pools.inherit8&&!pools.inherit7&&pools.reason.includes('10'),pools.reason);
   check('舞者路线与未设篇章',pools.dance&&pools.unknown.length===1,pools);
   check('确认范围与名声限制',pools.low.includes(9)&&pools.low.length===2&&!pools.invalid,pools);
   check('主角路线与继承',pools.eight.includes(24)&&!pools.eight.includes(30)&&pools.shared.includes(30)&&pools.kai.includes(30)&&!pools.kai.includes(34),pools);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p21-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p20')){
   await page.evaluate(async()=>{
    await resetCase();s.seed=1266728945;s.verified=true;s.tickets=0;s.swaps=0;s.limits=null;
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:10,route:2,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,minimum:0,required:[]};
    await save();go(10);el('freeLevels').value=85
   });
   const before=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('#runFree');await page.waitForSelector('#freeMore');
   const summary=()=>page.evaluate(()=>({score:freeSession.best.score,work:freeSession.joint.work,slots:freeSession.joint.slots,
    proof:freeProof(freeSession,freeSession.best),points:freeSession.frontier.map(b=>[b.exams,b.score])}));
   const a=await summary();
   check('长路线首次提供零考试对照',a.points.length>=2&&a.points[0][0]===0,a.points);
   check('长路线得分与最低考试证明',a.proof.independent&&a.proof.cheapest&&a.proof.exact,a);
   await page.click('#freeMore');await page.waitForSelector('#freeChoices');
   const b=await summary();
   check('续算仅增加一段预算',b.work-a.work===90000&&b.slots>a.slots&&b.score>=a.score,b);
   await page.evaluate(async()=>{go(3);go(10);el('freeLevels').value=85;await runFree()});
   check('离开重进恢复断点',(await summary()).work===b.work&&await page.isVisible('#freeChoices'),await page.innerText('#freeStatus'));
   await page.click('#freeMore');await page.waitForSelector('#freeChoices');
   const c=await summary();
   check('第三段继续搜索',c.work===270000&&c.slots>b.slots&&c.score>=b.score,c);
   check('代表点互不支配',c.points.length>=2&&c.points.every(([n,v],i)=>!i||n>c.points[i-1][0]&&v>c.points[i-1][1]),c.points);
   await page.locator('.freeChoice').first().click();
   check('选中省考试路线后明细同步',await page.evaluate(()=>freeSession.choice===0&&document.querySelectorAll('.freeStep').length===85&&el('freeResult').querySelector('.result h2').textContent.includes(String(freeSession.frontier[0].score))&&[...document.querySelectorAll('.freeStep')].every((node,i)=>node.textContent.includes(String(freeSession.frontier[0].rows[i].step.seed)))),true);
   for(const width of [320,390,960]){
    await page.setViewportSize({width,height:width===960?390:844});
    await page.evaluate(()=>el('freeChoices').scrollIntoView());
    await page.screenshot({path:path.join(out,'p20-'+width+'.png')});
    check('备选路线宽度 '+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
   }
   await page.evaluate(async()=>{go(10);freeMode(true);el('freeLevels').value=5;el('freeScope').value='current';el('freeT1').value=5;el('freeT3').value=3;await runFree()});
   const d=await summary();
   check('更换条件独立计算与同分最少考试',d.proof.cheapest&&d.proof.exact&&d.points.at(-1)[0]===14&&d.score===8,d);
   check('不改档案与实战',before===await page.evaluate(()=>JSON.stringify(archive))&&await page.evaluate(()=>!planned),true);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p20-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p19')){
   await page.evaluate(async()=>{
    await resetCase();s.seed=1266728945;s.verified=true;s.tickets=0;s.swaps=0;s.limits=null;
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:10,route:2,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,minimum:0,required:[]};
    await save();go(10);el('freeLevels').value=85
   });
   const before=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('#runFree');await page.waitForSelector('#freeCoverage');
   const state=()=>page.evaluate(()=>({joint:freeSession.joint,score:freeSession.best.score,rows:freeSession.best.rows.length,exams:freeSession.best.exams}));
   const a=await state();
   check('长路线截断仍返回完整结果',a.rows===85&&a.joint.truncated&&a.joint.work===90000&&await page.isVisible('#freeMore'),a);
   await page.click('#freeMore');await page.waitForFunction(()=>freeSession.joint.deep&&!freeSession.running);
   const b=await state();
   check('扩大跨级预算不降分',b.score>=a.score&&b.rows===85&&b.joint.work<=180000,b);
   check('深搜不写入档案',before===await page.evaluate(()=>JSON.stringify(archive)),true);
   const bad=await page.evaluate(async()=>{
    const p={swapMode:'free',scope:'current',unit:s.unit,seed:s.seed,level:lv(),levels:1,tickets:0,kit:draftKit(),current:current(s),rates:current(s).rates,floor:liveFloor(),weights:Array(9).fill(1),room:Array(9).fill(999),scan:5,previous:0};
    const ok=await rpc('plan',p);
    const rejected=[];
    for(const patch of [{previous:1},{scan:32769},{weights:zero()},{weights:[1]},{level:99},{room:null},{seed:2147483648},{current:null},{refine:true,horizon:0},{kit:{...p.kit,mounts:[{id:'invalid',bond:1}]}}]){
     try{await rpc('plan',{...p,...patch});rejected.push(false)}catch{rejected.push(true)}
    }
    const alt=await rpc('plan',{...p,refine:true,horizon:5,upper:0});
    return {rejected,valid:alt.rows[0].score===ok.score&&alt.rows[0].wait===ok.wait&&alt.upper===ok.upper}
   });
   check('十组异常输入被拒绝',bad.rejected.every(Boolean),bad);
   check('服务端独立计算上界',bad.valid,true);
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p19-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p18')){
   await page.evaluate(async()=>{
    await resetCase();s.seed=null;s.rows=[];go(0);openOcrImporter();
    const cv=document.createElement('canvas');cv.width=640;cv.height=360;
    const ctx=cv.getContext('2d');
    const image=(name,color)=>{ctx.fillStyle=color;ctx.fillRect(0,0,640,360);return {name,dataUrl:cv.toDataURL()}};
    await processOcrImages([image('Lv99.png','black'),image('Lv100.png','white')],0)
   });
   check('遮挡与过曝保持未知且未勾选',await page.evaluate(()=>ocrBatchState.edits.every(e=>!e.selected&&e.levelBefore==null&&e.gains.every(v=>v===-1))&&el('ocrCommitDirect').disabled),true);
   const cases=await page.evaluate(()=>{
    const row=(id,lv,value)=>({id,selected:true,levelBefore:lv,panel:Array(9).fill(value),gains:Array(9).fill(1)});
    function run(a,b,meta={}){
     const x=row('x',null,11),frames={a:meta,b:{},x:{}};
     inferOcrLevels([x,a,...(b?[b]:[])],frames);return x.levelBefore
    }
    const a=row('a',10,10);
    const x=row('x',11,11);
    ocrBatchState={edits:[x],frameMap:{x:{panelConfidences:Array(9).fill(69)}}};
    const blocked=deriveOcrBaseStats()===null;
    ocrBatchState.frameMap.x.panelConfidences.fill(90);
    return [run(a,row('b',12,12)),run(a,row('b',15,12)),run(a,null,{mixedUnit:true}),
     run(a,null,{duplicate:true}),run(a,null,{panelConfidences:[45]}),run(row('a',98,10)),run(row('a',1,12)),
     run({...a,selected:false}),blocked,deriveOcrBaseStats()[0]]
   });
   ['连续双邻居','冲突邻居','混入角色','重复截图','低置信面板','上界','下界','已取消项','禁止反推','正常反推'].forEach((name,i)=>
    check(name,cases[i]===[11,null,null,null,null,null,null,null,true,10][i],cases[i]));
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p18-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p17')){
   const shot=name=>page.screenshot({path:path.join(out,'p17-'+name+'.png')});
   for(const [width,height] of [[320,568],[390,844],[960,390]]){
    await page.setViewportSize({width,height});
    for(const theme of ['light','dark']){
     const tag=theme+'-'+width;
     await page.evaluate(async theme=>{
      await resetCase(12);prefs.theme=theme;applyTheme();
      archive.files[1].nick='长昵称测试角色0123456789';archive.files[1].verified=false;
      archive.files[2].trial=true;go(3)
     },theme);
     const fits=selector=>page.evaluate(q=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll(q)].every(n=>n.scrollWidth<=n.clientWidth+1),selector);
     await shot('team-'+tag);
     check('队伍 '+tag,await fits('.member,.memberInfo,.memberName,.p9StockGrid,.p9Filters')&&await page.locator('.member').count()===12&&await page.locator('.memberStatus.needsReview').count()>0,true);
     await page.click('#switchProfile');await page.fill('#quickQuery','队员1');
     check('切档 '+tag,await fits('.quickRow')&&await page.locator('.quickRow[aria-current=true]').count()===1,true);
     await page.evaluate(()=>{closeP9Modal();go(4)});
     await page.waitForSelector('#next .stepEffect');await shot('home-'+tag);
     check('确认操作可见 '+tag,await page.evaluate(()=>{
      const b=document.querySelector('.dock .primary'),r=b.getBoundingClientRect();
      return r.bottom<=document.querySelector('nav').getBoundingClientRect().top&&document.elementFromPoint(r.x+8,r.y+8)===b
     }),true);
     check('首页 '+tag,await fits('.growth .grid>div,.counts,.focus,.dock'),true);
     await page.evaluate(()=>go(2));await page.waitForSelector('#route .planStep');
     await page.evaluate(()=>{setStatListMode('totals');document.querySelector('#route .lvCard').scrollIntoView()});
     await shot('route-'+tag);
     check('路线 '+tag,await fits('.lvCard,.statMatrix,.stCell'),true);
     await page.evaluate(()=>{el('route').innerHTML=statMatrixHtml([1,2,0,0,0,0,0,0,0],Array(9).fill(100),Array(9).fill(100),false)});
     check('三位属性封顶 '+tag,await fits('.stCell')&&await page.locator('#route .capLabel').count()===9,true)
    }
   }
   check('页面异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p17-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p16')){
   const snap=name=>page.screenshot({path:path.join(out,'p16-'+name+'.png')});
   await page.evaluate(()=>resetCase(12));await snap('team');
   await page.click('#openTeamAllocBtn');
   for(const [width,height] of [[320,568],[960,390],[390,844]]){
    await page.setViewportSize({width,height});
    await snap('members-'+width);
    const pos=await page.evaluate(()=>{
     const b=el('runTeamOptBtn').getBoundingClientRect(),d=el('p9Modal'),a=el('allocScroll');
     return {bottom:b.bottom,top:b.top,scroll:a.clientHeight,overflow:Math.max(d.scrollWidth-d.clientWidth,a.scrollWidth-a.clientWidth),visible:document.elementFromPoint(b.x+8,b.y+10)===el('runTeamOptBtn')}
    });
    check('12 人首屏可计算 '+width,pos.visible&&pos.bottom<=height&&pos.top>0&&pos.scroll>=80&&!pos.overflow,pos)
   }
   await page.click('#allocRow0 summary');await page.fill('#allocMax0','0');await page.click('#allocRow0 summary');
   await page.uncheck('[data-alloc-inc="1"]');
   check('选择与参数同步',await page.evaluate(()=>el('allocSummary').innerText.includes('11/12')&&el('allocBrief0').innerText.includes('≤ 0')),await page.innerText('#allocSummary'));
   await page.click('#runTeamOptBtn');await page.waitForSelector('#adoptTeam-priority');await snap('results');
   check('生成后定位到三套方案',await page.evaluate(()=>document.querySelectorAll('.allocCompare').length===3&&Math.abs(el('teamOptResults').getBoundingClientRect().top-el('allocScroll').getBoundingClientRect().top)<5),true);
   db.exec("CREATE TRIGGER fail_save BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'模拟失败'); END");
   await page.click('#adoptTeam-priority');await page.waitForSelector('#allocError');
   check('失败保留弹窗与参数',await page.evaluate(()=>el('p9Modal').open&&el('allocMax0').value==='0'&&!archive.files.some(f=>f.goal)),await page.innerText('#allocError'));
   db.exec('DROP TRIGGER fail_save');
   await page.click('#adoptTeam-priority');await page.waitForSelector('#allocSuccess');
   check('重试成功不扣库存且排除未选档案',await page.evaluate(()=>currentBranch().inventory.stock[0]===8&&archive.files.filter(x=>x.goal).length===11&&!archive.files[1].goal),true);
   await page.click('#switchProfile');await page.fill('#quickQuery','队员12');await snap('quick');
   check('切档头像保持正圆',await page.evaluate(()=>{const f=document.querySelector('.quickRow .face');return f.offsetWidth===f.offsetHeight&&f.offsetWidth>=40}),true);
   await page.click('.quickRow');await page.waitForSelector('#next .stepEffect');
   check('快速切档与操作提示',await page.evaluate(()=>s.nick==='测试队员12'&&tab===4),await page.innerText('.stepEffect'));
   await page.reload();await page.waitForSelector('#nav button');
   check('切换后重启保持',await page.evaluate(()=>s.nick==='测试队员12'),true);
   await page.setViewportSize({width:320,height:568});
   await page.evaluate(async()=>{await resetCase();s.swaps=0;s.swapMode='all';go(2)});
   await page.waitForSelector('#route .planStep');await snap('plan');
   const receipt=await page.evaluate(()=>stepEffect({exam:true}));
   check('考试预览同时展示预算和证书余量',receipt.includes('8 → 7 次')&&receipt.includes('8 → 7 张'),receipt);
   check('零次换职保留且短标签完整',await page.evaluate(()=>el('autoSwaps').value==='0'&&el('swapMode').selectedOptions[0].text==='全职业试算'&&document.documentElement.scrollWidth===320),true);
   await page.evaluate(()=>{s.seed=null;s.rows=[];s.demo=false;go(4)});
   check('空白档案显示入门步骤',await page.isVisible('#startGuide p'),true);
   await page.evaluate(()=>{
    openOcrImporter();
    const f={fileName:'a',duplicate:true,hasLowConfidence:true,warnings:[],gainConfidences:Array(9).fill(70)};
    ocrBatchState={profileId:s.id,report:{batchWarnings:[]},frameMap:{a:f,b:{...f,mixedUnit:true}},cropMap:{},photos:{},
     edits:['a','b'].map((id,i)=>({id,levelBefore:i?null:5,selected:true,gains:zero(),panel:null,inferred:!i}))};
    renderOcrPreview()
   });
   await page.evaluate(()=>{lastOcrUndo={profileId:s.id,after:JSON.stringify(s)}});
   check('截图导入后追加手录禁止整批撤回',await page.evaluate(()=>{
    const before=canUndoOcr();s.rows.push(zero());const blocked=!canUndoOcr();s.rows.pop();lastOcrUndo=null;return before&&blocked
   }),true);
   await page.click('#ocrIssues button:last-child');
   check('截图异常定位和排序触控区',await page.evaluate(()=>el('ocrRow1').getBoundingClientRect().top<innerHeight&&el('ocrRow0').innerText.includes('相邻推断')&&[...document.querySelectorAll('.ocrCard button[aria-label]')].every(b=>b.offsetWidth>=44&&b.offsetHeight>=44)&&el('p9Modal').scrollWidth<=el('p9Modal').clientWidth),await page.innerText('#ocrIssues'));
   await page.click('[data-ocr-cell="1-0"]');await page.evaluate(()=>setOcrLevelBefore(1,'6'));
   check('手工校对标志',await page.evaluate(()=>el('ocrRow1').innerText.includes('手动修改')&&el('ocrRow1').innerText.includes('手改')),true);
   check('无前端异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p16-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p15')){
   const bench=await page.evaluate(async()=>{
    await resetCase(20);const br=currentBranch();
    for(let i=0;i<320;i++){
     const f=archive.files[i%20];f.done.push({...remember(false),skips:0});appendCheckpoint(archive,br,f.id,'测试升级')
    }
    const raw=JSON.stringify(archive),v2=validateArchive(raw),old=JSON.stringify(v2);
    const wire=packArchive(v2),encoded=JSON.stringify(wire),decoded=validateArchive(encoded);
    function median(fn){
     const times=[];for(let i=0;i<7;i++){const t=performance.now();fn();times.push(performance.now()-t)}
     return +times.sort((a,b)=>a-b)[3].toFixed(2)
    }
    const oldMs=median(()=>validateArchive(old)),newMs=median(()=>validateArchive(encoded));
    const serializeMs=median(()=>JSON.stringify(v2)),packMs=median(()=>JSON.stringify(packArchive(decoded)));
    const same=JSON.stringify(decoded)===old;
    const reencoded=JSON.stringify(packArchive(decoded))===encoded;
    const corrupt=[];
    for(const fn of [a=>a.checkpoints[0].profileRefs[0]=-1,a=>a.checkpoints[0].profileRefs[0]=.1,
     a=>a.checkpoints[0].profileRefs[0]=a.profilePool.length,a=>a.checkpoints[0].profileRefs[0]=a.checkpoints[0].profileRefs[1],
     a=>a.profilePool.push(a.profilePool[0]),a=>a.profilePool[0].unitKey='U999',a=>a.checkpoints[0].profiles=[],
     a=>a.profilePool[0].done[0].txId='missing',a=>a.schemaVersion=2]){
     const x=JSON.parse(encoded);fn(x);try{validateArchive(JSON.stringify(x),true);corrupt.push(false)}catch{corrupt.push(true)}
    }
    const ext=validateArchive(encoded,true),snap=decoded.checkpoints.at(-1).profiles[0];
    const unverified=ext.files.concat(ext.checkpoints.flatMap(c=>c.profiles)).every(f=>!f.verified&&f.done.every(st=>!st.verified));
    const original=snap.nick;decoded.files[0].nick='独立修改';const detached=snap.nick===original;
    const ids=cleanupIds({...v2,branches:[...v2.branches,{sourceCheckpointId:v2.checkpoints[0].id}]});
    const protectedSource=!ids.has(v2.checkpoints[0].id);
    await rpc('save',{archive:v2,reason:'P15迁移基线'});
    return {oldBytes:backupBytes(v2),newBytes:backupBytes(wire),oldMs,newMs,serializeMs,packMs,unique:wire.profilePool.length,
     cps:wire.checkpoints.length,corrupt,same,reencoded,unverified,detached,protectedSource}
   });
   console.log('P15 BENCH',JSON.stringify(bench));
   check('20 人 320 步 80 个检查点压缩到导出限制内',bench.oldBytes>8388608&&bench.newBytes<bench.oldBytes/5&&bench.cps===80,bench.newBytes);
   check('还原内容和再次编码一致',bench.same&&bench.reencoded,bench.same);
   check('九种损坏备份拒绝导入',bench.corrupt.every(Boolean),bench.corrupt);
   check('外部导入重置资格且当前档案独立',bench.unverified&&bench.detached,true);
   check('分支来源受保护',bench.protectedSource,bench.protectedSource);
   await page.reload();await page.waitForSelector('#nav button');await page.evaluate(()=>writing);
   const v3=JSON.parse(db.prepare('SELECT data FROM saves WHERE id=1').get().data);
   check('SQLite 旧档自动迁移',v3.schemaVersion===3&&v3.profilePool.length===bench.unique&&v3.checkpoints.length===80,v3.schemaVersion);
   await page.reload();await page.waitForSelector('#nav button');
   const state=await page.evaluate(async()=>{
    const old=archive.checkpoints[0];old.pinned=true;await save();go(5);
    return [archive.files.length,archive.files.every(f=>f.done.length===16),archive.checkpoints.length,el('archiveSize').value===backupBytes(packArchive(archive))]
   });
   check('重启后完整恢复和 UTF-8 容量',String(state)==='20,true,80,true',state);
   await page.evaluate(()=>exportFile());
   const exportedInfo=await page.evaluate(raw=>{
    const a=validateArchive(raw,true);
    return [a.files.length,a.checkpoints.length,a.checkpoints[0].pinned,JSON.parse(raw).schemaVersion]
   },exported);
   check('大档导出后可从独立 JSON 导入',String(exportedInfo)==='20,80,true,3'&&Buffer.byteLength(exported)<8388608,exportedInfo);
   const protect=await page.evaluate(()=>{
    const a=archiveCopy(archive),b=a.branches[0],source=a.checkpoints[1].id;
    a.branches.push({sourceCheckpointId:source});
    for(let i=0;i<6;i++)appendCheckpoint(a,b,a.files[0].id,'自动点');
    return a.checkpoints.some(c=>c.id===source)&&a.checkpoints.some(c=>c.pinned)&&a.checkpoints.length===82
   });
   check('自动轮转保留标记和分支来源',protect,protect);
   await page.click('#trimCheckpoints');await page.click('#dialog button:first-child');
   check('取消清理无变化',await page.evaluate(()=>archive.checkpoints.length===80),80);
   await page.click('#trimCheckpoints');await page.click('#yes');await page.waitForFunction(()=>!savingAction&&archive.checkpoints.length===11);
   check('保留标记和最近十个自动点',await page.evaluate(()=>archive.checkpoints[0].pinned&&archive.files.every(f=>f.done.length===16)),11);
   check('无前端异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p15-checks.json'),JSON.stringify({bench,results},null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(process.argv.includes('--p145')){
   await page.evaluate(async()=>{
    await resetCase();s.tickets=0;s.swaps=0;
    const b=currentBranch();b.inventory.stock=zero().slice(0,4);b.inventory.elephant=0;b.ledger[0].after=invPair(b.inventory);
    s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:10,route:2,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,minimum:0,required:[]};
    await save();go(2)
   });
   await page.waitForSelector('#route .planStep');await page.click('#morePlan');await page.click('#openFree');
   await page.fill('#freeLevels','5');
   const saved=await page.evaluate(()=>JSON.stringify(archive));
   await page.click('#runFree');await page.waitForSelector('.freeStep');
   const info=await page.evaluate(()=>({score:freeSession.best.score,upper:freeSession.best.upper,exams:freeSession.best.exams,changes:freeSession.best.changes,n:freeSession.best.rows.length,valid:freeSession.best.rows.every(r=>allowedJob(catalog.jobs[r.config.job],1))}));
   check('共享库存、个人考试和换职预算全零仍可规划',info.n===5&&info.exams>40&&info.changes>0&&info.valid,info);
   if(await page.locator('#freeMore').count()){
    await page.click('#freeMore');await page.waitForSelector('.freeStep');
    const later=await page.evaluate(()=>freeSession.best.score);
    check('继续搜索不丢失更优路线',later>=info.score,later);
   }
   const replay=await page.evaluate(async()=>{
    let seed=s.seed,stats=s.limits.stats.slice();
    for(const r of freeSession.best.rows){
     let wait=r.wait;
     while(wait>0){
      const n=Math.min(wait,98),rep=await rpc('plan',{rates:s.rates,seed,levels:n,tickets:0,weights:s.weights,floor:s.floor});
      seed=rep.route.steps.at(-1).next;wait-=n
     }
     if(seed!==r.step.seed)return false;
     const rep=await rpc('plan',{rates:r.config.rates,seed,levels:1,tickets:0,weights:s.weights,floor:s.floor,limits:{...s.limits,stats}});
     const st=rep.route.steps[0];if(st.next!==r.step.next||String(st.gains)!==String(r.step.gains))return false;
     stats=stats.map((v,i)=>v+st.gains[i]);seed=st.next
    }
    return true
   });
   check('逐次回放考试、升级、种子与实际涨点',replay,replay);
   await page.click('#freeModes button:nth-child(2)');await page.selectOption('#freeScope','current');
   await page.click('#runFree');await page.waitForSelector('#freeStatus:not(:empty)');
   check('空目标拦截',!(await page.locator('.freeStep').count()),await page.innerText('#freeStatus'));
   await page.fill('#freeT1','5');await page.fill('#freeT3','3');await page.click('#runFree');await page.waitForSelector('.freeStep');
   const attr=await page.evaluate(()=>{const b=freeSession.best;return [b.score,b.upper,b.gains[1],b.gains[3],b.changes,b.exams]});
   check('累计属性目标与当前配置锁定',attr[0]===8&&attr[2]>=5&&attr[3]>=3&&!attr[4]&&attr[5]===14,attr);
   const min=await page.evaluate(async()=>{
    const stream=await rpc('plan',{seed:s.seed,rates:current(s).rates,levels:19,tickets:0,weights:s.weights,floor:s.floor});
    let earliest=Infinity;
    function pick(start,count,str,spd){
     if(count===5){if(str>=5&&spd>=3)earliest=Math.min(earliest,start-5);return}
     for(let i=start;i<19;i++){
      const gain=stream.route.steps[i].gains;
      pick(i+1,count+1,str+gain[1],spd+gain[3])
     }
    }
    pick(0,0,0,0);return earliest
   });
   check('固定职业穷举 11628 种选位确认最低考试数',min===attr[5],min);
   for(const width of [320,390,900]){
    await page.setViewportSize({width,height:720});
    const w=await page.evaluate(()=>document.documentElement.scrollWidth);
    check('布局 '+width,w<=width,w);
    if(width===390)await page.screenshot({path:path.join(out,'p145-free.png'),fullPage:true})
   }
   check('档案、库存、流水与实战状态未改写',await page.evaluate(v=>JSON.stringify(archive)===v&&!planned,saved),true);
   const cap=await page.evaluate(async()=>{
    s.limits.caps[1]=s.limits.stats[1]+1;go(10);freeMode(true);el('freeT1').value=8;el('freeLevels').value=5;el('freeScope').value='kit';await runFree();
    const b=freeSession.best;return [b.score,b.upper,b.gains[1],b.rows[0].options]
   });
   check('封顶缺口及已取得职业范围',String(cap)==='1,1,1,1',cap);
   const deep=await page.evaluate(async()=>{
    await resetCase();s.rates=Array(9).fill(1);s.floor=0;go(10);
    el('freeScope').value='current';el('freeLevels').value=1;
    await runFree();const first=freeSession.best.score;
    await runFree(true);
    return [first,freeSession.best.score,freeSession.rows[0].checkedCount,!!el('freeMore')]
   });
   check('低成长率继续深搜保留前次最佳',deep[1]>=deep[0]&&deep[2]===9216&&deep[3],deep);
   const long=await page.evaluate(async()=>{
    await resetCase();s.job=13;s.rates=await rpc('setup',{unit:s.unit,job:13,animal:'',bond:0,bonus:0});go(10);
    el('freeScope').value='current';el('freeLevels').value=85;
    await runFree();const b=freeSession.best;
    return [b.rows.length,...[20,21,30,31].map(i=>b.rows[i].config.bonus)]
   });
   check('长路线抵达满级且两次技能分段正确',String(long)==='85,0,1,1,2',long);
   const stale=await page.evaluate(async()=>{
    const old=rpc;rpc=async(...args)=>{await new Promise(r=>setTimeout(r,30));return old(...args)};
    const running=runFree();stopFree();await running;rpc=old;return !freeSession&&!el('freeResult').textContent
   });
   check('停止后丢弃延迟返回值',stale,stale);
   check('无前端异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p145-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  const capture=async name=>page.screenshot({path:path.join(out,'review129-'+name+'.png')});
  await page.evaluate(async()=>{await resetCase();openTeamAllocate()});
  await page.selectOption('#allocTier0','4');
  if(await page.locator('#specialOk0').count()){
   await page.click('#runTeamOptBtn');
   await page.waitForSelector('#teamOptResults .note');
   check('专用证需先确认报考条件',!(await page.locator('#adoptTeam-priority').count()),await page.innerText('#teamOptResults'));
   await page.check('#specialOk0')
  }
  await page.click('#runTeamOptBtn');await page.waitForSelector('#adoptTeam-priority');
  const offer=await page.evaluate(()=>teamAllocState.report.priority.allocations[0]);
  console.log('elephant offer',offer);
  await page.click('#adoptTeam-priority');await page.waitForFunction(()=>!savingAction&&s.goal);
  await page.evaluate(()=>go(4));await page.waitForSelector('#nextButton');
  for(let i=0;i<offer.waits.findIndex(w=>w>0);i++){
   await page.click('#nextButton');await page.waitForFunction(()=>!savingAction&&planned)
  }
  if(offer.allocatedExams>0){
   await page.click('#nextButton');await page.click('#failed');await page.waitForFunction(()=>!savingAction&&currentBranch().ledger.length>1);
   const debit=await page.evaluate(()=>({tier:currentBranch().ledger.at(-1).tier,...invPair(currentBranch().inventory)}));
   check('专用证建议与实际扣款一致',debit.tier===4&&debit.stock[0]===8&&debit.elephant===7,debit);
   await page.reload();await page.waitForSelector('#nextButton');await page.evaluate(()=>undo());
   const restored=await page.evaluate(()=>invPair(currentBranch().inventory));
   check('重启后撤回恢复两类余额',restored.stock[0]===8&&restored.elephant===8,restored)
  }else throw Error('未产生有消耗的测试路线');
  const goals=await page.evaluate(async()=>{
   await resetCase(2);
   s.kit={jobs:[6],mounts:[],stage:1,fame:5,elephant:0,levels:1,minimum:0,required:[]};
   s.goal={kind:'max',parts:[2],minimum:0,required:[],index:0,waits:[0,0],limited:false,
    training:{anchor:current(s),targets:[0,11,0,11,0,0,0,0,0],hard:[1,3],end:16,swaps:0,gear:[{job:6,animal:''},{job:6,animal:''}],branch:'direct'}};
   await save('已有培养目标');openTeamAllocate();await runTeamOptimize();
   const r=teamAllocState.report.balanced.allocations[0];
   await adoptTeamPlan('balanced');return {second:!!archive.files[1].goal,hard:s.goal?.training?.hard??null,parts:s.goal?.parts,waits:s.goal?.waits,preview:r.trainingRoute};
  });
  check('采用全队方案保留必达目标与连续分段',goals.second&&goals.hard?.length===2&&goals.parts.join(',')==='2',goals);
  const prior=await page.evaluate(async()=>{
   await resetCase();openTeamAllocate();
   const native=window.eg.post;let release;
   const hold=new Promise(res=>release=res);
   window.eg.post=async msg=>{if(JSON.parse(msg).op==='teamOptimize')await hold;return native(msg)};
   const job=runTeamOptimize();
   el('allocMax0').value=0;el('allocMax0').dispatchEvent(new Event('change',{bubbles:true}));
   release();await job;window.eg.post=native;
   const view={cap:teamAllocState.members[0].maxExams,offer:teamAllocState.report?.priority?.totalExams??null};
   if(el('adoptTeam-priority'))await adoptTeamPlan('priority');
   return {...view,adopted:s.goal?total(s.goal.waits):null}
  });
  check('计算中改为零考试后旧结果失效',!prior.adopted,prior);
  if(!p13){
  const priority=await page.evaluate(async()=>{
   await resetCase(2);const br=currentBranch();br.inventory.stock[0]=1;br.ledger[0].after.stock[0]=1;
   let seed=1;
   for(;seed<64;seed++){
    const r=await rpc('plan',{seed,rates:s.rates,floor:s.floor,levels:1,tickets:1,weights:s.weights});
    if(r.route.score>r.baseline.score)break
   }
   if(seed===64)throw Error('没有找到一张证可提升收益的样例');
   for(const x of archive.files){x.seed=seed;x.levels=1;x.tickets=1}
   openTeamAllocate();const answers=[];
   for(const id of [0,1]){
    teamAllocState.members.forEach((m,i)=>m.priority=id===i);
    await runTeamOptimize();answers.push(teamAllocState.report.priority.allocations.map(a=>a.allocatedExams))
   }
   return {seed,answers}
  });
  check('普通队员同收益争一张证时重点选择生效',priority.answers[0][0]===1&&priority.answers[1][1]===1,priority);
  }
  const ocrUndo=await page.evaluate(async()=>{
   await resetCase();s.seed=null;s.verified=false;s.rows=[];s.demo=false;s.base=8;delete s.baseStats;
   await save('空记录');go(0);
   // Simulate one frame after recognition and confirmation. Use real save, append and undo paths.
   ocrBatchState={profileId:s.id,syncBase:true,syncStats:true,edits:[{selected:true,levelBefore:12,
    panel:[31,11,10,10,10,10,10,10,10],gains:[1,1,0,0,0,0,0,0,0]}]};
   await commitOcrBatch(false);await writing;
   const imported={base:s.base,stats:s.baseStats,count:s.rows.length};
   await undoLastOcrBatch();
   const restored={base:s.base,stats:s.baseStats,count:s.rows.length};
   await resetCase();s.seed=null;s.verified=false;s.rows=[];s.demo=false;s.base=8;await save('空记录');go(0);
   ocrBatchState={profileId:s.id,syncBase:false,syncStats:false,edits:[{selected:true,levelBefore:8,gains:[1,1,0,0,0,0,0,0,0]}]};
   await commitOcrBatch(false);discard();mark(1);mark(3);await append();await writing;
   const before=s.rows.length,btn=el('undoOcrBatch');
   if(btn&&!btn.disabled)btn.click();while(savingAction)await new Promise(r=>setTimeout(r,15));
   return {imported,restored,before,after:s.rows.length,available:!!btn}
  });
  check('截图批量撤回恢复原起始等级和属性',ocrUndo.restored.base===8&&!ocrUndo.restored.stats,ocrUndo);
  check('批量撤回不会移除后续手工记录',ocrUndo.after>=1,ocrUndo);
  const ledger=await page.evaluate(async()=>{
   await resetCase(2);const b=currentBranch(),x=archive.files[0];
   b.ledger.push({id:uid('tx'),when:nowText(),kind:'exam',branchId:b.id,profileId:x.id,profileName:'A',tier:0,delta:-1,
    before:invPair(b.inventory),after:{stock:[7,0,0,0],elephant:8},refTxId:null,undoneBy:null,note:'A'});
   b.inventory.stock[0]=7;
   const other=archive.files[1];
   other.done.push({...remember(true),txId:b.ledger.at(-1).id,sharedSpend:{tier:0,count:1,elephant:0}});
   try{validateArchive(clone(archive),true);return 'accepted'}catch(e){return 'rejected'}
  });
  check('备份中B的撤回引用A的流水被拒绝',ledger==='rejected',ledger);
  if(!p13){
  const boundary=await page.evaluate(async()=>{
   await resetCase();
   s.base=28;s.job=13;s.rates=await rpc('setup',{unit:s.unit,job:13,animal:'',bond:0,bonus:0});
   s.kit={jobs:[13],mounts:[],stage:1,fame:5,elephant:0,levels:4,minimum:0,required:[]};
   const opts={levels:4,tickets:0,weights:s.weights,limits:effectiveLimits(s),swaps:1,swapMode:'kit'};
   for(let seed=1;seed<=100;seed++){
    s.seed=seed;
    const normal=await rpc('plan',buildPlanRpc(s,opts));
    const outfit=await rpc('outfits',outfitInput(draftKit()));
    if(normal.route.score!==outfit.rows[0].score)
     return {seed,start:lv(),job:description(current(s)),plan:normal.route.score,outfit:outfit.rows[0].score,normalGains:normal.route.total,corrected:outfit.rows[0].total};
   }
   return null
  });
  check('跨Lv.35时同一职业的规划与配装得分一致',!boundary,boundary);
  await page.evaluate(async()=>{
   await resetCase();s.levels=2;s.tickets=0;s.swapMode='all';s.swaps=2;
   s.kit={jobs:[6],mounts:[],stage:1,route:2,fame:10,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,levels:1,minimum:0,required:[]};
   await save('实际执行前');go(2);
  });
  await page.waitForSelector('#route .planStep');
  const executed=await page.evaluate(async()=>{
   const job=planned.pool[planned.steps[0].choiceIndex].job;
   const prompt=el('route').innerText.includes('按已取得资格的配置计算');
   const wasOwned=s.kit.jobs.includes(job);
   await advance();
   return {prompt,job,wasOwned,current:current(s).job,known:s.kit.jobs.includes(current(s).job)}
  });
  check('未取得的职业无法直接确认为正式进度',executed.wasOwned||executed.current!==executed.job,executed);
  }
  const budget=await page.evaluate(async()=>{
   await resetCase();s.tickets=0;await save('个人预算为零');openTeamAllocate();
   el('allocMax0').value='8';el('allocMax0').dispatchEvent(new Event('change'));
   await runTeamOptimize();
   const n=teamAllocState.report?.priority.totalExams??0;
   const message=el('teamOptResults').innerText;
   await adoptTeamPlan('priority');
   return {tickets:s.tickets,offered:n,goal:!!s.goal,message}
  });
  check('个人预算为零时不提供超预算的采用按钮',!budget.offered&&!budget.goal&&budget.message.includes('考试上限'),budget);
  if(p14){
   await page.evaluate(async()=>{await resetCase();s.kit={jobs:[6],mounts:[],stage:1,route:2,fame:10,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,levels:1,minimum:0,required:[]};s.levels=2;s.tickets=0;s.swapMode='all';s.swaps=2;await save();go(4)});
   await page.waitForFunction(()=>el('next')?.innerText.includes('仅供试算'));
   check('首页拦截未取得职业',await page.evaluate(()=>!el('nextButton')&&!s.done.length),true);
   const stages=await page.evaluate(async()=>{
    const result=[];
    for(const stage of [1,4,5]){
     s.kit.stage=stage;
     const rep=await rpc('plan',buildPlanRpc(s,{levels:5,tickets:0,weights:s.weights,limits:effectiveLimits(s),swaps:3,swapMode:'all'}));
     result.push({stage,count:rep.pool.length,invalid:rep.pool.filter(c=>!allowedJob(catalog.jobs[c.job],stage)).length})
    }
    return result
   });
   check('篇章 1/4/5 候选与配装过滤一致',stages.every(x=>x.count>1&&!x.invalid)&&stages[2].count>stages[0].count,stages);
   const thresholds=await page.evaluate(async()=>{
    const results=[];
    for(const [job,start] of [[13,34],[13,44],[catalog.jobs.findIndex(j=>j.certificate===4),44]]){
     for(const capped of [false,true]){
      await resetCase();s.base+=start-lv();s.job=job;s.tickets=0;s.seed=2;s.floor=2;
      s.rates=await rpc('setup',{unit:s.unit,job,animal:'',bond:0,bonus:0});s.rates[1]+=3;
      s.kit={jobs:[job],mounts:[],stage:5,fame:5,elephant:0,levels:4,minimum:0,required:[]};
      if(capped)s.limits.caps[0]=s.limits.stats[0]+1;
      const p=await rpc('plan',buildPlanRpc(s,{levels:4,tickets:0,weights:s.weights,limits:effectiveLimits(s),swaps:0,swapMode:'kit'}));
      const row=(await rpc('outfits',outfitInput(draftKit()))).rows[0];
      results.push({job,start:lv(),capped,match:[p.route,p.baseline].every(r=>r.score===row.score&&String(r.total)===String(row.total))})
     }
    }
    return results
   });
   check('战车和战象跨技能等级、手工修正及封顶一致',thresholds.every(x=>x.match),thresholds);
   const oracle=await page.evaluate(async()=>{
    await resetCase();s.base=28;s.job=13;s.floor=2;
    s.kit={jobs:[13,6],mounts:[],stage:1,levels:4,fame:0,elephant:0,minimum:0,required:[]};
    const setup=(job,bonus)=>rpc('setup',{unit:s.unit,job,animal:'',bond:0,bonus});
    s.rates=await setup(13,0);
    const high=await setup(13,1),other=await setup(6,0),out=[];
    for(const seed of [1,2,17,1266728945]){
     s.seed=seed;
     const rep=await rpc('plan',buildPlanRpc(s,{levels:4,tickets:2,swaps:2,swapMode:'kit',weights:s.weights,limits:null}));
     const tables=await Promise.all([s.rates,high,other].map(async rates=>(await rpc('plan',{rates,seed,levels:6,tickets:0,weights:s.weights,floor:2})).route.steps));
     function best(l,t,job,swaps){
      if(l===4)return 0;
      let score=t<2?best(l,t+1,job,swaps):-1;
      for(const j of [0,1]){
       if(job!==j&&!swaps)continue;
       const gains=tables[j?2:l?1:0][l+t].gains;
       score=Math.max(score,gains.reduce((a,v,i)=>a+v*s.weights[i],0)+best(l+1,t,j,swaps-(j!==job)))
      }
      return score
     }
     out.push({seed,actual:rep.route.score,expected:best(0,0,0,2),exams:rep.route.steps.filter(t=>t.exam).length})
    }
    return out
   });
   check('换职与考试跨技能节点符合穷举最优分',oracle.every(x=>x.actual===x.expected)&&oracle.some(x=>x.exams),oracle);
   check('无页面未捕获异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p14-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  if(p13){
   await page.evaluate(async()=>{await resetCase();s.swaps=0;s.swapMode='all';s.tickets=0;go(2)});
   await page.waitForSelector('#route .planStep');
   check('保留零次换职',await page.evaluate(()=>el('autoSwaps').value==='0'),0);
   const edge=await page.evaluate(async()=>{
    const checks=[];
    for(const special of [0,8]){
     await resetCase();const br=currentBranch();
     br.inventory.stock[0]=special?0:8;br.inventory.elephant=special;br.ledger[0].after=invPair(br.inventory);
     await save();openTeamAllocate();el('allocTier0').value='4';el('allocTier0').dispatchEvent(new Event('change'));
     el('specialOk0').checked=true;await runTeamOptimize();
     const exams=teamAllocState.report.priority.totalExams;
     if(!special){checks.push(exams===0);continue}
     await adoptTeamPlan('priority');go(4);
     for(let i=0;i<150&&!el('nextButton');i++)await new Promise(r=>setTimeout(r,20));
     if(!planned?.steps[0].exam)throw Error('missing special step');
     await settle(planned.steps[0],0,false);
     checks.push(currentBranch().inventory.elephant===7&&currentBranch().inventory.stock[0]===0)
    }
    return checks
   });
   check('两档库存分别为零时禁止替扣',edge.every(Boolean),edge);
   check('无页面未捕获异常',!errors.length,errors);
   fs.writeFileSync(path.join(out,'p13-checks.json'),JSON.stringify(results,null,2));
   if(results.some(r=>!r.pass))process.exitCode=1;
   return
  }
  const info=await page.evaluate(async()=>{
   await resetCase();s.kit={jobs:[6],mounts:[],stage:1,route:2,fame:10,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,levels:1,minimum:0,required:[]};
   const opt={levels:5,tickets:0,weights:s.weights,limits:effectiveLimits(s),swaps:3,swapMode:'all'};
   const p=await rpc('plan',buildPlanRpc(s,opt));
   const first=p.pool[p.route.steps[0].choiceIndex];
   const later=p.pool.filter(c=>[3,4,6].includes(catalog.jobs[c.job].certificate));
   return {classes:p.pool.length,later:later.length,first:description(first),owned:s.kit.jobs.includes(first.job),score:p.route.score}
  });
  check('限定第一部时自动全部合法职业不混入后期职业',!info.later,info);
  await page.evaluate(async()=>{await resetCase();s.swaps=0;s.swapMode='all';s.tickets=0;go(2)});
  await page.waitForSelector('#route .planStep');
  const swap=await page.evaluate(()=>({remaining:s.swaps,displayed:+el('autoSwaps').value}));
  check('换职次数为零时表单与实际剩余一致',swap.remaining===swap.displayed,swap);
  for(const [width,height] of [[320,568],[390,844],[960,492]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>{el('swapMode').value='all';onSwapModeChange();el('swapMode').scrollIntoView({block:'center'})});
   await capture('planner-'+width);
   console.log('layout',width,await page.evaluate(()=>({body:document.documentElement.scrollWidth,modeWidth:el('swapMode').clientWidth})))
  }
  await page.setViewportSize({width:390,height:844});
  const density=await page.evaluate(async()=>{
   await resetCase(12);openTeamAllocate();await runTeamOptimize();
   const d=el('p9Modal'),button=el('runTeamOptBtn');
   return {dialogHeight:d.clientHeight,buttonBottom:Math.round(button.getBoundingClientRect().bottom),resultsTop:Math.round(el('teamOptResults').getBoundingClientRect().top),viewport:innerHeight}
  });
  console.log('12 members',density);await capture('members12');
  const perf=await page.evaluate(async()=>{
   await resetCase();const results=[];
   for(const capped of [false,true]){
    let req=buildPlanRpc(s,{levels:20,tickets:8,weights:s.weights,limits:effectiveLimits(s),swaps:4,swapMode:'all'});
    if(capped)req.limits.caps[0]=30;
    const times=[];
    for(let i=0;i<4;i++){
     let t=performance.now();const r=await rpc('plan',req);times.push(Math.round(performance.now()-t));
     if(i===3)results.push({capped,options:r.pool.length,limited:r.limited,ms:times.slice(1),score:r.route.score})
    }
   }
   return results
  });console.log('planning (3 warm calls)',JSON.stringify(perf));
  const archiveBench=await page.evaluate(async()=>{
   await resetCase(20);
   const b=currentBranch(),measures=[];
   for(let i=0;i<320;i++){
    const f=archive.files[i%20];
    f.done.push({...remember(false),skips:0});appendCheckpoint(archive,b,f.id,'测试升级');
    if([9,39,79,159,239,319].includes(i)){
     const t=performance.now(),copy=validateArchive(archive),validateMs=performance.now()-t;
     const str=JSON.stringify(packArchive(copy));
     measures.push({count:i+1,bytes:new TextEncoder().encode(str).length,validateMs:Math.round(validateMs)})
    }
   }
   return measures
  });console.log('20 members, rotating upgrades (size simulation)',JSON.stringify(archiveBench));
  check('20 人各升级 16 次的模拟档仍可放进 8 MiB 导出上限',archiveBench.at(-1).bytes<=8*1024*1024,archiveBench.at(-1));
  const teamTiming=await page.evaluate(async()=>{
   await resetCase();const out=[],members=[];
   const kit={jobs:[6,12,13],mounts:[],stage:1,fame:0,elephant:0,levels:5,minimum:0,required:[]};
   for(let i=0;i<4;i++)members.push({profileId:'unit'+i,name:'样例'+i,priority:!i,tier:0,maxExams:8,
     unit:s.unit,level:lv(),seed:s.seed+i,floor:s.floor,current:current(s),kit,weights:s.weights,limits:effectiveLimits(s),
     levels:5,targets:[32,13,0,14,0,0,0,0,0],hard:[1,3],parts:[1,1,1,1,1],swaps:0});
   for(const maxExams of [0,1,8,16]){
    const ms=[];
    for(let i=0;i<4;i++){
     const start=performance.now();
     const r=await rpc('teamOptimize',{sharedStock:[16,0,0,0],sharedElephant:0,members:members.map(m=>({...m,maxExams}))});
     if(i)ms.push(Math.round(performance.now()-start));
     if(r.balanced.totalExams>16)throw Error('overdraw')
    }
    out.push({maxExams,ms})
   }
   return out
  });
  console.log('4 training members, 5 levels each, 3 warm calls',JSON.stringify(teamTiming));
  check('无页面未捕获异常',!errors.length,errors);
  fs.writeFileSync(path.join(out,'review129-probes.json'),JSON.stringify({results,perf,density,archiveBench,teamTiming},null,2));
  if(results.some(r=>!r.pass))process.exitCode=1;
 }finally{await browser.close();bridge.stdin.end();db.close()}
}
run().catch(e=>{console.error(e);process.exitCode=2});
