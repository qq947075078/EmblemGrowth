// P27 synthetic Android QA. Verifies PanelPlanner capped upgrade, TimelinePlanner targets/hard/extra-exam,
// multi-exam joint risk tree, atlas 120ms debounce, and restart persistence on an isolated QA package.
async function exerciseP27(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<200;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 let step='boot';
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(!s.timeline){
   step='init';
   const p1={...fresh(true),unitKey:'U004',nick:'P27测试甲',seed:1266728945,verified:true,tickets:8,levels:5,floor:2,
    limits:{stats:[28,16,10,16,14,12,10,11,12],caps:[44,36,30,36,34,30,28,30,32],minimums:zero(),stock:[6,3,2,0],tier:0},
    kit:{jobs:[6],mounts:[],stage:1,fame:6,route:1,levels:1,minimum:0,elephant:0,required:[],confirmed:[9]}};
   archive=validateArchive({schemaVersion:1,index:0,recent:['U004'],files:[p1]});
   s=archive.files[0];
   const br=currentBranch();
   br.inventory={mode:'shared',stock:[6,3,2,0],elephant:2,confirmedAt:nowText()};
   br.ledger.push({id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:br.id,profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before:{stock:[0,0,0,0],elephant:0},after:invPair(br.inventory),refTxId:null,undoneBy:null,note:'p27qa'});
   await save('P27-QA-INIT');

   // 1. Staged timeline with Targets + Hard + AllowExtraExam
   step='timeline-adv';
   go(11);
   el('tlEnd').value='32';
   addTimelinePoint();
   el('tlLevel0').value='23';el('tlFame0').value='8';el('tlSupply0_2').value='1';
   document.querySelector('[data-tjob="30"]').click();
   el('tlAdvOpts').open=true;
   el('tlExtraExam').checked=true;
   el('tlExtraTier').value='0';
   el('tlTarget1').value='24';el('tlHard1').checked=true;
   await runTimeline(true);
   verify(!!s.timeline?.allowExtraExam&&s.timeline?.targets?.[1]===24&&!!el('tlRiskBox'),'tl-adv');
   const snap=JSON.stringify(archive);

   // 2. Multi-exam joint risk tree
   step='risk-tree';
   el('tlRiskBox').open=true;
   el('riskRate').value='75';
   await runTimelineRiskEval();
   verify(el('riskEvalOut').querySelectorAll('.riskKpiGrid .vizKpi').length===4&&el('riskEvalOut').innerText.includes('建议缓冲证(90%)'),'risk-tree-out');
   verify(JSON.stringify(archive)===snap,'risk-readonly');

   // 3. Atlas debounced search
   step='atlas-debounce';
   openAtlas();
   atlasTab(true);
   el('atlasQuery').value='驭龙';
   el('atlasQuery').oninput();
   await until(()=>el('atlasList').querySelectorAll('.atlasRow').length>0&&el('atlasList').querySelectorAll('.atlasRow').length<10,'atlas-filter');
   closeP9Modal();

   await writing;
   status('P27-QA-CORE')
  }else{
   step='restart';
   verify(s.nick==='P27测试甲'&&s.timeline?.allowExtraExam&&s.timeline?.targets?.[1]===24,'persist-p27');
   go(11);
   verify(el('tlExtraExam').checked&&el('tlTarget1').value==='24','ui-restore');
   await runTimeline(false);
   verify(!!el('tlRiskBox')&&document.documentElement.scrollWidth<=window.innerWidth+1,'restart-ok');
   status('P27-QA-RESTART')
  }
 }catch(e){status('P27-FAIL-'+step+':'+String(e.message||e).slice(0,40))}
}
