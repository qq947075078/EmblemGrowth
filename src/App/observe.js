'use strict';
function reset(){s.goal=null;s.origin=null;s.position="end";s.verified=false;delete s.matchStreak;s.limits=s.limits?.stock?{...s.limits,stats:null,caps:null,minimums:zero()}:null;s.current=null;s.spare=null;s.swaps=0;s.solved=null;s.seed=null;s.done=[];planned=null}
function summary(){return s.rows.map((r,i)=>'<div class="row"><b>'+ (s.base+i)+' → '+(s.base+i+1)+'</b><div class="grow">'+fmt(r)+'</div><button class="text" aria-label="编辑第 '+(i+1)+' 次观测" onclick="edit('+i+')">编辑</button></div>').reverse().join('')}

function record(){
 let level=editing<0?lv():s.base+editing;
 const baseBar='<div class="row" style="padding:8px 0 10px;margin-bottom:8px;border-bottom:1px solid var(--line)"><div class="grow"><b>反解起始状态 · Lv.'+s.base+'</b><small>'+(s.baseStats?names.map((n,i)=>n+' '+s.baseStats[i]).join(' · '):'未录起始属性（可选，录入后采用种子可直接看凹点最终面板）')+'</small></div><div style="display:flex;gap:6px;flex:none"><button class="text" id="openStatusOcrBtn" onclick="openStatusPanelOcr()">截图识面板</button><button class="text" id="editBaseStatsBtn" onclick="setup(false,\'baseStats\')">'+(s.baseStats?'修改面板':'填起始属性')+'</button></div></div>';
 return '<div class="card"><div class="line"><h2>升级记录</h2><button class="text" onclick="setup()">角色与成长率 ›</button></div>'+baseBar+
 (s.demo&&s.seed==null&&s.rows.length===6?'<div class="note">已载入 6 级示例，可直接反解。<button class="text" onclick="create()">建立我的档案</button></div>':'')+
 (s.done.length||s.seed!=null?'<p class="hint">' + (s.position==='start'?'从观测前读档，原始记录仅供核对。':'已保留观测升级。')+' 前往推演查看原始加点或前往规划逐步确认。</p><div class="grid two"><button class="primary" onclick="go(9)">原始推演表</button><button class="secondary" onclick="go(2)">查看下一步</button></div><button class="text" onclick="reopen()">返回观测模式</button>':
 level>=99?'已达到 99 级。':
 '<div class="line"><h3>Lv. '+level+'　→　'+(level+1)+'</h3><button class="text" onclick="ob=zero();render()">清空本次</button></div><p class="hint">点按切换 +1、+2、未知和未涨。长按可直接标记未知。</p><div class="grid gains">'+names.map((v,i)=>'<button oncontextmenu="event.preventDefault();this.dataset.long=Date.now();mark('+i+',true)" onclick="if(!this.dataset.long||Date.now()-this.dataset.long>450)mark('+i+')"  class="'+(ob[i]===1?'on':ob[i]===2?'double':ob[i]<0?'unknown':'')+'">'+v+'<small>'+s.rates[i]+'%</small><strong>'+(ob[i]<0?'?':ob[i]?'+'+ob[i]:'–')+'</strong></button>').join('')+'</div><button class="primary cta" onclick="append()">'+(editing<0?'记录本次升级':'保存修改')+'　·　<span id="recordTotal">'+ob.filter(x=>x>0).length+'</span> 项 · +<span id="recordPoints">'+total(ob.filter(x=>x>0))+'</span> 点</button>'+(editing>=0?'<button class="text" onclick="discard();render()">放弃修改</button>':''))+
 '</div><div class="card"><div class="line"><h2>连续观测</h2><span class="badge">'+s.rows.length+' 次</span></div><button id="exportHistoryText" class="text" onclick="exportReport(false,this)">导出本档记录与规划 · TXT</button><p class="hint">建议 5–6 次。保持职业、坐骑与成长率不变，期间不考试，九项均未封顶。</p><div class="grid two"><button class="secondary" style="margin-top:0" onclick="go(1)">前往种子反解　→</button><button class="secondary" id="openOcrBtn" style="margin-top:0" onclick="openOcrImporter()">截图批量录入</button></div>'+summary()+(s.rows.length?'<button class="text" onclick="undoRow()">撤回最后一次</button>':'')+(canUndoOcr()?'<button class="text" id="undoOcrBatch" onclick="undoLastOcrBatch()">撤回上次截图批导（'+lastOcrUndo.added+' 条）</button>':'')+'</div>'
}
function reopen(){ask('重新观测','将清除当前种子和执行进度，保留原始升级记录。',()=>{reset();discard();save("重新观测前");render()})}
function discard(){ob=zero();editing=-1}
function edit(i){if(busy)return toast('请先停止计算');if(s.seed!=null)return toast('请先返回观测模式');editing=i;ob=s.rows[i].slice();go(0)}
function mark(i,unknown=false){
 ob[i]=unknown?-1:ob[i]===2?-1:ob[i]+1;
 const b=el('app').querySelectorAll('.gains button')[i];
 b.className=ob[i]===1?'on':ob[i]===2?'double':ob[i]<0?'unknown':'';
 b.querySelector('strong').textContent=ob[i]<0?'?':ob[i]?'+'+ob[i]:'–';
 el('recordTotal').textContent=ob.filter(x=>x>0).length;
 el('recordPoints').textContent=total(ob.filter(x=>x>0))
}
function append(){
 if(editing<0)s.rows.push([...ob]);else s.rows[editing]=[...ob];
 s.demo=false;discard();reset();save("录入观测前");render();toast('已记录 · 共 '+s.rows.length+' 次')
}
function undoRow(){if(s.seed!=null)return toast('请先返回观测模式');ask('撤回升级','将移除最后一条观测记录。',()=>{s.rows.pop();s.demo=false;discard();reset();save();render()})}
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

