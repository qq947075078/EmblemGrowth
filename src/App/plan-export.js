'use strict';

// Rebuild from the saved profiles, never from a potentially unsaved form or
// another character's current result. This module makes calculation calls only.
async function buildTeamReport(profiles){
 if(!Array.isArray(profiles)||!profiles.length)throw Error('没有可导出的档案');
 const source=archive,lines=['纹章助手 · 升级记录与规划路线',nowText()+'　共 '+profiles.length+' 份档案',
  '本文件供查阅。换机或恢复进度请使用 JSON 备份。规划按导出时已保存的条件计算，不含未保存的编辑。',
  '属性顺序　'+names.join(' / ')];
 if(profiles.length>1)lines.push('每个角色按可用库存单独试算。共用证书时，请核对全队总消耗。');
 const clean=value=>String(value).replace(/[\r\n\t\u2028\u2029]+/g,' ');
 const stats=values=>values.join(' / ');
 const gains=values=>fmt(values).replaceAll('　',' ');
 const gear=c=>description(c)+(c.bonus?' · '+skillNames[c.bonus]:'');
 const levelText=(lv,c,v)=>'Lv.'+lv+' → '+(lv+1)+'　'+gear(c)+'　'+gains(v);
 const jobName=id=>catalog.jobs[id].name;
 const codeName=code=>catalog.jobs.find(j=>j.code===code)?.name||'未知职业';
 const sumGains=rows=>names.map((_,i)=>rows.reduce((sum,a)=>sum+a[i],0));
 const accuracy=limited=>limited?'近似搜索，可能有更优路线':'已比较当前候选';
 const modeNames={none:'固定职业',single:'指定备选',kit:'已取得职业',all:'全职业试算'};
 const errorMessage=e=>clean(e?.message||'数据不完整，请在应用中核对').slice(0,180);

 function totals(values,limits){
  lines.push('预计总涨点　'+gains(values));
  if(limits?.stats)lines.push('预计基本值　'+stats(limits.stats.map((v,i)=>v+values[i])))
 }
 function history(p,branch){
  let lv=p.base;
  if(p.baseStats)lines.push('Lv.'+p.base+' 起始基本值　'+stats(p.baseStats));
  if(p.rows.length){
   lines.push('','【反解观测】'+gear(spec(p))+' · '+p.rows.length+' 次'+(p.position==='start'?' · 已回到观测起点，以下观测不计入当前等级':''));
   for(const row of p.rows){
    lines.push('Lv.'+lv+' → '+(lv+1)+'　'+gains(row));
    lv++
   }
   if(p.position==='start')lv=p.base
  }
  if(!p.done.length){lines.push('尚无后续确认的升级或考试记录。');return}
  const ledger=new Map((branch.ledger||[]).map(tx=>[tx.id,tx]));
  lines.push('','【后续记录】按实际确认顺序');
  for(let i=0;i<p.done.length;i++){
   const action=p.done[i],after=p.done[i+1]||p,record=action.record;
   const panel=action.limits?.stats,next=after.limits?.stats;
   const change=panel&&next?next.map((v,k)=>v-panel[k]):null;
   const delta=change?.some(Boolean)?'　相邻基本值变化 '+change.map((v,k)=>v?names[k]+(v>0?'+':'')+v:'').filter(Boolean).join(' '):'';
   const seed='　种子 '+action.seed+' → '+after.seed;
   if(action.exam){
    const detail=record?jobName(record.job)+(record.passed?'（通过）':'（未通过）'):ledger.get(action.txId)?.note;
    lines.push('Lv.'+lv+'　考试　'+(detail?clean(detail):'未记录具体职业或结果')+delta+seed)
   }else{
    if(action.skips)lines.push('Lv.'+lv+'　升级前补记考试 '+action.skips+' 次');
    const info=record?jobName(record.job)+'　'+gains(record.gains):'旧记录未单独保存涨点'+delta;
    lines.push('Lv.'+lv+' → '+(lv+1)+'　'+info+seed);lv++
   }
  }
 }

 function templates(p){
  if(p.timeline){
   const t=p.timeline;
   lines.push('','【已保存的培养节点】目标 Lv.'+t.end+(t.unlimited?' · 不限证书和次数':' · 按库存与预算'));
   for(const point of t.points){
    const jobs=point.jobs.map(codeName).join('、');
    lines.push('Lv.'+point.level+'　'+stages[point.stage]+' · 名声 '+point.fame+(jobs?' · 新增 '+jobs:'')+(point.supply?.some(Boolean)?' · 预计补给 '+stats(point.supply):''))
   }
   if(t.reference)lines.push('保存时预计'+(t.reference.panel?'基本值':'总涨点')+'　'+stats(t.reference.final))
  }
  if(!p.savedPlans?.length)return;
  lines.push('','【工作台已保存方案】下列为保存时的摘要，进度变化后应重新计算。');
  for(const sp of p.savedPlans){
   const z=sp.summary;
   lines.push(clean(sp.name)+(sp.mode==='plan'?' · '+wsRouteName(sp):'')+'　Lv.'+sp.startLevel+' → '+sp.endLevel+' · 种子 '+sp.seed+' · 考试 '+z.exams+' 次 · 换职 '+z.changes+' 次'+(z.limited?' · 近似':''),
    '  '+(z.jobSummary?clean(z.jobSummary)+'　':'')+gains(z.totalGains))
  }
 }

 async function adopted(p,basis){
  const g=p.goal,waits=g.waits.slice(g.index),horizon=waits.length;
  const title=g.manual?'手动路线':g.training?'培养目标':g.outfit?'配装路线':goalNames[g.kind];
  lines.push('','【已采用 · '+title+'】已升 '+g.index+' / '+g.waits.length+' 级'+(g.limited?' · 近似':''));
  if(!horizon){lines.push('路线已完成。');return}
  if(total(waits)>availableExams(p)){lines.push('剩余考试需要 '+total(waits)+' 次，当前预算或库存不足，请重新规划。');return}
  const {level,kit,limits}=basis;
  const tier=g.resourceTier??limits?.tier;
  if(total(waits))lines.push('剩余考试 '+total(waits)+' 次'+(tier!=null?' · '+tierLabels[tier]:'')+'。考试后按实际结果核对面板。');
  if(g.manual||g.outfit){
   const outfit=g.outfit&&effectiveMount(g.outfit,p.unit,kit);
   const scheduled=outfit?Array(horizon).fill(outfit):g.manual.gear.slice(g.index);
   const r=await rpc('manual',{...basis,horizon,waits,gear:scheduled});
   if(!r.allOwned)lines.push('当前配装资格不足，以下仅供核对。');
   if(outfit&&r.rows.some(step=>step.items<g.minimum||g.required.some(i=>!step.gains[i])))lines.push('配装已不满足原涨点目标，请重新规划。');
   let lv=level;
   for(const step of r.rows)lines.push(step.exam?'Lv.'+lv+'　考试 · 门槛 '+step.pass+'%':levelText(lv++,step.config,step.gains));
   totals(r.totalGains,limits);
   return
  }
  const parts=remainingParts(g);
  let configs,rows;
  if(g.training){
   const t=g.training,route=t.gear.slice(g.index).map((c,i)=>({...c,wait:waits[i]}));
   const r=await rpc('training',{basis,targets:t.targets,hard:t.hard,parts,endLevel:t.end,swaps:t.swaps,route,anchor:t.anchor});
   if(r.hardGap)lines.push('必达属性仍差 '+r.hardGap+' 点，请重新规划。');
   configs=route.map(c=>{
    const mount=catalog.jobs[c.job].animals.find(a=>a.id===c.animal);
    const animal=mount&&mountAllowed(mount,p.unit,kit)?c.animal:'';
    return {...c,animal,bond:kit.mounts.find(m=>m.id===animal)?.bond||0}
   });
   rows=r.gains
  }else{
   const r=await rpc('goals',{seed:p.seed,rates:basis.current.rates,floor:liveFloor(p),limits:routeLimits(p),weights:p.weights,tickets:p.tickets,
    minimum:g.minimum,required:g.required,parts,waits,perfect:g.kind==='perfect'});
   if(!r.valid)lines.push('剩余路线已不满足原目标，请重新规划。');
   configs=Array(horizon).fill(basis.current);
   rows=r.gains
  }
  rows.forEach((v,i)=>{
   if(waits[i])lines.push('Lv.'+(level+i)+'　先考试 '+waits[i]+' 次');
   lines.push(levelText(level+i,configs[i],v))
  });
  totals(sumGains(rows),limits)
 }

 async function forecast(basis,levels,changes){
  if(!basis.kit.stage||!basis.tickets||!changes||!basis.weights.some(Boolean))return;
  const args={basis,end:basis.level+levels,points:[],unlimited:false,smartChanges:changes};
  const best=await rpc('timeline',args);
  if(!best.rows.some(row=>row.threshold!=null))return;
  const owned=await rpc('timeline',{...args,ownedOnly:true});
  if(best.score<=owned.score)return;
  lines.push('','【考证转职建议】考试 '+best.exams+' 次 · 换职 '+best.changes+' 次 · '+accuracy(best.limited),
   '相对只换已取得职业，得分 '+owned.score+' → '+best.score+'。假定熟练度足够，通过后立即换职。请在游戏中核对合格率。');
  best.rows.forEach((row,i)=>{
   const lv=basis.level+i,j=catalog.jobs[row.config.job];
   if(row.threshold!=null)lines.push('Lv.'+lv+'　考取 '+j.name+' · '+tierLabels[j.certificate]+' ×1 · 合格率至少 '+row.threshold+'%'+(row.ceiling<100?' · 等级上限 '+row.ceiling+'%':''));
   lines.push(levelText(lv,row.config,row.step.gains))
  });
  totals(best.gains,basis.limits)
 }

 async function automatic(p,basis){
  const {level,kit,limits}=basis,mode=effectiveSwapMode(p),levels=Math.min(99-level,p.levels);
  const swaps=p.swaps??(['kit','all'].includes(mode)?3:0);
  lines.push('','【自动规划】Lv.'+level+' → '+(level+levels)+' · '+modeNames[mode]+' · 考试预算 '+p.tickets+' 次',
   '以下方案分别从当前种子出发，不能连续执行。未预支考试通过时的面板补正。');
  try{if(p.examAdvice!==false)await forecast(basis,levels,mode==='none'?3:swaps)}
  catch(e){lines.push('考证试算未完成。'+errorMessage(e))}
  const r=await rpc('plan',buildPlanRpc(p,{levels,limits,tickets:p.tickets,weights:p.weights,spare:p.spare,swaps,swapMode:mode}));
  const option=t=>r.pool?r.pool[t.choiceIndex??0]:t.alternate?effectiveMount(p.spare,p.unit,kit):basis.current;
  const exams=r.route.steps.filter(t=>t.exam).length;
  lines.push('','【独立升级路线】考试 '+exams+' 次 · 得分 '+r.route.score+' · '+accuracy(r.limited));
  if(exams)lines.push('此处考试仅用于跳过涨点，不指定报考职业。'+(limits?.stock?'每次计入 '+tierLabels[limits.tier]+' ×1。':''));
  const missing=new Set();
  let lv=level;
  for(const step of r.route.steps){
   if(step.exam){lines.push('Lv.'+lv+'　考试 · 门槛 '+step.pass+'%');continue}
   const c=option(step);
   if(!kit.jobs.includes(c.job)||c.animal&&!kit.mounts.some(m=>m.id===c.animal&&m.bond===c.bond))missing.add(gear(c));
   lines.push(levelText(lv++,c,step.gains))
  }
  if(missing.size)lines.push('仅供试算。尚须核实并登记 '+[...missing].join('、')+'。');
  totals(r.route.total,limits)
 }

 for(const [i,p] of profiles.entries()){
  const branch=branchOf(p),run=source.runs.find(r=>r.id===p.runId),level=levelOf(p);
  const tag=p.demo?'示例':p.trial||branch.kind==='trial'?'试算':'正式';
  lines.push('','━━━━━━━━━━━━━━━━━━━━', (i+1)+'　'+clean(who(p))+(p.nick?'（'+unitName(p.unit)+'）':'')+' · Lv.'+level+' · '+tag,
   clean(run?.name||'')+' / '+clean(branch.name)+'　'+gear(current(p)),
   '当前种子　'+(p.seed??'未确定')+' · '+seedSource(p));
  const kit=atlasKit(draftKit(p),p),limits=effectiveLimits(p);
  lines.push((kit.stage?stages[kit.stage]:'篇章未设置')+' · '+protagonistRoutes[kit.route||0]+(p.kit?' · 名声 '+kit.fame:'')+' · 保底 '+liveFloor(p),
   '职业资格　'+kit.jobs.map(jobName).join('、'),
   '成长率（%）　'+stats(current(p).rates),'权重　'+stats(p.weights));
  const excluded=kit.excluded?.filter(code=>!kit.jobs.some(j=>catalog.jobs[j].code===code));
  if(excluded?.length)lines.push('排除职业　'+excluded.map(codeName).join('、'));
  if(limits?.stats)lines.push('当前基本值　'+stats(limits.stats),'基本值上限　'+stats(limits.caps));
  if(limits?.minimums?.some(Boolean))lines.push('考试保底　'+stats(limits.minimums));
  lines.push((isSharedActive(p)?'共享库存':'个人库存')+'　'+(limits?.stock?limits.stock.map((n,j)=>tierLabels[j]+' '+n).join(' · '):'普通证未登记')+' · 战象兵专用证 '+kit.elephant);
  history(p,branch);
  const basis={unit:p.unit,level,seed:p.seed,floor:p.floor,current:current(p),kit,weights:p.weights,tickets:p.tickets,limits};
  try{
   if(p.seed==null)lines.push('尚未确定种子，无法推演后续路线。');
   else if(p.goal)await adopted(p,basis);
   else if(level>=99)lines.push('已满级。');
   else await automatic(p,basis)
  }catch(e){lines.push('路线计算未完成。'+errorMessage(e))}
  templates(p);
  if(archive!==source)throw Error('档案已变化，请重新导出')
 }
 return lines.join('\n')+'\n'
}
