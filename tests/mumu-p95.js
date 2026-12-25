// Isolated package only. Start twice to verify P9.5 Manual Workbench + P9 shared ledger persistence & undo.
async function exerciseP95(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(!s.goal){
   s.seed=1266728945;s.verified=true;s.tickets=8;
   s.kit={jobs:[6,12,13],mounts:[{id:'RID_ロシナン',bond:5}],stage:1,fame:5,elephant:0,levels:5,minimum:0,required:[]};
   s.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[6,2,0,0],tier:0};
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[6,2,0,0],elephant:0,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[6,2,0,0],elephant:0},refTxId:null,undoneBy:null,note:'P9.5QA'});
   await save('P9.5QA基线');go(9);
   await until(()=>manualDraft?.report?.rows?.length===10,'raw10');
   addManualExam(0);
   await until(()=>manualDraft?.report?.totalExams===1,'skip1');
   applyManualGear(0,13,'RID_ロシナン',5,false);
   await until(()=>manualDraft?.report?.rows?.[1]?.config?.job===13,'switch13');
   verify(currentBranch().inventory.stock[0]===6,'previewZeroSpend');
   await adoptManual();
   await until(()=>!savingAction&&planned&&el('nextButton'),'homeExam');
   el('nextButton').click();el('failed').click();
   await until(()=>!savingAction&&s.done.length===1,'examDone');
   verify(currentBranch().inventory.stock[0]===5,'spent1');
   status('P95-QA-MANUAL-ADOPT')
  }else{
   await until(()=>!savingAction&&planned&&el('nextButton'),'resumeLevel');
   verify(currentBranch().inventory.stock[0]===5&&s.goal.manual.gear[0].job===13,'persisted');
   el('nextButton').click();
   await until(()=>!savingAction&&lv()===15,'leveled');
   verify(current(s).job===13,'switchedJob');
   await undo();await until(()=>!savingAction&&lv()===14,'undoLevel');
   await undo();await until(()=>!savingAction&&s.done.length===0,'undoExam');
   verify(currentBranch().inventory.stock[0]===6&&current(s).job===6,'refunded');
   status('P95-QA-MANUAL-UNDO')
  }
 }catch(e){status('P95-FAIL-'+e.message.slice(0,30))}
}
