'use strict';
// Use real compositor input. Dispatching a DOM TouchEvent cannot trigger native scrolling.
module.exports=async({page,assert,check})=>{
 const cdp=await page.context().newCDPSession(page);
 const scroll=()=>page.evaluate(()=>scrollY);
 const swipe=async(x,from,to)=>{
  const touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y==null?[]:[{x,y}]});
  await touch('touchStart',from);
  for(let i=1;i<=10;i++){
   await touch('touchMove',Math.round(from+(to-from)*i/10));
   await page.waitForTimeout(16)
  }
  await page.waitForTimeout(105);
  await touch('touchEnd');
  await page.waitForTimeout(160)
 };
 const wheel=async(x,y,dy)=>{
  await page.mouse.move(x,y);await page.mouse.wheel(0,dy);await page.waitForTimeout(160)
 };
 await page.setViewportSize({width:360,height:640});
 await page.evaluate(()=>{go(5);scrollTo(0,160)});
 const start=await scroll();
 assert(start>0&&await page.evaluate(()=>document.scrollingElement.scrollHeight-innerHeight-scrollY>220));
 await page.evaluate(()=>openP9Modal('滑动核对',Array.from({length:40},(_,i)=>'<p>第 '+(i+1)+' 行 · 检查剩余证书与考试资格</p>').join('')));
 const pos=()=>page.evaluate(()=>el('p9Modal').scrollTop);
 const edge=()=>page.evaluate(()=>{const d=el('p9Modal');d.scrollTop=d.scrollHeight;return d.scrollTop});
 await swipe(184,485,210);
 assert(await pos()>0,'long dialog scrolls');
 assert.equal(await scroll(),start,'normal inner scroll');
 const end=await edge();
 await swipe(180,487,217);
 const after=await scroll();
 console.log('Bottom edge touch: page',start,'->',after,'dialog',end,'->',await pos());
 assert.equal(after,start,'bottom overscroll must not move the background');
 await page.evaluate(()=>el('p9Modal').scrollTop=0);
 await swipe(186,218,464);assert.equal(await scroll(),start,'top edge');
 await wheel(170,200,-420);assert.equal(await scroll(),start,'wheel at top edge');
 await wheel(3,300,410);assert.equal(await scroll(),start,'wheel on backdrop');
 await swipe(3,500,226);assert.equal(await scroll(),start,'touch on backdrop');
 console.log('PASS scrollable dialog, edges, backdrop, touch and wheel');
 // The small confirmation and OCR viewer both sit above the reusable dialog.
 await page.evaluate(()=>{el('p9Modal').scrollTop=270;ask('确认修改？','检查点会保留。',()=>{})});
 const behind=await pos();
 await swipe(173,367,255);await wheel(3,307,-400);
 assert.equal(await pos(),behind,'underlying dialog while confirmation open');
 assert.equal(await scroll(),start);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!el('dialog').open&&el('p9Modal').open);
 await swipe(4,480,210);assert.equal(await scroll(),start,'closing nested dialog must keep lock');
 await page.evaluate(()=>{
  statusOcrState={photo:{url:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==',name:'测试截图'}};
  openOcrViewer(-1)
 });
 await page.click('#ocrViewerZoom');await swipe(175,455,210);
 assert.equal(await scroll(),start);assert.equal(await pos(),behind);
 await page.click('#ocrViewerClose');await page.waitForFunction(()=>!el('ocrViewer'));
 await wheel(3,337,320);assert.equal(await scroll(),start);
 await page.evaluate(()=>{closeP9Modal();ask('删除选中档案？','仅验证关闭行为。',()=>{})});
 await swipe(164,361,235);assert.equal(await scroll(),start,'short dialog handed off from a long one');
 await page.locator('#dialog button').first().click();
 assert.equal(await scroll(),start,'cancel keeps original position');
 await swipe(163,500,229);assert(await scroll()>start,'background scroll resumes');
 console.log('PASS nested confirmation, Escape, dynamic OCR preview, same-frame replacement, cancel and unlock');

 // Use the real progress form, including a short landscape viewport.
 await page.setViewportSize({width:844,height:390});
 await page.evaluate(()=>{s.seed=1266728945;s.verified=true;go(5);scrollTo(0,140);openProgressSync()});
 const formY=await scroll();
 assert(formY>0);
 await swipe(430,290,92);assert(await pos()>0);
 await edge();await swipe(428,294,100);
 assert.equal(await scroll(),formY,'progress form boundary');
 await check('p51-progress');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!el('p9Modal').open);
 assert.equal(await scroll(),formY);
 console.log('PASS progress recovery dialog, landscape');
 // Exercise screen-specific scroll regions and the soft keyboard resize handler.
 await page.setViewportSize({width:320,height:568});
 await page.evaluate(()=>{setup();scrollTo(0,98);showRoster()});
 await page.waitForFunction(()=>el('matchesList').scrollHeight>el('matchesList').clientHeight);
 const rosterY=await scroll();
 await check('p51-roster');
 const list=page.locator('#matchesList'),rect=await list.boundingBox();
 const mid=Math.round(rect.x+rect.width/2),top=Math.round(rect.y+15),bottom=Math.round(rect.y+rect.height-15);
 await swipe(mid,bottom,top);
 assert(await list.evaluate(d=>d.scrollTop>0),'roster still scrolls');
 await list.evaluate(d=>d.scrollTop=d.scrollHeight);
 await swipe(mid,bottom,top);assert.equal(await scroll(),rosterY);
 await page.click('#query');await page.setViewportSize({width:320,height:355});
 await page.waitForFunction(()=>document.documentElement.classList.contains('ime'));
 await check('p51-keyboard');
 const search=await page.locator('#query').boundingBox();
 assert(search.y>=0&&search.y+search.height<=355);
 await page.setViewportSize({width:320,height:568});await page.waitForTimeout(310);
 await page.click('#roster .text');assert.equal(await scroll(),rosterY);
 await page.evaluate(()=>chooseJob('job'));await check('p51-job');
 await swipe(3,439,158);assert.equal(await scroll(),rosterY);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
 assert.equal(await scroll(),rosterY);
 console.log('PASS roster list, keyboard resize, job picker and position restore');
 // Cover WebViews which must use the attribute observer instead of :has().
 await page.addInitScript(()=>{
  const supports=CSS.supports.bind(CSS);
  CSS.supports=(...args)=>args[0]==='selector(:has(*))'?false:supports(...args)
 });
 await page.reload();await page.waitForSelector('#nextButton');
 await page.evaluate(()=>{
  go(5);scrollTo(0,130);openP9Modal('分支库存','<p>无缺口</p>');
  const sheet=document.createElement('dialog');sheet.id='temporarySheet';document.body.append(sheet);sheet.showModal()
 });
 const fallbackLock=()=>page.evaluate(()=>document.documentElement.classList.contains('modalOpen'));
 assert(await fallbackLock());
 await page.evaluate(()=>el('temporarySheet').remove());assert(await fallbackLock());
 await page.evaluate(()=>{closeP9Modal();ask('离开当前页？','确认后返回首页。',()=>go(4))});
 assert(await fallbackLock());
 await page.click('#yes');await page.waitForFunction(()=>tab===4&&!document.querySelector('dialog[open]'));
 assert(!await fallbackLock());assert.equal(await scroll(),0,'navigation retains its own scroll reset');
 console.log('PASS legacy fallback, removal and intentional page navigation');
};
