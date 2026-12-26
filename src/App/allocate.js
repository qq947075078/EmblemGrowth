'use strict';
// P12: Whole-team shared-inventory allocation workbench.
// Strictly scoped to one official branch's shared stock; preview and adoption never deduct seals.
let teamAllocState=null;

function allocationKey(state){
 const b=currentBranch();
 return JSON.stringify([b.id,b.kind,b.inventoryRev,b.inventory,state.futureSupply||[0,0,0,0,0],state.members,branchProfiles(b.id)])
}
function invalidateAllocation(){
 const state=teamAllocState;
 if(!state)return;
 state.request=null;state.report=null;
 const box=el('teamOptResults');
 if(box)box.textContent='';
 if(el('allocSummary'))allocSummary();
}
function openTeamAllocate(){
 teamAllocState=null;
 ensureArchiveV2();
 const br=currentBranch();
 if(br.kind!=='official')return toast('全队资源分配仅适用于正式存档分支，试算分支请先转正式或独立试算');
 if(br.inventory.mode!=='shared')return toast('请先在当前正式分支启用并确认共享库存');
 const candidates=branchProfiles(br.id).filter(f=>!f.trial&&f.seed!=null&&levelOf(f)<99);
 const eligible=candidates.filter(f=>!f.goal);
 if(candidates.length&&!eligible.length)return toast('所有可用队员已有路线，请先完成或结束路线');
 if(!eligible.length)return toast('当前分支尚无已定种且未满级的正式队员');
 teamAllocState={
  locked:candidates.length-eligible.length,branchId:br.id,
  invRev:br.inventoryRev||0,
  futureSupply:[0,0,0,0,0],
  members:eligible.map(f=>({
   profileId:f.id,
   include:true,
   priority:f.id===s.id,
   levels:Math.min(f.levels||3,Math.min(5,99-levelOf(f))),
   maxExams:Math.min(f.tickets,16),
   tier:f.limits?.tier??0,
   stageOffset:f.timeline?.points?.some(pt=>pt.level>levelOf(f)&&pt.supply?.some(Boolean))?1:0
  })),
  report:null
 };
 renderTeamAllocModal()
}

function allocSummary(){
 const a=teamAllocState;
 if(!a||!el('allocSummary'))return;
 const chosen=a.members.filter(m=>m.include),stock=currentBranch().inventory;
 const tiersUsed=[...new Set(chosen.map(m=>m.tier))];
 el('allocSummary').textContent='已选 '+chosen.length+'/'+a.members.length+' 人'+(tiersUsed.length?' · '+(tiersUsed.length===1?tierLabels[tiersUsed[0]]:'所选档位合计')+' '+total(tiersUsed.map(i=>i===4?stock.elephant:stock.stock[i]))+' 张':'');
 el('runTeamOptBtn').disabled=!chosen.length||!!a.request&&!a.report;
 a.members.forEach((m,i)=>{
  el('allocBrief'+i).textContent=(m.priority?'★ ':'')+'升 '+m.levels+' 级 · '+tierLabels[m.tier]+' ≤ '+m.maxExams+' 次';
  el('allocRow'+i).classList.toggle('notSelected',!m.include)
 })
}
function selectAllocMembers(on){
 invalidateAllocation();
 teamAllocState.members.forEach((m,i)=>{m.include=on;document.querySelector('[data-alloc-inc="'+i+'"]').checked=on});
 allocSummary()
}
function renderTeamAllocModal(){
 if(!teamAllocState)return;
 const br=currentBranch();
 const st=br.inventory;
 const rows=teamAllocState.members.map((m,i)=>{
  const prof=archive.files.find(f=>f.id===m.profileId);
  if(!prof)return '';
  const maxLv=99-levelOf(prof);
  return '<div class="allocRow" id="allocRow'+i+'"><label class="allocInclude"><input type="checkbox" aria-label="选择 '+txt(who(prof))+'" data-alloc-inc="'+i+'" '+(m.include?'checked':'')+' onchange="teamAllocState.members['+i+'].include=this.checked"></label>'+
   '<details '+(teamAllocState.members.length===1?'open':'')+'><summary><b>'+txt(who(prof))+' · Lv.'+levelOf(prof)+'</b><small id="allocBrief'+i+'"></small></summary>'+
   '<label class="check7"><input type="checkbox" data-alloc-prio="'+i+'" '+(m.priority?'checked':'')+' onchange="teamAllocState.members['+i+'].priority=this.checked">同收益时优先</label>'+
   '<div class="grid" style="margin-top:6px"><label>级数<input type="number" id="allocLv'+i+'" min="1" max="'+maxLv+'" value="'+m.levels+'" onchange="teamAllocState.members['+i+'].levels=+this.value;teamAllocState.report=null"></label>'+
   '<label>考次上限<input type="number" id="allocMax'+i+'" min="0" max="'+Math.min(16,prof.tickets)+'" value="'+m.maxExams+'" onchange="teamAllocState.members['+i+'].maxExams=+this.value;teamAllocState.report=null"></label>'+
   '<label>证书档位<select id="allocTier'+i+'" onchange="teamAllocState.members['+i+'].tier=+this.value;teamAllocState.report=null">'+tierLabels.map((t,ti)=>'<option value="'+ti+'" '+(ti===m.tier?'selected':'')+'>'+t+'</option>').join('')+'</select></label></div>'+
   '<label class="check7"><input type="checkbox" id="allocStage'+i+'" '+(m.stageOffset?'checked':'')+' onchange="teamAllocState.members['+i+'].stageOffset=this.checked?1:0;teamAllocState.report=null">跨篇章延后执行（可使用下方预计补给窗口）</label>'+
   '<label class="check7" id="specialRow'+i+'" hidden><input type="checkbox" id="specialOk'+i+'">已在游戏中核实可报考战象兵并消耗专用证</label></details></div>'
 }).join('');
 const supHtml='<details class="wsFold" id="allocSupplyBox"><summary>跨篇章未来商店补给窗口（选填 · 仅试算不入账）</summary><p class="hint">填写预计在后续篇章/商店购入的证书，仅勾选「跨篇章延后执行」的队员可共享该窗口，绝不提前入账。</p><div class="grid two">'+
  tierLabels.map((t,ti)=>'<label>'+t+'<input type="number" inputmode="numeric" id="allocSup'+ti+'" min="0" max="999" value="'+(teamAllocState.futureSupply[ti]||0)+'" onchange="teamAllocState.futureSupply['+ti+']=Math.max(0,Math.min(999,+this.value||0));teamAllocState.report=null"></label>').join('')+'</div></details>';
 openP9Modal('全队资源分配',
  '<div id="allocScroll"><p class="hint">仅针对当前正式分支「'+txt(br.name)+'」的共享库存：'+tiers.map((t,i)=>t+' '+st.stock[i]).join(' / ')+' · 战象 '+st.elephant+'。预览与采用不扣证，每步实机确认时复核最新账本。</p>'+
  (teamAllocState.locked?'<p class="note">已跳过 '+teamAllocState.locked+' 名已有路线的队员，保留原计划。</p>':'')+
  supHtml+
  '<div class="line"><small>点击队员调整条件</small><button class="text" onclick="selectAllocMembers(true)">全选</button><button class="text" onclick="selectAllocMembers(false)">全不选</button></div>'+rows+
  '<div id="teamOptResults" tabindex="-1" aria-live="polite"></div></div><div class="allocFoot"><b id="allocSummary"></b>'+
  '<button class="primary cta" id="runTeamOptBtn" onclick="runTeamOptimize()">计算全队分配方案</button></div>');
 allocSummary();
 el('p9ModalBody').onchange=()=>{invalidateAllocation();allocSummary()};
 el('p9ModalBody').querySelectorAll('input,select').forEach(input=>input.addEventListener('input',invalidateAllocation));
 teamAllocState.members.forEach((m,i)=>{
  const tier=el('allocTier'+i);
  tier.addEventListener('change',()=>{
   el('specialRow'+i).hidden=m.tier!==4;
   el('specialOk'+i).checked=false;
  });
  el('specialOk'+i).onchange=invalidateAllocation
 })
}
async function runTeamOptimize(){
 if(!teamAllocState)return;
 invalidateAllocation();
 const state=teamAllocState,req=state.request={};
 const br=currentBranch();
 if(br.id!==teamAllocState.branchId)return toast('当前分支已变更');
 const chosen=teamAllocState.members.filter(m=>m.include);
 if(!chosen.length)return toast('请至少勾选一名队员');
 const box=el('teamOptResults');
 const key=allocationKey(state);
 const live=()=>teamAllocState===state&&state.request===req&&el('p9Modal').open&&box===el('teamOptResults')&&key===allocationKey(state);
 allocSummary();
 if(box)box.innerHTML='<div class="calcBar">正在优化全队资源分配…<button type="button" class="text" id="cancelAllocation">取消计算</button></div>';
 el('cancelAllocation').onclick=()=>{
  if(!live())return;
  invalidateAllocation();
  box.textContent='已取消，库存和路线未改变。';
  rpc('cancel').catch(e=>toast(e.message))
 };
 try{
  const reqMembers=chosen.map(m=>{
   const prof=archive.files.find(f=>f.id===m.profileId);
   const i=state.members.indexOf(m);
   if(!prof||prof.goal||prof.trial||prof.branchId!==br.id)throw Error('队员状态已变动，请重新打开分配页');
   if(!el('allocLv'+i).value||!Number.isInteger(m.levels)||m.levels<1||m.levels>99-levelOf(prof))throw Error(who(prof)+' 的规划级数无效');
   if(!el('allocMax'+i).value||!Number.isInteger(m.maxExams)||m.maxExams<0||m.maxExams>Math.min(16,prof.tickets))throw Error(who(prof)+' 的考试上限须在 0 至 '+Math.min(16,prof.tickets)+' 之间');
   if(m.tier===4&&!el('specialOk'+i).checked)throw Error('请先核实战象兵报考条件及专用证');
   const a=current(prof);
   const k=clone(prof.kit||{jobs:[],mounts:[],levels:1,minimum:0,required:[],stage:0,fame:0,elephant:0});
   if(!k.jobs.includes(a.job))k.jobs.push(a.job);
   if(a.animal&&!k.mounts.some(x=>x.id===a.animal))k.mounts.push({id:a.animal,bond:a.bond});
   const lim=prof.limits?clone(prof.limits):null;
   return {
    profileId:prof.id,name:who(prof),priority:!!m.priority,tier:m.tier,maxExams:Math.max(0,Math.min(16,m.maxExams)),
    unit:prof.unit,level:levelOf(prof),seed:prof.seed,floor:prof.floor,current:a,kit:k,
    weights:prof.weights,limits:lim,levels:Math.max(1,Math.min(99-levelOf(prof),m.levels)),
    targets:null,hard:null,parts:null,swaps:0,stageOffset:m.stageOffset?1:0
   }
  });
  const futureSupply=[0,1,2,3,4].map(ti=>{
   const inp=el('allocSup'+ti);
   const v=inp?Math.max(0,Math.min(999,Number(inp.value)||0)):(state.futureSupply?.[ti]||0);
   state.futureSupply[ti]=v;return v;
  });
  const invRev=br.inventoryRev||0;
  const rep=await rpc('teamOptimize',{sharedStock:br.inventory.stock,sharedElephant:br.inventory.elephant,members:reqMembers,
   ...(futureSupply.some(v=>v>0)?{futureSupply}:{})});
  if(!live())return;
  state.key=key;state.report=rep;
  teamAllocState.invRev=invRev;
  paintTeamOptResults()
 }catch(e){
  if(live()){
   box.innerHTML='<div class="note">'+txt(e.message)+'</div>';
   box.scrollIntoView({block:'nearest'})
  }
 }finally{
  if(state.request===req){state.request=null;if(el('allocSummary'))allocSummary()}
 }
}

function paintTeamOptResults(){
 const box=el('teamOptResults');if(!box||!teamAllocState?.report)return;
 const r=teamAllocState.report;
 const plans=[r.conservative,r.priority,r.balanced];
 const signatures=plans.map(p=>JSON.stringify(p.allocations.map(a=>[a.profileId,a.tier,a.waits,a.trainingRoute])));
 const tbl='<h3>方案对比</h3>'+plans.map((p,i)=>{
  const same=signatures.indexOf(signatures[i]);
  return '<button class="allocCompare" onclick="el(\'allocPlan'+i+'\').scrollIntoView({block:\'start\'})"><b>'+txt(p.title)+' ›</b><span>耗证 '+p.totalExams+' · 增分 +'+p.totalDeltaScore+'</span>'+
   (p.totalGap||p.totalHardGap?'<small>目标缺口 '+p.totalGap+' · 必达缺口 '+p.totalHardGap+'</small>':'')+
   (same<i?'<small>分配与「'+txt(plans[same].title)+'」相同</small>':'')+'</button>'
 }).join('');
 const cards=plans.map((p,i)=>{
  const rem='剩余：'+tiers.map((t,i)=>t+' '+p.remainingStock[i]).join(' / ')+' · 战象 '+p.remainingElephant;
  const detail=p.allocations.map(a=>'<div class="row"><div class="grow"><b>'+(a.priority?'★ ':'')+txt(a.name)+'</b> · '+tierLabels[a.tier]+' '+a.allocatedExams+' 次'+
   '<small>得分 '+a.score+'（比 0 考 +'+a.deltaScore+'）'+(a.opportunityCost?' · 换给队友机会成本 '+a.opportunityCost+' 分':'')+(a.unmetReason?' · 未达标：'+txt(a.unmetReason):'')+'</small></div></div>').join('');
  const brInv=currentBranch().inventory;
  const needsFuture=p.allocations.some(a=>a.allocatedExams>(a.tier===4?brInv.elephant:brInv.stock[a.tier]))||
   p.spentStock.some((v,t)=>v>brInv.stock[t])||p.spentElephant>brInv.elephant;
  return '<article class="choice" id="allocPlan'+i+'"><div class="line"><h3>'+txt(p.title)+(p.limited?'（近似）':'')+'</h3><b>共考 '+p.totalExams+' 次</b></div>'+
   '<small>总得分 '+p.totalScore+' · '+rem+(needsFuture?'（含未来补给试算）':'')+'</small><details><summary>查看 '+p.allocations.length+' 人分配明细</summary>'+detail+'</details>'+
   (needsFuture
    ?'<p class="hint" style="margin-top:8px">此方案依赖未来预计补给，仅作跨篇章只读试算；待实际购入盘点后再采用，绝不预扣库存。</p>'
    :'<button class="secondary cta" id="adoptTeam-'+p.kind+'" onclick="adoptTeamPlan(\''+p.kind+'\')">采用'+txt(p.title)+'（不扣证）</button>')+'</article>'
 }).join('');
 box.innerHTML=(r.limited?'<div class="note">部分候选已裁剪，结果标记近似。</div>':'')+tbl+cards;
 box.focus({preventScroll:true});el('allocScroll').scrollTop=box.offsetTop
}

function allocationError(msg){
 const box=el('teamOptResults');
 if(!box)return toast(msg);
 let note=el('allocError');
 if(!note){note=document.createElement('div');note.id='allocError';note.className='note';note.setAttribute('role','alert');box.prepend(note)}
 note.textContent=msg;note.scrollIntoView({block:'nearest'})
}
async function adoptTeamPlan(kind){
 if(!teamAllocState?.report||savingAction)return;
 const br=currentBranch();
 if(br.id!==teamAllocState.branchId||(br.inventoryRev||0)!==teamAllocState.invRev)
  return allocationError('共享库存已变动，请重新计算全队方案');
 const state=teamAllocState;
 if(state.key!==allocationKey(state)||!el('p9Modal').open)return invalidateAllocation();
 const plan=state.report[kind];
 if(!plan)return;
 const brId=br.id;
 const ok=await commitArchive(cand=>{
  if(state!==teamAllocState||!state.report||state.key!==allocationKey(state))throw Error('P9:参数已变动，请重新计算');
  const b=cand.branches.find(x=>x.id===brId);
  if(!b||(b.inventoryRev||0)!==teamAllocState.invRev)throw Error('P9:共享库存已变动，请重新计算');
  for(const alloc of plan.allocations){
   const prof=cand.files.find(f=>f.id===alloc.profileId&&f.branchId===brId);
   if(!prof||prof.goal||prof.trial||alloc.allocatedExams>prof.tickets||alloc.allocatedExams>(alloc.tier===4?b.inventory.elephant:b.inventory.stock[alloc.tier]))throw Error('P9:队员或库存已变动，请重新计算');
   const n=alloc.waits.length;
   const lim=prof.limits?clone(prof.limits):{stats:null,caps:null,minimums:zero(),tier:0,stock:b.inventory.stock.slice()};
   if(alloc.tier<=3)lim.tier=alloc.tier;
   lim.stock=b.inventory.stock.slice();
   prof.limits=lim;
   if(alloc.tier===4){
    prof.kit??={jobs:[current(prof).job],mounts:[],levels:1,minimum:0,required:[],stage:0,fame:0};
    prof.kit.elephant=b.inventory.elephant
   }
   prof.goal={kind:'save',resourceTier:alloc.tier,parts:Array(n).fill(1),minimum:0,required:[],index:0,waits:alloc.waits.slice(),limited:!!plan.limited}
  }
  appendCheckpoint(cand,b,cand.activeProfileId,'采用全队分配 · '+plan.title,true)
 },'采用全队资源方案前',{go:3,onError:allocationError});
 if(ok){
  closeP9Modal();teamAllocState=null;
  const feedback=document.createElement('p');feedback.className='note';feedback.id='allocSuccess';feedback.setAttribute('role','status');
  feedback.textContent='已采用「'+plan.title+'」 · '+plan.allocations.length+' 人，计划考试 '+plan.totalExams+' 次。尚未扣证，实机确认时扣除。';
  el('inventoryCard').prepend(feedback);feedback.scrollIntoView({block:'nearest'})
 }
}
