// Isolated Android QA, synthetic checkpoint migration only.
async function exerciseP15(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(archive.files.length===1){
   const files=Array.from({length:20},(_,i)=>({...fresh(true),unitKey:'U004',nick:'合成队员'+i,seed:1266728945+i,verified:true,tickets:8,levels:2,
     limits:{stats:[28,10,10,10,10,10,10,10,10],caps:Array(9).fill(99),minimums:zero(),stock:[8,0,0,0],tier:0}}));
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files});
   s=archive.files[0];const b=currentBranch();
   for(let i=0;i<320;i++){
    const f=archive.files[i%20];f.done.push({...remember(false),skips:0});appendCheckpoint(archive,b,f.id,'模拟升级')
   }
   verify(backupBytes(archive)>EXPORT_BYTES,'v2-size');
   await rpc('save',{archive,reason:'合成迁移基线'});
   status('P15-QA-V2-WRITE')
  }else{
   verify(archive.files.length===20&&archive.files.every(f=>f.done.length===16),'members');
   verify(archive.checkpoints.length===80&&packArchive(archive).profilePool.length===99,'checkpoints');
   verify(backupBytes(packArchive(archive))<1024*1024,'size');
   const history=await rpc('history');
   if(s.nick==='迁移后'){
    verify(history[0]?.reason==='合成迁移后','restart');
    const previous=JSON.parse(await rpc('snapshot',{snapshot:history[0].id}));
    verify(previous.schemaVersion===3&&previous.profilePool.length===99,'stored');
    status('P15-QA-V3-READ')
   }else{
    verify(history[0]?.reason==='旧版迁移前','migration');
    const raw=await rpc('snapshot',{snapshot:history[0].id});
    verify(JSON.parse(raw).schemaVersion===2&&backupBytes(JSON.parse(raw))>EXPORT_BYTES,'original');
    verify(JSON.stringify(validateArchive(raw).checkpoints)===JSON.stringify(archive.checkpoints),'roundtrip');
    s.nick='迁移后';await save('合成迁移后');await save('重复保存');
    status('P15-QA-V3-MIGRATE')
   }
  }
 }catch(e){status('P15-FAIL-'+e.message.slice(0,30))}
}
