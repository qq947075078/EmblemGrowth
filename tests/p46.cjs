// P44/P46 • run with node tests/mobile.cjs --ux-capture.
// Every write goes to the mobile harness's private test database.
module.exports=async({page,assert,check,db})=>{
 const disk=()=>db.prepare('SELECT data FROM saves WHERE id=1').get().data;
 const fail=()=>db.exec("CREATE TRIGGER capture_fault BEFORE INSERT ON saves BEGIN SELECT RAISE(ABORT,'隔离测试写入失败'); END");
 const recover=()=>db.exec('DROP TRIGGER capture_fault');
 const ready=async()=>page.waitForFunction(()=>!savingAction);
 const tap=i=>page.click('#recordTap'+i);
 const view=async(width,height)=>page.setViewportSize({width,height});
 const frame=async(name,selector)=>{
  await page.evaluate(()=>el('toast').hidden=true);
  if(selector)await page.locator(selector).evaluate(x=>x.scrollIntoView({block:'start'}));
  await check('p46-'+name);
  assert(await page.evaluate(()=>!el('p9Modal').open||el('p9Modal').scrollWidth<=el('p9Modal').clientWidth+1));
 };
 await page.evaluate(async()=>{
  Object.assign(s,{demo:false,base:16,rows:[],floor:2});
  await save('手填前');go(0)
 });
 const start=disk();
 await view(320,568);
 assert(await page.evaluate(()=>el('openOcrBtn').getBoundingClientRect().bottom<el('nav').getBoundingClientRect().top));
 assert.match(await page.innerText('#recordBase'),/起始属性 · Lv\.16/);
 await frame('narrow');
 await view(390,844);
 await tap(0);await tap(1);
 await page.locator('#recordTap2').dispatchEvent('contextmenu');await tap(2);
 assert.equal(await page.evaluate(()=>ob[2]),-1);
 await page.getByText('清空本次',{exact:true}).click();
 await tap(0);await tap(1);await frame('ready');
 fail();await page.click('#saveObservation');await ready();
 assert.equal(disk(),start);
 assert.deepEqual(await page.evaluate(()=>[s.rows.length,lv(),ob.slice(0,2)]),[0,16,[1,1]]);
 assert.match(await page.innerText('#recordNotice'),/保留/);await frame('save-failed');
 recover();
 await page.evaluate(()=>{el('saveObservation').click();el('saveObservation').click()});await ready();
 assert.deepEqual(await page.evaluate(()=>[s.rows.length,lv(),ob.some(Boolean)]),[1,17,false]);
 await page.reload();await page.waitForSelector('#nextButton');await page.evaluate(()=>go(0));
 assert.deepEqual(await page.evaluate(()=>s.rows),[[1,1,0,0,0,0,0,0,0]]);
 const one=disk();
 await page.click('#recordHistory .row button');await tap(4);
 fail();await page.click('#saveObservation');await ready();
 assert.equal(disk(),one);
 assert.deepEqual(await page.evaluate(()=>[editing,s.rows[0][4],ob[4]]),[0,0,1]);
 recover();await page.click('#saveObservation');await ready();
 assert.deepEqual(await page.evaluate(()=>[editing,s.rows.length,s.rows[0][4]]),[-1,1,1]);
 const edited=disk();
 fail();await page.getByText('撤回最后一次',{exact:true}).click();await page.click('#yes');await ready();
 assert.equal(disk(),edited);assert.equal(await page.evaluate(()=>s.rows.length),1);
 recover();await page.getByText('撤回最后一次',{exact:true}).click();await page.click('#yes');await ready();
 assert.equal(await page.evaluate(()=>s.rows.length),0);
 await page.evaluate(()=>{s.floor=0;render()});await page.click('#saveObservation');
 assert(await page.isVisible('#dialog'));assert.equal(await page.evaluate(()=>s.rows.length),0);
 await page.click('#yes');await ready();
 assert.deepEqual(await page.evaluate(()=>s.rows),[Array(9).fill(0)]);
 console.log('PASS P44 SQLite append/edit/undo failures, draft retention, double click, restart, no-floor zero growth');
 await page.evaluate(async()=>{
  Object.assign(s,{seed:1266728945,verified:true,floor:2,rows:[],base:16});
  await save('观察前');go(0)
 });
 const seeded=disk();
 fail();await page.getByText('返回观测模式',{exact:true}).click();await page.click('#yes');await ready();
 assert.equal(disk(),seeded);assert.equal(await page.evaluate(()=>s.seed),1266728945);
 recover();
 const fixture=await page.evaluate(async()=>{
  const rates=await rpc('setup',{...current(s),unit:s.unit});
  const stream=await rpc('plan',{seed:s.seed,rates,levels:12,tickets:0,weights:s.weights,floor:s.floor});
  const steps=stream.route.steps;
  openProgressSync();
  return {rows:steps.slice(5,7).map(st=>st.gains),before:steps[5].seed,after:steps[7].seed}
 });
 await page.fill('#syncLevel','20');await page.fill('#syncMin','1');await page.fill('#syncMax','1');
 assert(await page.isVisible('#syncTap0'));assert(!await page.isVisible('#syncRows'));
 assert.match(await page.innerText('#syncTapAddBtn'),/零涨点/);
 const held=page.locator('#syncTap0');const c=await held.boundingBox();
 assert(c);
 await held.scrollIntoViewIfNeeded();
 const rect=await held.boundingBox();
 await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.waitForTimeout(560);await page.mouse.up();
 assert.equal(await page.evaluate(()=>syncTapOb[0]),-1);
 await page.click('#syncTap1');await page.click('#syncTap1');await page.click('#syncTapAddBtn');
 assert.equal(await page.inputValue('#syncRows'),'?20000000');
 await page.click('#syncEditLast');
 assert.deepEqual(await page.evaluate(()=>syncTapOb.slice(0,2)),[-1,2]);
 await page.click('#syncClearTap');
 await page.click('#syncTap1');
 await page.fill('#syncLevel','98');
 await page.locator('#syncCodes summary').click();
 await page.fill('#syncRows','110000000');
 await page.click('#findProgress');
 assert.match(await page.innerText('#syncMatches'),/清空本次点选/);
 assert(await page.isVisible('#syncClearTap'));
 await page.click('#syncClearTap');assert(await page.isDisabled('#syncTapAddBtn'));
 await page.fill('#syncRows','');
 await page.locator('#syncCodes summary').click();
 await page.fill('#syncLevel','20');
 for(const row of fixture.rows){
  for(let i=0;i<9;i++)for(let j=0;j<row[i];j++)await page.click('#syncTap'+i);
  await page.click('#syncTapAddBtn')
 }
 assert.equal(await page.inputValue('#syncRows'),fixture.rows.map(row=>row.join('')).join('\n'));
 assert.equal(await page.inputValue('#syncKeep'),'');
 assert.match(await page.innerText('#syncSummary'),/Lv\.20.*Lv\.22/);
 await page.click('#findProgress');
 assert.match(await page.innerText('#syncMatches'),/请先确认/);
 assert(!await page.isVisible('#useSync'));assert.equal(disk(),seeded);
 await page.selectOption('#syncKeep','0');
 await page.selectOption('#syncMode','1');assert.equal(await page.inputValue('#syncKeep'),'');
 await page.selectOption('#syncMode','0');assert.equal(await page.inputValue('#syncKeep'),'');
 await page.selectOption('#syncKeep','0');await page.click('#findProgress');
 await page.waitForFunction(()=>el('syncMatches').textContent&&!el('syncMatches').textContent.includes('正在比对'));
 assert(await page.isVisible('#useSync'),await page.innerText('#syncMatches'));
 assert.deepEqual(await page.evaluate(()=>[syncDraft.result.r.level,syncDraft.result.r.matches[0].seed]),[20,fixture.before]);
 await frame('recovery','#syncByRows');
 await view(320,568);await page.evaluate(()=>document.body.classList.add('night'));
 await frame('recovery-night','#syncTapDetails');
 await page.click('#syncCodes summary');await page.fill('#syncRows',fixture.rows[0].join(''));
 assert.equal(await page.inputValue('#syncKeep'),'');assert(!await page.isVisible('#useSync'));
 await page.fill('#syncRows',fixture.rows.map(x=>x.join('')).join('\n'));
 await page.selectOption('#syncKeep','1');await page.click('#findProgress');await page.waitForSelector('#useSync');
 await frame('recovery-result','#syncDecision');
 assert.deepEqual(await page.evaluate(()=>[syncDraft.result.r.level,syncDraft.result.r.matches[0].seed]),[22,fixture.after]);
 assert.equal(disk(),seeded);
 fail();await page.click('#useSync');await ready();
 assert(await page.isVisible('#syncSaveError'));
 assert.equal(await page.inputValue('#syncKeep'),'1');assert.equal(disk(),seeded);
 assert.equal(await page.evaluate(()=>s.seed),1266728945);
 recover();
 await page.evaluate(()=>{el('useSync').click();el('useSync').click()});
 await page.waitForFunction(()=>!savingAction&&s.trial);
 assert.equal(await page.evaluate(()=>archive.files.filter(p=>p.nick?.startsWith('续算 · ')).length),1);
 assert.deepEqual(await page.evaluate(()=>[lv(),s.seed,s.tickets,s.kit.jobs.length,archive.files[0].seed]),[22,fixture.after,0,1,1266728945]);
 console.log('PASS P46 long press, editable observations, explicit position, range invalidation, rolled-back vs retained trial, original unchanged');
};
