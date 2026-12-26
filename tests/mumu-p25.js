// P25 synthetic Android QA. Verifies unified workbench, wizard, offline SVG radar,
// collapsible timeline, multi-plan save/compare/switch/restore, zero ledger pollution,
// and Android cold-restart persistence on an isolated QA package.
async function exerciseP25(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<200;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 let step='boot';
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(!savedPlansOf().length){
   step='init';
   const p1={...fresh(true),unitKey:'U004',nick:'P25测试甲',seed:1266728945,verified:true,tickets:8,levels:5,floor:2,
    limits:{stats:[28,16,10,16,14,12,10,11,12],caps:[42,35,30,36,34,30,28,30,32],minimums:zero(),stock:[8,2,1,0],tier:0},
    kit:{jobs:[6],mounts:[],stage:1,fame:6,route:1,levels:1,minimum:0,elephant:0,required:[]}};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[p1]});
   s=archive.files[0];
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[8,2,1,0],elephant:2,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before:{stock:[0,0,0,0],elephant:0},after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'p25qa'});
   await save('P25-QA-INIT');
   const snapBefore=JSON.stringify({seed:s.seed,done:s.done.length,jobs:s.kit.jobs,stock:br.inventory.stock,ledger:br.ledger.length});

   // 1. Open unified workbench from hub strip, verify Quick & Advanced Wizard
   step='hub';
   go(2);
   await until(()=>!!el('openWizard'),'hub-open');
   verify(document.documentElement.scrollWidth<=window.innerWidth+1,'hub-width');
   el('openWizard').click();
   await until(()=>tab===12&&!!el('wsForm'),'ws-open');
   verify(!el('wsAdvancedFold').open,'quick-collapsed');
   setWsMode(true);
   verify(document.querySelectorAll('.wsStepChip').length===8,'adv-8-steps');
   setWsMode(false);

   // 2. Run staged route, verify SVG radar & collapsible timeline
   step='run-staged';
   setWsGoal('staged');
   applyWsPreset('phys');
   el('wsEnd').value='40';
   el('wsAdvancedFold').open=true;
   addWsPoint();
   el('wsPtLv0').value='23';el('wsPtFame0').value='8';el('wsPtSup0_2').value='1';
   document.querySelector('[data-wsjob="30"]').click();
   addWsPoint();
   el('wsPtLv1').value='35';el('wsPtStage1').value='3';
   await runWorkshop();
   await until(()=>!!el('wsVizCard')?.querySelector('svg.radarSvg'),'radar-svg');
   verify(el('wsOutput').querySelectorAll('details.tlGroup').length>=2,'tl-groups');
   verify(el('wsOutput').querySelectorAll('.tlStep').length===26,'tl-steps');
   verify(document.documentElement.scrollWidth<=window.innerWidth+1,'ws-width');

   // 3. Save 2 plans, compare, switch direction & restore
   step='plans';
   openSavePlanModal();
   el('spNameInput').value='物理驭龙';
   el('spConfirmSave').click();
   await until(()=>!savingAction&&savedPlansOf().length===1,'save-p1');
   applyWsPreset('bal');
   await runWorkshop();
   await until(()=>!!el('wsVizCard')?.querySelector('svg.radarSvg'),'radar-svg-2');
   openSavePlanModal();
   el('spNameInput').value='均衡路线';
   el('spConfirmSave').click();
   await until(()=>!savingAction&&savedPlansOf().length===2,'save-p2');
   const ids=savedPlansOf().map(p=>p.id);
   togglePlanCompare(ids[0]);togglePlanCompare(ids[1]);
   await until(()=>!!el('wsPlanCompare')?.querySelector('svg.radarSvg'),'cmp-radar');
   loadSavedPlan(ids[0]);
   await until(()=>!!el('wsRestoreOrig'),'load-orig-btn');
   restoreOriginalPlan();
   verify(!el('wsRestoreOrig')&&wsState.activePlanId===null,'restore-orig');

   // 4. Verify zero pollution to real archive / ledger
   const snapAfter=JSON.stringify({seed:s.seed,done:s.done.length,jobs:s.kit.jobs,stock:currentBranch().inventory.stock,ledger:currentBranch().ledger.length});
   verify(snapBefore===snapAfter,'zero-pollution');
   await writing;
   status('P25-QA-WORKSHOP')
  }else{
   step='restart';
   verify(savedPlansOf().length===2&&savedPlansOf()[0].name==='物理驭龙'&&savedPlansOf()[1].name==='均衡路线','persist-plans');
   go(12);
   await until(()=>!!el('wsPlansCard'),'ws-restart-card');
   const ids=savedPlansOf().map(p=>p.id);
   togglePlanCompare(ids[0]);togglePlanCompare(ids[1]);
   await until(()=>!!el('wsPlanCompare')?.querySelector('svg.radarSvg'),'restart-cmp');
   verify(document.documentElement.scrollWidth<=window.innerWidth+1,'restart-width');
   status('P25-QA-RESTART')
  }
 }catch(e){status('P25-FAIL-'+step+':'+String(e.message||e).slice(0,40))}
}
