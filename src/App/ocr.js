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

function sampleSegment8x12(grid,h,sx0,sx1,dx=0,dy=0){
 let sy0=h,sy1=-1;
 for(let y=0;y<h;y++)for(let x=sx0;x<=sx1;x++)if(grid[y][x]){if(y<sy0)sy0=y;if(y>sy1)sy1=y}
 if(sy1<sy0)return null;
 const gw=sx1-sx0+1,gh=sy1-sy0+1;
 const rows=[];
 for(let ry=0;ry<12;ry++){
  let line='';
  const py=sy0+Math.min(gh-1,Math.floor((ry+0.5+dy)*gh/12));
  for(let rx=0;rx<8;rx++){
   const px=sx0+Math.min(gw-1,Math.floor((rx+0.5+dx)*gw/8));
   line+=grid[py][px]?'#':'.'
  }
  rows.push(line)
 }
 return {gw,gh,rows}
}

function recognizeNs2Level(ctx,w,h,box,exposure=1){
 const x0=Math.floor(box[0]*w),y0=Math.floor(box[1]*h);
 const bw=Math.max(8,Math.floor(box[2]*w)),bh=Math.max(8,Math.floor(box[3]*h));
 const d=ctx.getImageData(x0,y0,bw,bh).data;
 const grid=Array.from({length:bh},()=>new Uint8Array(bw));
 const col=new Int32Array(bw);
 for(let y=0;y<bh;y++){
  const shift=Math.round(0.22*(y-bh/2));
  for(let x=0;x<bw;x++){
   const k=(y*bw+x)*4;
   const r=d[k]*exposure,g=d[k+1]*exposure,b=d[k+2]*exposure;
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

function recognizeNs2Panel(ctx,w,h,panelBoxes,exposure=1){
 const result=readPanelDigits(ctx,w,h,panelBoxes,exposure);
 // JPEG and canvas resampling can split narrow strokes. Retry weak cells only.
 for(let i=0;i<panelBoxes.length;i++){
  if(result.panelConfidences[i]>=70)continue;
  const votes=new Map();
  for(const factor of [.96,.98,1.02,1.04,1.07,1.10]){
   const sample=readPanelDigits(ctx,w,h,[panelBoxes[i]],exposure*factor);
   const v=sample.panel[0],conf=sample.panelConfidences[0];
   if(v<0||conf<55)continue;
   const list=votes.get(v)||[];
   list.push(conf);votes.set(v,list)
  }
  const winners=[...votes].filter(([,list])=>list.length>=3);
  if(winners.length!==1)continue;
  const [v,list]=winners[0];
  if(list.length<4&&list.filter(c=>c>=70).length<3)continue;
  result.panel[i]=v;
  result.panelConfidences[i]=Math.min(result.panelConfidences[i],...list)
 }
 return result
}
function readPanelDigits(ctx,w,h,panelBoxes,exposure){
 const panel=[],confs=[];
 for(const [rx,ry,rw,rh] of panelBoxes){
  const x0=Math.floor(rx*w),y0=Math.floor(ry*h);
  const bw=Math.max(6,Math.floor(rw*w)),bh=Math.max(6,Math.floor(rh*h));
  const d=ctx.getImageData(x0,y0,bw,bh).data;
  const grid=Array.from({length:bh},()=>new Uint8Array(bw));
  const col=new Int32Array(bw);
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){
   const k=(y*bw+x)*4;
   const r=d[k]*exposure,g=d[k+1]*exposure,b=d[k+2]*exposure;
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
   let m=matchDigit8x12(g.rows,ns2PanelTemplates);
   if(m.conf<80){
    const candidates=[m,...[[.24,0],[-.24,0],[0,.24],[0,-.24]].map(([dx,dy])=>
     matchDigit8x12(sampleSegment8x12(grid,bh,sx0,sx1,dx,dy).rows,ns2PanelTemplates))];
    const best=candidates.reduce((a,b)=>a.conf>b.conf?a:b);
    if(candidates.filter(c=>c.ch===best.ch).length>=3)m=best
   }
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
 if(ocrBatchState?.profileId!==s.id)ocrBatchState=null;
 const preset=ocrBatchState?.preset||0;
 openP9Modal('本地截图识别与批量录入',
  '<p class="hint">截图仅在本机识别。请核对等级与涨点，标有「?」的数字需手动补全。确认前不会写入档案。</p>'+
  '<label>画面布局预设<select id="ocrPreset" onchange="if(ocrBatchState)ocrBatchState.preset=+this.value">'+ocrPresets.map((p,i)=>'<option value="'+i+'" '+(i===preset?'selected':'')+'>'+txt(p.name)+'</option>').join('')+'</select></label>'+
  ocrPickerHtml(false)+
  '<div id="ocrPreview" style="margin-top:12px"></div>');
 if(ocrBatchState?.report)renderOcrPreview()
}

function ocrPickerHtml(single){
 const key=single?'statusOcr':'ocr';
 return '<div class="ocrPickActions">'+
  '<button type="button" class="primary" id="'+key+'PickBtn" onclick="chooseOcrPhotos('+single+',false)">'+
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="M3 17l5-4 3 2 5-5 5 5"/></svg>从相册选择</button>'+
  '<button type="button" class="secondary" id="'+key+'FilesBtn" onclick="chooseOcrPhotos('+single+',true)">从文件选</button></div>'+
  '<small class="ocrPickHelp">'+(single?'选 1 张状态面板':'最多 20 张，自动按等级排序')+' · 长按相册缩略图可预览</small>'+
  '<div role="status" class="ocrPickStatus"></div>'
}

async function chooseOcrPhotos(single,files){
 const key=single?'statusOcr':'ocr',btn=el(key+'PickBtn');
 if(!btn||btn.disabled)return;
 if(!window.eg?.post){
  const input=el(single?'statusOcrFile':'ocrFileInput');
  input.value='';
  input.onchange=()=>{
   const chosen=Array.from(input.files||[]);
   input.value='';
   if(chosen.length)readOcrSelection(single,files,chosen.map(file=>({file,name:file.name})))
  };
  input.click();
  return
 }
 await readOcrSelection(single,files)
}

async function readOcrSelection(single,files,local){
 const key=single?'statusOcr':'ocr',owner=s;
 const btn=el(key+'PickBtn'),alt=el(key+'FilesBtn'),preset=el(key+'Preset');
 if(!btn||btn.disabled)return;
 const notice=el('p9ModalBody').querySelector('.ocrPickStatus');
 const currentDialog=()=>s===owner&&btn===el(key+'PickBtn')&&el('p9Modal').open;
 btn.disabled=alt.disabled=preset.disabled=true;
 notice.textContent='';
 let batch;
 try{
  if(!local)batch=await rpc('pickImages',{single,files});
  const items=local||batch?.items;
  if(!items?.length||!currentDialog())return;
  if(items.length>(single?1:20))throw Error('最多选择 '+(single?1:20)+' 张截图，请重新选择');
  const photos=items.map(item=>({...item,ticket:batch?.ticket}));
  if(single){
   const url=await ocrPhotoData(photos[0]);
   if(currentDialog())await analyzeStatusDataUrl(url,photos[0].name||'status.png')
  }else await processOcrImages(photos,+preset.value,currentDialog)
 }catch(e){
  if(currentDialog()){
   notice.textContent=e.message||'读取截图失败，请重新选择';
   if(!single){
    if(ocrBatchState?.report)renderOcrPreview();
    else el('ocrPreview').replaceChildren()
   }
  }
 }finally{
  btn.disabled=alt.disabled=preset.disabled=false;
  if(batch?.ticket)await rpc('releaseImages',{ticket:batch.ticket}).catch(()=>{})
 }
}

async function ocrPhotoData(item){
 if(item.dataUrl)return item.dataUrl;
 if(!item.file)return rpc('readPickedImage',{ticket:item.ticket,index:item.index});
 if(item.file.size>16*1024*1024)throw Error('单张截图超过 16 MiB 上限');
 return new Promise((resolve,reject)=>{
  const r=new FileReader();
  r.onload=()=>resolve(r.result);
  r.onerror=()=>reject(Error('读取截图失败'));
  r.readAsDataURL(item.file)
 })
}

// Keep a small review copy in this draft only. OCR always reads the original.
function ocrReviewCopy(img,name){
 const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
 const scale=Math.min(1,1600/Math.max(w,h)),cv=document.createElement('canvas');
 cv.width=Math.max(1,Math.round(w*scale));cv.height=Math.max(1,Math.round(h*scale));
 cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
 const url=cv.toDataURL('image/jpeg',.92);
 cv.width=120;cv.height=68;
 cv.getContext('2d').drawImage(img,0,0,120,68);
 const thumb=cv.toDataURL('image/jpeg',.8);
 cv.width=cv.height=0;
 return {name,url,thumb}
}

function ocrPhotoLink(photo,index){
 return photo?'<button type="button" class="ocrViewPhoto" onclick="openOcrViewer('+index+')">'+
  '<img alt="" src="'+photo.thumb+'"><span>查看大图</span></button>':''
}

function openOcrViewer(index){
 const single=index<0;
 const pictures=single?[statusOcrState?.photo]:ocrBatchState.edits.map(e=>ocrBatchState.photos[e.id]);
 if(single)index=0;
 if(!pictures[index]||el('ocrViewer'))return;
 const view=document.createElement('dialog');
 view.id='ocrViewer';view.setAttribute('aria-label','截图预览');
 view.innerHTML='<div class="ocrViewerBar"><button id="ocrViewerClose" type="button">关闭</button>'+
  '<b id="ocrViewerIndex" aria-live="polite"></b><button id="ocrViewerZoom" type="button">放大</button></div>'+
  '<div class="ocrViewerStage"><img class="ocrViewerMain" alt="所选游戏截图" draggable="false"></div>'+
  '<div class="ocrViewerBar"><button id="ocrViewerPrev" type="button">上一张</button><span></span>'+
  '<button id="ocrViewerNext" type="button">下一张</button></div>';
 document.body.append(view);
 const stage=view.querySelector('.ocrViewerStage'),img=stage.firstChild;
 const prev=el('ocrViewerPrev'),next=el('ocrViewerNext'),zoom=el('ocrViewerZoom');
 const label=view.querySelector('.ocrViewerBar span');
 function magnify(on,x=.5,y=.5){
  view.classList.toggle('zoomed',on);
  zoom.textContent=on?'还原':'放大';
  stage.scrollLeft=x*stage.scrollWidth-stage.clientWidth/2;
  stage.scrollTop=y*stage.scrollHeight-stage.clientHeight/2
 }
 function show(i){
  if(i<0||i>=pictures.length)return;
  index=i;
  img.src=pictures[i].url;
  el('ocrViewerIndex').textContent=(i+1)+' / '+pictures.length;
  label.textContent=pictures[i].name;
  prev.disabled=i===0;next.disabled=i===pictures.length-1;
  prev.hidden=next.hidden=single||pictures.length===1;
  magnify(false)
 }
 el('ocrViewerClose').onclick=()=>view.close();
 zoom.onclick=()=>magnify(!view.classList.contains('zoomed'));
 prev.onclick=()=>show(index-1);
 next.onclick=()=>show(index+1);
 let start=null;
 stage.ontouchstart=e=>{start=e.touches.length===1&&!view.classList.contains('zoomed')?e.touches[0]:null};
 stage.ontouchcancel=()=>{start=null};
 stage.ontouchend=e=>{
  if(!start)return;
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
  start=null;
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.35)show(index+(dx<0?1:-1))
 };
 img.ondblclick=e=>{
  const rect=img.getBoundingClientRect();
  magnify(!view.classList.contains('zoomed'),(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height)
 };
 view.onkeydown=e=>{
  if(view.classList.contains('zoomed'))return;
  if(e.key==='ArrowLeft')show(index-1);
  if(e.key==='ArrowRight')show(index+1)
 };
 view.onclose=()=>{view.remove();window.eg?.photoViewer?.(false)};
 window.eg?.photoViewer?.(true);
 view.showModal();show(index)
}

function decodeImage(dataUrl){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(Error('无法解码截图'));
  img.src=dataUrl
 })
}

// Accept paired black margins only if the remaining viewport matches the NS2 layout.
function ns2Viewport(ctx,w,h){
 function margin(vertical,reverse){
  const length=vertical?h:w,limit=Math.floor(length*.2);
  if(limit<2)return 0;
  const start=reverse?length-limit:0;
  const strips=[.09,.17,.23,.34,.4,.5,.6,.66,.77,.83,.91].map(t=>vertical?
   ctx.getImageData(Math.floor(w*t),start,1,limit).data:
   ctx.getImageData(start,Math.floor(h*t),limit,1).data);
  for(let n=0;n<limit;n++){
   const i=(reverse?limit-1-n:n)*4;
   if(strips.filter(p=>Math.max(p[i],p[i+1],p[i+2])>16).length>=2)return n
  }
  return 0
 }
 const x=margin(false,false),y=margin(true,false),r=margin(false,true),b=margin(true,true);
 const dx=x>=3&&Math.abs(x-r)<=2?Math.round((x+r)/2):0;
 const dy=y>=3&&Math.abs(y-b)<=2?Math.round((y+b)/2):0;
 return Math.abs((w-2*dx)/(h-2*dy)-16/9)<.012?[dx,dy,w-2*dx,h-2*dy]:[0,0,w,h]
}
function ns2Exposure(ctx,w,h,box){
 const p=ctx.getImageData(Math.floor(w*box[0]),Math.floor(h*box[1]),Math.max(1,Math.floor(w*box[2])),Math.max(1,Math.floor(h*box[3]))).data;
 const hist=new Uint32Array(256);
 for(let i=0;i<p.length;i+=4)hist[Math.max(p[i],p[i+1],p[i+2])]++;
 let count=0;
 for(let peak=255;peak>=145;peak--){
  count+=hist[peak];
  if(count>=p.length/400)return peak<240?Math.min(1.65,255/peak):1
 }
 return 1
}

// Extract monochrome foreground masks, level number, right-panel stats, and local crop previews.
function extractFrameFeatures(img,name,presetIdx,metaHint={}){
 const preset=ocrPresets[presetIdx]||ocrPresets[0];
 const sourceW=img.naturalWidth||img.width,sourceH=img.naturalHeight||img.height;
 const ns2=preset.mode==='ns2-gold';
 let w=sourceW,h=sourceH;
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;
 const ctx=cv.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(img,0,0,w,h);
 const viewport=ns2?ns2Viewport(ctx,w,h):[0,0,w,h];
 if(viewport[0]||viewport[1]){
  w=cv.width=viewport[2];h=cv.height=viewport[3];
  ctx.drawImage(img,...viewport,0,0,w,h)
 }
 const exposure=ns2?ns2Exposure(ctx,w,h,preset.levelBox):1;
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
  let bright=0,light=0,dark=0;
  for(let i=0;i<cellW*cellH;i++){
   const r=px[i*4]*exposure,g=px[i*4+1]*exposure,b=px[i*4+2]*exposure;
   const lum=0.299*r+0.587*g+0.114*b;
   const hi=ns2?(r>175&&g>150&&b<145&&r-b>55):(lum>170||(g>150&&g-r>35)||(r>190&&g>165&&b<130));
   if(lum<10)dark++;
   if(lum>240)light++;
   mask.push(hi?1:0);
   if(hi)bright++
  }
  // A covered box carries no evidence for a zero gain.
  if(ns2&&Math.max(light,dark)>cellW*cellH*.95)cells.push(null);
  else cells.push({width:cellW,height:cellH,mask,highlightRatio:bright/(cellW*cellH),box:[bx,by,bx+bw,by+bh].map((v,i)=>Math.round(viewport[i%2]+v*viewport[2+i%2]/(i%2?h:w)))});
  cctx.clearRect(0,0,72,40);
  cctx.drawImage(cv,bx,by,cw,bh,0,0,72,40);
  crops.push(cropCv.toDataURL('image/png'))
 }
 let levelBefore=metaHint.levelBefore??null,levelConfidence=metaHint.levelConfidence??0;
 if(levelBefore==null&&preset.levelBox){
  const lvRes=recognizeNs2Level(ctx,w,h,preset.levelBox,exposure);
  if(lvRes.levelBefore!=null){levelBefore=lvRes.levelBefore;levelConfidence=lvRes.levelConfidence}
 }
 const lvMatch=String(name).match(/lv[._-]?([0-9]{1,2})(?!\d)/i);
 if(levelBefore==null&&lvMatch&&+lvMatch[1]>=1&&+lvMatch[1]<=98){levelBefore=+lvMatch[1];levelConfidence=85}
 let unitHint=metaHint.unitHint??null,unitConfidence=metaHint.unitConfidence??0;
 const uMatch=String(name).match(/(U\d{3})/i);
 if(unitHint==null&&uMatch){unitHint=uMatch[1].toUpperCase();unitConfidence=90}
 let panel=metaHint.panel||null,panelConfidences=metaHint.panelConfidences||null;
 if(!panel&&preset.panelBoxes){
  const pRes=recognizeNs2Panel(ctx,w,h,preset.panelBoxes,exposure);
  if(pRes.panel.some(v=>v>=0)){panel=pRes.panel;panelConfidences=pRes.panelConfidences}
 }
 return {
  raw:{
   id:uid('ocr'),fileName:name,imageWidth:sourceW,imageHeight:sourceH,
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

async function processOcrImages(images,presetIdx=0,stillOpen=()=>true){
 const owner=s;
 const box=el('ocrPreview');
 if(box)box.innerHTML='<p class="hint">正在离线识别 '+images.length+' 张截图…</p>';
 // Pre-sort by NS2 filename timestamp (YYYYMMDDHHMMSS) as a deterministic fallback when Android SAF shuffles selection.
 const orderedInputs=images.map((item,idx)=>({item,idx,ts:filenameTimestampKey(item.name)})).sort((a,b)=>{
  if(a.ts&&b.ts&&a.ts!==b.ts)return a.ts<b.ts?-1:1;
  return a.idx-b.idx
 }).map(x=>x.item);
 const rawFrames=[],cropMap={},photos={};
 for(const item of orderedInputs){
  if(!stillOpen())return;
  if(box)box.textContent='正在本机识别 '+(rawFrames.length+1)+' / '+orderedInputs.length+' 张…';
  const img=await decodeImage(await ocrPhotoData(item));
  if(owner!==s||!stillOpen())return;
  const {raw,crops}=extractFrameFeatures(img,item.name||'screenshot.png',presetIdx,item.hint||{});
  rawFrames.push(raw);
  cropMap[raw.id]=crops;
  photos[raw.id]=ocrReviewCopy(img,item.name);
  img.removeAttribute('src')
 }
 const targetKey=catalog.units[s.unit].portrait;
 const report=await rpc('ocrBatch',{
  targetUnitKey:targetKey,baseLevel:lv(),combinedRates:current(s).rates,floor:liveFloor(),
  frames:rawFrames,confidenceThreshold:70
 });
 if(owner!==s||!stillOpen())return;
 const frameMap=Object.fromEntries(report.frames.map(f=>[f.id,f]));
 const edits=report.frames.map(f=>({
  id:f.id,
  selected:f.selectedByDefault&&f.gains.some(v=>v>=0),
  levelBefore:f.levelBefore,
  gains:f.gains.slice(),
  panel:f.panel?f.panel.slice():null
 }));
 inferOcrLevels(edits,frameMap);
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
  cropMap,photos,
  syncBase:s.rows.length===0,
  syncStats:s.rows.length===0&&!s.baseStats,
  edits
 };
 renderOcrPreview()
}

// Resolve only unique, in-range chains. Never use excluded, conflicting or partial panels.
function inferOcrLevels(edits,frames){
 const usable=edits.filter(e=>e.selected&&!frames[e.id].mixedUnit&&!frames[e.id].duplicate&&
  e.panel?.length===9&&e.panel.every(v=>v>=0)&&!frames[e.id].panelConfidences?.some(c=>c<70));
 const follows=(a,b)=>b.gains.every((g,i)=>g>=0&&b.panel[i]-g===a.panel[i]);
 for(let pass=0;pass<usable.length;pass++){
  const updates=new Map(),used=new Set(usable.map(e=>e.levelBefore));
  for(const e of usable){
   if(e.levelBefore!=null)continue;
   const levels=new Set();
   for(const o of usable){
    if(o.levelBefore==null)continue;
    if(follows(e,o))levels.add(o.levelBefore-1);
    if(follows(o,e))levels.add(o.levelBefore+1)
   }
   const [lv]=levels;
   if(levels.size===1&&lv>=1&&lv<=98&&!used.has(lv))updates.set(lv,updates.has(lv)?null:e)
  }
  let changed=false;
  for(const [lv,e] of updates)if(e){e.levelBefore=lv;e.inferred=true;changed=true}
  if(!changed)break
 }
}

function toggleOcrSelect(idx,checked){
 if(!ocrBatchState)return;
 ocrBatchState.edits[idx].selected=!!checked;
 renderOcrPreview()
}
function cycleOcrGain(frameIdx,statIdx){
 if(!ocrBatchState)return;
 const edit=ocrBatchState.edits[frameIdx],g=edit.gains;
 (edit.changed??={})[statIdx]=true;
 g[statIdx]=g[statIdx]===2?-1:g[statIdx]+1;
 renderOcrPreview()
}
function setOcrLevelBefore(idx,val){
 if(!ocrBatchState)return;
 const n=parseInt(val,10);
 ocrBatchState.edits[idx].manualLevel=true;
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
 if(ocrBatchState.frameMap?.[first.id]?.panelConfidences?.some(c=>c<70))return null;
 if(first.gains.some((v,i)=>v<0||v>first.panel[i]))return null;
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
 const toolbar='<div class="line" style="margin-bottom:8px;flex-wrap:wrap;gap:6px"><small>共 '+edits.length+' 张 · 请按实机顺序核对</small><button type="button" class="text" id="ocrSortBtn" onclick="sortOcrByLevel()">按等级重排</button></div>';
 const issuesList=[];
 let previousLevel=null;
 const cards=edits.map((ed,idx)=>{
  const f=frameMap[ed.id];
  const crops=cropMap[ed.id]||[];
  const tags=(f.duplicate?'<span class="badge">重复</span>':'')+(f.mixedUnit?'<span class="badge">疑似混入他角色</span>':'')+(f.hasLowConfidence?'<span class="badge">含未知/低置信</span>':'');
  const lvText=ed.levelBefore!=null?'Lv.'+ed.levelBefore+' → '+(ed.levelBefore+1):'未识别等级';
  const panelLine=ed.panel&&ed.panel.every(v=>v>=0)?'<small style="margin-top:3px">识别面板：'+names.map((n,i)=>n+' '+ed.panel[i]).join(' · ')+'</small>':'';
  const cardWarns=[...f.warnings];
  if(ed.gains.every(v=>v<0))cardWarns.push('未识别到涨点区域，请核对截图或切换布局');
  if(ed.panel&&(ed.panel.includes(-1)||f.panelConfidences?.some(c=>c<70)))cardWarns.push('面板数字不完整或置信度低，已停用此图的起始属性反推');
  if(idx>0&&ed.levelBefore!=null&&edits[idx-1].levelBefore===ed.levelBefore-1&&ed.panel&&edits[idx-1].panel&&ed.panel.every(v=>v>=0)&&edits[idx-1].panel.every(v=>v>=0)){
   const prevP=edits[idx-1].panel;
   for(let i=0;i<9;i++){
    const d=ed.panel[i]-prevP[i];
    if(d>=0&&d<=2&&ed.gains[i]!==d&&!(i===3&&Math.abs(d-ed.gains[i])===2)){
     cardWarns.push(names[i]+'涨点与前一张面板差（+'+d+'）不一致，请核对')
    }
   }
  }
  const problems=[];
  if(f.duplicate)problems.push('重复');
  if(f.mixedUnit)problems.push('疑似混人');
  if(ed.levelBefore==null)problems.push('缺等级');
  if(ed.selected&&previousLevel!=null&&ed.levelBefore!=null&&ed.levelBefore!==previousLevel+1)problems.push('等级不连续');
  if(ed.selected)previousLevel=ed.levelBefore;
  if(ed.gains.includes(-1))problems.push('需核对涨点');
  if(!problems.length&&cardWarns.length)problems.push('核对面板');
  if(problems.length)issuesList.push('<button class="text" onclick="el(\'ocrRow'+idx+'\').scrollIntoView({block:\'start\'})">#'+(idx+1)+' '+problems.join('、')+' ›</button>');
  const source=ed.manualLevel?'手动修改':ed.levelBefore==null?'待补录':ed.inferred?'相邻推断':'直接识别';
  return '<div class="ocrCard" id="ocrRow'+idx+'"><small>等级 · '+source+'</small><div class="line"><label class="check7" style="margin:0"><input type="checkbox" data-ocr-sel="'+idx+'" '+(ed.selected?'checked':'')+' onchange="toggleOcrSelect('+idx+',this.checked)"><b>#'+(idx+1)+' · '+lvText+'</b></label><div style="display:flex;align-items:center;gap:4px">'+tags+
   '<button type="button" class="text" style="padding:2px 6px" '+(idx===0?'disabled':'')+' onclick="moveOcrRow('+idx+',-1)" aria-label="上移">↑</button>'+
   '<button type="button" class="text" style="padding:2px 6px" '+(idx===edits.length-1?'disabled':'')+' onclick="moveOcrRow('+idx+',1)" aria-label="下移">↓</button></div></div>'+
   '<div class="line ocrSource">'+ocrPhotoLink(ocrBatchState.photos[ed.id],idx)+'<small class="grow">'+txt(f.fileName)+(f.unitKey?' · '+f.unitKey:'')+(f.levelConfidence?' · 等级置信 '+f.levelConfidence+'%':'')+'</small>'+
   '<label style="display:inline-flex;align-items:center;gap:4px;margin:0;white-space:nowrap">升前Lv.<input type="number" inputmode="numeric" min="1" max="98" value="'+(ed.levelBefore??'')+'" placeholder="?" style="width:54px;margin:0;padding:3px 6px;font-size:13px" onchange="setOcrLevelBefore('+idx+',this.value)"></label></div>'+
   panelLine+
   (cardWarns.length?'<small style="color:var(--brass)">'+cardWarns.map(txt).join('；')+'</small>':'')+
   '<div class="grid gains ocrGrid">'+names.map((n,i)=>{
    const v=ed.gains[i],c=f.gainConfidences[i];
    const cls=v===1?'on':v===2?'double':v<0?'unknown':'';
    return '<button type="button" class="'+cls+'" data-ocr-cell="'+idx+'-'+i+'" onclick="cycleOcrGain('+idx+','+i+')">'+
     (crops[i]?'<img class="ocrCrop" alt="" src="'+crops[i]+'">':'')+
     n+'<small>'+(ed.changed?.[i]?'手改':c+'%')+'</small><strong>'+(v<0?'?':v?'+'+v:'–')+'</strong></button>'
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
 box.innerHTML=(issuesList.length?'<div id="ocrIssues" class="note"><b>优先核对 '+issuesList.length+' 张</b><div>'+issuesList.join('')+'</div></div>':'')+warnHtml+toolbar+cards+syncBox+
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
 const prior=clone(s);
 const ok=await commitArchive(cand=>{
  const idx=cand.files.findIndex(f=>f.id===profileId);
  if(idx<0)return false;
  const br=cand.branches.find(b=>b.id===cand.files[idx].branchId);
  if(asTrial){
   const copy=clone(cand.files[idx]);
   copy.id=uid('p');copy.trial=true;copy.demo=false;
   copy.nick=('截图 · '+who(copy)).slice(0,18);
   copy.seed=null;copy.solved=null;copy.goal=null;copy.done=[];copy.verified=false;delete copy.matchStreak;copy.origin=null;copy.position='end';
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
  if(!asTrial)lastOcrUndo={profileId:s.id,prior,after:JSON.stringify(s),added:rowsToAdd.length};
  ocrBatchState=null;
  go(0);
  toast(asTrial?'已导入独立试算档（'+rowsToAdd.length+' 条）':'已写入 '+rowsToAdd.length+' 条升级记录')
 }
}

function canUndoOcr(){
 return lastOcrUndo&&s.seed==null&&lastOcrUndo.profileId===s.id&&lastOcrUndo.after===JSON.stringify(s)
}
async function undoLastOcrBatch(){
 if(!canUndoOcr())return toast('导入后记录已变更，请核对后逐条撤回');
 const batch=lastOcrUndo;
 const ok=await commitArchive(cand=>{
  if(!canUndoOcr()||batch!==lastOcrUndo||cand.activeProfileId!==batch.profileId)return false;
  cand.files[cand.index]=clone(batch.prior)
 },'撤回截图批导前',{go:0});
 if(ok){lastOcrUndo=null;toast('已撤回整批 '+batch.added+' 条截图录入')}
}

// ---------- P29-01: Offline Character Status Panel OCR (Current 9 Stats + Optional 9 Caps) ----------

const statusOcrPresets=[
 {name:'NS2 16:9 角色状态页（右侧面板）',mode:'ns2-panel',
  statBoxes:[
   [0.730,0.379,0.036,0.030],[0.730,0.422,0.036,0.030],[0.730,0.466,0.036,0.030],[0.730,0.510,0.036,0.030],[0.730,0.554,0.036,0.030],
   [0.896,0.422,0.036,0.030],[0.896,0.466,0.036,0.030],[0.896,0.510,0.036,0.030],[0.896,0.554,0.036,0.030]
  ],capBoxes:null},
 {name:'合成 3×3 状态面板（当前 / 上限）',mode:'bright-grid',
  statBoxes:[
   [0.10,0.22,0.12,0.12],[0.40,0.22,0.12,0.12],[0.70,0.22,0.12,0.12],
   [0.10,0.46,0.12,0.12],[0.40,0.46,0.12,0.12],[0.70,0.46,0.12,0.12],
   [0.10,0.70,0.12,0.12],[0.40,0.70,0.12,0.12],[0.70,0.70,0.12,0.12]
  ],
  capBoxes:[
   [0.23,0.22,0.12,0.12],[0.53,0.22,0.12,0.12],[0.83,0.22,0.12,0.12],
   [0.23,0.46,0.12,0.12],[0.53,0.46,0.12,0.12],[0.83,0.46,0.12,0.12],
   [0.23,0.70,0.12,0.12],[0.53,0.70,0.12,0.12],[0.83,0.70,0.12,0.12]
  ]}
];

let statusOcrState=null;

function extractBrightGlyphCell(ctx,w,h,box){
 const x0=Math.floor(box[0]*w),y0=Math.floor(box[1]*h);
 const bw=Math.max(8,Math.floor(box[2]*w)),bh=Math.max(8,Math.floor(box[3]*h));
 const d=ctx.getImageData(x0,y0,bw,bh).data;
 const tw=36,th=24;
 const mask=new Array(tw*th).fill(0);
 let hi=0;
 for(let y=0;y<th;y++){
  const sy=Math.min(bh-1,Math.floor((y+0.5)*bh/th));
  for(let x=0;x<tw;x++){
   const sx=Math.min(bw-1,Math.floor((x+0.5)*bw/tw));
   const k=(sy*bw+sx)*4;
   const lum=0.299*d[k]+0.587*d[k+1]+0.114*d[k+2];
   if(lum>165){mask[y*tw+x]=1;hi++}
  }
 }
 return {width:tw,height:th,mask,highlightRatio:hi/(tw*th)};
}

function extractStatusPanelInput(canvas,fileName,presetIdx){
 const preset=statusOcrPresets[presetIdx]||statusOcrPresets[0];
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const w=canvas.width,h=canvas.height;
 if(preset.mode==='ns2-panel'){
  const [x,y,vw,vh]=ns2Viewport(ctx,w,h);
  const boxes=preset.statBoxes.map(([rx,ry,rw,rh])=>[(x+rx*vw)/w,(y+ry*vh)/h,rw*vw/w,rh*vh/h]);
  const {panel:explicitStats,panelConfidences:explicitStatConfidences}=recognizeNs2Panel(ctx,w,h,boxes);
  return {fileName,imageWidth:w,imageHeight:h,explicitStats,explicitStatConfidences};
 }
 const statCells=preset.statBoxes.map(b=>extractBrightGlyphCell(ctx,w,h,b));
 const capCells=preset.capBoxes?preset.capBoxes.map(b=>extractBrightGlyphCell(ctx,w,h,b)):null;
 return {fileName,imageWidth:w,imageHeight:h,statCells,capCells};
}

function openStatusPanelOcr(){
 if(busy||savingAction||restoreBusy)return toast('请等待当前操作完成');
 statusOcrState=null;
 openP9Modal('角色状态面板截图识别（纯离线）',
  '<p class="hint">请核对角色基本值，手动扣除兵种、赋予等加成。上限沿用档案，未设置时默认 99。确认后才写入。</p>'+
  '<label>截图布局<select id="statusOcrPreset">'+statusOcrPresets.map((p,i)=>'<option value="'+i+'">'+txt(p.name)+'</option>').join('')+'</select></label>'+
  '<input id="statusOcrFile" type="file" accept="image/*" hidden>'+
  ocrPickerHtml(true)+
  '<div id="statusOcrOut" aria-live="polite"></div>');
}

async function analyzeStatusDataUrl(dataUrl,fileName){
 const out=el('statusOcrOut'),owner=s;
 const img=await decodeImage(dataUrl);
 if(owner!==s||!out||out!==el('statusOcrOut')||!el('p9Modal').open)return;
 const cv=document.createElement('canvas');
 cv.width=img.naturalWidth;cv.height=img.naturalHeight;
 cv.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0);
 img.removeAttribute('src');
 return runStatusOcrOnCanvas(cv,fileName)
}

async function runStatusOcrOnCanvas(canvas,fileName='status.png',presetOverride=null){
 const out=el('statusOcrOut');
 if(!out)return;
 out.innerHTML='<p class="hint">正在本机离线识别九维数值…</p>';
 try{
  const presetIdx=presetOverride!=null?presetOverride:+(el('statusOcrPreset')?.value||0);
  const payload=extractStatusPanelInput(canvas,fileName,presetIdx);
  const owner=s;
  const rep=await rpc('ocrStatus',payload);
  if(owner!==s||el('statusOcrOut')!==out||!el('p9Modal').open)return;
  statusOcrState={profileId:s.id,report:rep,photo:ocrReviewCopy(canvas,fileName)};
  renderStatusOcrResult();
  return rep;
 }catch(e){
  out.innerHTML='<p class="note">'+txt(e.message||'状态面板识别失败')+'</p>';
 }
}

function renderStatusOcrResult(){
 const out=el('statusOcrOut'),st=statusOcrState;
 if(!out||!st)return;
 const r=st.report;
 const curLim=effectiveLimits(s);
 const hasCaps=Array.isArray(r.caps);
 const warns=r.warnings?.length?'<div class="note">'+r.warnings.map(txt).join('<br>')+'</div>':'';
 const rows=names.map((n,i)=>{
  const v=r.stats[i],c=r.statConfidences[i];
  const low=v<0||c<70;
  const capV=hasCaps?r.caps[i]:(curLim?.caps?.[i]??99);
  const capLow=hasCaps&&(r.caps[i]<1||(r.capConfidences?.[i]||0)<70);
  return '<div class="stOcrRow'+(low||capLow?' stOcrLow':'')+'">'+
   '<div class="line"><b>'+n+'</b><small>'+(low?'⚠ 低置信/未知 ('+c+'%)':'置信 '+c+'%')+'</small></div>'+
   '<div class="grid two"><label>当前值<input type="number" inputmode="numeric" id="stOcrVal'+i+'" min="0" max="999" placeholder="?" value="'+(v>=0?v:'')+'"></label>'+
   '<label>上限<input type="number" inputmode="numeric" id="stOcrCap'+i+'" min="1" max="999" placeholder="?" value="'+(capV>=1?capV:'')+'"></label></div></div>';
 }).join('');
 out.innerHTML=ocrPhotoLink(st.photo,-1)+warns+'<div class="stOcrList">'+rows+'</div>'+
  '<label class="check7"><input type="checkbox" id="stOcrSyncBase" '+(s.seed==null&&!s.rows.length?'checked':'')+'>同时写入「反解起始属性」</label>'+
  '<div id="stOcrErr" class="hint" style="color:var(--brass)"></div>'+
  '<button type="button" class="primary cta" id="stOcrCommitBtn" onclick="commitStatusOcr()">确认写入当前角色面板</button>';
}

async function commitStatusOcr(){
 const st=statusOcrState;
 if(!st||st.profileId!==s.id||savingAction)return;
 try{
  const stats=names.map((n,i)=>{
   const raw=(el('stOcrVal'+i)?.value??'').trim();
   if(raw===''||!/^\d+$/.test(raw))throw Error('请核对并补全「'+n+'」当前值（0–999）');
   const v=+raw;if(v<0||v>999)throw Error(n+' 当前值须在 0–999 之间');
   return v;
  });
  const caps=names.map((n,i)=>{
   const raw=(el('stOcrCap'+i)?.value??'').trim();
   if(raw===''||!/^\d+$/.test(raw))throw Error('请核对并补全「'+n+'」上限（1–999）');
   const v=+raw;if(v<1||v>999)throw Error(n+' 上限须在 1–999 之间');
   if(v<stats[i])throw Error(n+' 上限不能低于当前值');
   return v;
  });
  const syncBase=!!el('stOcrSyncBase')?.checked;
  const pid=s.id;
  const ok=await commitArchive(cand=>{
   const p=cand.files.find(x=>x.id===pid);
   if(!p||cand.activeProfileId!==pid)return false;
   const prevLim=p.limits||{stock:null,tier:0,minimums:zero()};
   p.limits={...prevLim,stats,caps,minimums:(prevLim.minimums||zero()).map((m,i)=>Math.min(m,caps[i]))};
   if(syncBase)p.baseStats=stats.slice();
  },'状态面板截图写入前',{stay:true,onError:msg=>{if(el('stOcrErr'))el('stOcrErr').textContent=msg}});
  if(!ok)return;
  closeP9Modal();statusOcrState=null;render();
  toast('已写入角色九维当前面板与上限');
 }catch(e){
  if(el('stOcrErr'))el('stOcrErr').textContent=e.message;
 }
}
