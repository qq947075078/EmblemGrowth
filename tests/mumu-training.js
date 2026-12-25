// Isolated package only. Start twice to validate a persisted in-flight training goal.
async function exerciseTraining(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){
   if(test())return;
   await new Promise(resolve=>setTimeout(resolve,80))
  }
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 const ready=()=>!savingAction&&planned&&el('nextButton');
 async function takeExam(count){
  el('nextButton').click();el('failed').click();
  await until(()=>ready()&&s.done.length===count,'exam'+count)
 }
 try{
  verify(s.demo&&lv()===14&&s.rows.length===6,'fixture');
  if(archive.files.length===1&&s.seed==null){
   go(1);el('given').value='1266728945';manual();await writing;go(8);
   el('endLevel').value=15;
   for(let i=0;i<9;i++)el('from'+i).value=i?10:28;
   for(const i of [1,3]){el('aim'+i).value=11;el('mustEnd'+i).checked=true}
   await solveTraining();
   verify(trainingReport?.r.extra?.exams===6&&!el('adopt-best'),'deficit');
   el('trainBudget').value=8;el('limStock').click();el('limCount0').value=8;
   await solveTraining();
   verify(trainingReport?.r.best.exams===6&&trainingReport.r.best.gap===0&&el('adopt-best'),'best');
   await adoptTraining('best');await until(ready,'adopt');
   await takeExam(1);
   verify(s.goal.waits[0]===5&&s.limits.stock[0]===7&&s.tickets===7,'spent');
   status('P8-QA-GAP-6')
  }else{
   await until(ready,'resume');
   verify(s.goal.waits[0]===5&&s.limits.stock[0]===7&&s.tickets===7,'restore');
   await undo();await until(ready,'undo');
   verify(s.seed===1266728945&&s.goal.waits[0]===6&&s.limits.stock[0]===8&&s.tickets===8,'refunded');
   for(let i=1;i<=6;i++)await takeExam(i);
   el('nextButton').click();
   await until(()=>!savingAction&&lv()===15,'level');
   verify(s.goal.index===1&&s.limits.stats[1]===11&&s.limits.stats[3]===11&&s.limits.stock[0]===2&&s.tickets===2,'target');
   status('P8-QA-UNDO-END')
  }
 }catch(e){status('P8-FAIL-'+e.message.slice(0,30))}
}
