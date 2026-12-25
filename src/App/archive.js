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
function validateArchive(raw,external=false){
 const a=typeof raw==='string'?JSON.parse(raw):clone(raw);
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
    valid(total(g.waits)<=Math.min(t.tickets,sharedFormal?40:(m?.stock?.[m.tier]??40)));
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
   if(external){t.verified=false;t.origin='import'}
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
  const txMap=branchLedgerMaps.get(x.branchId);
  for(const step of x.done){
   state(step);valid(integer(step.skips??0,0,8));valid(seedOk(step.seed)&&typeof step.exam==='boolean');
   if(step.txId!=null){
    valid(idStr(step.txId),'操作流水引用异常');
    if(!isSnapshot&&sharedFormal)valid(txMap.has(step.txId),'操作引用了不存在的库存流水')
   }
   if(step.sharedSpend!=null){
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
 const cpIds=new Set();
 for(const cp of a.checkpoints){
  valid(obj(cp)&&idStr(cp.id)&&!cpIds.has(cp.id)&&runIds.has(cp.runId)&&branchMap.has(cp.branchId),'检查点归属异常');
  valid(branchMap.get(cp.branchId).runId===cp.runId,'检查点周目不一致');
  valid(cp.profileId===null||idStr(cp.profileId),'检查点角色引用异常');
  valid(typeof cp.when==='string'&&cp.when.length<=40&&typeof cp.reason==='string'&&cp.reason.length<=128,'检查点元信息异常');
  valid(typeof cp.pinned==='boolean'&&integer(cp.ledgerCount,0,5000),'检查点标记异常');
  validateInventory(cp.inventory);
  valid(Array.isArray(cp.profiles)&&cp.profiles.length>0&&cp.profiles.length<=100,'检查点档案快照异常');
  const snapIds=new Set();
  for(const px of cp.profiles){
   validateProfile(px,true);
   valid(px.branchId===cp.branchId&&!snapIds.has(px.id),'检查点档案归属异常');
   snapIds.add(px.id)
  }
  cpIds.add(cp.id)
 }
 a.schemaVersion=ARCHIVE_VERSION;
 return a
}
function save(reason='进度更新'){
 for(const x of archive.files)x.unitKey=catalog.units[x.unit].portrait;
 const data=validateArchive(archive);
 archive=data;s=archive.files[archive.index];
 const size=JSON.stringify(data).length;
 if(size>SOFT_ARCHIVE_WARN_BYTES)toast('当前存档体积接近 8 MiB 上限，建议清理冗余分支或未标记检查点');
 writing=writing.catch(()=>{}).then(()=>rpc('save',{archive:data,reason}));
 writing.catch(()=>toast('保存失败，请先导出备份再重试'));
 return writing
}
function backupPanel(rescue=false){
 return '<section class="card"><h2>备份与恢复</h2><p class="hint">保留最近 20 份变更前的全部档案。恢复会替换当前档案，操作前会自动留一份快照。关键节点可在「队伍 → 检查点」中长期标记保留。卸载前请导出 JSON。</p>'+
 '<div class="grid two">'+(rescue?'':'<button id="exportFile" class="secondary" onclick="exportFile()">导出备份</button>')+
 '<button id="importFile" onclick="importFile()">导入备份</button></div>'+
 '<button class="text cta" onclick="showHistory()" id="history">查看快照与恢复已删档案</button><div id="historyList"></div></section>'
}
// Keep the chooser and the ensuing document I/O single-flight. A file can
// finish reading after the user has switched profiles or left the page.
let pickingFile=false;
async function pickBackup(op){
 if(pickingFile||restoreBusy)return;
 const origin=el('importFile');
 const buttons=[origin,el('exportFile')].filter(Boolean);
 pickingFile=true;
 buttons.forEach(b=>b.disabled=true);
 try{
  if(op==='export'){
   if(await rpc('export',{archive:validateArchive(archive)}))toast('备份已导出');
   return
  }
  const text=await rpc('import');
  if(text==null)return;
  if(origin!==el('importFile')||restoreBusy||el('dialog').open){
   toast('页面已变更，请重新选择备份');return
  }
  await reviewImport(text,true)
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
async function reviewImport(text,external){
 let target;
 try{target=validateArchive(text,external)}catch(err){return toast('未替换当前档案。'+(err instanceof SyntaxError?'备份格式错误':err.message))}
 const f=target.files[target.index];
 const title=external?'导入备份':'恢复快照';
 ask(title+'？','共 '+target.runs.length+' 个周目、'+target.branches.length+' 个分支、'+target.files.length+' 份档案，当前为「'+who(f)+'」Lv. '+levelOf(f)+'。将替换全部档案并保留替换前快照。'+(external?'导入后需重新核对种子。':''),async()=>{
  if(restoreBusy)return;
  restoreBusy=true;el('app').inert=true;
  try{
   await writing.catch(()=>{});
   await rpc('save',{archive:target,reason:title+'前'});
   writing=Promise.resolve();archive=target;s=f;discard();planned=null;
   restoreBusy=false;go(3);toast(title+'成功')
  }catch(err){toast('未替换当前档案。'+err.message)}
  finally{restoreBusy=false;el('app').inert=false}
 })
}
async function boot(){
 const data=await rpc('boot');catalog=data.catalog;initDashboard(data.settings);
 try{
  const raw=data.archive==null?{index:0,files:[fresh(true)]}:JSON.parse(data.archive);
  archive=validateArchive(raw);s=archive.files[archive.index];rememberUnit();
  if(raw.schemaVersion!==ARCHIVE_VERSION)await save('旧版迁移前');
  render()
 }catch(err){
  el('sub').textContent='无法打开档案，原数据已保留';
  el('nav').innerHTML='';
  el('app').innerHTML='<div class="note">'+txt(err.message)+'</div>'+backupPanel(true);
  await showHistory()
 }
}
