// P14.5 synthetic Android QA. Verify unlimited planning never commits to the archive.
async function exerciseP145(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(s.seed==null){
   s.seed=1266728945;s.verified=true;s.tickets=0;s.levels=5;s.swaps=0;
   s.limits={stats:[28,10,10,10,10,10,10,10,10],caps:Array(9).fill(99),minimums:zero(),stock:[0,0,0,0],tier:0};
   s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:0,elephant:0,minimum:0,required:[]};
   await save('QA');go(2);
   verify(el('openFree'),'entry');el('openFree').click();
   const before=JSON.stringify(archive);
   await runFree();
   verify(freeSession?.best?.score===80&&freeSession.best.exams===276&&freeSession.best.changes===3,'weighted');
   freeMode(true);el('freeScope').value='current';el('freeT1').value=5;el('freeT3').value=3;
   await runFree();
   verify(freeSession.best.score===8&&freeSession.best.exams===14,'target');
   verify(before===JSON.stringify(archive)&&!planned,'state');
   status('P145-QA-FREE-SCAN')
  }else{
   verify(s.seed===1266728945&&!s.done.length&&!s.tickets&&s.limits.stock.every(x=>x===0)&&!s.goal,'persist');
   go(10);verify(el('freeResult').textContent==='','clean');
   status('P145-QA-FREE-RESTART')
  }
 }catch(e){status('P145-FAIL-'+e.message.slice(0,30))}
}
