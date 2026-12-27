'use strict';

let tlSession=null;
const tlTiers=['初阶','中阶','高阶','最上阶','战象'];
function timelinePage(){
 tlSession=null;
 if(s.seed==null||lv()>=99)return '<section class="card">需要未满级角色和当前种子。</section>';
 const k=draftKit(),t=s.timeline,points=clone(t?.points||[]).filter(m=>m.level>lv());
 const end=t?.end>lv()?t.end:Math.min(99,lv()+20);
 const savedTargets=t?.targets||null, savedHard=t?.hard||[];
 const allowExtra=!!t?.allowExtraExam, extraTier=t?.extraExamTier??0;
 const hasAdv=!!(savedTargets?.some(v=>v>0)||allowExtra);

 const stock=effectiveLimits(s)?.stock;
 return '<section class="card"><div class="line"><h2>分阶段培养</h2><span class="badge">独立试算</span></div>'+
 '<p>Lv.'+lv()+' · '+txt(stages[k.stage])+' · '+txt(protagonistRoutes[k.route||0])+' · 名声 '+k.fame+'</p>'+
 '<p class="hint">沿用已保存的权重、面板、资格和图鉴。当前预算 '+s.tickets+' 次，初 / 中 / 高 / 最上级证 '+(stock?stock.join(' / '):'未登记，按零张计算')+'，战象证 '+effectiveElephant()+'。</p>'+
 '<button class="text" onclick="go(7)">核对实际进度与配装 ›</button>'+examFilterEntry()+
 (s.timeline&&!s.goal?'<button class="text cta" id="tlFix" onclick="openFix()">实机升级不符？定位并重算 ›</button>':'')+
 (!k.stage?'<p class="note">先在配装里保存当前篇章、主角和名声。</p></section>':
 (points.length!==(t?.points.length||0)?'<p class="note">已略过到达或经过的节点。请先在配装中核对实际篇章、名声和资格，再从当前种子重算。</p>':'')+
 '<div id="timelineForm" oninput="invalidateTimeline()">'+
 '<div class="grid two">'+input('tlEnd','目标等级',end,lv()+1,99)+select('tlBudget','资格考试',['按库存与预算','不限证书和次数'],t?.unlimited?1:0)+'</div>'+
 '<p class="hint">到达节点等级后才应用新条件。例如 Lv.23 名声升到 8，最早在 23 → 24 前考高阶。节点前沿用实际进度。</p>'+
 '<div id="tlPoints">'+points.map(timelinePoint).join('')+'</div>'+
 '<button class="secondary cta" id="tlAdd" onclick="addTimelinePoint()">＋ 添加进度节点</button>'+
 '<details class="wsFold" id="tlAdvOpts"'+(hasAdv?' open':'')+'><summary>进阶选项：毕业属性目标与主动刷种子考试 · 选填</summary>'+
 '<label class="check7"><input type="checkbox" id="tlExtraExam" '+(allowExtra?'checked':'')+' onchange="invalidateTimeline()">允许额外刷种子考试（在预算与指定档位库存内主动插考跳过低涨点）</label>'+
 select('tlExtraTier','刷种子使用证书档位',tlTiers.map(x=>x+'证'),extraTier)+
 '<p class="hint" style="margin-top:8px">可选填目标毕业面板（留空或 0 表示不限），勾选「必达」将优先满足该项缺口归零。'+(effectiveLimits(s)?.stats?'':'当前未填起始面板，目标将按本段累计涨点衡量。')+'</p>'+
 '<div class="grid stats">'+names.map((n,i)=>'<label>'+n+'<input type="number" inputmode="numeric" id="tlTarget'+i+'" min="0" max="999" value="'+(savedTargets?.[i]||'')+'"><span class="wsHardChk"><input type="checkbox" id="tlHard'+i+'" '+(savedHard.includes(i)?'checked':'')+' onchange="invalidateTimeline()">必达</span></label>').join('')+'</div>'+
 '</details></div>'+
 '<p class="hint">新职业首次使用前按考试通过推演。点考试卡可预演失败。预计补给只增加试算库存，考试总预算不变。保存节点会更新对照基准。</p>'+
 '<div class="grid two"><button id="tlSave" onclick="runTimeline(true)">保存节点</button><button class="primary" id="tlRun" onclick="runTimeline(false)">从当前重算</button></div>'+
 '<div id="tlNote" role="status"></div></section><div id="tlResult"></div>')
}
function timelinePoint(m,i){
 const owned=draftKit().jobs;
 const eligible=catalog.jobs.map((j,n)=>j.certificate<0||owned.includes(n)?'':'<label class="check7"><input type="checkbox" data-tjob="'+n+'" '+(m.jobs.includes(j.code)?'checked':'')+'>'+jobIcon(j)+txt(j.name)+' · '+txt(j.tier)+'</label>').join('');
 return '<div class="tlPoint"><div class="line"><b>节点 '+(i+1)+'</b><button class="text" onclick="removeTimelinePoint('+i+')">移除</button></div>'+
 '<div class="grid two">'+input('tlLevel'+i,'到达等级',m.level,lv()+1,98)+input('tlFame'+i,'预计名声',m.fame,0,99)+'</div>'+
 select('tlStage'+i,'预计篇章',stages,m.stage)+
 '<details><summary>预计补给 · '+(m.supply?.reduce((a,b)=>a+Number(b),0)||0)+' 张</summary><p class="hint">到达此等级后可用，不会入账。实际获得后请到配装或队伍盘点。</p><div class="grid two">'+tlTiers.map((name,n)=>input('tlSupply'+i+'_'+n,name+'证',m.supply?.[n]??0,0,999)).join('')+'</div></details>'+
 '<details><summary>预计新增可报考职业 · 选填</summary><p class="hint">只勾选预计届时能完成任务并满足报考条件的职业。后续阶段继续沿用，仍受主角、篇章、名声和图鉴排除限制。</p><div class="tlJobs">'+eligible+'</div></details></div>'
}
function invalidateTimeline(){
 tlSession=null;
 document.querySelectorAll('.tlPoint').forEach((box,i)=>{
  const sum=tlTiers.reduce((a,_,n)=>a+(Number(el('tlSupply'+i+'_'+n).value)||0),0);
  box.querySelector('summary').textContent='预计补给 · '+sum+' 张'
 });
 activeId++;el('tlResult').innerHTML='';el('tlNote').textContent='';el('tlRun').disabled=el('tlSave').disabled=false
}
function timelinePoints(){
 return Array.from(document.querySelectorAll('#tlPoints .tlPoint'),(box,i)=>({
  level:el('tlLevel'+i).value,fame:el('tlFame'+i).value,stage:+el('tlStage'+i).value,
  supply:tlTiers.map((_,n)=>el('tlSupply'+i+'_'+n).value),
  jobs:Array.from(box.querySelectorAll('[data-tjob]:checked'),x=>catalog.jobs[+x.dataset.tjob].code)
 }))
}
function readTimelineAdvanced(){
 const allowExtraExam=!!el('tlExtraExam')?.checked;
 const extraExamTier=el('tlExtraTier')?+el('tlExtraTier').value:0;
 const targets=names.map((_,i)=>{
  const inp=el('tlTarget'+i);
  if(!inp||inp.value==='')return 0;
  return Math.max(0,Math.min(999,number('tlTarget'+i)));
 });
 const hasTargets=targets.some(v=>v>0);
 const hard=names.map((_,i)=>el('tlHard'+i)?.checked?i:-1).filter(i=>i>=0);
 if(hard.some(i=>!targets[i]))throw Error('勾选「必达」的属性必须填写正数目标');
 return {targets:hasTargets?targets:null,hard:hasTargets?hard:null,allowExtraExam,extraExamTier};
}
function addTimelinePoint(){
 const points=timelinePoints(),last=points.at(-1)||{...draftKit(),level:lv()};
 if(points.length>=12||+last.level+1>=+el('tlEnd').value)return toast('最多 12 个节点，节点等级须低于目标等级');
 el('tlPoints').insertAdjacentHTML('beforeend',timelinePoint({level:Math.min(+last.level+5,+el('tlEnd').value-1),stage:last.stage,fame:last.fame,jobs:[]},points.length));
 invalidateTimeline();el('tlLevel'+points.length).focus()
}
function removeTimelinePoint(i){
 const points=timelinePoints();points.splice(i,1);el('tlPoints').innerHTML=points.map(timelinePoint).join('');invalidateTimeline()
}
async function runTimeline(saveTemplate,reason=''){
 tlSession=null;
 const owner=s,id=++activeId,note=el('tlNote'),result=el('tlResult');
 const live=()=>id===activeId&&tab===11&&el('tlResult')===result;
 try{
  const end=number('tlEnd'),unlimited=!!+el('tlBudget').value;
  const points=timelinePoints().map((m,i)=>({...m,level:number('tlLevel'+i),fame:number('tlFame'+i),supply:tlTiers.map((_,n)=>number('tlSupply'+i+'_'+n))}));
  const adv=readTimelineAdvanced();
  const basis=outfitInput(atlasKit(draftKit()));
  result.innerHTML='';
  const t0=performance.now();
  note.innerHTML='<span class="calcBar"><span>正在比较各阶段的路线… <b id="tlElapsed">0.0s</b></span><button type="button" class="text" onclick="cancelTimeline()">取消</button></span>';
  const tick=setInterval(()=>{if(el('tlElapsed'))el('tlElapsed').textContent=((performance.now()-t0)/1000).toFixed(1)+'s'},200);
  el('tlRun').disabled=el('tlSave').disabled=true;
  let report;
  try{report=await rpc('timeline',{basis,end,unlimited,points,...adv});}
  finally{clearInterval(tick);}
  if(!live()||owner!==s)return;
  const reference=timelineReference(report,basis);
  const prior=s.timeline?.end===end?s.timeline.reference:null;
  if(saveTemplate){
   const savedTl={end,unlimited,points,reference};
   if(adv.targets){savedTl.targets=adv.targets;savedTl.hard=adv.hard;}
   if(adv.allowExtraExam){savedTl.allowExtraExam=true;savedTl.extraExamTier=adv.extraExamTier;}
   if(!await commitAction({...s,timeline:savedTl},'保存培养节点前',false))throw Error('节点未保存，请重试');
   if(!live())return
  }
  if(saveTemplate&&!s.goal&&!el('tlFix'))el('timelineForm').insertAdjacentHTML('beforebegin','<button class="text cta" id="tlFix" onclick="openFix()">实机升级不符？定位并重算 ›</button>');
  note.textContent=saveTemplate?'节点已保存。未改变当前资格、种子或库存。':'本次仅试算。可保存节点，实际进度变化后重新计算。';
  if(reason){
   note.textContent=reason+'。已按当前种子和剩余库存重算。';
   note.insertAdjacentHTML('beforeend','<button class="text cta" onclick="undo()">撤回上一步</button>')
  }
  tlSession={report,basis,end,unlimited,points,reference,owner:s,...adv};
  result.innerHTML=timelineDiff(prior,reference)+timelineResult(report,basis);
  (reason?note:result).scrollIntoView({block:'start'})
 }catch(e){if(live())note.textContent=e.message}
 finally{if(live())el('tlRun').disabled=el('tlSave').disabled=false}
}
function timelineResult(r,p,preview=false){
 const phases=new Map(r.phases.map(m=>[m.level,m]));
 let previous=p.current;
 const actions=[];
 r.rows.forEach((row,i)=>{
  const c=row.config,level=p.level+i;
  const changed=previous.job!==c.job||previous.animal!==c.animal||previous.bond!==c.bond;
  const hasExtra=(row.extraExams||0)>0;
  if(changed||row.threshold!=null||hasExtra){
   const desc=(hasExtra?'刷种子考试 '+row.extraExams+' 次 · ':'')+(row.threshold!=null?'考试 ≥ '+row.threshold+'% · ':'换至 ')+txt(description(c));
   actions.push('<button class="tlJump" onclick="jumpToTimelineLevel('+level+',\''+(preview?'tlFailRow':'tlRow')+'\')"><b>Lv.'+level+'</b><span>'+desc+'</span> ›</button>');
  }
  previous=c;
 });
 const startPanel=p.limits?.stats?p.limits.stats.slice():null;
 const endPanel=r.gains.map((g,i)=>g+(startPanel?.[i]||0));
 const initialStock=[...(p.limits?.stock||[0,0,0,0]),p.kit?.elephant||0];
 const vizHtml=!preview&&typeof renderGraduationViz==='function'?renderGraduationViz({
  title:'预计毕业属性与雷达图',
  startLevel:p.level,endLevel:p.level+r.rows.length,
  startPanel,totalGains:r.gains,endPanel,caps:p.limits?.caps||null,
  targets:tlSession?.targets||null,hard:tlSession?.hard||null,
  score:r.score,baselineScore:null,exams:r.exams,changes:r.changes,limited:r.limited
 }):'';
 const groupedHtml=typeof renderGroupedTimelineHtml==='function'
  ?renderGroupedTimelineHtml(r.rows,{
    startLevel:p.level,currentCfg:p.current,phasesMap:phases,initialStock,unlimited:!!tlSession?.unlimited,
    startPanel,caps:p.limits?.caps||null,allowFailPreview:!preview,idPrefix:preview?'tlFailRow':'tlRow',collapsedDefault:!preview
   })
  :'';
 return vizHtml+'<section class="card"><div class="line"><h2>预计总涨点 +'+total(r.gains)+'</h2><span class="badge">'+(r.limited?'近似搜索':'当前模型内最优')+'</span></div>'+
 '<p>加权得分 '+r.score+' · 资格考试 '+r.exams+' 次'+(r.extraExams?'（含刷种子 '+r.extraExams+' 次）':'')+' · 换装 '+r.changes+' 次'+(r.hardGap?' · 必达缺 '+r.hardGap:r.gap?' · 目标缺 '+r.gap:'')+'</p>'+miniStatPills(r.gains,true)+
 '<p class="hint">在配装中确认考试结果后，已保存的分阶段计划会自动重算。'+(r.limited?'搜索保留了部分候选，可能存在更高分路线。':'')+'</p>'+
 (!preview&&r.rows.some(x=>x.threshold!=null)?timelineRiskBox(r,p):'')+
 (preview?'':actions.length?'<details '+(actions.length<=5?'open':'')+'><summary>考试与换装 · '+actions.length+' 个操作点</summary>'+actions.join('')+'</details>':'<p class="hint">全程保持当前配装，无需考试。</p>')+
 (!preview?statModeToggleHtml():'')+groupedHtml+'</section>'
}
function cancelTimeline(){
 activeId++;
 rpc('cancel').catch(()=>{});
 if(el('tlNote'))el('tlNote').textContent='已取消当前路线计算';
 if(el('tlRun'))el('tlRun').disabled=false;
 if(el('tlSave'))el('tlSave').disabled=false;
}

// P27-03: Exact negative-binomial 90%-confidence buffer seals for r independent exams at pass rate p
function recommendedBufferSeals(examCount,pPass,conf=0.9){
 if(examCount<=0||pPass>=0.9999)return 0;
 if(pPass<=0.01)return examCount*20;
 let cdf=0,term=Math.pow(pPass,examCount);
 for(let extra=0;extra<=40;extra++){
  cdf+=term;
  if(cdf>=conf)return extra;
  term*=((examCount+extra)/(extra+1))*(1-pPass);
 }
 return 40;
}

function timelineRiskBox(r,p){
 const exams=[];
 r.rows.forEach((row,i)=>{
  if(row.threshold!=null)exams.push({idx:i,lv:p.level+i,job:catalog.jobs[row.config.job],threshold:row.threshold});
 });
 if(!exams.length)return '';
 const treeCap=Math.min(4,exams.length);
 return '<details class="wsFold riskBox" id="tlRiskBox"><summary>📊 多场考试联合风险树评估（'+exams.length+' 场资格考 · 展开前 '+treeCap+' 场）</summary>'+
  '<p class="hint">填写预计实机合格率，按真实内核展开多场考试联合概率树，计算一次全通率、联合期望分 EV、期望证耗、90% 置信缓冲证数与连败保底分（只读，不扣证）。</p>'+
  '<div class="grid two">'+input('riskRate','预计实机合格率（%）',80,1,100)+
  '<button type="button" class="secondary" style="align-self:end;min-height:44px" id="runRiskEvalBtn" onclick="runTimelineRiskEval()">展开联合风险树</button></div>'+
  '<div id="riskEvalOut" aria-live="polite"></div></details>';
}
async function runTimelineRiskEval(){
 const q=tlSession, out=el('riskEvalOut');
 if(!q||q.owner!==s||!out)return;
 let rate;
 try{rate=number('riskRate')}catch(e){out.innerHTML='<p class="note">'+txt(e.message)+'</p>';return}
 const examIndices=[];
 q.report.rows.forEach((r,i)=>{if(r.threshold!=null)examIndices.push(i)});
 if(!examIndices.length)return;
 const M=Math.min(4,examIndices.length);
 const advReq={targets:q.targets||null,hard:q.hard||null,allowExtraExam:!!q.allowExtraExam,extraExamTier:q.extraExamTier||0};
 out.innerHTML='<p class="hint">正在展开 '+M+' 场考试联合概率树并对照零考路线…</p>';
 try{
  const zeroBasis={...clone(q.basis),tickets:0};
  const zeroRep=await rpc('timeline',{basis:zeroBasis,points:q.points,end:q.end,unlimited:false,...advReq});
  const passScore=q.report.score, zeroScore=zeroRep.score;
  const pPass=rate/100, qFail=1-pPass;
  const branches=[];
  let evScore=Math.pow(pPass,M)*passScore;
  let evSeals=Math.pow(pPass,M)*q.report.exams;
  let worstScore=Math.min(zeroScore,passScore);

  for(let k=0;k<M;k++){
   const idx=examIndices[k];
   const prob=Math.pow(pPass,k)*qFail;
   const f=failureInput(q,idx,1);
   const alt=await rpc('timeline',{basis:f.basis,points:f.points,end:q.end,unlimited:q.unlimited,...advReq});
   const sc=alt.score+f.earnedScore;
   const spentBefore=f.examsBefore+1;
   const totalSeals=spentBefore+alt.exams;
   evScore+=prob*sc;
   evSeals+=prob*totalSeals;
   worstScore=Math.min(worstScore,sc);
   const lvAt=q.basis.level+idx;
   const jobName=catalog.jobs[q.report.rows[idx].config.job].name;
   branches.push({label:'第 '+(k+1)+' 场（Lv.'+lvAt+' '+jobName+'）首败重算',prob,score:sc,seals:totalSeals});
  }

  // Consecutive 2-fail worst-case probe on the first exam
  let fail2Text='资源不足以连考 2 次';
  const firstIdx=examIndices[0];
  const f1=failureInput(q,firstIdx,1);
  if(q.unlimited||f1.basis.tickets>=1){
   const tier=catalog.jobs[q.report.rows[firstIdx].config.job].certificate;
   const hasStock2=q.unlimited||tier>4||(tier<=3?f1.basis.limits.stock[tier]>=1:f1.basis.kit.elephant>=1);
   if(hasStock2){
    const f2Seed=await advanceSeedN(q.report.rows[firstIdx].examSeed,2,q.basis);
    const f2=failureInput(q,firstIdx,2,f2Seed);
    const fail2Rep=await rpc('timeline',{basis:f2.basis,points:f2.points,end:q.end,unlimited:q.unlimited,...advReq});
    const sc2=fail2Rep.score+f2.earnedScore;
    worstScore=Math.min(worstScore,sc2);
    fail2Text=sc2+' 分（较全通 '+(sc2-passScore>=0?'+':'')+(sc2-passScore)+'）';
   }
  }

  const allPassPct=(Math.pow(pPass,examIndices.length)*100).toFixed(1);
  const evRound=Math.round(evScore);
  const netEv=evRound-zeroScore;
  const bufSeals=recommendedBufferSeals(examIndices.length,pPass,0.9);
  const kpi='<div class="vizKpiGrid riskKpiGrid">'+
   '<div class="vizKpi"><small>一次全通率</small><b>'+allPassPct+'%</b></div>'+
   '<div class="vizKpi"><small>联合期望分 EV</small><b>'+evRound+'</b></div>'+
   '<div class="vizKpi"><small>期望总证耗</small><b>'+evSeals.toFixed(1)+' 张</b></div>'+
   '<div class="vizKpi"><small>建议缓冲证(90%)</small><b>+'+bufSeals+' 张</b></div>'+
  '</div>';

  const branchRows=branches.map(b=>'<tr><th>'+txt(b.label)+'</th><td>'+(b.prob*100).toFixed(1)+'%</td><td>'+b.score+'</td><td>'+b.seals+'</td></tr>').join('');
  const rowsHtml=q.report.rows.map((row,i)=>{
   if(row.threshold==null)return '';
   const ok=rate>=row.threshold;
   return '<div class="row"><div class="grow"><b>Lv.'+(q.basis.level+i)+' · '+txt(catalog.jobs[row.config.job].name)+'</b><small>最低门槛 '+row.threshold+'% · 实机 '+rate+'%</small></div><em>'+(ok?'✓ 达门槛':'⚠ 低于门槛')+'</em></div>';
  }).join('');
  out.innerHTML=kpi+
   '<table class="returns spCompareTable"><thead><tr><th>联合分支情景</th><th>概率</th><th>预计分</th><th>证耗</th></tr></thead><tbody>'+
   '<tr><th>0 考稳健路线（对照）</th><td>100%</td><td>'+zeroScore+'</td><td>0</td></tr>'+
   '<tr><th>前 '+M+' 场全部一次通过</th><td>'+(Math.pow(pPass,M)*100).toFixed(1)+'%</td><td>'+passScore+'</td><td>'+q.report.exams+'</td></tr>'+
   branchRows+
   '<tr><th>首考连败 2 次（最坏保底 '+worstScore+'）</th><td colspan="3">'+fail2Text+'</td></tr>'+
   '<tr><th>联合期望得分（'+rate+'% 合格）</th><td>100%</td><td><b>'+evRound+'</b><small>'+(netEv>=0?'+':'')+netEv+'</small></td><td><b>'+evSeals.toFixed(1)+'</b></td></tr>'+
   '</tbody></table>'+rowsHtml;
 }catch(e){out.innerHTML='<p class="note">'+txt(e.message)+'</p>'}
}
async function advanceSeedN(seed,n,basis){
 if(n<=0)return seed;
 const rep=await rpc('plan',{seed,rates:basis.current.rates,floor:basis.floor,levels:n,tickets:0,weights:basis.weights});
 return rep.route.steps[n-1].next;
}

function timelineReference(report,basis){
 const stats=basis.limits?.stats;
 return {level:basis.level,panel:!!stats,weights:basis.weights.slice(),final:report.gains.map((g,i)=>g+(stats?.[i]||0))}
}
function timelineDiff(old,now){
 if(!old)return '';
 if(old.panel!==now.panel||!old.panel&&old.level!==now.level)
  return '<p class="note">原计划与当前缺少同口径的面板。请登记实际面板并重新保存节点。</p>';
 const delta=now.final.map((v,i)=>v-old.final[i]),signed=v=>v>0?'+'+v:String(v);
 const weighted=delta.reduce((sum,d,i)=>sum+d*old.weights[i],0);
 return '<section class="card tlDiff"><div class="line"><h2>与原计划相比</h2><span class="badge">加权差 '+signed(weighted)+'</span></div>'+
 '<small>'+(old.panel?'目标等级预计属性':'同一起始等级的预计涨点')+' · 按原权重比较</small><div class="grid stats">'+
 names.map((n,i)=>'<div><small>'+n+'　'+signed(delta[i])+'</small><b>'+old.final[i]+' → '+now.final[i]+'</b></div>').join('')+'</div></section>'
}
// Replay the prefix in a private copy. Each failed exam advances the seed, not the level.
function failureInput(q,index,failCount=1,seedAfterFails=null){
 const basis=clone(q.basis),k=basis.kit,rows=q.report.rows;
 const stock=[...(basis.limits?.stock||[0,0,0,0]),k.elephant];
 const confirmed=new Set(k.confirmed||[]);
 const earned=zero();
 let earnedScore=0,examsBefore=0;
 for(let i=0;i<=index;i++){
  const row=rows[i],point=q.points.find(m=>m.level===basis.level+i);
  if(point){
   k.stage=point.stage;k.fame=point.fame;
   point.supply.forEach((n,t)=>stock[t]+=n);
   point.jobs.forEach(code=>confirmed.add(catalog.jobs.findIndex(j=>j.code===code)))
  }
  if(row.extraExams>0){
   const et=row.extraTier??q.extraExamTier??0;
   basis.tickets=Math.max(0,basis.tickets-row.extraExams);
   if(!q.unlimited&&et<=4)stock[et]=Math.max(0,stock[et]-row.extraExams);
   examsBefore+=row.extraExams;
  }
  if(row.threshold!=null){
   const j=row.config.job,tier=catalog.jobs[j].certificate;
   const cost=i===index?failCount:1;
   basis.tickets=Math.max(0,basis.tickets-cost);
   if(!q.unlimited&&tier<=4)stock[tier]=Math.max(0,stock[tier]-cost);
   if(i<index){
    examsBefore+=1;
    if(!k.jobs.includes(j))k.jobs.push(j);
   }
  }
  if(i<index){
   basis.current=row.config;
   row.step.gains.forEach((n,t)=>{earned[t]+=n;earnedScore+=n*basis.weights[t]})
  }
 }
 basis.level+=index;basis.seed=seedAfterFails??rows[index].step.seed;
 k.confirmed=[...confirmed];k.elephant=Math.min(999,stock[4]);
 basis.limits??={tier:0};
 basis.limits.stock=stock.slice(0,4).map(n=>Math.min(999,n));
 if(basis.limits.stats)basis.limits.stats=basis.limits.stats.map((v,i)=>v+earned[i]);
 return {basis,points:q.points.filter(m=>m.level>basis.level),earned,earnedScore,examsBefore}
}
async function previewFailure(index,failCount=1){
 const q=tlSession;
 if(!q||q.owner!==s||q.report.rows[index]?.threshold==null)return;
 const tabs='<div class="segments failTabs" role="group" aria-label="连续失败次数">'+[1,2,3].map(n=>'<button type="button" data-fail-n="'+n+'" aria-pressed="'+(n===failCount)+'" onclick="previewFailure('+index+','+n+')">连续失败 '+n+' 次</button>').join('')+'</div>';
 openP9Modal('考试失败预案',tabs+'<div id="tlFailure">正在重新计算剩余路线…</div>');
 const box=el('tlFailure');
 try{
  const f1Check=failureInput(q,index,1);
  const job=catalog.jobs[q.report.rows[index].config.job];
  const tier=job.certificate;
  if(!q.unlimited&&failCount>1){
   const prevStock=tier<=3?f1Check.basis.limits.stock[tier]:tier===4?f1Check.basis.kit.elephant:999;
   if(f1Check.basis.tickets<failCount-1||prevStock<failCount-1){
    box.innerHTML='<p class="note">当前预算或'+txt(tier<=4?tlTiers[tier]+'证':'资源')+'不足以支撑连续失败 '+failCount+' 次（第 1 次失败后仅剩预算 '+f1Check.basis.tickets+' 次'+(tier<=4?'、'+tlTiers[tier]+'证 '+prevStock+' 张':'')+'）。</p>';
    return;
   }
  }
  const seedAfter=failCount===1?q.report.rows[index].step.seed:await advanceSeedN(q.report.rows[index].examSeed,failCount,q.basis);
  const {basis,points,earned}=failureInput(q,index,failCount,seedAfter);
  const alt=await rpc('timeline',{basis,points,end:q.end,unlimited:q.unlimited,
   targets:q.targets||null,hard:q.hard||null,allowExtraExam:!!q.allowExtraExam,extraExamTier:q.extraExamTier||0});
  if(q!==tlSession||q.owner!==s||el('tlFailure')!==box)return;
  const reference=timelineReference(alt,basis);
  if(!reference.panel)reference.final=reference.final.map((v,i)=>v+earned[i]);
  reference.level=q.reference.level;
  box.innerHTML='<p class="note">假设 Lv.'+basis.level+' 报考'+txt(job.name)+'连续未通过 '+failCount+' 次，种子推进至 '+basis.seed+
   '，未取得资格。'+(q.unlimited?'不限证书。':('剩余预算 '+basis.tickets+' 次。'))+'仅预览，不扣实际库存。</p>'+
   timelineDiff(q.reference,reference)+timelineResult(alt,basis,true)
 }catch(e){box.textContent=e.message}
}
async function resumeTimeline(reason){
 if(!s.timeline||s.goal||s.seed==null||!s.kit?.stage||s.timeline.end<=lv())return false;
 go(11);
 if(tab!==11||!el('tlRun'))return false;
 await runTimeline(false,reason);
 return true
}
