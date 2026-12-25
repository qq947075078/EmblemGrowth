// Isolated package only. Tests P11 offline OCR canvas extraction, anomaly detection, confirmation-first import & group undo.
async function exerciseP11(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(s.rows.length===6&&s.demo){
   // Create fresh observation profile and run offline synthetic screenshot batch
   const a=fresh(false);a.unit=3;a.unitKey='U004';a.job=6;a.base=8;a.nick='P11QA';a.rates=[60,45,30,65,70,40,30,55,65];
   archive.files.push(a);archive.index=archive.files.length-1;archive.activeProfileId=a.id;s=a;
   await save('P11QA');go(0);openOcrImporter();
   const glyphs={'1':'00100011000010000100001000010001110','2':'01110100010000100110010001000011111','+':'00000001000010011111001000010000000'};
   function makePng(gains){
    const cv=document.createElement('canvas');cv.width=640;cv.height=360;
    const ctx=cv.getContext('2d');ctx.fillStyle='#102024';ctx.fillRect(0,0,640,360);
    ocrPresets[1].boxes.forEach(([rx,ry,rw,rh],i)=>{
     const g=gains[i];if(!g)return;
     const bx=Math.floor(rx*640),by=Math.floor(ry*360);
     ctx.fillStyle='#f8ffea';
     const draw=(ch,ox)=>{const b=glyphs[ch];for(let y=0;y<7;y++)for(let x=0;x<5;x++)if(b[y*5+x]==='1')ctx.fillRect(bx+ox+x*5,by+12+y*4,5,4)};
     draw('+',20);draw(g===2?'2':'1',56)
    });
    return cv.toDataURL('image/png')
   }
   await processOcrImages([
    {name:'U004-Lv08.png',dataUrl:makePng([0,1,0,1,0,0,0,1,0])},
    {name:'U004-Lv08-dup.png',dataUrl:makePng([0,1,0,1,0,0,0,1,0])},
    {name:'U004-Lv10.png',dataUrl:makePng([1,0,0,1,1,0,1,1,1])},
    {name:'U003-Lv11.png',dataUrl:makePng([1,1,1,1,1,1,0,1,1])}
   ],1);
   verify(ocrBatchState.report.duplicateCount===1&&ocrBatchState.report.missingLevels[0]===9&&ocrBatchState.report.mixedUnitCount===1,'anomalies');
   verify(s.rows.length===0,'previewZeroWrite');
   await commitOcrBatch(false);
   await until(()=>!savingAction&&s.rows.length===2,'imported2');
   status('P11-QA-OCR-IMPORT')
  }else{
   verify(s.rows.length===2&&s.seed===null,'persisted2');
   status('P11-QA-OCR-PERSIST')
  }
 }catch(e){status('P11-FAIL-'+e.message.slice(0,30))}
}
