// P21 synthetic Android QA. Check access gates and independent recovery.
async function exerciseP21(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(s.seed==null){
   s.seed=1266728945;s.verified=true;s.kit={jobs:[6],mounts:[],stage:1,fame:6,route:2,confirmed:[9,19,34],levels:1,minimum:0,elephant:0,required:[]};
   await save('QA');go(2);
   const rep=await rpc('plan',buildPlanRpc(s,{levels:2,tickets:0,weights:s.weights,limits:null,swaps:2,swapMode:'all'}));
   verify(rep.pool.some(c=>c.job===9)&&!rep.pool.some(c=>[19,34].includes(c.job)),'route');
   openProgressSync();el('syncLevel').value=17;el('syncMin').value=2;el('syncMax').value=2;await findProgress();
   verify(syncDraft.result,'locate');await useProgress();verify(s.trial&&lv()===17,'adopt');status('P21-QA-PROGRESS')
  }else{
   verify(s.trial&&lv()===17&&archive.files[0].seed===1266728945,'persist');status('P21-QA-RESTART')
  }

 }catch(e){status('P21-FAIL-'+e.message.slice(0,30))}
}
