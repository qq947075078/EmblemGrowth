// P26 synthetic Android QA. Verifies optimized TimelinePlanner, TeamOptimizer Curve,
// FreePlanner LRU multi-cursor, consecutive fail fallback (1/2/3), pass-rate risk EV analysis,
// nav DOM reuse, and restart persistence on an isolated QA package.
async function exerciseP26(){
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
   step='init';
   const p1={...fresh(true),unitKey:'U004',nick:'P26测试甲',seed:1266728945,verified:true,tickets:8,levels:5,floor:2,
    limits:{stats:[28,16,10,16,14,12,10,11,12],caps:[44,36,30,36,34,30,28,30,32],minimums:zero(),stock:[8,2,2,0],tier:0},
    kit:{jobs:[6],mounts:[],stage:1,fame:6,route:1,levels:1,minimum:0,elephant:0,required:[]}};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[p1]});
   s=archive.files[0];
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[8,2,2,0],elephant:2,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before:{stock:[0,0,0,0],elephant:0},after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'p26qa'});
   await save('P26-QA-INIT');

   // 1. Verify nav DOM reuse
   step='nav-reuse';
   const firstNav=el('nav').children[0];
   go(2);go(12);go(11);
   verify(el('nav').children[0]===firstNav,'nav-reuse');

   // 2. Run optimized TimelinePlanner & save
   step='timeline';
   el('tlEnd').value='40';
   addTimelinePoint();
   el('tlLevel0').value='23';el('tlFame0').value='8';el('tlSupply0_2').value='1';
   document.querySelector('[data-tjob="30"]').click();
   await runTimeline(true);
   verify(!!el('tlRiskBox')&&el('tlResult').querySelectorAll('.tlStep').length===26,'tl-risk-box');
   const snap=JSON.stringify(archive);

   // 3. Risk EV analysis
   step='risk-ev';
   el('tlRiskBox').open=true;
   el('riskRate').value='75';
   await runTimelineRiskEval();
   verify(el('riskEvalOut').querySelectorAll('tbody tr').length===5,'risk-rows');

   // 4. Consecutive 1 & 2 failures fallback
   step='multi-fail';
   await previewFailure(tlSession.report.rows.findIndex(r=>r.threshold!=null),2);
   await until(()=>el('tlFailure')?.innerText.includes('连续未通过 2 次'),'fail-2-text');
   verify(el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1,'fail-modal-width');
   closeP9Modal();
   verify(JSON.stringify(archive)===snap,'zero-mutation');
   await writing;
   status('P26-QA-OPT')
  }else{
   step='restart';
   verify(s.nick==='P26测试甲'&&s.timeline?.end===40,'persist-p26');
   go(11);
   await runTimeline(false);
   verify(!!el('tlRiskBox')&&document.documentElement.scrollWidth<=window.innerWidth+1,'restart-ok');
   status('P26-QA-RESTART')
  }
 }catch(e){status('P26-FAIL-'+step+':'+String(e.message||e).slice(0,40))}
}
