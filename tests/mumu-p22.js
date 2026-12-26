// P22 synthetic Android QA. Check access gates and independent recovery.
async function exerciseP22(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(s.seed==null){
   s.seed=1266728945;s.verified=true;s.kit={jobs:[6],mounts:[],stage:1,fame:8,route:1,levels:1,minimum:0,elephant:0,required:[]};
   await save('QA');go(7);openAtlas();el('atlasRoute').value=4;drawAtlas();
   document.querySelector('[data-quest="goods4"]').click();await saveAtlas();
   const rep=await rpc('plan',buildPlanRpc(s,{levels:2,tickets:0,weights:s.weights,limits:null,swaps:2,swapMode:'all'}));
   verify(rep.pool.length===3&&s.kit.jobs.length===1,'pool');status('P22-QA-ATLAS')
  }else{
   verify(atlasLog(s).includes('goods4')&&s.kit.jobs.length===1,'persist');status('P22-QA-RESTART')
  }

 }catch(e){status('P22-FAIL-'+e.message.slice(0,30))}
}
