'use strict';

// Only these six planning preferences can come from a language model.
function aiDefaults(profile){
 const saved=effectiveSwapMode(profile);
 const fixed=saved==='none'&&(profile.swapMode==='none'||profile.examAdvice===false);
 const mode=fixed?'fixed':saved==='single'||profile.examAdvice===false?'owned':'smart';
 const excludeJobs=(profile.atlasExcluded||[]).map(code=>catalog.jobs.find(j=>j.code===code).name);
 return {targetLevel:Math.min(99,levelOf(profile)+profile.levels),tickets:profile.tickets,
  swaps:fixed?0:profile.swaps??(saved==='single'?0:3),mode,weights:profile.weights.slice(),excludeJobs}
}

function aiPrepare(profile,intent){
 const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 if(!integer(profile?.seed,0,2147483647))throw Error('请先确定当前种子');
 const level=levelOf(profile);
 if(!integer(level,1,98))throw Error('已达满级，无法继续规划');
 if(profile.goal)throw Error('请先完成或结束已采用的路线');
 // branchOf falls back to the active branch for stale profiles. Never borrow its stock.
 if(!archive?.branches?.some(b=>b.id===profile.branchId))throw Error('档案分支已变化，请重新选择档案');
 const fields=['targetLevel','tickets','swaps','mode','weights','excludeJobs'];
 if(!intent||typeof intent!=='object'||Array.isArray(intent)||Object.keys(intent).length!==fields.length||
    !fields.every(key=>Object.prototype.hasOwnProperty.call(intent,key)))throw Error('规划条件缺失或包含不支持的字段');
 const {targetLevel,tickets,swaps,mode,weights,excludeJobs}=intent;
 if(!integer(targetLevel,level+1,99))throw Error('目标等级须为 '+(level+1)+' 至 99 的整数');
 if(!integer(tickets,0,40))throw Error('考试次数须为 0 至 40 的整数');
 if(!integer(swaps,0,20))throw Error('换职次数须为 0 至 20 的整数');
 if(!['smart','owned','fixed'].includes(mode))throw Error('请选择智能考证、已取得职业或固定职业');
 if(!Array.isArray(weights)||weights.length!==9||![...weights].every(v=>integer(v,0,100))||!weights.some(Boolean))
  throw Error('九项权重须为 0 至 100 的整数，且至少一项大于 0');
 if(!Array.isArray(excludeJobs)||excludeJobs.length>catalog.jobs.length)throw Error('请核对排除职业名单');

 const kit=draftKit(profile),excluded=new Set(profile.atlasExcluded||[]),warnings=[];
 for(const name of excludeJobs){
  const index=catalog.jobs.findIndex(j=>j.name===name),job=catalog.jobs[index];
  if(!job)throw Error('请使用职业图鉴中的完整名称');
  if(excluded.has(job.code))continue;
  if(job.certificate<0)throw Error('初始身份不能加入考证排除名单');
  if(kit.jobs.includes(index))throw Error('已取得「'+name+'」资格，不能在考证名单中排除');
  excluded.add(job.code)
 }

 const fixed=mode==='fixed',smart=mode==='smart',levels=targetLevel-level;
 // Even in smart mode the executable route can only equip owned jobs.
 const draft={...clone(profile),levels,tickets,swaps:fixed?0:swaps,weights:weights.slice(),
  swapMode:fixed?'none':'kit',examAdvice:smart,atlasExcluded:[...excluded]};
 const conditions=aiDefaults(draft);
 if(fixed&&swaps)warnings.push('固定职业时，换职次数按 0 次计算。');
 if(draft.swaps>levels)warnings.push('本次只升 '+levels+' 级，最多可换职 '+levels+' 次。');
 if(!fixed&&effectiveSwapMode(profile)==='single')warnings.push('本方案比较所有已取得的配装，原指定备选会保留。');
 const limits=effectiveLimits(profile);
 if(tickets&&!limits?.stock)warnings.push('未登记普通证库存，普通证仅按考试次数试算。');
 if(limits?.stock&&limits.stock[limits.tier]<tickets)
  warnings.push('跳点考试使用'+tierLabels[limits.tier]+'，库存仅够 '+limits.stock[limits.tier]+' 次。');
 if(smart){
  if(!tickets||!swaps)warnings.push('考试或换职次数为 0，未比较考取新职业的路线。');
  else if(!kit.stage)warnings.push('尚未设置篇章，仅比较已取得职业。')
 }
 return {draft,conditions,warnings}
}

async function aiPreview(prepared,valid=()=>true){
 if(!valid())return null;
 const {draft:p,conditions}=prepared,warnings=prepared.warnings.slice();
 if(!archive?.branches?.some(b=>b.id===p.branchId))return null;
 const {levels,tickets,swaps,swapMode,weights,unit,seed}=p;
 const limits=effectiveLimits(p),kit=atlasKit(draftKit(p),p);
 const opts=buildPlanRpc(p,{levels,tickets,swaps,swapMode,weights,limits});
 const {route,pool=null,limited}=await rpc('plan',{...opts,aiPreview:true});
 if(!valid())return null;
 const result={route,pool,limited,best:null,owned:null,warnings};
 if(conditions.mode==='owned'&&swaps&&pool?.length===1)warnings.push('当前只有一套可用配装。');
 if(conditions.mode!=='smart'||!kit.stage||!tickets||!swaps)return result;

 // As in examForecast, compare qualification routes against the same timeline
 // with owned jobs only. The independent plan above can use exams to skip rolls.
 const basis={unit,level:levelOf(p),seed,floor:liveFloor(p),current:current(p,kit),kit,weights,tickets,limits};
 const args={aiPreview:true,basis,end:conditions.targetLevel,points:[],unlimited:false,smartChanges:swaps};
 const best=await rpc('timeline',args);
 if(!valid())return null;
 if(!best.rows.some(r=>r.threshold!=null))return result;
 const owned=await rpc('timeline',{...args,ownedOnly:true});
 if(!valid())return null;
 if(best.score>owned.score){result.best=best;result.owned=owned}
 return result
}
