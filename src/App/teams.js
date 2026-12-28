'use strict';
// P9: Multi-run, branches, shared inventory ledger, atomic settlement, safe undo, and checkpoints.
let teamFilter='all',p9ModalState=null,teamBatchMode=false,teamBatchIds=new Set();
const tierLabels=['初级证','中级证','上级证','最上级证','战象兵专用证'];
const ledgerKindNames={
 enable_shared:'启用共享库存',
 audit:'手工盘点',
 exam:'资格考试',
 qual_exam:'职业资格考试',
 align_exam:'偏差补记考试',
 undo:'撤回返还',
 restore_branch:'分支时间点恢复',
 promote_trial:'试算转正式确认'
};
function ensureArchiveV2(){
 if(archive&&!archive.branches){
  archive=validateArchive(archive);
  s=archive.files[archive.index]
 }
}
function currentRun(){
 ensureArchiveV2();
 return archive.runs.find(r=>r.id===archive.activeRunId)||archive.runs[0]
}
function currentBranch(){
 ensureArchiveV2();
 return archive.branches.find(b=>b.id===archive.activeBranchId)||archive.branches[0]
}
function branchOf(profile){
 ensureArchiveV2();
 return archive.branches.find(b=>b.id===profile?.branchId)||currentBranch()
}
function runBranches(runId=archive.activeRunId){
 ensureArchiveV2();
 return archive.branches.filter(b=>b.runId===runId)
}
function branchProfiles(branchId=archive.activeBranchId){
 ensureArchiveV2();
 return archive.files.filter(f=>f.branchId===branchId)
}
function branchCheckpoints(branchId=archive.activeBranchId){
 ensureArchiveV2();
 return (archive.checkpoints||[]).filter(c=>c.branchId===branchId)
}
function isSharedActive(profile=s){
 const b=branchOf(profile);
 return !!(b&&b.kind==='official'&&b.inventory.mode==='shared'&&!profile?.trial)
}
function sharedInventoryRev(profile=s){
 return branchOf(profile)?.inventoryRev??0
}
function effectiveLimits(profile=s,base=profile?.limits){
 if(!profile)return null;
 if(!isSharedActive(profile))return base?clone(base):null;
 const b=branchOf(profile);
 return {
  stats:base?.stats?base.stats.slice():null,
  caps:base?.caps?base.caps.slice():null,
  minimums:base?.minimums?base.minimums.slice():zero(),
  tier:base?.tier??0,
  stock:b.inventory.stock.slice()
 }
}
function effectiveElephant(profile=s){
 if(!profile)return 0;
 return isSharedActive(profile)?branchOf(profile).inventory.elephant:(profile.kit?.elephant||0)
}
// The single-tier planners accept four ordinary slots. Project the special balance
// only into a temporary calculation copy. Never persist it as ordinary stock.
function routeLimits(profile=s){
 const lim=effectiveLimits(profile);
 if(profile.goal?.resourceTier===4&&lim){
  lim.stock=lim.stock?.slice()||[0,0,0,0];
  lim.stock[lim.tier]=effectiveElephant(profile)
 }
 return lim
}
function availableExams(profile=s){
 const lim=routeLimits(profile);
 const stock=lim?.stock?.[lim.tier];
 return Math.min(profile.tickets,stock??profile.tickets)
}
function invPair(inv){return {stock:inv.stock.slice(),elephant:inv.elephant}}
function branchSpentSummary(b){
 const spent=[0,0,0,0];let elephant=0,ops=0;
 for(const tx of b.ledger){
  if(tx.undoneBy)continue;
  if(['exam','qual_exam','align_exam'].includes(tx.kind)&&tx.delta<0){
   ops++;
   if(tx.tier>=0&&tx.tier<=3)spent[tx.tier]+=-tx.delta;
   else if(tx.tier===4)elephant+=-tx.delta
  }
 }
 return {spent,elephant,ops,total:total(spent)+elephant}
}
function appendCheckpoint(cand,branch,profileId,reason,pinned=false){
 cand.checkpoints??=[];
 const snapProfiles=cand.files.filter(f=>f.branchId===branch.id).map(f=>{
  const c=clone(f);
  c.unitKey=catalog.units[c.unit].portrait;
  return c
 });
 if(!snapProfiles.length)return null;
 const cp={
  id:uid('cp'),
  runId:branch.runId,
  branchId:branch.id,
  profileId:profileId||null,
  when:nowText(),
  reason:String(reason||'检查点').slice(0,128),
  pinned:!!pinned,
  ledgerCount:branch.ledger.length,
  inventory:clone(branch.inventory),questLog:[...(branch.questLog||[])],
  profiles:snapProfiles
 };
 cand.checkpoints.push(cp);
 // Prune only oldest unpinned checkpoints for this branch beyond MAX_AUTO_CHECKPOINTS.
 const sources=new Set(cand.branches.map(b=>b.sourceCheckpointId));
 const unpinned=cand.checkpoints.filter(c=>c.branchId===branch.id&&!c.pinned&&!sources.has(c.id));
 if(unpinned.length>MAX_AUTO_CHECKPOINTS){
  const drop=new Set(unpinned.slice(0,unpinned.length-MAX_AUTO_CHECKPOINTS).map(c=>c.id));
  cand.checkpoints=cand.checkpoints.filter(c=>!drop.has(c.id))
 }
 return cp
}
async function commitArchive(mutator,reason,opts={}){
 if(savingAction||restoreBusy)return false;
 ensureArchiveV2();
 const page=opts.go??tab;
 savingAction=true;
 el('app').inert=true;
 try{
  await writing.catch(()=>{});
  const candidate=archiveCopy(archive);
  for(const x of candidate.files)x.unitKey=catalog.units[x.unit].portrait;
  const ok=mutator(candidate);
  if(ok===false)return false;
  for(const x of candidate.files)x.unitKey=catalog.units[x.unit].portrait;
  const validated=validateArchive(candidate,false,true);
  await writeArchive(archivePayload(validated),reason);
  archive=validated;
  s=archive.files[archive.index];
  writing=Promise.resolve()
 }catch(e){
  (opts.onError||toast)(e?.message&&e.message.startsWith('P9:')?e.message.slice(3):'进度未保存，本次操作未生效。请重试');
  return false
 }finally{
  el('app').inert=false;
  savingAction=false
 }
 if(opts.pulse)pulse();
 if(opts.stay!==true){
  if(opts.go!=null)go(opts.go);
  else if(opts.advancePage!==false)go(page)
 }
 return true
}
// Unified atomic transaction for confirmed gameplay steps (exam, level, qual exam, mismatch sync).
async function commitProfileStep({nextProfile,reason,spend=null,advancePage=true,checkpointReason=null,goTab=null}){
 const targetProfileId=s.id,targetBranchId=archive.activeBranchId;
 const shared=isSharedActive(s);
 return commitArchive(cand=>{
  if(cand.activeProfileId!==targetProfileId||cand.activeBranchId!==targetBranchId)
   throw Error('P9:当前档案或分支已切换，操作已取消');
  const idx=cand.files.findIndex(f=>f.id===targetProfileId);
  if(idx<0)throw Error('P9:目标档案不存在');
  const br=cand.branches.find(b=>b.id===targetBranchId);
  const next=clone(nextProfile);
  if(shared&&spend&&spend.count>0){
   const before=invPair(br.inventory);
   if(spend.tier>=0&&spend.tier<=3){
    if(br.inventory.stock[spend.tier]<spend.count)
     throw Error('P9:共享'+tierLabels[spend.tier]+'不足（剩余 '+br.inventory.stock[spend.tier]+' 张），请重新规划');
    br.inventory.stock[spend.tier]-=spend.count
   }else if(spend.tier===4){
    if(br.inventory.elephant<spend.count)
     throw Error('P9:共享战象兵专用证不足（剩余 '+br.inventory.elephant+' 张），请重新规划');
    br.inventory.elephant-=spend.count
   }
   const after=invPair(br.inventory);
   const tx={
    id:uid('tx'),
    when:nowText(),
    kind:spend.kind,
    branchId:br.id,
    profileId:next.id,
    profileName:who(next),
    tier:spend.tier,
    delta:-spend.count,
    before,after,
    refTxId:null,
    undoneBy:null,
    note:String(spend.note||'').slice(0,160)
   };
   br.ledger.push(tx);
   br.inventoryRev=(br.inventoryRev||0)+1;
   if(next.done.length){
    const last=next.done[next.done.length-1];
    last.txId=tx.id;
    last.sharedSpend={tier:spend.tier,count:spend.tier<4?spend.count:0,elephant:spend.tier===4?spend.count:0}
   }
   if(next.limits)next.limits.stock=br.inventory.stock.slice();
   if(next.kit)next.kit.elephant=br.inventory.elephant
  }else if(shared){
   if(next.limits&&next.limits.stock)next.limits.stock=br.inventory.stock.slice();
   if(next.kit)next.kit.elephant=br.inventory.elephant
  }
  cand.files[idx]=next;
  if(checkpointReason)appendCheckpoint(cand,br,next.id,who(next)+' · '+checkpointReason,false)
 },reason,{pulse:advancePage,advancePage,go:goTab,stay:!advancePage&&goTab==null})
}
// Safe undo: reverses only the profile's own shared transaction while keeping other profiles' later spends.
function analyzeUndoConflict(){
 const a=s.done[s.done.length-1];
 if(!isSharedActive(s))return {ok:true,mode:'local'};
 const br=currentBranch();
 const spentExam=a.exam||(a.skips||0)>0;
 if(!a.txId){
  if(!spentExam)return {ok:true,mode:'shared_noop'};
  return {ok:false,reason:'此考试操作发生在启用共享库存之前，自动撤回不会修改当前共享库存。'}
 }
 const txIdx=br.ledger.findIndex(e=>e.id===a.txId);
 if(txIdx<0)return {ok:false,reason:'未找到该步骤对应的共享库存流水，无法自动返还证书。'};
 const tx=br.ledger[txIdx];
 if(!matchesSpend(s,a,tx))return {ok:false,reason:'支出与档案流水不符，无法自动返还。'};
 if(tx.undoneBy)return {ok:false,reason:'该步骤对应的库存交易已返还过，不能重复返还。'};
 const laterBlocker=br.ledger.slice(txIdx+1).find(e=>e.kind==='audit'||e.kind==='restore_branch');
 if(laterBlocker){
  return {ok:false,reason:'在该操作之后执行过「'+(ledgerKindNames[laterBlocker.kind]||laterBlocker.kind)+'」（'+laterBlocker.when+'），自动返还可能与已盘点库存冲突。'}
 }
 const refund=-tx.delta;
 if(tx.tier>=0&&tx.tier<=3&&br.inventory.stock[tx.tier]+refund>999)
  return {ok:false,reason:'返还后将超过 999 张库存上限。'};
 if(tx.tier===4&&br.inventory.elephant+refund>999)
  return {ok:false,reason:'返还后将超过 999 张战象证上限。'};
 return {ok:true,mode:'shared_refund',tx}
}
function restoreProfileFromStep(profile,a,br,shared){
 const next={
  ...profile,
  origin:a.origin??profile.origin,examAdvice:a.examAdvice??profile.examAdvice,
  kit:a.kit?clone(a.kit):null,
  weights:a.weights?a.weights.slice():profile.weights,
  goal:a.goal?clone(a.goal):null,
  done:profile.done.slice(0,-1),
  current:a.current?clone(a.current):null,
  spare:a.spare?clone(a.spare):null,
  swaps:a.swaps||0,swapMode:a.swapMode??profile.swapMode,
  limits:a.limits?clone(a.limits):null,
  verified:a.verified??profile.verified,matchStreak:a.matchStreak,
  seed:a.seed,
  tickets:a.tickets,
  levels:a.levels
 };
 if(shared){
  if(next.limits&&next.limits.stock)next.limits.stock=br.inventory.stock.slice();
  if(next.kit)next.kit.elephant=br.inventory.elephant
 }
 return next
}
async function undoWithLedger(forceStateOnly=false){
 if(!s.done.length||savingAction)return false;
 const check=analyzeUndoConflict();
 if(!check.ok&&!forceStateOnly){
  openUndoConflictModal(check.reason);
  return false
 }
 const targetId=s.id,targetBranchId=archive.activeBranchId;
 const shared=isSharedActive(s);
 return commitArchive(cand=>{
  if(cand.activeProfileId!==targetId||cand.activeBranchId!==targetBranchId)return false;
  const idx=cand.files.findIndex(f=>f.id===targetId);
  const prof=cand.files[idx];
  const br=cand.branches.find(b=>b.id===targetBranchId);
  const a=prof.done[prof.done.length-1];
  if(shared&&check.mode==='shared_refund'&&!forceStateOnly){
   const tx=br.ledger.find(e=>e.id===a.txId);
   if(!tx||tx.undoneBy)throw Error('P9:交易状态已变更，请重试');
   const refund=-tx.delta;
   const before=invPair(br.inventory);
   if(tx.tier>=0&&tx.tier<=3)br.inventory.stock[tx.tier]+=refund;
   else if(tx.tier===4)br.inventory.elephant+=refund;
   const after=invPair(br.inventory);
   const undoTx={
    id:uid('tx'),when:nowText(),kind:'undo',branchId:br.id,
    profileId:prof.id,profileName:who(prof),tier:tx.tier,delta:refund,
    before,after,refTxId:tx.id,undoneBy:null,note:'撤回「'+tx.note+'」'
   };
   tx.undoneBy=undoTx.id;
   br.ledger.push(undoTx);
   br.inventoryRev=(br.inventoryRev||0)+1
  }
  cand.files[idx]=restoreProfileFromStep(prof,a,br,shared)
 },'撤回操作前',{pulse:true,advancePage:true})
}
function openUndoConflictModal(reason){
 openP9Modal('撤回存在库存依赖冲突',
  '<p class="hint">'+txt(reason)+'</p><p class="hint">请选择处理方式：仅恢复本角色状态（不改动当前共享库存），或前往「检查点」按整队时间点恢复。</p>'+
  '<button class="primary cta" id="p9UndoStateOnly">仅撤回角色状态（保留当前库存）</button>'+
  '<button class="secondary cta" id="p9UndoGoCp">前往检查点查看整队恢复</button>');
 el('p9UndoStateOnly').onclick=()=>{closeP9Modal();undoWithLedger(true)};
 el('p9UndoGoCp').onclick=()=>{closeP9Modal();go(3);setTimeout(()=>el('checkpointsCard')?.scrollIntoView({block:'start'}),50)}
}
// Generic P9 dialog host
function openP9Modal(title,bodyHtml){
 const d=el('p9Modal');
 el('p9ModalTitle').textContent=title;
 el('p9ModalBody').onchange=null;
 el('p9ModalBody').innerHTML=bodyHtml;
 d.classList.toggle('allocDialog',!!el('allocScroll'));d.scrollTop=0;
 if(!d.open)d.showModal()
}
function closeP9Modal(){const d=el('p9Modal');if(d?.open)d.close()}

// --- Shared Inventory Enable & Audit ---
function openEnableShared(){
 const br=currentBranch();
 if(br.kind!=='official')return toast('试算分支不能启用正式共享库存');
 const members=branchProfiles(br.id).filter(f=>!f.trial);
 const rows=members.map(m=>{
  const st=m.limits?.stock;
  const desc=st?tiers.map((t,i)=>t+' '+st[i]).join(' / '):'未启用库存';
  const ele=m.kit?.elephant||0;
  return '<div class="row"><div class="grow"><b>'+txt(who(m))+'</b><small>原独立记录：'+desc+(ele?' · 战象证 '+ele:'')+'</small></div></div>'
 }).join('');
 openP9Modal('启用分支共享库存',
  '<p class="note">请按游戏当前背包中的真实证书数量填写。系统不会自动累加各角色的旧记录，旧记录将保留备查。</p>'+
  '<div class="p9Ref">'+rows+'</div>'+
  '<div class="grid two">'+tiers.map((t,i)=>'<label>'+t+'证实数<input type="number" inputmode="numeric" id="p9Share'+i+'" min="0" max="999" placeholder="必填整数"></label>').join('')+
  '<label>战象兵专用证实数<input type="number" inputmode="numeric" id="p9Share4" min="0" max="999" placeholder="必填整数" value=""></label></div>'+
  '<div id="p9ModalErr" class="hint" style="color:var(--brass)"></div>'+
  '<button class="primary cta" id="p9ConfirmShare">确认实数并启用共享库存</button>');
 el('p9ConfirmShare').onclick=async()=>{
  try{
   const stock=[0,1,2,3].map(i=>parseP9Int('p9Share'+i,tiers[i]+'证'));
   const elephant=parseP9Int('p9Share4','战象兵专用证');
   closeP9Modal();
   const brId=br.id;
   const ok=await commitArchive(cand=>{
    const b=cand.branches.find(x=>x.id===brId);
    const before=invPair(b.inventory);
    for(const f of cand.files){
     if(f.branchId!==brId||f.trial)continue;
     if(f.limits?.stock)f.legacyStock=f.limits.stock.slice();
     if(f.kit)f.legacyElephant=f.kit.elephant;
     if(f.limits)f.limits.stock=stock.slice();
     if(f.kit)f.kit.elephant=elephant
    }
    b.inventory={mode:'shared',stock:stock.slice(),elephant,confirmedAt:nowText()};
    const after=invPair(b.inventory);
    b.ledger.push({
     id:uid('tx'),when:nowText(),kind:'enable_shared',branchId:b.id,
     profileId:null,profileName:'全队账本',tier:-1,delta:0,
     before,after,refTxId:null,undoneBy:null,note:'确认实盘并启用共享库存'
    });
    b.inventoryRev=(b.inventoryRev||0)+1;
    appendCheckpoint(cand,b,cand.activeProfileId,'启用共享库存',true)
   },'启用共享库存前',{go:3});
   if(ok)toast('已启用分支共享库存')
  }catch(e){el('p9ModalErr').textContent=e.message}
 }
}
function openAuditInventory(){
 const br=currentBranch();
 if(br.inventory.mode!=='shared')return openEnableShared();
 openP9Modal('盘点校准共享库存',
  '<p class="hint">修改后的数量将写入库存流水，并使依赖旧库存的未确认预览重新计算。</p>'+
  '<div class="grid two">'+tiers.map((t,i)=>'<label>'+t+'证<input type="number" inputmode="numeric" id="p9Audit'+i+'" min="0" max="999" value="'+br.inventory.stock[i]+'"></label>').join('')+
  '<label>战象兵专用证<input type="number" inputmode="numeric" id="p9Audit4" min="0" max="999" value="'+br.inventory.elephant+'"></label></div>'+
  '<label>盘点备注<input id="p9AuditNote" maxlength="60" placeholder="例如：第 10 节商店购入"></label>'+
  '<div id="p9ModalErr" class="hint" style="color:var(--brass)"></div>'+
  '<button class="primary cta" id="p9ConfirmAudit">保存盘点结果</button>');
 el('p9ConfirmAudit').onclick=async()=>{
  try{
   const stock=[0,1,2,3].map(i=>parseP9Int('p9Audit'+i,tiers[i]+'证'));
   const elephant=parseP9Int('p9Audit4','战象兵专用证');
   const note=el('p9AuditNote').value.trim()||'手工盘点库存';
   closeP9Modal();
   const brId=br.id;
   const ok=await commitArchive(cand=>{
    const b=cand.branches.find(x=>x.id===brId);
    const before=invPair(b.inventory);
    b.inventory.stock=stock.slice();
    b.inventory.elephant=elephant;
    const after=invPair(b.inventory);
    for(const f of cand.files){
     if(f.branchId!==brId||f.trial)continue;
     if(f.limits?.stock)f.limits.stock=stock.slice();
     if(f.kit)f.kit.elephant=elephant
    }
    b.ledger.push({
     id:uid('tx'),when:nowText(),kind:'audit',branchId:b.id,
     profileId:null,profileName:'全队账本',tier:-1,delta:0,
     before,after,refTxId:null,undoneBy:null,note
    });
    b.inventoryRev=(b.inventoryRev||0)+1;
    appendCheckpoint(cand,b,cand.activeProfileId,'盘点：'+note,false)
   },'手工盘点库存前',{go:3});
   if(ok)toast('已完成库存盘点')
  }catch(e){el('p9ModalErr').textContent=e.message}
 }
}
function parseP9Int(id,label){
 const raw=(el(id)?.value??'').trim();
 if(raw===''||!/^\d+$/.test(raw))throw Error('请填写「'+label+'」0 至 999 的整数');
 const n=Number(raw);
 if(n<0||n>999)throw Error('「'+label+'」须在 0 至 999 之间');
 return n
}

// --- Runs, Branches, Cloning, Checkpoints ---
function openNewRun(){
 const nextNum=archive.runs.length+1;
 openP9Modal('新建周目',
  '<p class="hint">新周目拥有独立的主线分支与库存，不继承上一周目的种子、记录或证书。</p>'+
  '<label>周目名称<input id="p9RunName" maxlength="24" value="第 '+nextNum+' 周目"></label>'+
  '<div id="p9ModalErr" class="hint" style="color:var(--brass)"></div>'+
  '<button class="primary cta" id="p9CreateRun">创建新周目</button>');
 el('p9CreateRun').onclick=async()=>{
  const name=el('p9RunName').value.trim();
  if(!name)return el('p9ModalErr').textContent='请输入周目名称';
  closeP9Modal();
  const ok=await commitArchive(cand=>{
   const runId=uid('run'),branchId=uid('br'),prof=fresh(false);
   prof.id=uid('p');prof.runId=runId;prof.branchId=branchId;prof.trial=false;
   prof.unitKey=catalog.units[prof.unit].portrait;
   cand.runs.push({id:runId,name,createdAt:nowText()});
   cand.branches.push({
    id:branchId,runId,name:'主线存档',kind:'official',
    parentBranchId:null,sourceCheckpointId:null,createdAt:nowText(),
    inventoryRev:0,inventory:defaultInventory(),ledger:[]
   });
   cand.files.push(prof);
   cand.activeRunId=runId;cand.activeBranchId=branchId;cand.activeProfileId=prof.id;
   cand.index=cand.files.length-1
  },'新建周目前',{go:3});
  if(ok){rememberUnit();toast('已创建并切换至「'+name+'」')}
 }
}
async function switchRun(runId){
 if(runId===archive.activeRunId)return;
 const branches=runBranches(runId);
 const targetBr=branches.find(b=>b.kind==='official')||branches[0];
 if(!targetBr)return;
 return switchBranch(targetBr.id,'切换周目前')
}
async function switchBranch(branchId,reason='切换分支前'){
 if(branchId===archive.activeBranchId)return;
 const members=branchProfiles(branchId);
 if(!members.length)return toast('该分支下没有可用档案');
 const target=members[0];
 const ok=await commitArchive(cand=>{
  const br=cand.branches.find(b=>b.id===branchId);
  const idx=cand.files.findIndex(f=>f.id===target.id);
  cand.activeRunId=br.runId;cand.activeBranchId=br.id;cand.activeProfileId=target.id;cand.index=idx
 },reason,{go:3});
 if(ok){discard();planned=null;rememberUnit()}
}
function canKeepTrial(){
 return s.trial&&currentBranch().kind==='official'&&s.seed!=null&&!needsSeedCheck(s)
}
function openCloneProfile(keepVerified=false){
 const br=currentBranch(),owner=s;
 if(keepVerified&&!canKeepTrial())return toast('请先核对试算档和当前分支');
 const nick=keepVerified?'正式 · '+who(s).replace(/^(?:试算|续算|副本) · /,''):'副本 · '+who(s);
 const review=s.trial&&br.kind==='official'?`<p class="note">${txt(seedSource(s))} · Lv.${levelOf(s)} · ${txt(description(current(s)))}<br>
  ${needsSeedCheck(s)?'种子尚未核对，复制后仍需核对。<br>':''}正式副本的考试预算为 ${s.tickets} 次。${br.inventory.mode==='shared'?'后续考试会使用本分支共享库存。':'后续使用自己的库存。'}请在「配装」核对职业、证书和预算。原试算档将保留。</p>`:'';
 openP9Modal(keepVerified?'另存正式档':'复制当前档案',
  '<p class="hint">复制「'+txt(who(s))+'」当前的等级、种子、记录和配置。复制不会增加真实证书。</p>'+review+
  '<label>新档案名称<input id="p9CloneNick" maxlength="18" value="'+txt(nick.slice(0,18))+'"></label>'+
  (keepVerified?'':'<button class="primary cta" id="p9CloneTrial">创建独立试算副本<small style="color:#e8fff5">隔离共享账本，不影响正式库存</small></button>')+
  (br.kind==='official'?'<button class="'+(keepVerified?'primary':'secondary')+' cta" id="p9CloneOfficial">创建同分支正式副本</button>':''));
 const doClone=async asTrial=>{
  const nick=el('p9CloneNick').value.trim().slice(0,18);
  closeP9Modal();
  const ok=await commitArchive(cand=>{
   const cur=cand.files[cand.index];
   if(s!==owner||cur.id!==owner.id||cand.activeBranchId!==br.id)throw Error('P9:档案已变化，请重试');
   const copy=clone(cur);
   delete copy.teamPinned;
   copy.id=uid('p');
   copy.nick=nick||((asTrial?'试算 · ':'副本 · ')+who(cur)).slice(0,18);
   copy.trial=asTrial||cand.branches.find(b=>b.id===cur.branchId).kind==='trial';
   copy.demo=false;
   // Detach inherited done steps from original ledger txId so copy never double-refunds original tx.
   copy.done.forEach(st=>{st.txId=null;st.sharedSpend=null});
   if(copy.trial&&isSharedActive(cur)){
    copy.limits=effectiveLimits(cur);
    if(copy.kit)copy.kit={...copy.kit,elephant:effectiveElephant(cur)}
   }
   cand.files.push(copy);
   cand.activeProfileId=copy.id;
   cand.index=cand.files.length-1
  },asTrial?'创建试算副本前':'复制档案前',{stay:true});
  if(ok){
   teamFilter='all';discard();planned=null;go(3);
   toast(asTrial?'已创建独立试算副本':owner.trial?'已另存正式档，请核对配装与库存':'已创建正式副本')
  }
 };
 if(el('p9CloneTrial'))el('p9CloneTrial').onclick=()=>doClone(true);
 if(el('p9CloneOfficial'))el('p9CloneOfficial').onclick=()=>doClone(false)
}
function openPinCheckpoint(){
 openP9Modal('标记关键检查点',
  '<p class="hint">关键检查点会长期保留，不受最近 20 份滚动快照清理影响，可用于日后另建分支或整队回溯。</p>'+
  '<label>检查点说明<input id="p9CpNote" maxlength="40" placeholder="例如：第 8 节战前全队状态"></label>'+
  '<button class="primary cta" id="p9SaveCp">保存关键检查点</button>');
 el('p9SaveCp').onclick=async()=>{
  const note=el('p9CpNote').value.trim()||'关键检查点';
  closeP9Modal();
  const ok=await commitArchive(cand=>{
   const br=cand.branches.find(b=>b.id===cand.activeBranchId);
   appendCheckpoint(cand,br,cand.activeProfileId,note,true)
  },'保存关键检查点前',{go:3});
  if(ok)toast('已保存关键检查点')
 }
}
function openCreateBranchModal(cpId=null){
 const br=currentBranch();
 const cp=cpId?branchCheckpoints(br.id).find(c=>c.id===cpId):null;
 const title=cp?'从检查点另建分支':'从当前进度另建分支';
 const defName=(cp?'分支 · '+cp.reason:'分支 · '+br.name).slice(0,24);
 openP9Modal(title,
  '<p class="hint">另建分支不会覆盖原分支。试算分支拥有独立库存副本，无权操作正式账本。</p>'+
  '<label>新分支名称<input id="p9BrName" maxlength="24" value="'+txt(defName)+'"></label>'+
  '<div class="grid two">'+
  '<button class="secondary" id="p9BrTrial">建为试算分支</button>'+
  '<button class="primary" id="p9BrOfficial">建为正式分支</button></div>');
 const build=async kind=>{
  const name=el('p9BrName').value.trim()||defName;
  closeP9Modal();
  const srcBranchId=br.id;
  const ok=await commitArchive(cand=>{
   const parent=cand.branches.find(b=>b.id===srcBranchId);
   const snap=cpId?cand.checkpoints.find(c=>c.id===cpId):appendCheckpoint(cand,parent,cand.activeProfileId,'分叉前节点',false);
   if(!snap)throw Error('P9:检查点不存在');
   const newBranchId=uid('br');
   const newInv=clone(snap.inventory);
   const newBranch={
    id:newBranchId,runId:parent.runId,name,kind,
    parentBranchId:parent.id,sourceCheckpointId:snap.id,createdAt:nowText(),
    questLog:[...(snap.questLog||[])],inventoryRev:0,inventory:newInv,ledger:[]
   };
   cand.branches.push(newBranch);
   let firstId=null;
   for(const px of snap.profiles){
    const copy=clone(px);
    copy.id=uid('p');
    copy.branchId=newBranchId;
    copy.trial=kind==='trial'?true:px.trial;
    copy.done.forEach(st=>{st.txId=null;st.sharedSpend=null});
    cand.files.push(copy);
    if(!firstId||px.id===snap.profileId)firstId=copy.id
   }
   cand.activeRunId=parent.runId;
   cand.activeBranchId=newBranchId;
   cand.activeProfileId=firstId;
   cand.index=cand.files.findIndex(f=>f.id===firstId)
  },'另建分支前',{go:3});
  if(ok){discard();planned=null;toast('已创建'+(kind==='trial'?'试算':'正式')+'分支「'+name+'」')}
 };
 el('p9BrTrial').onclick=()=>build('trial');
 el('p9BrOfficial').onclick=()=>build('official')
}
function openRestoreCheckpoint(cpId){
 const br=currentBranch();
 const cp=branchCheckpoints(br.id).find(c=>c.id===cpId);
 if(!cp)return;
 const nowInv=br.inventory.mode==='shared'?tiers.map((t,i)=>t+' '+br.inventory.stock[i]).join(' / ')+' · 战象 '+br.inventory.elephant:'独立库存';
 const cpInv=cp.inventory.mode==='shared'?tiers.map((t,i)=>t+' '+cp.inventory.stock[i]).join(' / ')+' · 战象 '+cp.inventory.elephant:'独立库存';
 openP9Modal('恢复本分支到检查点？',
  '<p class="note">将按同一时间点恢复「'+txt(br.name)+'」的全部角色状态与库存（恢复前会自动留档）。</p>'+
  '<p class="hint">目标节点：'+txt(cp.reason)+'（'+txt(cp.when)+'）</p>'+
  '<p class="hint">影响角色：'+cp.profiles.map(p=>txt(who(p))+' Lv.'+levelOf(p)).join('、')+'</p>'+
  '<p class="hint">库存变化：'+nowInv+' → '+cpInv+'</p>'+
  '<button class="primary cta" id="p9DoRestore">确认恢复整个分支</button>'+
  '<button class="secondary cta" id="p9BranchInstead">改为另建分支（不覆盖当前）</button>');
 el('p9BranchInstead').onclick=()=>{closeP9Modal();openCreateBranchModal(cpId)};
 el('p9DoRestore').onclick=async()=>{
  closeP9Modal();
  const brId=br.id;
  const ok=await commitArchive(cand=>{
   const b=cand.branches.find(x=>x.id===brId);
   const snap=cand.checkpoints.find(c=>c.id===cpId);
   if(!snap)throw Error('P9:检查点不存在');
   const before=invPair(b.inventory);
   b.inventory=clone(snap.inventory);
   const after=invPair(b.inventory);
   b.ledger.push({
    id:uid('tx'),when:nowText(),kind:'restore_branch',branchId:b.id,
    profileId:null,profileName:'全队账本',tier:-1,delta:0,
    before,after,refTxId:null,undoneBy:null,note:'恢复至「'+snap.reason+'」'
   });
   b.inventoryRev=(b.inventoryRev||0)+1;
   // Replace profiles of this branch with snapshot profiles, keeping other branches intact.
   cand.files=cand.files.filter(f=>f.branchId!==brId);
   const restored=snap.profiles.map(p=>{
    const c=clone(p);
    c.branchId=brId;
    c.runId=b.runId;
    c.done.forEach(st=>{if(st.txId&&!b.ledger.some(e=>e.id===st.txId))st.txId=null});
    return c
   });
   cand.files.push(...restored);
   const pickTarget=restored.find(p=>p.id===snap.profileId)||restored[0];
   cand.activeProfileId=pickTarget.id;
   cand.index=cand.files.findIndex(f=>f.id===pickTarget.id)
  },'恢复分支检查点前',{go:3});
  if(ok){discard();planned=null;toast('已恢复本分支到所选检查点')}
 }
}
function openPromoteTrialBranch(){
 const br=currentBranch();
 if(br.kind!=='trial')return;
 const members=branchProfiles(br.id);
 openP9Modal('将试算分支转为正式执行',
  '<p class="note">转为正式分支不会自动合并或覆盖原分支消耗。请核对游戏真实读档位置、全队状态，并确认当前实盘库存。</p>'+
  '<p class="hint">包含角色：'+members.map(m=>txt(who(m))+' Lv.'+levelOf(m)).join('、')+'</p>'+
  '<label>正式分支名称<input id="p9PromName" maxlength="24" value="'+txt(br.name.replace(/^试算[ ·：-]*/,'')||'正式分支')+'"></label>'+
  '<div class="grid two">'+tiers.map((t,i)=>'<label>'+t+'证实数<input type="number" inputmode="numeric" id="p9Prom'+i+'" min="0" max="999" value="'+br.inventory.stock[i]+'"></label>').join('')+
  '<label>战象兵专用证实数<input type="number" inputmode="numeric" id="p9Prom4" min="0" max="999" value="'+br.inventory.elephant+'"></label></div>'+
  '<label class="check7"><input id="p9PromAck" type="checkbox">已核对游戏真实读档位置、全队面板与上述实盘库存</label>'+
  '<div id="p9ModalErr" class="hint" style="color:var(--brass)"></div>'+
  '<button class="primary cta" id="p9ConfirmProm">确认为正式分支</button>');
 el('p9ConfirmProm').onclick=async()=>{
  try{
   if(!el('p9PromAck').checked)throw Error('请先勾选确认真实读档位置与实盘库存');
   const name=el('p9PromName').value.trim();
   if(!name)throw Error('请输入正式分支名称');
   const stock=[0,1,2,3].map(i=>parseP9Int('p9Prom'+i,tiers[i]+'证'));
   const elephant=parseP9Int('p9Prom4','战象兵专用证');
   closeP9Modal();
   const brId=br.id;
   const ok=await commitArchive(cand=>{
    const b=cand.branches.find(x=>x.id===brId);
    const before=invPair(b.inventory);
    b.kind='official';
    b.name=name;
    b.inventory={mode:'shared',stock:stock.slice(),elephant,confirmedAt:nowText()};
    const after=invPair(b.inventory);
    for(const f of cand.files){
     if(f.branchId!==brId)continue;
     f.trial=false;
     if(f.limits)f.limits.stock=stock.slice();
     if(f.kit)f.kit.elephant=elephant
    }
    b.ledger.push({
     id:uid('tx'),when:nowText(),kind:'promote_trial',branchId:b.id,
     profileId:null,profileName:'全队账本',tier:-1,delta:0,
     before,after,refTxId:null,undoneBy:null,note:'试算分支转为正式执行'
    });
    b.inventoryRev=(b.inventoryRev||0)+1;
    appendCheckpoint(cand,b,cand.activeProfileId,'试算转正式',true)
   },'试算转正式前',{go:3});
   if(ok)toast('已转为正式分支「'+name+'」')
  }catch(e){el('p9ModalErr').textContent=e.message}
 }
}
function memberGap(x){
 const t=x.goal?.training;
 if(!t||!x.limits?.stats)return 0;
 return total(t.targets.map((v,i)=>Math.max(0,v-x.limits.stats[i])))
}
function memberMissing(x){
 const m=[];
 if(!x.rows.length&&x.seed==null)m.push('缺观测');
 if(!x.limits?.stats)m.push('缺面板');
 return m
}
// A locked route spends one tier per profile, including manual, training and
// allocation goals. Already executed waits are decremented at confirmation.
// A timeline is a projection with future supplies and conditional exams, so
// we never substitute estimated or unconfirmed supplies for today's balance.
function teamDemand(members,br){
 const shared=br.kind==='official'&&br.inventory.mode==='shared';
 const rows=tierLabels.map((label,tier)=>({label,have:tier===4?br.inventory.elephant:br.inventory.stock[tier],need:0}));
 const hints=new Map();
 let unresolved=0,isolated=0;
 for(const x of members){
  const hint=memberPlanHint(x);
  hints.set(x.id,hint);
  if(!shared)continue;
  if(x.trial){isolated++;continue}
  if(hint.unknown){unresolved++;continue}
  if(hint.need>0)rows[hint.tier].need+=hint.need
 }
 const gaps=rows.filter(r=>r.need>r.have);
 let affected=0;
 for(const x of members){
  const h=hints.get(x.id);
  if(!shared||x.trial)continue;
  if(h.unknown){h.stockNote='证书待核实';continue}
  if(!h.need)continue;
  const r=rows[h.tier];
  h.conflict=r.need>r.have;
  if(h.conflict)affected++;
  h.stockNote=(h.conflict?'同队缺证 · ':'')+r.label+'需 '+h.need+' 张'
 }
 return {shared,rows,hints,affected,unresolved,isolated,gaps}
}
function teamDemandDetails(d){
 if(!d.shared)return '';
 const known=d.rows.some(r=>r.need);
 const title=d.gaps.length?d.gaps.map(r=>r.label+'缺 '+(r.need-r.have)+' 张').join('、'):
  d.unresolved?'有 '+d.unresolved+' 条分阶段路线待核实':known?'已知路线库存足够':'暂无路线占用证书';
 return `<details id="teamDemand" ${d.gaps.length?'class="teamShort"':''}>
 <summary>${title}</summary>
 <table><thead><tr><th>证书</th><th>库存</th><th>需用</th><th>余缺</th></tr></thead>
 <tbody>${d.rows.map(r=>`<tr><th scope="row">${r.label}</th><td>${r.have}</td><td>${r.need}</td><td class="${r.need>r.have?'teamDebt':''}">${r.need>r.have?'缺 '+(r.need-r.have):'余 '+(r.have-r.need)}</td></tr>`).join('')}</tbody></table>
 <small>只统计本分支正式档已锁定的剩余考试。试算档${d.isolated?'（'+d.isolated+' 份）':''}和未来补给不计入。预览不扣证。</small>
 ${d.gaps.length?'<button class="secondary cta" onclick="setTeamFilter(\'short\')">查看缺证涉及的 '+d.affected+' 份档案</button>':''}
 ${d.unresolved?'<button class="text cta" onclick="setTeamFilter(\'unknown\')">另有 '+d.unresolved+' 条分阶段路线未计入，查看 ›</button>':''}
 </details>`
}
function activeTeamGoal(x){
 return !!x.goal&&x.goal.index<x.goal.waits.length
}
function filterTeamMembers(members,d,filter=teamFilter){
 const result=members.filter(x=>{
  if(filter==='active')return activeTeamGoal(x);
  if(filter==='unverified')return needsSeedCheck(x);
  if(filter==='gap')return memberGap(x)>0;
  if(filter==='missing')return memberMissing(x).length>0;
  if(filter==='trial')return !!x.trial;
  if(filter==='official')return !x.trial;
  if(filter==='short')return !!d.hints.get(x.id).conflict;
  if(filter==='unknown')return d.shared&&!x.trial&&d.hints.get(x.id).unknown;
  if(filter==='covered')return d.shared&&!x.trial&&d.hints.get(x.id).need>0;
  return true
 });
 // recent is keyed by character in the existing archive. Keep every copy
 // accessible even when multiple archives represent the same character.
 if(filter==='recent'){
  const order=new Map(archive.recent.map((key,i)=>[key,i]));
  const recentRank=x=>x===s?-1:order.get(x.unitKey)??99;
  return result.sort((a,b)=>recentRank(a)-recentRank(b))
 }
 return result.sort((a,b)=>Number(b.teamPinned===true)-Number(a.teamPinned===true))
}
function teamStats(members,d){
 const pill=(key,label,n,state='')=>`<button type="button" class="tsPill ${state}" data-tf="${key}" aria-pressed="${teamFilter===key}" onclick="setTeamFilter(this.dataset.tf)">${label}${n==null?'':' <b>'+n+'</b>'}</button>`;
 const review=members.filter(needsSeedCheck).length;
 const stock=!d.shared?'<span class="tsPill">独立库存</span>':d.affected?pill('short','缺证预警',d.affected,'alert'):
  d.unresolved?pill('unknown','证书待核实',d.unresolved,'warn'):d.rows.some(r=>r.need)?pill('covered','库存覆盖',null,'ok'):'<span class="tsPill">暂无占用</span>';
 return '<div class="teamSummaryStrip" id="teamSummaryBar">'+pill('active','活跃路线',members.filter(activeTeamGoal).length)+
  pill('unverified','待核对',review,review?'warn':'')+stock+'</div>'
}
function memberPlanHint(x){
 if(x.goal){
  if(!activeTeamGoal(x))return {nextHint:'路线已完成'};
  const remWaits=x.goal.waits.slice(x.goal.index);
  const nextExIdx=remWaits.findIndex(w=>w>0);
  let nextHint='';
  if(nextExIdx===0)nextHint='本级需考 '+remWaits[0]+' 次';
  else if(nextExIdx>0)nextHint='距下次考 '+nextExIdx+' 级';
  else{
   const gear=x.goal.training?.gear||x.goal.manual?.gear;
   if(gear){
    const curJ=current(x).job;
    const swapIdx=gear.slice(x.goal.index).findIndex(g=>g.job!==curJ);
    nextHint=swapIdx===0?'本级转职':swapIdx>0?'距转职 '+swapIdx+' 级':'剩 '+remWaits.length+' 级'
   }else nextHint='剩 '+remWaits.length+' 级'
  }
  return {nextHint,need:total(remWaits),tier:x.goal.resourceTier??x.limits?.tier??0}
 }
 if(x.timeline&&x.timeline.end>levelOf(x)){
  const nextPt=(x.timeline.points||[]).find(p=>p.level>levelOf(x));
  return {nextHint:nextPt?'距节点 Lv.'+nextPt.level+'('+(nextPt.level-levelOf(x))+')':'分阶段至 Lv.'+x.timeline.end,unknown:true}
 }
 return {nextHint:''}
}
function memberRouteLabel(x){
 if(x.seed==null)return '未反解 · '+x.rows.length+' 次观测';
 return seedSource(x)+' · '+(x.goal?memberGoalLabel(x):needsSeedCheck(x)?'可试算':'可规划')
}
function memberGoalLabel(x){
 if(x.goal?.training){
  const gap=memberGap(x);
  return '培养至 Lv.'+x.goal.training.end+(gap?' · 缺 '+gap+' 点':' · 已达标')
 }
 if(x.goal?.outfit)return '配装路线 · '+goalStatus(x.goal);
 return (x.goal.manual?'手动路线':goalNames[x.goal.kind])+' · '+goalStatus(x.goal)
}
function setTeamFilter(f){
 teamFilter=f;
 render();
 el('teamSummaryBar')?.scrollIntoView({block:'nearest'})
}
async function toggleMemberPin(id){
 const branchId=archive.activeBranchId;
 const ok=await commitArchive(cand=>{
  const person=cand.files.find(f=>f.id===id&&f.branchId===branchId);
  if(!person||cand.activeBranchId!==branchId)return false;
  if(person.teamPinned===true)delete person.teamPinned;
  else person.teamPinned=true
 },'修改常用档案前',{stay:true});
 if(ok){
  if(teamFilter==='recent')teamFilter='all';
  render();
  el('teamSummaryBar')?.scrollIntoView({block:'nearest'});
  toast(archive.files.find(x=>x.id===id)?.teamPinned?'已置顶到队伍与切换列表':'已取消置顶')
 }
}
function toggleTeamBatchMode(force){
 teamBatchMode=typeof force==='boolean'?force:!teamBatchMode;
 teamBatchIds.clear();
 render()
}
function toggleBatchProfile(id){
 const mates=branchProfiles(archive.activeBranchId);
 const maxDel=Math.max(0,mates.length-1);
 if(teamBatchIds.has(id)){teamBatchIds.delete(id);render();return}
 if(teamBatchIds.size>=maxDel)return toast('当前分支至少需保留 1 份档案');
 teamBatchIds.add(id);
 render()
}
function selectBatchFiltered(trials=false){
 const members=branchProfiles();
 const list=filterTeamMembers(members,teamDemand(members,currentBranch()),trials?'trial':teamFilter);
 teamBatchIds.clear();
 // If the entire branch is in scope, preserve the active profile by default.
 for(const x of list)if(list.length<members.length||x.id!==s.id)teamBatchIds.add(x.id);
 if(!teamBatchIds.size)toast(trials?'当前分支没有可选的试算档':'当前筛选没有可选档案');
 render()
}
function confirmBatchDelete(){
 ensureArchiveV2();
 const owner=archive,brId=archive.activeBranchId,mates=branchProfiles(brId);
 const chosen=mates.filter(x=>teamBatchIds.has(x.id));
 const visible=new Set(filterTeamMembers(mates,teamDemand(mates,currentBranch())));
 const hidden=chosen.filter(x=>!visible.has(x));
 // The review is a local draft. Cross-filter selections require an explicit opt-in.
 const delIds=new Set(chosen.filter(x=>visible.has(x)).map(x=>x.id));
 if(!chosen.length)return toast('请先选择要删除的档案');
 if(chosen.length>=mates.length)return toast('当前分支至少需保留 1 份档案');
 ask('核对待删除档案','',async()=>{
  const count=delIds.size;
  if(!count)return toast('没有勾选档案，未删除');
  if(owner!==archive||archive.activeBranchId!==brId)return toast('档案已变化，请重新选择');
  const switching=delIds.has(s.id);
  const ok=await commitArchive(cand=>{
   const remain=cand.files.filter(f=>f.branchId!==brId||!delIds.has(f.id));
   const next=remain.find(f=>f.branchId===brId);
   if(cand.activeBranchId!==brId||cand.files.length-remain.length!==count)throw Error('P9:档案已变化，请重新选择');
   if(!next)throw Error('P9:当前分支至少需保留 1 份档案');
   cand.files=remain;
   if(switching)cand.activeProfileId=next.id;
   cand.index=remain.findIndex(f=>f.id===cand.activeProfileId)
  },'批量删除档案前',{stay:true});
  if(ok){
   if(switching){discard();planned=null}
   teamBatchMode=false;teamFilter='all';teamBatchIds.clear();
   toast('已删除 '+count+' 份档案');go(3)
  }
 },'确认删除');
 const body=el('detail');
 body.innerHTML=(hidden.length?`<strong class="batchRisk">筛选外 ${hidden.length} 份已取消勾选，默认保留。</strong>`:'')+
  '<span class="batchReview">'+chosen.map(x=>`<label><input type="checkbox" data-review-pid="${txt(x.id)}" ${visible.has(x)?'checked':''}>
   <span>${txt(who(x))} · Lv.${levelOf(x)}<small>${x.trial?'试算档':'正式档'} · ${txt(catalog.jobs[current(x).job].name)}${x.id===s.id?' · 当前':''}${visible.has(x)?'':' · 筛选外'}</small></span></label>`).join('')+'</span>'+
  '<strong id="batchReviewTotal" aria-live="polite"></strong><small>仅删除这里勾选的档案。操作前自动保留快照，可在「更多 → 备份与恢复」找回。</small>';
 const update=()=>{
  el('batchReviewTotal').textContent='将删除 '+delIds.size+' 份，保留 '+(mates.length-delIds.size)+' 份'+(delIds.has(s.id)?'，并切换当前档案。':'。')
 };
 body.querySelector('.batchReview').onchange=e=>{
  const box=e.target;
  if(box.checked)delIds.add(box.dataset.reviewPid);else delIds.delete(box.dataset.reviewPid);
  update()
 };
 update()
}
let teamViewBranch=null,checkpointLimit=12;
function teamCheckpoints(cps){
 const newest=cps.slice().reverse();
 const sorted=[...newest.filter(cp=>cp.pinned),...newest.filter(cp=>!cp.pinned)];
 return sorted.slice(0,checkpointLimit).map(cp=>`<div class="row" data-key-point="${cp.pinned}">
  <div class="grow"><b>${cp.pinned?'★ ':''}${txt(cp.reason)}</b><small>${txt(cp.when)} · ${cp.profiles.length} 人</small></div>
  <button class="text" data-cp-branch="${txt(cp.id)}" onclick="openCreateBranchModal(this.dataset.cpBranch)">另建分支</button>
  <button class="text" data-cp-restore="${txt(cp.id)}" onclick="openRestoreCheckpoint(this.dataset.cpRestore)">恢复</button></div>`).join('')+
  (sorted.length>checkpointLimit?`<button id="loadMoreCp" class="secondary cta" onclick="moreTeamCheckpoints()">查看更多（还有 ${sorted.length-checkpointLimit} 个）</button>`:'')||
  '<p class="hint">确认操作或手动标记后将显示在这里</p>'
}
function moreTeamCheckpoints(){
 checkpointLimit+=12;
 el('teamCheckpoints').innerHTML=teamCheckpoints(branchCheckpoints())
}
function team(){
 ensureArchiveV2();
 const run=currentRun(),br=currentBranch(),branches=runBranches(run.id);
 const allMembers=branchProfiles(br.id);
 if(allMembers.length<=1&&teamBatchMode){teamBatchMode=false;teamBatchIds.clear()}
 for(const id of [...teamBatchIds])if(!allMembers.some(m=>m.id===id))teamBatchIds.delete(id);
 const spent=branchSpentSummary(br);
 const parentBr=br.parentBranchId?archive.branches.find(b=>b.id===br.parentBranchId):null;
 const cps=branchCheckpoints(br.id);
 if(teamViewBranch!==br.id){
  teamViewBranch=br.id;teamFilter='all';teamBatchMode=false;teamBatchIds.clear();checkpointLimit=12
 }
 const demand=teamDemand(allMembers,br);
 if((teamFilter==='short'&&!demand.affected)||(teamFilter==='unknown'&&!demand.unresolved)||
    (teamFilter==='covered'&&(!demand.shared||demand.affected||demand.unresolved||!demand.rows.some(r=>r.need))))teamFilter='all';
 const filtered=filterTeamMembers(allMembers,demand);
 const runOpts=archive.runs.map(r=>'<option value="'+txt(r.id)+'" '+(r.id===run.id?'selected':'')+'>'+txt(r.name)+'</option>').join('');
 const brOpts=branches.map(b=>'<option value="'+txt(b.id)+'" '+(b.id===br.id?'selected':'')+'>'+(b.kind==='trial'?'[试算] ':'')+txt(b.name)+'</option>').join('');
 const invCard=br.inventory.mode==='shared'
  ?'<section class="card p9Inv" id="inventoryCard"><div class="line"><h2>'+(br.kind==='trial'?'试算库存副本':'分支共享库存')+'</h2><span class="badge">'+(br.kind==='trial'?'试算隔离':'共享账本')+'</span></div>'+
   '<div class="p9StockGrid">'+tiers.map((t,i)=>'<div><small>'+t+'证</small><b>'+br.inventory.stock[i]+'</b></div>').join('')+'<div><small>战象证</small><b>'+br.inventory.elephant+'</b></div></div>'+
   teamDemandDetails(demand)+
   '<div class="grid two"><button class="secondary" id="auditStockBtn" onclick="openAuditInventory()">盘点库存</button><button class="primary" id="openTeamAllocBtn" onclick="openTeamAllocate()">全队资源分配</button></div>'+
   '<details id="ledgerDetails"><summary>已支出 '+spent.total+' 张 · 查看流水（'+br.ledger.length+'）</summary>'+
   (br.ledger.length?br.ledger.slice().reverse().slice(0,30).map(tx=>{
    const item=tx.tier>=0?tierLabels[tx.tier]+' '+(tx.delta>0?'+':'')+tx.delta:'盘点/变更';
    return '<div class="row"><div class="grow"><b>'+txt(ledgerKindNames[tx.kind]||tx.kind)+'</b> · '+txt(tx.profileName)+'<small>'+txt(tx.when)+' · '+txt(tx.note)+(tx.undoneBy?' · 已撤回':'')+'</small></div><em>'+txt(item)+'</em></div>'
   }).join(''):'<p class="hint">暂无库存流水</p>')+'</details></section>'
  :'<section class="card p9Inv" id="inventoryCard"><div class="line"><h2>分支库存</h2><span class="badge">独立库存（兼容旧档）</span></div>'+
   '<small>全队共用证书时，按游戏背包实数启用。</small>'+
   (br.kind==='official'?'<button class="secondary cta" id="enableSharedBtn" onclick="openEnableShared()">启用共享库存</button>':'')+'</section>';
 const filterBar='<div class="p9Filters" role="group" aria-label="队伍筛选">'+[
  ['all','全部 '+allMembers.length],
  ['official','正式档'],
  ['trial','试算档'],
  ['gap','有缺口'],
  ['missing','缺资料'],
  ['recent','最近角色']
 ].map(([k,label])=>'<button type="button" data-tf="'+k+'" aria-pressed="'+(teamFilter===k)+'" onclick="setTeamFilter(\''+k+'\')">'+label+'</button>').join('')+'</div>';
 const reviewCnt=allMembers.filter(needsSeedCheck).length;
 const summaryStrip=teamStats(allMembers,demand);
 const hiddenCount=teamBatchIds.size-filtered.filter(x=>teamBatchIds.has(x.id)).length;
 const batchBar=teamBatchMode?`<div class="batchBar">
   <div class="line"><b>已选 ${teamBatchIds.size} / 最多可删 ${allMembers.length-1} 份</b><button type="button" class="text" onclick="toggleTeamBatchMode(false)">取消</button></div>
   ${hiddenCount?`<small>筛选外 ${hiddenCount} 份，确认时默认保留。</small>`:''}
   <div class="p9Filters"><button type="button" id="batchSelTrials" onclick="selectBatchFiltered(true)">全分支试算档</button><button type="button" id="batchSelAll" onclick="selectBatchFiltered()">选择当前列表</button><button type="button" onclick="teamBatchIds.clear();render()">清空</button></div></div>`:'';
 const memberCards=filtered.map(x=>{
  const idx=archive.files.indexOf(x),selected=x.id===s.id,pinned=x.teamPinned===true;
  const checked=teamBatchMode&&teamBatchIds.has(x.id);
  const miss=memberMissing(x),hint=demand.hints.get(x.id);
  const tags=(x.trial?'<i class="p9Tag trial">试算</i>':'<i class="p9Tag official">正式</i>')+(x.demo?'<i class="p9Tag">示例</i>':'');
  const need=hint.stockNote?`<i class="p9Tag ${hint.conflict||hint.unknown?'warn':'ok'}">${txt(hint.stockNote)}</i>`:'';
  const clickFn=teamBatchMode?'toggleBatchProfile(this.dataset.pid)':'pick('+idx+')';
  const statusClass=needsSeedCheck(x)?'needsReview':seedStatus(x)+(activeTeamGoal(x)?' onRoute':'');
  const route=x.goal?seedSource(x)+' · '+(x.goal.training?memberGoalLabel(x):x.goal.manual?'手动路线':x.goal.outfit?'配装路线':goalNames[x.goal.kind]):memberRouteLabel(x);
  const statusExtra=miss.length?' · <span class="missingInfo">'+txt(miss.join('/'))+'</span>':'';
  const next=hint.nextHint?`<small class="teamNext"><span>${txt(hint.nextHint)}</span>${need}</small>`:'';
  const pin=teamBatchMode||allMembers.length<2?'':`<button type="button" class="teamPin" data-pin-profile="${txt(x.id)}" aria-pressed="${pinned}" aria-label="${pinned?'取消置顶':'置顶'}${txt(who(x))}" onclick="toggleMemberPin(this.dataset.pinProfile)">${pinned?'★':'☆'}</button>`;
  return `<div class="teamEntry">
   <button class="member${checked?' batchChecked':''}" data-profile="${idx}" data-pid="${txt(x.id)}" aria-pressed="${teamBatchMode?checked:selected}" onclick="${clickFn}">
    ${avatar(x.unit,true)}<div class="memberInfo"><div class="memberName"><b>${txt(who(x))}</b><small class="p9Tags">${tags}</small></div>
    <small>Lv.${levelOf(x)} · ${txt(catalog.jobs[current(x).job].name)} · 可考 ${availableExams(x)} 次</small>
    <small class="memberStatus ${statusClass}">${txt(route)}${statusExtra}</small>${next}</div>
    <span class="memberAction">${teamBatchMode?(checked?'✓ 已选':'点选'):(selected?'当前':'›')}</span>
   </button>${pin}</div>`
 }).join('')||'<p class="hint" style="grid-column:1/-1;text-align:center">'+(teamFilter==='unverified'?'没有需要核对的种子':'当前筛选下没有档案')+'</p>';
 const promote=!teamBatchMode&&canKeepTrial()?'<button type="button" class="secondary cta" id="teamKeepTrial" onclick="openCloneProfile(true)">当前试算已验证 · 另存正式档 ›</button>':'';
 return '<section class="card p9Bar"><details id="branchTools" '+(br.kind==='trial'?'open':'')+'><summary>'+txt(run.name)+' · '+txt(br.name)+'　'+(br.kind==='trial'?'试算':'正式')+' ▾</summary>'+
  (br.kind==='trial'?'<div class="note">当前为试算分支，所有消耗均独立计算，不影响正式分支库存。<button class="text" id="promoteTrialBtn" onclick="openPromoteTrialBranch()">转为正式执行 ›</button></div>':'')+
  '<div class="grid two"><label>当前周目<select id="runSelect" onchange="switchRun(this.value)">'+runOpts+'</select></label>'+
  '<label>存档分支<select id="branchSelect" onchange="switchBranch(this.value)">'+brOpts+'</select></label></div>'+
  (parentBr?'<small class="hint">分叉自「'+txt(parentBr.name)+'」'+(br.sourceCheckpointId?' · 来自检查点':'')+'</small>':'')+
  '<div class="grid two" style="margin-top:8px"><button class="secondary" id="newRunBtn" onclick="openNewRun()">＋ 新周目</button><button class="secondary" id="newBranchBtn" onclick="openCreateBranchModal()">＋ 另建分支</button></div></details></section>'+
  invCard+
  '<section class="card team"><div class="line"><h2>我的队伍 <small>'+allMembers.length+' 份档案</small></h2><div style="display:flex;gap:8px;align-items:center">'+(allMembers.length>1?'<button class="text" id="batchDeleteToggle" onclick="toggleTeamBatchMode()">'+(teamBatchMode?'完成':'批量删除')+'</button>':'')+'<button class="text" onclick="create()">＋ 新建</button></div></div>'+
  summaryStrip+filterBar+batchBar+promote+
  (teamFilter==='unknown'&&demand.affected?'<p class="hint seedTip">仅显示证书用量待核实的分阶段路线。</p>':'')+
  (teamFilter==='unverified'&&reviewCnt&&!teamBatchMode?'<p class="hint seedTip">选中档案后去首页对照涨点。每次在游戏中升级，涨点一致再确认，连续两级即可验证。</p>':'')+
  (!teamBatchMode&&allMembers.length>1?'<small class="holdTip">轻点切换，星标置顶，长按可删除</small>':'')+
  '<div class="grid squad">'+memberCards+'</div>'+
  (teamBatchMode
   ?'<button class="primary cta" id="batchDeleteConfirm" '+(teamBatchIds.size?'':'disabled')+' onclick="confirmBatchDelete()">删除已选（'+teamBatchIds.size+' 份）</button>'
   :'<div class="grid two" style="margin-top:10px"><button class="secondary" onclick="setup()">当前档案设置</button><button class="secondary" id="cloneProfileBtn" onclick="openCloneProfile()">复制当前档案</button></div>'+(allMembers.length>1?'<button class="text cta" onclick="removeProfile()">删除当前档案</button>':''))+
  '</section>'+
  '<section class="card" id="checkpointsCard"><div class="line"><h2>检查点与回溯 <small>'+cps.length+' 个</small></h2><button class="text" id="pinCpBtn" onclick="openPinCheckpoint()">＋ 标记关键节点</button></div>'+
  '<p class="hint">已确认操作自动留档（每分支保留最多 '+MAX_AUTO_CHECKPOINTS+' 个普通自动点，关键标记和分支来源长期保留），可随时另建分支或整队恢复。</p>'+
  '<div id="teamCheckpoints">'+teamCheckpoints(cps)+'</div>'+
  '</section><button class="text cta" onclick="go(5)">备份与恢复　›</button>'
}
