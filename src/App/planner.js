'use strict';
function input(id,label,val,min,max){return '<label>'+label+'<input type="number" inputmode="numeric" id="'+id+'" min="'+min+'" max="'+max+'" value="'+val+'"></label>'}
function number(id){let box=el(id),n=+box.value;if(!box.value||!Number.isInteger(n)||n<+box.min||n>+box.max)throw Error('请填写 '+box.min+' 至 '+box.max+' 的整数');return n}
function effectiveSwapMode(profile=s){
 if(profile.swapMode)return profile.swapMode;
 if(profile.spare)return 'single';
 if(profile.kit?.jobs?.length>1)return 'kit';
 return 'none'
}
function buildPlanRpc(profile,opts){
 const mode=opts.swapMode??effectiveSwapMode(profile);
 const payload={
  seed:profile.seed,floor:liveFloor(),
  levels:opts.levels,tickets:opts.tickets,weights:opts.weights,
  rates:current(profile).rates,limits:opts.limits,
  alternate:mode==='single'?(opts.spare?.rates||null):null,
  swaps:mode==='none'?0:(opts.swaps??profile.swaps??0)
 };
 if(mode==='kit'||mode==='all'){
  payload.swapMode=mode;
  payload.unit=profile.unit;
  payload.level=levelOf(profile);
  payload.current=current(profile);
  if(profile.kit)payload.kit=profile.kit
 }
 return payload
}
function extras(){
 let alt=s.spare;
 const mode=effectiveSwapMode(s);
 const swapsVal=s.swaps||(mode==='kit'||mode==='all'?3:0);
 const modeOpts=[
  ['none','不换职（仅靠考试跳过）'],
  ['kit','自动切换已取得职业（来自配装）'],
  ['all','自动切换全部合法职业（智能寻优）'],
  ['single','手动指定 1 个备选职业']
 ];
 const kitTip=mode==='kit'&&!(s.kit?.jobs?.length>1)?'<small class="hint" style="margin:4px 0">尚未在「配装」勾选其他已取得职业，可前往配装勾选，或改用「全部合法职业」。</small>':'';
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
 if((mode==='kit'||mode==='all')&&el('autoSwaps')&&+el('autoSwaps').value===0)el('autoSwaps').value='3';
 if(mode==='single'&&el('dual'))el('dual').open=true;
 invalidate()
}
function animalsForAlt(initial=false){
 let j=+el('altJob').value, a=initial?s.spare:null;
 if(j===-1){el('altFields').innerHTML='';return}
 el('altFields').innerHTML=mountFields(j,a?.animal,a?.bond||0,true)+
 select('altBonus','额外修正',['无','战车兵之道 35','战车兵之道 45','战象兵之道 45'],a?.bonus||0)+input('swaps','最多切换次数（含坐骑）',a?s.swaps:2,0,20);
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
 if(s.goal)return activeGoal();
 if(s.seed==null)return '<div class="card"><h2>先确定当前种子</h2><p class="hint">可以录入连续升级推算，也可以直接填写已知种子。</p><button class="primary cta" onclick="go(1)">前往反解</button></div>';
 return '<div class="card"><div class="line"><h2>培养路线</h2><span class="badge">'+seedSource()+'</span></div><p class="hint">当前种子 '+s.seed+'　·　Lv.'+lv()+'</p><div id="planCounts">'+counts()+'</div><div class="line"><button class="text" onclick="go(4)">返回首页实战　›</button><button class="text" onclick="go(9)">查看原始推演表　›</button></div>'+
 (lv()<99?'<div id="options" oninput="invalidate()"><div class="grid two">'+input('levels','规划级数',Math.min(s.levels,99-lv()),1,99-lv())+input('tickets','最多考试次数',s.tickets,0,40)+'</div>'+extras()+optionsPanel()+'<details><summary>调整九项权重 · 同分优先少考试</summary><div class="grid stats">'+names.map((n,i)=>input('w'+i,n,s.weights[i],0,100)).join('')+'</div></details></div><button class="primary cta" onclick="preview(true)">重新规划</button>':'已达满级')+
 (s.done.length?'<button class="text" onclick="undo()">撤回上一步</button>':'')+'</div><div id="route"></div>'
}
async function preview(change=false){
 let req=++activeId;
 if(!change){
   animalsForAlt(true);
   document.querySelectorAll('#options details').forEach(x=>x.open=false)
 }
 planned=null;
 const profile=s, invRev=sharedInventoryRev(s), choices={levels:number('levels'),tickets:number('tickets'),weights:names.map((n,i)=>number('w'+i))};
 let spare=s.spare, swaps=s.swaps||0, swapMode=effectiveSwapMode(s), limits=change?readEffectiveLimits():effectiveLimits(s);
 if(change){
    swapMode=el('swapMode')?.value||swapMode;
    let job=+el('altJob').value;
    if(swapMode==='none'){
     if(job>=0){
      // Preserve backward compatibility when user picks altJob directly inside "换职与坐骑"
      swapMode='single'
     }else{spare=null;swaps=0}
    }
    if(swapMode==='single'){
     if(job<0){spare=null;swaps=0;swapMode='none'}
     else{
      swaps=number('swaps');
      const cfg={unit:s.unit,job,bond:+el('altBond').value,bonus:+el('altBonus').value,animal:catalog.jobs[job].animals[+el('altAnimal').value-1]?.id||''};
      const match=spare&&['job','bond','bonus','animal'].every(k=>cfg[k]===spare[k]);
      spare={...cfg,rates:match?spare.rates:await rpc('setup',cfg)};
      if(req!==activeId||s!==profile)return
     }
    }else if(swapMode==='kit'||swapMode==='all'){
     swaps=el('autoSwaps')?number('autoSwaps'):(s.swaps||3);
    }
    if(req!==activeId)return
 }
 if(req!==activeId)return;
 let opts=buildPlanRpc(s,{...choices,limits,spare,swaps,swapMode});
 el('route').innerHTML='<div class="card hint">正在比较升级路线…</div>';
 let report;
 try{report=await rpc('plan',opts)}
 catch(e){if(req===activeId)el('route').innerHTML='<div class="note">'+txt(e.message)+'</div>';return}
 const {route,baseline,budget,limited,pool}=report;
 if(req!==activeId||tab!==2||!el('route'))return;
 if(change){
    if(savingAction)return;
    const next={...s,...choices,spare,swaps,swapMode,limits};
    if(!await commitAction(next,'调整规划前',false)){invalidate();return}
    el('planCounts').innerHTML=counts();
    document.querySelectorAll('#options details').forEach(x=>x.open=false);
    requestAnimationFrame(()=>{if(req===activeId)el('route')?.scrollIntoView({block:'start'})});
 }
 planned=route;planned.invRev=invRev;planned.pool=pool||null;
 lastPlanView={route,baseline,budget,limited,pool:pool||null};
 paintPlannedRoute()
}
function paintPlannedRoute(){
 if(!lastPlanView||!el('route'))return;
 const {route,baseline,budget,limited,pool}=lastPlanView;
 const lim=effectiveLimits(s);
 const hasPanel=!!lim?.stats;
 let previousKey=pool?0:false;
 const cfgOf=t=>pool?(pool[t.choiceIndex||0]||current(s)):(t.alternate?s.spare:current(s));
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
 el('route').innerHTML='<div class="card result"><small>'+(limited?'近似推荐　·　':'')+'下一个操作　/　Lv.'+lv()+'</small><h2>'+(a.exam?'参加 1 次资格考试':(a.alternate?'切换至 ':'使用 ')+title(a)+' 升级')+'</h2><p>'+(a.exam?'预计通过所需合格率至少 '+a.pass+'%':fmt(a.gains))+'</p><div class="summary"><div>总涨点<i>+'+total(route.total)+'</i></div><div>直接升级<i>+'+total(baseline.total)+'</i></div><div>考试次数<i>'+count+'</i></div></div><button class="cta secondary" onclick="advance()">'+(a.exam?'确认已考试':'实机涨点一致，确认升级')+'</button></div>'+
 panelReport(route,budget,limited)+
 '<div class="card"><div class="line"><h2>操作顺序</h2><span class="badge">'+route.steps.length+' 步</span></div><p class="hint">按已取得资格的配置计算。通过考试后会按填写的保底结算，再重新规划。切换配置本身不消耗种子。</p>'+
 statModeToggleHtml()+
 (statListMode==='totals'&&!hasPanel?'<small class="hint" style="margin:4px 0 8px">未启用当前面板，总体数值显示自 Lv.'+lv()+' 起的累计增量（启用面板后显示真实总数值）。</small>':'')+
 '<div class="planStepList">'+stepCards+'</div>'+
 '<details><summary>九维累计与加权比较</summary>'+miniStatPills(route.total,true)+'<p style="margin-top:6px">路线得分 '+route.score+'　直接升级 '+baseline.score+'</p></details></div>'
}
const tiers=['初级','中级','上级','最上级'];
function panelReport(route,budget,limited){
 const m=effectiveLimits(s);
 let stock=m?.stock?(isSharedActive(s)?'共享':'')+tiers[m.tier]+'证 '+m.stock[m.tier]+' 张 · 本段最多考 '+budget+' 次':'未限制证书库存';
 let panel=m?.stats?'<div class="panelGrid">'+names.map((n,i)=>{
  let start=m.stats[i],end=start+route.total[i],cap=m.caps[i];
  return '<div class="'+(end>=cap?'cap':'')+'"><small>'+n+' / '+cap+'</small><b>'+start+' → '+end+'</b></div>'
 }).join('')+'</div>':'<small>未设置属性上限，按不封顶推演。</small>';
 return '<div class="card"><div class="line"><h3>预计面板</h3><button class="text" id="mismatch" onclick="openFix()">实机不符 ›</button></div><p class="hint">'+stock+'</p>'+panel+
 (limited?'<p class="note">已限制长路线的搜索量，当前推荐可能有更优解。缩短规划级数可减少分支。</p>':'')+'</div>'
}
function remember(exam){
 return {origin:s.origin||null,kit:s.kit||null,weights:s.weights,goal:s.goal||null,seed:s.seed,exam,levels:s.levels,tickets:s.tickets,current:s.current||null,spare:s.spare||null,swaps:s.swaps||0,swapMode:s.swapMode||null,
  limits:s.limits||null,verified:!!s.verified}
}
function advance(){
 const t=planned?.steps[0];if(!t||t.seed!==s.seed)return;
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
function settle(step,skips,passed){
 if(!planned||savingAction||(!skips&&step.seed!==s.seed))return;
 if(s.goal&&(skips||step.alternate||step!==planned.steps[0]||step.exam!==(s.goal.waits[s.goal.index]>0)))return;
 const shared=isSharedActive(s);
 if(shared&&!skips&&planned.invRev!=null&&planned.invRev!==sharedInventoryRev(s))
  return toast('分支共享库存已变动，请重新规划后再确认');
 const before={...remember(step.exam),skips,txId:null,sharedSpend:null};
 let m=effectiveLimits(s);
 const used=skips+(step.exam?1:0);
 if(used>s.tickets||m?.stock&&used>m.stock[m.tier])return toast('剩余考试次数或证书库存不足，请重新规划');
 if(shared&&!skips){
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
 if(s.goal){
  const g=next.goal=clone(s.goal);
  if(step.exam)g.waits[g.index]--;
  else g.index++;
  if(!step.exam&&(g.outfit||g.training||g.manual)){
   if(g.training&&planned.switching)g.training.swaps--;
   if(!planned.afterFirst)return;
   next.current=planned.afterFirst;
   // Preserve the user's ordinary two-setup plan across a zero-cost comparison.
   if(s.spare&&['job','animal','bond'].every(k=>s.spare[k]===next.current[k])&&
      ['job','animal','bond'].some(k=>current(s)[k]!==next.current[k]))next.spare=current(s);
  }
 }
 if(!step.exam&&planned.pool&&step.choiceIndex>0&&planned.pool[step.choiceIndex]){
  next.current=clone(planned.pool[step.choiceIndex]);
  next.swaps=Math.max(0,(s.swaps||0)-1)
 }else if(step.alternate&&!step.exam){next.current=s.spare;next.spare=current(s);next.swaps--}
 if(!step.exam)next.levels=Math.max(1,s.levels-1);
 const spend=used>0?{kind:skips?'align_exam':'exam',tier:m?.tier??0,count:used,
  note:skips?'偏差补记 '+skips+' 次考试':(passed?'资格考试（通过）':'资格考试（未通过）')}:null;
 const cpNote=step.exam?(passed?'考试通过':'考试未通过'):skips?'偏差同步 Lv.'+(lv()+1):'升级至 Lv.'+(lv()+1);
 return commitProfileStep({nextProfile:next,reason:step.exam?'确认考试前':skips?'同步实机前':'确认升级前',spend,advancePage:true,checkpointReason:cpNote})
}
function undo(){return undoWithLedger(false)}
let actual=[],fixRound=0;
function openFix(){actual=zero();drawFix();el('fix').showModal()}
function drawFix(){
 ++fixRound;
 el('fixStats').innerHTML=actual.map((v,i)=>'<button class="'+(v?'on':'')+'" onclick="actual['+i+']=(actual['+i+']+1)%3;drawFix()">'+names[i]+'<br>'+(v?'+'+v:'–')+'</button>').join('');
 el('matches').innerHTML=''
}
async function findFix(){
 let round=++fixRound;
 let result=await rpc('align',{seed:s.seed,rates:current(s).rates,alternate:s.spare?.rates||null,swaps:s.swaps||0,
   levels:1,floor:liveFloor(),tickets:s.tickets,weights:s.weights,limits:effectiveLimits(s),observed:actual});
 if(round!==fixRound||!el('fix').open)return;
 let box=el('matches');
 if(result.length===0){box.textContent='没有匹配。请核对成长率、封顶与考试保底，必要时重新观测。';return}
 if(result.length>1){box.textContent='有 '+result.length+' 个可能的操作组合，请核对后重新观测。未修改档案。';return}
 let {step,skips}=result[0];
 let label=description(step.alternate?s.spare:current(s));
 box.innerHTML='<p>匹配到 '+skips+' 次考试后以 '+txt(label)+' 升级。下一种子 '+step.next+'。</p><button class="cta primary" id="sync">确认同步本次升级</button>';
 el('sync').onclick=()=>{el('fix').close();settle(step,skips,false)}
}
