'use strict';
const goalNames={save:'最省资源',balance:'综合推荐',max:'极限成长',perfect:'完美升级'};
let comparison=null;
function seedSource(){
 if(s.verified)return '全量唯一';
 return ({partial:'局部候选',multiple:'多候选试算',manual:'手动推测',import:'导入待核对',mismatch:'结果不符 · 待核对'})[s.origin]||'试算 · 待核对'
}
function goalStatus(g){
 const segment=g.parts.findIndex((_,i)=>total(g.parts.slice(0,i+1))>g.index);
 if(segment<0)return '已完成 '+g.index+' 级';
 const at=g.index-total(g.parts.slice(0,segment));
 return '第 '+(segment+1)+' / '+g.parts.length+' 段 · 段内第 '+(at+1)+' / '+g.parts[segment]+' 级'
}
function activeGoal(){
 if(s.goal.manual)return activeManualBanner();
 if(s.goal.training)return activeTraining();
 const g=s.goal,done=g.index===g.waits.length;
 return '<section class="card"><div class="line"><h2>'+(g.outfit?'零消耗配装':goalNames[g.kind])+'</h2><span class="badge">'+seedSource()+'</span></div><p>'+goalStatus(g)+'</p><p class="hint">每级至少 '+g.minimum+' 项 · 必涨 '+(g.required.map(i=>names[i]).join('、')||'不限')+'<br>固定 '+txt(description(g.outfit||current(s)))+'，段内连续升级。</p>'+
 g.parts.map((n,i)=>{
  const start=total(g.parts.slice(0,i));
  return '<div class="row"><b>第 '+(i+1)+' 段</b><span class="grow">'+n+' 级</span><em>'+(start+n<=g.index?'已完成':g.waits[start]?'还需考 '+g.waits[start]+' 次':'直接升级')+'</em></div>'
 }).join('')+(!done?'<button class="primary cta" onclick="go(4)">回首页执行下一步</button>':'')+
 '<button id="endGoal" class="secondary cta" onclick="endGoal()">'+(done?'完成并重新规划':'结束路线，保留已执行进度')+'</button>'+undoButton()+'</section>'
}
async function endGoal(){
 const dest=s.goal?.outfit?7:6;
 if(await commitAction({...s,goal:null},'结束条件路线前',false))go(dest)
}
function goals(){
 comparison=null;
 if(s.goal)return activeGoal();
 if(s.seed==null||lv()>=99)return plan();
 return '<section class="card" id="target" oninput="discardGoals()"><div class="line"><h2>每级目标</h2><span class="badge">'+seedSource()+'</span></div>'+
 '<p class="hint">固定 '+txt(description(current(s)))+' · 必涨可多选，+2 只算一项。</p>'+
 '<div class="must">'+names.map((n,i)=>'<button id="must'+i+'" aria-pressed="false" onclick="toggleMust(this)">'+n+'<small>'+current(s).rates[i]+'%</small></button>').join('')+'</div>'+
 '<div class="grid two">'+input('minimum','最低涨项',5,0,9)+input('allowance','最多考试次数',s.tickets,0,40)+'</div>'+
 '<div id="goalModes" class="segments">'+['单级','连续','分段'].map((v,i)=>'<button data-mode="'+i+'" aria-pressed="'+(!i)+'" onclick="changeMode(this)">'+v+'</button>').join('')+'</div><div id="partInput"></div>'+
 '<small>考试仅限每段开始前。连续升级期间不换装。</small>'+
 '<details><summary>面板、证书与权重</summary>'+optionsPanel()+'<div class="grid stats">'+names.map((n,i)=>input('gw'+i,n,s.weights[i],0,100)).join('')+'</div></details>'+
 '<button class="primary cta" id="compare" onclick="compareGoals()">比较四种推荐</button></section><div id="comparison" aria-live="polite"></div>'
}
function discardGoals(){
 activeId++;comparison=null;el('comparison').innerHTML=''
}
function toggleMust(btn){
 discardGoals();btn.setAttribute('aria-pressed',btn.getAttribute('aria-pressed')!=='true')
}
function changeMode(btn){
 discardGoals();
 for(const b of el('goalModes').children)b.setAttribute('aria-pressed',b===btn);
 const count=99-lv();
 el('partInput').innerHTML=btn.dataset.mode==='0'?'':btn.dataset.mode==='1'?input('chain','连续升级数',Math.min(count,3),1,count):
 '<label>各段级数（逗号分隔，共最多 '+count+' 级）<input id="parts" maxlength="240" value="'+(count>2?'2,1':count===2?'1,1':'1')+'"></label>'
}
function goalParams(){
 const text=el('parts')?.value.trim();
 const parts=text==null?[el('chain')?number('chain'):1]:text.split(/[,，]/).map(v=>/^\d+$/.test(v.trim())?Number(v):0);
 if(parts.some(v=>v<1)||total(parts)>99-lv()||text!=null&&parts.length<2)throw Error('请用逗号分隔至少两段正整数，总级数不能超过 '+(99-lv()));
 return {parts,required:names.map((_,i)=>i).filter(i=>el('must'+i).getAttribute('aria-pressed')==='true'),
  minimum:number('minimum'),tickets:number('allowance'),weights:names.map((_,i)=>number('gw'+i)),limits:readEffectiveLimits(),
  seed:s.seed,floor:liveFloor(),rates:current(s).rates}
}
function benefit(o){return o.items+(o.gains.length>1?' 项次':' 项')+' · +'+o.points+' 点 · '+o.score+' 分'}
function timeline(o){
 const lim=effectiveLimits(s),hasPanel=!!lim?.stats,running=hasPanel?lim.stats.slice():zero();
 return o.gains.map((a,i)=>{
  for(let k=0;k<9;k++){running[k]+=a[k];if(hasPanel&&lim.caps)running[k]=Math.min(lim.caps[k],running[k])}
  return '<div class="goalStep">'+(o.waits[i]?'<small>◆ 先考 '+o.waits[i]+' 次</small>':'')+
   '<div class="line"><b>Lv.'+(lv()+i+1)+'</b><span class="lvGainPill">+'+total(a)+' 点 · '+a.filter(v=>v>0).length+' 项</span></div>'+
   statMatrixHtml(a,running.slice(),hasPanel?lim.caps:null,!hasPanel)+'</div>'
 }).join('')
}
function goalResults(p,r){
 const stock=p.limits?.stock?.[p.limits.tier],direct=r.direct;
 let html='<section class="card"><div class="line"><h2>收益对比</h2><span class="badge">'+seedSource()+'</span></div><p class="hint">Lv.'+lv()+' → '+(lv()+direct.gains.length)+' · '+p.parts.join(' + ')+' 级 · 可考 '+r.budget+' 次'+(stock==null?'':'（库存 '+stock+' 张）')+'</p>'+
 (!s.verified?'<div class="note">当前种子尚未全量确认。请先核对实机涨点。</div>':'')+
 (r.limited?'<div class="note">近似推荐 · 已裁剪面板分支，可能存在更省的路线。</div>':'')+
 '<details><summary>直接升级 · '+(direct.valid?'达标':'未达标')+'</summary>'+timeline(direct)+'</details><p>'+benefit(direct)+'</p>';
 if(r.impossible)return html+'<p class="note">当前条件不可达。请检查必涨属性是否为 0%、已封顶、剩余空间不足，或降低最低涨项。</p></section>';
 const delta=v=>(v>0?'+':'')+v;
 const row=(label,o)=>'<tr><th>'+label+'</th>'+(o?'<td>'+o.exams+'</td><td>'+o.items+'</td><td>'+o.points+'</td><td>'+o.score+'</td>':'<td colspan="4">暂无可用路线</td>')+'</tr>';
 html+='<table class="returns"><thead><tr><th>方案</th><th>考试</th><th>项次</th><th>点数</th><th>得分</th></tr></thead><tbody>'+row('直接升级',direct)+r.cards.map(c=>row(goalNames[c.kind],c.option)).join('')+'</tbody></table>';
 html+='<small>综合推荐每次考试扣 2 分。极限成长取最高加权分。完美升级要求每级所有未封顶且成长率大于零的属性都涨。</small>';
 for(const {kind,option:o,needed} of r.cards){
  const gap=needed==null?'40 次考试内未找到':(r.limited?'已找到的方案需 ':'至少需 ')+needed+' 次，还差 '+(needed-r.budget)+' 次'+(stock!=null&&stock<needed?'（缺 '+(needed-stock)+' 张证）':'');
  html+='<div class="choice"><div class="line"><h3>'+goalNames[kind]+'</h3>'+(o?'<b>考 '+o.exams+' 次</b>':'')+'</div>'+
   (o?'<p>比直接升级 '+delta(o.points-direct.points)+' 点 · 加权分 '+delta(o.score-direct.score)+'</p><details><summary>逐级涨点与考试顺序</summary>'+timeline(o)+'<b>累计</b><p>'+fmt(o.total)+'</p></details><button class="secondary cta" id="use-'+kind+'" onclick="useGoal(this.id.slice(4))">采用'+goalNames[kind]+'</button>':'<p>'+gap+'</p>')+'</div>'
 }
 return html+'</section>'
}
async function compareGoals(){
 discardGoals();
 const id=activeId,box=el('comparison');
 box.innerHTML='<p class="hint">正在比较路线…</p>';
 try{
  const p=goalParams(),r=await rpc('goals',p);
  if(id!==activeId)return;
  comparison={p,r,profile:s};box.innerHTML=goalResults(p,r)
 }catch(e){if(id===activeId)box.innerHTML='<div class="note">'+txt(e.message)+'</div>'}
 if(box.isConnected)box.scrollIntoView({block:'start'})
}
async function useGoal(kind){
 if(savingAction||s.goal||comparison?.profile!==s)return;
 const {p,r}=comparison;
 if(JSON.stringify(p)!==JSON.stringify(goalParams()))return discardGoals();
 const o=r.cards.find(c=>c.kind===kind)?.option;
 if(!o||!o.valid||o.exams>r.budget)return;
 if(isSharedActive(s)){
  const live=effectiveLimits(s);
  if(o.exams>Math.min(p.tickets,live?.stock?.[live.tier]??p.tickets)){discardGoals();return toast('共享库存已变动，请重新比较')}
 }
 const goal={parts:p.parts,minimum:p.minimum,required:p.required,kind,index:0,waits:o.waits,limited:r.limited};
 if(await commitAction({...s,goal,limits:p.limits,weights:p.weights,tickets:p.tickets},'采用条件路线前',false))go(4)
}
async function nextGoal(id,profile){
 const g=s.goal;
 if(g.manual)return nextManual(id,profile);
 if(g.training)return nextTraining(id,profile);
 if(g.outfit)return nextOutfit(id,profile);
 if(g.index===g.waits.length){
  el('next').innerHTML='<h2>目标已完成</h2><p>'+goalStatus(g)+' · '+goalNames[g.kind]+'</p>';return
 }
 const parts=g.parts.slice();
 let skip=g.index;
 while(skip>=parts[0])skip-=parts.shift();
 parts[0]-=skip;
 const lim=routeLimits(s),invRev=sharedInventoryRev(s);
 const remainingExams=total(g.waits.slice(g.index));
 const avail=Math.min(s.tickets,lim?.stock?.[lim.tier]??s.tickets);
 if(remainingExams>avail){
  el('next').innerHTML='<h2>共享库存不足，路线已过期</h2><p>本路线还需考 '+remainingExams+' 次，当前仅可考 '+avail+' 次。请结束路线重新规划，或撤回其他角色消耗。</p>';return
 }
 const o=await rpc('goals',{seed:s.seed,rates:current(s).rates,floor:liveFloor(),limits:lim,weights:s.weights,tickets:s.tickets,
  minimum:g.minimum,required:g.required,parts,waits:g.waits.slice(g.index),perfect:g.kind==='perfect'});
 if(id!==activeId||s!==profile||!el('next'))return;
 if(!o.valid){
  el('next').innerHTML='<h2>原路线已不满足目标</h2><p>请核对考试保底与面板，撤回或结束路线后重新计算。</p>';return
 }
 const a=o.first;
 planned={steps:[a],invRev};
 el('next').innerHTML='<h2>'+(a.exam?'还需考 '+g.waits[g.index]+' 次':'升级到 Lv.'+(lv()+1))+'</h2><p>'+(g.limited?'近似 · ':'')+goalNames[g.kind]+' · '+goalStatus(g)+'</p><p>'+
 (a.exam?(g.resourceTier===4?'消耗战象兵专用证 · ':'')+'本次通过门槛 '+a.pass+'% · 考后保持原配置':fmt(a.gains))+'</p>';
 el('dock').insertAdjacentHTML('beforeend','<button id="nextButton" class="primary" onclick="advance()">'+(a.exam?'确认已考试':'涨点一致，确认升级')+'</button>')
}
