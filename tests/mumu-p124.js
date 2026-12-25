// Isolated package only. Runs a real full 2^31 seed search + RPC smoke checks inside Android Mono LLVM AOT on MuMu.
async function exerciseP124(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  // Warm up quick search with floor=0 so it does not seed the floor=2 cursor cache
  await rpc('search',{full:false,...observations(),floor:0,threads:0});
  // Measure 100% uncached full 2,147,483,648 seed scan on Android Mono LLVM AOT
  const t0=performance.now();
  const res=await rpc('search',{full:true,...observations(),threads:0});
  const ms=Math.round(performance.now()-t0);
  verify(res.complete&&res.scanned===2147483648&&res.total===1&&res.samples[0].start===766043&&res.samples[0].current===1266728945,'fullSearch');
  // Smoke-test save + plan RPCs under TrimMode=partial Release AOT
  s.seed=1266728945;s.verified=true;await save('P124QA');
  const rep=await rpc('plan',{seed:s.seed,rates:s.rates,floor:s.floor,levels:5,tickets:2,weights:s.weights,swaps:0});
  verify(rep?.route?.steps?.length>=5,'planRpc');
  status('P124-QA-OK-'+ms+'ms-'+(prefs.cores||0)+'c');
 }catch(e){status('P124-FAIL-'+String(e.message||e).slice(0,36))}
}
