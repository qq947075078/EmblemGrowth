// P24 synthetic Android QA. Verifies character switch, class atlas, timeline + supply,
// exam failure fallback, real exam confirm + stat boost + auto-replan, shared stock + undo,
// Android restart persistence, and layout/scroll integrity on an isolated QA package.
async function exerciseP24(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<200;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 let step='boot';
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(!s.timeline){
   // 1. Setup 2 synthetic profiles + shared inventory and verify character switching
   step='init';
   const p1={...fresh(true),unitKey:'U004',nick:'P24测试甲',seed:1266728945,verified:true,tickets:8,levels:2,floor:2,
    limits:{stats:[28,10,10,10,10,10,10,10,10],caps:Array(9).fill(99),minimums:zero(),stock:[8,1,0,0],tier:0},
    kit:{jobs:[6],mounts:[],stage:1,fame:6,route:1,levels:1,minimum:0,elephant:0,required:[]}};
   const p2={...fresh(true),unitKey:'U003',nick:'P24测试乙',seed:1266728946,verified:true,tickets:4,levels:2,floor:2,
    kit:{jobs:[6],mounts:[],stage:1,fame:6,route:1,levels:1,minimum:0,elephant:0,required:[]}};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004','U003'],files:[p1,p2]});
   s=archive.files[0];
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[8,1,0,0],elephant:2,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before:{stock:[0,0,0,0],elephant:0},after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'p24qa'});
   await save('P24-QA-INIT');
   // Switch to profile 2 and back to profile 1
   step='switch';
   quickProfiles();
   await until(()=>el('p9Modal').open&&document.querySelectorAll('.quickRow').length===2,'quick-open');
   [...document.querySelectorAll('.quickRow')].find(b=>b.textContent.includes('P24测试乙')).click();
   await until(()=>s.nick==='P24测试乙'&&!el('p9Modal').open,'switch-p2');
   quickProfiles();
   await until(()=>el('p9Modal').open,'quick-open-2');
   [...document.querySelectorAll('.quickRow')].find(b=>b.textContent.includes('P24测试甲')).click();
   await until(()=>s.nick==='P24测试甲'&&!el('p9Modal').open,'switch-p1');

   // 2. Class Atlas: open from Planning tab, quest cascade + 59 jobs + save
   step='atlas';
   go(2);
   await until(()=>!!el('openAtlas'),'atlas-entry');
   openAtlas();
   await until(()=>el('p9Modal').open&&el('atlasList'),'atlas-open');
   el('atlasRoute').value='0';drawAtlas();
   const q14=document.querySelector('[data-quest="supply14"]');
   verify(!!q14,'atlas-q14');q14.checked=true;atlasToggle(q14);
   verify(atlas.log.size===3,'atlas-cascade');
   atlasTab(true);
   verify(document.querySelectorAll('#atlasList .atlasRow').length===59,'atlas-59');
   await saveAtlas();
   await until(()=>!savingAction&&!el('p9Modal').open,'atlas-save');
   verify(atlasLog(s).length===3,'atlas-persisted');

   // 3. Timeline + future supply (Lv.14 -> 40, Lv.23 fame 8 + job 30 + supply[2]=1, Lv.35 stage 3)
   step='timeline';
   go(11);
   el('tlEnd').value=40;el('tlBudget').value=0;
   addTimelinePoint();
   el('tlLevel0').value=23;el('tlFame0').value=8;el('tlSupply0_2').value=1;
   document.querySelector('[data-tjob="30"]').click();
   addTimelinePoint();
   el('tlLevel1').value=35;el('tlStage1').value=3;
   await runTimeline(true);
   verify(s.timeline?.points[0].supply[2]===1&&s.timeline.reference.final.length===9,'tl-save');
   verify(s.kit.fame===6&&currentBranch().inventory.stock[2]===0,'tl-no-stock-mutation');
   verify(el('tlResult').querySelectorAll('.tlPhase').length===3,'tl-3-phases');
   verify(el('tlResult').querySelectorAll('.tlStep').length===26,'tl-26-steps');
   verify(document.documentElement.scrollWidth<=window.innerWidth+1,'tl-no-overflow');
   window.scrollTo(0,600);
   verify(document.documentElement.scrollHeight>window.innerHeight,'tl-long-scroll');
   window.scrollTo(0,0);

   // 4. Exam failure fallback preview (read-only)
   step='fail-preview';
   const beforeFail=JSON.stringify(archive);
   const failBtn=el('tlResult').querySelector('[data-fail]');
   verify(!!failBtn,'fail-btn');
   failBtn.click();
   await until(()=>el('p9Modal').open&&el('tlFailure')?.querySelector('.tlDiff'),'fail-diff');
   verify(el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1,'fail-modal-width');
   verify(JSON.stringify(archive)===beforeFail,'fail-readonly');
   closeP9Modal();

   // 5. Real exam confirm + stat boost + auto-replan + shared stock debit
   step='exam';
   s.limits.minimums[1]=16;
   await save('P24-QA-MIN');
   go(7);rigMode(true);
   el('testJob').value='9';examRules();el('chance7').value='100';el('eligible7').checked=true;
   await reviewExam();
   await finishExam(true);
   await until(()=>!savingAction&&tab===11&&!!el('tlResult')?.querySelector('.tlDiff'),'exam-replan');
   verify(s.kit.jobs.includes(9)&&s.limits.stats[1]===16&&currentBranch().inventory.stock[1]===0&&s.done.length===1,'exam-applied');
   await writing;
   status('P24-QA-SUPPLY')
  }else{
   // 6. Cold-restart persistence check + Undo restoring shared stock, stats & class
   step='restart';
   verify(s.nick==='P24测试甲'&&atlasLog(s).length===3,'persist-profile-atlas');
   verify(s.kit.jobs.includes(9)&&s.limits.stats[1]===16&&currentBranch().inventory.stock[1]===0,'persist-exam');
   go(11);
   verify(el('tlSupply0_2')?.value==='1'&&s.timeline.reference.final.length===9,'persist-timeline');
   verify(document.documentElement.scrollWidth<=window.innerWidth+1,'persist-width');
   await undo();
   await until(()=>!savingAction&&s.done.length===0,'undo-done');
   verify(!s.kit.jobs.includes(9)&&s.limits.stats[1]===10&&currentBranch().inventory.stock[1]===1&&s.seed===1266728945,'undo-restored');
   await writing;
   status('P24-QA-RESTART')
  }
 }catch(e){status('P24-FAIL-'+step+':'+String(e.message||e).slice(0,40))}
}
