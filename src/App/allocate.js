'use strict';
// P12: Whole-team shared-inventory allocation workbench.
// Strictly scoped to one official branch's shared stock; preview and adoption never deduct seals.
let teamAllocState=null;

function openTeamAllocate(){
 ensureArchiveV2();
 const br=currentBranch();
 if(br.kind!=='official')return toast('全队资源分配仅适用于正式存档分支，试算分支请先转正式或独立试算');
 if(br.inventory.mode!=='shared')return toast('请先在当前正式分支启用并确认共享库存');
 const eligible=branchProfiles(br.id).filter(f=>!f.trial&&f.seed!=null&&levelOf(f)<99);
 if(!eligible.length)return toast('当前分支尚无已定种且未满级的正式队员');
 teamAllocState={
  branchId:br.id,
  invRev:br.inventoryRev||0,
  members:eligible.map(f=>({
   profileId:f.id,
   include:true,
   priority:f.id===s.id,
   levels:Math.min(f.levels||3,Math.min(5,99-levelOf(f))),
   maxExams:Math.min(f.tickets,16),
   tier:f.limits?.tier??0
  })),
  report:null
 };
 renderTeamAllocModal()
}

function renderTeamAllocModal(){
 if(!teamAllocState)return;
 const br=currentBranch();
 const st=br.inventory;
 const rows=teamAllocState.members.map((m,i)=>{
  const prof=archive.files.find(f=>f.id===m.profileId);
  if(!prof)return '';
  const maxLv=99-levelOf(prof);
  return '<div class="ocrCard"><div class="line"><label class="check7" style="margin:0"><input type="checkbox" data-alloc-inc="'+i+'" '+(m.include?'checked':'')+' onchange="teamAllocState.members['+i+'].include=this.checked;teamAllocState.report=null"><b>'+txt(who(prof))+'</b> <small style="display:inline">Lv.'+levelOf(prof)+'</small></label>'+
   '<label class="check7" style="margin:0"><input type="checkbox" data-alloc-prio="'+i+'" '+(m.priority?'checked':'')+' onchange="teamAllocState.members['+i+'].priority=this.checked;teamAllocState.report=null">锁定重点</label></div>'+
   '<div class="grid" style="margin-top:6px"><label>级数<input type="number" id="allocLv'+i+'" min="1" max="'+maxLv+'" value="'+m.levels+'" onchange="teamAllocState.members['+i+'].levels=+this.value;teamAllocState.report=null"></label>'+
   '<label>考次上限<input type="number" id="allocMax'+i+'" min="0" max="16" value="'+m.maxExams+'" onchange="teamAllocState.members['+i+'].maxExams=+this.value;teamAllocState.report=null"></label>'+
   '<label>证书档位<select id="allocTier'+i+'" onchange="teamAllocState.members['+i+'].tier=+this.value;teamAllocState.report=null">'+tierLabels.map((t,ti)=>'<option value="'+ti+'" '+(ti===m.tier?'selected':'')+'>'+t+'</option>').join('')+'</select></label></div></div>'
 }).join('');
 openP9Modal('全队共享资源分配建议',
  '<p class="hint">仅针对当前正式分支「'+txt(br.name)+'」的共享库存：'+tiers.map((t,i)=>t+' '+st.stock[i]).join(' / ')+' · 战象 '+st.elephant+'。预览与采用不扣证，每步实机确认时复核最新账本。</p>'+
  rows+
  '<button class="primary cta" id="runTeamOptBtn" onclick="runTeamOptimize()">计算全队分配方案</button>'+
  '<div id="teamOptResults" style="margin-top:12px"></div>');
 if(teamAllocState.report)paintTeamOptResults()
}

async function runTeamOptimize(){
 if(!teamAllocState)return;
 const br=currentBranch();
 if(br.id!==teamAllocState.branchId)return toast('当前分支已变更');
 const chosen=teamAllocState.members.filter(m=>m.include);
 if(!chosen.length)return toast('请至少勾选一名队员');
 const box=el('teamOptResults');
 if(box)box.innerHTML='<p class="hint">正在优化全队资源分配…</p>';
 try{
  const reqMembers=chosen.map(m=>{
   const prof=archive.files.find(f=>f.id===m.profileId);
   const a=current(prof);
   const k=clone(prof.kit||{jobs:[],mounts:[],levels:1,minimum:0,required:[],stage:0,fame:0,elephant:0});
   if(!k.jobs.includes(a.job))k.jobs.push(a.job);
   if(a.animal&&!k.mounts.some(x=>x.id===a.animal))k.mounts.push({id:a.animal,bond:a.bond});
   const lim=prof.limits?clone(prof.limits):null;
   return {
    profileId:prof.id,name:who(prof),priority:!!m.priority,tier:m.tier,maxExams:Math.max(0,Math.min(16,m.maxExams)),
    unit:prof.unit,level:levelOf(prof),seed:prof.seed,floor:prof.floor,current:a,kit:k,
    weights:prof.weights,limits:lim,levels:Math.max(1,Math.min(99-levelOf(prof),m.levels)),
    targets:prof.goal?.training?.targets||null,hard:prof.goal?.training?.hard||null,parts:null,swaps:0
   }
  });
  const invRev=br.inventoryRev||0;
  const rep=await rpc('teamOptimize',{sharedStock:br.inventory.stock,sharedElephant:br.inventory.elephant,members:reqMembers});
  teamAllocState.report=rep;
  teamAllocState.invRev=invRev;
  paintTeamOptResults()
 }catch(e){if(box)box.innerHTML='<div class="note">'+txt(e.message)+'</div>'}
}

function paintTeamOptResults(){
 const box=el('teamOptResults');if(!box||!teamAllocState?.report)return;
 const r=teamAllocState.report;
 const plans=[r.conservative,r.priority,r.balanced];
 const tbl='<table class="returns"><thead><tr><th>方案</th><th>耗证</th><th>总得分</th><th>净增分</th></tr></thead><tbody>'+
  plans.map(p=>'<tr><th>'+txt(p.title)+'</th><td>'+p.totalExams+'</td><td>'+p.totalScore+'</td><td>+'+p.totalDeltaScore+'</td></tr>').join('')+'</tbody></table>';
 const cards=plans.map(p=>{
  const rem='剩余：'+tiers.map((t,i)=>t+' '+p.remainingStock[i]).join(' / ')+' · 战象 '+p.remainingElephant;
  const detail=p.allocations.map(a=>'<div class="row"><div class="grow"><b>'+(a.priority?'★ ':'')+txt(a.name)+'</b> · '+tierLabels[a.tier]+' '+a.allocatedExams+' 次'+
   '<small>得分 '+a.score+'（比 0 考 +'+a.deltaScore+'）'+(a.opportunityCost?' · 换给队友机会成本 '+a.opportunityCost+' 分':'')+(a.unmetReason?' · 未达标：'+txt(a.unmetReason):'')+'</small></div></div>').join('');
  return '<article class="choice"><div class="line"><h3>'+txt(p.title)+(p.limited?'（近似）':'')+'</h3><b>共考 '+p.totalExams+' 次</b></div>'+
   '<small>'+rem+'</small>'+detail+
   '<button class="secondary cta" id="adoptTeam-'+p.kind+'" onclick="adoptTeamPlan(\''+p.kind+'\')">采用'+txt(p.title)+'（不扣证）</button></article>'
 }).join('');
 box.innerHTML=(r.limited?'<div class="note">部分候选已裁剪，结果标记近似。</div>':'')+tbl+cards
}

async function adoptTeamPlan(kind){
 if(!teamAllocState?.report||savingAction)return;
 const br=currentBranch();
 if(br.id!==teamAllocState.branchId||(br.inventoryRev||0)!==teamAllocState.invRev)
  return toast('共享库存已变动，请重新计算全队方案');
 const plan=teamAllocState.report[kind];
 if(!plan)return;
 closeP9Modal();
 const brId=br.id;
 const ok=await commitArchive(cand=>{
  const b=cand.branches.find(x=>x.id===brId);
  if(!b||(b.inventoryRev||0)!==teamAllocState.invRev)throw Error('P9:共享库存已变动，请重新计算');
  for(const alloc of plan.allocations){
   const prof=cand.files.find(f=>f.id===alloc.profileId&&f.branchId===brId);
   if(!prof)continue;
   const n=alloc.waits.length;
   const lim=prof.limits?clone(prof.limits):{stats:null,caps:null,minimums:zero(),tier:0,stock:b.inventory.stock.slice()};
   if(alloc.tier<=3)lim.tier=alloc.tier;
   lim.stock=b.inventory.stock.slice();
   prof.limits=lim;
   prof.goal={kind:'save',parts:Array(n).fill(1),minimum:0,required:[],index:0,waits:alloc.waits.slice(),limited:!!plan.limited}
  }
  appendCheckpoint(cand,b,cand.activeProfileId,'采用全队分配 · '+plan.title,true)
 },'采用全队资源方案前',{go:3});
 if(ok){teamAllocState=null;toast('已写入全队「'+plan.title+'」建议，实机确认时按最新账本扣除')}
}
