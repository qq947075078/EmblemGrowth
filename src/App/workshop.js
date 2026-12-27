'use strict';
// P25: Unified Growth Planning Workbench, Guided Wizard (Quick / Advanced),
// Collapsible Route Timeline, Offline SVG 9-Stat Radar Visualization, and Multi-Plan Comparator.
// Strictly read-only for planning/comparison; never mutates actual seed, stock, history, or shared ledger.

let wsState=null, wsOriginalDraft=null;

const wsBuildPresets=[
 {id:'auto',name:'按职业推荐',desc:'依当前成长率自动配权',weights:null},
 {id:'phys',name:'物理输出',desc:'优先力量、速度、技巧',weights:[3,9,0,8,6,4,2,2,1]},
 {id:'mag',name:'魔法输出',desc:'优先魔力、速度、魔防',weights:[3,0,9,8,6,2,4,2,1]},
 {id:'tank',name:'前排生存',desc:'优先 HP、防守、魔防',weights:[8,4,2,3,2,9,8,2,2]},
 {id:'bal',name:'均衡成长',desc:'九维均衡提升',weights:[5,5,5,5,5,5,5,5,5]}
];

const wsGoalKinds=[
 {id:'weighted',name:'智能加权规划',desc:'综合职业切换与考试预算求最高分'},
 {id:'staged',name:'分阶段长线规划',desc:'含未来篇章、名声、补给与新职业节点'},
 {id:'target',name:'指定属性达标',desc:'设定毕业面板目标与必达硬条件'},
 {id:'unlimited',name:'∞ 无限制极限试算',desc:'不限证书探索理论极限与帕累托路线'},
 {id:'condition',name:'条件凹点',desc:'单级/分段指定必涨属性与最低涨项'},
 {id:'manual',name:'手动逐级推演',desc:'查看原始逐级表并手动插考换职'}
];

const wsWizardSteps=[
 '选角','种子','目标','篇章','预算','节点','路线','纠偏'
];

function wsRouteContext(){
 return JSON.stringify([current(s),liveFloor(),atlasKit(draftKit()),effectiveLimits(s),s.spare,s.goal])
}
function wsInit(){
 const maxLv=Math.max(1,99-lv());
 const k=draftKit();
 const hasTimeline=!!(s.timeline?.points?.length);
 const defaultEnd=s.timeline?.end>lv()?s.timeline.end:Math.min(99,lv()+Math.min(maxLv,hasTimeline?20:Math.max(5,s.levels||5)));
 if(!wsState||wsState.profileId!==s.id||wsState.seed!==s.seed||wsState.startLevel!==lv()){
  wsState={
   profileId:s.id,
   seed:s.seed,
   startLevel:lv(),
   advanced:false,
   step:0,
   goalKind:hasTimeline&&k.stage?'staged':'weighted',
   preset:'auto',
   endLevel:defaultEnd,
   tickets:s.tickets,
   unlimited:!!s.timeline?.unlimited,
   swapMode:effectiveSwapMode(s)==='none'&&k.jobs.length>1?'kit':effectiveSwapMode(s),
   swaps:effectiveSwapMode(s)==='none'?3:(s.swaps??3),
   scope:'all',
   weights:s.weights.slice(),
   targets:s.limits?.stats?s.limits.stats.map((v,i)=>Math.min(s.limits.caps[i],v+Math.ceil((defaultEnd-lv())*0.45))):zero(),
   hard:[],
   stagedTargets:s.timeline?.targets?s.timeline.targets.slice():zero(),
   stagedHard:s.timeline?.hard?s.timeline.hard.slice():[],
   allowExtraExam:!!s.timeline?.allowExtraExam,
   extraExamTier:s.timeline?.extraExamTier??0,
   points:clone(s.timeline?.points||[]).filter(m=>m.level>lv()),
   result:null,
   compareIds:[],
   collapsed:true,
   activePlanId:null,
   running:false
  };
 }
 if(wsState.result&&wsState.context!==wsRouteContext())invalidateWorkshop();
 const limitEnd=Math.min(99,Math.max(lv()+1,wsState.endLevel));
 wsState.endLevel=lv()<99?limitEnd:99;
 wsState.points=(wsState.points||[]).filter(m=>m.level>lv()&&m.level<wsState.endLevel);
 return wsState;
}

function invalidateWorkshop(){
 if(!wsState)return;
 if(wsState.running)cancelWorkshop();
 wsState.result=null;
 wsState.routes=null;
 if(el('wsOutput'))el('wsOutput').innerHTML='';
 if(el('wsStatus'))el('wsStatus').textContent='';
}

function setWsMode(adv){
 const w=wsInit();
 w.advanced=!!adv;
 render();
}

function setWsStep(idx){
 if(wsState?.running)return toast('请等待计算完成或取消本次计算');
 try{wsReadForm()}catch(e){return toast(e.message)}
 const w=wsInit();
 w.step=Math.max(0,Math.min(wsWizardSteps.length-1,idx));
 render();
}

function setWsGoal(kind){
 const w=wsInit();
 if(kind==='condition'){go(6);return}
 if(kind==='manual'){go(9);return}
 w.goalKind=kind;
 w.result=null;
 render();
}

function applyWsPreset(id){
 const w=wsInit();
 w.preset=id;
 const p=wsBuildPresets.find(x=>x.id===id);
 if(p?.weights){
  w.weights=p.weights.slice();
 }else{
  const c=current(s);
  const mode=c.rates[5]>=55&&c.rates[0]>=60?3:c.rates[1]>c.rates[2]+5?1:c.rates[2]>c.rates[1]+5?2:4;
  w.weights=wsBuildPresets[mode].weights.slice();
 }
 if(s.limits?.stats&&s.limits?.caps){
  w.weights=w.weights.map((v,i)=>s.limits.stats[i]>=s.limits.caps[i]?0:v);
  if(!w.weights.some(Boolean))w.weights=wsBuildPresets[4].weights.slice();
 }
 w.result=null;
 render();
}

function wsReadForm(){
 const w=wsInit();
 if(el('wsEnd'))w.endLevel=Math.max(lv()+1,Math.min(99,number('wsEnd')));
 if(el('wsTickets'))w.tickets=Math.max(0,Math.min(40,number('wsTickets')));
 if(el('wsBudgetMode'))w.unlimited=!!+el('wsBudgetMode').value;
 if(el('wsSwapMode'))w.swapMode=el('wsSwapMode').value;
 if(el('wsSwaps'))w.swaps=Math.max(0,Math.min(20,number('wsSwaps')));
 if(el('wsScope'))w.scope=el('wsScope').value;
 if(el('wsExtraExam'))w.allowExtraExam=!!el('wsExtraExam').checked;
 if(el('wsExtraTier'))w.extraExamTier=+el('wsExtraTier').value;
 for(let i=0;i<9;i++){
  if(el('wsW'+i))w.weights[i]=Math.max(0,Math.min(100,number('wsW'+i)));
  if(el('wsT'+i))w.targets[i]=el('wsT'+i).value===''?0:Math.max(0,Math.min(999,number('wsT'+i)));
  if(el('wsHard'+i)){
   const on=el('wsHard'+i).checked;
   w.hard=on?[...new Set([...w.hard,i])]:w.hard.filter(x=>x!==i);
  }
  if(el('wsStT'+i))w.stagedTargets[i]=el('wsStT'+i).value===''?0:Math.max(0,Math.min(999,number('wsStT'+i)));
  if(el('wsStHard'+i)){
   const on=el('wsStHard'+i).checked;
   w.stagedHard=on?[...new Set([...w.stagedHard,i])]:w.stagedHard.filter(x=>x!==i);
  }
 }
 const pointEls=document.querySelectorAll('#wsPoints .wsPoint');
 if(pointEls.length){
  w.points=Array.from(pointEls,(box,i)=>({
   level:number('wsPtLv'+i),
   fame:number('wsPtFame'+i),
   stage:+el('wsPtStage'+i).value,
   supply:tlTiers.map((_,n)=>el('wsPtSup'+i+'_'+n)?number('wsPtSup'+i+'_'+n):(w.points[i]?.supply?.[n]||0)),
   jobs:Array.from(box.querySelectorAll('[data-wsjob]:checked'),x=>catalog.jobs[+x.dataset.wsjob].code)
  }));
 }
 return w;
}

function addWsPoint(){
 const w=wsInit();
 try{wsReadForm()}catch{}
 const last=w.points.at(-1)||{level:lv(),stage:Math.max(1,draftKit().stage||1),fame:draftKit().fame||0};
 if(w.points.length>=12||last.level+1>=w.endLevel)return toast('最多 12 个节点，且节点等级须低于目标等级');
 w.points.push({level:Math.min(last.level+5,w.endLevel-1),stage:Math.max(1,last.stage),fame:last.fame,jobs:[],supply:[0,0,0,0,0]});
 w.result=null;
 render();
}

function removeWsPoint(i){
 const w=wsInit();
 try{wsReadForm()}catch{}
 w.points.splice(i,1);
 w.result=null;
 render();
}

function wsToggleCollapse(){
 const w=wsInit();
 w.collapsed=!w.collapsed;
 document.querySelectorAll('#wsOutput .tlGroup, #tlResult .tlGroup').forEach(d=>d.open=!w.collapsed);
 const btn=el('wsCollapseBtn');
 if(btn)btn.textContent=w.collapsed?'展开全部逐级明细':'折叠同职业连续段';
}

// ---------- P25-04: Pure Offline SVG 9-Stat Radar Chart & Graduation Analytics ----------

function renderStatRadarSvg(series,caps=null){
 // series: [{label, values:[9], color, fill, dash}]
 const cx=150, cy=142, R=94;
 const maxVals=zero();
 for(const sr of series)for(let i=0;i<9;i++)maxVals[i]=Math.max(maxVals[i],sr.values[i]||0);
 const globalMax=Math.max(10,...maxVals);
 const axisMax=i=>caps&&caps[i]>0&&caps[i]<=120?Math.max(caps[i],maxVals[i],10):Math.max(globalMax,10);
 const pt=(i,frac)=>{
  const ang=-Math.PI/2+(i*2*Math.PI)/9;
  return [cx+R*frac*Math.cos(ang),cy+R*frac*Math.sin(ang)];
 };
 const polyStr=vals=>vals.map((v,i)=>{
  const frac=Math.max(0.06,Math.min(1,(v||0)/axisMax(i)));
  const [x,y]=pt(i,frac);
  return x.toFixed(1)+','+y.toFixed(1);
 }).join(' ');
 const rings=[0.25,0.5,0.75,1].map(f=>{
  const pts=Array.from({length:9},(_,i)=>pt(i,f).map(n=>n.toFixed(1)).join(',')).join(' ');
  return '<polygon points="'+pts+'" class="radarGrid"/>';
 }).join('');
 const spokes=Array.from({length:9},(_,i)=>{
  const [x,y]=pt(i,1);
  return '<line x1="'+cx+'" y1="'+cy+'" x2="'+x.toFixed(1)+'" y2="'+y.toFixed(1)+'" class="radarAxis"/>';
 }).join('');
 const labels=names.map((n,i)=>{
  const [x,y]=pt(i,1.22);
  const anchor=Math.abs(x-cx)<10?'middle':x>cx?'start':'end';
  const main=series.at(-1)?.values?.[i]??0;
  const hitCap=caps&&caps[i]>0&&main>=caps[i];
  return '<text x="'+x.toFixed(1)+'" y="'+(y+4).toFixed(1)+'" text-anchor="'+anchor+'" class="radarLabel'+(hitCap?' radarCap':'')+'">'+txt(n)+(hitCap?'★':'')+'</text>';
 }).join('');
 const shapes=series.map(sr=>{
  const dots=sr.values.map((v,i)=>{
   const frac=Math.max(0.06,Math.min(1,(v||0)/axisMax(i)));
   const [x,y]=pt(i,frac);
   const hitCap=caps&&caps[i]>0&&v>=caps[i];
   return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(hitCap?4.2:2.8)+'" fill="'+(hitCap?'#d49436':sr.color)+'" stroke="#fff" stroke-width="1"/>';
  }).join('');
  return '<polygon points="'+polyStr(sr.values)+'" fill="'+sr.fill+'" stroke="'+sr.color+'" stroke-width="2"'+(sr.dash?' stroke-dasharray="'+sr.dash+'"':'')+'/>'+dots;
 }).join('');
 const legend=series.map(sr=>'<span class="radarLegItem"><i style="background:'+sr.color+'"></i>'+txt(sr.label)+'</span>').join('');
 return '<div class="radarWrap"><svg class="radarSvg" viewBox="0 0 300 286" role="img" aria-label="九维毕业属性雷达图">'+
  rings+spokes+shapes+labels+'</svg><div class="radarLegend">'+legend+'</div></div>';
}

function renderGraduationViz(data){
 // data: {startLevel, endLevel, startPanel, totalGains, endPanel, caps, targets, hard, score, baselineScore, exams, changes, limited, compareSeries, title}
 const hasPanel=!!data.startPanel;
 const startVals=data.startPanel||zero();
 const endVals=data.endPanel||startVals.map((v,i)=>v+(data.totalGains[i]||0));
 const series=[];
 if(hasPanel)series.push({label:'当前 Lv.'+data.startLevel,values:startVals,color:'#7b948c',fill:'rgba(123,148,140,0.16)',dash:'4 3'});
 series.push({label:'预计毕业 Lv.'+data.endLevel,values:endVals,color:'#136955',fill:'rgba(19,105,85,0.28)'});
 if(data.compareSeries)series.push(data.compareSeries);
 const totalPts=total(data.totalGains);
 const netGain=data.baselineScore!=null?data.score-data.baselineScore:null;
 const roi=data.exams>0&&netGain!=null?(netGain/data.exams).toFixed(1):null;
 const capHits=data.caps?names.filter((_,i)=>hasPanel&&endVals[i]>=data.caps[i]):[];
 const gaps=data.targets?names.map((n,i)=>{
  const t=data.targets[i]||0;
  if(!t)return null;
  const g=Math.max(0,t-endVals[i]);
  return {name:n,target:t,val:endVals[i],gap:g,hard:!!data.hard?.includes(i)};
 }).filter(Boolean):[];
 const totalGap=gaps.reduce((a,b)=>a+b.gap,0);
 const rows=names.map((n,i)=>{
  const st=startVals[i],ed=endVals[i],gn=data.totalGains[i]||0,cap=data.caps?.[i]||null;
  const hit=!!(hasPanel&&cap&&ed>=cap);
  const pct=cap?Math.min(100,Math.round(ed*100/cap)):Math.min(100,Math.round(gn*100/Math.max(1,(data.endLevel-data.startLevel)*1.2)));
  const tgt=data.targets?.[i]||0;
  const gap=tgt?Math.max(0,tgt-ed):0;
  return '<div class="vizStatRow'+(hit?' vizCap':'')+'">'+
   '<div class="vizStatHead"><b>'+n+(hit?' <i class="capLabel">封顶</i>':'')+'</b><span>'+(hasPanel?st+' → <b>'+ed+'</b>':'<b>+'+gn+'</b>')+(hasPanel&&gn?' <em class="vizDelta">+'+gn+'</em>':'')+'</span></div>'+
   '<div class="vizBar"><i style="width:'+pct+'%"></i></div>'+
   (tgt?'<small class="vizGap'+(gap?' miss':' ok')+'">目标 '+tgt+(gap?' · 缺 '+gap:' · ✓ 达标')+'</small>':cap&&hasPanel?'<small>上限 '+cap+'</small>':'')+
  '</div>';
 }).join('');
 return '<section class="card vizCard" id="wsVizCard"><div class="line"><h2>'+(txt(data.title||'毕业属性与收益分析'))+'</h2><span class="badge">Lv.'+data.startLevel+' → '+data.endLevel+'</span></div>'+
  '<div class="vizKpiGrid">'+
   '<div class="vizKpi"><small>总涨点</small><b>+'+totalPts+'</b></div>'+
   '<div class="vizKpi"><small>加权得分</small><b>'+data.score+'</b></div>'+
   '<div class="vizKpi"><small>考试 / 换装</small><b>'+data.exams+' / '+data.changes+'</b></div>'+
   '<div class="vizKpi"><small>'+(roi!=null?'单考净增分':'状态')+'</small><b>'+(roi!=null?'+'+roi:(data.limited?'近似':'精确'))+'</b></div>'+
  '</div>'+
  (capHits.length?'<div class="vizAlert capAlert">★ 预计封顶属性：'+txt(capHits.join('、'))+'（溢出涨点已自动裁剪）</div>':'')+
  (gaps.length?'<div class="vizAlert '+(totalGap?'gapAlert':'okAlert')+'">'+(totalGap?'⚠ 属性目标缺口合计 '+totalGap+' 点：'+gaps.filter(x=>x.gap).map(x=>(x.hard?'◆':'')+x.name+' 差 '+x.gap).join('、'):'✓ 已满足全部 '+gaps.length+' 项毕业属性目标')+'</div>':'')+
  '<div class="vizSplit">'+renderStatRadarSvg(series,hasPanel?data.caps:null)+'<div class="vizStatsList">'+rows+'</div></div>'+
  (!hasPanel?'<p class="hint" style="margin-top:8px">当前未录入起始面板，雷达图与柱条展示本段累计涨点；录入面板后将显示真实毕业数值与封顶提示。</p>':'')+
 '</section>';
}

// ---------- P25-03: Collapsible Route Timeline Renderer ----------

function buildTimelineRuns(rows,startLevel,initialCfg,phasesMap,initialStock,unlimited){
 // Groups consecutive same-(job,animal,bond) levels while breaking on phase transitions or exams.
 const stock=(initialStock||[0,0,0,0,0]).slice();
 const runs=[];
 let prev=initialCfg, curRun=null;
 rows.forEach((row,i)=>{
  const level=startLevel+i;
  const c=row.config;
  const phase=phasesMap?.get(level)||null;
  if(phase?.supply)for(let t=0;t<5;t++)stock[t]+=phase.supply[t];
  const jobChanged=prev.job!==c.job;
  const mountChanged=prev.animal!==c.animal||(c.animal&&prev.bond!==c.bond);
  const extraCount=row.extraExams||0;
  const qualCount=row.threshold!=null?1:0;
  const examCount=qualCount+extraCount;
  const tier=catalog.jobs[c.job].certificate;
  const spent=[];
  function consume(t,n){
   if(!n||unlimited||!initialStock||t==null||t<0||t>=stock.length)return;
   stock[t]=Math.max(0,stock[t]-n);
   if(!spent.includes(t))spent.push(t)
  }
  consume(row.extraTier,extraCount);
  consume(tier,qualCount);
  const shouldBreak=!curRun||phase||jobChanged||mountChanged||examCount>0;
  if(shouldBreak){
   curRun={
    startIdx:i,
    startLevel:level,
    endLevel:level+1,
    config:c,
    jobChanged,
    mountChanged,
    examCount,
    extraCount,
    threshold:row.threshold??null,
    examSeed:row.examSeed??null,
    phase,
    spent,
    stockAfter:stock.slice(),
    gainsSum:zero(),
    items:[]
   };
   runs.push(curRun);
  }else{
   curRun.endLevel=level+1;
  }
  const gains=row.step?.gains||row.gains||zero();
  for(let k=0;k<9;k++)curRun.gainsSum[k]+=gains[k];
  curRun.items.push({index:i,level,config:c,gains,seed:row.step?.seed??row.seed,threshold:row.threshold??null,
   examSeed:row.examSeed??null,jobChanged,mountChanged,examCount,extraCount,extraTier:row.extraTier??null,skips:row.skips||[],phase});
  prev=c;
 });
 return runs;
}

// An unnamed exam moves the seed. Only a qualification threshold identifies
// the job being taken, even when both operations precede the same level.
function workshopActions(row,jobChanged,mountChanged,showLevelJob=true){
 const actions=[],cfg=row.config,skips=row.extraCount??row.extraExams??0;
 if(skips)actions.push('考试跳点 '+skips+' 次');
 if(row.threshold!=null)actions.push('考取 '+catalog.jobs[cfg.job].name+'（合格率 ≥ '+row.threshold+'%）');
 else if(jobChanged||mountChanged||showLevelJob||skips)actions.push((jobChanged?'转职至 ':mountChanged?'换坐骑至 ':'保持 ')+description(cfg));
 return actions.join(' → ')
}
function workshopMilestones(r){
 let prev=current(s);
 const nodes=[];
 r.rows.forEach((row,i)=>{
  const c=row.config;
  const jobChanged=prev.job!==c.job,mountChanged=prev.animal!==c.animal||(c.animal&&prev.bond!==c.bond);
  const label=workshopActions(row,jobChanged,mountChanged,false);
  if(label)nodes.push('Lv.'+(r.startLevel+i)+' '+label);
  prev=c
 });
 return nodes
}
function renderGroupedTimelineHtml(rows,opts){
 // opts: {startLevel, currentCfg, phasesMap, initialStock, unlimited, startPanel, caps, allowFailPreview, idPrefix, collapsedDefault}
 const hasPanel=!!opts.startPanel;
 const running=hasPanel?opts.startPanel.slice():zero();
 const runs=buildTimelineRuns(rows,opts.startLevel,opts.currentCfg,opts.phasesMap,opts.initialStock,opts.unlimited);
 const idPre=opts.idPrefix||'tlRow';
 const firstNext=runs[0];
 const nextHero=firstNext?'<div class="tlNextBanner"><div class="line"><span class="eyebrow">▶ 当前位置 · Lv.'+opts.startLevel+'</span><span class="badge">'+(firstNext.examCount?'先考试再升级':'直接升级')+'</span></div>'+
  '<b>'+txt(workshopActions(firstNext,firstNext.jobChanged,firstNext.mountChanged))+' → 升至 Lv.'+(opts.startLevel+1)+'</b>'+
  '<small>本段持续 '+(firstNext.endLevel-firstNext.startLevel)+' 级 · 预计涨点 +'+total(firstNext.gainsSum)+(!opts.unlimited&&opts.initialStock?' · 剩余库存 '+firstNext.stockAfter.slice(0,4).join('/')+' (象'+firstNext.stockAfter[4]+')':'')+'</small></div>':'';

 const htmlRuns=runs.map((run,rIdx)=>{
  const span=run.endLevel-run.startLevel;
  const phaseHtml=run.phase?'<div class="tlPhase"><b>Lv.'+run.startLevel+' · '+txt(stages[run.phase.stage])+'</b><small>名声 '+run.phase.fame+' · '+(run.phase.floor?'保底两项':'无保底')+' · '+run.phase.jobs.length+' 种候选职业</small>'+
   (run.phase.supply?.some(Boolean)?'<small>预计补给 · '+run.phase.supply.map((n,t)=>n?tlTiers[t]+'证 × '+n:'').filter(Boolean).join('、')+'</small>':'')+
   (run.phase.blocked?.length?'<small>条件不符，未加入：'+run.phase.blocked.map(id=>txt(catalog.jobs.find(j=>j.code===id).name)).join('、')+'</small>':'')+'</div>':'';
  const tags=[
   rIdx===0?'<span class="tlTag cur">当前段</span>':'',
   run.extraCount?'<span class="tlTag exam">跳点 '+run.extraCount+' 次</span>':'',
   run.threshold!=null?'<span class="tlTag exam">考证 · ≥'+run.threshold+'%</span>':'',
   run.jobChanged?'<span class="tlTag swap">转职</span>':'',
   run.mountChanged&&!run.jobChanged?'<span class="tlTag mount">换坐骑</span>':'',
   ...run.spent.map(t=>'<span class="tlTag stock">'+tierLabels[t]+' · 余'+run.stockAfter[t]+'</span>')
  ].filter(Boolean).join('');
  const topStats=run.gainsSum.map((v,k)=>({n:names[k],v})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v).slice(0,4).map(x=>x.n+'+'+x.v).join(' ');
  const detailRows=run.items.map(it=>{
   for(let k=0;k<9;k++){
    running[k]+=it.gains[k];
    if(hasPanel&&opts.caps)running[k]=Math.min(opts.caps[k],running[k]);
   }
   const failBtn=opts.allowFailPreview&&it.threshold!=null?'<button class="secondary cta" data-fail="'+it.index+'" onclick="previewFailure('+it.index+')">若未通过，查看备选路线</button>':'';
   const extraNote=it.extraCount?'<div class="note">考试跳点 '+it.extraCount+' 次'+
    (it.extraTier!=null&&!opts.unlimited&&opts.initialStock?' · '+tierLabels[it.extraTier]+' ×'+it.extraCount:'')+
    it.skips.map((e,i)=>'<small>第 '+(i+1)+' 次 · 通过门槛 '+e.pass+'% · 考前种子 '+e.seed+'</small>').join('')+'</div>':'';
   return '<div class="freeStep tlStep" id="'+idPre+it.level+'">'+
    extraNote+
    (it.threshold!=null?'<div class="note">考取 '+txt(catalog.jobs[it.config.job].name)+' · '+txt(catalog.jobs[it.config.job].tier)+'<br>合格率至少 '+it.threshold+'% · 考前种子 '+it.examSeed+failBtn+'</div>':'')+
    '<div class="line"><b>Lv.'+it.level+' → '+(it.level+1)+'</b><span class="lvGainPill">+'+total(it.gains)+' 点 · '+it.gains.filter(v=>v>0).length+' 项</span></div>'+
    '<p>'+(it.jobChanged?'转职至 ':it.mountChanged?'换坐骑至 ':'保持 ')+txt(description(it.config))+'</p>'+
    statMatrixHtml(it.gains,running.slice(),hasPanel?opts.caps:null,!hasPanel)+
    (it.seed!=null?'<small>升级种子 '+it.seed+'</small>':'')+'</div>';
  }).join('');
  const openByDefault=!opts.collapsedDefault||span===1||run.examCount>0||rIdx===0;
  return phaseHtml+'<details class="tlGroup'+(rIdx===0?' tlGroupCur':'')+'"'+(openByDefault?' open':'')+'>'+
   '<summary class="tlGroupHead">'+
    '<div class="tlGroupTop"><span class="lvPill">Lv.'+run.startLevel+' → '+run.endLevel+'</span><b>'+txt(description(run.config))+'</b><span class="slotChip">持续 '+span+' 级</span></div>'+
    '<div class="tlGroupTags">'+tags+'</div>'+
    '<div class="tlGroupSub"><span>+'+total(run.gainsSum)+' 点'+(topStats?' · '+topStats:'')+'</span><span class="tlExpandHint">点击展开逐级 ▾</span></div>'+
   '</summary>'+
   '<div class="tlGroupBody">'+detailRows+'</div></details>';
 }).join('');

 return nextHero+'<div class="line" style="margin:8px 0"><small class="muted">共 '+runs.length+' 段 · '+rows.length+' 级</small><button type="button" class="text" id="wsCollapseBtn" onclick="wsToggleCollapse()">'+(opts.collapsedDefault?'展开全部逐级明细':'折叠同职业连续段')+'</button></div>'+htmlRuns;
}

function jumpToTimelineLevel(level,prefix='tlRow'){
 const row=el(prefix+level);
 if(!row)return;
 const grp=row.closest('details.tlGroup');
 if(grp)grp.open=true;
 row.scrollIntoView({block:'center'});
}

// ---------- P25-05: Multi-Plan Storage, Naming, Duplicating, Deleting, Switching, Restoring & Comparing ----------

function savedPlansOf(profile=s){
 return Array.isArray(profile?.savedPlans)?profile.savedPlans:[];
}

function buildPlanRecord(name,w,res){
 const jobNames=[];
 for(const r of res.rows){
  const n=catalog.jobs[r.config.job].name;
  if(jobNames.at(-1)!==n)jobNames.push(n);
 }
 return {
  id:uid('sp'),
  name:String(name||'未命名方案').trim().slice(0,40),
  mode:res.mode,
  routeKind:res.routeKind,
  createdAt:nowText(),
  startLevel:res.startLevel,
  endLevel:res.endLevel,
  seed:res.seed,
  weights:w.weights.slice(),
  targets:res.mode==='training'?w.targets.slice():null,
  hard:res.mode==='training'?w.hard.slice():null,
  unlimited:!!res.unlimited,
  tickets:w.tickets,
  swapMode:w.swapMode,
  swaps:w.swaps,
  scope:w.scope,
  points:res.mode==='timeline'?clone(w.points||[]):null,
  summary:{
   score:res.score,
   totalGains:res.totalGains.slice(),
   startPanel:res.startPanel?res.startPanel.slice():null,
   endPanel:res.endPanel.slice(),
   caps:res.caps?res.caps.slice():null,
   exams:res.exams,
   changes:res.changes,
   baselineScore:res.baselineScore??null,
   limited:!!res.limited,
   jobSummary:jobNames.slice(0,5).join(' → ').slice(0,160)
  }
 };
}

function openSavePlanModal(){
 const w=wsInit();
 if(!w.result)return toast('请先生成一条培养路线');
 const count=savedPlansOf().length;
 if(count>=12)return toast('每个角色最多保存 12 套培养方案，请先删除不需要的方案');
 const modeTitle=wsRouteName(w.result);
 const defName=(modeTitle+' Lv.'+w.result.endLevel+' · '+(w.result.exams?w.result.exams+'考':'零考')).slice(0,24);
 openP9Modal('保存培养方案',
  '<p class="hint">仅保存试算参数与毕业属性摘要，不会修改角色实际等级、种子、资格、共享库存或历史记录。</p>'+
  '<label>方案名称<input id="spNameInput" maxlength="40" value="'+txt(defName)+'"></label>'+
  '<div id="spModalErr" class="hint" style="color:var(--brass)"></div>'+
  '<button class="primary cta" id="spConfirmSave">保存方案</button>');
 el('spConfirmSave').onclick=async()=>{
  const name=el('spNameInput').value.trim();
  if(!name)return el('spModalErr').textContent='请输入方案名称';
  const rec=buildPlanRecord(name,w,w.result);
  closeP9Modal();
  const ok=await commitAction({...s,savedPlans:[...savedPlansOf(),rec]},'保存培养方案前',false);
  if(ok){w.activePlanId=rec.id;toast('已保存方案「'+name+'」');render()}
 };
}

function renameSavedPlan(planId){
 const list=savedPlansOf();
 const target=list.find(x=>x.id===planId);
 if(!target)return;
 openP9Modal('重命名方案',
  '<label>新方案名称<input id="spRenameInput" maxlength="40" value="'+txt(target.name)+'"></label>'+
  '<button class="primary cta" id="spConfirmRename">保存名称</button>');
 el('spConfirmRename').onclick=async()=>{
  const name=el('spRenameInput').value.trim();
  if(!name)return toast('请输入有效名称');
  closeP9Modal();
  const next=list.map(x=>x.id===planId?{...x,name}:x);
  if(await commitAction({...s,savedPlans:next},'重命名培养方案前',false)){toast('已更新方案名称');render()}
 };
}

async function duplicateSavedPlan(planId){
 const list=savedPlansOf();
 if(list.length>=12)return toast('最多保存 12 套培养方案');
 const src=list.find(x=>x.id===planId);
 if(!src)return;
 const copy={...clone(src),id:uid('sp'),name:(src.name+' 副本').slice(0,40),createdAt:nowText()};
 if(await commitAction({...s,savedPlans:[...list,copy]},'复制培养方案前',false)){toast('已复制方案');render()}
}

function deleteSavedPlan(planId){
 const list=savedPlansOf();
 const target=list.find(x=>x.id===planId);
 if(!target)return;
 ask('删除方案「'+target.name+'」？','仅删除此试算方案记录，不会影响角色档案、证书库存或已执行历史。',async()=>{
  const next=list.filter(x=>x.id!==planId);
  const w=wsInit();
  w.compareIds=w.compareIds.filter(id=>id!==planId);
  if(w.activePlanId===planId)w.activePlanId=null;
  if(await commitAction({...s,savedPlans:next},'删除培养方案前',false)){toast('已删除方案');render()}
 });
}

function loadSavedPlan(planId){
 const list=savedPlansOf();
 const sp=list.find(x=>x.id===planId);
 if(!sp)return;
 const w=wsInit();
 if(!wsOriginalDraft||wsOriginalDraft.profileId!==s.id){
  wsOriginalDraft={
   profileId:s.id,
   goalKind:w.goalKind,
   endLevel:w.endLevel,
   tickets:w.tickets,
   unlimited:w.unlimited,
   swapMode:w.swapMode,
   swaps:w.swaps,
   scope:w.scope,
   weights:w.weights.slice(),
   targets:w.targets.slice(),
   hard:w.hard.slice(),
   points:clone(w.points||[])
  };
 }
 w.goalKind=sp.mode==='timeline'?'staged':sp.mode==='training'?'target':sp.mode==='free'?'unlimited':'weighted';
 w.endLevel=Math.max(lv()+1,Math.min(99,sp.endLevel));
 w.tickets=sp.tickets;
 w.unlimited=!!sp.unlimited;
 w.swapMode=sp.swapMode||w.swapMode;
 w.swaps=sp.swaps??w.swaps;
 w.scope=sp.scope||'all';
 w.weights=sp.weights.slice();
 if(sp.targets)w.targets=sp.targets.slice();
 if(sp.hard)w.hard=sp.hard.slice();
 if(sp.points)w.points=clone(sp.points).filter(m=>m.level>lv()&&m.level<w.endLevel);
 w.activePlanId=sp.id;
 w.result=null;
 toast('已载入方案「'+sp.name+'」的参数（试算不改档案）');
 render();
 // A plan saved before routeKind was introduced always summarized the independent plan.
 runWorkshop(sp.mode==='plan'?(sp.routeKind||'plan'):null);
}

function restoreOriginalPlan(){
 if(!wsOriginalDraft||wsOriginalDraft.profileId!==s.id)return;
 const w=wsInit();
 Object.assign(w,{
  goalKind:wsOriginalDraft.goalKind,
  endLevel:wsOriginalDraft.endLevel,
  tickets:wsOriginalDraft.tickets,
  unlimited:wsOriginalDraft.unlimited,
  swapMode:wsOriginalDraft.swapMode,
  swaps:wsOriginalDraft.swaps,
  scope:wsOriginalDraft.scope,
  weights:wsOriginalDraft.weights.slice(),
  targets:wsOriginalDraft.targets.slice(),
  hard:wsOriginalDraft.hard.slice(),
  points:clone(wsOriginalDraft.points||[]),
  activePlanId:null,
  result:null
 });
 wsOriginalDraft=null;
 toast('已恢复原方案参数');
 render();
}

function togglePlanCompare(planId){
 const w=wsInit();
 if(w.compareIds.includes(planId))w.compareIds=w.compareIds.filter(id=>id!==planId);
 else if(w.compareIds.length>=3)return toast('最多同时横向对比 3 套方案');
 else w.compareIds=[...w.compareIds,planId];
 render();
}

function renderSavedPlansSection(){
 const w=wsInit();
 const plans=savedPlansOf();
 const restoreBtn=wsOriginalDraft&&wsOriginalDraft.profileId===s.id?'<button type="button" class="text" id="wsRestoreOrig" onclick="restoreOriginalPlan()">↺ 恢复原方案</button>':'';
 const items=plans.map(sp=>{
  const cmp=w.compareIds.includes(sp.id);
  const act=w.activePlanId===sp.id;
  const modeLbl=wsRouteName(sp);
  return '<div class="spCard'+(act?' spActive':'')+'" data-sp="'+txt(sp.id)+'">'+
   '<div class="line"><div class="grow"><b>'+txt(sp.name)+'</b><small>'+modeLbl+' · Lv.'+sp.startLevel+'→'+sp.endLevel+' · '+txt(sp.summary.jobSummary||'')+'</small></div>'+
   '<label class="spCmpCheck"><input type="checkbox" data-sp-cmp="'+txt(sp.id)+'" '+(cmp?'checked':'')+' onchange="togglePlanCompare(\''+txt(sp.id)+'\')">对比</label></div>'+
   '<div class="spStats"><span>总涨 +'+total(sp.summary.totalGains)+'</span><span>得分 '+sp.summary.score+'</span><span>考 '+sp.summary.exams+' 次</span><span>换 '+sp.summary.changes+' 次</span></div>'+
   '<div class="spActions">'+
    '<button type="button" class="secondary" data-sp-load="'+txt(sp.id)+'" onclick="loadSavedPlan(\''+txt(sp.id)+'\')">切换方向</button>'+
    '<button type="button" class="text" onclick="renameSavedPlan(\''+txt(sp.id)+'\')">改名</button>'+
    '<button type="button" class="text" onclick="duplicateSavedPlan(\''+txt(sp.id)+'\')">复制</button>'+
    '<button type="button" class="text" onclick="deleteSavedPlan(\''+txt(sp.id)+'\')">删除</button>'+
   '</div></div>';
 }).join('');

 const selected=plans.filter(p=>w.compareIds.includes(p.id));
 let compareHtml='';
 if(selected.length>=2){
  const palette=[
   {color:'#136955',fill:'rgba(19,105,85,0.24)'},
   {color:'#c0872c',fill:'rgba(192,135,44,0.20)'},
   {color:'#3a6ea5',fill:'rgba(58,110,165,0.20)'}
  ];
  const radarSeries=selected.map((sp,idx)=>({
   label:sp.name,
   values:sp.summary.endPanel,
   color:palette[idx].color,
   fill:palette[idx].fill
  }));
  const caps=selected[0].summary.caps;
  const base=selected[0];
  const rows=names.map((n,i)=>{
   const cells=selected.map((sp,idx)=>{
    const v=sp.summary.endPanel[i];
    const diff=idx===0?'':(v-base.summary.endPanel[i]>0?' (+'+(v-base.summary.endPanel[i])+')':v-base.summary.endPanel[i]<0?' ('+(v-base.summary.endPanel[i])+')':'');
    return '<td>'+v+(diff?'<small>'+diff+'</small>':'')+'</td>';
   }).join('');
   return '<tr><th>'+n+'</th>'+cells+'</tr>';
  }).join('');
  compareHtml='<div class="spCompareBox" id="wsPlanCompare"><h3>多方案横向对比（'+selected.length+' 套）</h3>'+
   renderStatRadarSvg(radarSeries,caps)+
   '<table class="returns spCompareTable"><thead><tr><th>属性 / 指标</th>'+selected.map(sp=>'<th>'+txt(sp.name.slice(0,8))+'</th>').join('')+'</tr></thead><tbody>'+
   rows+
   '<tr><th>总涨点</th>'+selected.map(sp=>'<td>+'+total(sp.summary.totalGains)+'</td>').join('')+'</tr>'+
   '<tr><th>加权得分</th>'+selected.map(sp=>'<td>'+sp.summary.score+'</td>').join('')+'</tr>'+
   '<tr><th>考试次数</th>'+selected.map(sp=>'<td>'+sp.summary.exams+'</td>').join('')+'</tr>'+
   '<tr><th>换装次数</th>'+selected.map(sp=>'<td>'+sp.summary.changes+'</td>').join('')+'</tr>'+
   '</tbody></table></div>';
 }

 return '<section class="card" id="wsPlansCard"><div class="line"><h2>多套培养方案</h2><span class="badge">'+plans.length+' / 12</span></div>'+
  '<div class="line"><small class="muted">试算方案完全隔离，不修改实际库存、种子与账本。</small>'+restoreBtn+'</div>'+
  (plans.length?items:'<p class="hint">尚未保存方案。生成推荐路线后点击「保存为培养方案」，即可保存多方向并横向对比。</p>')+
  (plans.length>=2&&selected.length<2?'<p class="hint">勾选 2～3 套方案的「对比」即可查看叠加雷达图与九维差值表。</p>':'')+
  compareHtml+'</section>';
}

// ---------- P25-01 & P25-02: Unified Planning Workbench UI & Execution ----------

function wsRouteName(r){
 if(r.mode==='plan')return r.routeKind==='forecast'?'考证转职':(r.summary?.exams??r.exams)?'升级跳点':'直接升级';
 return {timeline:'分阶段',training:'目标培养',free:'无限制'}[r.mode]||'培养'
}
function wsSelectRoute(kind){
 const w=wsInit();
 if(!w.result||w.running||!w.routes?.[kind]||kind===w.result.routeKind)return;
 w.result=w.routes[kind];
 w.activePlanId=null;
 paintWorkshopOutput();
 el('wsOutput').scrollIntoView({block:'start'})
}
function wsRoutePicker(w){
 if(!w.routes)return '';
 const buttons=['forecast','plan'].map(kind=>{
  const route=w.routes[kind];
  return '<button type="button" data-ws-route="'+kind+'" aria-pressed="'+(route===w.result)+'" onclick="wsSelectRoute(this.dataset.wsRoute)">'+
   '<b>'+wsRouteName(route)+'</b><span>'+route.score+' 分 · '+route.exams+' 考 · '+route.changes+' 换</span></button>'
 });
 return '<section class="card wsRoutes"><div class="line"><h2>选择培养路线</h2><span class="badge">Lv.'+w.result.startLevel+' → '+w.result.endLevel+'</span></div>'+
  '<p class="hint">两条路线从同一等级和种子出发，请选一条执行。</p>'+
  '<div class="segments" role="group" aria-label="选择培养路线">'+buttons.join('')+'</div></section>'
}
async function runWorkshop(prefer=null){
 const owner=s, id=++activeId;
 const w=wsInit();
 const status=el('wsStatus'), out=el('wsOutput');
 if(!status||!out)return;
 let tick=null;
 try{
  wsReadForm();
  w.result=null;w.routes=null;
  w.running=true;
  if(el('wsRunBtn'))el('wsRunBtn').disabled=true;
  const t0=performance.now();
  status.innerHTML='<span class="calcBar"><span>正在计算推荐培养路线… <b id="wsElapsed">0.0s</b></span><button type="button" class="text" onclick="cancelWorkshop()">取消</button></span>';
  tick=setInterval(()=>{if(el('wsElapsed'))el('wsElapsed').textContent=((performance.now()-t0)/1000).toFixed(1)+'s'},200);
  out.innerHTML='';

  const k=atlasKit(draftKit());
  const lim=effectiveLimits(s);
  const levels=Math.max(1,Math.min(99-lv(),w.endLevel-lv()));
  let res=null;

  if(w.goalKind==='staged'){
   if(!k.stage)throw Error('分阶段规划需先在「配装」保存当前篇章、主角与名声（或切换至智能加权规划）');
   const hasStTargets=w.stagedTargets.some(v=>v>0);
   if(hasStTargets&&w.stagedHard.some(i=>!w.stagedTargets[i]))throw Error('勾选「必达」的分阶段目标必须填写正数');
   const basis={...outfitInput(k),weights:w.weights.slice(),tickets:w.tickets,limits:lim};
   const advSt={targets:hasStTargets?w.stagedTargets.slice():null,hard:hasStTargets?w.stagedHard.slice():null,
    allowExtraExam:!!w.allowExtraExam,extraExamTier:w.extraExamTier||0};
   const rep=await rpc('timeline',{basis,end:w.endLevel,unlimited:w.unlimited,points:w.points,...advSt});
   if(id!==activeId||owner!==s||tab!==12)return;
   const startPanel=lim?.stats?lim.stats.slice():null;
   const endPanel=rep.gains.map((g,i)=>g+(startPanel?.[i]||0));
   const initialStock=[...(lim?.stock||[0,0,0,0]),effectiveElephant(s)];
   res={
    mode:'timeline',startLevel:lv(),endLevel:w.endLevel,seed:s.seed,
    score:rep.score,baselineScore:null,exams:rep.exams,changes:rep.changes,
    limited:!!rep.limited,totalGains:rep.gains,startPanel,endPanel,caps:lim?.caps||null,
    targets:advSt.targets,hard:advSt.hard,
    phases:rep.phases,rows:rep.rows,initialStock,unlimited:w.unlimited,
    rawTimeline:{report:rep,basis,end:w.endLevel,unlimited:w.unlimited,points:clone(w.points),...advSt}
   };
   // Sync tlSession so exam failure fallback preview & joint risk tree work right from Workbench!
   tlSession={...res.rawTimeline,reference:timelineReference(rep,basis),owner:s};
  }else if(w.goalKind==='target'){
   if(!lim?.stats)throw Error('指定属性达标需先录入当前九维面板（可前往「记录 → 填起始属性」或「培养」页填写）');
   if(!w.targets.some(v=>v>0))throw Error('请至少填写一项毕业属性目标');
   const basis={...outfitInput(k),weights:w.weights.slice(),tickets:w.tickets,limits:lim};
   const parts=Array(levels).fill(1);
   const rep=await rpc('training',{basis,targets:w.targets,hard:w.hard,parts,endLevel:w.endLevel,swaps:w.swaps});
   if(id!==activeId||owner!==s||tab!==12)return;
   const best=rep.best;
   const rows=best.route.map((pick,i)=>{
    const cfg=current(s);
    const bond=draftKit().mounts.find(m=>m.id===pick.animal)?.bond||0;
    return {
     config:{...cfg,job:pick.job,animal:pick.animal,bond},
     extraExams:pick.wait,extraTier:lim.tier??0,
     step:{gains:best.gains[i]}
    };
   });
   const totalGains=best.end.map((v,i)=>v-lim.stats[i]);
   const score=totalGains.reduce((sum,g,i)=>sum+g*w.weights[i],0);
   const baseScore=rep.direct.end.reduce((sum,v,i)=>sum+(v-lim.stats[i])*w.weights[i],0);
   res={
    mode:'training',startLevel:lv(),endLevel:w.endLevel,seed:s.seed,
    score,baselineScore:baseScore,exams:best.exams,changes:best.changes,
    limited:!!rep.limited,totalGains,startPanel:lim.stats.slice(),endPanel:best.end.slice(),caps:lim.caps.slice(),
    targets:w.targets.slice(),hard:w.hard.slice(),rows,initialStock:lim.stock?[...lim.stock,effectiveElephant(s)]:null,unlimited:false,
    rawTraining:{p:{basis,targets:w.targets,hard:w.hard,parts,endLevel:w.endLevel,swaps:w.swaps},r:rep}
   };
  }else if(w.goalKind==='unlimited'){
   const stats=lim?.stats?lim.stats.slice():zero();
   const caps=lim?.caps?lim.caps.slice():Array(9).fill(999);
   const room=Array(9).fill(999);
   const rows=[];
   let seed=s.seed,prevIdx=0;
   const gains=zero();
   for(let l=0;l<levels;l++){
    const found=await rpc('plan',{swapMode:'free',scope:w.scope,unit:s.unit,seed,level:lv()+l,levels:1,
     tickets:0,swaps:0,kit:k,current:current(s),rates:current(s).rates,floor:liveFloor(),
     weights:w.weights,previous:prevIdx,room,limits:{stats:stats.map((v,i)=>v+gains[i]),caps,tier:0},scan:1024});
    if(id!==activeId||owner!==s||tab!==12)return;
    rows.push(found);seed=found.step.next;prevIdx=found.index;
    found.step.gains.forEach((v,i)=>gains[i]+=v);
   }
   const score=rows.reduce((a,r)=>a+r.score,0);
   const exams=rows.reduce((a,r)=>a+r.wait,0);
   let changes=0,last=0;
   for(const r of rows){if(r.index!==last)changes++;last=r.index}
   const startPanel=lim?.stats?lim.stats.slice():null;
   const endPanel=gains.map((g,i)=>g+(startPanel?.[i]||0));
   res={
    mode:'free',startLevel:lv(),endLevel:w.endLevel,seed:s.seed,
    score,baselineScore:null,exams,changes,limited:false,
    totalGains:gains,startPanel,endPanel,caps:lim?.caps||null,
    rows:rows.map(r=>({config:r.config,extraExams:r.wait,step:r.step})),
    initialStock:null,unlimited:true
   };
  }else{
   // Default: Smart multi-class DP planner (PanelPlanner / Engine.PlanMulti)
   const payload=buildPlanRpc(s,{levels,tickets:w.tickets,weights:w.weights,limits:lim,spare:s.spare,swaps:w.swaps,swapMode:w.swapMode});
   const rep=await rpc('plan',payload);
   if(id!==activeId||owner!==s||tab!==12)return;
   const pool=rep.pool||null;
   const rows=[];
   // A skip consumes a roll, never a named qualification. The next config is for leveling.
   let skips=[];
   for(const st of rep.route.steps){
    if(st.exam){
     skips.push({pass:st.pass,seed:st.seed});
     continue;
    }
    const cfg=pool?(pool[st.choiceIndex||0]||current(s)):(st.alternate&&s.spare?effectiveMount(s.spare,s.unit,s.kit):current(s));
    rows.push({config:cfg,extraExams:skips.length,extraTier:lim?.tier??0,skips,step:st});
    skips=[];
   }
   let changes=0,prevC=current(s);
   for(const r of rows){
    if(r.config.job!==prevC.job||r.config.animal!==prevC.animal||r.config.bond!==prevC.bond)changes++;
    prevC=r.config;
   }
   const startPanel=lim?.stats?lim.stats.slice():null;
   const endPanel=rep.route.total.map((g,i)=>g+(startPanel?.[i]||0));
   const initialStock=lim?.stock?[...lim.stock,effectiveElephant(s)]:null;
   res={
    mode:'plan',routeKind:'plan',startLevel:lv(),endLevel:w.endLevel,seed:s.seed,
    score:rep.route.score,baselineScore:rep.baseline.score,
    exams:rep.route.steps.filter(x=>x.exam).length,changes,limited:!!rep.limited,
    totalGains:rep.route.total,startPanel,endPanel,caps:lim?.caps||null,
    rows,initialStock,unlimited:false,
    rawPlan:{route:rep.route,pool,afterFirst:rep.afterFirst,levels,tickets:w.tickets,weights:w.weights.slice(),swapMode:w.swapMode,swaps:w.swaps,limits:lim}
   };
  }
  if(res.mode==='plan'){
   const valid=()=>id===activeId&&owner===s&&tab===12;
   let forecast=null,html;
   try{
    html=await examForecast(levels,w.tickets,w.weights,lim,w.swaps,valid,null,(best,owned)=>{
     forecast={
      mode:'plan',routeKind:'forecast',startLevel:res.startLevel,endLevel:res.endLevel,seed:res.seed,
      score:best.score,baselineScore:owned.score,exams:best.exams,changes:best.changes,limited:!!best.limited,
      totalGains:best.gains,rows:best.rows,startPanel:res.startPanel,caps:res.caps,
      endPanel:best.gains.map((g,i)=>g+(res.startPanel?.[i]||0)),initialStock:res.initialStock,unlimited:false
     }
    })
   }catch(e){forecast=null;html='<small>考证试算未完成 · '+txt(e.message)+'</small>'}
   if(!valid())return;
   if(forecast){
    forecast.forecast=html;
    w.routes={plan:res,forecast};
    if(prefer!=='plan')res=forecast
   }else{
    res.forecast=html;
    if(prefer==='forecast')toast('当前条件下没有考证转职路线，已显示独立升级方案')
   }
  }
  w.context=wsRouteContext();
  w.result=res;
  status.textContent='已完成路线计算（只读试算，未消耗证书）。';
  paintWorkshopOutput();
  out.scrollIntoView({block:'start'});
 }catch(e){
  if(id===activeId&&el('wsStatus'))el('wsStatus').textContent=e.message;
 }finally{
  clearInterval(tick);
  w.running=false;
  if(id===activeId&&el('wsRunBtn'))el('wsRunBtn').disabled=false;
 }
}
function cancelWorkshop(){
 activeId++;
 rpc('cancel').catch(()=>{});
 if(wsState)wsState.running=false;
 if(el('wsStatus'))el('wsStatus').textContent='已取消本次路线计算';
 if(el('wsRunBtn'))el('wsRunBtn').disabled=false;
}

async function applyWorkshopPlan(){
 const w=wsInit();
 const res=w.result;
 if(!res||savingAction)return;
 if(res.routeKind==='forecast')return toast('请按当前路线逐次核对，首页执行独立升级方案');
 if(res.mode==='plan'&&res.rawPlan){
  const rp=res.rawPlan;
  const blocked=planRestriction({steps:rp.route.steps,pool:rp.pool});
  if(blocked)return toast(blocked);
  const ok=await commitAction({...s,levels:rp.levels,tickets:rp.tickets,weights:rp.weights,swapMode:rp.swapMode,swaps:rp.swaps,limits:rp.limits},'应用工作台规划前',false);
  if(ok){toast('已同步至自动规划，可回首页逐步执行');go(4)}
 }else if(res.mode==='timeline'&&res.rawTimeline){
  const rt=res.rawTimeline;
  const reference=timelineReference(rt.report,rt.basis);
  const savedTl={end:rt.end,unlimited:rt.unlimited,points:rt.points,reference};
  if(rt.targets){savedTl.targets=rt.targets;savedTl.hard=rt.hard;}
  if(rt.allowExtraExam){savedTl.allowExtraExam=true;savedTl.extraExamTier=rt.extraExamTier||0;}
  const ok=await commitAction({...s,timeline:savedTl},'保存工作台分阶段节点前',false);
  if(ok)toast('已保存分阶段培养节点与对照基准');
 }else if(res.mode==='training'&&res.rawTraining){
  const {p,r}=res.rawTraining;
  if(r.best.hardGap)return toast('必达目标尚未满足，无法采用');
  const training={anchor:p.basis.current,targets:p.targets,hard:p.hard,end:p.endLevel,swaps:p.swaps,
   gear:r.best.route.map(({job,animal})=>({job,animal})),branch:'best'};
  const goal={training,kind:'max',parts:p.parts,required:[],minimum:0,index:0,waits:r.best.route.map(c=>c.wait),limited:r.limited};
  if(await commitAction({...kitState(p.basis),goal},'采用工作台培养路线前',false))go(4);
 }else{
  toast('无限制模式为只读极限试算，请可保存为培养方案作参考');
 }
}

function paintWorkshopOutput(){
 const w=wsInit(), out=el('wsOutput');
 if(!out||!w.result)return;
 const r=w.result;
 const phasesMap=r.phases?new Map(r.phases.map(m=>[m.level,m])):null;
 const comparePlan=savedPlansOf().find(p=>p.id===w.compareIds[0]);
 const compareSeries=comparePlan&&comparePlan.id!==w.activePlanId?{
  label:'对比 · '+comparePlan.name,
  values:comparePlan.summary.endPanel,
  color:'#c0872c',fill:'rgba(192,135,44,0.18)',dash:'3 2'
 }:null;
 const vizHtml=renderGraduationViz({
  title:r.mode==='plan'?wsRouteName(r)+' · 毕业属性':'预计毕业属性与资源收益',
  startLevel:r.startLevel,endLevel:r.endLevel,
  startPanel:r.startPanel,totalGains:r.totalGains,endPanel:r.endPanel,caps:r.caps,
  targets:r.targets||null,hard:r.hard||null,
  score:r.score,baselineScore:r.baselineScore,exams:r.exams,changes:r.changes,
  limited:r.limited,compareSeries
 });
 const tlHtml='<section class="card" id="wsTimeline"><div class="line"><h2>'+(r.mode==='plan'?wsRouteName(r)+'时间轴':'培养路线时间轴')+'</h2><span class="badge">'+(r.limited?'近似搜索':'逐级明细')+'</span></div>'+
  statModeToggleHtml()+
  renderGroupedTimelineHtml(r.rows,{
   startLevel:r.startLevel,currentCfg:current(s),phasesMap,initialStock:r.initialStock,unlimited:r.unlimited,
   startPanel:r.startPanel,caps:r.caps,allowFailPreview:r.mode==='timeline',idPrefix:'wsRow',collapsedDefault:w.collapsed
  })+'</section>';
 const actionBar='<section class="card wsActionCard"><div class="line"><h3>方案操作与实战纠偏</h3></div>'+
  '<div class="grid two"><button type="button" class="primary" id="wsSavePlanBtn" onclick="openSavePlanModal()">★ 保存方案</button>'+
  (r.routeKind==='forecast'?'<button type="button" class="secondary" onclick="document.getElementById(\'wsTimeline\').scrollIntoView()">查看分段明细</button>':
   r.mode!=='free'?'<button type="button" class="secondary" id="wsApplyBtn" onclick="applyWorkshopPlan()">'+(r.mode==='timeline'?'保存为分阶段基准':'同步到首页执行')+'</button>':'<button type="button" class="secondary" onclick="go(10)">前往完整无限制页 ›</button>')+'</div>'+
  '<div class="grid two" style="margin-top:8px"><button type="button" class="secondary" id="wsShareCardBtn" onclick="openShareCardModal()">🖼 生成战报卡片</button><button type="button" class="secondary" id="wsCopySummaryBtn" onclick="copyWorkshopSummary()">📋 复制路线摘要</button></div>'+
  '<div class="wsQuickLinks">'+
   '<button type="button" class="text" onclick="go(7);rigMode(true)">资格考试核对 ›</button>'+
   '<button type="button" class="text" onclick="openFix()">实机升级不符 ›</button>'+
   '<button type="button" class="text" onclick="openProgressSync()">漏记找回进度 ›</button>'+
  '</div></section>';
 const riskHtml=r.mode==='timeline'&&r.rows.some(x=>x.threshold!=null)&&typeof timelineRiskBox==='function'?timelineRiskBox(r.rawTimeline.report,r.rawTimeline.basis):'';
 const skipHint=r.routeKind==='plan'&&r.exams?'<section class="card wsSkipHint"><h2>升级跳点</h2>'+
  '<b>Lv.'+r.startLevel+' · '+txt(workshopActions(r.rows[0],current(s).job!==r.rows[0].config.job,current(s).animal!==r.rows[0].config.animal))+' → Lv.'+(r.startLevel+1)+'</b>'+
  '<p>跳点时自选可报考的职业，通过或失败都算一次。按下方职业升级，无需重考已取得的职业。请先核实可参加的考试次数。</p>'+
  (r.initialStock?'<small>跳点预算按'+tierLabels[r.rawPlan.limits.tier??0]+'计算，每次消耗 1 张。</small>':'<small>未登记库存，跳点仅按考试次数试算。</small>')+
  '<button type="button" class="text" onclick="document.getElementById(\'wsTimeline\').scrollIntoView()">查看逐级操作 ›</button></section>':'';
 out.innerHTML=wsRoutePicker(w)+(r.forecast?'<section class="card examForecast">'+r.forecast+'</section>':'')+skipHint+vizHtml+actionBar+(riskHtml?'<section class="card">'+riskHtml+'</section>':'')+tlHtml;
}

function wsPointsEditorHtml(w){
 const owned=draftKit().jobs;
 const body=(w.points||[]).map((m,i)=>{
  const eligible=catalog.jobs.map((j,n)=>j.certificate<0||owned.includes(n)?'':'<label class="check7"><input type="checkbox" data-wsjob="'+n+'" '+(m.jobs.includes(j.code)?'checked':'')+'>'+txt(j.name)+' · '+txt(j.tier)+'</label>').join('');
  return '<div class="tlPoint wsPoint"><div class="line"><b>节点 '+(i+1)+'</b><button type="button" class="text" onclick="removeWsPoint('+i+')">移除</button></div>'+
   '<div class="grid two">'+input('wsPtLv'+i,'到达等级',m.level,lv()+1,Math.max(lv()+1,w.endLevel-1))+input('wsPtFame'+i,'预计名声',m.fame,0,99)+'</div>'+
   select('wsPtStage'+i,'预计篇章',stages,m.stage)+
   '<details><summary>预计补给 · '+(m.supply?.reduce((a,b)=>a+Number(b),0)||0)+' 张</summary><div class="grid two">'+tlTiers.map((tn,n)=>input('wsPtSup'+i+'_'+n,tn+'证',m.supply?.[n]??0,0,999)).join('')+'</div></details>'+
   '<details><summary>预计新增可报考职业 · '+(m.jobs?.length||0)+' 项</summary><div class="tlJobs">'+eligible+'</div></details></div>';
 }).join('');
 return '<div id="wsPoints">'+body+'</div><button type="button" class="secondary cta" id="wsAddPoint" onclick="addWsPoint()">＋ 添加未来培养节点</button>';
}

function workshopPage(){
 if(s.seed==null)return '<section class="card"><h2>智能培养工作台</h2><p class="hint">请先录入 5–6 次连续升级并反解锁定种子，或直接填入已知种子，即可使用一站式向导规划与多方案对比。</p><div class="grid two"><button class="primary" onclick="go(0)">去记录升级</button><button class="secondary" onclick="go(1)">反解 / 填种子</button></div></section>';
 if(lv()>=99)return '<section class="card"><h2>已达满级 Lv.99</h2><p class="hint">当前角色已满级，可切换其他队员或查看已保存方案。</p><button class="primary cta" onclick="quickProfiles()">切换队员</button></section>'+renderSavedPlansSection();

 const w=wsInit();
 const k=draftKit();
 const lim=effectiveLimits(s);
 const stockText=lim?.stock?tiers.map((t,i)=>t+lim.stock[i]).join(' / ')+' · 象'+effectiveElephant(s):'未限制证书库存';
 const modeBar='<div class="segments wsModeSwitch" role="group" aria-label="向导模式">'+
  '<button type="button" id="wsQuickBtn" aria-pressed="'+(!w.advanced)+'" onclick="setWsMode(false)">⚡ 快速模式</button>'+
  '<button type="button" id="wsAdvBtn" aria-pressed="'+w.advanced+'" onclick="setWsMode(true)">🛠 高级向导（8 步）</button></div>';

 const goalCards='<div class="wsGoalGrid">'+wsGoalKinds.map(g=>'<button type="button" class="wsGoalBtn" data-ws-goal="'+g.id+'" aria-pressed="'+(w.goalKind===g.id)+'" onclick="setWsGoal(\''+g.id+'\')"><b>'+g.name+'</b><small>'+g.desc+'</small></button>').join('')+'</div>';
 const presetPills='<div class="wsPresetBar" role="group" aria-label="培养方向预设">'+wsBuildPresets.map(p=>'<button type="button" data-ws-preset="'+p.id+'" aria-pressed="'+(w.preset===p.id)+'" onclick="applyWsPreset(\''+p.id+'\')">'+p.name+'</button>').join('')+'</div>';

 const weightBox='<details class="wsFold"><summary>微调九维权重（当前 '+w.weights.join('/')+'）</summary><div class="grid stats">'+names.map((n,i)=>input('wsW'+i,n,w.weights[i],0,100)).join('')+'</div></details>';
 const targetBox=w.goalKind==='target'?'<div class="wsTargetBox"><p class="hint">填写目标毕业面板（0 或留空不限），勾选必达锁定硬条件。</p><div class="grid stats">'+names.map((n,i)=>'<label>'+n+'<input type="number" inputmode="numeric" id="wsT'+i+'" min="0" max="999" value="'+(w.targets[i]||'')+'"><span class="wsHardChk"><input type="checkbox" id="wsHard'+i+'" '+(w.hard.includes(i)?'checked':'')+'>必达</span></label>').join('')+'</div></div>':'';

 let formHtml='';
 if(!w.advanced){
  // Quick mode: streamlined 3-part card, advanced details collapsed by default
  formHtml='<section class="card wsCard" id="wsForm" oninput="invalidateWorkshop()">'+
   '<div class="line"><h2>培养工作台 · 快速规划</h2>'+seedBadge()+'</div>'+
   '<div class="wsHeroStrip"><div class="wsHeroInfo"><b>'+txt(who(s))+' · Lv.'+lv()+'</b><small>'+txt(description(current(s)))+' · '+txt(stages[k.stage])+' · 名声 '+k.fame+'</small><small>'+stockText+'</small></div>'+
   '<button type="button" class="secondary" onclick="quickProfiles()">换角</button></div>'+
   '<h3 class="wsStepTitle">① 选择培养目标</h3>'+goalCards+
   (w.goalKind!=='target'?'<h3 class="wsStepTitle">② 培养方向与级数</h3>'+presetPills:'')+targetBox+
   '<div class="grid two" style="margin-top:10px">'+input('wsEnd','目标毕业等级（当前 Lv.'+lv()+'）',w.endLevel,lv()+1,99)+
   (w.goalKind==='unlimited'?select('wsScope','职业范围',['仅当前配置','已取得职业','已取得+可报考+图鉴'],['current','kit','all'].indexOf(w.scope)):
    w.goalKind==='staged'?select('wsBudgetMode','考试证书预算',['按库存与预算','不限证书与次数'],w.unlimited?1:0):
    input('wsTickets','最多考试次数',w.tickets,0,40))+'</div>'+
   '<details class="wsFold" id="wsAdvancedFold"><summary>高级配置（换职范围、九维权重、未来节点 · 默认折叠）</summary>'+
    (w.goalKind==='weighted'?'<div class="grid two">'+
     '<label>自动换职<select id="wsSwapMode">'+[['none','固定职业'],['kit','已取得职业'],['all','全职业试算']].map(([v,l])=>'<option value="'+v+'" '+(w.swapMode===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
     input('wsSwaps','最多换职次数',w.swaps,0,20)+'</div>':'')+
    (w.goalKind==='staged'?input('wsTickets','最多考试次数',w.tickets,0,40)+
     '<label class="check7" style="margin-top:8px"><input type="checkbox" id="wsExtraExam" '+(w.allowExtraExam?'checked':'')+'>允许额外刷种子考试</label>'+
     select('wsExtraTier','刷种子使用证书档位',tlTiers.map(x=>x+'证'),w.extraExamTier)+
     '<details class="wsFold"><summary>分阶段毕业属性目标（选填）</summary><div class="grid stats">'+names.map((n,i)=>'<label>'+n+'<input type="number" inputmode="numeric" id="wsStT'+i+'" min="0" max="999" value="'+(w.stagedTargets[i]||'')+'"><span class="wsHardChk"><input type="checkbox" id="wsStHard'+i+'" '+(w.stagedHard.includes(i)?'checked':'')+'>必达</span></label>').join('')+'</div></details>'+
     wsPointsEditorHtml(w):'')+
    weightBox+
    '<div class="wsQuickLinks"><button type="button" class="text" onclick="go(7)">配装与篇章 ›</button><button type="button" class="text" onclick="openAtlas()">职业图鉴 ('+atlasLog(s).length+'/17) ›</button>'+examFilterEntry()+'</div>'+
   '</details>'+
   '<button type="button" class="primary cta" id="wsRunBtn" onclick="runWorkshop()">生成推荐培养路线</button>'+
   '<div id="wsStatus" class="hint" role="status"></div></section>';
 }else{
  // Advanced 8-step Wizard
  const stepper='<div class="wsStepper" role="tablist" aria-label="规划向导步骤">'+wsWizardSteps.map((st,i)=>'<button type="button" class="wsStepChip'+(i===w.step?' active':i<w.step?' done':'')+'" onclick="setWsStep('+i+')"><i>'+(i+1)+'</i><span>'+st+'</span></button>').join('')+'</div>';
  let stepBody='';
  if(w.step===0){
   stepBody='<h3>1. 选择培养角色</h3><div class="wsHeroStrip"><div class="wsHeroInfo"><b>'+txt(who(s))+' · Lv.'+lv()+'</b><small>'+txt(description(current(s)))+'</small></div><button type="button" class="primary" onclick="quickProfiles()">切换角色</button></div><p class="hint">可随时切换同分支队员，多套方案按角色独立保存。</p>';
  }else if(w.step===1){
   stepBody='<h3>2. 确认当前等级与成长种子</h3><div class="goalStep"><b>Lv.'+lv()+' · 种子 '+s.seed+'</b><p>状态：'+seedSource()+' · '+(liveFloor()?'保底 2 项':'无保底')+'</p><small>面板：'+(lim?.stats?names.map((n,i)=>n+lim.stats[i]).join(' '):'未录入（可选）')+'</small></div>'+
    '<div class="grid two"><button type="button" class="secondary" onclick="go(1)">核对种子</button><button type="button" class="secondary" onclick="openProgressSync()">漏记找回进度</button></div>';
  }else if(w.step===2){
   stepBody='<h3>3. 选择培养目标与权重</h3>'+goalCards+presetPills+targetBox+weightBox;
  }else if(w.step===3){
   stepBody='<h3>4. 篇章、名声与职业限制</h3><div class="goalStep"><b>'+txt(stages[k.stage])+' · '+txt(protagonistRoutes[k.route||0])+' · 名声 '+k.fame+'</b><p>已取得 '+k.jobs.length+' 职业 · 图鉴解锁任务 '+atlasLog(s).length+' / '+catalog.quests.length+'</p></div>'+
    '<div class="grid two"><label>自动换职范围<select id="wsSwapMode">'+[['none','固定职业'],['kit','仅已取得职业'],['all','全职业试算']].map(([v,l])=>'<option value="'+v+'" '+(w.swapMode===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+input('wsSwaps','最多换职次数',w.swaps,0,20)+'</div>'+
    '<div class="grid two" style="margin-top:8px"><button type="button" class="secondary" onclick="go(7)">编辑配装与篇章</button><button type="button" class="secondary" onclick="openAtlas()">打开职业图鉴</button></div>';
  }else if(w.step===4){
   stepBody='<h3>5. 设置目标等级与证书预算</h3><p class="hint">当前库存：'+stockText+'</p>'+
    '<div class="grid two">'+input('wsEnd','目标毕业等级',w.endLevel,lv()+1,99)+input('wsTickets','最多考试次数',w.tickets,0,40)+'</div>'+
    select('wsBudgetMode','证书约束模式',['按库存与考试预算','不限证书与考试次数'],w.unlimited?1:0);
  }else if(w.step===5){
   stepBody='<h3>6. 设置未来培养节点（最多 12 个）</h3><p class="hint">预测未来到达某等级后的篇章切换、名声提升、证书补给及新可报考职业。</p>'+wsPointsEditorHtml(w);
  }else if(w.step===6){
   stepBody='<h3>7. 生成推荐培养路线</h3><p class="hint">将按 Lv.'+lv()+' → '+w.endLevel+' · '+(wsGoalKinds.find(g=>g.id===w.goalKind)?.name||'')+' 计算路线并绘制毕业雷达图。</p>'+
    '<button type="button" class="primary cta" id="wsRunBtn" onclick="runWorkshop()">立即生成推荐路线</button><div id="wsStatus" class="hint" role="status"></div>';
  }else{
   stepBody='<h3>8. 执行与动态纠偏</h3><p class="hint">实战中可随时核对实机考试、补正面板、修正漏记升级或预演考试失败备选路线。</p>'+
    '<div class="grid two">'+(w.goalKind==='weighted'?'<button type="button" class="primary" onclick="wsInit().result?el(\'wsOutput\').scrollIntoView():setWsStep(6)">查看所选路线</button>':'<button type="button" class="primary" onclick="go(4)">前往首页实战</button>')+'<button type="button" class="secondary" onclick="go(7);rigMode(true)">资格考试核对</button></div>'+
    '<div class="grid two" style="margin-top:8px"><button type="button" class="secondary" onclick="openFix()">实机升级不符</button><button type="button" class="secondary" onclick="openProgressSync()">漏记进度找回</button></div>';
  }
  const navBtns='<div class="grid two wsStepNav">'+(w.step>0?'<button type="button" class="secondary" onclick="setWsStep('+(w.step-1)+')">← 上一步</button>':'<span></span>')+
   (w.step<wsWizardSteps.length-1?'<button type="button" class="primary" onclick="setWsStep('+(w.step+1)+')">下一步 →</button>':'<button type="button" class="primary" onclick="runWorkshop(wsInit().result?.routeKind)">重新计算路线</button>')+'</div>';
  formHtml='<section class="card wsCard" id="wsForm" oninput="invalidateWorkshop()">'+stepper+'<div class="wsStepPanel">'+stepBody+'</div>'+navBtns+'</section>';
 }

 return modeBar+formHtml+'<div id="wsOutput" aria-live="polite"></div>'+renderSavedPlansSection();
}

// ---------- P28-02: Pure Offline <canvas> Share Card PNG & Concise Text Summary ----------

function buildWorkshopTextSummary(r){
 const modeTitle=wsRouteName(r);
 const hasPanel=!!r.startPanel;
 const statLine=names.map((n,i)=>hasPanel?n+r.endPanel[i]+'(+'+r.totalGains[i]+')':n+'+'+r.totalGains[i]).join(' ');
 const nodes=workshopMilestones(r);
 return [
  '【纹章助手战报】'+who(s)+' Lv.'+r.startLevel+' → Lv.'+r.endLevel+'（'+modeTitle+(r.limited?' · 近似':'')+'）',
  '种子 '+r.seed+' | 总涨点 +'+total(r.totalGains)+' | 加权得分 '+r.score+' | 考试 '+r.exams+' 次 | 换装 '+r.changes+' 次',
  (hasPanel?'预计毕业面板：':'本段累计涨点：')+statLine,
  '关键节点：'+(nodes.length?nodes.slice(0,8).join(' → ')+(nodes.length>8?' …共'+nodes.length+'处':''):'全程保持 '+description(current(s)))
 ].join('\n');
}

function copyTextFallback(text){
 if(navigator.clipboard?.writeText){
  return navigator.clipboard.writeText(text).then(()=>true).catch(()=>false);
 }
 return Promise.resolve(false);
}

async function copyWorkshopSummary(){
 const w=wsInit();
 if(!w.result)return toast('请先生成培养路线');
 const text=buildWorkshopTextSummary(w.result);
 let ok=await copyTextFallback(text);
 if(!ok){
  const ta=document.createElement('textarea');
  ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{ok=document.execCommand('copy')}catch{ok=false}
  ta.remove();
 }
 toast(ok?'已复制纯文本路线摘要':'已生成摘要，请在战报卡片弹窗中手动复制');
 return text;
}

function drawShareCardCanvas(r,withPortrait){
 const W=720,H=980;
 const cv=document.createElement('canvas');
 cv.width=W;cv.height=H;
 const ctx=cv.getContext('2d');
 const dark=document.body.classList.contains('night');
 const bg=dark?'#102321':'#f4f2ea';
 const card=dark?'#18312e':'#fffefa';
 const line=dark?'#2c4e48':'#dfe2d6';
 const ink=dark?'#eff5ef':'#15353a';
 const soft=dark?'#a9c4bc':'#566d66';
 const leaf=dark?'#57c49f':'#136955';
 const gold='#d49436';

 // Background
 ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 // Header gradient banner
 const grad=ctx.createLinearGradient(0,0,W,150);
 grad.addColorStop(0,'#0a302e');grad.addColorStop(1,'#185148');
 ctx.fillStyle=grad;ctx.fillRect(0,0,W,152);
 ctx.fillStyle=gold;ctx.fillRect(0,150,W,4);

 // Portrait circle or offline monogram crest
 const ax=66,ay=78,ar=38;
 ctx.save();
 ctx.beginPath();ctx.arc(ax,ay,ar,0,Math.PI*2);ctx.closePath();
 ctx.fillStyle='#244d47';ctx.fill();
 ctx.clip();
 let drewImg=false;
 if(withPortrait){
  const img=document.querySelector('#hero img');
  if(img&&img.complete&&img.naturalWidth>0){
   try{ctx.drawImage(img,ax-ar,ay-ar,ar*2,ar*2);drewImg=true}catch{}
  }
 }
 if(!drewImg){
  ctx.fillStyle='#f4d48e';ctx.font='700 32px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText((who(s)||'纹')[0],ax,ay+2);
 }
 ctx.restore();
 ctx.strokeStyle='#e2be76';ctx.lineWidth=3;ctx.beginPath();ctx.arc(ax,ay,ar,0,Math.PI*2);ctx.stroke();

 // Header title
 ctx.textAlign='left';ctx.textBaseline='alphabetic';
 ctx.fillStyle='#f2d594';ctx.font='600 16px system-ui,sans-serif';
 ctx.fillText('纹章助手 · 成长工坊 · 培养战报',124,46);
 ctx.fillStyle='#ffffff';ctx.font='700 30px system-ui,sans-serif';
 ctx.fillText((who(s)+' · Lv.'+r.startLevel+' → '+r.endLevel).slice(0,26),124,86);
 const modeLbl=wsRouteName(r);
 ctx.fillStyle='#cde4dc';ctx.font='400 17px system-ui,sans-serif';
 ctx.fillText(modeLbl+' · 起始职业 '+description(current(s)).slice(0,28)+' · 种子 '+r.seed,124,120);

 // Helper rounded rect
 function rrect(x,y,w,h,rad){
  ctx.beginPath();
  ctx.moveTo(x+rad,y);ctx.arcTo(x+w,y,x+w,y+h,rad);ctx.arcTo(x+w,y+h,x,y+h,rad);
  ctx.arcTo(x,y+h,x,y,rad);ctx.arcTo(x,y,x+w,y,rad);ctx.closePath();
 }

 // 4 KPI cards
 const kpis=[
  ['预计总涨点','+'+total(r.totalGains)],
  ['加权得分',String(r.score)],
  [r.routeKind==='forecast'?'资格考试':r.routeKind==='plan'?'考试跳点':'考试次数',r.exams+' 次'],
  ['换装次数',r.changes+' 次']
 ];
 const kw=156,kh=78,kg=16,kx0=24,ky0=176;
 kpis.forEach(([lbl,val],i)=>{
  const x=kx0+i*(kw+kg);
  rrect(x,ky0,kw,kh,14);ctx.fillStyle=card;ctx.fill();ctx.strokeStyle=line;ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle=soft;ctx.font='500 15px system-ui,sans-serif';ctx.textAlign='center';
  ctx.fillText(lbl,x+kw/2,ky0+28);
  ctx.fillStyle=leaf;ctx.font='700 26px system-ui,sans-serif';
  ctx.fillText(val,x+kw/2,ky0+60);
 });

 // Radar & Stats card
 rrect(24,272,672,390,18);ctx.fillStyle=card;ctx.fill();ctx.strokeStyle=line;ctx.lineWidth=1.5;ctx.stroke();
 ctx.textAlign='left';ctx.fillStyle=ink;ctx.font='700 20px system-ui,sans-serif';
 ctx.fillText('九维毕业属性雷达与明细',46,308);
 const hasPanel=!!r.startPanel;
 const startVals=r.startPanel||zero();
 const endVals=r.endPanel;

 // Draw 9-axis radar on left
 const rcx=186,rcy=486,rR=112;
 const maxV=Math.max(10,...endVals,...startVals);
 const axMax=i=>hasPanel&&r.caps&&r.caps[i]>0&&r.caps[i]<=120?Math.max(r.caps[i],endVals[i],10):maxV;
 const rpt=(i,f)=>{const a=-Math.PI/2+(i*2*Math.PI)/9;return [rcx+rR*f*Math.cos(a),rcy+rR*f*Math.sin(a)]};
 ctx.strokeStyle=line;ctx.lineWidth=1;
 for(const f of [0.25,0.5,0.75,1]){
  ctx.beginPath();
  for(let i=0;i<9;i++){const [x,y]=rpt(i,f);i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
  ctx.closePath();ctx.stroke();
 }
 for(let i=0;i<9;i++){const [x,y]=rpt(i,1);ctx.beginPath();ctx.moveTo(rcx,rcy);ctx.lineTo(x,y);ctx.stroke()}
 if(hasPanel){
  ctx.beginPath();
  for(let i=0;i<9;i++){const [x,y]=rpt(i,Math.max(0.06,Math.min(1,startVals[i]/axMax(i))));i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
  ctx.closePath();ctx.fillStyle='rgba(123,148,140,0.18)';ctx.fill();ctx.setLineDash([5,4]);ctx.strokeStyle='#7b948c';ctx.lineWidth=2;ctx.stroke();ctx.setLineDash([]);
 }
 ctx.beginPath();
 for(let i=0;i<9;i++){const [x,y]=rpt(i,Math.max(0.06,Math.min(1,endVals[i]/axMax(i))));i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
 ctx.closePath();ctx.fillStyle='rgba(19,105,85,0.28)';ctx.fill();ctx.strokeStyle=leaf;ctx.lineWidth=2.5;ctx.stroke();
 for(let i=0;i<9;i++){
  const [x,y]=rpt(i,Math.max(0.06,Math.min(1,endVals[i]/axMax(i))));
  const hitCap=hasPanel&&r.caps&&endVals[i]>=r.caps[i];
  ctx.beginPath();ctx.arc(x,y,hitCap?5:3.5,0,Math.PI*2);ctx.fillStyle=hitCap?gold:leaf;ctx.fill();
  const [lx,ly]=rpt(i,1.22);
  ctx.fillStyle=hitCap?gold:ink;ctx.font='600 14px system-ui,sans-serif';ctx.textAlign='center';
  ctx.fillText(names[i]+(hitCap?'★':''),lx,ly+5);
 }

 // 9 stat tiles on right (3x3)
 const sx0=344,sy0=336,sw=104,sh=92,sg=10;
 for(let i=0;i<9;i++){
  const col=i%3,row=Math.floor(i/3);
  const x=sx0+col*(sw+sg),y=sy0+row*(sh+sg);
  const hitCap=hasPanel&&r.caps&&endVals[i]>=r.caps[i];
  rrect(x,y,sw,sh,11);ctx.fillStyle=hitCap?(dark?'#3a311e':'#fcf5e6'):(dark?'#122725':'#f5f7f2');ctx.fill();
  ctx.strokeStyle=hitCap?gold:line;ctx.lineWidth=1.2;ctx.stroke();
  ctx.textAlign='left';ctx.fillStyle=soft;ctx.font='600 14px system-ui,sans-serif';
  ctx.fillText(names[i]+(hitCap?' 满':''),x+10,y+24);
  ctx.fillStyle=ink;ctx.font='700 22px system-ui,sans-serif';
  ctx.fillText(hasPanel?String(endVals[i]):('+'+r.totalGains[i]),x+10,y+54);
  ctx.fillStyle=leaf;ctx.font='600 13px system-ui,sans-serif';
  ctx.fillText(hasPanel?('+'+r.totalGains[i]+(r.caps?' / '+r.caps[i]:'')):'累计涨点',x+10,y+78);
 }

 // Key milestones card
 rrect(24,680,672,240,18);ctx.fillStyle=card;ctx.fill();ctx.strokeStyle=line;ctx.lineWidth=1.5;ctx.stroke();
 ctx.textAlign='left';ctx.fillStyle=ink;ctx.font='700 20px system-ui,sans-serif';
 ctx.fillText('关键换职与考试节点',46,716);
 const actions=workshopMilestones(r);
 ctx.font='500 16px system-ui,sans-serif';
 if(!actions.length){
  ctx.fillStyle=soft;ctx.fillText('全程保持 '+description(current(s))+' 升级，无需考试与换职。',46,756);
 }else{
  actions.slice(0,6).forEach((lineTxt,idx)=>{
   const ly=752+idx*28;
   ctx.fillStyle=leaf;ctx.fillText('◆',46,ly);
   ctx.fillStyle=ink;ctx.fillText(lineTxt.slice(0,44),68,ly);
  });
  if(actions.length>6){
   ctx.fillStyle=soft;ctx.font='400 14px system-ui,sans-serif';
   ctx.fillText('… 另有 '+(actions.length-6)+' 处操作节点，详见应用内时间轴',68,908);
  }
 }

 // Footer
 ctx.textAlign='center';ctx.fillStyle=soft;ctx.font='500 14px system-ui,sans-serif';
 ctx.fillText('纹章助手 · 本机生成 · 结果请以游戏实机为准',W/2,956);
 return cv;
}

function generateShareCardDataUrl(r){
 try{
  return drawShareCardCanvas(r,true).toDataURL('image/png');
 }catch{
  return drawShareCardCanvas(r,false).toDataURL('image/png');
 }
}

function openShareCardModal(){
 const w=wsInit();
 if(!w.result)return toast('请先生成培养路线');
 const r=w.result;
 const pngUrl=generateShareCardDataUrl(r);
 const summaryText=buildWorkshopTextSummary(r);
 const fname='EmblemGrowth-'+who(s).replace(/[^\w\u4e00-\u9fa5-]/g,'_')+'-Lv'+r.endLevel+'.png';
 openP9Modal('离线培养战报卡片',
  '<p class="hint">由本机离线绘制，零网络请求。可长按/下载图片分享，或一键复制下方纯文本摘要。</p>'+
  '<div class="shareCardBox"><img id="shareCardPreview" src="'+pngUrl+'" alt="离线培养战报卡片"></div>'+
  '<div class="grid two" style="margin-top:10px">'+
   '<a class="primary shareDlBtn" id="shareCardDownload" href="'+pngUrl+'" download="'+txt(fname)+'">保存 PNG 图片</a>'+
   '<button type="button" class="secondary" id="shareCopyBtn" onclick="copyWorkshopSummary()">复制文本摘要</button>'+
  '</div>'+
  '<label style="display:block;margin-top:10px">纯文本路线摘要<textarea id="shareTextOut" rows="4" readonly>'+txt(summaryText)+'</textarea></label>');
}
