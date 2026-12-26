// P28 synthetic Android QA. Verifies 5-step onboarding stepper, direct Workbench jump,
// offline Canvas PNG share card + summary, and 12-member team summary/shortage HUD.
async function exerciseP28(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<200;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 let step='boot';
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(archive.files.length<3){
   step='onboard';
   const f={...fresh(true),unitKey:'U004',nick:'P28新手甲',solved:{total:1,scanned:2147483648,complete:true,samples:[{start:766043,current:1266728945}]}};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[f]});
   s=archive.files[0];await save('P28-QA-INIT');go(4);
   verify(document.querySelectorAll('#onboardStepper .obStep').length===5,'ob-5-steps');

   // Confirm unique seed -> Workbench
   step='adopt-ws';
   adopt(1266728945,true,'end','unique',12);
   await until(()=>tab===12&&el('wsForm'),'ws-open');
   s.kit={jobs:[6],mounts:[],stage:1,levels:1,fame:6,route:1,elephant:0,minimum:0,required:[],confirmed:[9]};
   s.limits={stats:[28,16,10,16,14,12,10,11,12],caps:[44,36,30,36,34,30,28,30,32],minimums:zero(),stock:[2,1,0,0],tier:0};
   await save('P28-QA-WS');
   el('wsEnd').value='22';
   await runWorkshop();
   await until(()=>el('wsShareCardBtn'),'ws-done');

   // Offline PNG share card
   step='share-card';
   openShareCardModal();
   await until(()=>el('shareCardPreview')?.src.startsWith('data:image/png;base64,'),'png-ready');
   verify(el('shareCardPreview').src.length>5000&&el('shareTextOut').value.includes('【纹章助手战报】'),'share-valid');
   closeP9Modal();

   // Team summary + shortage warning
   step='team-hud';
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[1,1,0,0],elephant:0,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before:{stock:[0,0,0,0],elephant:0},after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'p28qa'});
   const m2={...fresh(false),id:uid('p'),runId:br.runId,branchId:br.id,unit:1,unitKey:catalog.units[1].portrait,
    nick:'缺证测试员',seed:1266728946,verified:true,tickets:4,limits:{stats:null,caps:null,minimums:zero(),stock:[1,1,0,0],tier:0},
    goal:{kind:'max',parts:[1,1,1],required:[],minimum:0,index:0,waits:[3,0,0],limited:false}};
   const m3={...fresh(false),id:uid('p'),runId:br.runId,branchId:br.id,unit:2,unitKey:catalog.units[2].portrait,
    nick:'充足测试员',seed:1266728947,verified:true,tickets:4,limits:{stats:null,caps:null,minimums:zero(),stock:[1,1,0,0],tier:0},
    goal:{kind:'max',parts:[1,1,1],required:[],minimum:0,index:0,waits:[0,1,0],limited:false}};
   archive.files.push(m2,m3);
   await save('P28-QA-TEAM');
   go(3);
   verify(!!el('teamSummaryBar')&&!!document.querySelector('.team .p9Tag.warn')&&!!document.querySelector('.team .p9Tag.ok'),'team-warn');
   await writing;
   status('P28-QA-UX')
  }else{
   step='restart';
   verify(archive.files.length===3&&s.seed===1266728945,'persist-p28');
   go(3);
   verify(el('teamSummaryBar').innerText.includes('缺证预警')&&document.documentElement.scrollWidth<=window.innerWidth+1,'restart-hud');
   status('P28-QA-RESTART')
  }
 }catch(e){status('P28-FAIL-'+step+':'+String(e.message||e).slice(0,40))}
}
