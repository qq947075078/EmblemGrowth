// Isolated package. Verify qualification gate, threshold, persistence and undo.
async function exerciseP14(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(!s.done.length){
   s.seed=1266728945;s.verified=true;s.tickets=0;s.levels=2;s.swaps=2;s.swapMode='all';
   s.kit={jobs:[6],mounts:[],stage:1,levels:2,fame:10,route:2,confirmed:catalog.jobs.map((_,i)=>i),elephant:0,minimum:0,required:[]};
   await save('QA');go(2);
   await until(()=>planned?.pool&&el('route')?.innerText.includes('仅供试算'),'guard');
   verify(planned.pool.every(c=>allowedJob(catalog.jobs[c.job],1)),'eligibility');
   await advance();verify(!s.done.length,'blocked');
   go(3);s.base=28;s.job=13;s.kit.jobs=[13];s.swaps=0;s.swapMode='kit';s.levels=4;s.seed=2;
   s.rates=await rpc('setup',{unit:s.unit,job:13,animal:'',bond:0,bonus:0});
   await save('QA threshold');go(4);
   await until(()=>planned?.afterFirst?.bonus===1&&el('nextButton'),'threshold');
   await advance();verify(current(s).bonus===1&&lv()===35,'adopt');
   status('P14-QA-PLAN-ADOPT')
  }else{
   verify(lv()===35&&current(s).bonus===1&&s.swaps===0,'persist');
   await undo();verify(lv()===34&&current(s).bonus===0&&s.seed===2,'refund');
   status('P14-QA-PLAN-PERSIST')
  }
 }catch(e){status('P14-FAIL-'+e.message.slice(0,30))}
}
