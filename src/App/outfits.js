'use strict';
// The editor is a draft. Saving, adopting, or confirming a real exam is transactional.
let wardrobe=null;
const stages=['按原档案 · 仅比较','第一部','第二部','第三部 · 第 1 区间','第三部 · 第 2–3 区间','第三部 · 第 4 区间起'];
const skillNames=['','战车兵之道 35','战车兵之道 45','战象兵之道 45'];
function liveFloor(profile=s){return profile.kit?.stage>=3?0:profile.floor}
function restrictMounts(k){return k?.stage===1&&[2,3,4].includes(k.route)}
function mountAllowed(a,unit,k){
 return !restrictMounts(k)||!!a?.firstPartOwner&&a.firstPartOwner===catalog.units[unit]?.portrait
}
function effectiveMount(cfg,unit,k){
 if(!cfg?.animal||!restrictMounts(k))return cfg;
 const a=catalog.jobs[cfg.job].animals.find(m=>m.id===cfg.animal);
 if(mountAllowed(a,unit,k))return cfg;
 const delta=a?.deltas?.[cfg.bond];
 if(!delta)throw Error('请核对坐骑及友好度');
 return {...cfg,animal:'',bond:0,rates:cfg.rates.map((v,i)=>Math.max(0,v-delta[i]))}
}
function mountHint(k,unit){
 if(!k?.stage||k.stage===1&&!k.route)return '尚未确定篇章或路线，暂按已登记的坐骑计算。';
 if(k.stage!==1)return '未装备时不加坐骑修正。';
 if(k.route===1)return '凯伊篇第 5 章起可获取坐骑。请按实际装备填写。';
 const special=mountList().find(a=>mountAllowed(a,unit,k));
 return protagonistRoutes[k.route]+'第一部保留职业成长，'+(special?'仅本人装备'+special.name+'时计入坐骑成长。':'普通坐骑不增加成长率。')
}
function mountList(){
 return [...new Map(catalog.jobs.flatMap(j=>j.animals.map(a=>[a.id,{...a,type:j.mountType}]))).values()]
}
function allowedJob(job,stage){
 const u=catalog.units[s.unit];
 return !(job.femaleOnly&&!u.female||job.mountType&&u.footOnly)&&
  (!stage||!([3,4].includes(job.certificate)&&stage<4||job.certificate===6&&stage<5))
}
function draftKit(profile=s){
 const a=rawCurrent(profile),k=clone(profile.kit||{jobs:[],mounts:[],levels:1,minimum:0,required:[],stage:0,fame:0,elephant:0});
 if(!k.jobs.includes(a.job))k.jobs.push(a.job);
 if(a.animal&&!k.mounts.some(m=>m.id===a.animal))k.mounts.push({id:a.animal,bond:a.bond});
 k.levels=Math.min(k.levels,99-levelOf(profile));
 if(isSharedActive(profile))k.elephant=effectiveElephant(profile);
 return k
}
// All three views share one draft. Only the editor changes the planning inputs.
function kitSummary(title,valueId,icon,id=''){
 return `<summary ${id?'id="'+id+'"':''}><span class="kitMark" aria-hidden="true">${icon}</span>
  <span class="kitCaption"><b>${title}</b><small id="${valueId}"></small></span></summary>`
}
function kitPicker(key,hint){
 const access=key==='access';
 return `<div class="kitPicker" data-picker="${key}">
  <div class="kitFind"><input type="search" data-filter id="${key}Query" aria-label="${hint}" placeholder="${hint}" maxlength="30">
  <button type="button" id="${key==='job'?'ownedOnly':key+'Only'}" aria-pressed="false" data-only>${access?'仅已核实':'仅已选'}</button></div>
  <div class="kitTypes" role="group" aria-label="分类筛选"></div>
  ${access?'<div id="accessJobs"></div><div id="accessLocked"></div>':'<div id="'+key+'Shelf"></div>'}
  <p class="kitEmpty hint" role="status" hidden></p>
  <div class="kitFoot"><button type="button" class="text" data-more></button>
  <button type="button" class="secondary" onclick="closeKitRow(this)">完成选择</button></div></div>`
}
function outfits(){
 if(s.goal||s.seed==null||lv()>=99)return plan();
 const k=draftKit();
 wardrobe={k,profile:s,report:null,exam:null};
 return `<div id="kitView"><section class="card">
  <div class="line" id="rigModes"><h2 id="kitTitle">我的配装</h2>${seedBadge()}
   <button id="examMode" class="text" onclick="rigMode(true)">资格考试 ›</button>
   <button id="editMode" class="text" onclick="editKit()" hidden>‹ 调整配装</button></div>
  <div id="rig" oninput="kitChanged(event)">
   <details id="licenses">${kitSummary('已取得职业','jobBrief',jobIcon(catalog.jobs[current(s).job]),'licenseCount')}
    <p class="hint">只选已经取得资格的职业。当前职业已锁定，移除其他职业不会返还证书。</p>
    ${kitPicker('job','搜索职业')}</details>
   <details id="beasts">${kitSummary('可用坐骑','mountBrief',kitGlyph('mount'),'beastCount')}
    <p class="hint" id="mountRule"></p>${kitPicker('beast','搜索坐骑')}</details>
   <div class="grid two kitNumbers">${input('rigLevels','连续升级数',k.levels,1,99-lv())}${input('rigMin','每级至少涨几项',k.minimum,0,9)}</div>
   <details id="rigOptions">${kitSummary('必涨属性与权重','needBrief',kitGlyph('weights'))}
    <p class="hint">必涨属性每级都要增长。权重越高，涨点对加权分的贡献越大。</p>
    <div class="kitWeights"><small>属性</small><small>每级必涨</small><small>权重</small>
     ${names.map((n,i)=>`<b>${n}</b><button id="need${i}" aria-label="${n}每级必涨" aria-pressed="${k.required.includes(i)}" onclick="needStat(this)">${k.required.includes(i)?'✓ 必涨':'不限'}</button>
     <input aria-label="${n}权重" type="number" inputmode="numeric" id="rw${i}" min="0" max="100" value="${s.weights[i]}">`).join('')}</div>
    <button class="secondary cta" onclick="closeKitRow(this)">完成设置</button></details>
   <div class="grid kitActions"><button id="saveKit" class="secondary" onclick="saveKit()">保存清单</button><button class="primary" id="rankKit" onclick="rankKit(true)">零消耗比较</button></div>
   <p id="kitNote" role="status"></p>
   <div class="line kitMore"><h3>进度与考试设置</h3>${examFilterEntry()}</div>
   <details id="resources">${kitSummary('篇章与名声','progressBrief',kitGlyph('map'))}
    ${select('stage','当前篇章',stages,k.stage)}<div class="grid two">${select('protagonist','主角路线',protagonistRoutes,k.route||0)}${input('fame','名声',k.fame,0,99)}</div>
    <p class="hint">第三部无升级保底。切换篇章或主角后，需重新核实可报考职业。</p>
    <button class="secondary cta" onclick="closeKitRow(this)">完成设置</button></details>
   <div id="rigLimits">${optionsPanel()}</div>
   <details id="access">${kitSummary('可报考职业','accessBrief',kitGlyph('check'),'accessCount')}
    <p class="hint">为全职业试算和分阶段培养补充报考条件，勾选不会取得资格。智能考证默认熟练度足够，自动比较符合条件的普通职业。排除名单优先。</p>
    ${kitPicker('access','搜索职业或条件')}</details>
  </div>
  <div id="freeResults" hidden>
   <div class="line kitContext"><span id="activeGear"></span><span id="fitCount" class="badge"></span></div>
   <div class="grid two">${select('gearFilter','筛选范围',['全部配置','仅装备坐骑','仅未装备','仅当前职业'],0)}${select('gearSort','排序依据',['加权分','涨项次数','总点数'],0)}</div>
   <div id="ranked"></div><div id="rankLinks" class="grid two"><button class="text" onclick="editKit()">‹ 调整配装</button></div>
  </div>
  <div id="takeExam" hidden oninput="invalidateExam()">
   <button class="kitLink" id="examProgress" onclick="editKit('resources')"></button>
   <button class="kitLink" id="examStock" onclick="editKit('limStockBox')"><span><b id="examBudget"></b><small id="examCounts"></small></span></button>
   <label>待考职业<span class="jobSelect"><span id="examIcon"></span><select id="testJob"></select></span></label><div id="examRules"></div>
   ${input('chance7','游戏内合格率（%）',0,0,100)}
   <label class="check7"><input id="eligible7" type="checkbox">已核对技能、篇章、任务及实机可报考状态</label>
   <label class="check7" id="itemRow" hidden><input id="special7" type="checkbox">已持有该职业专属物品，未被其他人占用</label>
   <button id="review7" class="primary cta" onclick="reviewExam()">核对本次考试</button><div id="receipt" role="status"></div>
  </div></section>${s.done.length?'<button class="secondary cta" onclick="undo()">撤回上一步</button>':''}</div>`
}
function kitGlyph(type){
 const paths={
  mount:'M4 20l1-6 6-3-1-7 4 3 4-2 3 10-4 1-3-2-2 6H4Zm11-10h.1',
  weights:'M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10M10 4h4v4h-4zM14 10h4v4h-4zM6 16h4v4H6z',
  map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  stock:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM15 5v3m0 3v2m0 3v3',
  stats:'M4 20h16M6 16v-5m6 5V4m6 12V8',
  check:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-6'
 };
 return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[type]}"/></svg>`
}
function initOutfits(){
 el('gearSort').onchange=el('gearFilter').onchange=paintRanks;
 el('testJob').onchange=examRules;
 el('stage').onchange=el('protagonist').onchange=resetAccess;
 arrangeKitLimits();
 for(const box of el('rig').querySelectorAll('details')){
  const summary=box.querySelector('summary');
  summary.onclick=e=>{
   e.preventDefault();
   if(box.open)box.open=false;else openKitRow(box)
  }
 }
 for(const picker of el('rig').querySelectorAll('.kitPicker')){
  picker.querySelector('input').oninput=()=>filterKitList(picker,true);
  picker.querySelector('[data-only]').onclick=e=>{
   const b=e.currentTarget;
   b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');
   filterKitList(picker,true)
  };
  picker.querySelector('.kitTypes').onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   picker.dataset.kind=b.dataset.kind;filterKitList(picker,true)
  };
  picker.querySelector('[data-more]').onclick=()=>{
   picker.dataset.show=Number(picker.dataset.show)+10;filterKitList(picker)
  }
 }
 updateProgress();drawJobs();drawMounts();examChoices();kitBriefs();rankKit(false)
}
function openKitRow(box){
 for(const other of el('rig').querySelectorAll('details[open]'))if(other!==box)other.open=false;
 box.open=true;
 box.scrollIntoView({block:'start'})
}
function closeKitRow(button){
 const box=button.closest('details');
 if(box.dataset.examReturn)return rigMode(true);
 box.open=false;box.querySelector('summary').focus({preventScroll:true});box.scrollIntoView({block:'center'})
}
// Reuse the shared limit fields and their original validation and read-only state.
function arrangeKitLimits(){
 const parent=el('rigLimits'),panel=el('limPanelBox'),stock=el('limStockBox'),fields=el('limPanelFields');
 parent.replaceChildren(stock,panel);
 for(const box of [panel,stock]){box.open=false;box.classList.remove('card')}
 panel.querySelector('summary').outerHTML=kitSummary('面板与封顶','panelBrief',kitGlyph('stats'));
 stock.querySelector('summary').outerHTML=kitSummary('证书与考试预算','stockBrief',kitGlyph('stock'));
 panel.querySelector('p').textContent='基本值不含兵种、赋予等加成。考试保底填 0 表示没有，通过后结算一次并清零。';
 const grid=document.createElement('div');
 grid.className='kitStats';
 grid.innerHTML='<small>属性</small><small>基本值</small><small>封顶</small><small>考试保底</small>';
 names.forEach((n,i)=>{
  const name=document.createElement('b');name.textContent=n;grid.append(name);
  for(const [key,label] of [['Stat','基本值'],['Cap','封顶'],['Min','考试保底']]){
   const field=el('lim'+key+i);
   field.setAttribute('aria-label',n+label);grid.append(field)
  }
 });
 fields.replaceChildren(grid);
 el('limTier').closest('label').hidden=true;
 el('limStockFields').querySelector('h3').remove();
 stock.querySelector('p').textContent=isSharedActive(s)?'共享库存由队伍统一管理，请到「队伍 → 盘点库存」修改。':'普通职业每次报考消耗对应证书 1 张。未启用普通库存时仍可比较，无法确认普通考试。';
 stock.querySelector('label b').textContent='启用普通证书库存';
 stock.insertAdjacentHTML('beforeend','<div class="grid two">'+input('budget7','考试预算（次）',s.tickets,0,40)+input('elephant','战象兵专用证',wardrobe.k.elephant,0,999)+'</div>');
 if(isSharedActive(s))el('elephant').readOnly=true;
 for(const box of [panel,stock])box.insertAdjacentHTML('beforeend','<button class="secondary cta" onclick="closeKitRow(this)">完成设置</button>')
}
function kitBriefs(){
 const k=progressDraft(),required=names.filter((_,i)=>el('need'+i).getAttribute('aria-pressed')==='true');
 const brief=k.stage?[stages[k.stage],protagonistRoutes[k.route],'名声 '+(el('fame').value||'—')].join(' · '):'未设置篇章 · 仅比较配装';
 const stock=el('limStock').checked?(isSharedActive(s)?'共享 · ':'')+['初','中','上','最上'].map((t,i)=>t+(el('limCount'+i).value||'—')).join(' / '):'普通证未启用';
 const budget='预算 '+(el('budget7').value||'—')+' 次';
 el('progressBrief').textContent=brief;
 el('stockBrief').textContent=stock+' · '+budget;
 el('examProgress').textContent=k.stage?brief:'先设置篇章与名声';
 el('examBudget').textContent='证书库存 · '+budget;
 el('examCounts').textContent=stock+' · 战象'+(el('elephant').value||'—');
 el('panelBrief').textContent=el('limPanel').checked?'已启用 · '+names.filter((_,i)=>+el('limMin'+i).value>0).length+' 项考试保底':'未启用 · 可填写基本值与考试保底';
 el('needBrief').textContent=(required.length?'必涨 '+required.join('、'):'不限必涨')+' · '+(names.some((_,i)=>+el('rw'+i).value!==s.weights[i])?'权重已调整':'沿用档案权重')
}
// Filter in place. The full set of checked qualifications must still reach readKit().
function filterKitList(picker,reset=false){
 const query=picker.querySelector('input').value.trim(),only=picker.querySelector('[data-only]').getAttribute('aria-pressed')==='true';
 const rows=[...picker.querySelectorAll('[data-choice]')];
 const kinds=[...new Set(rows.map(row=>row.dataset.choice))];
 const group=picker.querySelector('.kitTypes');
 if(!kinds.includes(picker.dataset.kind))picker.dataset.kind='';
 if(reset||!picker.dataset.show)picker.dataset.show=10;
 if(group.dataset.keys!==JSON.stringify(kinds)){
  group.dataset.keys=JSON.stringify(kinds);
  group.hidden=kinds.length<2;
  group.innerHTML=['',...kinds].map(kind=>`<button type="button" data-kind="${txt(kind)}">${txt(kind||'全部')}</button>`).join('')
 }
 for(const b of group.children)b.setAttribute('aria-pressed',b.dataset.kind===picker.dataset.kind);
 let count=0;
 for(const row of rows){
  const selected=row.matches('[aria-pressed=true]')||row.querySelector('button[aria-pressed=true],input[data-confirmed]:checked');
  const match=(!only||selected)&&(!picker.dataset.kind||row.dataset.choice===picker.dataset.kind)&&row.textContent.includes(query);
  row.hidden=!match||++count>Number(picker.dataset.show)
 }
 const more=picker.querySelector('[data-more]'),empty=picker.querySelector('.kitEmpty');
 const left=count-picker.dataset.show;
 more.hidden=left<=0;more.textContent='显示更多（余 '+Math.max(0,left)+'）';
 empty.hidden=count>0||!rows.length;
 empty.textContent=only?'未找到已选项，试试关闭筛选。':'没有匹配项，试试其他名称或分类。';
 picker.querySelector('.kitFind').hidden=!rows.length;
 picker.querySelector('.kitFoot').hidden=!rows.length
}
function drawJobs(){
 const k=wardrobe.k,active=current(s).job;
 el('jobBrief').textContent=k.jobs.length+' 个 · '+[active,...k.jobs.filter(i=>i!==active)].slice(0,3).map(i=>catalog.jobs[i].name).join('、')+(k.jobs.length>3?' 等':'');
 const buttons=[];
 catalog.jobs.forEach((j,i)=>{
  const owned=k.jobs.includes(i);
  if(!owned&&j.certificate===5&&[1,2].includes(+el('stage').value)&&
     (+el('protagonist').value!==4||catalog.units[s.unit].portrait!=='U006'))return;
  if(!owned&&!allowedJob(j,+el('stage').value))return;
  buttons.push(`<button data-choice="${txt(j.tier)}" id="own${i}" ${active===i?'disabled':''} aria-pressed="${owned}" onclick="ownJob(${i})">
   ${jobIcon(j)}<span>${txt(j.name)}<small>${active===i?'当前职业':txt(j.tier)}</small></span></button>`)
 });
 el('jobShelf').innerHTML=buttons.join('');
 filterKitList(el('jobShelf').closest('.kitPicker'))
}
function ownJob(i){
 const k=wardrobe.k;
 if(i===current(s).job)return;
 k.jobs=k.jobs.includes(i)?k.jobs.filter(v=>v!==i):[...k.jobs,i];
 clearRanks();drawJobs();updateProgress();examChoices()
}
function drawMounts(){
 const k=progressDraft(),all=mountList(),allowed=a=>mountAllowed(a,s.unit,k);
 const equipped=current(s,k),count=all.filter(a=>allowed(a)&&k.mounts.some(m=>m.id===a.id)).length;
 el('activeGear').textContent=description(equipped);
 const foot=catalog.units[s.unit].footOnly;
 const selected=all.filter(a=>allowed(a)&&k.mounts.some(m=>m.id===a.id));
 el('mountBrief').textContent=foot?'仅限步行职业':(count?count+' 个 · '+selected.slice(0,2).map(a=>a.name+' ('+k.mounts.find(m=>m.id===a.id).bond+')').join('、')+(count>2?' 等':''):'尚未选择')+
  (restrictMounts(k)?' · 普通坐骑无成长加成':count?'':' · 可设置友好度');
 el('mountRule').textContent=foot?'该角色仅支持步行职业。':mountHint(k,s.unit);
 el('beastShelf').innerHTML=foot?'':all.map((a,i)=>{
  if(!allowed(a))return '';
  const m=k.mounts.find(x=>x.id===a.id);
  return `<div data-choice="${txt(a.type)}">
   <button id="beast${i}" aria-pressed="${!!m}" ${equipped.animal===a.id?'disabled':''} onclick="ownMount(${i})">
    <span>${txt(a.name)}<small>${txt(a.type)}${equipped.animal===a.id?' · 当前装备':''}</small></span></button>
   ${m?`<select id="bond7-${i}" aria-label="${txt(a.name)}友好度" onchange="setBond(${i},this.value)">${[0,1,2,3,4,5].map(v=>`<option value="${v}" ${v===m.bond?'selected':''}>友好度 ${v}</option>`).join('')}</select>`:''}</div>`
 }).join('');
 filterKitList(el('beastShelf').closest('.kitPicker'))
}
function ownMount(i){
 const k=wardrobe.k,a=mountList()[i],{id}=a,progress=progressDraft();
 if(!mountAllowed(a,s.unit,progress)||current(s,progress).animal===id)return;
 k.mounts=k.mounts.some(x=>x.id===id)?k.mounts.filter(x=>x.id!==id):[...k.mounts,{id,bond:0}];
 clearRanks();drawMounts()
}
function setBond(i,value){
 const a=mountList()[i];
 if(!mountAllowed(a,s.unit,progressDraft()))return;
 wardrobe.k.mounts.find(x=>x.id===a.id).bond=+value;clearRanks();drawMounts()
}
function needStat(b){
 const on=b.getAttribute('aria-pressed')!=='true';
 b.setAttribute('aria-pressed',on);b.textContent=on?'✓ 必涨':'不限';clearRanks()
}
function invalidateExam(){
 wardrobe.exam=null;el('receipt').innerHTML=''
}
function clearRanks(){
 activeId++;wardrobe.report=null;invalidateExam();el('fitCount').textContent='待更新';
 el('ranked').innerHTML='';el('kitNote').textContent='';kitBriefs()
}
function kitChanged(e){
 if(e.target.hasAttribute('data-filter'))return;
 clearRanks();
 if(e.target.id==='fame'){updateProgress();examChoices()}
}
function editKit(row){
 el('rigModes').append(el('examMode'));
 for(const box of el('rig').querySelectorAll('[data-exam-return]')){
  delete box.dataset.examReturn;box.querySelector('.cta').textContent='完成设置'
 }
 if(!el('takeExam').hidden&&['resources','limStockBox'].includes(row)){
  el(row).dataset.examReturn='true';el(row).querySelector('.cta').textContent='返回资格考试'
 }
 el('kitTitle').textContent='我的配装';
 el('rig').hidden=el('examMode').hidden=false;
 el('takeExam').hidden=el('freeResults').hidden=el('editMode').hidden=true;
 if(row)openKitRow(el(row));
 else el('rigModes').scrollIntoView({block:'start'})
}
function rigMode(exam){
 if(!el('rig'))return;
 el('kitTitle').textContent=exam?'资格考试':'配装对比';
 if(!exam)el('rankLinks').append(el('examMode'));
 el('rig').hidden=true;el('examMode').hidden=exam;
 el('editMode').hidden=false;
 el('takeExam').hidden=!exam;el('freeResults').hidden=exam;
 el('rigModes').scrollIntoView({block:'start'})
}
function outfitInput(k){
 const kit=isSharedActive(s)?{...k,elephant:effectiveElephant(s)}:k;
 return {unit:s.unit,level:lv(),seed:s.seed,floor:s.floor,current:current(s,kit),kit,
   weights:s.weights,tickets:s.tickets,limits:effectiveLimits(s)}
}
function readKit(){
 const kit={...clone(wardrobe.k),route:+el('protagonist').value,confirmed:[...el('accessJobs').querySelectorAll('[data-confirmed]:checked')].map(b=>+b.dataset.confirmed),stage:+el('stage').value,fame:number('fame'),elephant:isSharedActive(s)?effectiveElephant(s):number('elephant'),
  minimum:number('rigMin'),levels:number('rigLevels'),required:names.map((_,i)=>i).filter(i=>el('need'+i).getAttribute('aria-pressed')==='true')};
 return {...outfitInput(kit),weights:names.map((_,i)=>number('rw'+i)),tickets:number('budget7'),limits:readEffectiveLimits()}
}
function kitState(p){
 return {...s,kit:p.kit,limits:p.limits,tickets:p.tickets,weights:p.weights}
}
async function saveKit(){
 const id=++activeId;
 try{
  const p=readKit();await rpc('outfits',p);
  if(id!==activeId||savingAction)return;
  if(await commitAction(kitState(p),'保存可用清单前',false)){go(typeof wsTakeKitReturn==='function'&&wsTakeKitReturn()?12:7);toast('已保存清单与规划条件')}
 }catch(e){if(id===activeId)kitError(e.message)}
}
async function rankKit(scroll){
 const id=++activeId;
 try{
  const p=readKit(),cached=wardrobe.report;
  if(cached&&JSON.stringify(cached.p)===JSON.stringify(p)){
   if(scroll)rigMode(false);
   return
  }
  const r=await rpc('outfits',p);
  if(id!==activeId)return;
  wardrobe.report={p,rows:r.rows};paintRanks();
  if(scroll&&!el('rig').hidden)rigMode(false)
 }catch(e){if(id===activeId)kitError(e.message)}
}
function kitError(message){
 const invalid=[...el('rig').querySelectorAll('input[type=number]:enabled')].find(b=>!b.value||!b.validity.valid||
  (b.id.startsWith('limMin')||b.id.startsWith('limStat'))&&+b.value>+el('limCap'+b.id.slice(-1)).value);
 if(invalid){
  editKit(invalid.closest('details')?.id);
  invalid.focus({preventScroll:true});invalid.scrollIntoView({block:'center'});toast(message)
 }
 const note=el('rig').hidden?el('receipt'):el('kitNote');
 note.textContent=message;
 if(!invalid)note.scrollIntoView({block:'center'})
}
function fitDetails(o){
 const end=o.end?'<th>最终</th>':'';
 return `<table class="kitTable"><thead><tr><th>属性</th><th>成长率</th><th>下一级</th><th>累计</th>${end}</tr></thead>
  <tbody>${names.map((n,j)=>`<tr><th scope="row">${n}</th><td>${o.config.rates[j]}%</td><td>${o.first.gains[j]?'+'+o.first.gains[j]:'—'}</td><td>${o.total[j]?'+'+o.total[j]:'—'}</td>${o.end?'<td>'+o.end[j]+'</td>':''}</tr>`).join('')}</tbody></table>
  ${o.config.bonus?'<small>'+skillNames[o.config.bonus]+'</small>':''}`
}
function paintRanks(){
 const report=wardrobe.report;if(!report)return;
 const {p,rows}=report,base=rows.find(x=>x.active),filter=el('gearFilter').selectedIndex,sort=el('gearSort').selectedIndex;
 const key=['score','items','points'][sort],unit=['分','项次','点'][sort];
 const list=rows.map((o,idx)=>({o,idx})).filter(({o})=>o.valid&&(!filter||[false,!!o.config.animal,!o.config.animal,o.config.job===p.current.job][filter])).sort((a,b)=>b.o[key]-a.o[key]);
 el('fitCount').textContent=list.length+' / '+rows.length+' 组';
 el('activeGear').textContent='当前 '+description(p.current)+' · '+base[key]+' '+unit+(base.valid?'':'（未达标）');
 el('ranked').innerHTML=`<p class="hint">固定配装连升 ${p.kit.levels} 级，全程不考试、不扣证。${p.kit.stage>=3?'第三部无保底。':''}仅当前配装沿用手填修正。</p>`+
  (!list.length?'<p class="note">没有符合条件的组合。请放宽筛选或调整每级目标。</p>':'');
 const more=document.createElement('button');
 more.id='moreFits';more.className='secondary cta';
 el('ranked').append(more);
 let offset=0;
 function showFits(){
  const next=list.slice(offset,offset+5).map(({o,idx},pos)=>{
   const i=offset+pos;
   const c=o.config,delta=o[key]-base[key];
   const compare=o.active?'当前配装':delta?'比当前 '+(delta>0?'+':'')+delta+' '+unit:'与当前相同';
   const gain=o.first.gains.map((v,j)=>v?`<span>${names[j]} +${v}</span>`:'').join('');
   return `<article class="kitCard">
    <div class="kitName">${jobIcon(catalog.jobs[c.job])}<b>${txt(description(c))}</b><span class="badge">${i?'第 '+(i+1)+' 名':'首选'}</span></div>
    <div class="kitScore"><b>${o[key]} ${unit}</b><strong>${compare}</strong><small>${[o.score+' 分',o.items+' 项次','+'+o.points+' 点'].filter((_,j)=>j!==sort).join(' · ')}</small></div>
    <div class="kitGain"><small>下一级</small>${gain||'未涨点'}</div>
    <details ontoggle="if(this.isConnected&&this.open&&!this.querySelector('table'))this.insertAdjacentHTML('beforeend',fitDetails(wardrobe.report.rows[${idx}]))"><summary>成长率与累计收益</summary></details>
    <button class="${i?'secondary':'primary'} cta" data-fit="${idx}" onclick="useOutfit(${idx})">${o.active?'保持当前配置':'采用此配装'}</button>
   </article>`
  }).join('');
  more.insertAdjacentHTML('beforebegin',next);
  offset+=5;
  if(offset>=list.length)more.remove();else more.textContent='更多方案（余 '+(list.length-offset)+'）'
 }
 more.onclick=showFits;showFits()
}
async function useOutfit(idx){
 if(savingAction||wardrobe.profile!==s||!wardrobe.report)return;
 const {p,rows}=wardrobe.report,o=rows[idx];
 if(!o?.valid||JSON.stringify(p)!==JSON.stringify(readKit()))return clearRanks();
 const k=p.kit,goal={kind:'max',outfit:o.config,index:0,required:k.required,minimum:k.minimum,parts:[k.levels],waits:Array(k.levels).fill(0)};
 if(await commitAction({...kitState(p),goal},'采用配装前',false))go(4)
}
async function nextOutfit(id,profile){
 const g=s.goal,levels=g.waits.length-g.index;
 if(!levels){el('next').innerHTML='<h2>配装路线已完成</h2><p>'+goalStatus(g)+'</p>';return}
 const r=await rpc('outfits',outfitInput({...s.kit,levels,minimum:g.minimum,required:g.required}));
 if(id!==activeId||profile!==s||!el('next'))return;
 const outfit=effectiveMount(g.outfit,s.unit,s.kit);
 const row=r.rows.find(x=>x.config.job===outfit.job&&x.config.animal===outfit.animal&&x.config.bond===outfit.bond);
 if(!row?.valid||g.index>0&&!row.active){
  el('next').innerHTML='<h2>请核对配装资格和面板</h2><p>原路线不可执行，请撤回或结束路线。</p>';return
 }
 planned={steps:[row.first],afterFirst:row.afterFirst,invRev:sharedInventoryRev(s)};
 const growth=el('app').querySelector('.growth');
 if(growth)growth.outerHTML=ratesGrid(row.config);
 el('next').innerHTML='<h2>升级到 Lv.'+(lv()+1)+'</h2><p>'+(row.active?'保持 ':'切换至 ')+txt(description(row.config))+' · 还需升 '+levels+' 级</p><p>'+gainHtml(row.first.gains)+'</p>';
 el('dock').insertAdjacentHTML('beforeend','<button id="nextButton" class="primary" onclick="advance()">配置、涨点一致，确认升级</button>')
}

function examChoices(){
 const stage=+el('stage').value,fame=+el('fame').value;
 el('testJob').innerHTML='<option value="">'+(stage?'选择游戏中可报考的职业':'请先设置篇章')+'</option>'+
  catalog.jobs.map((j,i)=>{
   const tier=j.certificate;
   if(jobBlock(j,progressDraft())||!stage||tier<0||wardrobe.k.jobs.includes(i)||!allowedJob(j,stage)||
      stage<=2&&(tier===1&&fame<4||tier===2&&fame<8)||tier===5&&(stage<3||lv()<35))return '';
   return '<option value="'+i+'">'+j.tier+' · '+txt(j.name)+'</option>'
  }).join('');
 examRules()
}
function examLevelTip(tier){
 const base=[5,20,35,45][tier],gap=base-lv();
 const tip=tiers[tier]+'考试基准 Lv.'+base+'。';
 if(gap<=0)return tip+'已达基准，仍须核对游戏通过率。';
 const ceiling=[100,50,32,18,8,2][gap]??0;
 return tip+'提前 '+gap+' 级，参考上限 '+ceiling+'%。请以游戏显示为准。'
}
function examRules(){
 invalidateExam();
 const id=el('testJob').value,tier=id===''?-1:catalog.jobs[+id].certificate;
 el('examIcon').innerHTML=id===''?'':jobIcon(catalog.jobs[+id]);
 el('itemRow').hidden=tier<5;el('eligible7').checked=el('special7').checked=false;el('chance7').value=0;
 el('review7').disabled=tier<0;
 el('examRules').textContent=tier<0?'前两部中级需名声 4，上级需名声 8。考试基准分别为 Lv.20 和 Lv.35，提前报考会降低通过率上限。':
  tier<4?examLevelTip(tier)+'扣除 '+tiers[tier]+'证 1 张，通过与否都消耗。':tier===4?'仅消耗战象兵专用证 1 张。':
  '仅 100% 可报考。返还资格本身不推进种子。请在游戏实际返还后移除旧资格，并确认对应专属物品在手。'
}
function testInput(){
 if(el('testJob').value==='')throw Error('请选择待考职业');
 return {...readKit(),exam:{job:+el('testJob').value,chance:number('chance7'),unlocked:el('eligible7').checked,item:el('special7').checked}}
}
async function reviewExam(){
 invalidateExam();
 const id=++activeId;
 try{
  const p=testInput(),{exam:e,preview}=await rpc('outfits',{...p,kit:atlasKit(p.kit)});
  if(id!==activeId||JSON.stringify(p)!==JSON.stringify(testInput()))return;
  wardrobe.exam=p;wardrobe.examInvRev=sharedInventoryRev(s);
  const score=n=>n==null?'无达标方案':n+' 分';
  const impact='<p>已有配装最高分 · 不考 '+score(preview.now)+'<br>考过 '+score(preview.afterPass)+'　未过 '+score(preview.afterFail)+'</p>';
  const gain=p.limits?.stats?p.limits.minimums.map((v,i)=>Math.max(0,v-p.limits.stats[i])):null;
  el('receipt').innerHTML='<div class="goalStep"><b>'+txt(catalog.jobs[e.job].name)+' · '+(e.chance>=e.threshold?'预计通过':'预计未通过')+'</b><p>'+seedSource()+' · 填写合格率 '+e.chance+'% · 门槛 '+e.threshold+'%</p><p>'+(gain?'通过后补正　'+fmt(gain):'未启用面板补正')+'</p>'+impact+'<small>请按实机结果确认。确认后保存清单、扣除资源并重新比较。</small></div>'+
   '<div class="grid two"><button id="reject7" onclick="finishExam(false)">实机未通过</button><button class="primary" id="pass7" onclick="finishExam(true)">实机已通过</button></div>';
  el('receipt').scrollIntoView({block:'center'})
 }catch(e){if(id===activeId)kitError(e.message)}
}
async function finishExam(passed){
 const p=wardrobe.exam;
 if(!p||s!==wardrobe.profile||savingAction||JSON.stringify(p)!==JSON.stringify(testInput()))return;
 if(isSharedActive(s)&&wardrobe.examInvRev!=null&&wardrobe.examInvRev!==sharedInventoryRev(s)){
  invalidateExam();return toast('分支共享库存已变动，请重新核对本次考试')
 }
 const id=++activeId;
 el('receipt').inert=true;
 try{
  const {exam:e}=await rpc('outfits',{...p,kit:atlasKit(p.kit),exam:{...p.exam,passed}});
  delete e.kit.quests;delete e.kit.excluded;
  if(id!==activeId||p!==wardrobe.exam||s!==wardrobe.profile)return;
  const base=kitState(p);
  const before={...remember(true),kit:p.kit,weights:p.weights,limits:p.limits,tickets:p.tickets,skips:0,txId:null,sharedSpend:null};
  before.record={job:e.job,passed};
  const mismatch=passed!==(e.chance>=e.threshold);
  const next={...base,verified:!!s.verified&&!mismatch,origin:mismatch?'mismatch':s.origin,seed:e.next,kit:e.kit,limits:e.limits,tickets:p.tickets-1,done:[...s.done,before]};
  if(mismatch)delete next.matchStreak;
  const jobName=catalog.jobs[e.job].name;
  const spend=e.tier<=4?{kind:'qual_exam',tier:e.tier,count:1,note:'报考 '+jobName+(passed?'（通过）':'（未通过）')}:null;
  if(await commitProfileStep({nextProfile:next,reason:'确认职业考试前',spend,advancePage:false,checkpointReason:'职业考试 · '+jobName+(passed?'通过':'未通过')})){
   const bonus=passed&&e.limits?.stats?e.limits.stats.reduce((v,x,i)=>v+x-p.limits.stats[i],0):0;
   const reason=(passed?'考试通过，面板补正 +'+bonus:'考试未通过')+(mismatch?'，结果与预测不符，请核对种子':'');
   if(await resumeTimeline(reason))return;
   go(7);rigMode(false);
   toast(mismatch?'结果与预测不一致，请核对种子':passed?'已取得资格，已重新比较':'未通过，已更新种子和库存')
  }
 }catch(e){toast(e.message)}
 finally{if(el('receipt'))el('receipt').inert=false}
}

const protagonistRoutes=['未确认主角','凯伊篇','迪托利希篇','赛奥朵拉篇','蕾达篇'];
function localUnlockBlocked(j,k){
 return j.gate&&(!k.route||!(j.gate.routes&(1<<(k.route-1)))||k.fame<j.gate.taskFame)
}
function jobBlock(j,k,unit=s.unit,log=atlasLog(s)){
 const tier=j.certificate,u=catalog.units[unit],i=catalog.jobs.indexOf(j);
 if(j.femaleOnly&&!u.female||j.mountType&&u.footOnly)return '角色不符';
 if(!k.stage)return '请先设置篇章';
 if([3,4].includes(tier)&&k.stage<4)return '救世篇第 2 区间起';
 if(tier===6&&k.stage<5)return '救世篇第 4 区间起';
 if(tier===5&&k.stage<=2)return k.route!==4?'前两部仅蕾达篇':u.portrait!=='U006'?'前两部仅蕾达本人':'完成第 9 章任务后登记已取得资格';
 if(k.stage<=2){
  if(tier===1&&k.fame<4)return '需名声 4';
  if(tier===2&&k.fame<8)return '需名声 8';
  if(localUnlockBlocked(j,k)&&!k.inherited?.includes(i)&&!questUnlocked(j,k,log))
   return k.route&&(j.gate.routes&(1<<(k.route-1)))?'本线任务需名声 '+j.gate.taskFame:'其他主角任务未确认';
 }
 if(tier===5&&lv()<35)return '舞者转让需核对 Lv.35';
 if(tier<0)return '初始身份';
 return ''
}
function progressDraft(){
 return {...wardrobe.k,stage:+el('stage').value,route:+el('protagonist').value,fame:Number(el('fame').value)||0}
}
function updateProgress(){
 const k=progressDraft(),parts=[],locked=[];
 const filter=el('rig').querySelector('[data-exam-filter]');
 if(filter)filter.textContent=examFilterText(k);
 catalog.jobs.forEach((j,i)=>{
  if(k.jobs.includes(i)||j.certificate<0)return;
  const block=jobBlock(j,k);
  const task=questUnlocked(j,k,atlasLog(s))?'图鉴任务已完成 · '+j.gate.task:j.gate?.task||(j.certificate===6?'核对唯一物品和 100% 合格率':'');
  const name=txt(j.name)+(s.atlasExcluded?.includes(j.code)?'（已排除）':'');
  const transferable=k.stage>0&&k.stage<=2&&j.certificate===2&&localUnlockBlocked(j,k)&&!questUnlocked(j,k,atlasLog(s));
  const inherited=transferable?'<label class="check7"><input type="checkbox" data-inherited="'+i+'" '+(k.inherited?.includes(i)?'checked':'')+' onchange="setAccess(this,\'inherited\','+i+')">已从其他主角继承解锁</label>':'';
  if(block&&!transferable){locked.push('<small data-choice="受限">'+jobIcon(j)+name+' · '+block+(task?' · '+txt(task):'')+'</small>');return}
  parts.push('<div class="accessItem" data-choice="'+(block?'受限':'可核实')+'"><label class="check7"><input type="checkbox" data-confirmed="'+i+'" '+(block?'disabled':k.confirmed?.includes(i)?'checked':'')+' onchange="setAccess(this,\'confirmed\','+i+')">'+jobIcon(j)+name+' · '+txt(j.tier)+'</label>'+
   (task?'<small>'+txt(task)+'</small>':'')+inherited+(block?'<small>'+block+'</small>':'')+'</div>')
 });
 el('accessJobs').innerHTML=parts.join('');
 el('accessLocked').innerHTML=locked.join('');
 const checked=el('accessJobs').querySelectorAll('[data-confirmed]:checked').length;
 el('accessBrief').textContent=k.stage?'已核实 '+checked+' 个 · 仅用于试算与培养':'请先设置篇章与名声';
 filterKitList(el('accessJobs').closest('.kitPicker'))
}
function setAccess(box,key,i){
 const k=wardrobe.k;
 k[key]=[...(k[key]||[]).filter(j=>j!==i),...(box.checked?[i]:[])];
 if(key==='inherited'&&!box.checked)k.confirmed=(k.confirmed||[]).filter(j=>j!==i);
 updateProgress();examChoices();clearRanks()
}
function resetAccess(){
 wardrobe.k.confirmed=[];wardrobe.k.inherited=[];updateProgress();drawJobs();drawMounts();examChoices();clearRanks()
}
