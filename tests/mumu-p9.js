// Isolated package only. Start twice to verify P9 migration, shared inventory, atomic tx, restart, safe undo & runs.
async function exerciseP9(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){
   if(test())return;
   await new Promise(resolve=>setTimeout(resolve,80))
  }
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(archive.branches.length===1&&currentBranch().inventory.mode==='legacy'){
   verify(s.demo&&lv()===14&&s.rows.length===6,'fixture');
   // Setup two official profiles each with legacy stock 4
   s.seed=1266728945;s.verified=true;s.tickets=8;
   s.limits={stats:[28,10,10,10,10,10,10,10,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[4,2,1,0],tier:0};
   const b=fresh(true);b.unit=2;b.unitKey='U003';b.nick='凯伊B';b.seed=1266728945;b.verified=true;b.tickets=8;b.demo=false;
   b.limits={stats:[25,11,8,12,10,9,8,9,10],caps:[99,99,99,99,99,99,99,99,99],minimums:zero(),stock:[4,1,0,0],tier:0};
   archive.files.push(b);await save('QA双人');go(3);
   await until(()=>el('enableSharedBtn'),'enableBtn');
   el('enableSharedBtn').click();
   await until(()=>el('p9ConfirmShare'),'shareModal');
   verify(el('p9Share0').value==='','noAutoSum');
   el('p9Share0').value='3';el('p9Share1').value='2';el('p9Share2').value='1';el('p9Share3').value='0';el('p9Share4').value='2';
   el('p9ConfirmShare').click();
   await until(()=>!savingAction&&currentBranch().inventory.mode==='shared','sharedOn');
   verify(currentBranch().inventory.stock[0]===3&&archive.files[0].legacyStock[0]===4&&archive.files[1].legacyStock[0]===4,'sharedConfirmed');
   // Both adopt 1-exam goal, A spends 1 (3->2), B spends 1 (2->1)
   const g={kind:'save',parts:[1],minimum:0,required:[],index:0,waits:[1],limited:false};
   archive.files[0].goal=clone(g);archive.files[1].goal=clone(g);
   await save('QA双目标');go(4);
   await until(()=>!savingAction&&planned&&el('nextButton'),'readyA');
   el('nextButton').click();el('failed').click();
   await until(()=>!savingAction&&s.done.length===1,'spentA');
   verify(currentBranch().inventory.stock[0]===2,'afterA');
   pick(1);await writing;
   await until(()=>!savingAction&&planned&&el('nextButton'),'readyB');
   el('nextButton').click();el('failed').click();
   await until(()=>!savingAction&&s.done.length===1,'spentB');
   verify(currentBranch().inventory.stock[0]===1,'afterB');
   // Pin checkpoint & create trial branch (must stay isolated from official stock)
   go(3);el('pinCpBtn').click();await until(()=>el('p9SaveCp'),'pinModal');
   el('p9CpNote').value='QA关键点';el('p9SaveCp').click();
   await until(()=>!savingAction&&branchCheckpoints().some(c=>c.pinned&&c.reason==='QA关键点'),'pinned');
   const mainId=currentBranch().id;
   el('newBranchBtn').click();await until(()=>el('p9BrTrial'),'brModal');
   el('p9BrName').value='QA试算分支';el('p9BrTrial').click();
   await until(()=>!savingAction&&currentBranch().kind==='trial','trialBr');
   await switchBranch(mainId);await until(()=>!savingAction&&currentBranch().id===mainId,'backMain');
   verify(currentBranch().inventory.stock[0]===1,'still1');
   status('P9-QA-SHARE-TX')
  }else{
   // Second launch after cold restart: verify persistence, safe undo of A keeping B intact, and clean new run!
   verify(archive.schemaVersion===2&&archive.branches.length===2&&currentBranch().inventory.stock[0]===1,'persisted');
   verify(branchCheckpoints().some(c=>c.pinned&&c.reason==='QA关键点'),'cpPersisted');
   const bSeed=archive.files[1].seed,bDone=archive.files[1].done.length;
   verify(bDone===1,'bKept');
   pick(0);await writing;
   await until(()=>!savingAction&&el('undoAction'),'undoReady');
   await undo();
   await until(()=>!savingAction&&s.done.length===0,'undoneA');
   verify(currentBranch().inventory.stock[0]===2&&s.seed===1266728945&&archive.files[1].seed===bSeed&&archive.files[1].done.length===1,'safeUndo');
   go(3);el('newRunBtn').click();await until(()=>el('p9CreateRun'),'runModal');
   el('p9RunName').value='二周目';el('p9CreateRun').click();
   await until(()=>!savingAction&&archive.runs.length===2&&currentRun().name==='二周目','newRun');
   verify(currentBranch().inventory.mode==='legacy'&&s.seed===null&&s.rows.length===0,'cleanRun');
   status('P9-QA-UNDO-CP')
  }
 }catch(e){status('P9-FAIL-'+e.message.slice(0,30))}
}
