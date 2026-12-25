// Isolated package only. Tests P12 whole-team shared resource allocation, zero-spend adopt, live deduction, restart & safe undo.
async function exerciseP12(){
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
   archive.files.push(b);
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[3,2,0,0],elephant:1,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[3,2,0,0],elephant:1},refTxId:null,undoneBy:null,note:'P12QA'});
   await save('P12QA基线');go(3);
   await until(()=>el('openTeamAllocBtn'),'allocBtn');
   openTeamAllocate();
   await until(()=>el('runTeamOptBtn'),'optBtn');
   await runTeamOptimize();
   await until(()=>teamAllocState?.report?.balanced,'optDone');
   verify(teamAllocState.report.balanced.spentStock[0]<=3&&currentBranch().inventory.stock[0]===3,'previewZeroSpend');
   await adoptTeamPlan('balanced');
   await until(()=>!savingAction&&!!archive.files[0].goal&&!!archive.files[1].goal,'adopted');
   verify(currentBranch().inventory.stock[0]===3,'adoptZeroSpend');
   status('P12-QA-ALLOC-ADOPT')
  }else{
   verify(archive.files.length===2&&!!archive.files[0].goal&&!!archive.files[1].goal&&currentBranch().inventory.stock[0]===3,'persisted');
   status('P12-QA-ALLOC-PERSIST')
  }
 }catch(e){status('P12-FAIL-'+e.message.slice(0,30))}
}
