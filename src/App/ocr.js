'use strict';
// P11 + NS2 Level/Panel OCR: 100% offline screenshot recognition & confirmation-first batch entry.
// Never fills low-confidence cells from RNG predictions; never mutates archive until confirmed.
let ocrBatchState=null,lastOcrUndo=null;

// Layout presets for level-up stat gain boxes [x, y, w, h] in 0..1 coordinates (order: HP,力量,魔力,速度,技巧,防守,魔防,幸运,魅力).
const ocrPresets=[
 {name:'NS2 实机 16:9 升级结算',mode:'ns2-gold',
  cropW:0.036,
  levelBox:[0.195,0.275,0.077,0.095],
  panelBoxes:[
   [0.730,0.379,0.036,0.030],[0.730,0.422,0.036,0.030],[0.730,0.466,0.036,0.030],[0.730,0.510,0.036,0.030],[0.730,0.554,0.036,0.030],
   [0.896,0.422,0.036,0.030],[0.896,0.466,0.036,0.030],[0.896,0.510,0.036,0.030],[0.896,0.554,0.036,0.030]
  ],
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

// Calibrated 8x12 serif digit templates for NS2 right-panel stat numbers (0-9) and deskewed LEVEL UP digits (0-9).
const ns2PanelTemplates=[
 ['0',['..####..','.##..##.','##....##','##....##','##....##','##....##','##....##','##....##','##....##','##....##','.##..##.','...##...']],
 ['1',['....#...','#####...','...##...','...##...','...##...','...##...','...##...','...##...','...##...','...##...','..####..','########']],
 ['2',['.#####..','.#...##.','###...##','###...##','.....##.','.....##.','....##..','...##...','..##...#','.##...##','.#....#.','#######.']],
 ['3',['..###...','.##..##.','##...##.','.#...##.','....###.','..####..','...####.','......##','##....##','##....##','##...##.','..###...']],
 ['4',['.....#..','....##..','...###..','...###..','..#.##..','.##.##..','.#..##..','##..##..','########','....##..','....##..','...####.']],
 ['5',['.######.','.######.','.#......','.#..#...','.#####..','.#...##.','......##','......##','.#....##','##....##','.##.###.','..###...']],
 ['6',['..#####.','.##..##.','.#...##.','##......','##..#...','####.##.','##....##','##....##','##....##','.#....##','.##..##.','...###..']],
 ['7',['.#######','########','#.....#.','.....#..','.....#..','...###..','...##...','..###...','..###...','..###...','..###...','..##....']],
 ['8',['..###...','.##..##.','##...##.','##...##.','.###.##.','..####..','.#####..','##...##.','#.....##','##....#.','###..##.','..###...']],
 ['9',['..####..','.##..##.','##...##.','##....##','##....##','##...###','.#######','......##','......#.','.##..##.','.##.##..','..###...']]
];
const ns2LevelTemplates=[
 ...ns2PanelTemplates,
 ['0',['...####.','..##..##','.##....#','.##...##','.##...##','.##...##','##....#.','##...##.','##...##.','##..##..','.##.##..','..###...']],
 ['1',['..######','...#####','...#####','...####.','...####.','...####.','..#####.','..#####.','..####..','..###...','.###....','##......']],
 ['2',['.####...','.#..##..','#....##.','.....##.','.....##.','....###.','....##..','...###..','...##...','..##....','.##....#','########']],
 ['3',['.####...','.....##.','.....##.','....###.','..####..','....###.','.....###','.....###','.....###','....###.','...###..','.##.....']],
 ['4',['....###.','...####.','..#.###.','..#.###.','.#..###.','....###.','########','....##..','....##..','....#...','...##...','...#....']],
 ['5',['.######.','###.....','###.....','###.....','######..','....###.','.....###','.....###','.....##.','....###.','...##...','.##.....']],
 ['6',['....#...','...#....','..##....','.##.....','.##.....','######..','###..###','###...##','##....##','##...###','.##..##.','..####..']],
 ['7',['########','.#...##.','.#...###','.#...##.','.....##.','.....##.','.....##.','.....##.','.....##.','.....#..','....#...','........']],
 ['8',['...####.','..##..##','.##...##','.##..##.','..#####.','..#####.','.###..##','##....##','##...##.','##...##.','.##.##..','..###...']],
 ['9',['...####.','..##..##','.##...##','.##...##','.##..###','..######','.....##.','....##..','...##...','..##....','.##.....','.#......']]
];

function matchDigit8x12(rows,templates){
 const bestByDigit={};
 for(const [ch,tpl] of templates){
  let inter=0,a=0,b=0;
  for(let y=0;y<12;y++){
   const r1=rows[y],r2=tpl[y];
   for(let x=0;x<8;x++){
    const p1=r1[x]==='#',p2=r2[x]==='#';
    if(p1)a++;
    if(p2)b++;
    if(p1&&p2)inter++
   }
  }
  const dice=(a+b)>0?(2*inter)/(a+b):0;
  if(bestByDigit[ch]==null||dice>bestByDigit[ch])bestByDigit[ch]=dice
 }
 let bestCh='?',best=-1,second=-1;
 for(const [ch,sc] of Object.entries(bestByDigit)){
  if(sc>best){second=best;best=sc;bestCh=ch}
  else if(sc>second){second=sc}
 }
 const margin=Math.max(0,best-Math.max(0,second));
 const conf=Math.round(Math.max(0,Math.min(100,best*78+margin*120)));
 return {ch:bestCh,score:best,conf}
}

function sampleSegment8x12(grid,h,sx0,sx1){
 let sy0=h,sy1=-1;
 for(let y=0;y<h;y++)for(let x=sx0;x<=sx1;x++)if(grid[y][x]){if(y<sy0)sy0=y;if(y>sy1)sy1=y}
 if(sy1<sy0)return null;
 const gw=sx1-sx0+1,gh=sy1-sy0+1;
 const rows=[];
 for(let ry=0;ry<12;ry++){
  let line='';
  const py=sy0+Math.min(gh-1,Math.floor((ry+0.5)*gh/12));
  for(let rx=0;rx<8;rx++){
   const px=sx0+Math.min(gw-1,Math.floor((rx+0.5)*gw/8));
   line+=grid[py][px]?'#':'.'
  }
  rows.push(line)
 }
 return {gw,gh,rows}
}

function recognizeNs2Level(ctx,w,h,box){
 const x0=Math.floor(box[0]*w),y0=Math.floor(box[1]*h);
 const bw=Math.max(8,Math.floor(box[2]*w)),bh=Math.max(8,Math.floor(box[3]*h));
 const d=ctx.getImageData(x0,y0,bw,bh).data;
 const grid=Array.from({length:bh},()=>new Uint8Array(bw));
 const col=new Int32Array(bw);
 for(let y=0;y<bh;y++){
  const shift=Math.round(0.22*(y-bh/2));
  for(let x=0;x<bw;x++){
   const k=(y*bw+x)*4;
   const r=d[k],g=d[k+1],b=d[k+2];
   if(r>218&&g>202&&b>132){
    const nx=x+shift;
    if(nx>=0&&nx<bw){grid[y][nx]=1;col[nx]++}
   }
  }
 }
 const minCol=Math.max(2,Math.floor(bh*0.03));
 const minW=Math.max(5,Math.floor(bw*0.065));
 const segs=[];let inS=false,st=0;
 for(let x=0;x<bw;x++){
  if(col[x]>=minCol&&!inS){inS=true;st=x}
  else if(col[x]<minCol&&inS){inS=false;if(x-st>=minW)segs.push([st,x-1])}
 }
 if(inS&&bw-st>=minW)segs.push([st,bw-1]);
 if(!segs.length||segs.length>2)return {levelBefore:null,levelConfidence:0};
 let text='',minConf=100;
 for(const [sx0,sx1] of segs){
  const g=sampleSegment8x12(grid,bh,sx0,sx1);
  if(!g||g.gh<bh*0.25)return {levelBefore:null,levelConfidence:0};
  const m=matchDigit8x12(g.rows,ns2LevelTemplates);
  if(m.score<0.45)return {levelBefore:null,levelConfidence:0};
  text+=m.ch;
  if(m.conf<minConf)minConf=m.conf
 }
 const lvAfter=+text;
 if(!Number.isInteger(lvAfter)||lvAfter<2||lvAfter>99)return {levelBefore:null,levelConfidence:0};
 return {levelBefore:lvAfter-1,levelConfidence:minConf}
}

function recognizeNs2Panel(ctx,w,h,panelBoxes){
 const panel=[],confs=[];
 for(const [rx,ry,rw,rh] of panelBoxes){
  const x0=Math.floor(rx*w),y0=Math.floor(ry*h);
  const bw=Math.max(6,Math.floor(rw*w)),bh=Math.max(6,Math.floor(rh*h));
  const d=ctx.getImageData(x0,y0,bw,bh).data;
  const grid=Array.from({length:bh},()=>new Uint8Array(bw));
  const col=new Int32Array(bw);
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){
   const k=(y*bw+x)*4;
   const r=d[k],g=d[k+1],b=d[k+2];
   const isWhite=r>175&&g>175&&b>165;
   const isGold=r>175&&g>150&&b<145&&r-b>55;
   if(isWhite||isGold){grid[y][x]=1;col[x]++}
  }
  const minW=Math.max(2,Math.floor(bw*0.04));
  const segs=[];let inS=false,st=0;
  for(let x=0;x<bw;x++){
   if(col[x]>=1&&!inS){inS=true;st=x}
   else if(col[x]<1&&inS){inS=false;if(x-st>=minW)segs.push([st,x-1])}
  }
  if(inS&&bw-st>=minW)segs.push([st,bw-1]);
  if(!segs.length||segs.length>3){panel.push(-1);confs.push(0);continue}
  let text='',minConf=100,ok=true;
  for(const [sx0,sx1] of segs){
   const g=sampleSegment8x12(grid,bh,sx0,sx1);
   if(!g||g.gh<bh*0.35){ok=false;break}
   const m=matchDigit8x12(g.rows,ns2PanelTemplates);
   if(m.score<0.45){ok=false;break}
   text+=m.ch;
   if(m.conf<minConf)minConf=m.conf
  }
  const val=+text;
  if(!ok||!Number.isInteger(val)||val<0||val>999){panel.push(-1);confs.push(0)}
  else{panel.push(val);confs.push(minConf)}
 }
 return {panel,panelConfidences:confs}
}

function openOcrImporter(){
 const preset=ocrBatchState?.preset||0;
 openP9Modal('本地截图识别与批量录入',
  '<p class="hint">完全离线识别升级等级、九维涨点与当前面板。自动按等级升序排列并防乱序；低置信度项标为「未知 ?」，绝不用预测值填充。确认前不会写入档案或推进种子。</p>'+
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

// Extract monochrome foreground masks, level number, right-panel stats, and local crop previews.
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
 let levelBefore=metaHint.levelBefore??null,levelConfidence=metaHint.levelConfidence??0;
 if(levelBefore==null&&preset.levelBox){
  const lvRes=recognizeNs2Level(ctx,w,h,preset.levelBox);
  if(lvRes.levelBefore!=null){levelBefore=lvRes.levelBefore;levelConfidence=lvRes.levelConfidence}
 }
 const lvMatch=String(name).match(/lv[._-]?(\d{1,2})/i);
 if(levelBefore==null&&lvMatch){levelBefore=+lvMatch[1];levelConfidence=85}
 let unitHint=metaHint.unitHint??null,unitConfidence=metaHint.unitConfidence??0;
 const uMatch=String(name).match(/(U\d{3})/i);
 if(unitHint==null&&uMatch){unitHint=uMatch[1].toUpperCase();unitConfidence=90}
 let panel=metaHint.panel||null,panelConfidences=metaHint.panelConfidences||null;
 if(!panel&&preset.panelBoxes){
  const pRes=recognizeNs2Panel(ctx,w,h,preset.panelBoxes);
  if(pRes.panel.some(v=>v>=0)){panel=pRes.panel;panelConfidences=pRes.panelConfidences}
 }
 return {
  raw:{
   id:uid('ocr'),fileName:name,imageWidth:w,imageHeight:h,
   unitHint,unitConfidence,levelBefore,levelConfidence,
   gainCells:cells,panel,panelConfidences
  },
  crops
 }
}

function filenameTimestampKey(name){
 const m=String(name||'').match(/(\d{14})/);
 return m?m[1]:''
}

async function processOcrImages(images,presetIdx=0){
 const box=el('ocrPreview');
 if(box)box.innerHTML='<p class="hint">正在离线识别 '+images.length+' 张截图…</p>';
 // Pre-sort by NS2 filename timestamp (YYYYMMDDHHMMSS) as a deterministic fallback when Android SAF shuffles selection.
 const orderedInputs=images.map((item,idx)=>({item,idx,ts:filenameTimestampKey(item.name)})).sort((a,b)=>{
  if(a.ts&&b.ts&&a.ts!==b.ts)return a.ts<b.ts?-1:1;
  return a.idx-b.idx
 }).map(x=>x.item);
 const rawFrames=[],cropMap={};
 for(const item of orderedInputs){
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
 const frameMap=Object.fromEntries(report.frames.map(f=>[f.id,f]));
 const edits=report.frames.map(f=>({
  id:f.id,
  selected:f.selectedByDefault,
  levelBefore:f.levelBefore,
  gains:f.gains.slice(),
  panel:f.panel?f.panel.slice():null
 }));
 // Panel-continuity fallback: if any screenshot's LEVEL UP number was occluded/unrecognized,
 // infer its exact level from adjacent screenshots whose 9-stat panel satisfies panelB - gainsB == panelA (>=8/9 stats).
 function panelMatchesPre(panelA,panelB,gainsB){
  if(!panelA||!panelB||panelA.some(v=>v<0)||panelB.some(v=>v<0)||gainsB.some(v=>v<0))return false;
  let exact=0,near=0;
  for(let i=0;i<9;i++){
   const diff=Math.abs((panelB[i]-gainsB[i])-panelA[i]);
   if(diff===0)exact++;
   else if(diff<=2)near++;
   else return false
  }
  return exact>=8&&(exact+near)===9
 }
 let inferred=true;
 for(let pass=0;pass<edits.length&&inferred;pass++){
  inferred=false;
  for(const e of edits){
   if(e.levelBefore!=null)continue;
   for(const o of edits){
    if(o===e||o.levelBefore==null)continue;
    if(panelMatchesPre(e.panel,o.panel,o.gains)){e.levelBefore=o.levelBefore-1;inferred=true;break}
    if(panelMatchesPre(o.panel,e.panel,e.gains)){e.levelBefore=o.levelBefore+1;inferred=true;break}
   }
  }
 }
 edits.sort((a,b)=>{
  const la=a.levelBefore!=null?0:1,lb=b.levelBefore!=null?0:1;
  if(la!==lb)return la-lb;
  if(a.levelBefore!==b.levelBefore)return (a.levelBefore??999)-(b.levelBefore??999);
  return 0
 });
 ocrBatchState={
  preset:presetIdx,
  profileId:s.id,
  report,
  frameMap,
  cropMap,
  syncBase:s.rows.length===0,
  syncStats:s.rows.length===0&&!s.baseStats,
  edits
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
function setOcrLevelBefore(idx,val){
 if(!ocrBatchState)return;
 const n=parseInt(val,10);
 ocrBatchState.edits[idx].levelBefore=Number.isInteger(n)&&n>=1&&n<=98?n:null;
 renderOcrPreview()
}
function moveOcrRow(idx,delta){
 if(!ocrBatchState)return;
 const target=idx+delta;
 if(target<0||target>=ocrBatchState.edits.length)return;
 const arr=ocrBatchState.edits;
 [arr[idx],arr[target]]=[arr[target],arr[idx]];
 renderOcrPreview()
}
function sortOcrByLevel(){
 if(!ocrBatchState)return;
 ocrBatchState.edits=ocrBatchState.edits
  .map((e,idx)=>({e,idx}))
  .sort((a,b)=>{
   const la=a.e.levelBefore!=null?0:1,lb=b.e.levelBefore!=null?0:1;
   if(la!==lb)return la-lb;
   if(a.e.levelBefore!==b.e.levelBefore)return (a.e.levelBefore??999)-(b.e.levelBefore??999);
   return a.idx-b.idx
  }).map(x=>x.e);
 renderOcrPreview()
}
function deriveOcrBaseStats(){
 if(!ocrBatchState)return null;
 const first=ocrBatchState.edits.find(e=>e.selected);
 if(!first||!first.panel||first.panel.length!==9||first.panel.some(v=>v<0))return null;
 if(first.gains.some(v=>v<0))return null;
 const base=first.panel.map((v,i)=>Math.max(0,v-first.gains[i]));
 return base.every(v=>v>=0&&v<=999)?base:null
}

function renderOcrPreview(){
 const box=el('ocrPreview');if(!box||!ocrBatchState)return;
 const {report,frameMap,edits,cropMap}=ocrBatchState;
 const selectedEdits=edits.filter(e=>e.selected);
 const selectedCount=selectedEdits.length;
 const firstLv=selectedEdits.length&&selectedEdits[0].levelBefore!=null?selectedEdits[0].levelBefore:null;
 const derivedBase=deriveOcrBaseStats();

 // Check sequence continuity on current order
 const orderWarnings=[...report.batchWarnings];
 for(let i=1;i<selectedEdits.length;i++){
  const prev=selectedEdits[i-1].levelBefore,cur=selectedEdits[i].levelBefore;
  if(prev!=null&&cur!=null&&cur!==prev+1){
   orderWarnings.push('当前勾选顺序存在跳级或乱序：Lv.'+prev+' → Lv.'+cur+'（可点「按等级排序」或上下微调）');
   break
  }
 }
 const warnHtml=orderWarnings.length?'<div class="note">'+orderWarnings.map(txt).join('<br>')+'</div>':'';
 const toolbar='<div class="line" style="margin-bottom:8px;flex-wrap:wrap;gap:6px"><small>共 '+edits.length+' 张 · 已按等级升序排列</small><button type="button" class="text" id="ocrSortBtn" onclick="sortOcrByLevel()">按等级重排</button></div>';
 const cards=edits.map((ed,idx)=>{
  const f=frameMap[ed.id];
  const crops=cropMap[ed.id]||[];
  const tags=(f.duplicate?'<span class="badge">重复</span>':'')+(f.mixedUnit?'<span class="badge">疑似混入他角色</span>':'')+(f.hasLowConfidence?'<span class="badge">含未知/低置信</span>':'');
  const lvText=ed.levelBefore!=null?'Lv.'+ed.levelBefore+' → '+(ed.levelBefore+1):'未识别等级';
  const panelLine=ed.panel&&ed.panel.every(v=>v>=0)?'<small style="margin-top:3px">识别面板：'+names.map((n,i)=>n+' '+ed.panel[i]).join(' · ')+'</small>':'';
  const cardWarns=[...f.warnings];
  if(idx>0&&ed.levelBefore!=null&&edits[idx-1].levelBefore===ed.levelBefore-1&&ed.panel&&edits[idx-1].panel&&ed.panel.every(v=>v>=0)&&edits[idx-1].panel.every(v=>v>=0)){
   const prevP=edits[idx-1].panel;
   for(let i=0;i<9;i++){
    const d=ed.panel[i]-prevP[i];
    if(d>=0&&d<=2&&ed.gains[i]!==d&&!(i===3&&Math.abs(d-ed.gains[i])===2)){
     cardWarns.push(names[i]+'涨点与前一张面板差（+'+d+'）不一致，请核对')
    }
   }
  }
  return '<div class="ocrCard"><div class="line"><label class="check7" style="margin:0"><input type="checkbox" data-ocr-sel="'+idx+'" '+(ed.selected?'checked':'')+' onchange="toggleOcrSelect('+idx+',this.checked)"><b>#'+(idx+1)+' · '+lvText+'</b></label><div style="display:flex;align-items:center;gap:4px">'+tags+
   '<button type="button" class="text" style="padding:2px 6px" '+(idx===0?'disabled':'')+' onclick="moveOcrRow('+idx+',-1)" aria-label="上移">↑</button>'+
   '<button type="button" class="text" style="padding:2px 6px" '+(idx===edits.length-1?'disabled':'')+' onclick="moveOcrRow('+idx+',1)" aria-label="下移">↓</button></div></div>'+
   '<div class="line" style="margin-top:4px;gap:8px"><small class="grow">'+txt(f.fileName)+(f.unitKey?' · '+f.unitKey:'')+(f.levelConfidence?' · 等级置信 '+f.levelConfidence+'%':'')+'</small>'+
   '<label style="display:inline-flex;align-items:center;gap:4px;margin:0;white-space:nowrap">升前Lv.<input type="number" inputmode="numeric" min="1" max="98" value="'+(ed.levelBefore??'')+'" placeholder="?" style="width:54px;margin:0;padding:3px 6px;font-size:13px" onchange="setOcrLevelBefore('+idx+',this.value)"></label></div>'+
   panelLine+
   (cardWarns.length?'<small style="color:var(--brass)">'+cardWarns.map(txt).join('；')+'</small>':'')+
   '<div class="grid gains ocrGrid">'+names.map((n,i)=>{
    const v=ed.gains[i],c=f.gainConfidences[i];
    const cls=v===1?'on':v===2?'double':v<0?'unknown':'';
    return '<button type="button" class="'+cls+'" data-ocr-cell="'+idx+'-'+i+'" onclick="cycleOcrGain('+idx+','+i+')">'+
     (crops[i]?'<img class="ocrCrop" alt="" src="'+crops[i]+'">':'')+
     n+'<small>'+c+'%</small><strong>'+(v<0?'?':v?'+'+v:'–')+'</strong></button>'
   }).join('')+'</div></div>'
 }).join('');

 const syncChecks=[];
 if(firstLv!=null&&(s.rows.length===0||s.base!==firstLv)){
  syncChecks.push('<label class="check7" style="margin:6px 0"><input type="checkbox" id="ocrSyncBase" '+(ocrBatchState.syncBase?'checked':'')+' onchange="ocrBatchState.syncBase=this.checked"><span>将反解起始等级同步为 <b>Lv.'+firstLv+'</b>（第 1 张为 Lv.'+firstLv+' → '+(firstLv+1)+'）</span></label>')
 }
 if(derivedBase){
  syncChecks.push('<label class="check7" style="margin:6px 0"><input type="checkbox" id="ocrSyncStats" '+(ocrBatchState.syncStats?'checked':'')+' onchange="ocrBatchState.syncStats=this.checked"><span>自动反推并写入 Lv.'+(firstLv??s.base)+' 起始面板（'+names.slice(0,4).map((n,i)=>n+derivedBase[i]).join(' ')+'…）</span></label>')
 }
 const syncBox=syncChecks.length?'<div class="card" style="padding:10px;margin:8px 0;background:var(--wash)">'+syncChecks.join('')+'</div>':'';
 const canDirect=s.seed==null&&!s.done.length;
 box.innerHTML=warnHtml+toolbar+cards+syncBox+
  '<p class="hint">已勾选 '+selectedCount+' / '+edits.length+' 条记录。点按格子可逐项修正 +1 / +2 / ? / 未涨，右侧 ↑/↓ 可调整顺序。</p>'+
  '<div class="grid two">'+
   (canDirect?'<button class="primary" id="ocrCommitDirect" '+(selectedCount?'':'disabled')+' onclick="commitOcrBatch(false)">确认写入当前档案</button>':'<button class="primary" disabled>当前已定种，请导入试算</button>')+
   '<button class="secondary" id="ocrCommitTrial" '+(selectedCount?'':'disabled')+' onclick="commitOcrBatch(true)">导入为独立试算档</button>'+
  '</div>'
}

async function commitOcrBatch(asTrial){
 if(!ocrBatchState||savingAction)return;
 const {edits,profileId,syncBase,syncStats}=ocrBatchState;
 if(profileId!==s.id)return toast('当前档案已切换，请重新核对');
 const selectedEdits=edits.filter(e=>e.selected);
 const rowsToAdd=selectedEdits.map(e=>e.gains.slice());
 if(!rowsToAdd.length)return toast('请至少勾选一条升级记录');
 if(!asTrial&&(s.seed!=null||s.done.length))return toast('当前档案已有种子或进度，请选择导入为独立试算档');
 const firstLv=selectedEdits[0]?.levelBefore??null;
 const derivedBase=deriveOcrBaseStats();
 const targetBase=(asTrial||s.rows.length===0)&&syncBase&&firstLv!=null?firstLv:s.base;
 const maxAllowed=99-targetBase-(asTrial?0:s.rows.length);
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
   if(syncBase&&firstLv!=null)copy.base=firstLv;
   if(syncStats&&derivedBase)copy.baseStats=derivedBase.slice();
   copy.rows=rowsToAdd.map(r=>r.slice());
   if(isSharedActive(cand.files[idx])){
    copy.limits=effectiveLimits(cand.files[idx]);
    if(copy.kit)copy.kit={...copy.kit,elephant:effectiveElephant(cand.files[idx])}
   }
   cand.files.push(copy);cand.activeProfileId=copy.id;cand.index=cand.files.length-1
  }else{
   const cur=cand.files[idx];
   if(cur.rows.length===0&&syncBase&&firstLv!=null)cur.base=firstLv;
   if(cur.rows.length===0&&syncStats&&derivedBase)cur.baseStats=derivedBase.slice();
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
