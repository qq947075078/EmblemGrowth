'use strict';
function input(id,label,val,min,max){return '<label>'+label+'<input type="number" inputmode="numeric" id="'+id+'" min="'+min+'" max="'+max+'" value="'+val+'"></label>'}
function number(id){let box=el(id),n=+box.value;if(!box.value||!Number.isInteger(n)||n<+box.min||n>+box.max)throw Error('请填写 '+box.min+' 至 '+box.max+' 的整数');return n}
function effectiveSwapMode(profile=s){
 if(profile.swapMode)return profile.swapMode;
 if(profile.spare)return 'single';
 if(profile.kit?.jobs?.length>1)return 'kit';
 return 'none'
}
function usableSpare(profile,spare){
 if(!spare)return false;
 const k=profile.kit;
 if(!k)return true;
 spare=effectiveMount(spare,profile.unit,k);
 if(!k.jobs.includes(spare.job))return false;
 const j=catalog.jobs[spare.job];
 if(k.stage&&k.stage<=2&&(j.certificate===2&&k.fame<8||j.certificate===5&&(k.route!==4||profile.unitKey!=='U006')))return false;
 return !spare.animal||k.mounts.some(m=>m.id===spare.animal&&m.bond===spare.bond)
}
function buildPlanRpc(profile,opts){
 const mode=opts.swapMode??effectiveSwapMode(profile);
 const payload={
  seed:profile.seed,floor:liveFloor(profile),
  levels:opts.levels,tickets:opts.tickets,weights:opts.weights,
  rates:current(profile).rates,limits:opts.limits,
  alternate:mode==='single'&&usableSpare(profile,opts.spare)?effectiveMount(opts.spare,profile.unit,profile.kit).rates:null,
  swaps:mode==='none'?0:(opts.swaps??profile.swaps??0)
 };
 if(mode==='kit'||mode==='all'){
  payload.swapMode=mode;
  payload.unit=profile.unit;
  payload.level=levelOf(profile);
  payload.current=current(profile);
  if(profile.kit)payload.kit=atlasKit(profile.kit,profile)
 }
 return payload
}
function modeTip(mode){
 return {none:'执行路线固定职业。可单独开启考证建议作比较。',kit:s.kit?.jobs?.length>1?'仅从已取得的职业和坐骑中选择。':'尚未登记其他职业，请先到「配装」核实资格。',all:'比较已取得、已核实可报考和图鉴任务解锁的职业。未取得资格仅供试算。',single:'请在下方选择一组备选职业和坐骑。'}[mode]
}
function gainHtml(values){
 return fmt(values).split('　').map(pair=>'<span class="gainPair">'+txt(pair)+'</span>').join('　')
}
function stepEffect(step,cfg){
 const from=description(current(s));
 if(!step.exam)return '<div class="stepEffect">'+txt(from)+' → '+txt(description(cfg||current(s)))+' · Lv.'+lv()+' → '+(lv()+1)+'</div>';
 const lim=routeLimits(s),tier=s.goal?.resourceTier===4?4:lim?.tier??0;
 const stock=tier===4?effectiveElephant(s):lim?.stock?.[tier];
 return '<div class="stepEffect">考试预算 '+s.tickets+' → '+Math.max(0,s.tickets-1)+' 次 · '+(stock==null?'未启用证书库存':tierLabels[tier]+' '+stock+' → '+Math.max(0,stock-1)+' 张')+'</div>'
}
function extras(){
 let alt=s.spare;
 const mode=effectiveSwapMode(s);
 const swapsVal=s.swaps??(mode==='kit'||mode==='all'?3:0);
 const modeOpts=[
  ['none','固定职业'],['kit','已取得'],['all','全职业试算'],['single','指定备选']
 ];
 const kitTip='<p class="hint" id="modeTip">'+modeTip(mode)+'</p>';
 return '<div class="grid two" style="margin-top:8px"><label>自动换职优化<select id="swapMode" onchange="onSwapModeChange()">'+modeOpts.map(([v,lbl])=>'<option value="'+v+'" '+(mode===v?'selected':'')+'>'+lbl+'</option>').join('')+'</select></label>'+
  '<label id="autoSwapsWrap"'+(mode==='none'||mode==='single'?' style="display:none"':'')+'>最多换职次数<input type="number" inputmode="numeric" id="autoSwaps" min="0" max="20" value="'+swapsVal+'"></label></div>'+kitTip+
  '<details id="dual" '+(mode==='single'||alt?'open':'')+'><summary>换职与坐骑 · '+(mode==='single'&&alt?'已启用':mode==='kit'?'自动已取得职业':mode==='all'?'自动全部职业':'可选')+'</summary><small>手动指定单备选职业（仅选「手动指定 1 个备选职业」时生效）。换装不消耗种子，考试另计。</small>'+
  jobField('altJob',alt?.job??-1)+
  '<div id="altFields"></div></details>'
}
function onSwapModeChange(){
 const mode=el('swapMode')?.value||'none';
 const wrap=el('autoSwapsWrap');
 if(wrap)wrap.style.display=(mode==='kit'||mode==='all')?'':'none';
 el('modeTip').textContent=modeTip(mode);
 el('dual').querySelector('summary').textContent='换职与坐骑 · '+(mode==='single'?'指定备选':'可选');
 if(mode==='single'&&el('dual'))el('dual').open=true;
 invalidate()
}
function animalsForAlt(initial=false){
 let j=+el('altJob').value, a=initial?effectiveMount(s.spare,s.unit,s.kit):null;
 if(j===-1){el('altFields').innerHTML='';return}
 el('altFields').innerHTML=mountFields(j,a?.animal,a?.bond||0,true)+
 select('altBonus','额外修正',['无','战车兵之道 35','战车兵之道 45','战象兵之道 45'],a?.bonus||0)+input('swaps','最多切换次数（含坐骑）',a?s.swaps:2,0,20);
 filterMountSelect(el('altAnimal'),j,s.unit,s.kit);
 syncMount(true);el('altAnimal').onchange=()=>syncMount(true);
}
function invalidate(){
 activeId++;planned=null;lastPlanView=null;
 if(el('route'))el('route').innerHTML='<div class="note">条件已变更，请重新规划后再确认。</div>'
}
let lastPlanView=null;
function optionsPanel(){
 const parent=document.createElement('div');
 const lim=effectiveLimits(s);
 parent.innerHTML=Limits.html(lim);
 for(const [id,caption] of [['limPanel','面板、封顶与考试保底'],['limStock','转职证库存']]){
  const box=parent.querySelector('#'+id);
  if(!box)continue;
  const row=box.closest('details');
  row.querySelector('summary').textContent=caption;
  row.querySelector('summary').dataset.for=id;
 }
 if(isSharedActive(s)){
  const stockBox=parent.querySelector('#limStock');
  if(stockBox){stockBox.checked=true;stockBox.setAttribute('checked','');stockBox.setAttribute('disabled','')}
  for(let i=0;i<4;i++){const c=parent.querySelector('#limCount'+i);if(c)c.setAttribute('readonly','')}
  const hint=parent.querySelector('#limStockBox p.hint');
  if(hint)hint.textContent='当前分支已启用共享库存（账本统一管理，预览不扣证）。如需盘点修改，请前往「队伍 → 盘点库存」。'
 }
 return parent.innerHTML
}
function readEffectiveLimits(){
 const raw=Limits.read();
 if(!isSharedActive(s))return raw;
 const b=currentBranch();
 return {
  stats:raw?.stats??null,
  caps:raw?.caps??null,
  minimums:raw?.minimums??zero(),
  tier:raw?.tier??(s.limits?.tier??0),
  stock:b.inventory.stock.slice()
 }
}
function plan(){
 if(s.goal)return activeGoal()+exportPlanButton();
 if(s.seed==null)return '<div class="card"><h2>先确定当前种子</h2><p class="hint">可以录入连续升级推算，也可以直接填写已知种子。</p><button class="primary cta" onclick="go(1)">前往反解</button></div>';
 return '<div class="card"><div class="line"><h2>培养路线</h2>'+seedBadge(true)+'</div><p class="hint">当前种子 '+s.seed+'　·　Lv.'+lv()+'</p><div id="planCounts">'+counts()+'</div><div class="line examControls"><button class="text" onclick="editExamProgress()">'+(s.kit?.stage?txt(stages[s.kit.stage])+' · 名声 '+s.kit.fame+' · 核对考证条件 ›':'设置篇章与名声，开启考证建议 ›')+'</button>'+examFilterEntry()+'</div>'+
 (lv()<99?'<div id="options" oninput="invalidate()"><div class="grid two">'+input('levels','规划级数',Math.min(s.levels,99-lv()),1,99-lv())+input('tickets','最多考试次数',s.tickets,0,40)+'</div>'+extras()+'<label class="aiCheck"><input type="checkbox" id="examAdvice" '+(s.examAdvice===false?'':'checked')+'>比较新考职业的收益</label>'+optionsPanel()+coachPanel('w')+'<details><summary>调整九项权重 · 同分优先少考试</summary><div class="grid stats">'+names.map((n,i)=>input('w'+i,n,s.weights[i],0,100)).join('')+'</div></details></div><button class="primary cta" onclick="preview(true)">重新规划</button>':'已达满级')+
 (s.done.length?'<button class="text" onclick="undo()">撤回上一步</button>':'')+'</div><div id="route"></div>'
}
async function preview(change=false,showResult=false){
 let req=++activeId;
 if(!change){
   animalsForAlt(true);
   document.querySelectorAll('#options details').forEach(x=>x.open=false)
 }
 planned=null;
 const profile=s, invRev=sharedInventoryRev(s), choices={levels:number('levels'),tickets:number('tickets'),weights:names.map((n,i)=>number('w'+i))};
 let spare=s.spare, swapMode=effectiveSwapMode(s), swaps=s.swaps??(["all","kit"].includes(swapMode)?3:0), limits=change?readEffectiveLimits():effectiveLimits(s);
 if(change){
    swapMode=el('swapMode')?.value||swapMode;
    let job=+el('altJob').value;
    if(swapMode==='none'){
     // A saved alternate is inactive until explicitly selected again.
     if(job>=0&&job!==spare?.job)swapMode='single';
     else{if(job<0)spare=null;swaps=0}
    }
    if(swapMode==='single'){
     if(job<0){spare=null;swaps=0;swapMode='none'}
     else{
      if(s.kit&&!s.kit.jobs.includes(job))return toast('指定备选需要先在配装登记该职业资格');
      swaps=number('swaps');
      const cfg={unit:s.unit,job,bond:+el('altBond').value,bonus:+el('altBonus').value,animal:catalog.jobs[job].animals[+el('altAnimal').value-1]?.id||''};
      if(!usableSpare(s,cfg))return toast('备选配装与篇章、名声或已获资格不符');
      spare=effectiveMount(spare,s.unit,s.kit);
      const match=spare&&['job','bond','bonus','animal'].every(k=>cfg[k]===spare[k]);
      spare={...cfg,rates:match?spare.rates:await rpc('setup',cfg)};
      if(req!==activeId||s!==profile)return
     }
    }else if(swapMode==='kit'||swapMode==='all'){
     swaps=el('autoSwaps')?number('autoSwaps'):(s.swaps??3);
    }
    if(req!==activeId)return
 }
 if(req!==activeId)return;
 let opts=buildPlanRpc(s,{...choices,limits,spare,swaps,swapMode});
 el('route').innerHTML='<div class="card hint">正在比较升级路线…</div>';
 let report,forecast='',opening=null;
 try{report=await rpc('plan',opts)}
 catch(e){if(req===activeId)el('route').innerHTML='<div class="note">'+txt(e.message)+'</div>';return}
 const valid=()=>req===activeId&&s===profile&&tab===2;
 if(!valid())return;
 const advice=change?el('examAdvice').checked:s.examAdvice!==false;
 try{if(advice)forecast=await examForecast(choices.levels,choices.tickets,choices.weights,limits,
  swapMode==='none'?3:swaps,valid,row=>opening=row)}
 catch(e){forecast='<small>考证试算未完成 · '+txt(e.message)+'</small>'}
 const {route,baseline,budget,limited,pool}=report;
 if(!valid()||!el('route'))return;
 if(change){
    if(savingAction)return;
    const next={...s,...choices,spare,swaps,swapMode,limits,examAdvice:advice};
    if(!await commitAction(next,'调整规划前',false)){invalidate();return}
    el('planCounts').innerHTML=counts();
    document.querySelectorAll('#options details').forEach(x=>x.open=false);
 }
 planned=route;planned.invRev=invRev;planned.pool=pool||null;planned.afterFirst=report.afterFirst||null;
 lastPlanView={...report,forecast,opening,pool:pool||null};
 paintPlannedRoute();
 if(change||showResult)requestAnimationFrame(()=>{if(req===activeId)el('route')?.scrollIntoView({block:'start'})})
}
function paintPlannedRoute(){
 if(!lastPlanView||!el('route'))return;
 const {route,baseline,budget,limited,pool}=lastPlanView;
 const lim=effectiveLimits(s);
 const hasPanel=!!lim?.stats;
 let previousKey=pool?0:false;
 const cfgOf=t=>pool?(pool[t.choiceIndex||0]||current(s)):(t.alternate?effectiveMount(s.spare,s.unit,s.kit):current(s));
 const title=t=>description(cfgOf(t));
 const label=t=>{
  const curKey=pool?(t.choiceIndex||0):!!t.alternate;
  const switched=curKey!==previousKey;
  previousKey=curKey;
  return {switched,text:(switched?'切换至 ':'')+title(t)}
 };
 let l=lv(),slot=0,count=route.steps.filter(x=>x.exam).length,a=route.steps[0];
 const running=hasPanel?lim.stats.slice():zero();
 const stepCards=route.steps.map(t=>{
  slot++;
  if(t.exam){
   return '<div class="examCard planStep"><div class="line"><div class="lvHead"><span class="examIcon">◆</span><b>资格考试跳过</b><span class="slotChip">#'+slot+'</span></div><span class="badge passBadge">门槛 '+t.pass+'%</span></div><small>推进 1 次种子，不升级</small></div>'
  }
  const info=label(t);
  const fromLv=l++;
  for(let k=0;k<9;k++){
   running[k]+=t.gains[k];
   if(hasPanel&&lim.caps)running[k]=Math.min(lim.caps[k],running[k])
  }
  const pts=total(t.gains),items=t.gains.filter(v=>v>0).length,hot=items>=6||pts>=6;
  return '<div class="lvCard planStep'+(hot?' hotRoll':'')+'"><div class="line"><div class="lvHead"><span class="lvPill">Lv.'+fromLv+' → '+l+'</span><span class="slotChip">#'+slot+'</span>'+(info.switched?'<span class="badge">换装</span>':'')+'</div><span class="lvGainPill'+(hot?' hot':'')+'">+'+pts+' 点 · '+items+' 项</span></div>'+
   '<div class="lvSub"><span>'+txt(info.text)+'</span></div>'+
   statMatrixHtml(t.gains,running.slice(),hasPanel?lim.caps:null,!hasPanel)+'</div>'
 }).join('');
 const blocked=planRestriction(route);
 const stageHint=pool&&effectiveSwapMode(s)==='all'&&!s.kit?.stage?'未设置篇章，仅使用已取得资格。请在配装中核对篇章。':'';
 el('route').innerHTML=(lastPlanView.forecast?'<section class="card examForecast">'+lastPlanView.forecast+'</section>':'')+'<div class="card result"><small>'+(lastPlanView.forecast?(count?'独立跳点方案 · ':'直接升级方案 · '):'')+(limited?'近似推荐　·　':'')+'下一个操作　/　Lv.'+lv()+'</small><h2>'+(a.exam?'参加 1 次资格考试':(a.alternate?'切换至 ':'使用 ')+title(a)+' 升级')+'</h2>'+stepEffect(a,cfgOf(a))+'<p>'+(a.exam?'预计通过所需合格率至少 '+a.pass+'%':gainHtml(a.gains))+'</p><div class="summary"><div>总涨点<i>+'+total(route.total)+'</i></div><div>直接升级<i>+'+total(baseline.total)+'</i></div><div>考试次数<i>'+count+'</i></div></div>'+(blocked?'<p>'+txt(blocked)+'</p><button class="cta secondary" onclick="go(7)">核对配装</button>':'<button class="cta secondary" onclick="advance()">'+(a.exam?'确认已考试':'实机涨点一致，确认升级')+'</button>')+'</div>'+
 panelReport(route,budget,limited,lastPlanView)+
 '<div class="card"><div class="line"><h2>操作顺序</h2><span class="badge">'+route.steps.length+' 步</span></div><p class="hint">'+stageHint+(blocked?'含未取得的配置，当前路线仅供试算。':'请按实机资格操作。')+'通过考试后会按填写的保底结算，再重新规划。切换配置本身不消耗种子。</p>'+
 exportPlanButton()+statModeToggleHtml()+
 (statListMode==='totals'&&!hasPanel?'<small class="hint" style="margin:4px 0 8px">未启用当前面板，总体数值显示自 Lv.'+lv()+' 起的累计增量（启用面板后显示真实总数值）。</small>':'')+
 '<div class="planStepList">'+stepCards+'</div>'+
 '<details><summary>九维累计与加权比较</summary>'+miniStatPills(route.total,true)+'<p style="margin-top:6px">路线得分 '+route.score+'　直接升级 '+baseline.score+'</p>'+
 (typeof renderStatRadarSvg==='function'?renderStatRadarSvg(hasPanel?[
  {label:'当前 Lv.'+lv(),values:lim.stats,color:'#7b948c',fill:'rgba(123,148,140,0.16)',dash:'4 3'},
  {label:'预计 Lv.'+(lv()+route.steps.filter(x=>!x.exam).length),values:lim.stats.map((v,i)=>Math.min(lim.caps[i],v+route.total[i])),color:'#136955',fill:'rgba(19,105,85,0.28)'}
 ]:[{label:'本段累计涨点',values:route.total,color:'#136955',fill:'rgba(19,105,85,0.28)'}],hasPanel?lim.caps:null):'')+
 '</details></div>'
}
const tiers=['初级','中级','上级','最上级'];
function panelReport(route,budget,limited,detail){
 const m=effectiveLimits(s);
 let stock=m?.stock?(isSharedActive(s)?'共享':'')+tiers[m.tier]+'证 '+m.stock[m.tier]+' 张 · 本段最多考 '+budget+' 次':'未限制证书库存';
 let panel=m?.stats?'<div class="panelGrid">'+names.map((n,i)=>{
  let start=m.stats[i],end=start+route.total[i],cap=m.caps[i];
  return '<div class="'+(end>=cap?'cap':'')+'"><small>'+n+' / '+cap+'</small><b>'+start+' → '+end+'</b></div>'
 }).join('')+'</div>':'<small>未设置属性上限，按不封顶推演。</small>';
 return '<div class="card"><div class="line"><h3>预计面板</h3><button class="text" id="mismatch" onclick="openFix()">实机不符 ›</button></div><p class="hint">'+stock+'</p>'+panel+
 '<p class="hint">'+(limited?'近似推荐':'当前条件下精确求解')+' · 加权得分 '+route.score+'，直接升级 '+detail.baseline.score+'</p>'+
 (limited?'<p class="note">从第 '+detail.firstCut+' 步起，共 '+detail.cutLayers+' 步筛减了候选路线。单步最多有 '+detail.peakStates+' 个状态，保留 192 个。可能遗漏更优路线，可缩短规划级数重算。</p>':'')+'</div>'
}
function remember(exam){
 return {origin:s.origin||null,examAdvice:s.examAdvice,kit:s.kit||null,weights:s.weights,goal:s.goal||null,seed:s.seed,exam,levels:s.levels,tickets:s.tickets,current:s.current||null,spare:s.spare||null,swaps:s.swaps||0,swapMode:s.swapMode||null,
  limits:s.limits||null,verified:!!s.verified,matchStreak:s.matchStreak}
}
// A theoretical route may require a later unowned job. Block before even spending its first exam.
function planRestriction(route){
 if(!route?.pool)return '';
 const k=draftKit(),missing=new Set();
 for(const t of route.steps){
  if(t.exam)continue;
  const c=route.pool[t.choiceIndex??0],job=c&&catalog.jobs[c.job];
  if(!job||!allowedJob(job,k.stage))return '职业与当前篇章不符，请核对配装。';
  if(!k.jobs.includes(c.job))missing.add(job.name);
  if(c.animal&&!k.mounts.some(m=>m.id===c.animal&&m.bond===c.bond))missing.add(description(c));
 }
 return missing.size?'仅供试算 · 请在配装中核实并登记：'+[...missing].join('、')+'。也可改用已取得职业重新规划。':''
}
function advance(){
 const t=planned?.steps[0];if(!t||t.seed!==s.seed)return;
 const blocked=planRestriction(planned);if(blocked)return toast(blocked);
 if(!t.exam||!s.limits?.stats)return settle(t,0,false);
 const delta=s.limits.minimums?.map((v,i)=>Math.max(0,v-s.limits.stats[i]))||zero();
 const d=el('examDialog');
 el('bonusText').textContent='通过后保底补正 · '+fmt(delta)+'。通过和未通过都会消耗一次考试机会，随后请按原配置继续。';
 el('passed').onclick=()=>{d.close();settle(t,0,true)};
 el('failed').onclick=()=>{d.close();settle(t,0,false)};
 d.showModal()
}
// Commit the whole step, including its undo record, before publishing new state.
async function commitAction(next,reason,advancePage=true){
 const targetId=s.id,targetBranchId=archive.activeBranchId;
 return commitArchive(cand=>{
  if(cand.activeProfileId!==targetId||cand.activeBranchId!==targetBranchId)return false;
  const idx=cand.files.findIndex(f=>f.id===targetId);
  if(idx<0)return false;
  cand.files[idx]=clone(next)
 },reason,{pulse:advancePage,advancePage,stay:!advancePage})
}
function settle(step,skips,passed,correction=false){
 if(savingAction||(!skips&&step.seed!==s.seed))return;
 if(correction){
  if(s.goal||step.exam||step.alternate&&!usableSpare(s,s.spare))return toast('请先核对当前配装与目标');
 }else{
  if(!planned||step!==planned.steps[0])return;
  const blocked=planRestriction(planned);if(blocked)return toast(blocked)
 }
 if(s.goal&&(skips||step.alternate||step!==planned.steps[0]||step.exam!==(s.goal.waits[s.goal.index]>0)))return;
 const shared=isSharedActive(s);
 if(shared&&!correction&&!skips&&planned.invRev!=null&&planned.invRev!==sharedInventoryRev(s))
  return toast('分支共享库存已变动，请重新规划后再确认');
 const before={...remember(step.exam),skips,txId:null,sharedSpend:null};
 const special=s.goal?.resourceTier===4;
 let m=routeLimits(s);
 const used=skips+(step.exam?1:0);
 if(used>s.tickets||m?.stock&&used>m.stock[m.tier])return toast('剩余考试次数或证书库存不足，请重新规划');
 if(shared&&!skips&&!correction){
  const avail=Math.min(s.tickets,m?.stock?.[m.tier]??s.tickets);
  if(s.goal&&total(s.goal.waits.slice(s.goal.index))>avail)
   return toast('共享库存不足以完成当前路线，请重新规划');
  if(!s.goal&&planned.steps&&planned.steps.filter(x=>x.exam).length>avail)
   return toast('共享库存已变动，当前方案超出可用库存，请重新规划');
 }
 for(let i=0;i<skips;i++)m=Limits.apply(m,{exam:true,gains:zero()},false);
 m=Limits.apply(m,step,passed);
 if((s.limits||shared)&&!m)return toast('面板或库存无效，请重新规划');
 const next={...s,done:[...s.done,before],limits:m,seed:step.next,tickets:s.tickets-used};
 // Only an explicit confirmation of the predicted level counts. Exams keep the streak.
 if(correction||skips){
  next.verified=false;next.origin='mismatch';delete next.matchStreak
 }else if(!step.exam&&needsSeedCheck(s))next.matchStreak=(s.matchStreak||0)+1;
 if(special){
  m.stock=effectiveLimits(s).stock;
  next.kit={...s.kit,elephant:effectiveElephant(s)-used}
 }
 if(s.goal){
  const g=next.goal=clone(s.goal);
  if(step.exam)g.waits[g.index]--;
  else g.index++;
  if(!step.exam&&(g.outfit||g.training||g.manual)){
   if(g.training&&planned.switching)g.training.swaps--;
   if(!planned.afterFirst)return;
   next.current=planned.afterFirst;
   if(g.outfit)g.outfit=effectiveMount(g.outfit,s.unit,s.kit);
   // Preserve the user's ordinary two-setup plan across a zero-cost comparison.
   if(s.spare&&['job','animal','bond'].every(k=>s.spare[k]===next.current[k])&&
      ['job','animal','bond'].some(k=>current(s)[k]!==next.current[k]))next.spare=current(s);
  }
 }
 if(!step.exam&&!correction&&planned.pool&&!skips){
  const idx=step.choiceIndex??0;
  next.current=clone(planned.afterFirst||planned.pool[idx]);
  if(s.kit){
   const {jobs,mounts}=draftKit();
   next.kit={...s.kit,jobs,mounts}
  }
  if(idx>0)next.swaps=Math.max(0,(s.swaps||0)-1)
 }else if(step.alternate&&!step.exam){next.current=s.spare;next.spare=current(s);next.swaps--}
 if(!step.exam){
  before.record={job:current(next).job,gains:step.gains.slice()};
  next.levels=Math.max(1,s.levels-1)
 }
 const spend=used>0?{kind:skips?'align_exam':'exam',tier:special?4:(m?.tier??0),count:used,
  note:skips?'偏差补记 '+skips+' 次考试':(passed?'资格考试（通过）':'资格考试（未通过）')}:null;
 const cpNote=step.exam?(passed?'考试通过':'考试未通过'):skips?'偏差同步 Lv.'+(lv()+1):'升级至 Lv.'+(lv()+1);
 return commitProfileStep({nextProfile:next,reason:step.exam?'确认考试前':skips?'同步实机前':'确认升级前',spend,advancePage:true,checkpointReason:cpNote}).then(async ok=>{
  if(ok&&next.matchStreak===2&&before.matchStreak===1)toast('连续两级涨点一致，已标记「实机已验证」');
  if(ok&&(step.exam||correction))await resumeTimeline(correction?'已同步升级与 '+skips+' 次漏记考试':passed?'考试通过，已应用实机补正':'已确认考试消耗');
  return ok
 })
}
function undo(){return undoWithLedger(false)}
let actual=[],fixRound=0,fixTimer;
function openFix(){if(s.goal)return dailyCorrection();actual=zero();drawFix();clearTimeout(fixTimer);el('fix').showModal()}
function drawFix(){
 ++fixRound;
 el('fixStats').innerHTML=actual.map((v,i)=>'<button class="'+(v?'on':'')+'" onclick="actual['+i+']=(actual['+i+']+1)%3;drawFix()">'+names[i]+'<br>'+(v?'+'+v:'–')+'</button>').join('');
 el('matches').innerHTML='';clearTimeout(fixTimer);
 fixTimer=setTimeout(()=>{if(el('fix').open)findFix()},350)
}
async function findFix(){
 clearTimeout(fixTimer);
 const owner=s,round=++fixRound;
 try{
 let result=await rpc('align',{seed:s.seed,rates:current(s).rates,alternate:usableSpare(s,s.spare)?effectiveMount(s.spare,s.unit,s.kit).rates:null,swaps:s.swaps||0,
   levels:1,floor:liveFloor(),tickets:s.tickets,weights:s.weights,limits:effectiveLimits(s),observed:actual});
 if(owner!==s||round!==fixRound||!el('fix').open)return;
 let box=el('matches');
 if(result.length===0){box.textContent='没有匹配。请核对成长率、封顶与考试保底，必要时重新观测。';return}
 if(result.length>1){box.textContent='有 '+result.length+' 个可能的操作组合，请核对后重新观测。未修改档案。';return}
 let {step,skips}=result[0];
 let label=description(step.alternate?effectiveMount(s.spare,s.unit,s.kit):current(s));
 const lim=effectiveLimits(s);
 const charge=skips?(lim?.stock?'将扣除 '+txt(tlTiers[lim.tier])+'证 '+skips+' 张。':'将扣除 '+skips+' 次考试预算。'):'';
 box.innerHTML='<p>匹配到 '+skips+' 次考试后以 '+txt(label)+' 升级。同步后请重新核对两次升级。下一种子 '+step.next+'。'+charge+'</p><button class="cta primary" id="sync">确认同步本次升级</button>';
 el('sync').onclick=()=>{if(owner!==s||round!==fixRound)return;el('fix').close();settle(step,skips,false,true)}
 }catch(e){if(round===fixRound&&el('fix').open)el('matches').textContent=e.message}
}

/* P14.5 — independent unlimited preview. Never publish to planned, save, or settle. */
let freeSession=null,freeCheckpoint=null;
function freePage(){
 freeSession=null;
 if(s.seed==null||lv()>=99)return '<section class="card">请先确定未满级角色的种子。</section>';
 const k=draftKit(),max=99-lv();
 return '<section class="card" id="freeForm" oninput="clearFree()"><div class="line"><h2>∞ 无限制规划</h2><span class="badge">只读试算</span></div>'+
 '<p class="hint">Lv.'+lv()+' · '+txt(stages[k.stage])+' · '+(s.limits?.stats?'沿用面板与封顶':'未启用面板封顶')+'。不限考试次数、证书和换职次数，不改存档。</p>'+
 '<p class="hint">'+txt(protagonistRoutes[k.route||0])+' · 名声 '+k.fame+' · 已登记 '+k.jobs.length+' 职业。试算仍检查角色、篇章与解锁条件。考试前请核实技能和专用物品。</p>'+(!s.goal?'<button class="text" onclick="go(7)">核对主角路线与可报考清单 ›</button>'+examFilterEntry():'')+
 '<div class="grid two">'+input('freeLevels','规划级数',Math.min(max,s.levels||5),1,max)+
 '<label>职业范围<select id="freeScope"><option value="all">已取得、可报考及图鉴解锁</option><option value="kit">已取得职业</option><option value="current">仅当前配置</option></select></label></div>'+
 '<div class="segments" id="freeModes"><button aria-pressed="true" onclick="freeMode(false)">按权重</button><button aria-pressed="false" onclick="freeMode(true)">按属性目标</button></div>'+
 '<div id="freeWeighted">'+coachPanel('freeW')+'<small>权重越高越优先。设为 0 的属性不计分。</small><div class="grid stats">'+names.map((n,i)=>input('freeW'+i,n,s.weights[i],0,100)).join('')+'</div></div>'+
 '<div id="freeTarget" hidden><small>填写整段路线想增加的点数，0 表示不限。超出目标的部分不计分。</small><div class="grid stats">'+names.map((n,i)=>input('freeT'+i,n+' +',0,0,196)).join('')+'</div></div>'+
 '<p class="hint">考试仅推进种子，不预支通过奖励。若实机面板发生补正，请按新面板重算。'+(!k.stage?'未设置篇章，仅使用已取得资格。':'')+'</p>'+
 '<button id="runFree" class="primary cta" onclick="runFree()">生成无限制路线</button></section>'+
 '<div id="freeStatus" role="status"></div><div id="freeResult"></div>'
}
function clearFree(){
 freeSession=null;
 el('freeStatus').textContent='';el('freeResult').textContent='';
 el('runFree').disabled=false
}
function freeMode(target){
 clearFree();el('freeWeighted').hidden=target;el('freeTarget').hidden=!target;
 Array.from(el('freeModes').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(!!i===target)))
}
function freeSummary(rows,q){
 const gains=zero(),maxima=zero();
 let score=0,upper=0,exams=0,changes=0,prev=0;
 for(const r of rows){
  score+=r.score;upper+=r.upper;exams+=r.wait;
  if(prev!==r.index)changes++;
  prev=r.index;
  gains.forEach((v,i)=>{gains[i]+=r.step.gains[i];maxima[i]+=r.maxima[i]})
 }
 const capBound=total(maxima.map((v,i)=>q.weights[i]*Math.min(q.room[i],v,q.caps[i]-q.stats[i])));
 return {gains,score,upper:Math.min(upper,capBound),exams,changes}
}
function preferFree(a,b){
 return !b||a.score>b.score||a.score===b.score&&(a.exams<b.exams||a.exams===b.exams&&a.changes<b.changes)
}
// Only compare complete, replayable routes. Equal exam counts keep the best
// score then fewest changes. A later point must improve the score strictly.
function freeFrontier(q,extra){
 const sorted=[q.best,...(q.frontier||[]),...extra].sort((a,b)=>a.exams-b.exams||b.score-a.score||a.changes-b.changes);
 const points=[];
 for(const b of sorted)if(!points.length||b.score>points[points.length-1].score)points.push(b);
 return points.length<=3?points:[points[0],points[Math.floor(points.length/2)],points[points.length-1]]
}
function freeProof(q,b){
 // Each job is available at every slot of its level. With no binding caps or
 // targets each maximum is independent of earlier rolls. By induction the
 // earliest maximum at each level gives the earliest possible final slot.
 const independent=!q.target&&q.caps.every((x,i)=>x-q.stats[i]>=2*q.levels)&&
  q.rows.every(r=>r.score===r.upper)&&b.exams===q.rows.reduce((n,r)=>n+r.wait,0)&&b.score===b.upper;
 const cheapest=independent||b.exams===0||(q.joint?.slots??0)>=q.levels+b.exams-1;
 return {exact:b.score===b.upper,cheapest,independent}
}
function showFreeChoice(i){
 const q=freeSession;
 if(!q||q.running||!q.frontier?.[i])return;
 q.choice=i;paintFree(q)
}
async function runFree(deeper=false){
 const id=activeId,profile=s,box=el('freeResult'),status=el('freeStatus');
 let q=freeSession;
 const live=()=>q===freeSession&&id===activeId&&profile===s&&el('freeResult')===box;
 try{
  if(!deeper){
   clearFree();
   const levels=number('freeLevels'),target=!el('freeTarget').hidden;
   const values=names.map((_,i)=>number((target?'freeT':'freeW')+i));
   if(!values.some(Boolean))throw Error(target?'请至少填写一项属性目标':'请至少设置一项非零权重');
   const stats=s.limits?.stats?.slice()||zero(),caps=s.limits?.caps?.slice()||Array(9).fill(999);
   const scope=el('freeScope').value;
   const key=JSON.stringify([s.id,s.seed,lv(),current(s),liveFloor(),atlasKit(draftKit()),scope,levels,target,values,stats,caps]);
   if(!q&&freeCheckpoint?.key===key){
    q=freeSession={...freeCheckpoint,running:false};
    status.textContent='已恢复本次应用运行期间的上次试算';paintFree(q);return
   }
   freeCheckpoint=null;
   q=freeSession={key,levels,target,scope,stats,caps,room:target?values:Array(9).fill(999),
    weights:target?values.map(x=>Number(x>0)):values,rows:[],kit:atlasKit(draftKit()),start:lv(),seed:s.seed}
  }
  if(!q||q.running)return;
  q.running=true;el('runFree').disabled=true;box.textContent='';
  const rows=[],gains=zero();
  let seed=q.seed,previous=0,same=true;
  for(let l=0;l<q.levels;l++){
   if(!live())return;
   const old=same?q.rows[l]:null;
   let r=old;
   if(!old||old.score<old.local){
    status.innerHTML='<div class="card">正在搜索第 '+(l+1)+' / '+q.levels+' 级 <button class="text" onclick="stopFree()">停止</button></div>';
    const p={swapMode:'free',scope:q.scope,unit:s.unit,seed:old?.resume??seed,level:q.start+l,levels:1,
     tickets:0,swaps:0,kit:q.kit,current:current(s),rates:current(s).rates,floor:liveFloor(),
     weights:q.weights,previous,room:q.room.map((v,i)=>Math.max(0,v-gains[i])),
     limits:{stats:q.stats.map((v,i)=>v+gains[i]),caps:q.caps,tier:0},scan:deeper?8192:1024};
    const found=await rpc('plan',p);
    if(!live())return;
    if(old){
     found.wait+=old.checkedCount;found.checkedCount+=old.checkedCount;
     if(found.score<=old.score)r={...old,resume:found.resume,checkedCount:found.checkedCount};
     else {r=found;same=false}
    }else r=found
   }
   rows.push(r);seed=r.step.next;previous=r.index;
   r.step.gains.forEach((v,i)=>gains[i]+=v)
  }
  if(!live())return;
  q.rows=rows;
  const result=freeSummary(rows,q);
  if(preferFree(result,q.best))
   q.best={...result,rows};
  const candidates=[];
  if(!q.joint||q.joint.cursor){
   status.innerHTML='<div class="card">正在比较跨级路线… <button class="text" onclick="stopFree()">停止</button></div>';
   const alt=await rpc('plan',{swapMode:'free',refine:true,scope:q.scope,unit:s.unit,seed:q.seed,
    level:q.start,levels:q.levels,tickets:0,kit:q.kit,current:current(s),rates:current(s).rates,floor:liveFloor(),
    weights:q.weights,room:q.room,limits:{stats:q.stats,caps:q.caps,tier:0},cursor:q.joint?.cursor,
    horizon:q.joint?.horizon??(result.score===result.upper?q.levels+result.exams:Math.max(q.levels+result.exams,q.levels*128))});
   if(!live())return;
   q.joint={deep:deeper,truncated:alt.truncated,work:alt.work,slots:alt.completedSlots,horizon:alt.horizon,
    cursor:alt.cursor,limit:alt.stateLimit};
   for(const route of [...alt.alternatives,alt.rows]){
    if(route.length!==q.levels)continue;
    const other=freeSummary(route.map((r,i)=>({...r,upper:rows[i].upper,maxima:rows[i].maxima})),q);
    const candidate={...other,rows:route};
    if(preferFree(other,q.best))q.best=candidate;
    candidates.push(candidate)
   }
  }
  q.frontier=freeFrontier(q,candidates);q.choice=q.frontier.length-1;
  freeCheckpoint=q;
  status.textContent='';paintFree(q)
 }catch(e){
  if(id===activeId&&el('freeStatus')===status){
   status.textContent=e.message;if(q?.best)paintFree(q)
  }
 }finally{if(q&&live()){q.running=false;el('runFree').disabled=false}}
}
function stopFree(){
 const old=freeSession;clearFree();
 el('freeStatus').textContent='已停止搜索';
 if(old?.best){freeSession={...old,running:false};paintFree(freeSession)}
}
function paintFree(q){
 const b=q.frontier?.[q.choice]??q.best;
 const {exact,cheapest,independent}=freeProof(q,b);
 const joint=q.joint;
 const more=!!joint?.cursor||(q.best.score<q.best.upper&&q.rows.some(r=>r.score<r.local));
 const detail=!joint?'':'跨级比较已完成 '+joint.slots+' / '+joint.horizon+' 个位置（考试与升级合计）。'+
  (joint.limit?'已达到内存保护上限，保留已完成路线。':joint.cursor?'可在本次应用运行期间续算，重启后清除。':joint.slots===joint.horizon?'本轮范围已查完。':'已达到理论得分上限。');
 const proof=exact?(cheapest?'已证得分最高，且同分考试最少。':'得分已达上限，尚未证明考试最少。'):
  (cheapest?'达到此分数的考试次数已最少。':'此路线的最低考试次数尚未证明。')+
  (b===q.best?'尚未证明全局最高分。':'');
 const picker=q.frontier?.length>1?'<section id="freeChoices" class="card"><h2>得分与考试次数</h2><p class="hint">已找到的代表路线，点选查看逐级操作。</p>'+
  q.frontier.map((r,i)=>'<button class="freeChoice" aria-pressed="'+(i===q.choice)+'" onclick="showFreeChoice('+i+')"><b>'+
   (i===0?'省考试':i===q.frontier.length-1?'最高分':'折中')+'</b><span>'+r.score+' 分 · 考试 '+r.exams+' 次 · 换职或换装 '+r.changes+' 次</span></button>').join('')+'</section>':'';
 const missing=new Set();
 let prev=0;
 const cards=b.rows.map((r,i)=>{
  const c=r.config,change=r.index!==prev;prev=r.index;
  if(!q.kit.jobs.includes(c.job))missing.add(catalog.jobs[c.job].name);
  return '<div class="freeStep"><div class="line"><b>Lv.'+(q.start+i)+' → '+(q.start+i+1)+'</b><span class="badge">'+(r.wait?'先考试 '+r.wait+' 次':'直接升级')+'</span></div>'+
   '<p>'+(change?'换至 ':'保持 ')+txt(description(c))+' 升级</p>'+miniStatPills(r.step.gains)+
   '<small>升级种子 '+r.step.seed+' · 本级得分 '+r.score+'</small></div>'
 }).join('');
 const gap=q.target?q.room.map((v,i)=>v>b.gains[i]?names[i]+' 差 '+(v-b.gains[i]):'').filter(Boolean):[];
 el('freeResult').innerHTML=picker+'<section class="card result"><div class="line"><h2>'+(q.target?'属性目标':'加权得分')+' '+b.score+(q.target?' / '+total(q.room):'')+'</h2><span class="badge">'+(exact?'已达得分上限':b===q.best?'当前最佳':'备选路线')+'</span></div>'+
 '<div class="summary"><div>考试<i>'+b.exams+' 次</i></div><div>换职或换装<i>'+b.changes+' 次</i></div><div>总涨点<i>+'+total(b.gains)+'</i></div></div>'+miniStatPills(b.gains,true)+
 (q.target?'<p>'+(gap.length?gap.join(' · '):'所有属性目标已达成')+'</p>':'')+
 '<p class="hint">比较 '+b.rows[0].options+' 组配置 · 理论得分上限 '+b.upper+'。'+proof+(independent?'各级均取最早满分位置。':'')+'</p>'+
 (detail?'<p class="hint" id="freeCoverage">'+detail+'</p>':'')+
 (missing.size?'<p class="note">尚需核实职业资格：'+txt([...missing].join('、'))+'</p>':'')+
 (more?'<button class="secondary cta" id="freeMore" onclick="runFree(true)">'+(joint?.cursor?'继续跨级搜索 · 从断点续算':'继续深搜 · 保留更优路线')+'</button>':'')+
 '</section><section class="card"><h2>逐级操作</h2><p class="hint">每级先按次数考试，再按指定配置升级。数字为该级单独需要的次数。</p>'+cards+'</section>'
}

let syncDraft=null,syncTapOb=null;
function syncStatGridHtml(prefix,title,max,extraBtn=''){
 return '<div class="line syncGridHead"><b>'+title+'</b>'+extraBtn+'</div>'+
  '<div class="grid stats syncStatGrid">'+names.map((n,i)=>
   '<label>'+n+'<input type="number" inputmode="numeric" id="'+prefix+i+'" min="'+(prefix==='syncCap'?1:0)+'" max="'+max+'" placeholder="留空"></label>'
  ).join('')+'</div>';
}
function fillSyncPanelFromArchive(){
 const lim=effectiveLimits(s);
 const srcStats=lim?.stats||s.baseStats;
 if(!srcStats)return toast('当前档案尚未录入面板');
 const srcCaps=lim?.caps||Array(9).fill(99);
 for(let i=0;i<9;i++){
  if(el('syncStat'+i))el('syncStat'+i).value=srcStats[i];
  if(el('syncCap'+i))el('syncCap'+i).value=srcCaps[i];
 }
 resetProgressMatch();
 toast('已复制旧数据，请按起点等级核对面板和上限');
}
function fillSyncCaps99(){
 for(let i=0;i<9;i++)if(el('syncCap'+i)&&el('syncCap'+i).value.trim()==='')el('syncCap'+i).value='99';
 resetProgressMatch();
}
function clearSyncPanel(){
 for(let i=0;i<9;i++){
  if(el('syncStat'+i))el('syncStat'+i).value='';
  if(el('syncCap'+i))el('syncCap'+i).value='';
 }
 resetProgressMatch();
}
function syncTapMark(i,unknown=false){
 syncTapOb[i]=unknown?-1:syncTapOb[i]===2?-1:syncTapOb[i]+1;
 paintGainChoice(el('syncTap'+i),i,syncTapOb[i]);
 resetProgressMatch('tap')
}
function setSyncTapValues(values){
 syncTapOb=values;
 values.forEach((v,i)=>{
  const button=el('syncTap'+i);
  delete button.dataset.long;delete button.dataset.held;
  paintGainChoice(button,i,v)
 })
}
function clearSyncTap(){
 setSyncTapValues(zero());
 resetProgressMatch()
}
function syncTapAppendRow(){
 const existing=syncLines(),start=+el('syncLevel').value;
 if(!Number.isInteger(start)||start<lv()||existing.length>=12||start+existing.length>=99)return;
 if(existing.some(line=>!parseSyncRow(line))){
  el('syncCodes').open=true;
  return toast('请先核对快捷粘贴中的九位涨点')
 }
 existing.push(syncTapOb.map(v=>v<0?'?':String(v)).join(''));
 el('syncRows').value=existing.join('\n');
 setSyncTapValues(zero());
 resetProgressMatch('syncRows');
 toast('已记录 Lv.'+(start+existing.length-1)+' → '+(start+existing.length))
}
function syncLines(){
 return el('syncRows').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
}
function parseSyncRow(raw){
 const line=raw.replace(/[ ,，、]/g,'').replace(/？/g,'?');
 return /^[012?]{9}$/.test(line)?[...line].map(v=>v==='?'?-1:+v):null
}
function editLastSyncRow(){
 if(syncTapOb.some(Boolean))return toast('请先添加或清空正在点选的涨点');
 const rows=syncLines(),last=rows.pop();
 const values=last&&parseSyncRow(last);
 if(!values){
  el('syncCodes').open=true;el('syncRows').focus();return
 }
 setSyncTapValues(values);
 el('syncRows').value=rows.join('\n');
 el('syncTapDetails').open=true;
 resetProgressMatch('syncRows');
 el('syncTapDetails').scrollIntoView({block:'start'})
}
function syncGuide(changed=''){
 const start=Number(el('syncLevel').value);
 const panels=el('syncMode').value==='1',lines=syncLines();
 el('syncByRows').hidden=panels;
 el('syncByPanel').hidden=!panels;
 if(panels&&changed==='syncMode'){
  el('syncPanelDetails').open=true;
  if(!el('syncStat0').value)el('syncPanelDetails').scrollIntoView({block:'start'})
 }
 const last=el('syncEnd');
 if(changed==='syncEnd')last.dataset.edited='1';
 last.min=start+1;last.max=Math.min(99,start+12);
 if(changed==='syncLevel'||changed==='syncMode'&&!last.dataset.edited)last.value=Math.min(99,start+Math.max(1,lines.length));
 const end=panels?+last.value:start+lines.length;
 const valid=Number.isInteger(start)&&start>=lv()&&start<99;
 const complete=valid&&Number.isInteger(end)&&end>=start+(panels?1:0)&&end<=Math.min(99,start+12);
 const canAdd=valid&&start+lines.length<99&&lines.length<12;
 el('syncStartTitle').textContent=valid?'Lv.'+start+' 升级前的面板'+(panels?'（必填）':'（选填）'):'升级前的面板';
 el('syncExample').textContent=valid?'助手记录 Lv.'+lv()+' · 已漏记 '+(start-lv())+' 级。先记下 Lv.'+start+' 的状态，再存档观察升级。':'起点请填 '+lv()+' 至 98 之间的等级。';
 const nextLevel=start+lines.length;
 el('syncTapAddBtn').textContent=!valid?'请先填写起点等级':!canAdd?'已到记录上限':
  '添加 Lv.'+nextLevel+' → '+(nextLevel+1)+(syncTapOb.some(Boolean)?' 的涨点':'（零涨点）');
 el('syncTapAddBtn').disabled=!canAdd;
 el('syncTapGrid').hidden=!canAdd&&!syncTapOb.some(Boolean);
 el('syncRowsHelp').textContent=valid?'先记 '+start+' → '+(start+1)+(start<98?'，再记 '+(start+1)+' → '+(start+2):'')+'。已知准确考试次数时可以不升级。':'请先填写起点等级。';
 el('syncLog').innerHTML=valid?lines.slice(0,12).map((raw,i)=>{
  const row=parseSyncRow(raw);
  return `<div><b>${start+i} → ${start+i+1}</b><span>${row?fmt(row):'请检查第 '+(i+1)+' 行编码'}</span></div>`
 }).join(''):'';
 el('syncEditLast').hidden=!lines.length;
 const keep=el('syncKeep'),needsChoice=panels||!!lines.length;
 // A decision about a different level or method must not be silently reused.
 const range=[start,end,panels].join('/');
 if(changed&&keep.dataset.range!==range)keep.value='';
 keep.dataset.range=range;
 el('syncDecision').hidden=!needsChoice;
 keep.options[1].textContent=valid?'已读档，回到 Lv.'+start:'读档回到起点';
 keep.options[2].textContent=complete?'已保留升级，停在 Lv.'+end:'保留升级';
 const pending=needsChoice&&keep.value==='';
 el('syncSummary').textContent=!complete?'请核对起止等级，最多观察 12 级。':
  !needsChoice?'未添加升级记录，按漏考范围查找 Lv.'+start+' 的进度。':
  '观察前 Lv.'+start+' → 观察后 Lv.'+end+'。'+(pending?'请选择当前存档位置。':'匹配后从 Lv.'+(keep.value==='1'?end:start)+' 新建试算档。')
}
function openProgressSync(){
 if(s.seed==null||lv()>=99)return;
 const c=current(s),k=draftKit(),lim=effectiveLimits(s);
 const hasStoredPanel=!!(lim?.stats||s.baseStats);
 syncDraft={owner:s};
 syncTapOb=zero();
 openP9Modal('找回当前进度',`<div id="syncForm" oninput="resetProgressMatch(event.target.id)">
  <p class="hint">${txt(who(s))} · 对照游戏当前存档，观察 1～2 次升级。可以逐级点选，也可以比较前后两份面板。</p>
  <h3>1　确认观察起点</h3>
  ${input('syncLevel','游戏当前等级（观察前）',lv(),lv(),98)}
  <p class="hint" id="syncExample"></p>
  <div class="grid two">${input('syncMin','漏考最少次数',0,0,100000)}${input('syncMax','漏考最多次数',100,0,100000)}</div>
  <p class="hint">只算这名角色漏记的考试，包括失败，换职不算。确定次数就两栏填一样，没考填 0，不确定可用默认范围。</p>
  <h3>2　核对起点状态</h3>
  <p class="hint">按游戏默认成长率计算。观察时保持职业、坐骑和友好度不变，不考试、不换装、不吃药。</p>
  ${select('syncStage','起点篇章',stages,k.stage)}
  <div class="grid two">${select('syncRoute','主角路线',protagonistRoutes,k.route||0)}${input('syncFame','名声等级',k.fame,0,99)}</div>
  <label>观察时的职业<span class="jobSelect"><span id="syncJobIcon"></span><select id="syncJob" onchange="syncMounts()">${catalog.jobs.map((j,i)=>allowedJob(j,0)?'<option value="'+i+'" '+(i===c.job?'selected':'')+'>'+txt(j.name)+'</option>':'').join('')}</select></span></label>
  <div id="syncMounts" class="grid two"></div>${select('syncBonus','成长技能（战车、战象按等级更新）',skillNames,c.bonus)}
  ${select('syncFloor','属性保底（第三部固定无保底）',['无','至少两项'],s.floor===2?1:0)}
  <details class="wsFold" id="syncPanelDetails"><summary id="syncStartTitle">升级前的面板</summary>
   <p class="hint">只填「基本值」，不加兵种、赋予、装备或坐骑。速度 21＝基本值 16＋兵种 4＋赋予 1，填 16。临近封顶请填基本值上限。逐级观察可全部留空，此时不模拟封顶，也不沿用旧面板。</p>
   <div class="syncPanelTools">${hasStoredPanel?'<button type="button" class="text" id="syncFillPanel" onclick="fillSyncPanelFromArchive()">复制旧档面板（需核对）</button>':''}<button type="button" class="text" id="syncClearPanel" onclick="clearSyncPanel()">清空起点面板</button></div>
   ${syncStatGridHtml('syncStat','升级前基本值（不含兵种加成）',999)}
   ${syncStatGridHtml('syncCap','属性上限',999,'<button type="button" class="text" id="syncCaps99" onclick="fillSyncCaps99()">未填上限补 99</button>')}
  </details>
  <h3>3　录入后续升级</h3>
  ${select('syncMode','记录方式',['逐级填写涨点（推荐）','只比较升级前后面板'],0)}
  <div id="syncByPanel" hidden><p class="hint">先填起点面板和上限，再填升级后九项基本值，不加兵种和赋予。无需计算差值。</p>
   ${input('syncEnd','升级后的等级',lv()+1,lv()+1,Math.min(99,lv()+12))}
   ${syncStatGridHtml('syncFinal','升级后基本值（不含兵种加成）',999)}</div>
  <div id="syncByRows"><p class="hint" id="syncRowsHelp"></p>
   <div id="syncLog"></div>
   <button type="button" class="text" id="syncEditLast" onclick="editLastSyncRow()">重填最后一级</button>
   <details class="wsFold" id="syncTapDetails" open><summary>点选本级涨点</summary>
    <div id="syncTapGrid"><p class="hint">点按切换 +1、+2、?、–，长按标未知。</p>
     ${gainChoiceGrid(syncTapOb,true)}
     <button id="syncClearTap" type="button" class="text" onclick="clearSyncTap()">清空本次点选</button></div>
    <button type="button" class="secondary cta" id="syncTapAddBtn" onclick="syncTapAppendRow()">添加本级涨点</button>
   </details>
   <details class="wsFold" id="syncCodes"><summary>粘贴或编辑九位编码</summary>
    <label>每级一行，最多 12 级<textarea id="syncRows" rows="3" placeholder="例如 110011000"></textarea></label>
    <p class="hint">${names.join('、')}。未涨填 0，涨点填 1 或 2，看不清填 ?。只涨 HP、力量、技巧、防守各 1 点时填 110011000。</p></details>
  </div>
  <div id="syncDecision"><h3>4　现在的游戏存档停在哪一级？</h3>
   <select id="syncKeep" aria-label="选择读档或保留升级"><option value="" disabled selected>请按游戏实际等级选择</option><option value="0">已读档</option><option value="1">已保留升级</option></select></div>
  <p id="syncSummary" class="note"></p>
  </div><button id="findProgress" class="primary cta" onclick="findProgress()">查找匹配进度</button><div id="syncMatches" aria-live="polite"></div>`);
 el('syncStage').onchange=el('syncRoute').onchange=()=>syncMounts(true);
 syncMounts()
}
function syncMounts(keep=false){
 const k={stage:+el('syncStage').value,route:+el('syncRoute').value};
 const j=+el('syncJob').value,c=current(s,k),animals=catalog.jobs[j].animals;
 const selected=keep?+el('syncAnimal').value:(j===c.job?animals.findIndex(a=>a.id===c.animal)+1:0);
 const bond=keep?+el('syncBond').value:c.bond;
 el('syncJobIcon').innerHTML=jobIcon(catalog.jobs[j]);
 el('syncMounts').innerHTML=select('syncAnimal','当前坐骑',['无',...animals.map(a=>a.name)],selected)+input('syncBond','友好度',bond,0,5);
 const field=el('syncAnimal');
 filterMountSelect(field,j,s.unit,k);
 field.onchange=()=>{
  el('syncBond').disabled=field.value==='0';
  if(el('syncBond').disabled)el('syncBond').value=0
 };
 field.onchange();
 resetProgressMatch()
}
function resetProgressMatch(changed){
 syncGuide(changed);
 syncDraft={owner:s};
 const box=el('syncMatches');
 // Removing results at the end of a scrolled dialog can move the next key under the finger.
 if(changed==='tap'){
  if(!box.style.minHeight&&box.firstChild)box.style.minHeight=box.offsetHeight+'px';
  box.textContent=box.style.minHeight?'涨点已修改，请添加本级记录后重新查找。':''
 }else{
  box.style.minHeight='';box.textContent=''
 }
}
function readSyncPanelGrid(){
 const rawStats=names.map((_,i)=>(el('syncStat'+i)?.value??'').trim());
 const rawCaps=names.map((_,i)=>(el('syncCap'+i)?.value??'').trim());
 const anyStat=rawStats.some(Boolean), anyCap=rawCaps.some(Boolean);
 if(!anyStat&&!anyCap)return {stats:null,caps:null};
 const stats=rawStats.map((v,i)=>{
  if(v==='')throw Error('请补全「'+names[i]+'」的起点属性，或清空起点面板');
  if(!/^\d+$/.test(v))throw Error('「'+names[i]+'」实际属性须为 0 至 999 的整数');
  const n=+v;if(n<0||n>999)throw Error('「'+names[i]+'」实际属性须在 0 至 999 之间');
  return n;
 });
 const caps=rawCaps.map((v,i)=>{
  if(v==='')throw Error('请补全「'+names[i]+'」的上限，或点「未填上限补 99」');
  if(!/^\d+$/.test(v))throw Error('「'+names[i]+'」上限须为 1 至 999 的整数');
  const n=+v;if(n<1||n>999)throw Error('「'+names[i]+'」上限须在 1 至 999 之间');
  if(stats[i]>n)throw Error('「'+names[i]+'」实际属性（'+stats[i]+'）不能超过上限（'+n+'）');
  return n;
 });
 return {stats,caps};
}
async function findProgress(){
 resetProgressMatch();
 const d=syncDraft,box=el('syncMatches');
 try{
  const now=number('syncLevel'),job=+el('syncJob').value,unit=s.unit,stage=+el('syncStage').value;
  const animal=catalog.jobs[job].animals[+el('syncAnimal').value-1]?.id||'';
  const cfg={unit,job,animal,bond:animal?number('syncBond'):0,bonus:+el('syncBonus').value};
  const route=+el('syncRoute').value,fame=number('syncFame');
  if(!allowedJob(catalog.jobs[job],stage))throw Error('当前职业与篇章不符');
  if(catalog.jobs[job].certificate===5&&stage<=2&&stage!==0&&(route!==4||catalog.units[unit].portrait!=='U006'))throw Error('前两部舞者请核对蕾达本人及路线');
  const {stats,caps}=readSyncPanelGrid();
  const panels=el('syncMode').value==='1';
  const endLevel=panels?number('syncEnd'):0;
  if(panels&&!stats)throw Error('请先展开第 2 步，填入 Lv.'+now+' 的起点面板和上限');
  const endStats=panels?names.map((name,i)=>{
   if(!el('syncFinal'+i).value)throw Error('请填写升级后的「'+name+'」');
   const value=number('syncFinal'+i);
   if(value<stats[i]||value>caps[i]||value-stats[i]>2*(endLevel-now))
    throw Error(name+' 的变化超出范围，请核对起点、终点和上限');
   return value
  }):null;
  if(!panels&&syncTapOb.some(v=>v!==0))throw Error('有尚未添加的涨点，请先添加该级记录，或清空本次点选');
  const rows=panels?[]:syncLines().map((raw,i)=>{
   const values=parseSyncRow(raw);
   if(!values){
    el('syncCodes').open=true;
    throw Error('第 '+(i+1)+' 行（Lv.'+(now+i)+' → '+(now+i+1)+'）请按顺序填 9 项，只能用 0、1、2 或 ?')
   }
   return values
  });
  const end=panels?endLevel:now+rows.length;
  const keep=el('syncKeep').value==='1'&&end>now;
  const request={seed:s.seed,saved:lv(),now,min:number('syncMin'),max:number('syncMax'),stage,route,unit,stats,caps,rows,keep,endLevel,endStats,floor:+el('syncFloor').value*2};
  if(request.min>request.max||request.max-request.min>10000)throw Error('请核对漏考范围，跨度最多 10000 次');
  if(end>99||end-now>12)throw Error('最多观察 12 级，且不能超过 Lv.99');
  if(end>now&&!el('syncKeep').value){
   el('syncKeep').focus();
   throw Error('请先确认当前存档是读档回到 Lv.'+now+'，还是已保留升级至 Lv.'+end)
  }
  if(keep&&end===99)throw Error('已满级，无法继续规划。若已读档，请选择回到起点。');
  box.textContent='正在比对实机涨点…';
  cfg.rates=await rpc('setup',{...cfg,stage,route});
  const r=await rpc('syncProgress',{...request,current:cfg});
  if(d!==syncDraft||s!==d.owner||el('syncMatches')!==box)return;
  const summary=r.matches.map(m=>'考试 '+m.exams+' 次 · 种子 '+m.seed).join('<br>');
  box.innerHTML='<p class="note">范围内匹配 '+r.count+' 个位置'+(r.count===1?' · 从 Lv.'+r.level+' 续算':'')+'</p><small>'+summary+'</small>';
  if(!r.count){
   const where=!panels&&rows.length?(r.matchedRows?'前 '+r.matchedRows+' 行仍有匹配，':'')+'第 '+(r.matchedRows+1)+' 行（Lv.'+(now+r.matchedRows)+' → '+(now+r.matchedRows+1)+'）开始无匹配。':'升级前后面板未匹配。';
   box.innerHTML+='<p class="hint">'+where+'请检查起点、此前考试次数、职业、坐骑、上限与保底。</p>';return
  }
  if(r.count>1){
   const hint=end<99&&end-now<12?'请继续观察 Lv.'+end+' → '+(end+1)+(r.focus>=0?'，重点记下「'+names[r.focus]+'」的涨点，可将候选缩至最多 '+r.worst+' 个。':'，记录全部涨点。')+(panels?'更新终点等级与面板，保留原起点。':'在原记录后追加一行。'):'请缩小此前考试次数范围或补全不确定的涨点。';
   box.innerHTML+='<p class="hint">尚不能确定位置。'+hint+(r.count>6?' 仅显示前 6 个候选。':'')+'</p>';return
  }
  const next=r.matches[0].next;
  if(next)box.innerHTML+='<p class="hint">继续观察可核对 Lv.'+end+' → '+(end+1)+' 的预测涨点（不计入续算）：'+gainHtml(next)+'</p>';
  d.result={r,route,stage,fame,caps};
  box.innerHTML+='<p class="hint">'+(end===now?'仅按考试次数定位，未用涨点验证。':'仅在所填范围与配置下唯一。')+'新建独立试算档，原档不变。仅保留观察时的职业，考试预算为 0。连续核对两级后可标记「实机已验证」，请在配装页补登记资格、证书和预算。</p><button class="primary cta" id="useSync" onclick="useProgress()">从 Lv.'+r.level+' 开始试算</button>'
 }catch(e){if(d===syncDraft)box.textContent=e.message}
 finally{
  if(d===syncDraft&&box.isConnected&&el('p9Modal').open&&document.activeElement!==el('syncKeep'))
   box.scrollIntoView({block:'nearest'})
 }
}
async function useProgress(){
 const d=syncDraft;if(!d?.result||d.owner!==s||savingAction)return;
 const {r,stage,route,fame,caps}=d.result,c=r.config,m=r.matches[0];
 const ok=await commitArchive(a=>{
  if(s!==d.owner||a.activeProfileId!==s.id||syncDraft!==d)return false;
  const f={...fresh(),...c,unit:s.unit,unitKey:s.unitKey,nick:('续算 · '+who(s)).slice(0,40),
   trial:true,seed:m.seed,origin:'manual',verified:false,base:r.level,position:'end',levels:Math.min(5,99-r.level),
   floor:r.floor,weights:s.weights.slice(),atlasExcluded:(s.atlasExcluded||[]).slice(),tickets:0,swapMode:'none',swaps:0,
   kit:{jobs:[c.job],mounts:c.animal?[{id:c.animal,bond:c.bond}]:[],stage,route,fame,levels:1,minimum:0,required:[],elephant:0},
   limits:caps?{stats:m.stats,caps,tier:0,stock:null,minimums:zero()}:null};
  a.files.push(f);a.activeProfileId=f.id;a.index=a.files.length-1
 },'找回当前进度前',{stay:true,onError:msg=>{
  const box=el('syncMatches');
  if(!box||syncDraft!==d)return toast(msg);
  el('syncSaveError')?.remove();
  box.insertAdjacentHTML('afterbegin','<p id="syncSaveError" class="note">'+txt(msg)+'</p>')
 }});
 if(ok){closeP9Modal();syncDraft=null;planned=null;discard();go(2)}
}

function coachPanel(prefix){
 return '<details class="coach"><summary>智能培养建议 · 根据当前职业和属性</summary>'+
  '<p class="hint">只调整权重，保留你的职业范围和考试预算。已封顶属性自动归零。</p>'+
  select(prefix+'Style','培养方向',['按当前职业成长率','物理输出','魔法输出','前排生存','均衡发展'],0)+
  '<button class="secondary cta" id="'+prefix+'Suggest" onclick="suggestWeights(\''+prefix+'\')">生成建议</button><div id="'+prefix+'Advice"></div></details>'
}
function suggestWeights(prefix){
 const c=current(s),style=+el(prefix+'Style').value;
 const mode=style||(c.rates[5]>=55&&c.rates[0]>=60?3:c.rates[1]>c.rates[2]+5?1:c.rates[2]>c.rates[1]+5?2:4);
 const bases=[null,[3,9,0,8,6,4,2,2,1],[3,0,9,8,6,2,4,2,1],[8,4,2,3,2,9,8,2,2],[5,5,5,5,5,5,5,5,5]][mode];
 let panel;
 try{panel=prefix==='w'&&el('limPanel')?readEffectiveLimits():s.limits}catch(e){return toast(e.message)}
 const weights=bases.map((v,i)=>{
  const left=panel?.stats?panel.caps[i]-panel.stats[i]:999;
  if(!left)return 0;
  const boost=v>=5&&c.rates[i]<40?2:0;
  const gap=panel?.stats?Math.max(0,(panel.minimums?.[i]||0)-panel.stats[i]):0;
  return Math.max(v?1:0,Math.round((v+boost)*(left<=2 ? .5 : 1)))+Math.min(5,gap)
 });
 const box=el(prefix+'Advice');
 if(!weights.some(Boolean)){box.textContent='面板已封顶，无法继续提高属性。';return}
 box.innerHTML='<p>'+txt(description(c))+' · '+txt(el(prefix+'Style').options[mode].text)+'</p>'+
  '<div class="grid stats">'+names.map((n,i)=>'<small>'+n+' '+c.rates[i]+'%<br>权重 '+weights[i]+'</small>').join('')+'</div>'+
  '<p class="hint">方向权重 ≥ 5 且成长不足 40% 时补 2；距上限只剩 1–2 点时减半，再按面板最低目标缺口加权，最多加 5。这是可调整的建议。</p>'+
  '<button class="primary cta" id="'+prefix+'Use">使用这组权重</button>';
 el(prefix+'Use').onclick=()=>{
  weights.forEach((v,i)=>el(prefix+i).value=v);
  if(prefix==='w')invalidate();else clearFree();
  box.innerHTML='<p class="hint">已填入，可继续手调，点击规划按钮后生效。</p>'
 }
}

// An exam forecast is independent of the executable route. No speculative
// qualification, panel or inventory change is ever written to the archive.
function editExamProgress(){
 go(7);
 const box=el('resources');
 if(box){box.open=true;box.scrollIntoView({block:'start'})}
}
function checkSuggestedJob(job){
 go(7);
 if(tab!==7||!el('testJob'))return;
 rigMode(true);
 el('testJob').value=String(job);
 examRules();
 if(!el('testJob').value)toast('请先核对当前等级与资格');
}
function confirmForecastLevel(){
 const view=lastPlanView, original=planned, entry=view?.opening;
 if(!entry||!original||tab!==2||s.goal||s.seed!==entry.step.seed)return;
 const owner=s;
 ask('确认已按建议升级？',description(entry.config)+' · '+fmt(entry.step.gains)+'。请先在游戏中升级，逐项核对涨点，一致后再确认。',async()=>{
  if(owner!==s||tab!==2||view!==lastPlanView||planned!==original||savingAction)return;
  const cfg=current(s),c=entry.config;
  const changed=cfg.job!==c.job||cfg.animal!==c.animal||cfg.bond!==c.bond;
  const step={...entry.step,choiceIndex:changed?1:0};
  const single={steps:[step],pool:[cfg,c],afterFirst:entry.afterFirst,invRev:original.invRev};
  if(planRestriction(single))return toast('请先核对职业资格与坐骑');
  planned=single;
  try{await settle(step,0,false)}finally{if(planned===single)planned=original}
 })
}
// Switch only the visible rows. Exam filtering and the opening action always
// refer to the original forecast, including while the full route is visible.
function setForecastMode(button){
 const panel=button.closest('.fcSchedule');
 if(panel.dataset.mode===button.dataset.fcMode)return;
 const scrolled=panel.getBoundingClientRect().top<0;
 panel.dataset.mode=button.dataset.fcMode;
 if(scrolled)panel.scrollIntoView({block:'start'});
 for(const item of panel.querySelectorAll('[data-fc-mode]'))
  item.setAttribute('aria-pressed',String(item===button))
}
function forecastGains(values){
 return values.map((v,i)=>v?'<span'+(v>1?' class="fcDouble"':'')+'>'+names[i]+' <b>+'+v+'</b></span>':'').join('')||'本级无涨点'
}
function forecastRate(row){
 return '<span class="fcRate"><b>≥ '+row.threshold+'%</b>'+
  (row.ceiling<100?'<span>上限 '+row.ceiling+'%</span>':'')+'</span>'
}
function forecastNext(row,level,allowUpgrade){
 const exam=row.threshold!=null,job=catalog.jobs[row.config.job];
 const action=exam?'checkSuggestedJob('+row.config.job+')':allowUpgrade?'confirmForecastLevel()':'';
 return '<div class="fcNext">'+
  '<div class="fcNow"><span>Lv.'+level+' · '+(exam?'先考试，再升级':'先升级到 Lv.'+(level+1))+'</span>'+
  (action?'<button type="button" class="secondary" onclick="'+action+'">'+(exam?'核对本次考试':'核对本级涨点')+' <span aria-hidden="true">›</span></button>':'')+'</div>'+
  '<div class="fcFocus"><span class="fcPortrait">'+jobIcon(job)+'</span>'+
   '<div class="fcJob"><strong>'+(exam?'考取 '+txt(job.name):txt(description(row.config))+' 升级')+'</strong>'+
   (exam?'<span>'+tierLabels[job.certificate]+' ×1</span>':'')+'</div>'+
   (exam?'<div class="fcNeed">合格率至少<b>'+row.threshold+'%</b></div>':'')+'</div>'+
  (!exam?'<div class="fcOpening">'+forecastGains(row.step.gains)+'</div>':'')+'</div>'
}
function forecastCompare(best,owned){
 const cells=best.gains.map((v,i)=>{
  const d=v-owned.gains[i];
  return '<div class="stCell '+(d>0?'st-up':d<0?'fcMinus':'st-zero')+'"><span>'+names[i]+'</span><b>'+(d>0?'+':'')+d+'</b></div>'
 }).join('');
 return '<details class="fcCompare"><summary>加权得分 <span>'+owned.score+' <span aria-hidden="true">→</span> <b>'+best.score+'</b></span>'+
  '<strong>+'+(best.score-owned.score)+'</strong></summary>'+
  '<div class="fcHint">与只换已取得职业相比，各项总涨点的变化</div><div class="statMatrix">'+cells+'</div></details>'
}
function forecastSchedule(best,basis){
 const start=basis.level,count=best.rows.length;
 const rows=best.rows.map((r,i)=>{
  const job=catalog.jobs[r.config.job],exam=r.threshold!=null,level=start+i;
  const prior=i?best.rows[i-1].config:basis.current;
  const changed=prior.job!==r.config.job;
  const mount=job.animals.find(a=>a.id===r.config.animal);
  return '<li class="fcStep"'+(exam?' data-exam-job="'+r.config.job+'"':'')+'>'+
   '<div class="fcLevel">Lv.'+level+'<span> → '+(level+1)+'</span></div>'+
   '<div class="fcBody"><div class="fcLine">'+jobIcon(job)+
    '<div class="fcJob"><b>'+txt(job.name)+'</b>'+
     (exam?'<span>'+tierLabels[job.certificate]+' ×1</span>':'')+
    '</div>'+(exam?forecastRate(r):'<span class="fcOperation">'+(changed?'换职升级':'升级')+'</span>')+'</div>'+
    (mount?'<div class="fcMount">'+txt(mount.name)+' · 友好度 '+r.config.bond+'</div>':'')+
    '<div class="fcGains">'+forecastGains(r.step.gains)+'</div></div></li>'
 }).join('');
 return '<div class="fcSchedule" data-mode="exams">'+
  '<div class="fcSwitch"><div class="segments" role="group" aria-label="查看考证路线">'+
   '<button type="button" data-fc-mode="exams" aria-pressed="true" onclick="setForecastMode(this)">考试安排 · '+best.exams+'</button>'+
   '<button type="button" data-fc-mode="levels" aria-pressed="false" onclick="setForecastMode(this)">逐级涨点 · '+count+'</button></div></div>'+
  '<div class="fcRange"><span>Lv.'+start+' → '+(start+count)+' · 换职 '+best.changes+' 次</span><span>游戏合格率要求</span></div>'+
  '<ol>'+rows+'</ol></div>'
}
async function examForecast(levels,tickets,weights,limits,changes,valid,onOpening,onRoute){
 const k=atlasKit(draftKit());
 if(!k.stage)return onOpening?'':'<button class="text" onclick="editExamProgress()">设置篇章与名声，比较新职业收益 ›</button>';
 const context='Lv.'+lv()+' · '+txt(stages[k.stage])+' · 名声 '+k.fame;
 const head='<div class="line examControls"><h2>考证转职建议</h2>'+examFilterEntry()+'</div>'+
  '<div class="examAssumption"><button class="text" onclick="editExamProgress()">'+context+' ›</button><span>默认武器熟练度足够</span></div>';
 if(!tickets||!changes)return head+'<small>考试或换职次数为 0，未比较新职业。</small>';
 if(!weights.some(Boolean))return head+'<small>请至少设置一项属性权重。</small>';
 const basis={...outfitInput(k),weights,tickets,limits};
 const args={basis,end:lv()+levels,points:[],unlimited:false,smartChanges:changes};
 const best=await rpc('timeline',args);
 if(!valid())return '';
 const firstExam=best.rows.findIndex(r=>r.threshold!=null);
 const caution='<small>最多换职 '+changes+' 次 · '+(limits?.stock?'按库存扣算':'未登记普通证，仅限考试次数')+' · '+(best.limited?'近似搜索':'在候选中比较')+'</small>';
 if(firstExam<0)return head+'<p>本次未找到更合算的考证路线。若无法参加跳点考试，请将考试预算设为 0。</p>'+caution;
 const owned=await rpc('timeline',{...args,ownedOnly:true});
 if(!valid())return '';
 const diff=best.score-owned.score;
 if(diff<=0)return head+'<p>只用已取得职业即可达到同等或更高得分。</p>'+caution;
 const opening=best.rows[0];
 if(onRoute)onRoute(best,owned);
 if(firstExam>0&&onOpening)onOpening({...opening,afterFirst:best.afterFirst});
 return head+forecastNext(opening,basis.level,onOpening)+forecastCompare(best,owned)+forecastSchedule(best,basis)+
  '<div class="fcFoot">'+caution+'<small>按考试通过后立即换职试算，未计入考试保底。'+
  (onOpening?'请在本方案和下方方案中任选其一。':'')+'</small></div>';
}
