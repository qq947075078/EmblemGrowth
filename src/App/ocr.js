'use strict';
// P11: 100% offline screenshot recognition & confirmation-first batch entry.
// Never fills low-confidence cells from RNG predictions; never mutates archive until confirmed.
let ocrBatchState=null,lastOcrUndo=null;

// Layout presets for level-up stat gain boxes [x, y, w, h] in 0..1 coordinates (order: HP,力量,魔力,速度,技巧,防守,魔防,幸运,魅力).
const ocrPresets=[
 {name:'NS2 实机 16:9 升级结算',mode:'ns2-gold',
  // Tight glyph boxes isolating "+1"/"+"2" (excluding the right-side ▲ arrow); cropPad widens preview thumbnail.
  cropW:0.036,
  boxes:[
   [0.779,0.379,0.022,0.030],[0.779,0.422,0.022,0.030],[0.779,0.466,0.022,0.030],[0.779,0.510,0.022,0.030],[0.779,0.554,0.022,0.030],
   [0.946,0.422,0.022,0.030],[0.946,0.466,0.022,0.030],[0.946,0.510,0.022,0.030],[0.946,0.554,0.022,0.030]
  ]},
 {name:'合成 3×3 九宫格（测试）',mode:'bright',boxes:[
  [0.14,0.28,0.20,0.14],[0.40,0.28,0.20,0.14],[0.66,0.28,0.20,0.14],
  [0.14,0.48,0.20,0.14],[0.40,0.48,0.20,0.14],[0.66,0.48,0.20,0.14],
  [0.14,0.68,0.20,0.14],[0.40,0.68,0.20,0.14],[0.66,0.68,0.20,0.14]
 ]},
 {name:'居中紧凑面板',mode:'bright',boxes:[
  [0.20,0.22,0.18,0.16],[0.41,0.22,0.18,0.16],[0.62,0.22,0.18,0.16],
  [0.20,0.44,0.18,0.16],[0.41,0.44,0.18,0.16],[0.62,0.44,0.18,0.16],
  [0.20,0.66,0.18,0.16],[0.41,0.66,0.18,0.16],[0.62,0.66,0.18,0.16]
 ]}
];

function openOcrImporter(){
 const preset=ocrBatchState?.preset||0;
 openP9Modal('本地截图识别与批量录入',
  '<p class="hint">完全离线在本地解析升级截图。未识别或低置信度项标为「未知 ?」，绝不用预测值填充。确认前不会写入档案、推进种子或扣除证书。</p>'+
  '<label>画面布局预设<select id="ocrPreset" onchange="if(ocrBatchState)ocrBatchState.preset=+this.value">'+ocrPresets.map((p,i)=>'<option value="'+i+'" '+(i===preset?'selected':'')+'>'+txt(p.name)+'</option>').join('')+'</select></label>'+
  '<div class="grid two" style="margin-top:10px"><button class="primary" id="ocrPickBtn" onclick="pickOcrScreenshots()">选择本地截图</button><button class="secondary" onclick="closeP9Modal()">取消</button></div>'+
  '<div id="ocrPreview" style="margin-top:12px"></div>');
 if(ocrBatchState?.report)renderOcrPreview()
}

async function pickOcrScreenshots(){
 const btn=el('ocrPickBtn');
 if(btn)btn.disabled=true;
 try{
  let images=null;
  try{images=await rpc('pickImages')}
  catch{
   // Desktop browser fallback: native file input
   images=await pickLocalFilesFallback()
  }
  if(!images||!images.length)return;
  await processOcrImages(images,+(el('ocrPreset')?.value||0))
 }catch(e){toast(e.message||'读取截图失败')}
 finally{if(btn)btn.disabled=false}
}

function pickLocalFilesFallback(){
 return new Promise(resolve=>{
  const inp=el('ocrFileInput');
  inp.value='';
  inp.onchange=async()=>{
   const files=[...(inp.files||[])].slice(0,20);
   if(!files.length)return resolve(null);
   const out=[];
   for(const f of files){
    const dataUrl=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('读取文件失败'));r.readAsDataURL(f)});
    out.push({name:f.name,mime:f.type||'image/png',dataUrl})
   }
   resolve(out)
  };
  inp.click()
 })
}

function decodeImage(dataUrl){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(Error('无法解码截图'));
  img.src=dataUrl
 })
}

// Extract monochrome foreground masks & local crop previews for the 9 stat boxes on an offscreen canvas.
function extractFrameFeatures(img,name,presetIdx,metaHint={}){
 const preset=ocrPresets[presetIdx]||ocrPresets[0];
 const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;
 const ctx=cv.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(img,0,0,w,h);
 const cells=[],crops=[];
 const cellW=36,cellH=24;
 const sub=document.createElement('canvas');sub.width=cellW;sub.height=cellH;
 const sctx=sub.getContext('2d',{willReadFrequently:true});
 const cropCv=document.createElement('canvas');cropCv.width=72;cropCv.height=40;
 const cctx=cropCv.getContext('2d');
 for(const [rx,ry,rw,rh] of preset.boxes){
  const bx=Math.floor(rx*w),by=Math.floor(ry*h),bw=Math.max(4,Math.floor(rw*w)),bh=Math.max(4,Math.floor(rh*h));
  const cw=preset.cropW?Math.max(bw,Math.floor(preset.cropW*w)):bw;
  sctx.clearRect(0,0,cellW,cellH);
  sctx.drawImage(cv,bx,by,bw,bh,0,0,cellW,cellH);
  const px=sctx.getImageData(0,0,cellW,cellH).data;
  const mask=[];
  let bright=0;
  const ns2=preset.mode==='ns2-gold';
  for(let i=0;i<cellW*cellH;i++){
   const r=px[i*4],g=px[i*4+1],b=px[i*4+2];
   const lum=0.299*r+0.587*g+0.114*b;
   const hi=ns2?(r>175&&g>150&&b<145&&r-b>55):(lum>170||(g>150&&g-r>35)||(r>190&&g>165&&b<130));
   mask.push(hi?1:0);
   if(hi)bright++
  }
  cells.push({width:cellW,height:cellH,mask,highlightRatio:bright/(cellW*cellH),box:[bx,by,bx+bw,by+bh]});
  cctx.clearRect(0,0,72,40);
  cctx.drawImage(cv,bx,by,cw,bh,0,0,72,40);
  crops.push(cropCv.toDataURL('image/png'))
 }
 // Parse optional level/unit hints from filename conventions like "U004-Lv14-01.png"
 let levelBefore=metaHint.levelBefore??null,levelConfidence=metaHint.levelConfidence??0;
 const lvMatch=String(name).match(/lv[._-]?(\d{1,2})/i);
 if(levelBefore==null&&lvMatch){levelBefore=+lvMatch[1];levelConfidence=85}
 let unitHint=metaHint.unitHint??null,unitConfidence=metaHint.unitConfidence??0;
 const uMatch=String(name).match(/(U\d{3})/i);
 if(unitHint==null&&uMatch){unitHint=uMatch[1].toUpperCase();unitConfidence=90}
 return {
  raw:{
   id:uid('ocr'),fileName:name,imageWidth:w,imageHeight:h,
   unitHint,unitConfidence,levelBefore,levelConfidence,
   gainCells:cells,panel:metaHint.panel||null,panelConfidences:metaHint.panelConfidences||null
  },
  crops
 }
}

async function processOcrImages(images,presetIdx=0){
 const box=el('ocrPreview');
 if(box)box.innerHTML='<p class="hint">正在离线识别 '+images.length+' 张截图…</p>';
 const rawFrames=[],cropMap={};
 for(const item of images){
  const img=await decodeImage(item.dataUrl);
  const {raw,crops}=extractFrameFeatures(img,item.name||'screenshot.png',presetIdx,item.hint||{});
  rawFrames.push(raw);
  cropMap[raw.id]=crops
 }
 const targetKey=catalog.units[s.unit].portrait;
 const report=await rpc('ocrBatch',{
  targetUnitKey:targetKey,baseLevel:lv(),combinedRates:current(s).rates,floor:liveFloor(),
  frames:rawFrames,confidenceThreshold:70
 });
 ocrBatchState={
  preset:presetIdx,
  profileId:s.id,
  report,
  cropMap,
  edits:report.frames.map(f=>({
   id:f.id,
   selected:f.selectedByDefault,
   gains:f.gains.slice()
  }))
 };
 renderOcrPreview()
}

function toggleOcrSelect(idx,checked){
 if(!ocrBatchState)return;
 ocrBatchState.edits[idx].selected=!!checked;
 renderOcrPreview()
}
function cycleOcrGain(frameIdx,statIdx){
 if(!ocrBatchState)return;
 const g=ocrBatchState.edits[frameIdx].gains;
 g[statIdx]=g[statIdx]===2?-1:g[statIdx]+1;
 renderOcrPreview()
}

function renderOcrPreview(){
 const box=el('ocrPreview');if(!box||!ocrBatchState)return;
 const {report,edits,cropMap}=ocrBatchState;
 const selectedCount=edits.filter(e=>e.selected).length;
 const warnHtml=report.batchWarnings.length?'<div class="note">'+report.batchWarnings.map(txt).join('<br>')+'</div>':'';
 const cards=report.frames.map((f,idx)=>{
  const ed=edits[idx];
  const crops=cropMap[f.id]||[];
  const tags=(f.duplicate?'<span class="badge">重复</span>':'')+(f.mixedUnit?'<span class="badge">疑似混入他角色</span>':'')+(f.hasLowConfidence?'<span class="badge">含未知/低置信</span>':'');
  return '<div class="ocrCard"><div class="line"><label class="check7" style="margin:0"><input type="checkbox" data-ocr-sel="'+idx+'" '+(ed.selected?'checked':'')+' onchange="toggleOcrSelect('+idx+',this.checked)"><b>'+txt(f.fileName)+'</b></label><div>'+tags+'</div></div>'+
   '<small>'+(f.levelBefore!=null?'Lv.'+f.levelBefore+' → '+(f.levelBefore+1):'未识别等级')+(f.unitKey?' · '+f.unitKey:'')+' · '+f.imageWidth+'×'+f.imageHeight+'</small>'+
   (f.warnings.length?'<small style="color:var(--brass)">'+f.warnings.map(txt).join('；')+'</small>':'')+
   '<div class="grid gains ocrGrid">'+names.map((n,i)=>{
    const v=ed.gains[i],c=f.gainConfidences[i];
    const cls=v===1?'on':v===2?'double':v<0?'unknown':'';
    return '<button type="button" class="'+cls+'" data-ocr-cell="'+idx+'-'+i+'" onclick="cycleOcrGain('+idx+','+i+')">'+
     (crops[i]?'<img class="ocrCrop" alt="" src="'+crops[i]+'">':'')+
     n+'<small>'+c+'%</small><strong>'+(v<0?'?':v?'+'+v:'–')+'</strong></button>'
   }).join('')+'</div></div>'
 }).join('');
 const canDirect=s.seed==null&&!s.done.length;
 box.innerHTML=warnHtml+cards+
  '<p class="hint">已勾选 '+selectedCount+' / '+report.frames.length+' 条记录。点按格子可逐项修正 +1 / +2 / ? / 未涨。合计成长率沿用当前档案设置，不重复叠加职业加成。</p>'+
  '<div class="grid two">'+
   (canDirect?'<button class="primary" id="ocrCommitDirect" '+(selectedCount?'':'disabled')+' onclick="commitOcrBatch(false)">确认写入当前档案</button>':'<button class="primary" disabled>当前已定种，请导入试算</button>')+
   '<button class="secondary" id="ocrCommitTrial" '+(selectedCount?'':'disabled')+' onclick="commitOcrBatch(true)">导入为独立试算档</button>'+
  '</div>'
}

async function commitOcrBatch(asTrial){
 if(!ocrBatchState||savingAction)return;
 const {edits,profileId}=ocrBatchState;
 if(profileId!==s.id)return toast('当前档案已切换，请重新核对');
 const rowsToAdd=edits.filter(e=>e.selected).map(e=>e.gains.slice());
 if(!rowsToAdd.length)return toast('请至少勾选一条升级记录');
 if(!asTrial&&(s.seed!=null||s.done.length))return toast('当前档案已有种子或进度，请选择导入为独立试算档');
 const maxAllowed=99-s.base-(asTrial?0:s.rows.length);
 if(rowsToAdd.length>maxAllowed)return toast('导入条数超出 99 级上限（最多还可录 '+maxAllowed+' 级）');
 closeP9Modal();
 const prevRowCount=s.rows.length;
 const ok=await commitArchive(cand=>{
  const idx=cand.files.findIndex(f=>f.id===profileId);
  if(idx<0)return false;
  const br=cand.branches.find(b=>b.id===cand.files[idx].branchId);
  if(asTrial){
   const copy=clone(cand.files[idx]);
   copy.id=uid('p');copy.trial=true;copy.demo=false;
   copy.nick=('截图 · '+who(copy)).slice(0,18);
   copy.seed=null;copy.solved=null;copy.goal=null;copy.done=[];copy.verified=false;copy.origin=null;copy.position='end';
   copy.rows=rowsToAdd.map(r=>r.slice());
   if(isSharedActive(cand.files[idx])){
    copy.limits=effectiveLimits(cand.files[idx]);
    if(copy.kit)copy.kit={...copy.kit,elephant:effectiveElephant(cand.files[idx])}
   }
   cand.files.push(copy);cand.activeProfileId=copy.id;cand.index=cand.files.length-1
  }else{
   const cur=cand.files[idx];
   cur.rows.push(...rowsToAdd.map(r=>r.slice()));
   cur.demo=false;cur.solved=null;
   appendCheckpoint(cand,br,cur.id,who(cur)+' · 截图批导 '+rowsToAdd.length+' 条',false)
  }
 },asTrial?'截图导入试算档前':'截图批量录入前',{stay:true});
 if(ok){
  if(!asTrial)lastOcrUndo={profileId:s.id,prevRowCount,added:rowsToAdd.length};
  ocrBatchState=null;
  go(0);
  toast(asTrial?'已导入独立试算档（'+rowsToAdd.length+' 条）':'已写入 '+rowsToAdd.length+' 条升级记录')
 }
}

async function undoLastOcrBatch(){
 if(!lastOcrUndo||lastOcrUndo.profileId!==s.id||s.seed!=null||s.rows.length<lastOcrUndo.added)return;
 const {prevRowCount,added}=lastOcrUndo;
 const ok=await commitArchive(cand=>{
  const cur=cand.files[cand.index];
  cur.rows=cur.rows.slice(0,prevRowCount);
  cur.solved=null
 },'撤回截图批导前',{go:0});
 if(ok){lastOcrUndo=null;toast('已撤回整批 '+added+' 条截图录入')}
}
