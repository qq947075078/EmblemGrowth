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
function outfits(){
 if(s.goal||s.seed==null||lv()>=99)return plan();
 const k=draftKit();
 wardrobe={k,profile:s,report:null,exam:null};
 return '<section class="card" id="rig" oninput="kitChanged(event)"><div class="line"><h2>我的配装</h2>'+seedBadge()+'</div>'+
 '<p class="hint">当前 <span id="activeGear">'+txt(description(current(s)))+'</span> · 只勾选本角色已经取得的资格和可用坐骑。</p>'+
 '<details id="licenses" '+(!s.kit?'open':'')+'><summary id="licenseCount"></summary>'+
 '<div class="line"><label class="grow">筛选职业<input id="jobQuery" placeholder="输入职业名" maxlength="30"></label><button class="text" type="button" id="ownedOnly" aria-pressed="false" onclick="filterOwned(this)">仅已选</button></div>'+
 '<div id="jobShelf" class="shelf"></div><small>当前职业已锁定。取消勾选只更新清单，不增加证书或特殊物品。</small></details>'+
 '<details id="beasts"><summary id="beastCount"></summary><small id="mountRule"></small><div id="beastShelf"></div></details>'+
 '<div class="grid two">'+input('rigLevels','连续升级数',k.levels,1,99-lv())+input('rigMin','每级最低涨项',k.minimum,0,9)+'</div>'+
 '<details id="rigOptions"><summary>必涨属性与权重</summary><div class="must">'+names.map((n,i)=>'<button id="need'+i+'" aria-pressed="'+k.required.includes(i)+'" onclick="needStat(this)">'+n+'</button>').join('')+'</div><div class="grid stats">'+names.map((n,i)=>input('rw'+i,n,s.weights[i],0,100)).join('')+'</div></details>'+
 '<details id="resources"><summary>篇章、考试与证书库存</summary>'+select('stage','当前篇章',stages,k.stage)+select('protagonist','主角路线',protagonistRoutes,k.route||0)+
 '<div class="grid two">'+input('fame','名声',k.fame,0,99)+input('budget7','考试预算',s.tickets,0,40)+input('elephant','战象兵专用证',k.elephant,0,999)+'</div>'+
  '<div class="line examControls"><small>智能考证默认武器熟练度足够</small>'+examFilterEntry()+'</div>'+
 '<details id="access"><summary id="accessCount"></summary><p class="hint">智能考证会自动比较符合条件的普通职业。这里的勾选用于全职业试算和分阶段培养，不会授予资格。图鉴任务解锁的职业也参与试算。排除名单优先，换篇章或主角后请核对任务解锁。</p><div id="accessJobs"></div><details><summary>查看排除原因</summary><div id="accessLocked"></div></details></details>'+
 '<p class="hint">第三部按无保底推演。请按游戏填写当前库存和本次考试保底。普通证按目标阶位扣除。</p></details>'+
 '<div id="rigLimits">'+optionsPanel()+'</div>'+
 '<div class="grid two"><button id="saveKit" class="secondary" onclick="saveKit()">保存清单</button><button class="primary" id="rankKit" onclick="rankKit(true)">零消耗比较</button></div><div id="kitNote" role="status"></div></section>'+
 '<div class="segments" id="rigModes"><button aria-pressed="true" id="freeMode" onclick="rigMode(false)">配装对比</button><button aria-pressed="false" id="examMode" onclick="rigMode(true)">资格考试</button></div>'+
 '<section class="card" id="freeResults"><div class="line"><h2>零消耗方案</h2><span id="fitCount" class="badge"></span></div>'+
 '<div class="grid two">'+select('gearFilter','范围',['全部配置','仅装备坐骑','仅未装备','仅当前职业'],0)+select('gearSort','优先比较',['加权分','涨项次数','总点数'],0)+'</div><div id="ranked"></div></section>'+
 '<section class="card" id="takeExam" hidden oninput="invalidateExam()"><h2>报考新职业</h2><p class="hint">先在上方填写篇章与库存。按游戏显示填写合格率，已取得的职业不重复报考。</p>'+
 '<label>待考职业<span class="jobSelect"><span id="examIcon"></span><select id="testJob"></select></span></label><div id="examRules"></div>'+
 input('chance7','实机合格率（%）',0,0,100)+
 '<label class="check7"><input id="eligible7" type="checkbox">已核对技能、篇章、任务及实机可报考状态</label>'+
 '<label class="check7" id="itemRow" hidden><input id="special7" type="checkbox">已持有该职业专属物品，未被其他人占用</label>'+
 '<button id="review7" class="primary cta" onclick="reviewExam()">核对本次考试</button><div id="receipt" role="status"></div></section>'+
 (s.done.length?'<button class="secondary cta" onclick="undo()">撤回上一步</button>':'')
}
function initOutfits(){
 el('gearSort').onchange=el('gearFilter').onchange=paintRanks;
 el('testJob').onchange=examRules;
 el('stage').onchange=el('protagonist').onchange=resetAccess;
 updateProgress();
 el('jobQuery').oninput=drawJobs;
 el('limTier').closest('label').hidden=true;
 el('limStockBox').querySelector('p').textContent=isSharedActive(s)?'当前分支已启用共享库存，普通证和战象证按分支账本实时扣除。如需调整请前往「队伍 → 盘点库存」。':'报考普通职业时，按目标阶位扣一张证。库存未启用时只能比较，不能确认普通考试。';
 el('limStockBox').querySelector('summary').textContent='普通转职证库存';
 if(isSharedActive(s)&&el('elephant'))el('elephant').readOnly=true;
 drawJobs();drawMounts();examChoices();rankKit(false)
}
function filterOwned(btn){
 btn.setAttribute('aria-pressed',btn.getAttribute('aria-pressed')!=='true');drawJobs()
}
function drawJobs(){
 const k=wardrobe.k,query=el('jobQuery').value.trim(),only=el('ownedOnly').getAttribute('aria-pressed')==='true';
 el('licenseCount').textContent='已取得职业 · '+k.jobs.length;
 const groups=new Map();
 catalog.jobs.forEach((j,i)=>{
  const owned=k.jobs.includes(i);
  if(!owned&&j.certificate===5&&[1,2].includes(+el('stage').value)&&
     (+el('protagonist').value!==4||catalog.units[s.unit].portrait!=='U006'))return;
  if(!j.name.includes(query)||only&&!owned||!owned&&!allowedJob(j,+el('stage').value))return;
  if(!groups.has(j.tier))groups.set(j.tier,[]);
  groups.get(j.tier).push('<button id="own'+i+'" '+(current(s).job===i?'disabled':'')+' aria-pressed="'+owned+'" onclick="ownJob('+i+')">'+jobIcon(j)+(owned?'✓ ':'')+txt(j.name)+'</button>')
 });
 el('jobShelf').innerHTML=[...groups].map(([tier,btns])=>'<small>'+tier+'</small><div>'+btns.join('')+'</div>').join('')||'<p>没有匹配的职业</p>'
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
 el('beastCount').textContent='可用坐骑 · '+count+(restrictMounts(k)?'　普通坐骑无成长加成':'　友好度 0–5');
 el('mountRule').textContent=mountHint(k,s.unit);
 el('beastShelf').innerHTML=catalog.units[s.unit].footOnly?'<p>该角色仅支持步行职业。</p>':all.map((a,i)=>{
  if(!allowed(a))return '';
  const m=k.mounts.find(x=>x.id===a.id);
  return '<div><button id="beast'+i+'" aria-pressed="'+!!m+'" '+(equipped.animal===a.id?'disabled':'')+' onclick="ownMount('+i+')">'+(m?'✓ ':'')+txt(a.name)+'<small>'+a.type+'</small></button>'+
   (m?'<select id="bond7-'+i+'" aria-label="'+txt(a.name)+'友好度" onchange="setBond('+i+',this.value)">'+[0,1,2,3,4,5].map(v=>'<option '+(v===m.bond?'selected':'')+'>'+v+'</option>').join('')+'</select>':'')+'</div>'
 }).join('')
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
 wardrobe.k.mounts.find(x=>x.id===a.id).bond=+value;clearRanks()
}
function needStat(b){
 b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');clearRanks()
}
function invalidateExam(){
 wardrobe.exam=null;el('receipt').innerHTML=''
}
function clearRanks(){
 activeId++;wardrobe.report=null;invalidateExam();el('fitCount').textContent='待更新';
 el('ranked').innerHTML='<p class="hint">条件已修改，请重新比较。</p>';el('kitNote').textContent=''
}
function kitChanged(e){
 if(e.target.id==='jobQuery')return;
 clearRanks();
 if(e.target.id==='fame'){updateProgress();examChoices()}
}
function rigMode(exam){
 el('takeExam').hidden=!exam;el('freeResults').hidden=exam;
 el('examMode').setAttribute('aria-pressed',exam);el('freeMode').setAttribute('aria-pressed',!exam);
 if(exam)examChoices();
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
  if(await commitAction(kitState(p),'保存可用清单前',false)){go(7);toast('已保存清单与规划条件')}
 }catch(e){if(id===activeId)el('kitNote').textContent=e.message}
}
async function rankKit(scroll){
 const id=++activeId;
 try{
  const p=readKit(),r=await rpc('outfits',p);
  if(id!==activeId)return;
  wardrobe.report={p,rows:r.rows};paintRanks();
  if(scroll)rigMode(false)
 }catch(e){if(id===activeId)el('kitNote').textContent=e.message}
}
function paintRanks(){
 const report=wardrobe.report;if(!report)return;
 const {p,rows}=report,base=rows.find(x=>x.active),filter=el('gearFilter').selectedIndex,key=['score','items','points'][el('gearSort').selectedIndex];
 const list=rows.filter(o=>o.valid&&(!filter||[false,!!o.config.animal,!o.config.animal,o.config.job===p.current.job][filter])).sort((a,b)=>b[key]-a[key]);
 el('fitCount').textContent=list.length+' / '+rows.length+' 组';
 const delta=n=>(n>0?'+':'')+n;
 const info='<p class="hint">固定配置连升 '+p.kit.levels+' 级 · 当前 '+base.score+' 分'+(base.valid?'':'（未达标）')+' · 全程不考试、不扣证。'+(p.kit.stage>=3?'第三部无保底。':'')+'仅当前配置沿用手填修正，其他配置按资料计算。</p>';
 el('ranked').innerHTML=info+(!list.length?'<div class="note">没有符合要求的组合，请核对清单、筛选或每级目标。</div>':list.map((o,i)=>{
  const c=o.config,idx=rows.indexOf(o);
  return '<article class="kitCard"><div class="line"><b>'+txt(description(c))+'</b><span class="badge">'+(o.active?'当前':i===0?'首选':'第 '+(i+1)+' 名')+'</span></div>'+
   '<div class="kitScore"><b>'+o.score+' 分</b><span>'+delta(o.score-base.score)+' 分</span><span>'+o.items+' 项次</span><span>+'+o.points+' 点</span></div>'+
   '<small>下一级　'+fmt(o.first.gains)+'</small><details><summary>成长率与累计收益</summary><p>'+names.map((n,j)=>n+' '+c.rates[j]+'%').join('　')+'</p>'+
   (c.bonus?'<small>'+skillNames[c.bonus]+'</small>':'')+'<p>累计　'+fmt(o.total)+'</p>'+(o.end?'<p>最终　'+names.map((n,j)=>n+' '+o.end[j]).join('　')+'</p>':'')+'</details>'+
   '<button class="secondary cta" data-fit="'+idx+'" onclick="useOutfit('+idx+')">'+(o.active?'保持当前配置':'采用此配装')+'</button></article>'
 }).join(''))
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
 el('testJob').innerHTML='<option value="">'+(stage?'选择游戏中可报考的职业':'请先在上方选择篇章')+'</option>'+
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
 return tip+'提前 '+gap+' 级，通过率上限 '+ceiling+'%。'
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
  el('receipt').innerHTML='<div class="goalStep"><b>'+txt(catalog.jobs[e.job].name)+' · '+(e.chance>=e.threshold?'预计通过':'预计未通过')+'</b><p>'+seedSource()+' · 合格率 '+e.chance+'% · 门槛 '+e.threshold+'%</p><p>'+(gain?'通过后补正　'+fmt(gain):'未启用面板补正')+'</p>'+impact+'<small>请按实机结果确认。确认后保存清单、扣除资源并重新比较。</small></div>'+
   '<div class="grid two"><button id="reject7" onclick="finishExam(false)">实机未通过</button><button class="primary" id="pass7" onclick="finishExam(true)">实机已通过</button></div>';
  el('receipt').scrollIntoView({block:'center'})
 }catch(e){if(id===activeId)el('receipt').textContent=e.message}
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
  if(block&&!transferable){locked.push(name+' · '+block+(task?' · '+txt(task):''));return}
  parts.push('<div class="accessItem"><label class="check7"><input type="checkbox" data-confirmed="'+i+'" '+(block?'disabled':k.confirmed?.includes(i)?'checked':'')+' onchange="setAccess(this,\'confirmed\','+i+')">'+jobIcon(j)+name+' · '+txt(j.tier)+'</label>'+
   (task?'<small>'+txt(task)+'</small>':'')+inherited+(block?'<small>'+block+'</small>':'')+'</div>')
 });
 el('accessJobs').innerHTML=parts.join('')||'<p class="hint">当前无可追加职业，请核对篇章与名声。</p>';
 el('accessLocked').innerHTML=locked.map(t=>'<small>'+t+'</small>').join('');
 el('accessCount').textContent='已核实可报考 · '+el('accessJobs').querySelectorAll('[data-confirmed]:checked').length;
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
