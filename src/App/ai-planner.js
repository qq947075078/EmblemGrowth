'use strict';

// No user messages or provider settings in profiles, UI preferences, or backups.
// Only the last validated conditions are sent again on follow-up.
let aiThread=null,aiBusy=null,aiConfig=null;
const aiModes={smart:'比较考证转职',owned:'只用已取得职业',fixed:'固定当前职业'};
function aiEntry(){
 return prefs.aiAvailable?'<button class="aiEntry" onclick="go(13)"><span aria-hidden="true">✦</span> AI 规划 <span>›</span></button>':''
}
function aiNew(profile){
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 aiThread={profile,owner:archive,round:0,session:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''),last:null}
}
function aiPage(){
 if(!prefs.aiAvailable)return '<section class="card">当前为离线版，请使用本地规划。</section>';
 if(!aiThread||aiThread.owner!==archive||!branchProfiles().includes(aiThread.profile))aiNew(s);
 return '<section class="card aiPanel"><div class="line"><h2>AI 路线规划</h2><button class="text" id="aiNew" onclick="aiReset()">新会话</button></div>'+
  '<div id="aiProvider"></div><div id="aiForm"></div>'+
  '<div id="aiNotice"><div class="aiFeedback" id="aiFeedback" role="status"></div><button class="text cta" id="aiStop" hidden onclick="aiCancel()">取消请求</button></div></section>'+
  '<div id="aiResult"></div>'
}
function aiFeedback(message,warning=false,provider=false){
 const node=el('aiFeedback'),notice=el('aiNotice');
 if(!node||!notice)return;
 if(provider!==null)el(provider?'aiProvider':'aiForm').after(notice);
 node.textContent=message;node.classList.toggle('note',warning);
 if(message)notice.scrollIntoView({block:'nearest'})
}
function aiRenderProvider(open=false){
 const cfg=aiConfig;
 el('aiProvider').innerHTML='<details id="aiSetup" '+(!cfg.enabled||open?'open':'')+'><summary>'+
  (cfg.enabled?'服务设置 · '+txt(cfg.model):'连接自己的模型服务')+'</summary>'+
  '<p class="hint">支持 OpenAI 兼容的 Chat Completions。仅在测试或发送时联网，费用由自己的服务商收取。</p>'+
  '<label>接口地址 · HTTPS<input id="aiEndpoint" type="url" inputmode="url" maxlength="2048" spellcheck="false" autocomplete="off" value="'+txt(cfg.endpoint)+'"></label>'+
  '<label>模型名称<input id="aiModel" spellcheck="false" maxlength="256" autocomplete="off" value="'+txt(cfg.model)+'"></label>'+
  '<label>API 密钥<input id="aiKey" type="password" spellcheck="false" maxlength="8192" autocomplete="new-password" placeholder="'+(cfg.enabled?'留空沿用 · 更换地址需重新输入':'请粘贴服务商提供的密钥')+'"></label>'+
  '<label class="aiCheck"><input type="checkbox" id="aiRemember" '+(cfg.remember?'checked':'')+'>在此设备加密记住密钥</label>'+
  '<small>不勾选时仅本次运行有效。密钥不写入档案和导出文件。只填写可信服务商的地址。</small>'+
  '<button class="primary cta" id="aiSave" onclick="aiConfigure()">'+(cfg.enabled?'保存服务设置':'启用 AI 规划')+'</button>'+
  (cfg.enabled?'<div class="line"><button class="text" id="aiTest" onclick="aiRequest(true)">测试连接 · 示例请求</button><button class="text" id="aiClear" onclick="aiClear()">停用并清除</button></div>':'')+
  '</details>';
 const details=el('aiSetup');
 details.ontoggle=()=>{if(!details.open)el('aiKey').value=''}
}
function aiConditions(c){
 const weights=c.weights.flatMap((w,i)=>w?[names[i]+' '+w]:[]);
 return '到 Lv.'+c.targetLevel+' · 最多考 '+c.tickets+' 次 · 最多换职 '+c.swaps+' 次 · '+aiModes[c.mode]+
  '\n权重　'+weights.join('、')+(c.excludeJobs.length?'\n排除报考　'+c.excludeJobs.join('、'):'')
}
function aiPrior(){
 const c=aiThread.last?.prepared.conditions||aiDefaults(aiThread.profile);
 if(!c.weights.some(Boolean))c.weights=names.map(()=>1);
 return c
}
function aiRenderForm(){
 const form=el('aiForm'),t=aiThread,p=t.profile,lv=levelOf(p);
 const block=p.seed==null?'请先为此角色反解种子，再规划路线。':lv>=99?'角色已满级，请切换档案。':p.goal?'已有正在执行的目标，请先结束该目标或换用试算档。':'';
 const options=branchProfiles().map((f,i)=>'<option value="'+i+'" '+(f===p?'selected':'')+'>'+txt(who(f))+' · Lv.'+levelOf(f)+(f.trial?' · 试算':'')+'</option>').join('');
 const target=Math.min(99,lv+9);
 form.innerHTML='<label>本分支的角色<select id="aiProfile" onchange="aiReset(+this.value)">'+options+'</select></label>'+
  (block?'<p class="note">'+block+'</p>':
  '<div class="aiUnit">'+avatar(p.unit,true)+'<div><b>'+txt(unitName(p.unit))+' · '+txt(description(current(p)))+'</b><small>Lv.'+lv+' · '+(p.kit?.stage?txt(stages[p.kit.stage])+' · 名声 '+p.kit.fame:'未设置篇章')+'</small></div></div>'+
  '<label for="aiText">'+(t.last?'继续调整 · 已有 '+t.round+' 轮':'想怎么培养？')+'</label>'+
  '<textarea id="aiText" rows="3" maxlength="600" placeholder="练到 '+target+' 级，优先力速技，幸运其次，最多考 3 次"></textarea>'+
  '<div class="aiChips">'+(t.last?['对比不考试','只用已有职业','改为全属性均衡']:['力速技优先','省证培养','固定职业']).map((label,i)=>'<button class="text" data-ai-preset="'+i+'" onclick="aiPreset('+i+')">'+label+'</button>').join('')+'</div>'+
  '<details class="aiPrivacy"><summary>发送范围 · '+(aiConfig.enabled?txt(new URL(aiConfig.endpoint).host):'未启用')+'</summary>'+
  '<p>仅发送你的要求、当前等级和以下规划条件。种子、属性面板、库存、其他档案和原始对话记录留在本机。请勿在要求中填写敏感信息。</p>'+
  '<p>'+txt(aiConditions(aiPrior()))+'</p></details>'+
  '<button class="primary cta" id="aiSend" onclick="aiRequest(false)" '+(aiConfig.enabled?'':'disabled')+'>'+(aiConfig.enabled?'发送要求，预览路线':'请先在上方启用服务')+'</button>'+
  '<small class="aiSafe">模型理解要求，手机计算涨点。预览不改档、不扣证。</small>');
 el('aiResult').innerHTML=t.last?aiResultHtml(t.last):''
}
function aiPreset(i){
 const end=Math.min(99,levelOf(aiThread.profile)+9);
 const list=aiThread.last?['对比上版，改为不考试，其余条件保持不变。','只用已取得职业，不考取新职业。','九项属性权重全部改为 1。']:
  ['练到 '+end+' 级，优先力量、速度和技巧，幸运其次，最多考试 3 次，允许考取新职业。','再升 '+Math.min(5,99-levelOf(aiThread.profile))+' 级，不用证书，只用已取得职业，优先力量和速度。','保持当前职业，最多考试 2 次，优先速度和技巧。'];
 el('aiText').value=list[i]
}
function aiReset(index){
 if(aiBusy)return;
 aiNew(index==null?aiThread.profile:branchProfiles()[index]);
 aiRenderForm();aiFeedback('')
}
async function aiInit(){
 const id=activeId;
 try{
  const cfg=await rpc('aiStatus');
  if(tab!==13||id!==activeId)return;
  aiConfig=cfg;aiRenderProvider();aiRenderForm()
 }catch(e){
  if(tab!==13||id!==activeId)return;
  aiFeedback(e.message,true,true);
  el('aiProvider').innerHTML='<button class="text" onclick="aiClear()">清除 AI 配置</button>'
 }
}
function aiLock(job){
 aiBusy=job;
 for(const node of [el('aiForm'),el('aiProvider'),el('aiResult'),el('aiNew')])if(node)node.inert=!!job;
 if(el('aiStop'))el('aiStop').hidden=!job?.request
}
function aiCancel(silent=false){
 if(!aiBusy?.request)return;
 const job=aiBusy;
 aiLock(null);
 rpc('aiStop').catch(()=>{});
 if(!silent)aiFeedback('已取消，未改动档案。已发出的请求仍可能计费。',false,null)
}
async function aiChange(op,args){
 if(aiBusy)return;
 const job={id:activeId};
 const unsent=op==='aiConfigure'?el('aiText')?.value:'';
 aiLock(job);
 try{
  const cfg=await rpc(op,args);
  if(aiBusy!==job||job.id!==activeId)return;
  aiConfig=cfg;aiNew(aiThread.profile);aiRenderProvider();aiRenderForm();
  if(unsent&&el('aiText'))el('aiText').value=unsent;
  aiFeedback(cfg.enabled?'已启用。可展开服务设置测试连接。':'已停用并清除本机密钥。',false,true)
 }catch(e){if(job.id===activeId)aiFeedback(e.message,true,true)}
 finally{if(aiBusy===job)aiLock(null)}
}
function aiClear(){
 ask('停用 AI 规划？','清除密钥、服务配置与本次对话，已保存的路线会保留。',()=>aiChange('aiClear',{}))
}
function aiConfigure(){
 const endpoint=el('aiEndpoint').value.trim(),model=el('aiModel').value.trim(),apiKey=el('aiKey').value.trim(),remember=el('aiRemember').checked;
 el('aiKey').value='';
 return aiChange('aiConfigure',{endpoint,model,apiKey,remember})
}

// Resolve names on device. Never let a model pick a profile ID or switch a save.
function aiResolve(text){
 const matches=catalog.units.map((_,i)=>i).filter(i=>text.includes(unitName(i)));
 if(!matches.length)return;
 if(matches.length>1)throw Error('请一次只规划一名角色。');
 if(matches[0]===aiThread.profile.unit)return;
 const options=branchProfiles().filter(p=>p.unit===matches[0]);
 if(options.length!==1)throw Error(options.length?'同名档案有多份，请先在上方选定。':'当前分支没有该角色的档案。');
 aiNew(options[0]);aiRenderForm();
 if(!el('aiText'))throw Error('已选中「'+who(options[0])+'」，请先核对该档案的规划条件。');
 el('aiText').value=text;
 throw Error('已选中「'+who(options[0])+'」Lv.'+levelOf(options[0])+'，请核对后再次发送。')
}
async function aiRequest(test){
 if(aiBusy||tab!==13||!aiConfig?.enabled||savingAction||restoreBusy)return;
 if(el('aiEndpoint').value!==aiConfig.endpoint||el('aiModel').value!==aiConfig.model||el('aiKey').value||
    el('aiRemember').checked!==aiConfig.remember)return aiFeedback('请先保存修改后的服务设置。',true,true);
 const t=aiThread,p=t.profile,request=test?'':el('aiText')?.value.trim();
 const job={id:activeId,request:true};
 const currentJob=()=>aiBusy===job&&tab===13&&activeId===job.id&&aiThread===t&&archive===t.owner&&branchProfiles().includes(p);
 try{
  if(!test){
   if(!request||request.length>600)throw Error('请输入 1 至 600 字培养要求。');
   if(/(?:oc_sk_|sk-[\w-]{12}|bearer\s+\S+)/i.test(request))throw Error('请勿在对话中填写密钥。');
   aiResolve(request);
   aiPrepare(p,aiPrior())
  }
  if(!p||archive!==t.owner||!branchProfiles().includes(p))throw Error('队伍已变化，请重新选择角色。');
  job.started=true;aiLock(job);aiFeedback(test?'正在用示例测试连接…':'正在理解培养目标…',false,test);
  if(test){
   await rpc('aiTest');
   if(currentJob())aiFeedback('连接成功，模型已识别示例目标。',false,true);
   return
  }
  const turn={level:levelOf(p),prior:aiPrior(),request};
  const reply=await rpc('aiAsk',{session:t.session,turn});
  if(!currentJob())return;
  if(reply.skill==='clarify')return aiFeedback('请补充要求　'+String(reply.question).slice(0,180),true);
  if(!['plan','compare','refine'].includes(reply.skill))throw Error('模型返回了不支持的操作。');
  aiFeedback('正在本机核对资格、库存并计算路线…');
  const prepared=aiPrepare(p,reply.intent);
  const report=await aiPreview(prepared,currentJob);
  if(!report||!currentJob())return;
  const summary=aiSummary(prepared,report);
  const result={prepared,report,summary,prior:t.last?.summary};
  t.last=result;t.round++;
  aiRenderForm();
  aiFeedback('');
  el('aiResult').scrollIntoView({block:'start'})
 }catch(e){
  if(job.id===activeId&&(aiBusy===job||!aiBusy&&!job.started))aiFeedback(e.message||'无法规划，请重试。',true,test)
 }finally{if(aiBusy===job)aiLock(null)}
}
function aiSummary(prepared,report){
 const {best,route}=report;
 return {targetLevel:prepared.conditions.targetLevel,exam:best?best.exams:route.steps.filter(r=>r.exam).length,
  gains:best?best.gains:route.total,kind:best?'考证转职':'升级规划'}
}
function aiRouteHtml(p,report){
 let level=levelOf(p);
 return '<details class="aiSteps"><summary>逐步查看 · '+report.route.steps.length+' 步</summary>'+
  report.route.steps.map(row=>{
   const cfg=report.pool?.[row.choiceIndex??0]||current(p);
   return '<div class="aiStep"><b>Lv.'+level+'</b><div>'+(row.exam?'考试跳点 · 门槛 '+row.pass+'%':
    jobIcon(catalog.jobs[cfg.job])+txt(description(cfg))+' → Lv.'+(++level)+miniStatPills(row.gains))+'</div></div>'
  }).join('')+'</details>'
}
function aiResultHtml(result){
 const {prepared,report,summary:z,prior}=result;
 const {conditions:c,draft:p}=prepared;
 const {best,owned,route}=report;
 const deltas=prior?z.gains.map((v,i)=>v-prior.gains[i]):[];
 const diff=deltas.flatMap((d,i)=>d?[names[i]+(d>0?'+':'')+d]:[]);
 const warnings=report.warnings.map(t=>'<p class="hint">'+txt(t)+'</p>').join('');
 const compare=prior?'<div class="aiDiff"><b>与上一版对比</b><small>目标等级 '+prior.targetLevel+' → '+z.targetLevel+'　考试 '+prior.exam+' → '+z.exam+' 次</small>'+
  '<p>'+txt(diff.join('　')||'预计涨点不变')+'</p></div>':'';
 const first=best?best.rows[0]:route.steps[0];
 const next=best?(first.threshold!=null?'考取 '+catalog.jobs[first.config.job].name+' · 合格率至少 '+first.threshold+'%':description(first.config)+' 升级'):
  first.exam?'考试跳点 · 门槛 '+first.pass+'%':description(report.pool?.[first.choiceIndex??0]||current(p))+' 升级';
 return '<section class="card aiAnswer"><div class="line"><h2>本机试算 · '+z.kind+'</h2><span class="badge">'+((best?best.limited:report.limited)?'近似搜索':'预览')+'</span></div>'+
  '<p class="aiWho">'+txt(who(p))+' · Lv.'+levelOf(p)+' → '+c.targetLevel+'</p>'+
  '<p class="aiTerms">'+txt(aiConditions(c))+'</p>'+warnings+
  '<div class="aiNext"><small>下一步 · 预计共考 '+z.exam+' 次</small><b>'+txt(next)+'</b></div>'+
  '<h3>预计总涨点</h3>'+miniStatPills(z.gains,true)+compare+
  (best?forecastCompare(best,owned)+forecastSchedule(best,{level:levelOf(p),current:current(p)})+
   '<small>假定熟练度足够，考试通过后立即换职。请在游戏中核对实际合格率，尚未计入考试保底。下方独立方案从同一起点另算。</small>'+
   '<details><summary>独立升级方案 · '+route.steps.filter(x=>x.exam).length+' 次跳点</summary>'+miniStatPills(route.total,true)+aiRouteHtml(p,report)+'</details>':
   aiRouteHtml(p,report))+
  '<div class="grid two"><button class="secondary" id="aiContinue" onclick="el(\'aiText\').focus()">继续调整</button>'+
   '<button class="primary" id="aiUse" onclick="aiConfirm()">采用规划条件</button></div>'+
  '<small>保存后在「规划」中逐步执行，实际升级和考试仍由你确认。</small></section>'
}
function aiConfirm(){
 const t=aiThread,p=t.profile,r=t.last,id=activeId;
 if(!r||aiBusy||savingAction||tab!==13)return;
 const valid=()=>t===aiThread&&t.last===r&&archive===t.owner&&activeId===id&&tab===13&&!aiBusy&&branchProfiles().includes(p);
 ask('采用这组规划条件？','将打开「'+who(p)+'」Lv.'+levelOf(p)+'，保存本次等级、权重、预算、换职和排除设置。不会确认考试、扣证或升级。',async()=>{
  if(!valid())return toast('角色或预览已变化，请重新规划');
  const ok=await commitArchive(a=>{
   if(!valid())return false;
   const i=a.files.findIndex(x=>x.id===p.id&&x.branchId===a.activeBranchId);
   if(i<0||a.files[i].goal)return false;
   const {levels,weights,tickets,swaps,swapMode,examAdvice,atlasExcluded}=r.prepared.draft;
   Object.assign(a.files[i],{levels,weights:weights.slice(),tickets,swaps,swapMode,examAdvice,atlasExcluded:atlasExcluded.slice()});
   a.index=i;a.activeProfileId=p.id;
   a.recent=[p.unitKey,...a.recent.filter(k=>k!==p.unitKey)].slice(0,12)
  },'采用 AI 规划条件前',{stay:true});
  if(ok){aiThread=null;discard();teamBatchMode=false;teamBatchIds.clear();go(2);toast('规划已更新，未执行考试或升级')}
 },'保存并查看')
}
