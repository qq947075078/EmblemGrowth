// P17 isolated package.
async function exerciseP17(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(archive.files.length===1){
    const files=Array.from({length:12},(_,i)=>({...fresh(true),unitKey:'U004',nick:'测试队员'+(i+1),seed:1266728945+i,verified:true,tickets:8,levels:2,
     limits:{stats:[28,10,10,10,10,10,10,10,10],caps:Array(9).fill(99),minimums:zero(),stock:[8,0,0,0],tier:0}}));
    archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files});
    s=archive.files[0];const b=currentBranch();
    b.inventory={mode:'shared',stock:[8,0,0,0],elephant:8,confirmedAt:nowText()};
    b.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:b.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
     before:{stock:[0,0,0,0],elephant:0},after:invPair(b.inventory),refTxId:null,undoneBy:null,note:'review'});
    await save('QA');go(3);
    prefs.theme='dark';applyTheme();
    verify(document.body.classList.contains('night')&&document.querySelectorAll('.memberInfo').length===12,'roster');
    verify([...document.querySelectorAll('.member')].every(m=>m.scrollWidth<=m.clientWidth+1),'row-width');
    openTeamAllocate();
    verify(el('runTeamOptBtn').getBoundingClientRect().bottom<=innerHeight,'button');
    await runTeamOptimize();verify(document.querySelectorAll('.allocCompare').length===3,'result');
    await adoptTeamPlan('priority');verify(!!el('allocSuccess')&&currentBranch().inventory.stock[0]===8,'adopt');
    quickProfiles();await quickPick(11);verify(s.nick==='测试队员12','switch');
    status('P17-QA-UI-TEAM')
  }else{
    verify(archive.files.length===12&&s.nick==='测试队员12'&&s.goal&&currentBranch().inventory.stock[0]===8,'restart');
    await until(()=>el('next')?.querySelector('.stepEffect'),'effect');
    await until(()=>document.querySelector('.dock .primary'),'home');
    const r=document.querySelector('.dock .primary').getBoundingClientRect();
    verify(r.top>=0&&r.bottom<=document.querySelector('nav').getBoundingClientRect().top+1,'dock');
    status('P17-QA-UI-HOME')
  }
 }catch(e){status('P17-FAIL-'+e.message.slice(0,30))}
}
