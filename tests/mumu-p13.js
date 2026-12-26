// Isolated package only. Tests P13 whole-team shared resource allocation, zero-spend adopt, live deduction, restart & safe undo.
async function exerciseP13(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(archive.files.length===1){
   s.seed=1266728945;s.verified=true;s.tickets=8;s.levels=2;
   s.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[3,2,0,0],tier:0};
   const b=fresh(true);b.unit=2;b.unitKey='U003';b.nick='副手B';b.seed=766043;b.verified=true;b.tickets=8;b.levels=2;b.demo=false;
   b.limits={stats:[25,11,8,12,10,9,8,9,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[3,2,0,0],tier:0};
   b.id=uid('pf');b.runId=s.runId;b.branchId=s.branchId;b.trial=false;archive.files.push(b);
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[3,2,0,0],elephant:8,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[3,2,0,0],elephant:8},refTxId:null,undoneBy:null,note:'P13QA'});
   await save('P13QA基线');go(3);
   await until(()=>el('openTeamAllocBtn'),'allocBtn');
   openTeamAllocate();
   await until(()=>el('runTeamOptBtn'),'optBtn');
   el('allocTier0').value=4;el('allocTier0').dispatchEvent(new Event('change'));
   el('specialOk0').checked=true;
   await runTeamOptimize();
   await until(()=>teamAllocState?.report?.balanced,'optDone');
   verify(teamAllocState.report.balanced.spentStock[0]<=3&&currentBranch().inventory.stock[0]===3,'previewZeroSpend');
   await adoptTeamPlan('priority');
   await until(()=>!savingAction&&!!archive.files[0].goal&&!!archive.files[1].goal,'adopted');
   verify(currentBranch().inventory.stock[0]===3,'adoptZeroSpend');
   go(4);await until(()=>planned?.steps[0].exam&&el('nextButton'),'exam');
   await settle(planned.steps[0],0,false);
   verify(currentBranch().inventory.elephant===7&&currentBranch().inventory.stock[0]===3,'spend');
   status('P13-QA-ALLOC-ADOPT')
  }else{
   verify(archive.files.length===2&&!!archive.files[0].goal&&!!archive.files[1].goal&&currentBranch().inventory.stock[0]===3,'persisted');
   verify(currentBranch().inventory.elephant===7&&s.goal.resourceTier===4,'special');
   await undo();
   verify(currentBranch().inventory.elephant===8&&currentBranch().inventory.stock[0]===3&&s.tickets===8,'refund');
   s.kit={...draftKit(),stage:1,route:2,fame:10,confirmed:catalog.jobs.map((_,i)=>i)};
   const rep=await rpc('plan',buildPlanRpc(s,{swapMode:'all',levels:5,tickets:0,weights:s.weights,swaps:3,limits:effectiveLimits(s)}));
   verify(rep.pool.length>5&&rep.route.steps.length===5&&rep.route.score>=rep.baseline.score,'planMulti');
   status('P13-QA-ALLOC-PERSIST')
  }
 }catch(e){status('P13-FAIL-'+e.message.slice(0,30))}
}
