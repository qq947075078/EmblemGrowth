// P23 synthetic Android QA. Check access gates and independent recovery.
async function exerciseP23(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(s.seed==null){
   s.seed=1266728945;s.verified=true;s.kit={jobs:[6],mounts:[],stage:1,fame:6,route:1,levels:1,minimum:0,elephant:0,required:[]};
   await save('QA');go(11);el('tlEnd').value=40;el('tlBudget').value=1;addTimelinePoint();
   el('tlLevel0').value=23;el('tlFame0').value=8;document.querySelector('[data-tjob="30"]').click();
   await runTimeline(true);
   verify(s.timeline?.points[0].level===23&&s.kit.fame===6&&[...el('tlResult').querySelectorAll('.tlPhase b')].map(b=>b.textContent.split(' ')[0]).join()==='Lv.14,Lv.23,Lv.35','timeline');status('P23-QA-TIMELINE')
  }else{
   go(11);verify(el('tlLevel0')?.value==='23'&&s.kit.jobs.length===1,'persist');status('P23-QA-RESTART')
  }

 }catch(e){status('P23-FAIL-'+e.message.slice(0,30))}
}
