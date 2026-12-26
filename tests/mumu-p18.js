// P18 isolated package.
async function exerciseP18(){
 const verify=(ok,name)=>{if(!ok)throw Error(name)};
 async function until(test,name){
  for(let i=0;i<150;i++){if(test())return;await new Promise(r=>setTimeout(r,80))}
  throw Error(name)
 }
 const status=t=>{el('title').textContent=t;el('sub').textContent=t};
 try{
  await until(()=>typeof archive!=='undefined'&&archive?.schemaVersion===2&&s,'boot');
  if(s.nick!=='P18'){
   s.nick='P18';s.seed=null;s.rows=[];s.baseStats=null;await save('QA');go(0);
   openOcrImporter();
   const img=await decodeImage('data:image/jpeg;base64,QA_SAMPLE');
   const cv=document.createElement('canvas');cv.width=img.width+96;cv.height=img.height+96;
   const c=cv.getContext('2d');c.fillRect(0,0,cv.width,cv.height);
   const dark=cv.toDataURL();c.globalAlpha=.75;c.drawImage(img,48,48);
   await processOcrImages([{name:'screen.png',dataUrl:cv.toDataURL()},{name:'hidden.png',dataUrl:dark}],0);
   const [a,b]=ocrBatchState.edits;
   verify(a.levelBefore===12&&a.gains.join()==='0,0,1,1,0,0,0,0,0','gains');
   verify(a.panel?.join()==='35,18,6,15,10,11,4,11,10','panel');
   verify(!b.selected&&b.gains.every(v=>v===-1)&&!s.rows.length,'occluded');
   await commitOcrBatch(false);await writing;verify(s.rows.length===1&&s.base===12,'save');
   status('P18-QA-OCR-IMAGE')
  }else{
   verify(s.rows.length===1&&s.base===12&&s.baseStats?.join()==='35,18,5,14,10,11,4,11,10','reload');
   status('P18-QA-OCR-RESTART')
  }
 }catch(e){status('P18-FAIL-'+e.message.slice(0,30))}
}
