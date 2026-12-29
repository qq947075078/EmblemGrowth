'use strict';
function about(){return '<div class="card"><h3>纹章助手　1.26.1'+(prefs.aiAvailable?' · AI 可选版':' · 离线版')+'</h3><p class="hint">'+(prefs.aiAvailable?'非官方工具。开启 AI 后仅在主动测试或发送时访问所选服务。':'非官方离线工具。')+'仅支持随机成长，结果请以游戏实机为准。数据保存在本机，卸载会清除档案。</p><details><summary>角色头像来源</summary><p class="hint">主角肖像来自 Fire Emblem Wiki。其余头像来自 LPegasus / fe-fortune-s-weave 整理的 GameWith 图像。游戏美术归原权利人所有，本地预览。</p></details><details><summary>计算核心及许可</summary><p>FEFWRNGSolver · rusted-coil<br>github.com/rusted-coil/FEFWRNGSolver</p><pre>'+txt(catalog.license)+'</pre></details></div>'}
function computePanelFromBase(profile,position){
 if(!profile?.baseStats||profile.baseStats.length!==9)return null;
 const out=profile.baseStats.slice();
 if(position==='end'&&Array.isArray(profile.rows)){
  for(const r of profile.rows){
   for(let i=0;i<9;i++)if(r[i]>0)out[i]=Math.min(999,out[i]+r[i])
  }
 }
 return out
}
function pick(i,reason="切换档案前",dest=4){
 ensureArchiveV2();
 const target=archive.files[i];if(!target)return;
 archive.index=i;archive.activeProfileId=target.id;archive.activeBranchId=target.branchId;archive.activeRunId=target.runId;
 s=target;rememberUnit();discard();planned=null;save(reason);go(dest)
}
function create(){
 if(!exampleOpen)return setup(true);
 if(showExample(false))setup(true,'startRecord')
}
function removeProfile(id=s.id,held=false){
 if(busy||savingAction||restoreBusy)return toast('请等待当前操作完成');
 ensureArchiveV2();
 const branch=archive.activeBranchId, mates=branchProfiles(branch);
 const target=mates.find(f=>f.id===id);
 if(!target)return;
 if(mates.length<=1)return toast('当前分支至少需保留一份档案');
 const active=target===s;
 const label=who(target)+' · Lv.'+levelOf(target)+' · '+catalog.jobs[current(target).job].name;
 const kind=(active?'当前':'')+(target.trial?'试算档':'正式档');
 ask('删除这份'+kind+'？','「'+label+'」'+(active?'删除后将切换到同分支其他档案。':'删除后仍使用当前档案。')+
  '操作前会保留快照，可在「更多 → 备份与恢复」找回。',async()=>{
   if(archive.activeBranchId!==branch||!archive.files.includes(target))return toast('档案已变化，请重新选择');
   const ok=await commitArchive(a=>{
    const index=a.files.findIndex(x=>x.id===id&&x.branchId===branch);
    if(index<0||a.activeBranchId!==branch)return false;
    a.files.splice(index,1);
    const next=a.files.find(x=>x.branchId===branch);
    if(!next)throw Error('P9:当前分支至少需保留一份档案');
    if(a.activeProfileId===id)a.activeProfileId=next.id;
    a.index=a.files.findIndex(x=>x.id===a.activeProfileId)
   },'删除档案前',{stay:true});
   if(!ok){closeP9Modal();return}
   closeP9Modal();teamBatchMode=false;teamBatchIds.clear();
   discard();planned=null;go(3);toast('已删除「'+who(target)+'」')
 },held?'确认删除':'确认')
}

// Delegate to both lists because filtering replaces their buttons.
(()=>{
 const card=e=>e.target.closest('.squad .member[data-pid],#quickRows .quickRow[data-pid]');
 let press=null,blocked=null;
 function cancel(){
  if(!press)return;
  clearTimeout(press.timer);press.node.classList.remove('holding');press=null
 }
 function show(node){
  cancel();
  if(!node.isConnected||node===blocked||teamBatchMode&&node.matches('.member'))return;
  blocked=node;
  removeProfile(node.dataset.pid,true)
 }
 document.addEventListener('pointerdown',e=>{
  cancel();
  blocked=null;
  const node=card(e);
  if(!node||!e.isPrimary||e.button!==0||teamBatchMode&&node.matches('.member'))return;
  node.classList.add('holding');
  press={node,id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>show(node),520)}
 },true);
 document.addEventListener('pointermove',e=>{
  if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)cancel()
 },true);
 for(const type of ['pointerup','pointercancel','scroll'])document.addEventListener(type,cancel,true);
 window.addEventListener('blur',cancel);
 document.addEventListener('contextmenu',e=>{
  const node=card(e);if(!node)return;
  e.preventDefault();
  if(press?.node===node||e.pointerType!=='touch')show(node)
 },true);
 document.addEventListener('click',e=>{
  if(blocked&&card(e)===blocked&&e.detail!==0){
   e.preventDefault();e.stopImmediatePropagation();blocked=null
  }
 },true)
})();

function select(id,title,data,idx){return '<label>'+title+'<select id="'+id+'">'+data.map((v,i)=>'<option value="'+i+'" '+(idx===i?'selected':'')+'>'+txt(v)+'</option>').join('')+'</select></label>'}
let draft,version=0;
function setup(add=false,focusSection=''){
 const starting=add&&usingStarter()&&!exampleOpen&&['startRecord','startPictures','startSeed'].includes(focusSection);
 document.body.classList.toggle('welcomeScreen',starting);
 activeId++;planned=null;setScreen(false);version++;document.body.dataset.page='setup';
 draft=clone(add?fresh():s);
 const hasBase=Array.isArray(draft.baseStats)&&draft.baseStats.length===9;
 const bsVals=hasBase?draft.baseStats:zero();
 el('app').innerHTML='<div class="card"><div class="line"><h2>'+(add?'建立新档案':'档案设置')+'</h2><button class="text" id="dismiss">取消</button></div><input id="unit" type="hidden" value="'+draft.unit+'"><button id="chooseUnit" type="button" class="line" onclick="showRoster()"></button>'+jobField('job',draft.job)+'<div id="mount"></div>'+'<div class="grid two">'+input('base','记录起始等级',draft.base,1,99)+select('floor','成长保底',['无保底','至少 2 项'],draft.floor/2)+'</div><details id="baseStatsBox"'+(hasBase||focusSection==='baseStats'?' open':'')+'><summary>反解起始属性（可选 · Lv.<span id="baseStatsLv">'+draft.base+'</span> 初始面板）</summary><label style="display:flex;align-items:center;justify-content:space-between;gap:9px;margin:8px 0 4px"><b>记录起始九维属性</b><input type="checkbox" id="enableBaseStats" style="width:20px;height:20px;margin:0;flex:none;accent-color:#166653"'+(hasBase||focusSection==='baseStats'?' checked':'')+'></label><p class="hint">填写第 1 次观测升级前的九项基本值，不含兵种、赋予等加成（留空不影响反解）。采用种子后会自动按读档位置同步到推演与规划，直接预览凹点后的最终面板。</p><fieldset id="baseStatsFields" style="border:0;margin:0;padding:0;min-width:0"'+(hasBase||focusSection==='baseStats'?'':' disabled')+'>'+'<div class="grid stats">'+names.map((n,i)=>input('bs'+i,n,bsVals[i],0,999)).join('')+'</div></fieldset></details><label>档案名称<input id="nick" maxlength="18" placeholder="默认使用角色名" value="'+txt(draft.nick)+'"></label><details id="growthOptions"><summary>成长率与额外修正</summary><p class="hint">穆的成长预兆已计入。切换配置后会重新计算，请最后核对。</p>'+select('bonus','额外成长修正',['无','战车兵之道 35','战车兵之道 45','战象兵之道 45'],draft.bonus)+'<h3>合计成长率（%）</h3><div class="grid stats">'+names.map((n,i)=>input('r'+i,n,draft.rates[i],0,200)).join('')+'</div></details><button class="cta primary" id="apply">保存档案</button></div>';
 if(starting){
  el('apply').textContent=focusSection==='startPictures'?'保存并选择升级截图':focusSection==='startSeed'?'保存并输入种子':'保存并开始记录';
  el('chooseUnit').insertAdjacentHTML('beforebegin','<p class="hint startExplain">'+(focusSection==='startSeed'?'填写当前种子对应的职业与等级。':'起始等级填第一次观察升级前的等级。例如记录 20 → 21，填 20。')+'</p>')
 }
 updateChoice();scrollTo(0,0);el('dismiss').onclick=()=>go(tab);
 el('base').oninput=()=>{if(el('baseStatsLv'))el('baseStatsLv').textContent=el('base').value||'?'};
 el('enableBaseStats').onchange=()=>{el('baseStatsFields').disabled=!el('enableBaseStats').checked};
 if(focusSection==='baseStats')setTimeout(()=>el('baseStatsBox')?.scrollIntoView({block:'center'}),40);
 let startRoute=0;
 function bindAnimals(){
  const u=catalog.units[+el('unit').value];let j=el('job');
  if(jobLock(catalog.jobs[+j.value],u)){j.value='0';draft.animal='';draft.bond=0}
  el('jobLabel').innerHTML=jobCaption(+j.value);
  const mounted=!!catalog.jobs[+j.value].animals.length;
  const chooseRoute=add&&mounted;
  el('mount').innerHTML=(chooseRoute?select('startMountRoute','第一部坐骑规则',['其他篇章或暂不指定',...protagonistRoutes.slice(1)],startRoute):'')+
   mountFields(+j.value,draft.animal,draft.bond,false)+
   (!add&&mounted&&restrictMounts(draft.kit)?'<small class="hint">这里保留反解时的原始配置。续算时按篇章计算，'+txt(mountHint(draft.kit,draft.unit))+'</small>':'');
  if(chooseRoute){
   const routeField=el('startMountRoute');
   routeField.onchange=()=>{
    startRoute=+routeField.value;
    draft.animal=catalog.jobs[+j.value].animals[+el('animal').value-1]?.id||'';
    draft.bond=+el('bond').value;bindAnimals();recalc()
   };
   filterMountSelect(el('animal'),+j.value,+el('unit').value,{stage:1,route:startRoute});
   if(!+el('animal').value)el('bond').value=0
  }
  syncMount(false);
  el('animal').onchange=()=>{syncMount(false);recalc()};
  el('bond').onchange=recalc;
 }
 function config(){let job=+el('job').value;return {job,unit:+el('unit').value,bond:+el('bond').value,animal:catalog.jobs[job].animals[+el('animal').value-1]?.id||'',bonus:+el('bonus').value}}
 async function recalc(){
   let current=++version;el('apply').disabled=true;
   let values=await rpc('setup',config());if(current!==version||!el('apply'))return;
   values.forEach((x,i)=>el('r'+i).value=x);el('apply').disabled=false
 }
 bindAnimals();
 el('unit').onchange=()=>{updateChoice();el('floor').value=catalog.units[+el('unit').value].hasPrePartThreeGuarantee?'1':'0';bindAnimals();recalc()};
 el('job').onchange=()=>{draft.animal='';draft.bond=0;bindAnimals();recalc()};
 el('bonus').onchange=recalc;
 if(add)recalc();
 el('apply').onclick=async()=>{
    const invalid=[...el('app').querySelectorAll('input[type=number]')].find(input=>!input.disabled&&(!input.value||!input.validity.valid));
    if(invalid){
      if(invalid.closest('details'))invalid.closest('details').open=true;
      invalid.focus();toast('请填写 '+invalid.min+' 至 '+invalid.max+' 的整数');return
    }
    const baseStats=el('enableBaseStats').checked?names.map((_,i)=>number('bs'+i)):null;
    Object.assign(draft,config(),{base:number('base'),baseStats,nick:el('nick').value.trim(),floor:+el('floor').value*2,rates:names.map((n,i)=>number('r'+i))});
    const changed=['base','unit','job','animal','bond','bonus','floor','rates'].some(k=>String(s[k])!==String(draft[k]));
    async function commit(){
      ensureArchiveV2();
      if(s.unit!==draft.unit)delete draft.atlasExcluded;
      if(changed||add){draft.position="end";draft.goal=null;draft.kit=null;draft.origin=null;draft.verified=false;delete draft.matchStreak;draft.limits=null;draft.current=null;draft.spare=null;draft.swaps=0;draft.rows=[];draft.done=[];draft.seed=null;draft.solved=null;draft.demo=false}
      else if(draft.baseStats&&!draft.done?.length&&!draft.limits?.stats){
       const synced=computePanelFromBase(draft,draft.position||'end');
       if(synced)draft.limits={...(draft.limits||{stock:null,tier:0}),stats:synced,caps:draft.limits?.caps||Array(9).fill(99),minimums:draft.limits?.minimums||zero()}
      }
      if(add){
       if(startRoute&&el('startMountRoute'))draft.kit={jobs:[draft.job],mounts:draft.animal?[{id:draft.animal,bond:draft.bond}]:[],
        stage:1,route:startRoute,fame:0,elephant:0,levels:1,minimum:0,required:[]};
       draft.id=uid('p');draft.runId=archive.activeRunId;draft.branchId=archive.activeBranchId;
       draft.trial=currentBranch().kind==='trial';
       if(starting){
        const entry=clone(draft);
        if(!usingStarter()||!await commitArchive(a=>{
         if(a.activeProfileId!==welcomeId||a.files.length!==1)return false;
         a.files=[entry];a.index=0;a.activeProfileId=entry.id;
         a.recent=[catalog.units[entry.unit].portrait]
        },'建立首份档案',{stay:true}))return;
        welcomeId=null;discard();
        go(focusSection==='startSeed'?1:0);
        if(focusSection==='startPictures')openOcrImporter();
        if(focusSection==='startSeed'){el('given').closest('.card').scrollIntoView({block:'center'});el('given').focus({preventScroll:true})}
        return
       }
       archive.files.push(draft);archive.index=archive.files.length-1
      }
      else archive.files[archive.index]=draft;
      pick(archive.index,add?"新建档案前":"更新档案前",focusSection==='baseStats'?tab:4)
    }
    if(!add&&changed&&(s.rows.length||s.seed!=null))ask('更改成长条件','将清除当前档案的原有记录、种子和进度。若要保留，请取消并新建档案。',commit);else commit()
 }
}

function quickProfiles(){
 if(busy||savingAction||restoreBusy)return toast('请等待当前操作完成');
 if(branchProfiles(archive.activeBranchId).length<2)return go(3);
 openP9Modal('切换档案','<label>当前分支 · '+txt(currentBranch().name)+'<input type="search" id="quickQuery" placeholder="按昵称、角色或职业查找" oninput="filterProfiles()"></label><small>轻点切换，长按可删除指定档案</small><div id="quickRows"></div><button class="secondary cta" onclick="closeP9Modal();go(3)">管理队伍与分支</button>');
 filterProfiles()
}
function filterProfiles(){
 const q=el('quickQuery').value.trim().toLowerCase();
 const rank=x=>x===s?-1:x.goal?0:1+((archive.recent||[]).indexOf(x.unitKey)<0?99:archive.recent.indexOf(x.unitKey));
 el('quickRows').innerHTML=branchProfiles(archive.activeBranchId).filter(x=>[who(x),unitName(x.unit),description(current(x))].join(' ').toLowerCase().includes(q))
 .sort((a,b)=>Number(b.teamPinned===true)-Number(a.teamPinned===true)||rank(a)-rank(b)).map(x=>'<button class="quickRow" data-pid="'+txt(x.id)+'" aria-current="'+(x===s)+'" data-index="'+archive.files.indexOf(x)+'" onclick="quickPick(+this.dataset.index)">'+avatar(x.unit,true)+'<span><b>'+txt(who(x))+' · Lv.'+levelOf(x)+'</b><small>'+txt(description(current(x)))+' · '+txt(memberRouteLabel(x))+'</small></span><em>'+(x===s?'当前':x.trial?'试算':'›')+'</em></button>').join('')||'<p class="hint">当前分支没有匹配的角色</p>'
}
async function quickPick(i){
 const f=archive.files[i];if(!f||f.branchId!==s.branchId||savingAction)return;
 if(f===s)return closeP9Modal();
 const ok=await commitArchive(a=>{
  if(a.files[i]?.id!==f.id)return false;
  a.index=i;a.activeProfileId=f.id;
  a.recent=[f.unitKey,...(a.recent||[]).filter(k=>k!==f.unitKey)].slice(0,12)
 },'快速切换档案前',{stay:true,onError:msg=>{el('quickRows').insertAdjacentHTML('afterbegin','<p class="note">'+txt(msg)+'</p>')}});
 if(ok){closeP9Modal();discard();planned=null;teamBatchMode=false;teamBatchIds.clear();go(4)}
}
