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
  select('atlasFilter','筛选',['全部职业','已取得','可试算','待核实或受限','已排除'],0)+
  '<p class="hint">按当前配装与名声预览。图鉴与配装分别保存。可为本角色排除不希望试算的未取得职业，已取得资格请到配装修改。</p></div>'+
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
   const status=owned?1:skip?4:!block&&(known||task)?2:3;
   if(status===2)eligible++;
   const note=owned&&i!==current(s).job&&([1,2].includes(k.stage)&&(j.certificate===2&&k.fame<8||j.certificate===5&&(k.route!==4||s.unitKey!=='U006'))||!allowedJob(j,k.stage))?'已登记 · 当前条件受限':owned?'已登记个人资格':skip?'本角色暂不试算':block||(known?'已核实可报考':task?'任务已解锁 · 仅供试算':'请在配装中核实报考条件');
   const hint=j.gate?.task||'';
   if(filter&&status!==filter||query&&!(j.name+j.tier+hint).includes(query))return;
   rows.push('<div class="atlasRow"><div class="line"><b class="jobName">'+jobIcon(j)+txt(j.name)+'</b><small>'+txt(j.tier)+'</small></div><small>'+txt(note)+'</small>'+
    (hint?'<small>'+txt(hint)+'</small>':'')+(!owned&&(skip||task||known)?'<label class="check7"><input type="checkbox" data-skip="'+i+'" onchange="atlasToggle(this)" '+(skip?'checked':'')+'>排除此职业</label>':'')+'</div>')
  })
 }
 list.innerHTML=rows.join('')||'<p>没有符合筛选条件的职业</p>';
 el('atlasCount').textContent=atlas.jobs?'可试算 '+eligible+' · 已取得 '+k.jobs.length:'已完成 '+log.length+' / '+catalog.quests.length
}
async function saveAtlas(){
 const a=atlas;if(!a||a.id!==s.id||savingAction)return;
 const privateCopy=privateAtlas(s),rig=tab===7&&el('rig');
 el('atlasSave').disabled=true;
 const ok=await commitArchive(c=>{
  const p=c.files.find(x=>x.id===a.id);
  if(!p||c.activeProfileId!==a.id)return false;
  const owner=privateCopy?p:c.branches.find(b=>b.id===p.branchId);
  owner.questLog=[...a.log];p.atlasExcluded=[...a.excluded]
 },'保存职业图鉴前',{stay:true,onError:msg=>el('atlasError').textContent=msg});
 el('atlasSave').disabled=false;
 if(!ok)return;
 clearTimeout(atlasSearchTimer);atlasSearchTimer=null;
 closeP9Modal();atlas=null;planned=null;freeCheckpoint=null;
 if(rig){
  wardrobe.profile=s;clearRanks();updateProgress();examChoices();
 }else if(tab===2&&el('options'))invalidate();
 else if(tab===10&&el('freeForm'))clearFree();
 else if(tab===12&&typeof invalidateWorkshop==='function')invalidateWorkshop();
 if(el('atlasBadge'))el('atlasBadge').textContent='解锁任务 '+atlasLog(s).length+' / '+catalog.quests.length+'　›';

 toast('图鉴已保存，未变更资格或证书')
}
