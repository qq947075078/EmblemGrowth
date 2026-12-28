'use strict';
const ARCHIVE_VERSION=2;
const MAX_AUTO_CHECKPOINTS=80;
const SOFT_ARCHIVE_WARN_BYTES=6*1024*1024;
const legacyUnits=Array.from({length:64},(_,i)=>'U'+String(i+1).padStart(3,'0'));
let writing=Promise.resolve(),restoreBusy=false,uidSeq=0;
function uid(prefix){
 uidSeq=(uidSeq+1)%100000;
 return prefix+'_'+Date.now().toString(36)+'_'+uidSeq.toString(36)+'_'+Math.random().toString(36).slice(2,6)
}
function nowText(){
 const d=new Date(),p=n=>String(n).padStart(2,'0');
 return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds())
}
function levelOf(x){
 return x.base+(x.position==='start'?0:x.rows.length)+x.done.filter(a=>!a.exam).length
}
function rememberUnit(){
 const key=catalog.units[s.unit].portrait;
 archive.recent=[key,...(archive.recent||[]).filter(x=>x!==key)].slice(0,12)
}
function defaultInventory(){return {mode:'legacy',stock:[0,0,0,0],elephant:0,confirmedAt:null}}
function upgradeToV2(a,legacy){
 const stamp=nowText();
 const runId='run_1',branchId='br_1';
 a.runs=[{id:runId,name:'一周目',createdAt:stamp}];
 a.branches=[{
  id:branchId,runId,name:'主线存档',kind:'official',
  parentBranchId:null,sourceCheckpointId:null,createdAt:stamp,
  inventoryRev:0,inventory:defaultInventory(),ledger:[]
 }];
 const usedIds=new Set();
 a.files.forEach((x,i)=>{
  if(typeof x.id!=='string'||!x.id||usedIds.has(x.id))x.id='p_'+(i+1);
  usedIds.add(x.id);
  x.runId=runId;
  x.branchId=branchId;
  if(typeof x.trial!=='boolean')x.trial=!!(x.origin&&['partial','multiple','manual'].includes(x.origin)&&/^试算/.test(x.nick||''));
 });
 a.activeRunId=runId;
 a.activeBranchId=branchId;
 a.activeProfileId=a.files[a.index].id;
 a.checkpoints=[];
 a.schemaVersion=ARCHIVE_VERSION;
 return a
}
function matchesSpend(profile,step,tx){
 const spend=step.sharedSpend;
 if(!spend||!tx||tx.profileId!==profile.id||tx.branchId!==profile.branchId||tx.tier!==spend.tier)return false;
 const count=step.exam?1:step.skips;
 return count>0&&tx.delta===-count&&
  (step.exam?['exam','qual_exam'].includes(tx.kind):tx.kind==='align_exam')&&
  spend.count===(tx.tier===4?0:count)&&spend.elephant===(tx.tier===4?count:0)
}
// Disk v3 shares checkpoint profiles by exact content. Live profiles stay separate.
// Every save is self-contained; rolling history and checkpoint order are independent.
const STORAGE_VERSION=3,EXPORT_BYTES=8*1024*1024;
function packArchive(a){
 const profilePool=[],byText=new Map(),byObject=new Map();
 function ref(profile){
  if(byObject.has(profile))return byObject.get(profile);
  const key=JSON.stringify(profile);
  if(!byText.has(key)){
   byText.set(key,profilePool.length);
   profilePool.push(profile)
  }
  const id=byText.get(key);byObject.set(profile,id);return id
 }
 const checkpoints=a.checkpoints.map(({profiles,...cp})=>({...cp,profileRefs:profiles.map(ref)}));
 return {...a,schemaVersion:STORAGE_VERSION,checkpoints,profilePool}
}
function unpackArchive(a){
 if(a?.schemaVersion!==STORAGE_VERSION){
  if(a&&Object.hasOwnProperty.call(a,'profilePool'))throw Error('检查点格式与档案版本不符');
  return a
 }
 const pool=a.profilePool,used=new Set();
 if(!Array.isArray(pool)||pool.length>50000||!Array.isArray(a.checkpoints)||a.checkpoints.length>500)
  throw Error('检查点索引表异常');
 for(const cp of a.checkpoints){
  if(!cp||typeof cp!=='object'||Array.isArray(cp)||'profiles' in cp||!Array.isArray(cp.profileRefs)||!cp.profileRefs.length||cp.profileRefs.length>100)
   throw Error('检查点成员索引异常');
  cp.profiles=cp.profileRefs.map(id=>{
   if(!Number.isInteger(id)||id<0||id>=pool.length)throw Error('检查点引用不存在');
   used.add(id);return pool[id]
  });
  delete cp.profileRefs
 }
 if(used.size!==pool.length)throw Error('存在未引用的检查点档案');
 delete a.profilePool;a.schemaVersion=ARCHIVE_VERSION;
 return a
}
function archiveCopy(a){
 return unpackArchive(clone(a?.schemaVersion===ARCHIVE_VERSION&&Array.isArray(a.checkpoints)?packArchive(a):a))
}
function backupBytes(wire){return new TextEncoder().encode(JSON.stringify(wire)).byteLength}
function archivePayload(data){
 const wire=packArchive(data),size=backupBytes(wire);
 if(size>EXPORT_BYTES)toast('存档超过 8 MiB 导出上限，本地仍可保存。请在「更多」管理检查点。');
 else if(size>=SOFT_ARCHIVE_WARN_BYTES)toast('备份已达 6 MiB，请及时导出或管理未标记检查点');
 return wire
}
function validateArchive(raw,external=false,detached=false){
 const a=typeof raw==='string'?unpackArchive(JSON.parse(raw)):detached?unpackArchive(raw):archiveCopy(raw);
 const valid=(ok,why='档案结构或数值异常')=>{if(!ok)throw Error(why)};
 const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 const array=(v,n,min,max)=>Array.isArray(v)&&v.length===n&&v.every(x=>integer(x,min,max));
 const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
 const idStr=v=>typeof v==='string'&&v.length>0&&v.length<=64;
 const seedOk=v=>integer(v,0,2147483647);
 valid(obj(a)&&Array.isArray(a.files)&&a.files.length&&integer(a.index,0,a.files.length-1));
 const hasSchema=Object.hasOwnProperty.call(a,'schemaVersion');
 const legacy=!hasSchema;
 valid((legacy&&!('version' in a))||a.schemaVersion===1||a.schemaVersion===ARCHIVE_VERSION,'不支持此档案版本，请使用对应版本的应用');
 if(legacy||a.schemaVersion===1)upgradeToV2(a,legacy);
 const index=new Map(catalog.units.map((u,i)=>[u.portrait,i]));
 a.recent??=[];
 valid(Array.isArray(a.recent)&&a.recent.length<=12&&a.recent.every(id=>index.has(id)));
 // Validate runs
 valid(Array.isArray(a.runs)&&a.runs.length>0&&a.runs.length<=50,'周目数据异常');
 const runIds=new Set();
 for(const r of a.runs){
  valid(obj(r)&&idStr(r.id)&&!runIds.has(r.id)&&typeof r.name==='string'&&r.name.trim().length>0&&r.name.length<=40,'周目编号或名称异常');
  valid(typeof r.createdAt==='string'&&r.createdAt.length<=40,'周目时间异常');
  runIds.add(r.id)
 }
 function checkList(list,refs){
  if(list!=null)valid(Array.isArray(list)&&list.length<=refs.length&&new Set(list).size===list.length&&list.every(id=>refs.includes(id)),'职业图鉴进度异常')
 }
 const questKeys=catalog.quests.map(q=>q.key),jobCodes=catalog.jobs.map(j=>j.code);
 // Validate branches & ledgers
 valid(Array.isArray(a.branches)&&a.branches.length>0&&a.branches.length<=200,'分支数据异常');
 const branchMap=new Map();
 for(const b of a.branches){
  valid(obj(b)&&idStr(b.id)&&!branchMap.has(b.id)&&runIds.has(b.runId),'分支归属异常');
  valid(typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=40,'分支名称异常');
  valid(['official','trial'].includes(b.kind),'分支类型异常');
  valid(b.parentBranchId===null||idStr(b.parentBranchId),'父分支引用异常');
  valid(b.sourceCheckpointId===null||idStr(b.sourceCheckpointId),'来源检查点引用异常');
  valid(typeof b.createdAt==='string'&&b.createdAt.length<=40,'分支时间异常');
  valid(integer(b.inventoryRev??0,0,1000000000),'库存版本号异常');
  b.inventoryRev??=0;
  checkList(b.questLog,questKeys);
  validateInventory(b.inventory);
  branchMap.set(b.id,b)
 }
 function validateInventory(inv){
  valid(obj(inv)&&['legacy','shared'].includes(inv.mode)&&array(inv.stock,4,0,999)&&integer(inv.elephant,0,999),'库存结构异常');
  valid(inv.confirmedAt===null||typeof inv.confirmedAt==='string'&&inv.confirmedAt.length<=40,'库存确认时间异常');
  if(inv.mode==='shared')valid(typeof inv.confirmedAt==='string'&&inv.confirmedAt.length>0,'共享库存缺少确认记录')
 }
 function validateSnapshotPair(pair){
  valid(obj(pair)&&array(pair.stock,4,0,999)&&integer(pair.elephant,0,999),'流水余额快照异常')
 }
 const branchLedgerMaps=new Map();
 const validLedgerKinds=['enable_shared','audit','exam','qual_exam','align_exam','undo','restore_branch','promote_trial'];
 for(const b of a.branches){
  if(b.parentBranchId!=null)valid(b.parentBranchId!==b.id&&branchMap.has(b.parentBranchId),'父分支不存在');
  valid(Array.isArray(b.ledger)&&b.ledger.length<=5000,'库存流水异常');
  const txMap=new Map();
  for(let i=0;i<b.ledger.length;i++){
   const tx=b.ledger[i];
   valid(obj(tx)&&idStr(tx.id)&&!txMap.has(tx.id)&&tx.branchId===b.id,'流水编号或归属异常');
   valid(validLedgerKinds.includes(tx.kind)&&typeof tx.when==='string'&&tx.when.length<=40,'流水类型异常');
   valid(tx.profileId===null||idStr(tx.profileId),'流水档案引用异常');
   valid(typeof tx.profileName==='string'&&tx.profileName.length<=128,'流水角色名异常');
   valid(integer(tx.tier,-1,4)&&integer(tx.delta,-999,999),'流水档位或数量异常');
   validateSnapshotPair(tx.before);
   validateSnapshotPair(tx.after);
   if(tx.tier>=0&&tx.tier<=3){
    valid(tx.after.stock[tx.tier]===tx.before.stock[tx.tier]+tx.delta,'流水普通证加减不一致');
    for(let k=0;k<4;k++)if(k!==tx.tier)valid(tx.after.stock[k]===tx.before.stock[k],'流水其他档位异常变动');
    valid(tx.after.elephant===tx.before.elephant,'流水战象证异常变动')
   }else if(tx.tier===4){
    valid(tx.after.elephant===tx.before.elephant+tx.delta,'流水战象证加减不一致');
    for(let k=0;k<4;k++)valid(tx.after.stock[k]===tx.before.stock[k],'流水普通证异常变动')
   }
   valid(tx.refTxId===null||txMap.has(tx.refTxId),'流水关联交易不存在');
   valid(tx.undoneBy===null||idStr(tx.undoneBy),'流水撤回标记异常');
   valid(typeof tx.note==='string'&&tx.note.length<=160,'流水备注异常');
   if(['exam','qual_exam','align_exam'].includes(tx.kind)){
    valid(tx.profileId!==null&&tx.tier>=0&&tx.delta<0&&tx.refTxId===null,'支出流水缺少档案或数量异常')
   }
   if(tx.kind==='undo'){
    const original=txMap.get(tx.refTxId)?.tx;
    valid(original&&['exam','align_exam','qual_exam'].includes(original.kind)&&original.undoneBy===tx.id&&
     original.profileId===tx.profileId&&original.tier===tx.tier&&original.delta===-tx.delta,'返还与原交易不匹配')
   }
   txMap.set(tx.id,{tx,index:i})
  }
  for(const {tx,index:idx} of txMap.values()){
   if(tx.undoneBy!=null){
    const rev=txMap.get(tx.undoneBy);
    valid(rev&&rev.index>idx&&rev.tx.kind==='undo'&&rev.tx.refTxId===tx.id,'流水撤回关联不一致')
   }
  }
  branchLedgerMaps.set(b.id,txMap)
 }
 function validateProfile(x,isSnapshot){
  valid(obj(x));
  if(legacy&&!isSnapshot){valid(integer(x.unit,0,legacyUnits.length-1));x.unitKey=legacyUnits[x.unit]}
  valid(index.has(x.unitKey),'角色编号不存在，已保留原档');
  x.unit=index.get(x.unitKey);
  valid(idStr(x.id)&&runIds.has(x.runId)&&branchMap.has(x.branchId),'档案实例归属异常');
  const br=branchMap.get(x.branchId);
  valid(br.runId===x.runId,'档案与分支周目不一致');
  if(x.timeline!=null){
   const t=x.timeline;
   valid(obj(t)&&integer(t.end,2,99)&&typeof t.unlimited==='boolean'&&Array.isArray(t.points)&&t.points.length<=12,'培养节点异常');
   if(t.targets!=null)valid(array(t.targets,9,0,999),'分阶段属性目标异常');
   if(t.hard!=null)valid(Array.isArray(t.hard)&&t.hard.length<=9&&array(t.hard,t.hard.length,0,8),'分阶段必达属性异常');
   if(t.allowExtraExam!=null)valid(typeof t.allowExtraExam==='boolean','额外考试开关异常');
   if(t.extraExamTier!=null)valid(integer(t.extraExamTier,0,4),'额外考试档位异常');
   if(t.reference!=null){
    const r=t.reference;
    valid(obj(r)&&integer(r.level,1,t.end-1)&&typeof r.panel==='boolean'&&array(r.final,9,0,999)&&array(r.weights,9,0,100),'原计划对照数据异常')
   }
   let last=0,stage=1,fame=0;
   for(const m of t.points){
    valid(obj(m)&&integer(m.level,last+1,t.end-1)&&integer(m.stage,stage,5)&&integer(m.fame,fame,99)&&Array.isArray(m.jobs),'培养节点顺序异常');
    if(m.supply!=null)valid(array(m.supply,5,0,999),'预计补给异常');
    checkList(m.jobs,jobCodes);last=m.level;stage=m.stage;fame=m.fame
   }
  }
  if(x.savedPlans!=null){
   valid(Array.isArray(x.savedPlans)&&x.savedPlans.length<=12,'培养方案数量异常');
   const spIds=new Set();
   for(const sp of x.savedPlans){
    valid(obj(sp)&&idStr(sp.id)&&!spIds.has(sp.id)&&typeof sp.name==='string'&&sp.name.trim().length>0&&sp.name.length<=40,'培养方案名称异常');
    valid(['timeline','plan','training','free'].includes(sp.mode),'培养方案模式异常');
    valid(typeof sp.createdAt==='string'&&sp.createdAt.length<=40,'培养方案时间异常');
    valid(integer(sp.startLevel,1,98)&&integer(sp.endLevel,sp.startLevel+1,99)&&seedOk(sp.seed),'培养方案等级或种子异常');
    if(sp.routeKind!=null)valid(sp.mode==='plan'&&['forecast','plan'].includes(sp.routeKind),'工作台路线类别异常');
    valid(array(sp.weights,9,0,100),'培养方案权重异常');
    if(sp.targets!=null)valid(array(sp.targets,9,0,999),'培养方案目标异常');
    if(sp.hard!=null)valid(Array.isArray(sp.hard)&&sp.hard.length<=9&&array(sp.hard,sp.hard.length,0,8),'培养方案必达项异常');
    if(sp.allowExtraExam!=null)valid(typeof sp.allowExtraExam==='boolean','培养方案额外考试开关异常');
    if(sp.extraExamTier!=null)valid(integer(sp.extraExamTier,0,4),'培养方案额外考试档位异常');
    valid(typeof sp.unlimited==='boolean'&&integer(sp.tickets,0,40),'培养方案预算异常');
    if(sp.swapMode!=null)valid(['none','single','kit','all'].includes(sp.swapMode),'培养方案换职模式异常');
    if(sp.swaps!=null)valid(integer(sp.swaps,0,98),'培养方案换职次数异常');
    if(sp.scope!=null)valid(['current','kit','all'].includes(sp.scope),'培养方案范围异常');
    if(sp.points!=null){
     valid(Array.isArray(sp.points)&&sp.points.length<=12,'培养方案节点异常');
     let pLast=0,pStage=1,pFame=0;
     for(const pm of sp.points){
      valid(obj(pm)&&integer(pm.level,pLast+1,sp.endLevel-1)&&integer(pm.stage,pStage,5)&&integer(pm.fame,pFame,99)&&Array.isArray(pm.jobs),'培养方案节点顺序异常');
      if(pm.supply!=null)valid(array(pm.supply,5,0,999),'培养方案补给异常');
      checkList(pm.jobs,jobCodes);pLast=pm.level;pStage=pm.stage;pFame=pm.fame
     }
    }
    const sm=sp.summary;
    valid(obj(sm)&&integer(sm.score,0,1000000)&&array(sm.totalGains,9,0,999)&&array(sm.endPanel,9,0,999)&&
     integer(sm.exams,0,1000000)&&integer(sm.changes,0,999)&&typeof sm.limited==='boolean','培养方案摘要异常');
    if(sm.startPanel!=null)valid(array(sm.startPanel,9,0,999),'培养方案起始面板异常');
    if(sm.caps!=null)valid(array(sm.caps,9,1,999),'培养方案上限异常');
    if(sm.baselineScore!=null)valid(integer(sm.baselineScore,0,1000000),'培养方案基线分异常');
    if(sm.jobSummary!=null)valid(typeof sm.jobSummary==='string'&&sm.jobSummary.length<=160,'培养方案职业摘要异常');
    spIds.add(sp.id)
   }
  }
  checkList(x.questLog,questKeys);checkList(x.atlasExcluded,jobCodes);
  valid(typeof x.trial==='boolean','档案试算标记异常');
  if(x.legacyStock!=null)valid(array(x.legacyStock,4,0,999),'旧库存保留值异常');
  if(x.legacyElephant!=null)valid(integer(x.legacyElephant,0,999),'旧战象证保留值异常');
  const sharedFormal=br.kind==='official'&&br.inventory.mode==='shared'&&!x.trial;
  function config(c){
   valid(obj(c)&&integer(c.job,0,catalog.jobs.length-1)&&array(c.rates,9,0,200));
   const j=catalog.jobs[c.job];
   valid(!j.femaleOnly||catalog.units[x.unit].female,'职业与角色不符');
   valid(c.animal===''||j.animals.some(t=>t.id===c.animal),'坐骑与职业不符');
   valid(integer(c.bond,0,5)&&integer(c.bonus,0,3))
  }
  function state(t){
   valid(obj(t)&&integer(t.levels,1,98)&&integer(t.tickets,0,40));
   valid(t.seed==null||seedOk(t.seed));
   if(t.current!=null)config(t.current);
   if(t.spare!=null)config(t.spare);
   valid(integer(t.swaps??0,0,20));
   if(t.examAdvice!=null)valid(typeof t.examAdvice==='boolean');
   if(t.swapMode!=null)valid(['none','single','kit','all'].includes(t.swapMode));
   const m=t.limits;
   if(m!=null){
    valid(obj(m)&&integer(m.tier,0,3));
    if(m.stock!=null)valid(array(m.stock,4,0,999));
    if(m.stats!=null||m.caps!=null){
     valid(array(m.stats,9,0,999)&&array(m.caps,9,1,999)&&array(m.minimums,9,0,999));
     valid(m.stats.every((v,i)=>v<=m.caps[i]&&m.minimums[i]<=m.caps[i]))
    }
   }
   const k=t.kit;
   if(t.weights!=null)valid(array(t.weights,9,0,100));
   if(k!=null){
    valid(obj(k)&&integer(k.route??0,0,4),'主角路线无效');
    for(const list of [k.confirmed,k.inherited])if(list!=null)valid(Array.isArray(list)&&list.length<=catalog.jobs.length&&array(list,list.length,0,catalog.jobs.length-1)&&new Set(list).size===list.length,'可报考职业记录无效');
    valid(obj(k)&&integer(k.stage,0,5)&&integer(k.fame,0,99)&&integer(k.elephant,0,999));
    valid(integer(k.levels,1,98)&&integer(k.minimum,0,9)&&Array.isArray(k.required)&&k.required.length<=9&&array(k.required,k.required.length,0,8));
    valid(Array.isArray(k.jobs)&&k.jobs.length>0&&k.jobs.length<=catalog.jobs.length&&array(k.jobs,k.jobs.length,0,catalog.jobs.length-1)&&new Set(k.jobs).size===k.jobs.length);
    valid(k.jobs.every(i=>{
     const j=catalog.jobs[i],u=catalog.units[x.unit];
     return (!j.femaleOnly||u.female)&&(!j.mountType||!u.footOnly)&&
      (!k.stage||!([3,4].includes(j.certificate)&&k.stage<4||j.certificate===6&&k.stage<5))
    }));
    valid(Array.isArray(k.mounts)&&k.mounts.length<=22&&k.mounts.every(a=>obj(a)&&integer(a.bond,0,5)&&catalog.jobs.some(j=>j.animals.some(m=>m.id===a.id))));
    valid(new Set(k.mounts.map(a=>a.id)).size===k.mounts.length)
   }
   const g=t.goal;
   if(g!=null){
    valid(seedOk(t.seed)&&obj(g)&&['save','balance','max','perfect'].includes(g.kind));
    valid(Array.isArray(g.parts)&&integer(g.parts.length,1,98)&&array(g.parts,g.parts.length,1,98));
    const n=total(g.parts);
    if(g.outfit!=null){
     config(g.outfit);
     valid(k&&k.jobs.includes(g.outfit.job)&&g.parts.length===1&&Array.isArray(g.waits)&&g.waits.every(v=>v===0));
     valid(!g.outfit.animal||k.mounts.some(m=>m.id===g.outfit.animal&&m.bond===g.outfit.bond));
     const active=t.current||x;
     valid(k.jobs.includes(active.job)&&(!active.animal||k.mounts.some(m=>m.id===active.animal)));
     valid(!g.index||active.job===g.outfit.job&&active.animal===g.outfit.animal&&active.bond===g.outfit.bond)
    }
    valid(n<=98&&array(g.waits,n,0,40)&&integer(g.index,0,n)&&integer(g.minimum,0,9));
    valid(Array.isArray(g.required)&&g.required.length<=9&&array(g.required,g.required.length,0,8));
    // In shared mode another member may have spent stock after adoption; live check blocks stale execution.
    if(g.resourceTier!=null)valid(integer(g.resourceTier,0,4)&&m&&!g.training&&!g.outfit&&!g.manual&&
     (g.resourceTier===4?k!=null:g.resourceTier===m.tier),'全队路线证书类型异常');
    const available=g.resourceTier===4?k.elephant:m?.stock?.[m.tier];
    valid(total(g.waits)<=Math.min(t.tickets,sharedFormal?40:(available??40)));
    const plan=g.training;
    const manualPlan=g.manual;
    if(manualPlan!=null){
     valid(obj(manualPlan)&&!g.outfit&&!plan&&k&&Array.isArray(manualPlan.gear)&&manualPlan.gear.length===n);
     config(manualPlan.anchor);
     const active=t.current||x;
     const allowedM=c=>obj(c)&&integer(c.job,0,catalog.jobs.length-1)&&integer(c.bond,0,5)&&
      (k.jobs.includes(c.job)||c.job===active.job)&&
      (c.animal===''||(k.mounts.some(a=>a.id===c.animal&&a.bond===c.bond)||c.animal===active.animal&&c.bond===active.bond)&&catalog.jobs[c.job].animals.some(a=>a.id===c.animal));
     valid(manualPlan.gear.every(allowedM));
    }
    if(plan!=null){
     valid(obj(plan)&&!g.outfit&&k&&m?.stats&&integer(plan.end,2,99)&&integer(plan.swaps,0,98));
     valid(['best','direct','free'].includes(plan.branch)&&array(plan.targets,9,0,999));
     valid(Array.isArray(plan.hard)&&plan.hard.length<=9&&array(plan.hard,plan.hard.length,0,8));
     valid(plan.hard.every(i=>plan.targets[i]>0)&&Array.isArray(plan.gear)&&plan.gear.length===n);
     config(plan.anchor);
     const active=t.current||x;
     const allowed=c=>obj(c)&&k.jobs.includes(c.job)&&(c.animal===''||k.mounts.some(a=>a.id===c.animal)&&catalog.jobs[c.job].animals.some(a=>a.id===c.animal));
     valid(allowed(active)&&allowed(plan.anchor)&&plan.gear.every(allowed));
     const same=(a,b)=>a.job===b.job&&a.animal===b.animal;
     valid(g.index===0?same(active,plan.anchor):same(active,plan.gear[g.index-1]));
     let prev=active,changes=0;
     for(const c of plan.gear.slice(g.index)){if(!same(c,prev))changes++;prev=c}
     valid(changes<=plan.swaps)
    }
    let start=0;
    for(const length of g.parts){
     for(let i=start;i<start+length;i++)valid(!g.waits[i]||i===start&&i>=g.index);
     if(plan)for(let i=start+1;i<start+length;i++)
      valid(plan.gear[i].job===plan.gear[start].job&&plan.gear[i].animal===plan.gear[start].animal);
     start+=length
    }
   }
   if(external){t.verified=false;t.origin='import';delete t.matchStreak}
   valid(t.matchStreak==null||integer(t.matchStreak,0,2),'种子核对次数异常');
   valid(t.origin==null||['partial','multiple','manual','unique','import','mismatch'].includes(t.origin));
   valid(t.verified==null||typeof t.verified==='boolean');
  }
  config(x);state(x);
  valid(x.threads==null||[0,1,2,4,6,8,12,16].includes(x.threads));
  if(x.baseStats!=null)valid(array(x.baseStats,9,0,999),'反解起始属性异常');
  valid(x.demo==null||typeof x.demo==='boolean');
  valid(typeof x.nick==='string'&&x.nick.length<=128&&integer(x.base,1,99)&&[0,2].includes(x.floor));
  valid(array(x.weights,9,0,100)&&Array.isArray(x.rows)&&x.base+x.rows.length<=99&&x.rows.every(r=>array(r,9,-1,2)));
  valid(Array.isArray(x.done)&&(!x.done.length||seedOk(x.seed)));
  const txMap=branchLedgerMaps.get(x.branchId),usedTx=new Set();
  for(const step of x.done){
   state(step);valid(integer(step.skips??0,0,8));valid(seedOk(step.seed)&&typeof step.exam==='boolean');
   if(step.record!=null){
    const r=step.record;
    valid(obj(r)&&integer(r.job,0,catalog.jobs.length-1)&&
     (step.exam?typeof r.passed==='boolean'&&r.gains==null:array(r.gains,9,0,2)&&r.passed==null),'升级或考试明细异常')
   }
   if(step.txId!=null){
    valid(idStr(step.txId),'操作流水引用异常');
    valid(!usedTx.has(step.txId)&&matchesSpend(x,step,txMap.get(step.txId)?.tx),'库存流水重复或与档案支出不符');
    usedTx.add(step.txId)
   }
   if(step.sharedSpend!=null){
    valid(step.txId!=null,'共享支出缺少对应交易');
    valid(obj(step.sharedSpend)&&integer(step.sharedSpend.tier,0,4)&&integer(step.sharedSpend.count,0,8)&&integer(step.sharedSpend.elephant,0,1),'共享支出记录异常')
   }
  }
  x.position??='end';
  valid(['start','end'].includes(x.position)&&levelOf(x)<=99);
  let level=x.base+(x.position==='start'?0:x.rows.length);
  for(const st of [...x.done,x]){
   if(st.goal){
    const end=level+st.goal.waits.length-st.goal.index;
    valid(end<=99&&(!st.goal.training||st.goal.training.end===end))
   }
   if(st.exam===false)level++
  }
  if(external)x.solved=null;
  const h=x.solved;
  if(h!=null)valid(obj(h)&&integer(h.scanned,1,2147483648)&&integer(h.total,0,h.scanned)&&
   h.complete===(h.scanned===2147483648)&&Array.isArray(h.samples)&&h.samples.length===Math.min(16,h.total)&&
   h.samples.every((p,i)=>obj(p)&&seedOk(p.start)&&seedOk(p.current)&&p.start<h.scanned&&(!i||p.start>h.samples[i-1].start)));
 }
 const profileIds=new Set();
 for(const x of a.files){
  validateProfile(x,false);
  valid(!profileIds.has(x.id),'存在重复的档案实例编号');
  profileIds.add(x.id)
 }
 // Validate active pointers
 valid(idStr(a.activeProfileId)&&profileIds.has(a.activeProfileId),'当前活动档案不存在');
 const activeIdx=a.files.findIndex(x=>x.id===a.activeProfileId);
 const activeProfile=a.files[activeIdx];
 valid(a.activeBranchId===activeProfile.branchId&&a.activeRunId===activeProfile.runId,'当前周目或分支指针不一致');
 a.index=activeIdx;
 // Validate checkpoints
 a.checkpoints??=[];
 valid(Array.isArray(a.checkpoints)&&a.checkpoints.length<=500,'检查点数量异常');
 const cpIds=new Set(),checkedProfiles=new Set();
 for(const cp of a.checkpoints){
  valid(obj(cp)&&idStr(cp.id)&&!cpIds.has(cp.id)&&runIds.has(cp.runId)&&branchMap.has(cp.branchId),'检查点归属异常');
  valid(branchMap.get(cp.branchId).runId===cp.runId,'检查点周目不一致');
  valid(cp.profileId===null||idStr(cp.profileId),'检查点角色引用异常');
  valid(typeof cp.when==='string'&&cp.when.length<=40&&typeof cp.reason==='string'&&cp.reason.length<=128,'检查点元信息异常');
  valid(typeof cp.pinned==='boolean'&&integer(cp.ledgerCount,0,5000),'检查点标记异常');
  checkList(cp.questLog,questKeys);
  validateInventory(cp.inventory);
  valid(Array.isArray(cp.profiles)&&cp.profiles.length>0&&cp.profiles.length<=100,'检查点档案快照异常');
  const snapIds=new Set();
  for(const px of cp.profiles){
   if(!checkedProfiles.has(px)){validateProfile(px,true);checkedProfiles.add(px)}
   valid(px.branchId===cp.branchId&&!snapIds.has(px.id),'检查点档案归属异常');
   snapIds.add(px.id)
  }
  cpIds.add(cp.id)
 }
 a.schemaVersion=ARCHIVE_VERSION;
 return a
}
// The optional first-run tour uses real calculations and validation but never writes player saves.
function writeArchive(payload,reason){
 return exampleOpen?Promise.resolve():rpc('save',{archive:payload,reason})
}
function save(reason='进度更新'){
 for(const x of archive.files)x.unitKey=catalog.units[x.unit].portrait;
 const data=validateArchive(archive);
 archive=data;s=archive.files[archive.index];
 // Snapshot the compact payload now, even if a prior asynchronous write is pending.
 if(exampleOpen)return Promise.resolve();
 const payload=clone(archivePayload(data));
 writing=writing.catch(()=>{}).then(()=>writeArchive(payload,reason));
 writing.catch(()=>toast('保存失败，请先导出备份再重试'));
 return writing
}
function cleanupIds(a){
 const sources=new Set(a.branches.map(b=>b.sourceCheckpointId));
 const auto=a.checkpoints.filter(c=>c.branchId===a.activeBranchId&&!c.pinned);
 return new Set(auto.slice(0,-10).filter(c=>!sources.has(c.id)).map(c=>c.id))
}
function storagePanel(){
 const wire=packArchive(archive),bytes=backupBytes(wire),count=cleanupIds(archive).size;
 const amount=bytes<1048576?Math.ceil(bytes/1024)+' KiB':(bytes/1048576).toFixed(2)+' MiB';
 return '<div class="line"><b>备份容量</b><span class="badge">'+amount+' / 8 MiB</span></div>'+
  '<progress id="archiveSize" style="width:100%;accent-color:var(--leaf)" max="'+EXPORT_BYTES+'" value="'+bytes+'"></progress>'+
  '<p class="hint">'+wire.checkpoints.length+' 个检查点 · 相同角色快照只保存一份。新版备份请用 1.5.0 或更新版本读取。</p>'+
  (bytes>=SOFT_ARCHIVE_WARN_BYTES?'<p class="note">'+(bytes>EXPORT_BYTES?'当前已超过导出上限。':'接近导出上限，请及时备份。')+'</p>':'')+
  (count?'<button id="trimCheckpoints" class="text cta" onclick="reviewCleanup()">管理本分支旧检查点 · '+count+' 个可清理</button>':'')
}
function reviewCleanup(){
 const original=archive,ids=cleanupIds(original);
 if(!ids.size)return;
 const keep=c=>!ids.has(c.id);
 const smaller={...original,checkpoints:original.checkpoints.filter(keep)};
 const delta=backupBytes(packArchive(original))-backupBytes(packArchive(smaller));
 ask('清理 '+ids.size+' 个旧检查点？','仅清理「'+currentBranch().name+'」的旧自动点，预计减少 '+Math.floor(delta/1024)+' KiB。保留最近 10 个自动点、关键标记、分支来源和所有角色撤回记录。清理前会自动保存快照。',async()=>{
  if(archive!==original)return toast('存档已变更，请重新核对');
  const ok=await commitArchive(cand=>{
   if(archive!==original)return false;
   const allowed=cleanupIds(cand);
   if([...ids].some(id=>!allowed.has(id)))return false;
   cand.checkpoints=cand.checkpoints.filter(keep)
  },'清理旧检查点前',{go:5});
  if(ok)toast('已清理 '+ids.size+' 个旧检查点')
 })
}
function backupPanel(rescue=false){
 return '<section class="card"><h2>备份与恢复</h2>'+
  (rescue?'<p class="hint">恢复前会自动保存快照。</p>':storagePanel()+
   '<h3>换机与导出</h3><p class="hint">JSON 包含全部周目、队伍、记录、规划条件和检查点。TXT 只供阅读，按已保存的条件逐人计算路线。</p>'+
   '<div class="grid two"><button id="exportFile" class="secondary" onclick="exportFile()">导出备份 · JSON</button>'+
   '<button id="exportTeamText" class="secondary" onclick="exportReport(true,this)">当前队伍 · TXT</button></div>'+
   '<h3>从 JSON 导入</h3><p class="hint">换机推荐追加导入，保留原队伍并新增独立周目。替换导入会覆盖全部档案。操作前自动保留快照，最多保留 20 份。</p>'+
   '<button class="primary cta" id="appendFile" onclick="pickBackup(\'append\')">追加导入 · 保留本机队伍</button>')+
  '<button class="text cta" id="importFile" onclick="importFile()">'+(rescue?'导入备份':'替换导入 · 覆盖全部档案')+'</button>'+
 '<button class="text cta" onclick="showHistory()" id="history">查看快照与恢复已删档案</button><div id="historyList"></div></section>'
}
// Keep the chooser and the ensuing document I/O single-flight. A file can
// finish reading after the user has switched profiles or left the page.
let pickingFile=false;
function backupButtons(){
 return ['importFile','appendFile','exportFile','exportTeamText','exportPlanText','exportHistoryText'].map(el).filter(Boolean)
}
async function exportReport(team,button){
 if(pickingFile||restoreBusy||savingAction||busy)return toast('请等待当前操作完成');
 const owner=archive,profile=s,id=activeId,buttons=backupButtons(),label=button.textContent;
 pickingFile=true;
 buttons.forEach(b=>b.disabled=true);
 button.textContent='正在整理…';
 try{
  await writing;
  const text=await buildTeamReport(team?branchProfiles():[profile]);
  if(archive!==owner||s!==profile||id!==activeId||!button.isConnected)return toast('档案或页面已变化，请重新导出');
  if(new TextEncoder().encode(text).byteLength>EXPORT_BYTES)throw Error('明细超过 8 MiB，请分角色导出');
  if(await rpc('exportText',{text}))toast('记录与规划已导出')
 }catch(err){toast(err.message||'明细导出失败，请重试')}
 finally{
  pickingFile=false;
  button.textContent=label;
  buttons.forEach(b=>b.disabled=false)
 }
}
function exportPlanButton(){
 return '<button class="text cta" type="button" id="exportPlanText" onclick="exportReport(false,this)">导出本档记录与规划 · TXT</button>'
}
async function pickBackup(op){
 if(exampleOpen)return toast('请先退出示例，再导入或导出队伍');
 if(pickingFile||restoreBusy||savingAction)return;
 const origin=el('importFile'),owner=archive;
 const buttons=backupButtons();
 pickingFile=true;
 buttons.forEach(b=>b.disabled=true);
 try{
  if(op==='export'){
   await writing.catch(()=>{});
   const wire=packArchive(validateArchive(archive));
   if(backupBytes(wire)>EXPORT_BYTES)throw Error('超过 8 MiB 导出上限，请先管理检查点');
   if(await rpc('export',{archive:wire}))toast('备份已导出');
   return
  }
  const text=await rpc('import');
  if(text==null)return;
  if(origin!==el('importFile')||owner!==archive||restoreBusy||savingAction||el('dialog').open){
   toast('页面已变更，请重新选择备份');return
  }
  await reviewImport(text,true,op==='append')
 }catch(err){toast(err.message||'文件操作失败，请重新选择本地文件')}
 finally{
  pickingFile=false;
  buttons.forEach(b=>b.disabled=false)
 }
}
function exportFile(){return pickBackup('export')}
function importFile(){return pickBackup('import')}
async function showHistory(){
 const box=el('historyList');
 await writing.catch(()=>{});
 const rows=await rpc('history');
 box.innerHTML=rows.map(r=>'<div class="row"><div class="grow">'+txt(r.reason)+'<small>'+txt(r.when)+'</small></div><button class="text" data-snapshot="'+Number(r.id)+'">查看</button></div>').join('')||'<p class="hint">暂无可用快照</p>';
 box.onclick=async e=>{
  const id=e.target.dataset.snapshot;
  if(id)await reviewImport(await rpc('snapshot',{snapshot:Number(id)}),false)
 }
}
async function reviewImport(text,external,append=false){
 if(exampleOpen)return toast('请先退出示例，再恢复档案');
 const original=archive;
 let target,incoming;
 try{
  incoming=validateArchive(text,external);
  target=append?mergeTeamArchive(original,incoming):incoming
 }catch(err){return toast('未替换当前档案。'+(err instanceof SyntaxError?'备份格式错误':err.message))}
 const f=target.files[target.index];
 const title=append?'追加导入':external?'导入备份':'恢复快照';
 const preview=append?'本机 '+original.files.length+' 份档案全部保留。新增 '+incoming.runs.length+' 个周目、'+incoming.files.length+' 份档案和 '+incoming.checkpoints.length+' 个检查点。导入后打开「'+who(f)+'」Lv. '+levelOf(f)+'。重复导入会再创建副本。':
  '共 '+target.runs.length+' 个周目、'+target.branches.length+' 个分支、'+target.files.length+' 份档案，当前为「'+who(f)+'」Lv. '+levelOf(f)+'。将替换全部档案并保留替换前快照。';
 ask(title+'？',preview+(external?'导入的种子需重新核对。':''),async()=>{
  if(restoreBusy||savingAction||archive!==original)return toast('当前档案已变化，请重新选择文件');
  restoreBusy=true;el('app').inert=true;
  try{
   await writing.catch(()=>{});
   await rpc('save',{archive:archivePayload(target),reason:title+'前'});
   writing=Promise.resolve();archive=target;s=f;discard();planned=null;
   teamFilter='all';teamBatchMode=false;teamBatchIds.clear();
   freeCheckpoint=null;freeSession=null;tlSession=null;wsState=null;manualDraft=null;lastPlanView=null;
   restoreBusy=false;go(3);toast(title+'成功')
  }catch(err){toast('未替换当前档案。'+err.message)}
  finally{restoreBusy=false;el('app').inert=false}
 })
}
async function boot(){
 const data=await rpc('boot');catalog=data.catalog;initDashboard(data.settings);
 try{
  const raw=data.archive==null?{index:0,files:[fresh(true)]}:JSON.parse(data.archive);
  const migrate=raw.schemaVersion!==STORAGE_VERSION;
  archive=validateArchive(raw,false,true);s=archive.files[archive.index];rememberUnit();
  if(data.archive==null)welcomeId=s.id;
   else if(migrate)await save('旧版迁移前');
  render()
 }catch(err){
  el('sub').textContent='无法打开档案，原数据已保留';
  el('nav').innerHTML='';
  el('app').innerHTML='<div class="note">'+txt(err.message)+'</div>'+backupPanel(true);
  await showHistory()
 }
}

// Append a validated external archive as independent runs. Work on copies so
// a failed preview/save cannot touch either the current team or the import.
function mergeTeamArchive(local,incoming){
 if(local?.schemaVersion!==ARCHIVE_VERSION||incoming?.schemaVersion!==ARCHIVE_VERSION)
  throw Error('请先校验本机和导入档案');
 for(const [key,max,title] of [['runs',50,'周目'],['branches',200,'分支'],['checkpoints',500,'检查点']])
  if(local[key].length+incoming[key].length>max)throw Error('追加后'+title+'数量超过上限 '+max+'，本机档案未改动');
 const out=archiveCopy(local),src=archiveCopy(incoming);
 // A deleted member can still be referenced by a checkpoint or a ledger.
 const used=new Set();
 for(const a of [out,src]){
  for(const r of a.runs)used.add(r.id);
  for(const f of a.files)used.add(f.id);
  for(const b of a.branches){
   used.add(b.id);used.add(b.sourceCheckpointId);
   for(const t of b.ledger){used.add(t.id);used.add(t.profileId)}
  }
  for(const cp of a.checkpoints){
   used.add(cp.id);used.add(cp.profileId);
   for(const f of cp.profiles)used.add(f.id)
  }
 }
 let serial=0;
 function remapper(kind){
  const ids=new Map();
  return old=>{
   if(old==null)return old;
   if(!ids.has(old)){
    let id;
    do{id=kind+'_in_'+(++serial).toString(36)}while(used.has(id));
    ids.set(old,id)
   }
   return ids.get(old)
  }
 }
 const run=remapper('run'),branch=remapper('br'),checkpoint=remapper('cp');
 const names=new Set(out.runs.map(r=>r.name.trim()));
 for(const r of src.runs){
  r.id=run(r.id);
  const base='导入 · '+r.name.trim();
  for(let n=1;;n++){
   const suffix=n===1?'':' ('+n+')';
   r.name=base.slice(0,40-suffix.length).replace(/[\uD800-\uDBFF]$/,'')+suffix;
   if(!names.has(r.name))break
  }
  names.add(r.name)
 }
 // Ledger IDs are only unique within a branch. Scope both historical member
 // IDs and transaction IDs to their original branch before changing its ID.
 const links=new Map();
 for(const b of src.branches){
  const profile=remapper('p'),tx=remapper('tx');
  links.set(b.id,{profile,tx});
  b.id=branch(b.id);b.runId=run(b.runId);
  b.parentBranchId=branch(b.parentBranchId);
  b.sourceCheckpointId=checkpoint(b.sourceCheckpointId);
  for(const t of b.ledger){
   t.id=tx(t.id);t.branchId=b.id;t.profileId=profile(t.profileId);
   t.refTxId=tx(t.refTxId);t.undoneBy=tx(t.undoneBy)
  }
 }
 const visited=new Set();
 function mapProfile(f){
  if(visited.has(f))return; // Several checkpoints can share one unpacked object.
  visited.add(f);
  const {profile,tx}=links.get(f.branchId);
  f.id=profile(f.id);f.branchId=branch(f.branchId);f.runId=run(f.runId);
  for(const step of f.done)if(step.txId!=null)step.txId=tx(step.txId)
 }
 for(const f of src.files)mapProfile(f);
 for(const cp of src.checkpoints){
  cp.profileId=links.get(cp.branchId).profile(cp.profileId);
  cp.id=checkpoint(cp.id);cp.branchId=branch(cp.branchId);cp.runId=run(cp.runId);
  for(const f of cp.profiles)mapProfile(f)
 }
 out.index=out.files.length+src.index;
 for(const key of ['runs','branches','files','checkpoints'])out[key]=out[key].concat(src[key]);
 const active=out.files[out.index];
 out.activeRunId=active.runId;out.activeBranchId=active.branchId;out.activeProfileId=active.id;
 out.recent=[...new Set([active.unitKey,...out.recent,...src.recent])].slice(0,12);
 const checked=validateArchive(out,false,true);
 if(backupBytes(packArchive(checked))>EXPORT_BYTES)throw Error('追加后备份超过 8 MiB，本机档案未改动');
 return checked
}
