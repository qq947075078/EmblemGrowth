// P29 synthetic Android QA. Verifies Status Panel OCR, cross-stage team scheduling,
// offline vector crest avatar toggle persistence, and restart recovery on isolated QA package.
async function exerciseP29(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<200;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 let step='boot';
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(!s.limits?.stats||s.limits.stats[0]!==38){
   step='init';
   const p1={...fresh(true),unitKey:'U004',nick:'P29测试甲',seed:1266728945,verified:true,tickets:4,levels:3,floor:2};
   const p2={...fresh(false),id:uid('p'),unitKey:'U002',nick:'P29延后乙',seed:1266728946,verified:true,tickets:4,levels:3,floor:2};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[p1,p2]});
   s=archive.files[0];
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[1,0,0,0],elephant:0,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before:{stock:[0,0,0,0],elephant:0},after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'p29qa'});
   await save('P29-QA-INIT');

   // 1. Status panel OCR (synthetic explicit test via rpc)
   step='status-ocr';
   openStatusPanelOcr();
   const rep=await rpc('ocrStatus',{fileName:'qa-status.png',imageWidth:1280,imageHeight:720,
    explicitStats:[38,24,15,29,27,21,16,22,19],explicitStatConfidences:[95,95,40,95,95,95,95,95,95],
    explicitCaps:[62,46,38,48,45,42,36,40,44],explicitCapConfidences:[95,95,95,95,95,95,95,95,95]});
   verify(rep.stats[0]===38&&rep.stats[2]===-1&&rep.caps[0]===62,'ocr-status-low');
   statusOcrState={profileId:s.id,report:rep};
   renderStatusOcrResult();
   el('stOcrVal2').value='15';
   await commitStatusOcr();
   verify(s.limits?.stats?.[0]===38&&s.limits?.stats?.[2]===15,'ocr-status-commit');

   // 2. Cross-stage whole-team scheduling with future supply
   step='team-cross';
   go(3);openTeamAllocate();
   el('allocSupplyBox').open=true;
   el('allocSup0').value='3';el('allocSup0').dispatchEvent(new Event('change'));
   el('allocStage1').checked=true;el('allocStage1').dispatchEvent(new Event('change'));
   await runTeamOptimize();
   verify(teamAllocState.report.balanced.totalExams>=1&&currentBranch().inventory.stock[0]===1,'team-cross-ok');
   closeP9Modal();

   // 3. Vector crest avatar toggle persisted in Android Preferences
   step='vector-crest';
   go(5);
   await setting('vectorAvatar',true);
   verify(prefs.vectorAvatar===true&&!!document.querySelector('#hero svg.crestSvg'),'crest-on');
   await writing;
   status('P29-QA-CORE')
  }else{
   step='restart';
   verify(s.limits?.stats?.[0]===38&&prefs.vectorAvatar===true&&!!document.querySelector('#hero svg.crestSvg'),'persist-p29');
   go(3);
   verify(document.querySelectorAll('.team .member svg.crestSvg').length===2&&document.documentElement.scrollWidth<=window.innerWidth+1,'restart-crest');
   status('P29-QA-RESTART')
  }
 }catch(e){status('P29-FAIL-'+step+':'+String(e.message||e).slice(0,40))}
}
