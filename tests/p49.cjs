'use strict';
// node tests/mobile.cjs --ux-team. Only the harness' temporary SQLite database is used.
module.exports=async({page,assert,check,db})=>{
 const disk=()=>db.prepare('SELECT data FROM saves WHERE id=1').get().data;
 const backups=()=>db.prepare('SELECT count(*) n FROM backups').get().n;
 const waitWrite=()=>page.waitForFunction(()=>!savingAction);
 const reload=async()=>{await page.reload();await page.waitForSelector('#nav button');await page.evaluate(()=>go(3))};
 const members=()=>page.locator('.team .member').evaluateAll(nodes=>nodes.map(e=>e.dataset.pid));
 const filter=key=>page.click('[data-tf="'+key+'"]');
 const member=id=>'.member[data-pid="'+id+'"]';
 const review=id=>'#detail [data-review-pid="'+id+'"]';
 const inspect=async(selector,name)=>{
  await page.locator(selector).evaluate(e=>{
   e.scrollIntoView({behavior:'instant'});
   return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
  });
  await check('p49-'+name)
 };
 const inventory=()=>page.evaluate(()=>{const b=currentBranch();return [b.inventory,b.inventoryRev,b.ledger]});
 const [alpha,beta,gamma,trial,unknown]=await page.evaluate(async()=>{
  const br=currentBranch(),before=invPair(br.inventory);
  br.inventory={mode:'shared',stock:[7,5,1,0],elephant:1,confirmedAt:nowText()};
  br.ledger=[{id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,
   profileName:'全队账本',tier:-1,delta:0,before,after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'测试实盘'}];
  const list=['小队队长','前锋','弓手','试算副本','分阶段培养'].map((nick,i)=>({
   ...fresh(false),id:uid('p'),branchId:br.id,runId:br.runId,nick,unit:i,unitKey:catalog.units[i].portrait,
   demo:false,seed:1266728945+i,verified:true,tickets:8,trial:i===3,
   limits:{stats:null,caps:null,minimums:zero(),stock:[7,5,1,0],tier:i===2?0:1},
   goal:i===4?null:{kind:'max',parts:[4],required:[],minimum:0,index:0,waits:[i===2?2:4,0,0,0],limited:false}
  }));
  list[4].timeline={end:35,points:[],unlimited:false};
  archive.files=list;archive.index=0;archive.activeProfileId=list[0].id;s=list[0];archive.recent=[list[2].unitKey];
  await save('P49 测试队伍');go(3);return list.map(f=>f.id)
 });
 const saved=disk(),stock=await inventory();
 assert.match(await page.innerText('#teamDemand summary'),/中级证缺 3 张/);
 assert.equal(await page.locator('.team .p9Tag.warn').count(),3);
 assert.equal(await page.locator('.team .p9Tag.ok').count(),1);
 assert.equal(await page.locator(member(trial)+' .p9Tag.ok').count(),0);
 assert.match(await page.innerText('#teamSummaryBar'),/缺证预警\s*2/);
 await page.click('#teamDemand summary');
 assert.deepEqual(await page.locator('#teamDemand tbody tr').evaluateAll(rows=>rows.map(r=>Array.from(r.cells,c=>c.textContent))),
  [['初级证','7','2','余 5'],['中级证','5','8','缺 3'],['上级证','1','0','余 1'],['最上级证','0','0','余 0'],['战象兵专用证','1','0','余 1']]);
 await inspect('#inventoryCard','stock');
 await page.click('#teamDemand .secondary');assert.deepEqual(await members(),[alpha,beta]);
 await page.click('#teamDemand summary');await page.click('#teamDemand button.text');assert.deepEqual(await members(),[unknown]);
 await filter('all');await filter('trial');assert.deepEqual(await members(),[trial]);
 await filter('official');assert.deepEqual(await members(),[alpha,beta,gamma,unknown]);
 await filter('all');assert.equal(disk(),saved,'预览与筛选不得写档');
 const extra=await page.evaluate(()=>{
  const br=currentBranch(),list=branchProfiles(),a=list[0],t=list[3],unknown=list[4];
  const elephant={...a,goal:{...a.goal,waits:[6,1,2,0],index:1,resourceTier:4}};
  const done={...a,goal:{...a.goal,index:4}};
  const d=teamDemand([elephant],br);
  const labels=(group,b=br)=>teamStats(group,teamDemand(group,b));
  return {need:d.rows.map(x=>x.need),affected:d.affected,
   completed:labels([done]),active:activeTeamGoal(done),covered:labels([a]),unknown:labels([unknown]),trial:labels([t]),
   isolated:labels([a],{...br,kind:'trial'}),legacy:labels([a],{...br,inventory:{...br.inventory,mode:'legacy'}})}
 });
 assert.deepEqual(extra.need,[0,0,0,0,3]);assert.equal(extra.affected,1);
 assert.equal(extra.active,false);assert.match(extra.completed,/暂无占用/);
 assert.match(extra.covered,/库存覆盖/);assert.match(extra.unknown,/证书待核实/);assert.match(extra.trial,/暂无占用/);
 for(const t of [extra.unknown,extra.trial,extra.isolated,extra.legacy])assert.doesNotMatch(t,/库存覆盖|缺证预警/);
 console.log('PASS P44/P49 分阶冲突、剩余考试、试算隔离、独立库存、分阶段未知与只读筛选');
 await page.click('[data-pin-profile="'+beta+'"]');await waitWrite();await reload();
 assert.equal((await members())[0],beta);
 await page.evaluate(()=>quickProfiles());
 assert.equal(await page.locator('.quickRow').first().getAttribute('data-pid'),beta);
 await page.evaluate(()=>closeP9Modal());
 await filter('recent');assert.deepEqual((await members()).slice(0,2),[alpha,gamma]);await filter('all');
 await inspect('.team','team');
 const cp=await page.evaluate(async()=>{
  const br=currentBranch();let pinned;
  for(let i=0;i<26;i++){
   const point=appendCheckpoint(archive,br,s.id,'回合 '+i,i===0);
   if(i===0)pinned=point.id
  }
  await save('P49 检查点');go(3);
  return {pinned,count:branchCheckpoints().length}
 });
 const list=page.locator('#teamCheckpoints [data-cp-restore]');
 assert.equal(cp.count,26);assert.equal(await list.count(),12);
 assert.equal(await list.first().getAttribute('data-cp-restore'),cp.pinned);
 await page.click('#loadMoreCp');assert.equal(await list.count(),24);
 await page.click('#loadMoreCp');assert.equal(await list.count(),26);assert.equal(await page.locator('#loadMoreCp').count(),0);
 console.log('PASS P49 置顶、重载、快速切换、最近角色、关键检查点优先及分批加载');
 await page.evaluate(async()=>{pick(3,'P49 切换试算',3);await writing});
 assert.equal(await page.evaluate(()=>{const verified=s.verified;s.verified=false;const can=canKeepTrial();s.verified=verified;return can}),false);
 await page.click('#teamKeepTrial');assert.match(await page.innerText('#p9Modal'),/原试算档将保留/);
 await check('p49-promote');
 await page.click('#p9CloneOfficial');await waitWrite();
 const copy=await page.evaluate(()=>({id:s.id,trial:s.trial,source:archive.files.find(f=>f.trial)?.id,
  verified:s.verified,seed:s.seed,count:archive.files.length}));
 assert.deepEqual(copy,{id:copy.id,trial:false,source:trial,verified:true,seed:1266728948,count:6});
 assert.notEqual(copy.id,trial);assert.deepEqual(await inventory(),stock);
 await page.setViewportSize({width:320,height:568});await page.evaluate(()=>{prefs.theme='dark';applyTheme()});
 await page.waitForSelector('#toast',{state:'hidden'});
 await inspect('.team','team-dark');
 await inspect('#checkpointsCard','checkpoints-dark');
 await page.click('#batchDeleteToggle');await page.click(member(alpha));await filter('trial');await page.click(member(trial));
 assert.match(await page.innerText('.batchBar'),/筛选外 1 份/);
 const beforeDelete=disk(),beforeBackups=backups();
 await page.click('#batchDeleteConfirm');assert.equal(await page.innerText('#yes'),'确认删除');
 assert.equal(await page.isChecked(review(alpha)),false);assert.equal(await page.isChecked(review(trial)),true);
 await page.check(review(alpha));assert.match(await page.innerText('#batchReviewTotal'),/将删除 2 份/);
 await page.uncheck(review(alpha));await check('p49-delete-dark');
 db.exec("CREATE TRIGGER p49_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'p49_fault'); END");
 try{await page.click('#yes');await waitWrite()}
 finally{db.exec('DROP TRIGGER p49_fault')}
 assert.equal(disk(),beforeDelete);assert.equal(backups(),beforeBackups);
 assert.deepEqual(await members(),[trial]);assert.equal(await page.evaluate(()=>archive.files.length),6);
 await page.click('#batchDeleteConfirm');await page.click('#yes');await waitWrite();await reload();
 assert.equal(db.prepare('SELECT data FROM backups ORDER BY id DESC LIMIT 1').get().data,beforeDelete);
 assert.deepEqual(await members(),[beta,alpha,gamma,unknown,copy.id]);assert.deepEqual(await inventory(),stock);
 await page.click('#batchDeleteToggle');await page.click('#batchSelAll');assert.equal(await page.locator('.member.batchChecked').count(),4);
 assert.equal(await page.getAttribute(member(copy.id),'aria-pressed'),'false');
 await page.click('#batchDeleteConfirm');await page.click('#yes');await waitWrite();
 assert.deepEqual(await members(),[copy.id]);assert.equal(await page.locator('#batchDeleteToggle').count(),0);
 assert.deepEqual(await inventory(),stock);
 console.log('PASS P49 已验证试算转正式、原档保留、跨筛选复核、写入失败回滚、删除快照及至少留一份')
};
