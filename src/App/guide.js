'use strict';
function issues(){
 const result=[];
 const minimum=Math.min(s.floor,s.rates.filter(n=>n>0).length);
 s.rows.forEach((row,i)=>{
  let possible=0;
  row.forEach((g,k)=>{
   const rate=s.rates[k],lo=Math.floor(rate/100),hi=Math.ceil(rate/100);
   if(g>0||g===-1&&hi>0)possible++;
   if(g!==-1&&(g<lo||g>hi))result.push([i,names[k]+'记为 +'+g+'，'+rate+'% 成长应为 +'+lo+(hi!==lo?' 或 +'+hi:'')])
  });
  if(possible<minimum)result.push([i,'未满足 '+minimum+' 项保底，请核对篇章、漏记或封顶'])
 });
 return result
}
function guideMarkup(){
 if(!s.rows.length||s.seed!=null)return '';
 const errors=issues();
 const rows=errors.map(([i,reason])=>'<div class="row"><div class="grow">第 '+(i+1)+' 次 · '+reason+'</div><button class="text" onclick="edit('+i+')">核对</button></div>').join('');
 if(errors.length)return '<section class="card"><h3>发现 '+errors.length+' 处矛盾</h3>'+rows+'</section>';
 const h=s.solved;
 if(!h?.complete)return '';
 if(h.total>16)return '<p class="note">候选超过 16 个，请补录完整一级。仅凭显示的样本无法可靠区分。</p>';
 if(h.total>1&&lv()<99)return '<section class="card" id="suggestion"><h3>下一次重点观察</h3></section>';
 if(h.total===0&&s.rows.length>=2)return '<section class="card"><h3>检查错录</h3><p class="hint">逐个起点检查一项录错、速度与技巧互换或中间漏考一次。耗时可能超过全量反解，可随时停止。</p><button class="secondary cta" id="diagnose" onclick="diagnose()">开始检查</button><div id="diagnostic"></div></section>';
 return ''
}
async function suggest(){
 const box=el('suggestion'),h=s.solved;
 if(!box||!h)return;
 const r=await rpc('suggest',{...observations(),seeds:h.samples.map(v=>v.current)});
 if(box!==el('suggestion')||h!==s.solved)return;
 if(r.groups===1){box.insertAdjacentHTML('beforeend','<p class="hint">候选的下一级涨点完全相同，请继续记录连续升级。</p>');return}
 box.insertAdjacentHTML('beforeend','<div class="note">'+r.stats.map(i=>names[i]).join('、')+'</div><p class="hint">保持当前条件，下一次可将 '+h.total+' 个候选分成 '+r.groups+' 组。看不清的项目请记为未知。</p><button class="secondary cta" id="hintRecord">去补录</button>');
 el('hintRecord').onclick=()=>{discard();ob=names.map((_,i)=>r.stats.includes(i)?0:-1);go(0)}
}
async function diagnose(){
 if(busy)return;
 const previous=s,button=el('diagnose'),out=el('diagnostic');
 startEstimate();busy=true;button.disabled=true;el('bar').style.width='0';el('actions').hidden=true;el('wait').hidden=false;
 el('pct').textContent='正在检查记录…';el('wait').querySelector('button').textContent='停止检查';
 try{
  const rows=await rpc('diagnose',{...observations(),threads:s.threads??0});
  if(previous!==s||!out.isConnected)return;
  out.innerHTML='<p class="hint">以下仅为可能原因，不会自动改档。若中途考试、换职或封顶，请换用连续且条件不变的记录。</p>'+
   (rows.map(x=>{
    const label=x.kind==='exam'?'本次前可能漏过一次考试，核对相邻记录':x.kind==='swap'?'核对速度和技巧是否填反':'核对'+names[x.stat]+'是否为 '+(x.gain?'+'+x.gain:'未涨');
    return '<div class="row"><div class="grow">第 '+(x.row+1)+' 次 · '+label+'<small>'+x.count+' 个匹配起点</small></div><button class="text" onclick="edit('+x.row+')">核对</button></div>'
   }).join('')||'未找到单处解释，请重新核对职业、坐骑、技能和篇章。')
 }catch(err){out.textContent=err.message}
 finally{
  busy=false;button.disabled=false;el('actions').hidden=false;el('wait').hidden=true;el('wait').querySelector('button').textContent='暂停并保存'
 }
}
let justAdoptedSeed=null;
function choosePosition(index){
 if(busy)return toast('请先停止计算');
 const result=s.solved,hit=result.samples[index];
 const modal=el('positionPicker');
 const full=result.complete&&result.total===1;
 el('positionNote').textContent=(full?'已找到唯一候选。':'候选尚未确认，将新建独立试算档。')+' 请选择游戏现在停留的位置，原始观测会保留。';
 for(const [pos,lvNow,value] of [['start',s.base,hit.start],['end',s.base+s.rows.length,hit.current]]){
  const btn=el('position-'+pos);
  btn.querySelector('small').textContent='Lv. '+lvNow+'　·　种子 '+value;
  btn.onclick=()=>{
   modal.close();
   if(result===s.solved)adopt(value,full,pos,result.complete?'multiple':'partial')
  }
 }
 const wsBtn=el('position-end-ws');
 if(wsBtn){
  wsBtn.hidden=!full||s.base+s.rows.length>=99;
  wsBtn.querySelector('small').textContent='Lv. '+(s.base+s.rows.length)+'　·　一键进入向导与雷达图';
  wsBtn.onclick=()=>{
   modal.close();
   if(result===s.solved)adopt(hit.current,full,'end','unique',12)
  };
 }
 modal.showModal()
}
function adopt(value,verified,position,origin='manual',destTab=2){
 if(busy)return toast('请先停止计算');
 if(s.done.length)return toast('请先撤回执行步骤或新建档案');
 ensureArchiveV2();
 const branch=!verified||s.seed!=null;
 if(branch){
   const trial=clone(s);
   trial.id=uid('p');
   trial.trial=true;
   if(isSharedActive(s)){
    trial.limits=effectiveLimits(s);
    if(trial.kit)trial.kit={...trial.kit,elephant:effectiveElephant(s)}
   }
   trial.nick=((verified?'副本 · ':'试算 · ')+who(s)).slice(0,18);
   archive.files.push(trial);archive.index=archive.files.length-1;archive.activeProfileId=trial.id;s=trial;
 }
 s.goal=null;s.origin=verified?'unique':origin;s.position=position;s.seed=value;s.verified=verified;delete s.matchStreak;
 if(s.baseStats&&!s.limits?.stats&&typeof computePanelFromBase==='function'){
  const synced=computePanelFromBase(s,position);
  if(synced)s.limits={...(s.limits||{stock:null,tier:0}),stats:synced,caps:s.limits?.caps||Array(9).fill(99),minimums:s.limits?.minimums||zero()}
 }
 if(verified&&!branch&&currentBranch().kind==='official')appendCheckpoint(archive,currentBranch(),s.id,who(s)+' · 采用种子 '+value,true);
 justAdoptedSeed=verified?s.id:null;
 discard();rememberUnit();save(branch?'创建独立档案前':'采用种子前');go(destTab)
}
