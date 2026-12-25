'use strict';
const trainingTemplates=[
 ['均衡成长',[6,4,3,5,5,4,3,4,4]],
 ['物理速攻',[5,7,0,7,5,2,0,3,0]],
 ['魔法输出',[4,0,7,6,4,0,5,3,0]],
 ['重装防线',[8,4,0,0,2,7,5,0,3]]
];
let trainingReport=null,trainingReturn=null;
function training(){
 trainingReport=null;
 if(s.goal||s.seed==null||lv()>=99)return plan();
 const last=trainingReturn?.profile===s?trainingReturn:null;
 trainingReturn=null;
 const m=effectiveLimits(s),k=draftKit(),end=last?.end??Math.min(99,lv()+5);
 const cell=(id,label,val,min,max)=>'<input type="number" inputmode="numeric" id="'+id+'" aria-label="'+label+'" min="'+min+'" max="'+max+'" value="'+val+'">';
 const buttons=trainingTemplates.map(([n],i)=>'<button id="tpl'+i+'" onclick="fillTemplate('+i+')" aria-pressed="false">'+n+'</button>').join('');
 return '<section class="card" id="training" oninput="clearTraining(event)"><div class="line"><h2>培养目标</h2><span class="badge">'+seedSource()+'</span></div>'+
 '<div class="grid two">'+input('endLevel','目标等级 · 当前 Lv.'+lv(),end,lv()+1,99)+input('trainBudget','最多考试次数',s.tickets,0,40)+'</div>'+
 '<div class="line"><h3>终局面板</h3><button class="text" onclick="go(7)">配装清单 · '+k.jobs.length+' 职业 ›</button></div>'+
 '<p class="hint">填好当前面板后可套用模板，再微调目标。留空的目标不参与计算。勾选必达后，仅能采用满足该项的路线。</p>'+
 '<div class="templateList">'+buttons+'</div><small id="templateInfo">模板按剩余等级估算目标，可随时修改。</small>'+
 '<div class="targetGrid"><span>属性</span><span>当前</span><span>目标</span><span>上限</span><span>必达</span>'+
 names.map((n,i)=>'<b>'+n+'</b>'+cell('from'+i,n+'当前值',m?.stats?.[i]??'',0,999)+cell('aim'+i,n+'目标值',last?.targets[i]||'',0,999)+cell('cap'+i,n+'上限',m?.caps?.[i]??99,1,999)+
 '<label><input id="mustEnd'+i+'" aria-label="'+n+'必达" type="checkbox" '+(last?.hard.includes(i)?'checked':'')+'></label>').join('')+'</div>'+
 '<details id="pathRules"><summary>分段与换装</summary><div class="grid two">'+select('trainMode','升级方式',['逐级安排','整段连续','指定分段'],last?2:0)+input('trainSwaps','最多换装次数',last?.swaps??Math.min(5,end-lv()),0,98)+'</div>'+
 '<label id="trainSegments" '+(last?'':'hidden')+'>各段连续升级数<input id="trainParts" maxlength="240" placeholder="例如 2,1,2" value="'+(last?.parts.join(',')||'')+'"></label>'+
 '<small>每段开始前可考试和换装，段内配置固定。只用配装清单中已取得的资格。</small></details>'+
 '<details id="trainCost"><summary>证书、保底与额外收益权重</summary><p class="hint">考试沿用规划页的单档证书预算。请按可实际参加的考试次数填写。未启用库存时只限制次数，不预支新资格或通过补正。</p>'+
 '<div id="trainResources">'+Limits.html({...m,stats:m?.stats||zero(),caps:m?.caps||names.map(()=>99),minimums:m?.minimums||zero()})+'</div>'+
 '<div class="grid stats">'+names.map((n,i)=>input('tw'+i,n,s.weights[i],0,100)).join('')+'</div></details>'+
 '<button class="primary cta" id="solveTraining" onclick="solveTraining()">比较培养路线</button><div id="trainError" role="status"></div></section><div id="outcomes" aria-live="polite"></div>'
}
function initTraining(){
 const panel=el('limPanelBox');
 panel.hidden=true;
 const section=document.createElement('details');
 section.innerHTML='<summary>考试通过时的面板保底</summary>';
 section.append(el('limMin0').closest('.grid'));
 el('trainResources').append(section);
 if(isSharedActive(s)){
  const stockBox=el('limStock');
  if(stockBox){stockBox.checked=true;stockBox.disabled=true}
  for(let i=0;i<4;i++){const c=el('limCount'+i);if(c)c.readOnly=true}
  const hint=el('limStockBox')?.querySelector('p.hint');
  if(hint)hint.textContent='当前分支已启用共享库存（账本统一管理，预览不扣证）。如需盘点修改，请前往「队伍 → 盘点库存」。'
 }
 el('trainMode').onchange=()=>el('trainSegments').hidden=el('trainMode').value!=='2'
}
function clearTraining(event){
 ++activeId;trainingReport=null;el('outcomes').innerHTML='';el('trainError').textContent='';
 el('solveTraining').disabled=false;
 if(!event||/^(aim|from|endLevel|cap)/.test(event.target.id)){
  for(const b of document.querySelectorAll('.templateList button'))b.setAttribute('aria-pressed','false');
  el('templateInfo').textContent='模板会替换目标值，保留当前面板和上限。'
 }
}
function trainError(e){
 el('trainError').textContent=e.message;el('trainError').scrollIntoView({block:'center'})
}
function panelValues(){
 return names.map((n,i)=>{
  if(!el('from'+i).value)throw Error('请填写当前面板的'+n+'值');
  const stat=number('from'+i),cap=number('cap'+i);
  if(stat>cap)throw Error(n+'当前值不能超过上限');
  return stat
 })
}
function fillTemplate(idx){
 clearTraining();
 try{
  const levels=number('endLevel')-lv(),stats=panelValues(),[name,pattern]=trainingTemplates[idx];
  pattern.forEach((v,i)=>{
   el('aim'+i).value=v?Math.min(number('cap'+i),stats[i]+Math.ceil(levels*v/10)):'';
   if(!v)el('mustEnd'+i).checked=false
  });
  el('tpl'+idx).setAttribute('aria-pressed','true');
  el('templateInfo').textContent=name+' · 按 '+levels+' 级生成，可继续调整，不保证达成。'
 }catch(e){el('templateInfo').textContent=e.message}
}
function trainInput(){
 const stats=panelValues(),endLevel=number('endLevel'),levels=endLevel-lv(),kit=draftKit();
 const targets=names.map((n,i)=>el('aim'+i).value===''?0:number('aim'+i));
 const hard=names.map((_,i)=>i).filter(i=>el('mustEnd'+i).checked);
 if(hard.some(i=>!targets[i]))throw Error('必达属性需要填写大于零的目标');
 if(!targets.some(v=>v))throw Error('至少填一项目标值，或选用培养模板');
 const mode=+el('trainMode').value;
 const parts=mode===0?Array(levels).fill(1):mode===1?[levels]:el('trainParts').value.split(/[,，]/).map(v=>/^\d+$/.test(v.trim())?+v:0);
 if(parts.some(n=>n<1)||total(parts)!==levels)throw Error('每段至少 1 级，合计需为 '+levels+' 级');
 stats.forEach((v,i)=>{el('limStat'+i).value=v;el('limCap'+i).value=number('cap'+i)});
 const basis={...outfitInput(kit),weights:names.map((_,i)=>number('tw'+i)),tickets:number('trainBudget'),limits:readEffectiveLimits()};
 return {basis,targets,hard,parts,endLevel,swaps:number('trainSwaps')}
}
async function solveTraining(){
 clearTraining();
 const id=activeId;
 try{
  const p=trainInput();el('solveTraining').disabled=true;el('trainError').textContent='正在比较路线…';
  const r=await rpc('training',p);
  if(id!==activeId)return;
  trainingReport={p,r,profile:s};
  el('trainError').textContent='';el('outcomes').innerHTML=trainingResults(p,r);
  el('outcomes').scrollIntoView({block:'start'})
 }catch(e){if(id===activeId)trainError(e)}
 finally{if(id===activeId&&el('solveTraining'))el('solveTraining').disabled=false}
}
function trainTimeline(o,parts){
 const lim=effectiveLimits(s),hasPanel=!!lim?.stats,running=hasPanel?lim.stats.slice():zero();
 let start=0;
 return parts.map((size,i)=>{
  const at=start,pick=o.route[at];start+=size;
  const bond=wardrobeBond(pick.animal);
  return '<div class="goalStep"><small>第 '+(i+1)+' 段 · '+(pick.wait?'◆ 先考 '+pick.wait+' 次':'直接升级')+'</small><b>'+txt(description({...pick,bond}))+'</b>'+
   o.gains.slice(at,start).map((a,j)=>{
    for(let k=0;k<9;k++){running[k]+=a[k];if(hasPanel&&lim.caps)running[k]=Math.min(lim.caps[k],running[k])}
    return '<div style="margin-top:8px"><div class="line"><small>Lv.'+(lv()+at+j+1)+'</small><span class="lvGainPill">+'+total(a)+' 点 · '+a.filter(v=>v>0).length+' 项</span></div>'+statMatrixHtml(a,running.slice(),hasPanel?lim.caps:null,!hasPanel)+'</div>'
   }).join('')+'</div>'
 }).join('')
}
function wardrobeBond(id){return draftKit().mounts.find(m=>m.id===id)?.bond||0}
function trainingResults(p,r){
 const columns=[['原装','direct'],['零考试','free'],['推荐','best']],m=p.basis.limits,b=r.best;
 const tr=(label,cell)=>'<tr><th>'+label+'</th>'+columns.map(([,k])=>'<td>'+cell(r[k])+'</td>').join('')+'</tr>';
 const over=names.filter((_,i)=>p.targets[i]>m.caps[i]);
 const miss=names.filter((_,i)=>b.missing[i]).map(n=>n+' '+b.missing[names.indexOf(n)]+' 点').join('、');
 let html='<section class="card"><div class="line"><h2>Lv.'+p.endLevel+' 终局对比</h2><span class="badge">'+seedSource()+'</span></div>'+
 '<p class="hint">'+r.configurations+' 组配装 · 可考 '+r.budget+' 次 · '+(m.stock?tiers[m.tier]+'证 '+m.stock[m.tier]+' 张':'未限制库存')+'</p>'+
 (r.limited?'<div class="note">近似推荐 · 已裁剪部分路线，可能存在更优解。</div>':'')+
 (over.length?'<div class="note">'+over.join('、')+'目标超过上限，请核对。</div>':'')+
 '<div id="trainStatus" class="goalStep"><b>'+(b.hardGap?'预算内未找到满足必达条件的路线':b.gap?'必达条件已满足，仍有目标缺口':'全部目标达成')+'</b>'+
 (miss?'<p>推荐还差 '+miss+'</p>':'')+'</div>'+statModeToggleHtml()+
 '<table class="returns trainTable"><thead><tr><th>属性 / 目标</th>'+columns.map(([n])=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+
 names.map((n,i)=>tr((p.hard.includes(i)?'◆ ':'')+n+' / '+(p.targets[i]||'–'),o=>o.end[i]+(o.missing[i]?'<small>−'+o.missing[i]+'</small>':''))).join('')+
 tr('缺口合计',o=>o.gap)+tr('考试 / 耗证',o=>o.exams)+tr('换装次数',o=>o.changes)+tr('额外收益分',o=>o.extra)+'</tbody></table>'+
 '<small>◆ 必达　负数为还差的点数。优先缩小必达缺口，再比总缺口、耗证、换装，最后比较超出目标的加权收益。</small>';
 const e=r.extra;
 if(e){
  const tickets=Math.max(0,e.exams-p.basis.tickets),seals=m.stock?Math.max(0,e.exams-m.stock[m.tier]):0;
  html+='<div class="note" id="moreCost">'+(r.hintLimited?'近似估算 · ':'')+'考 '+e.exams+' 次时总缺口为 '+e.gap+' 点，必达缺口 '+e.hardGap+' 点。'+
   (tickets?'需再开放 '+tickets+' 次考试。':'')+(seals?'还缺 '+tiers[m.tier]+'证 '+seals+' 张。':'')+'仅供对比。</div>'
 }else if(b.gap)html+='<p class="hint">'+(r.hintLimited?'近似搜索 · ':'')+'40 次考试内未找到更优方案，可调整分段、换装或目标等级。</p>';
 for(const [label,k] of [...columns].reverse()){
  const o=r[k];
  html+='<article class="choice"><div class="line"><h3>'+label+'路线</h3><b>考 '+o.exams+' 次 · 换装 '+o.changes+' 次</b></div>'+
   '<details><summary>查看分段与逐级涨点</summary>'+trainTimeline(o,p.parts)+'</details>'+
   (o.hardGap?'<small>必达属性还差 '+o.hardGap+' 点，不能采用。</small>':'<button class="secondary cta" id="adopt-'+k+'" onclick="adoptTraining(this.id.slice(6))">采用'+label+'路线</button>')+'</article>'
 }
 return html+'</section>'
}
async function adoptTraining(key){
 if(savingAction||s.goal||trainingReport?.profile!==s||!['best','free','direct'].includes(key))return;
 const {p,r}=trainingReport,o=r[key];
 if(o.hardGap||o.exams>r.budget||JSON.stringify(p)!==JSON.stringify(trainInput()))return clearTraining();
 if(isSharedActive(s)){
  const live=effectiveLimits(s);
  if(o.exams>Math.min(p.basis.tickets,live?.stock?.[live.tier]??p.basis.tickets)){clearTraining();return toast('共享库存已变动，请重新比较')}
 }
 const training={anchor:p.basis.current,targets:p.targets,hard:p.hard,end:p.endLevel,swaps:p.swaps,
  gear:o.route.map(({job,animal})=>({job,animal})),branch:key};
 const goal={training,kind:'max',parts:p.parts,required:[],minimum:0,index:0,waits:o.route.map(c=>c.wait),limited:r.limited};
 if(await commitAction({...kitState(p.basis),goal},'采用培养路线前',false))go(4)
}
function remainingParts(g){
 let skip=g.index;
 const parts=g.parts.slice();
 while(parts.length&&skip>=parts[0])skip-=parts.shift();
 if(parts.length)parts[0]-=skip;
 return parts
}
function activeTraining(){
 const g=s.goal,t=g.training,parts=remainingParts(g),complete=!parts.length;
 let at=g.index;
 const branch={direct:'原装',free:'零考试',best:'推荐'}[t.branch];
 return '<section class="card"><div class="line"><h2>培养至 Lv.'+t.end+'</h2><span class="badge">'+seedSource()+'</span></div><p>'+branch+'路线 · '+goalStatus(g)+' · 剩余考试 '+total(g.waits)+' 次</p>'+
 '<p class="hint">'+names.map((n,i)=>t.targets[i]?(t.hard.includes(i)?'◆ ':'')+n+' '+s.limits.stats[i]+' / '+t.targets[i]:'').filter(Boolean).join('　')+'</p>'+
 parts.map(n=>{const i=at,c=t.gear[i];at+=n;return '<div class="goalStep"><b>'+txt(description({...c,bond:wardrobeBond(c.animal)}))+'</b><p>'+(g.waits[i]?'先考 '+g.waits[i]+' 次 · ':'')+'连续升 '+n+' 级</p></div>'}).join('')+
 (!complete?'<button class="primary cta" onclick="go(4)">回首页执行下一步</button>':'')+
 '<button class="secondary cta" id="endTraining" onclick="endTraining()">'+(complete?'结束培养':'结束路线，保留进度并重算')+'</button>'+undoButton()+'</section>'
}
async function endTraining(){
 const g=s.goal;
 if(await commitAction({...s,goal:null},'结束培养路线前',false)){
  if(g.index<g.waits.length)trainingReturn={profile:s,...g.training,parts:remainingParts(g)};
  go(8)
 }
}
async function nextTraining(id,profile){
 const g=s.goal,t=g.training;
 if(g.index===g.waits.length){
  const gap=total(t.targets.map((v,i)=>Math.max(0,v-s.limits.stats[i])));
  el('next').innerHTML='<h2>已到达 Lv.'+t.end+'</h2><p>'+(gap?'目标还差 '+gap+' 点':'全部目标达成')+'</p>';return
 }
 const lim=effectiveLimits(s),invRev=sharedInventoryRev(s);
 const needExams=total(g.waits.slice(g.index));
 const avail=Math.min(s.tickets,lim?.stock?.[lim.tier]??s.tickets);
 if(needExams>avail){
  el('next').innerHTML='<h2>共享库存不足，路线已过期</h2><p>剩余培养路线还需考 '+needExams+' 次，当前仅可考 '+avail+' 次。请结束路线并重算，或撤回其他角色消耗。</p>';return
 }
 const route=t.gear.slice(g.index).map((c,i)=>({...c,wait:g.waits[g.index+i]}));
 const p={basis:outfitInput(draftKit()),targets:t.targets,hard:t.hard,parts:remainingParts(g),endLevel:t.end,swaps:t.swaps,route,anchor:t.anchor};
 const o=await rpc('training',p);
 if(id!==activeId||profile!==s||!el('next'))return;
 if(o.hardGap){
  el('next').innerHTML='<h2>剩余路线需重算</h2><p>必达属性预计还差 '+o.hardGap+' 点，请核对考试补正或撤回。</p>';return
 }
 const a=o.first;
 planned={steps:[a],afterFirst:o.afterFirst,switching:o.switching,invRev};
 if(!a.exam)el('app').querySelector('.growth').outerHTML=ratesGrid(o.start);
 el('next').innerHTML='<h2>'+(a.exam?'还需考 '+g.waits[g.index]+' 次':'升级到 Lv.'+(lv()+1))+'</h2><p>'+
  (a.exam?'通过门槛 '+a.pass+'% · 考后按原配置继续':(o.switching?'切换至 ':'保持 ')+txt(description(o.start))+' · '+fmt(a.gains))+'</p>'+
  '<small>'+(g.limited?'近似 · ':'')+'目标 Lv.'+t.end+' · '+goalStatus(g)+' · 预计缺口 '+o.gap+' 点</small>';
 el('dock').insertAdjacentHTML('beforeend','<button id="nextButton" class="primary" onclick="advance()">'+(a.exam?'确认已考试':'配置、涨点一致，确认升级')+'</button>')
}
