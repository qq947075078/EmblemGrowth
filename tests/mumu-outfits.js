// Embedded only by the isolated QA build. This script never runs in the production app.
async function exerciseOutfits(){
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
   go(1);el('given').value='1266728945';manual();await writing;go(7);
   el('own12').click();el('own13').click();
   const horse=mountList().findIndex(a=>a.type==='马');
   el('beast'+horse).click();setBond(horse,5);
   el('stage').value=1;el('fame').value=5;el('rigLevels').value=3;
   el('limStock').click();el('limCount1').value=2;
   await rankKit(false);
   verify(wardrobe.report.rows.length===5,'five');
   verify(!wardrobe.report.rows.some(o=>o.config.job===9),'locked');
   rigMode(true);el('testJob').value='9';examRules();el('eligible7').checked=true;el('chance7').value=100;
   await reviewExam();
   verify(!!el('pass7'),'review');
   await finishExam(true);
   await until(()=>!savingAction&&wardrobe.report&&s.done.length===1,'pass');
   verify(s.kit.jobs.includes(9)&&s.limits.stock[1]===1&&s.seed===1805194780&&wardrobe.report.rows.length===6,'six');
   status('P7-QA-PASS-6')
  }else{
   await until(()=>el('nextButton'),'resume');
   verify(s.kit.jobs.includes(9)&&s.limits.stock[1]===1&&s.tickets===3,'restore');
   await undo();
   verify(s.seed===1266728945&&s.limits.stock[1]===2&&!s.kit.jobs.includes(9)&&s.tickets===4,'undo');
   go(7);await until(()=>wardrobe.report,'rank');
   const idx=wardrobe.report.rows.findIndex(o=>o.config.job===13&&o.config.bond===5);
   verify(idx>=0,'horse');await useOutfit(idx);
   await until(()=>s.goal&&el('nextButton')&&planned,'adopt');
   el('nextButton').click();
   await until(()=>!savingAction&&s.goal.index===1&&planned,'upgrade');
   verify(lv()===15&&s.current.job===13&&s.current.bond===5&&s.tickets===4&&exams(s)===0&&s.limits.stock[1]===2,'free');
   status('P7-QA-UNDO-FREE')
  }
 }catch(e){status('P7-FAIL-'+e.message.slice(0,30))}
}
