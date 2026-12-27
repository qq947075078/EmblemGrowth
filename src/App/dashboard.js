'use strict';
// WebView may resize either the layout or just the visual viewport.
(()=>{
 const root=document.documentElement, vv=window.visualViewport;
 let width=innerWidth, baseline=innerHeight, frame, settle;
 function reveal(){
  if(Math.abs(innerWidth-width)>40){width=innerWidth;baseline=innerHeight}
  baseline=Math.max(baseline,innerHeight);
  const field=document.activeElement;
  const editing=field?.matches('textarea, input')&&!field.readOnly&&field.inputMode!=='none'&&
   ['textarea','text','number','search','tel','url','email','password'].includes(field.type);
  const height=vv?.height??innerHeight, top=vv?.offsetTop??0;
  const open=editing && baseline-height>80;
  root.classList.toggle('ime',!!open);
  if(!open){
   for(const key of ['height','top','gap'])root.style.removeProperty('--ime-'+key);
   return;
  }
  root.style.setProperty('--ime-height',height+'px');
  root.style.setProperty('--ime-top',top+'px');
  root.style.setProperty('--ime-gap',Math.max(0,innerHeight-height)+'px');
  // Move only the necessary distance. Never scroll the page behind a modal.
  for(let p=field.parentElement;p;p=p.parentElement){
   const page=p===document.scrollingElement;
   if(page || /auto|scroll/.test(getComputedStyle(p).overflowY)){
    const rect=p.getBoundingClientRect(), box=field.getBoundingClientRect();
    const gap=Math.min(26,Math.floor(height/8));
    const min=(page?top:Math.max(top,rect.top))+gap;
    const max=(page?top+height:Math.min(top+height,rect.bottom))-gap;
    if(box.height<=max-min){
     if(box.bottom>max)p.scrollTop+=Math.ceil(box.bottom-max);
     else if(box.top<min)p.scrollTop-=Math.ceil(min-box.top);
    }else if(box.bottom>max+gap || box.top<min-gap){
     p.scrollTop+=box.top-(min-gap+4);
    }
   }
   if(p.tagName==='DIALOG')break;
  }
 }
 function update(){
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(reveal);
  clearTimeout(settle);
  settle=setTimeout(reveal,260);
 }
 for(const event of ['focusin','focusout','resize'])window.addEventListener(event,update);
 vv?.addEventListener('resize',update);
 vv?.addEventListener('scroll',update);
})();

// The search and planning screens share the fourth navigation entry.
const navigation=[
 [4,'首页','M3 10 12 3l9 7v10H3ZM9 20v-7h6v7'],
 [3,'队伍','M3 20v-2a6 6 0 0 1 12 0v2M5 7a4 4 0 1 1 8 0 4 4 0 1 1-8 0M16 4a4 4 0 0 1 0 7m1 2q5 1 4 7'],
 [0,'记录','M8 5H4v16h16V5h-4M8 3h8v4H8ZM8 12h8m-8 4h5'],
 [2,'凹点','M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3ZM18 3v4m-2-2h4'],
 [5,'更多','M4 5h6v6H4ZM14 5h6v6h-6ZM4 15h6v6H4Zm10 3h6m-3-3v6']
];
const darkMode=matchMedia('(prefers-color-scheme:dark)');
let prefs={theme:'system',awake:false,haptic:false,vectorAvatar:false},screenActive=false,changing=false,savingAction=false,statListMode='gains';
function setStatListMode(mode){
 if(mode!=='gains'&&mode!=='totals')return;
 statListMode=mode;
 // Only the independent results change. Keep the open score details and schedule
 // so switching the lower stat table cannot collapse the route above it.
 const forecast=document.querySelector('.examForecast');
 if(tab===9&&typeof paintManual==='function'&&manualDraft?.report)paintManual(manualDraft,manualDraft.report);
 if(tab===2&&typeof paintPlannedRoute==='function'&&lastPlanView)paintPlannedRoute();
 if(tab===6&&typeof comparison!=='undefined'&&comparison&&el('comparison'))el('comparison').innerHTML=goalResults(comparison.p,comparison.r);
 if(tab===8&&typeof trainingReport!=='undefined'&&trainingReport&&el('outcomes'))el('outcomes').innerHTML=trainingResults(trainingReport.p,trainingReport.r);
 if(tab===11&&typeof tlSession!=='undefined'&&tlSession&&el('tlResult')){
  const prior=s.timeline?.end===tlSession.end?s.timeline.reference:null;
  el('tlResult').innerHTML=timelineDiff(prior,tlSession.reference)+timelineResult(tlSession.report,tlSession.basis);
 }
 if(tab===12&&typeof paintWorkshopOutput==='function'&&typeof wsState!=='undefined'&&wsState?.result)paintWorkshopOutput();
 if(forecast&&!forecast.isConnected)document.querySelector('.examForecast')?.replaceWith(forecast);
}
function statModeToggleHtml(){
 return '<div class="segments statModeBar" role="group" aria-label="显示模式">'+
  '<button type="button" data-stat-mode="gains" aria-pressed="'+(statListMode==='gains')+'" onclick="setStatListMode(\'gains\')">加点情况</button>'+
  '<button type="button" data-stat-mode="totals" aria-pressed="'+(statListMode==='totals')+'" onclick="setStatListMode(\'totals\')">总体数值</button></div>'
}
function statMatrixHtml(gains,totals,caps,isDeltaOnly){
 if(statListMode==='totals'){
  return '<div class="statMatrix totals">'+names.map((n,i)=>{
   const g=gains[i]||0,v=totals[i]??0,capped=!!(!isDeltaOnly&&caps&&v>=caps[i]);
   const cls=(g===2?'st-double':g===1?'st-up':'st-base')+(capped?' st-cap':'');
   const valText=isDeltaOnly?(v>0?'+'+v:'0'):String(v);
   const deltaTag=g>0?'<i class="stDelta'+(g===2?' d2':'')+'">+'+g+'</i>':'';
   return '<div class="stCell '+cls+'"><span>'+n+(capped?'<i class="capLabel">满</i>':'')+'</span><b>'+valText+deltaTag+'</b></div>'
  }).join('')+'</div>'
 }
 return '<div class="statMatrix">'+names.map((n,i)=>{
  const g=gains[i]||0;
  const cls=g===2?'st-double':g===1?'st-up':g<0?'st-unknown':'st-zero';
  const val=g<0?'?':g>0?'+'+g:'—';
  return '<div class="stCell '+cls+'"><span>'+n+'</span><b>'+val+'</b></div>'
 }).join('')+'</div>'
}
function miniStatPills(gains,cumulative=false){
 const pills=gains.map((v,i)=>v?'<span class="stPill '+(!cumulative&&v===2?'p2':v<0?'pu':'p1')+'">'+names[i]+' <b>'+(v<0?'?':'+'+v)+'</b></span>':'').filter(Boolean).join('');
 return '<div class="miniPills">'+(pills||'<span class="stPill p0">未涨点</span>')+'</div>'
}
function initDashboard(settings){
 if(settings)prefs={...prefs,...settings};
 applyTheme();darkMode.onchange=applyTheme;
 el('vista').innerHTML=landscape();
 document.addEventListener('visibilitychange',()=>setScreen(isLive()));
}
function applyTheme(){
 document.body.classList.toggle('night',prefs.theme==='dark'||prefs.theme==='system'&&darkMode.matches)
}
function isLive(){return (tab===4||tab===2)&&s?.seed!=null&&lv()<99&&!el('apply')&&!!el('nav').children.length}
function setScreen(live){
 const active=!!(live&&prefs.awake&&!document.hidden);
 if(screenActive===active)return;
 screenActive=active;
 rpc('screen',{active}).catch(()=>{screenActive=!active;toast('无法切换屏幕常亮')})
}
async function setting(key,value){
 if(changing)return;
 const next={...prefs,[key]:value};
 changing=true;
 el('settings').inert=true;
 try{
  await rpc('settings',next);prefs=next;applyTheme();setScreen(isLive());
  if(key==='vectorAvatar'&&el('hero')&&s){el('hero').dataset.unit='';el('hero').innerHTML=avatar(s.unit)}
  if(key==='haptic'&&value)pulse()
 }catch(e){toast('设置未保存，请重试')}
 finally{
  changing=false;
  if(el('settings'))el('settings').outerHTML=settingsPanel()
 }
}
function pulse(){if(prefs.haptic)rpc('pulse').catch(()=>{})}
function settingsPanel(){
 const toggle=(key,title,note)=>'<button class="toggle" role="switch" id="'+key+'" aria-checked="'+prefs[key]+'" onclick="setting(\''+key+'\',!prefs.'+key+')"><span>'+title+'<small>'+note+'</small></span><i></i></button>';
 return '<section id="settings" class="card"><h2>显示与操作</h2><div class="segments">'+['system','light','dark'].map((t,i)=>'<button data-theme="'+t+'" aria-pressed="'+(prefs.theme===t)+'" onclick="setting(\'theme\',this.dataset.theme)">'+['跟随系统','浅色','深色'][i]+'</button>').join('')+'</div>'+
 toggle('awake','实战常亮','有路线时，首页和规划页保持亮屏')+
 toggle('haptic','操作振动','确认、撤回时轻振，遵循系统触感设置')+
 toggle('vectorAvatar','纯矢量纹章头像','离线 SVG 纹章徽标替代游戏肖像（无第三方美术依赖）')+'</section>'
}
function togglePlanTools(){
 const tools=el('planTools');
 tools.hidden=!tools.hidden;
 el('morePlan').setAttribute('aria-expanded',String(!tools.hidden));
}
let navBuilt=false;
function drawDashboard(){
 if(aiBusy?.request)aiCancel(true);
 if(aiThread&&aiThread.owner!==archive)aiThread=null;
 document.body.dataset.page=tab;
 const navEl=el('nav');
 if(!navBuilt||navEl.children.length!==navigation.length){
  navEl.innerHTML=navigation.map(([i,title,d])=>
   '<button data-nav="'+i+'"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>'+title+'</button>'
  ).join('');
  navBuilt=true;
 }
 navigation.forEach(([i],idx)=>{
  const btn=navEl.children[idx];
  const active=tab===i||[1,9,6,7,8,10,11,12,13].includes(tab)&&i===2;
  const target=i===2&&s.seed==null?1:i===2&&s.goal?(s.goal.manual?9:s.goal.training?8:6):i;
  btn.setAttribute('aria-current',active?'page':'false');
  btn.classList.toggle('active',active);
  btn.onclick=()=>go(target);
 });
 const inPlan=[1,9,2,6,7,8,10,11,12,13].includes(tab);
 const subnav=inPlan?'<div class="segments planTabs">'+[[1,'反解'],[9,'推演'],[2,'规划']].map(([i,label])=>'<button aria-pressed="'+(tab===i)+'" onclick="go('+i+')">'+label+'</button>').join('')+
  '<button id="morePlan" aria-controls="planTools" aria-expanded="false" onclick="togglePlanTools()">'+({6:'条件凹点',7:'配装',8:'培养',10:'无限制',11:'分阶段',12:'工作台',13:'AI 规划'}[tab]||'工具')+' ▾</button></div>':'';
 const tool=(i,title,desc,id='')=>'<button type="button" '+(id?'id="'+id+'" ':'')+'class="hubChip'+(tab===i?' active':'')+'" onclick="go('+i+')"><b>'+title+'</b><span>'+desc+'</span></button>';
 const ready=s.seed!=null&&lv()<99;
 const hubStrip=inPlan?'<section hidden id="planTools" class="card"><h3>目标与配装</h3><div class="hubStrip">'+
  tool(6,'条件凹点','指定必涨属性')+tool(7,'配装','职业、名声与考试')+tool(8,'培养','设定毕业面板')+
  '<button type="button" class="hubChip" id="openAtlas" onclick="openAtlas()"><b>职业图鉴</b><span id="atlasBadge">解锁任务 '+atlasLog(s).length+' / '+catalog.quests.length+'</span></button></div>'+
  (ready?'<h3>进阶规划</h3><div class="hubStrip">'+tool(12,'培养工作台','引导与方案对比','openWizard')+tool(11,'分阶段','未来名声与补给','openTimeline')+tool(10,'无限制','忽略预算，仅供试算','openFree')+(prefs.aiAvailable?tool(13,'AI 规划','用一句话定目标'):'')+'</div>':'<small>确定种子后可用进阶规划。</small>')+'</section>':'';
 const syncEntry=(tab===2||tab===4)&&s.seed!=null&&lv()<99?'<button class="text cta syncLink" id="openProgressSync" onclick="openProgressSync()">漏记升级或考试？找回当前进度 ›</button>':'';
 const adoptJump=tab===2&&typeof justAdoptedSeed!=='undefined'&&justAdoptedSeed===s.id&&s.seed!=null&&lv()<99
  ?'<div class="card adoptBanner" id="justAdoptedBanner"><div class="line"><div class="grow"><b>✓ 唯一种子已锁定</b><small>推荐使用培养工作台一键配置方向并预览毕业雷达图</small></div><button type="button" class="primary" id="goWorkshopAfterAdopt" onclick="justAdoptedSeed=null;go(12)">去工作台 ›</button></div></div>':'';
 el('app').innerHTML=subnav+hubStrip+adoptJump+(tab===2?prefs.aiAvailable?'<div class="aiShortcuts">'+aiEntry()+syncEntry+'</div>':syncEntry:'')+[record,search,plan,team,home,()=>settingsPanel()+aiEntry()+backupPanel()+about(),goals,outfits,training,manualWorkbench,freePage,timelinePage,workshopPage,aiPage][tab]()+(tab===4?syncEntry:'');
 setScreen(isLive());
 if(tab===13&&prefs.aiAvailable)aiInit();
 if(tab===9&&s.seed!=null&&lv()<99)runManualSim();
 if(tab===8&&!s.goal&&s.seed!=null&&lv()<99)initTraining();
 if(tab===7&&!s.goal&&s.seed!=null&&lv()<99)initOutfits();
 if(tab===12&&typeof paintWorkshopOutput==='function'&&typeof wsState!=='undefined'&&wsState?.result)paintWorkshopOutput();
 if(tab===4&&s.seed!=null&&(lv()<99||s.goal))nextAction()
}
function exams(x){return x.done.reduce((n,t)=>n+(t.exam?1:0)+(t.skips||0),0)}
function counts(){
 const lim=routeLimits(s);
 const stock=lim?.stock?.[lim.tier];
 const remaining=Math.min(s.tickets,stock??s.tickets);
 const prefix=isSharedActive(s)?'共享':(s.trial||currentBranch()?.kind==='trial'?'试算':'');
 return '<div class="counts"><span>已考 <b id="examCount">'+exams(s)+'</b> 次</span><span>已升 <b>'+s.done.filter(t=>!t.exam).length+'</b> 级</span><span>还能考 <b id="available">'+remaining+'</b> 次</span></div>'+
 (stock==null?'':'<small class="resources">剩余预算 '+s.tickets+' 次　·　'+prefix+(s.goal?.resourceTier===4?'战象兵专用':tiers[lim.tier])+'证 '+stock+' 张</small>')
}
function ratesGrid(next=null){
 return '<section class="card growth"><div class="line"><h2>'+(next?'本步配装成长率':'当前成长率')+'</h2><button class="text" onclick="go(0)">升级记录　›</button></div><div class="grid">'+(next||current(s)).rates.map((v,i)=>'<div class="'+(v>=100?'guaranteed':'')+'"><span>'+names[i]+'</span><b>'+v+'<small>%</small></b><div><i style="width:'+Math.max(0,Math.min(100,v))+'%"></i></div></div>').join('')+'</div></section>'
}
function onboardStepperHtml(){
 const n=s.rows.length,h=s.solved,full=h?.complete,ready=s.seed!=null;
 const cur=ready?(s.done.length?4:3):((full&&h.total===1)||h||n>=5)?2:(!s.demo||n>0)?1:0;
 const items=[
  ['建档','setup()'],
  ['录入','go(0)'],
  ['反解','go(1)'],
  ['规划','go(12)'],
  ['执行','go(4)']
 ];
 return '<div class="card onboardCard" id="onboardStepper" aria-label="新手培养进度"><div class="onboardRow">'+
  items.map(([lbl,act],i)=>{
   const st=i<cur?'done':i===cur?'cur':'todo';
   const clickable=i<=2||ready;
   return '<button type="button" class="obStep '+st+'"'+(clickable?' onclick="'+act+'"':' disabled')+'><i>'+(i<cur?'✓':(i+1))+'</i><span>'+lbl+'</span></button>';
  }).join('')+'</div></div>';
}
function home(){
 const n=s.rows.length,h=s.solved,full=h?.complete,ready=s.seed!=null,problem=ready?null:issues()[0];
 let heading='',note='',label='',dest=0;
 if(ready&&lv()>=99){
  heading='已达到等级上限';note='可以查看成长记录或切换到下一名队员。';label='查看队伍';dest=3
 }else if(ready){
  heading='正在计算下一步…'
 }else if(problem){
  heading='核对第 '+(problem[0]+1)+' 次观测';note=problem[1];label='查看矛盾';dest=1
 }else if(full&&h.total===1){
  heading='确认读档位置';note='已找到唯一候选。选择保留升级，或读档回到观测前。';label='选择读档位置';dest=1
 }else if(full){
  heading=h.total?'还剩 '+h.total+' 个候选':'未找到匹配的种子';note=h.total?'保持成长条件不变，再观察一次升级。':'请核对成长率、保底和漏记的考试。';label=h.total&&lv()<99?'查看补录建议':'核对观测';dest=1;if(h.total&&lv()===99)note='已满级，无法补录。请检查之前的观测或使用独立试算。'
 }else if(h||n>=5||lv()>=99&&n){
  heading=h?'继续全量反解':'反解成长种子';note=h?'已扫描 '+(100*h.scanned/2147483648).toFixed(2)+'%，局部结果不能确认唯一种子。':'已记录 '+n+' 次连续升级，可以开始全量反解。';label=h?'继续反解':'前往反解';dest=1
 }else if(lv()>=99){
  heading='已达到等级上限';note='如需从更早的等级记录，请调整起始等级。';label='档案设置';dest=3
 }else{
  heading='记录 Lv.'+lv()+' → '+(lv()+1);note='已记录 '+n+' 次，建议连续观察 5–6 次。期间保持配置不变，不参加考试。';label='记录本次升级'
 }
 const action=label?'<button id="nextButton" class="primary cta" onclick="'+(full&&h.total===1&&!ready&&!problem?'choosePosition(0)':label==='档案设置'?'setup()':'go('+dest+')')+'">'+label+'　→</button>':'';
 return '<section class="card focus"><div class="line"><span class="eyebrow">◆　下一步</span>'+(ready?seedBadge(true):'<span class="badge">'+(s.demo?'示例档案':'观测中')+'</span>')+'</div><div id="next" aria-live="polite"><h2>'+heading+'</h2><p>'+note+'</p>'+action+'</div>'+
 (ready?counts():'')+'</section>'+
 (!ready?onboardStepperHtml()+'<details class="card" id="startGuide" '+(!s.demo&&!n?'open':'')+'><summary>第一次使用 · 从记录到升级</summary><p>① 核对当前职业、坐骑和起始等级。连续记录 5–6 次升级，期间不要换职或考试。</p><p>② 反解种子，按实际读档位置确认。已有种子可直接填写。</p><p>③ 先用固定职业规划，按首页提示操作，核对实机涨点后再确认。</p><button class="text" onclick="go(1)">已有种子，前往填写 ›</button></details>':'')+ratesGrid()+
 (ready?'<div class="dock" id="dock">'+undoButton()+'</div><div class="grid two homeQuickRow"><button class="secondary" onclick="go('+(s.goal?.manual?9:s.goal?.training?8:s.goal?6:2)+')">'+(s.goal?.manual?'查看手动路线':s.goal?.training?'查看培养路线':s.goal?'查看条件路线':'自动规划')+'</button><button class="secondary" onclick="go(9)">原始推演表</button></div>'+(lv()<99?'<button class="secondary cta homeWorkshopBtn" id="homeOpenWorkshop" onclick="go(12)">🧭 智能培养工作台 · 向导与多方案对比 ›</button>':''):s.demo?'<button class="secondary cta" onclick="create()">＋ 建立我的档案</button>':'<button class="secondary cta" onclick="go(1)">已有种子或提前反解</button>')
}
function undoButton(){return s.done.length?'<button class="secondary" id="undoAction" onclick="undo()">撤回上一步</button>':''}
async function nextAction(){
 const id=activeId,profile=s,invRev=sharedInventoryRev(s);
 try{
  if(s.goal){
   await nextGoal(id,profile);
   if(id===activeId&&s===profile&&planned?.steps?.[0]&&el('nextButton'))
    el('next').insertAdjacentHTML('beforeend',stepEffect(planned.steps[0],planned.afterFirst));
   return
  }
  const report=await rpc('plan',buildPlanRpc(s,{levels:Math.min(s.levels,99-lv()),tickets:s.tickets,weights:s.weights,limits:effectiveLimits(s),spare:s.spare,swaps:s.swaps||0}));
  if(id!==activeId||s!==profile||!el('next'))return;
  const a=report.route.steps[0];
  const nextCfg=report.pool?(report.pool[a.choiceIndex||0]||current(s)):(a.alternate?effectiveMount(s.spare,s.unit,s.kit):current(s));
  const switched=report.pool?(a.choiceIndex||0)>0:!!a.alternate;
  const title=a.exam?'第 '+(exams(s)+1)+' 次资格考试':(switched?'切换至 '+description(nextCfg)+' · ':'')+'升级到 Lv.'+(lv()+1);
  const note=a.exam?txt('通过门槛 '+a.pass+'% · 无论结果如何，都消耗一次考试机会。'):gainHtml(a.gains);
  el('next').innerHTML='<h2>'+txt(title)+'</h2><p>'+(report.limited?'近似推荐 · ':'')+note+'</p>'+stepEffect(a,nextCfg);
  planned=report.route;planned.invRev=invRev;planned.pool=report.pool||null;planned.afterFirst=report.afterFirst||null;
  const blocked=planRestriction(planned);
  if(blocked){
   el('next').innerHTML+='<p>'+txt(blocked)+'</p>';
   el('dock').insertAdjacentHTML('beforeend','<button class="primary" onclick="go(7)">核对配装</button>');
   return
  }
  el('dock').insertAdjacentHTML('beforeend','<button id="nextButton" class="primary" onclick="advance()">'+(a.exam?'确认已考试':'涨点一致，确认升级')+'</button>')
 }catch(e){
  if(id===activeId){setScreen(false);el('next').innerHTML='<h2>请检查规划条件</h2><p>'+txt(e.message)+'</p>'}
 }
}

// A skyline assembled from towers, tiled roofs and layered foothills.
function landscape(){
 let pines='',towers='',stars='';
 for(let i=0;i<54;i++){
  const x=i*6,y=125+14*Math.sin(i*.18)+13*Math.cos(i*.29),h=8+((i*79)%21);
  pines+='<path d="M'+x+' '+y+'l-5 0 3 -7 -2 0 4 -'+h+' 4 '+h+' -2 0 3 7Z"/>'
 }
 for(let i=0;i<33;i++)stars+='<circle cx="'+(30+(i*79)%268)+'" cy="'+(6+(i*11)%70)+'" r="'+(i%4?.55:1)+'"/>';
 for(const [x,y,w] of [[212,67,12],[241,55,11],[190,79,9],[231,69,12],[219,47,14],[206,80,14],[253,81,8],[226,77,10],[198,70,8]]){
  towers+='<g transform="translate('+x+' '+y+')"><path fill="#325854" d="M0 0h'+w+'v48H0z"/><path fill="#8b9977" d="M0 0h'+w/3+'v48H0z"/><path fill="#1a4140" d="M-2 1L'+w/2+' -'+w*1.45+' '+(w+2)+' 1Z"/><path stroke="#e6bc77" fill="none" d="M-1 0L'+w/2+' -'+w*1.45+'v-6l7 2 -7 1M2 7v4m4 -4v4"/></g>'
 }
 return '<svg viewBox="0 0 320 158" preserveAspectRatio="none" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs>'+
 '<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#164747"/><stop offset=".45" stop-color="#557e6c"/><stop offset=".76" stop-color="#d2ae6e"/></linearGradient>'+
 '<linearGradient id="shade"><stop stop-color="#103835"/><stop offset=".32" stop-color="#103835" stop-opacity=".92"/><stop offset=".72" stop-color="#173835" stop-opacity=".06"/></linearGradient></defs>'+
 '<path fill="url(#sky)" d="M0 0H320V158H0Z"/><g fill="#f2d48e">'+stars+'<circle cx="209" cy="66" r="34"/></g>'+
 '<g stroke="#efcf91" fill="none" opacity=".48" stroke-width=".6"><circle cx="209" cy="66" r="39"/><circle cx="209" cy="66" r="56"/><path d="M98 65h102m-72 4h34m86-13h60m-52-4h18"/></g>'+
 '<path fill="#71917a" d="M0 91L72 58 96 76 123 64 158 84 192 74 240 98 295 52 320 68V158H0Z"/>'+
 '<path fill="#426c61" d="M0 123L106 64 163 102 203 79 267 98 320 70V158H0Z"/>'+towers+
 '<path fill="#204d46" d="M0 158L136 114 177 104 190 94 207 93 216 86 246 90 253 97 268 95 294 118 320 99V158Z"/>'+
 '<path fill="#a79b67" d="M224 94q-34 5-16 10t-23 16l-29 18 56-19q30-10 4-14t8-11"/>'+
 '<g fill="#133c39">'+pines+'<path d="M0 106Q95 88 179 128T320 92V158H0Z"/></g>'+
 '<path stroke="#183e3b" stroke-width="1.2" fill="none" d="M142 42q5 0 7 4 2-5 7-6m-2 11q4 0 5 3 1-3 5-4m97 19q3 0 5 2 1-4 5-4"/>'+
 '<path fill="url(#shade)" d="M0 0H320V158H0Z"/></svg>'
}

