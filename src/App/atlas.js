'use strict';
// Quest completion belongs to the branch. A standalone trial may keep a private copy.
function privateAtlas(p){return p.trial&&branchOf(p).kind==='official'}
function atlasLog(p){
 return (privateAtlas(p)?p.questLog:null)??branchOf(p).questLog??[]
}
function atlasKit(k,p=s){
 const quests=atlasLog(p),excluded=p.atlasExcluded||[];
 return quests.length||excluded.length?{...k,quests,excluded}:k
}
function questUnlocked(j,k,log){
 return j.certificate!==5&&catalog.quests.some(q=>log.includes(q.key)&&q.jobs.includes(j.code)&&
  (q.route===5?k.stage>=4:k.stage>=3||q.route!==k.route||k.fame>=q.fame))
}
function atlasEntry(){
 return '<button class="freeEntry" id="openAtlas" onclick="openAtlas()"><b>职业图鉴</b><span id="atlasBadge">解锁任务 '+atlasLog(s).length+' / '+catalog.quests.length+'　›</span></button>'
}
let atlas=null,atlasSearchTimer=null,atlasLastDraw=0;
function scheduleAtlasDraw(){
 const now=performance.now();
 clearTimeout(atlasSearchTimer);
 if(now-atlasLastDraw>=120){
  atlasLastDraw=now;
  if(atlas&&el('atlasList'))drawAtlas();
 }else{
  atlasSearchTimer=setTimeout(()=>{
   atlasSearchTimer=null;
   atlasLastDraw=performance.now();
   if(atlas&&el('atlasList'))drawAtlas();
  },120);
 }
}
function openAtlas(){
 if(busy||savingAction||restoreBusy)return toast('请等待当前操作完成');
 clearTimeout(atlasSearchTimer);atlasSearchTimer=null;atlasLastDraw=0;
 const k=tab===7&&el('rig')?progressDraft():draftKit();
 atlas={id:s.id,k,log:new Set(atlasLog(s)),excluded:new Set(s.atlasExcluded||[])};
 const route=k.stage>=3?5:k.route||0;
 openP9Modal('职业图鉴 · '+catalog.jobs.length+' 种',
  '<div class="segments"><button id="atlasTasks" onclick="atlasTab(false)">解锁任务</button><button id="atlasJobs" onclick="atlasTab(true)">职业一览</button></div>'+
  '<div id="atlasTaskBar">'+select('atlasRoute','任务来源',['全部路线',...protagonistRoutes.slice(1),'救世篇'],route)+
  '<p class="hint">'+(privateAtlas(s)?'仅此试算档':'同分支共享任务，角色资格各自登记')+'。只勾选已经完成的任务。未设篇章时只比较个人资格。全职业试算会比较解锁职业，仍需核实技能、物品和考试结果。舞者请单独登记资格。</p></div>'+
  '<div id="atlasJobBar"><label>搜索职业<input id="atlasQuery" maxlength="30" placeholder="职业名或解锁条件"></label>'+
  select('atlasFilter','筛选',['全部职业','已取得','可参与规划','待核实或受限','已排除'],0)+
  '<p class="hint">智能考证默认武器熟练度足够。可排除本档案无法报考的职业，已取得的资格在配装中管理。</p></div>'+
  '<div id="atlasList"></div><div class="atlasFoot"><small id="atlasCount" aria-live="polite"></small><button class="primary" id="atlasSave" onclick="saveAtlas()">保存图鉴</button></div><p id="atlasError" role="alert"></p>');
 el('atlasRoute').onchange=el('atlasFilter').onchange=drawAtlas;
 el('atlasQuery').oninput=scheduleAtlasDraw;
 atlasTab(false)
}
function atlasTab(jobs){
 clearTimeout(atlasSearchTimer);atlasSearchTimer=null;atlasLastDraw=0;
 atlas.jobs=jobs;
 el('atlasTasks').setAttribute('aria-pressed',!jobs);el('atlasJobs').setAttribute('aria-pressed',jobs);
 el('atlasTaskBar').hidden=jobs;el('atlasJobBar').hidden=!jobs;drawAtlas()
}
function atlasToggle(box){
 if(box.dataset.quest){
  const key=box.dataset.quest,tiers=['supply8','supply10','supply14'],idx=tiers.indexOf(key);
  const keys=idx<0?[key]:box.checked?tiers.slice(0,idx+1):tiers.slice(idx);
  for(const id of keys)box.checked?atlas.log.add(id):atlas.log.delete(id)
 }else{
  const id=catalog.jobs[+box.dataset.skip].code;
  box.checked?atlas.excluded.add(id):atlas.excluded.delete(id)
 }
 drawAtlas()
}
function drawAtlas(){
 const {k,excluded}=atlas,log=[...atlas.log],route=+el('atlasRoute').value;
 const list=el('atlasList'),query=el('atlasQuery').value.trim(),filter=+el('atlasFilter').value;
 const rows=[],labels=[...protagonistRoutes,'救世篇'];
 let eligible=0;
 if(!atlas.jobs){
  for(let r=1;r<=5;r++){
   if(route&&route!==r)continue;
   const group=catalog.quests.filter(q=>q.route===r);
   rows.push('<div class="line"><b>'+labels[r]+'</b><span class="badge">'+group.filter(q=>log.includes(q.key)).length+' / '+group.length+'</span></div>');
   for(const q of group){
    const names=q.jobs.map(id=>catalog.jobs.find(j=>j.code===id).name).join('、');
    const locked=k.stage<=2&&k.route===r&&q.fame>k.fame;
    rows.push('<label class="check7 atlasRow"><input type="checkbox" data-quest="'+q.key+'" onchange="atlasToggle(this)" '+(log.includes(q.key)?'checked':'')+'><span><b>'+names+'</b><small>'+(q.fame?'名声 '+q.fame+' · ':'')+txt(q.title)+(locked?' · 当前名声不足':'')+'</small></span></label>')
   }
  }
 }else{
  catalog.jobs.forEach((j,i)=>{
   const owned=k.jobs.includes(i),skip=!owned&&excluded.has(j.code),task=questUnlocked(j,k,log);
   const block=jobBlock(j,k,s.unit,log),known=k.confirmed?.includes(i);
   const status=owned?1:skip?4:!block&&(known||task||ordinaryExam(j))?2:3;
   if(status===2)eligible++;
   const note=owned&&i!==current(s).job&&([1,2].includes(k.stage)&&(j.certificate===2&&k.fame<8||j.certificate===5&&(k.route!==4||s.unitKey!=='U006'))||!allowedJob(j,k.stage))?'已登记 · 当前条件受限':owned?'已登记个人资格':skip?'本角色暂不试算':block||(known?'已核实可报考':task?'任务已解锁 · 仅供试算':ordinaryExam(j)?'智能考证默认纳入':'请在配装中核实报考条件');
   const hint=j.gate?.task||'';
   if(filter&&status!==filter||query&&!(j.name+j.tier+hint).includes(query))return;
   rows.push('<div class="atlasRow"><div class="line"><b class="jobName">'+jobIcon(j)+txt(j.name)+'</b><small>'+txt(j.tier)+'</small></div><small>'+txt(note)+'</small>'+
    (hint?'<small>'+txt(hint)+'</small>':'')+(!owned&&j.certificate>=0?'<label class="check7"><input type="checkbox" data-skip="'+i+'" onchange="atlasToggle(this)" '+(skip?'checked':'')+'>排除此职业</label>':'')+'</div>')
  })
 }
 list.innerHTML=rows.join('')||'<p>没有符合筛选条件的职业</p>';
 el('atlasCount').textContent=atlas.jobs?'可参与规划 '+eligible+' · 已取得 '+k.jobs.length:'已完成 '+log.length+' / '+catalog.quests.length
}
async function saveAtlas(){
 const a=atlas;if(!a||a.id!==s.id||savingAction)return;
 const privateCopy=privateAtlas(s),previous=atlasLog(s);
 const changedTasks=previous.length!==a.log.size||previous.some(id=>!a.log.has(id));
 el('atlasSave').disabled=true;
 const ok=await commitArchive(c=>{
  const p=c.files.find(x=>x.id===a.id);
  if(!p||c.activeProfileId!==a.id)return false;
  const owner=privateCopy?p:c.branches.find(b=>b.id===p.branchId);
  // Editing a personal filter must not break inheritance of the branch quest log.
  if(changedTasks)owner.questLog=[...a.log];
  p.atlasExcluded=[...a.excluded]
 },'保存职业图鉴前',{stay:true,onError:msg=>el('atlasError').textContent=msg});
 el('atlasSave').disabled=false;
 if(!ok)return;
 clearTimeout(atlasSearchTimer);atlasSearchTimer=null;
 closeP9Modal();atlas=null;
 refreshJobPlanning(canRefreshJobPlan());
 if(el('atlasBadge'))el('atlasBadge').textContent='解锁任务 '+atlasLog(s).length+' / '+catalog.quests.length+'　›';

 toast('图鉴已保存，未变更资格或证书')
}

// The same per-profile list is used by the atlas, smart exams and comparisons.
// Eligibility and ownership still come from the kit, never from this preference.
function ordinaryExam(j){return j.certificate>=0&&j.certificate<=3&&!j.gate}
function examFilterText(k=draftKit()){
 const n=catalog.jobs.filter((j,i)=>!k.jobs.includes(i)&&s.atlasExcluded?.includes(j.code)).length;
 return n?'已排除 '+n+' 个职业':'排除职业'
}
function examFilterEntry(){
 return '<button type="button" class="text" data-exam-filter onclick="openExamFilter()">'+examFilterText()+'</button>'
}
function canRefreshJobPlan(){
 return tab===2&&!!el('route')?.querySelector('.planStep')||tab===12&&!!wsState?.result||tab===9
}
function openExamFilter(){
 if(busy||savingAction||restoreBusy||tab===12&&wsState?.running)return toast('请等待当前操作完成');
 const profile=s,kit=tab===7&&el('rig')?progressDraft():draftKit();
 const prior=new Set(s.atlasExcluded||[]),excluded=new Set(prior);
 const suggested=new Set([...document.querySelectorAll('.examForecast [data-exam-job]')].map(b=>+b.dataset.examJob));
 const groups=new Map(),other=[];
 const group=(title,i)=>{
  if(!groups.has(title))groups.set(title,[]);
  groups.get(title).push(i)
 };
 const available=[],removed=[];
 catalog.jobs.forEach((j,i)=>{
  if(kit.jobs.includes(i)||j.certificate<0)return;
  if(prior.has(j.code))removed.push(i);
  else if(suggested.has(i))return;
  else if(!jobBlock(j,kit)&&(ordinaryExam(j)||kit.confirmed?.includes(i)||questUnlocked(j,kit,atlasLog(s))))available.push(i);
  else if(allowedJob(j,0))other.push(i)
 });
 for(const i of suggested)if(!kit.jobs.includes(i)&&!prior.has(catalog.jobs[i].code))group('本次建议',i);
 for(const i of removed)group('已排除 · 点按恢复',i);
 for(const i of available)group(catalog.jobs[i].tier,i);
 const cards=ids=>'<div class="examJobGrid">'+ids.map(i=>{
  const j=catalog.jobs[i];
  return '<button type="button" data-exclude-job="'+i+'" aria-pressed="'+excluded.has(j.code)+'">'+jobIcon(j)+'<span>'+txt(j.name)+'</span></button>'
 }).join('')+'</div>';
 const refresh=canRefreshJobPlan();
 openP9Modal('排除职业 · '+who(s),
  '<p class="hint">默认武器熟练度足够。点选无法报考的职业，标 × 的职业不再推荐。仅影响本档案，已取得的职业仍可使用。</p>'+
  '<div id="examFilterChoices">'+[...groups].map(([name,ids])=>'<h3>'+txt(name)+'</h3>'+cards(ids)).join('')+
  (other.length?'<details '+(!groups.size?'open':'')+'><summary>其他篇章或待解锁职业</summary>'+cards(other)+'</details>':'')+
  (!groups.size&&!other.length?'<p>当前没有可排除的职业。</p>':'')+'</div>'+
  '<div class="atlasFoot" id="examFilterActions"><button type="button" class="text" id="examFilterReset">全部恢复</button>'+
  '<button type="button" class="primary" id="examFilterSave"></button></div><p id="examFilterError" role="alert"></p>');
 const list=el('examFilterChoices'),reset=el('examFilterReset'),save=el('examFilterSave'),error=el('examFilterError');
 const update=()=>{
  let n=0;
  list.querySelectorAll('[data-exclude-job]').forEach(b=>{
   const skip=excluded.has(catalog.jobs[+b.dataset.excludeJob].code);
   b.setAttribute('aria-pressed',String(skip));if(skip)n++
  });
  reset.disabled=!n;
  save.textContent=(refresh?'保存并重算':'保存')+' · 排除 '+n+' 个';
  save.disabled=excluded.size===prior.size&&[...prior].every(id=>excluded.has(id))
 };
 list.onclick=e=>{
  const b=e.target.closest('[data-exclude-job]');if(!b)return;
  const id=catalog.jobs[+b.dataset.excludeJob].code;
  if(excluded.has(id))excluded.delete(id);else excluded.add(id);
  update()
 };
 reset.onclick=()=>{excluded.clear();update()};
 save.onclick=async()=>{
  if(s!==profile||savingAction||save.disabled)return;
  const modal=el('p9Modal');
  modal.inert=true;
  try{
   const ok=await commitArchive(a=>{
    const p=a.files.find(x=>x.id===profile.id);
    if(!p||a.activeProfileId!==profile.id||s!==profile)return false;
    p.atlasExcluded=[...excluded]
   },'调整考证排除名单前',{stay:true,onError:msg=>error.textContent=msg});
   if(!ok)return;
   closeP9Modal();
   refreshJobPlanning(refresh);
   toast('已保存本档案的排除名单')
  }finally{modal.inert=false}
 };
 update()
}
function refreshJobPlanning(recalculate){
 planned=null;lastPlanView=null;freeCheckpoint=null;tlSession=null;
 if(tab===12&&wsState?.running)cancelWorkshop();
 invalidateWorkshop();
 if(manualDraft?.profileId===s.id){
  const owned=draftKit().jobs;
  manualDraft.report=null;
  manualDraft.gear=manualDraft.gear.map(c=>c&&!owned.includes(c.job)&&s.atlasExcluded?.includes(catalog.jobs[c.job].code)?null:c)
 }
 const rig=tab===7&&el('rig');
 const text=examFilterText(rig?progressDraft():draftKit());
 document.querySelectorAll('[data-exam-filter]').forEach(b=>b.textContent=text);
 if(rig){
  wardrobe.profile=s;clearRanks();updateProgress();examChoices()
 }else if(tab===2&&el('options')){
  invalidate();
  if(recalculate)preview(false,true)
 }else if(tab===9&&el('manualRows'))runManualSim();
 else if(tab===10&&el('freeForm'))clearFree();
 else if(tab===11&&el('timelineForm'))invalidateTimeline();
 else if(tab===12&&recalculate)runWorkshop()
}
