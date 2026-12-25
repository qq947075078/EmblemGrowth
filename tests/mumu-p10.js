// Isolated package only. Tests P10 stability: rapid multi-tab switch, WAL persistence across abrupt force-stop, checkpoint pruning.
async function exerciseP10(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(branchCheckpoints().length<5){
   s.seed=1266728945;s.verified=true;s.tickets=20;
   s.kit={jobs:[6,12,13],mounts:[{id:'RID_ロシナン',bond:5}],stage:1,fame:5,elephant:5,levels:5,minimum:0,required:[]};
   s.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[10,5,2,0],tier:0};
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[10,5,2,0],elephant:5,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,before:{stock:[0,0,0,0],elephant:0},after:{stock:[10,5,2,0],elephant:5},refTxId:null,undoneBy:null,note:'P10QA'});
   for(let i=0;i<3;i++)appendCheckpoint(archive,br,s.id,'P10关键'+i,true);
   for(let i=0;i<22;i++)appendCheckpoint(archive,br,s.id,'P10自动'+i,false);
   await save('P10压测存档');
   // Rapid tab cycle across all 10 tabs
   for(const t of [3,0,1,9,2,6,7,8,5,4])go(t);
   await until(()=>!savingAction&&planned&&el('nextButton'),'homeReady');
   status('P10-QA-STRESS-OK')
  }else{
   // Post abrupt force-stop cold start: verify SQLite WAL durability & intact checkpoints/inventory!
   const cps=branchCheckpoints();
   verify(cps.filter(c=>c.pinned).length===3&&cps.length===25,'cpIntact');
   verify(currentBranch().inventory.stock[0]===10&&s.seed===1266728945,'walDurable');
   go(9);await until(()=>manualDraft?.report?.rows?.length===10,'manualOk');
   status('P10-QA-RECOVER-OK')
  }
 }catch(e){status('P10-FAIL-'+e.message.slice(0,30))}
}
