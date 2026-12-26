'use strict';
// P9.5: Independent Manual Workbench — raw sequential growth timeline,
// per-slot class/mount comparison, manual exam skips, and optional adoption to Home execution.
let manualDraft=null;

function ensureManualDraft(){
 const maxH=Math.max(1,99-lv());
 const defH=Math.min(10,maxH);
 if(!manualDraft||manualDraft.profileId!==s.id||manualDraft.seed!==s.seed||manualDraft.level!==lv()){
  manualDraft={
   profileId:s.id,seed:s.seed,level:lv(),
   horizon:defH,
   waits:Array(defH).fill(0),
   gear:Array(defH).fill(null),
   compareIndex:-1,
   includeUnowned:false,
   cmpQuery:'',
   cmpTier:'',
   cmpMust:[],
   cmpSort:'score',
   cmpScope:'all',
   report:null,
   invRev:sharedInventoryRev(s)
  };
  // If an active manual goal exists, mirror its remaining schedule as the initial editable/viewable list.
  if(s.goal?.manual&&s.goal.index<s.goal.waits.length){
   const rem=s.goal.waits.length-s.goal.index;
   manualDraft.horizon=Math.min(rem,maxH);
   manualDraft.waits=s.goal.waits.slice(s.goal.index,s.goal.index+manualDraft.horizon);
   manualDraft.gear=s.goal.manual.gear.slice(s.goal.index,s.goal.index+manualDraft.horizon).map(c=>clone(c));
  }
 }
 if(manualDraft.horizon>maxH)resizeManualHorizon(maxH);
 return manualDraft
}
function resizeManualHorizon(n){
 const maxH=Math.max(1,99-lv());
 const next=Math.max(1,Math.min(n,maxH));
 const d=manualDraft;
 d.horizon=next;
 while(d.waits.length<next)d.waits.push(0);
 while(d.gear.length<next)d.gear.push(null);
 d.waits.length=next;
 d.gear.length=next;
 if(d.compareIndex>=next)d.compareIndex=-1
}
function manualWorkbench(){
 if(s.seed==null)return '<div class="card"><h2>先确定当前种子</h2><p class="hint">反解出种子或手动录入后，可在这里查看完整的原始逐级成长表、对比不同兵种加点并手搓考试跳过。</p><button class="primary cta" onclick="go(1)">前往反解</button></div>';
 if(lv()>=99)return '<div class="card"><h2>已达满级</h2><p class="hint">当前角色已达到 Lv.99，无后续成长推演。</p><button class="secondary cta" onclick="go(3)">查看队伍</button></div>';
 const d=ensureManualDraft();
 const activeBanner=s.goal?.manual?activeManualBanner():s.goal?'<div class="note">当前有执行中的自动路线；下方仍可随时查看原始推演与换职对照（如需采用手动路线，请先结束当前路线）。</div>':'';
 const maxH=99-lv();
 const horizons=[5,10,20,30].filter(v=>v<=maxH);
 if(!horizons.includes(maxH)&&maxH<5)horizons.push(maxH);
 if(!horizons.includes(d.horizon))horizons.push(d.horizon);
 horizons.sort((a,b)=>a-b);
 return activeBanner+
  '<section class="card" id="manualCard"><div class="line"><h2>手动推演 · 原始成长表</h2><span class="badge">'+seedSource()+'</span></div>'+
  '<p class="hint">种子 '+s.seed+' · Lv.'+lv()+' · '+txt(description(current(s)))+'<br>独立于自动规划，在此增删考试或切换兵种预览均不推进种子、不扣证书。</p>'+
  '<div class="line" style="flex-wrap:wrap;gap:6px"><div class="p9Filters" style="margin:0">'+horizons.map(h=>'<button type="button" data-mh="'+h+'" aria-pressed="'+(d.horizon===h)+'" onclick="setManualHorizon('+h+')">'+h+' 级</button>').join('')+
  (d.horizon<maxH?'<button type="button" id="manualMore" onclick="setManualHorizon('+(d.horizon+10)+')">+10 级</button>':'')+
  '</div><button type="button" class="text" id="manualReset" onclick="resetManual()">重置原始表</button></div>'+
  '<div id="manualSummary" class="hint" style="margin-top:10px">正在计算推演表…</div>'+
  '<div id="manualActions"></div></section>'+
  '<div id="manualRows" aria-live="polite"></div>'
}
function activeManualBanner(){
 const g=s.goal,done=g.index===g.waits.length;
 const remExams=total(g.waits.slice(g.index));
 return '<section class="card"><div class="line"><h2>执行中的手动路线</h2><span class="badge">'+seedSource()+'</span></div>'+
  '<p>已完成 '+g.index+' / '+g.waits.length+' 级 · 剩余手动考试 '+remExams+' 次</p>'+
  (!done?'<button class="primary cta" onclick="go(4)">回首页执行下一步</button>':'')+
  '<button id="endManualBtn" class="secondary cta" onclick="endManual()">'+(done?'完成手动路线':'结束手动路线，保留已执行进度')+'</button>'+undoButton()+'</section>'
}
async function endManual(){
 if(await commitAction({...s,goal:null},'结束手动路线前',false)){manualDraft=null;go(9)}
}
function setManualHorizon(n){
 ensureManualDraft();
 resizeManualHorizon(n);
 render()
}
function resetManual(){
 const d=ensureManualDraft();
 d.waits.fill(0);d.gear.fill(null);d.compareIndex=-1;
 runManualSim()
}
function addManualExam(levelIndex){
 const d=ensureManualDraft();
 if(total(d.waits)>=40)return toast('单次手动推演最多安排 40 次考试');
 d.waits[levelIndex]=(d.waits[levelIndex]||0)+1;
 runManualSim()
}
function removeManualExam(levelIndex){
 const d=ensureManualDraft();
 if((d.waits[levelIndex]||0)<=0)return;
 d.waits[levelIndex]--;
 runManualSim()
}
function toggleManualCompare(levelIndex){
 const d=ensureManualDraft();
 d.compareIndex=d.compareIndex===levelIndex?-1:levelIndex;
 runManualSim()
}
function toggleManualUnowned(checked){
 const d=ensureManualDraft();
 d.includeUnowned=!!checked;
 runManualSim()
}
function setManualCmpFilter(patch){
 const d=ensureManualDraft();
 Object.assign(d,patch);
 paintManualCmpList()
}
function toggleManualCmpMust(statIdx){
 const d=ensureManualDraft();
 d.cmpMust=d.cmpMust.includes(statIdx)?d.cmpMust.filter(x=>x!==statIdx):[...d.cmpMust,statIdx];
 const btn=el('manualCmpTools')?.querySelector('[data-cmpmust="'+statIdx+'"]');
 if(btn)btn.setAttribute('aria-pressed',String(d.cmpMust.includes(statIdx)));
 paintManualCmpList()
}
function resetManualCmpFilters(){
 const d=ensureManualDraft();
 d.cmpQuery='';d.cmpTier='';d.cmpMust=[];d.cmpSort='score';d.cmpScope='all';
 if(d.report)paintManual(d,d.report)
}
const shortStatNames=['HP','力','魔','速','技','防','抗','幸','魅'];
const cmpTiers=['','初始','低阶','中阶','高阶','最高阶','神将'];
function renderManualCmpItems(d,r,levelIndex){
 const q=(d.cmpQuery||'').trim().toLowerCase();
 const list=(r.comparisons||[]).filter(c=>{
  const job=catalog.jobs[c.config.job];
  if(d.cmpTier&&job.tier!==d.cmpTier)return false;
  if(q&&!description(c.config).toLowerCase().includes(q)&&!job.tier.includes(q))return false;
  if(d.cmpScope==='foot'&&c.config.animal!=='')return false;
  if(d.cmpScope==='mount'&&c.config.animal==='')return false;
  if(d.cmpScope==='better'&&!(c.deltaPoints>0||c.deltaScore>0))return false;
  if(d.cmpMust.length&&!d.cmpMust.every(i=>c.gains[i]>0))return false;
  return true
 }).slice().sort((a,b)=>{
  if(a.currentChoice!==b.currentChoice)return a.currentChoice?-1:1;
  if(d.cmpSort==='points')return b.points-a.points||b.score-a.score||b.items-a.items;
  if(d.cmpSort==='items')return b.items-a.items||b.points-a.points||b.score-a.score;
  return b.score-a.score||b.points-a.points||b.items-a.items
 });
 const totalCnt=(r.comparisons||[]).length;
 const itemsHtml=list.length?list.map(c=>{
  const job=catalog.jobs[c.config.job];
  const dp=(c.deltaPoints>0?'+':'')+c.deltaPoints;
  const animalArg=JSON.stringify(c.config.animal);
  return '<div class="row cmpItem"><div class="grow"><div class="line" style="justify-content:flex-start;gap:5px;flex-wrap:wrap"><b class="jobName">'+jobIcon(job)+txt(description(c.config))+'</b><span class="slotChip">'+txt(job.tier)+'</span>'+(c.currentChoice?'<span class="badge">当前选中</span>':'')+(c.owned?'':'<span class="badge warnBadge">未取得</span>')+'</div>'+
   '<small>+'+c.points+' 点（'+dp+'）· '+c.items+' 项 · '+c.score+' 分</small>'+miniStatPills(c.gains)+'</div>'+
   '<div class="manualPickCol"><button type="button" class="text" data-pick-one="'+c.config.job+'" onclick=\'applyManualGear('+levelIndex+','+c.config.job+','+animalArg+','+c.config.bond+',false)\'>本级</button>'+
   '<button type="button" class="text" data-pick-all="'+c.config.job+'" onclick=\'applyManualGear('+levelIndex+','+c.config.job+','+animalArg+','+c.config.bond+',true)\'>此后</button></div></div>'
 }).join(''):'<p class="hint" style="text-align:center;padding:12px 0">当前筛选下没有匹配的职业组合</p>';
 return {countText:'显示 '+list.length+' / '+totalCnt+' 组',itemsHtml}
}
function paintManualCmpList(){
 const d=manualDraft;
 if(!d?.report||d.compareIndex<0||!el('manualCmpList'))return;
 const {countText,itemsHtml}=renderManualCmpItems(d,d.report,d.compareIndex);
 el('manualCmpList').innerHTML=itemsHtml;
 if(el('manualCmpCount'))el('manualCmpCount').textContent=countText;
 if(el('manualCmpTiers')){
  for(const b of el('manualCmpTiers').children)b.setAttribute('aria-pressed',String((b.dataset.cmptier||'')===d.cmpTier))
 }
 if(el('manualCmpClear'))el('manualCmpClear').hidden=!(d.cmpQuery||d.cmpTier||d.cmpMust.length||d.cmpScope!=='all'||d.cmpSort!=='score')
}
function applyManualGear(levelIndex,job,animal,bond,propagate){
 const d=ensureManualDraft();
 const choice={job,animal,bond};
 if(propagate){
  for(let i=levelIndex;i<d.horizon;i++)d.gear[i]=clone(choice)
 }else{
  d.gear[levelIndex]=choice
 }
 runManualSim()
}
function clearManualGear(levelIndex){
 const d=ensureManualDraft();
 d.gear[levelIndex]=null;
 runManualSim()
}
function manualInput(d){
 const kit=atlasKit(draftKit());
 return {
  unit:s.unit,level:lv(),seed:s.seed,floor:s.floor,current:current(s),kit,
  weights:s.weights,tickets:s.tickets,limits:effectiveLimits(s),
  horizon:d.horizon,waits:d.waits,gear:d.gear,
  compareIndex:d.compareIndex>=0?d.compareIndex:null,
  includeUnowned:d.includeUnowned
 }
}
async function runManualSim(){
 const id=++activeId,profile=s,d=ensureManualDraft(),invRev=sharedInventoryRev(s);
 const box=el('manualRows');if(!box)return;
 try{
  const r=await rpc('manual',manualInput(d));
  if(id!==activeId||profile!==s||tab!==9||!el('manualRows'))return;
  d.report=r;d.invRev=invRev;
  paintManual(d,r)
 }catch(e){
  if(id===activeId&&el('manualRows'))el('manualRows').innerHTML='<div class="note">'+txt(e.message)+'</div>'
 }
}
function paintManual(d,r){
 const lim=effectiveLimits(s);
 const stock=lim?.stock?.[lim.tier];
 const tierName=lim?.stock?(isSharedActive(s)?'共享':'')+tiers[lim.tier]+'证 '+stock+' 张':'未限制库存';
 const isRaw=r.totalExams===0&&r.changes===0&&d.gear.every(g=>g==null);
 const hasPanel=!!lim?.stats;
 el('manualSummary').innerHTML=
  '<div class="kitScore"><b>+'+r.totalPoints+' 点</b><span>'+r.totalItems+' 项次 · '+r.totalScore+' 分</span><span>考试 '+r.totalExams+' / 可考 '+r.budget+'</span><span>换装 '+r.changes+' 次</span></div>'+
  '<small>'+(isRaw?'当前为未插考、未换装的原始逐级推演表。':'已包含手动编排，后续等级已自动顺延重算。')+' '+tierName+'。</small>'+
  '<div style="margin-top:8px"><small class="muted">本段累计涨点</small>'+miniStatPills(r.totalGains,true)+'</div>'+
  statModeToggleHtml()+
  (statListMode==='totals'&&!hasPanel?'<small class="hint" style="margin:4px 0 0">未填写当前面板，总体数值显示自 Lv.'+lv()+' 起的累计增量（在「规划 → 面板与封顶」或「培养」填入当前面板后显示真实总数值）。</small>':'');
 const actions=el('manualActions');
 if(s.goal){
  actions.innerHTML=''
 }else{
  const blocked=!r.allOwned?'包含未取得资格的预览职业（仅可对照，请先在「配装」勾选已取得资格或切回已取得职业）':
   r.totalExams>r.budget?'手动考试 '+r.totalExams+' 次超过当前可考上限 '+r.budget+' 次（剩余预算 '+s.tickets+(stock!=null?'、库存 '+stock+' 张':'')+'）':'';
  actions.innerHTML=blocked?'<div class="note" id="manualBlocked">'+blocked+'</div>':
   '<button class="primary cta" id="adoptManualBtn" onclick="adoptManual()">采用此手动路线（去首页逐步确认）</button>'
 }
 let html='';
 const running=zero();
 for(const row of r.rows){
  if(row.exam){
   html+='<article class="card examCard manualExam" data-slot="'+row.slotIndex+'"><div class="line"><div class="lvHead"><span class="examIcon">◆</span><b>手动考试跳过</b><span class="slotChip">#'+(row.slotIndex+1)+'</span></div><span class="badge passBadge">门槛 '+row.pass+'%</span></div>'+
    '<div class="line" style="margin-top:6px"><small>在 Lv.'+row.targetLevel+' → '+(row.targetLevel+1)+' 之前消耗 1 次种子</small><button type="button" class="text" data-rm-exam="'+row.levelIndex+'" onclick="removeManualExam('+row.levelIndex+')">− 移除考试</button></div></article>';
   continue
  }
  for(let k=0;k<9;k++)running[k]+=row.gains[k];
  const totals=row.panelAfter||running.slice();
  const open=d.compareIndex===row.levelIndex;
  const hot=row.items>=6||row.points>=6;
  const badges=(row.switched?'<span class="badge">换装</span>':'')+(!row.owned?'<span class="badge warnBadge">未取得 · 仅预览</span>':'');
  html+='<article class="card lvCard manualRow'+(hot?' hotRoll':'')+'" data-lv="'+row.targetLevel+'" data-slot="'+row.slotIndex+'">'+
   '<div class="line"><div class="lvHead"><span class="lvPill">Lv.'+(row.targetLevel-1)+' → '+row.targetLevel+'</span><span class="slotChip">#'+(row.slotIndex+1)+'</span>'+badges+'</div><span class="lvGainPill'+(hot?' hot':'')+'">+'+row.points+' 点 · '+row.items+' 项</span></div>'+
   '<div class="lvSub"><span>'+txt(description(row.config))+(row.config.bonus?' · '+skillNames[row.config.bonus]:'')+'</span><span>'+row.score+' 分</span></div>'+
   statMatrixHtml(row.gains,totals,lim?.caps||null,!row.panelAfter)+
   '<div class="manualRowBtns">'+
    '<button type="button" class="secondary" data-add-exam="'+row.levelIndex+'" onclick="addManualExam('+row.levelIndex+')">＋ 考前跳过</button>'+
    '<button type="button" class="secondary" data-cmp-lv="'+row.levelIndex+'" aria-expanded="'+open+'" onclick="toggleManualCompare('+row.levelIndex+')">'+(open?'收起换职对照':'换职对照 ▾')+'</button>'+
    (d.gear[row.levelIndex]?'<button type="button" class="text" onclick="clearManualGear('+row.levelIndex+')">恢复默认</button>':'')+
   '</div>';
  if(open&&r.comparisons){
   const {countText,itemsHtml}=renderManualCmpItems(d,r,row.levelIndex);
   const hasFilter=!!(d.cmpQuery||d.cmpTier||d.cmpMust.length||d.cmpScope!=='all'||d.cmpSort!=='score');
   html+='<div class="manualCmp" id="manualCmpTools">'+
    '<div class="line" style="flex-wrap:wrap;gap:6px"><label class="check7" style="margin:4px 0"><input id="manualShowUnowned" type="checkbox" '+(d.includeUnowned?'checked':'')+' onchange="toggleManualUnowned(this.checked)">显示未取得合法职业（仅预览对照）</label>'+
    '<span class="badge" id="manualCmpCount">'+countText+'</span></div>'+
    '<div class="cmpControls">'+
     '<div class="line" style="gap:6px"><input id="manualCmpQuery" type="search" placeholder="搜索职业或坐骑名…" aria-label="搜索职业或坐骑名" value="'+txt(d.cmpQuery||'')+'" oninput="setManualCmpFilter({cmpQuery:this.value})">'+
     '<button type="button" class="text" id="manualCmpClear" '+(hasFilter?'':'hidden')+' onclick="resetManualCmpFilters()">重置</button></div>'+
     '<div class="p9Filters" id="manualCmpTiers" role="group" aria-label="按职业阶位筛选">'+cmpTiers.map(t=>'<button type="button" data-cmptier="'+t+'" aria-pressed="'+(d.cmpTier===t)+'" onclick="setManualCmpFilter({cmpTier:\''+t+'\'})">'+(t||'全阶位')+'</button>').join('')+'</div>'+
     '<div class="cmpMustRow" role="group" aria-label="按必涨属性筛选"><small class="muted">必涨：</small>'+shortStatNames.map((n,i)=>'<button type="button" data-cmpmust="'+i+'" aria-pressed="'+d.cmpMust.includes(i)+'" onclick="toggleManualCmpMust('+i+')">'+n+'</button>').join('')+'</div>'+
     '<div class="grid two" style="margin-top:6px">'+
      '<select id="manualCmpScope" aria-label="筛选范围" onchange="setManualCmpFilter({cmpScope:this.value})">'+[['all','全部配装'],['better','仅优于当前选中'],['foot','仅步行 / 未装备坐骑'],['mount','仅装备坐骑']].map(([v,l])=>'<option value="'+v+'" '+(d.cmpScope===v?'selected':'')+'>'+l+'</option>').join('')+'</select>'+
      '<select id="manualCmpSort" aria-label="排序方式" onchange="setManualCmpFilter({cmpSort:this.value})">'+[['score','按加权分排序'],['points','按总涨点数排序'],['items','按涨项数排序']].map(([v,l])=>'<option value="'+v+'" '+(d.cmpSort===v?'selected':'')+'>'+l+'</option>').join('')+'</select>'+
     '</div>'+
    '</div>'+
    '<div id="manualCmpList" class="cmpScroll">'+itemsHtml+'</div></div>'
  }
  html+='</article>'
 }
 el('manualRows').innerHTML=html
}
async function adoptManual(){
 if(savingAction||s.goal||!manualDraft?.report)return;
 const d=manualDraft,r=d.report;
 if(d.profileId!==s.id||d.seed!==s.seed||d.level!==lv())return runManualSim();
 if(!r.allOwned)return toast('包含未取得资格的职业，无法采用');
 const liveLim=effectiveLimits(s);
 const liveBudget=Math.min(s.tickets,liveLim?.stock?.[liveLim.tier]??s.tickets);
 if(r.totalExams>liveBudget)return toast('手动考试次数超过当前预算或共享库存');
 const levelRows=r.rows.filter(x=>!x.exam);
 const n=levelRows.length;
 const manual={
  anchor:current(s),
  gear:levelRows.map(x=>({job:x.config.job,animal:x.config.animal,bond:x.config.bond}))
 };
 const goal={kind:'max',parts:Array(n).fill(1),required:[],minimum:0,index:0,waits:d.waits.slice(0,n),limited:false,manual};
 const kit=draftKit();
 const next={...s,kit,limits:liveLim,goal};
 if(await commitAction(next,'采用手动路线前',false)){manualDraft=null;go(4)}
}
async function nextManual(id,profile){
 const g=s.goal,m=g.manual;
 if(g.index===g.waits.length){
  el('next').innerHTML='<h2>手动路线已完成</h2><p>已完成全部 '+g.waits.length+' 级手动编排。</p>';return
 }
 const lim=effectiveLimits(s),invRev=sharedInventoryRev(s);
 const needExams=total(g.waits.slice(g.index));
 const avail=Math.min(s.tickets,lim?.stock?.[lim.tier]??s.tickets);
 if(needExams>avail){
  el('next').innerHTML='<h2>共享库存不足，路线已过期</h2><p>剩余手动路线还需考 '+needExams+' 次，当前仅可考 '+avail+' 次。请结束路线或调整编排。</p>';return
 }
 const rem=g.waits.length-g.index;
 const r=await rpc('manual',{
  unit:s.unit,level:lv(),seed:s.seed,floor:s.floor,current:current(s),kit:atlasKit(draftKit()),
  weights:s.weights,tickets:s.tickets,limits:lim,
  horizon:rem,waits:g.waits.slice(g.index),gear:m.gear.slice(g.index)
 });
 if(id!==activeId||profile!==s||!el('next'))return;
 const a=r.first;
 if(!a){el('next').innerHTML='<h2>请核对手动路线</h2>';return}
 planned={steps:[a],afterFirst:r.afterFirst,switching:r.switching,invRev};
 if(!a.exam&&r.startConfig){
  const growth=el('app').querySelector('.growth');
  if(growth)growth.outerHTML=ratesGrid(r.startConfig)
 }
 el('next').innerHTML='<h2>'+(a.exam?'手动考试跳过（还需考 '+g.waits[g.index]+' 次）':'升级到 Lv.'+(lv()+1))+'</h2><p>'+
  (a.exam?'通过门槛 '+a.pass+'% · 考后保持原配置':(r.switching?'切换至 ':'保持 ')+txt(description(r.startConfig))+' · '+fmt(a.gains))+'</p>'+
  '<small>手动路线 · 第 '+(g.index+1)+' / '+g.waits.length+' 级</small>';
 el('dock').insertAdjacentHTML('beforeend','<button id="nextButton" class="primary" onclick="advance()">'+(a.exam?'确认已考试':'配置、涨点一致，确认升级')+'</button>')
}
