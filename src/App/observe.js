'use strict';
// Only build controls for the visible batch. Edit indexes always refer to the full archive.
const historyBatch=12;
function historyRows(end){
 let html='';
 for(let i=end-1;i>=Math.max(0,end-historyBatch);i--){
  html+='<div class="row"><b>'+(s.base+i)+' → '+(s.base+i+1)+'</b><div class="grow">'+fmt(s.rows[i])+'</div>'+
   (s.seed!=null||s.done.length?'':'<button class="text" aria-label="编辑第 '+(i+1)+' 次观测" onclick="edit('+i+')">编辑</button>')+'</div>'
 }
 return html
}
function historyMore(end){
 return end>0?'<button class="secondary" id="historyMore" data-end="'+end+'" onclick="earlierHistory(this)">查看更早 '+Math.min(end,historyBatch)+' 条 · 还剩 '+end+' 条</button>':''
}
function earlierHistory(button){
 if(button!==el('historyMore'))return;
 const end=Number(button.dataset.end);
 if(!Number.isInteger(end)||end<=0||end>s.rows.length)return;
 const list=el('historyList'),wasFocused=document.activeElement===button;
 list.insertAdjacentHTML('beforeend',historyRows(end));
 button.outerHTML=historyMore(end-historyBatch);
 if(wasFocused)(el('historyMore')||list).focus({preventScroll:true})
}
function summary(){
 const end=s.rows.length;
 return end?'<div id="historyList" tabindex="-1">'+historyRows(end)+'</div>'+historyMore(end-historyBatch):''
}
function gainChoiceClass(value){return value===1?'on':value===2?'double':value<0?'unknown':''}
function gainChoiceText(value){return value<0?'?':value?'+'+value:'–'}
function gainChoiceLabel(i,value){return names[i]+'，'+(value<0?'未知':value?'增加 '+value:'未涨')}
function gainChoiceGrid(values,recovery=false){
 return '<div class="grid gains gainEntry">'+names.map((name,i)=>{
  const value=values[i];
  return `<button type="button" id="${recovery?'syncTap':'recordTap'}${i}" data-index="${i}" data-entry="${recovery?'sync':'record'}"
   class="${gainChoiceClass(value)}" aria-label="${gainChoiceLabel(i,value)}"
   onpointerdown="startGainHold(event,this)" oncontextmenu="event.preventDefault();chooseGain(this,true)"
   onclick="chooseGain(this,false)">${name}${recovery?'':'<small>'+s.rates[i]+'%</small>'}<strong>${gainChoiceText(value)}</strong></button>`
 }).join('')+'</div>'
}
function paintGainChoice(button,i,value){
 button.className=gainChoiceClass(value);
 button.querySelector('strong').textContent=gainChoiceText(value);
 button.setAttribute('aria-label',gainChoiceLabel(i,value))
}
function chooseGain(button,hold){
 if(savingAction||!button.isConnected||button.dataset.held==='1'||Date.now()-Number(button.dataset.long||0)<450)return;
 if(hold)button.dataset.long=Date.now();
 const i=+button.dataset.index;
 if(button.dataset.entry==='sync')syncTapMark(i,hold);else mark(i,hold)
}
function startGainHold(e,button){
 if(!e.isPrimary||e.button!==0)return;
 delete button.dataset.held;
 // Android WebViews do not consistently dispatch contextmenu for buttons.
 const id=e.pointerId,x=e.clientX,y=e.clientY;
 const stop=()=>{
  clearTimeout(timer);
  for(const type of ['pointermove','pointerup','pointercancel'])document.removeEventListener(type,track,true)
 };
 const track=event=>{
  if(event.pointerId===id&&(event.type!=='pointermove'||Math.hypot(event.clientX-x,event.clientY-y)>10))stop()
 };
 const timer=setTimeout(()=>{stop();chooseGain(button,true);button.dataset.held='1'},500);
 for(const type of ['pointermove','pointerup','pointercancel'])document.addEventListener(type,track,true)
}
function record(){
 const level=editing<0?lv():s.base+editing;
 const locked=s.done.length||s.seed!=null;
 const baseLabel=s.baseStats?names.map((n,i)=>n+' '+s.baseStats[i]).join(' · '):'选填基本值，不含兵种、赋予或装备加成。';
 const baseBar=`<section class="card" id="recordBase">
  <h3>起始属性 · Lv.${s.base}</h3><p class="hint">${baseLabel}</p>
  <div class="grid two"><button class="secondary" id="openStatusOcrBtn" onclick="openStatusPanelOcr()">识别状态截图</button>
  <button class="secondary" id="editBaseStatsBtn" onclick="setup(false,'baseStats')">${s.baseStats?'修改面板':'填起始属性'}</button></div>
 </section>`;
 const active=locked?`<p class="hint">${s.position==='start'?'已回到观测前的读档。':'已保留观测升级。'}原始记录可在下方查看。</p>
  <div class="grid two"><button class="primary" onclick="go(9)">原始推演表</button><button class="secondary" onclick="go(2)">查看下一步</button></div>
  <button class="text" onclick="reopen()">返回观测模式</button>`:
  level>=99?'已达到 99 级。':
  `<div class="line"><h3>${editing<0?'手填':'修改'} · Lv.${level} → ${level+1}</h3><button class="text" onclick="discardGains()">清空本次</button></div>
  <p class="hint">点按切换 +1、+2、?、–，长按标未知。</p>
  ${gainChoiceGrid(ob)}
  <button id="saveObservation" class="primary cta" onclick="append()">${editing<0?'记录本次升级':'保存修改'}　·　<span id="recordTotal">${ob.filter(x=>x>0).length}</span> 项 · +<span id="recordPoints">${total(ob.filter(x=>x>0))}</span> 点</button>
  <div id="recordNotice" role="status">${ob.some(Boolean)?observationHint():''}</div>
  ${editing>=0?'<button class="text" onclick="discard();render()">放弃修改</button>':''}`;
 return `<section class="card" id="recordEntry">
   <div class="line"><h2>升级记录</h2><button class="text" onclick="setup()">角色与成长率 ›</button></div>
   <button class="secondary" id="openOcrBtn" onclick="openOcrImporter()">导入升级截图　·　支持批量</button>
   ${s.demo&&s.seed==null&&s.rows.length===6?'<div class="note">示例档案 · 6 次升级<button class="text" onclick="create()">建立我的档案</button></div>':''}
   ${active}</section>${baseBar}
   <section class="card" id="recordHistory"><div class="line"><h2>连续观测</h2><span class="badge">${s.rows.length} 次</span></div>
   ${locked?'':'<p class="hint">建议连续记录 5–6 次。保持职业、坐骑与成长率不变，期间不考试，九项均未封顶。</p>'}
   <button class="secondary cta" onclick="go(1)">前往种子反解　→</button>
   <button id="exportHistoryText" class="text" onclick="exportReport(false,this)">导出本档记录与规划 · TXT</button>
   ${summary()}${s.rows.length&&!locked?'<button class="text" onclick="undoRow()">撤回最后一次</button>':''}${canUndoOcr()?'<button class="text" id="undoOcrBatch" onclick="undoLastOcrBatch()">撤回上次截图批导（'+lastOcrUndo.added+' 条）</button>':''}</section>`
}
function discardGains(){ob=zero();render()}
function discard(){ob=zero();editing=-1}
function edit(i){if(busy)return toast('请先停止计算');if(s.seed!=null)return toast('请先返回观测模式');editing=i;ob=s.rows[i].slice();go(0)}
function observationHint(){
 const min=Math.min(s.floor,s.rates.filter(n=>n>0).length);
 const possible=ob.filter((n,i)=>n>0||n<0&&s.rates[i]>0).length;
 if(possible<min)return '本级保底 '+min+' 项，请核对漏填、篇章或封顶。';
 if(ob.some(n=>n<0))return '未知项会保留，反解时会尝试匹配。';
 return ''
}
function mark(i,unknown=false){
 ob[i]=unknown?-1:ob[i]===2?-1:ob[i]+1;
 paintGainChoice(el('recordTap'+i),i,ob[i]);
 el('recordTotal').textContent=ob.filter(x=>x>0).length;
 el('recordPoints').textContent=total(ob.filter(x=>x>0));
 el('recordNotice').textContent=observationHint()
}
function reset(profile=s){
 Object.assign(profile,{goal:null,origin:null,position:'end',verified:false,seed:null,solved:null,
  current:null,spare:null,swaps:0,done:[],limits:profile.limits?.stock?{...profile.limits,stats:null,caps:null,minimums:zero()}:null});
 delete profile.matchStreak;
 if(profile===s)planned=null
}
// Publish the next level and clear the input only after SQLite accepts the entire profile.
async function commitObservation(owner,rows,reason,message){
 if(owner!==s||savingAction||restoreBusy||busy)return false;
 const next={...s,rows,demo:false};
 reset(next);
 const ok=await commitAction(next,reason,false);
 if(!ok){
  if(el('recordNotice'))el('recordNotice').textContent='保存失败，已保留本次输入。请重试。';
  return false
 }
 planned=null;discard();render();toast(message);return true
}
function append(){
 if(savingAction||busy||s.seed!=null||s.done.length||editing>=s.rows.length||editing<0&&lv()>=99)return;
 const owner=s,rows=s.rows.slice(),value=ob.slice();
 if(editing<0)rows.push(value);else rows[editing]=value;
 const write=()=>commitObservation(owner,rows,'录入观测前','已记录 · 共 '+rows.length+' 次');
 if(!value.some(Boolean))return ask('本级没有涨点？',observationHint()||'确认游戏中本级九项均未增加。看不清的属性请长按标为未知。',write,'记录零涨点');
 return write()
}
function reopen(){
 const owner=s;
 ask('重新观测','将清除当前种子和执行进度，保留原始升级记录。',()=>commitObservation(owner,owner.rows,'重新观测前','已返回观测模式'))
}
function undoRow(){
 if(s.seed!=null)return toast('请先返回观测模式');
 const owner=s;
 ask('撤回升级','将移除最后一条观测记录。',()=>commitObservation(owner,owner.rows.slice(0,-1),'撤回观测前','已撤回最后一次观测'))
}
function search(){
 const h=s.solved;
 const cursor=h&&!h.complete&&h.scanned>0;
 const note=cursor?'<div class="note">已查 '+h.scanned.toLocaleString()+' 个 · '+(h.scanned*100/2147483648).toFixed(2)+'%　可续算</div>':'';
 const coreCount=prefs.cores||navigator.hardwareConcurrency||8;
 const threadChoices=[[0,'自动满速（推荐 · '+coreCount+' 核）'],[1,'低功耗 · 1 线程'],[2,'均衡 · 2 线程'],[4,'性能 · 4 线程'],[6,'高性能 · 6 线程'],[8,'极速 · 8 线程']];
 const curThreads=s.threads??0;
 return '<div class="card"><div class="line"><h2>反解成长种子</h2><span class="badge">'+s.rows.length+' 次观测</span></div><p class="hint">仅适用于随机成长。全量搜索覆盖 21.47 亿个起点。高级选项里的快速试探只查前 419 万个。补录后会复用已完整列出的候选。切至后台会尝试暂停，重新打开后可从最近保存的分段继续。</p>'+note+'<div id="actions"><button class="primary cta" onclick="solve(true)">'+(cursor?'继续全量搜索':'全量反解')+'</button><div class="grid two" style="margin-top:8px"><button class="secondary" style="margin-top:0" onclick="go(0)">编辑观测记录</button><button class="secondary" style="margin-top:0" onclick="setup()">核对成长率</button></div><details id="advancedSearch"><summary>高级选项</summary><label>计算模式<select id="threads">'+threadChoices.map(([v,label])=>'<option value="'+v+'" '+(curThreads===v?'selected':'')+'>'+label+'</option>').join('')+'</select></label><button class="secondary cta" onclick="solve(false)">快速试探</button></details></div><div id="wait" hidden><div class="bar"><div id="bar"></div></div><div class="line"><b id="pct">正在准备…</b><button class="text" onclick="rpc(\'cancel\')">暂停并保存</button></div></div></div>'+
 guideMarkup()+
 (h?'<div class="card"><span class="badge">'+(h.complete?'全量结果':'局部结果 · 不代表唯一')+'</span><h2 style="margin-top:9px">'+h.total+' 个候选</h2><p class="hint">'+(h.total>1?'建议补录，最多显示前 16 个。':h.total?'左侧为起始种子，右侧为观测结束后的种子。':h.complete?'请核对属性、保底、考试与成长率。':'请继续全量搜索。')+'</p>'+h.samples.map((x,i)=>'<div class="row"><div class="grow">'+x.start+' → '+x.current+'</div><button class="text" onclick="choosePosition('+i+')">'+(h.complete&&h.total===1?'采用':'试算')+'</button></div>').join('')+(h.total===0?'<div class="grid two" style="margin-top:10px"><button class="secondary" style="margin-top:0" onclick="go(0)">去修改观测</button><button class="secondary" style="margin-top:0" onclick="setup()">核对成长率与保底</button></div>':'')+'</div>':'')+
 '<div class="card"><h2>已有当前种子</h2><small>手动录入将创建独立试算档。</small><p class="hint">输入对应 Lv.'+lv()+' 的种子值，允许 0 至 2147483647。</p><input type="number" inputmode="numeric" aria-label="当前种子" id="given" value="'+(s.seed??'')+'" placeholder="当前种子"><button class="cta secondary" onclick="manual()">载入并规划</button></div>'
}
let estimate;
function startEstimate(){estimate=null}
function progress(p){
 if(!busy||!el('bar'))return;
 const now=performance.now();
 if(!estimate||p<estimate.p)estimate={now,p};
 const elapsed=(now-estimate.now)/1000;
 const eta=Math.ceil(elapsed*(100-p)/(p-estimate.p));
 el('bar').style.width=p+'%';
 el('pct').textContent='已扫描 '+p.toFixed(1)+'%'+(p>estimate.p&&p<100&&elapsed>=0.7?' · 约剩 '+(eta>=60?Math.ceil(eta/60)+' 分钟':eta+' 秒'):'')
}
async function solve(full){
 if(busy)return;
 if(!s.rows.length)return toast('请先录入升级记录');
 if(s.seed!=null)return toast('请在记录页返回观测模式后再搜索');
 if(issues().length)return toast('请先核对标出的记录');
 startEstimate();s.threads=+el('threads').value;
 busy=true;el('actions').hidden=true;el('wait').hidden=false;
 try{
   await save();
   const result=await rpc('search',{full,...observations(),threads:s.threads});
   if(result.scanned>0){s.solved=result;await save()}
   if(!result.complete&&(full||result.scanned<4194304))toast('搜索已暂停，已保存完整分段')
 }
 finally{busy=false;render()}
}
function manual(){let v=el('given').value;if(!/^\d+$/.test(v)||+v>2147483647)return toast('请输入有效的当前种子');adopt(+v,false,s.position||'end')}

