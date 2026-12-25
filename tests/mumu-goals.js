// Only embedded by tools/qa-p6.cjs in a different Android application ID.
async function exerciseGoals(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){
   if(test())return;
   await new Promise(resolve=>setTimeout(resolve,80))
  }
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  verify(s.demo&&lv()===14&&s.rows.length===6,'fixture');
  if(archive.files.length===1&&s.seed==null){
   go(1);el('given').value='1266728945';manual();
   await writing;
   go(6);el('must1').click();el('must3').click();el('minimum').value=2;
   await compareGoals();
   verify(el('comparison').textContent.includes('还差 2 次')&&!el('use-save'),'gap');
   el('allowance').value=8;
   await compareGoals();
   verify(el('use-perfect')&&comparison.r.cards.map(c=>c.option.exams).join()==='6,6,8,8','choices');
   el('use-perfect').click();
   await until(()=>s.goal&&el('nextButton'),'adopt');
   verify(el('next').textContent.includes('还需考 8 次'),'countdown');
   el('nextButton').click();
   await until(()=>!savingAction&&s.tickets===7&&el('nextButton'),'exam');
   verify(s.goal.waits[0]===7&&exams(s)===1,'first');
   status('P6-QA-EXAM-7')
  }else{
   await until(()=>s.goal&&el('nextButton'),'resume');
   verify(s.tickets===7&&s.goal.waits[0]===7&&exams(s)===1,'restore');
   el('undoAction').click();
   await until(()=>!savingAction&&s.tickets===8&&el('nextButton'),'undo');
   verify(s.seed===1266728945&&s.goal.waits[0]===8&&exams(s)===0,'restored');
   await endGoal();document.querySelector('[data-mode="2"]').click();
   el('parts').value='2,1';el('minimum').value=0;el('allowance').value=0;
   await compareGoals();await useGoal('save');
   await until(()=>el('nextButton')&&s.goal,'split');
   el('nextButton').click();
   await until(()=>!savingAction&&lv()===15&&planned&&el('nextButton'),'level');
   verify(s.goal.index===1&&!planned.steps[0].exam&&!planned.steps[0].alternate,'lock');
   status('P6-QA-UNDO-LOCK')
  }
 }catch(e){status('P6-FAIL-'+e.message.slice(0,25))}
}
