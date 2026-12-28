// Run in mobile.cjs with --ux-workshop. All planning uses the .NET bridge and a local test database.
module.exports=async({page,assert,check,db})=>{
 const step=n=>page.click('.wsStepChip:nth-child('+n+')');
 const goal=name=>page.click('[data-ws-goal="'+name+'"]');
 const run=async()=>{
  await page.click('#wsRunBtn');
  await page.waitForFunction(()=>!wsState.running);
  assert.match(await page.innerText('#wsStatus'),/已完成路线计算/);
  assert(await page.isVisible('#wsTimeline'));
 };
 const read=async()=>({
  memory:await page.evaluate(()=>JSON.stringify(packArchive(archive))),
  disk:db.prepare('SELECT data FROM saves WHERE id=1').get().data,
  snapshots:db.prepare('SELECT COUNT(*) AS n FROM backups').get().n
 });
 const width=async n=>page.setViewportSize({width:n,height:n===320?660:790});
 await width(360);
 await page.evaluate(async()=>{
  const unit=catalog.units.findIndex((_,i)=>unitName(i)==='米迦艾拉'),job=catalog.jobs.findIndex(j=>j.name==='恶棍');
  const cfg={unit,job,animal:'',bond:0,bonus:0};
  Object.assign(s,cfg,{unitKey:catalog.units[unit].portrait,rates:await rpc('setup',cfg),
   demo:false,base:21,rows:[],floor:2,seed:1256413443,levels:10,tickets:10,swaps:0,swapMode:'none',
   verified:true,origin:'unique',weights:Array(9).fill(1),
   limits:{stock:[15,15,10,0],tier:0,stats:[40,19,11,18,14,17,11,10,16],caps:Array(9).fill(99),minimums:zero()}});
  s.kit={...draftKit(),stage:1,fame:7,route:2,jobs:[0,2,job]};
  await save('工作台独立用例');go(4)
 });
 const before=await read();
 await page.click('#homeOpenWorkshop');
 assert.equal(await page.locator('.wsGoalGrid [data-ws-goal]').count(),4);
 assert.equal(await page.isVisible('#wsW0'),false);
 await check('p47-quick-360');
 await width(320);
 await page.fill('#wsEnd','35');await page.fill('#wsTickets','20');
 await page.click('[data-ws-preset="phys"]');
 assert.equal(await page.inputValue('#wsEnd'),'35');
 assert.equal(await page.inputValue('#wsTickets'),'20');
 await goal('target');
 await page.fill('#wsT1','30');await page.check('#wsHard1');
 await goal('weighted');await goal('target');
 assert.equal(await page.inputValue('#wsT1'),'30');assert(await page.isChecked('#wsHard1'));
 await check('p47-target-320');
 await goal('weighted');
 await page.click('#wsAdvBtn');await step(3);
 await page.click('#wsForm .wsFold summary');
 await page.fill('#wsW4','8');
 assert.equal(await page.locator('[data-ws-preset][aria-pressed="true"]').count(),0);
 await step(4);
 await page.selectOption('#wsSwapMode','all');await page.fill('#wsSwaps','15');
 await step(5);
 assert.equal(await page.inputValue('#wsEnd'),'35');
 assert.equal(await page.inputValue('#wsTickets'),'20');
 await step(6);await check('p47-confirm-320');
 assert.deepEqual(await read(),before);
 console.log('PASS quick goal, preset, attribute target, budget and wizard edits survive navigation without saving');
 await step(7);await run();
 assert.match(await page.innerText('.wsDifference'),/少考 4 次.*多换职 11 次/);
 assert.match(await page.innerText('.wsBaseline'),/仅用已取得职业.*264 分/);
 assert.equal(await page.locator('#wsTimeline details.tlGroup[open]').count()<=2,true);
 await check('p48-forecast-320');
 const compare=async route=>{
  await page.click('.wsCompare summary');
  const rows=await page.locator('.wsCompare tbody tr').evaluateAll(list=>list.map(tr=>Array.from(tr.cells,c=>c.textContent)));
  const data=await page.evaluate(()=>{
   const {forecast,plan}=wsState.routes;
   return {names,forecast:forecast.endPanel,plan:plan.endPanel}
  });
  assert.equal(rows.length,12);
  assert.deepEqual(rows.slice(0,3).map(row=>row[0]),['力量','速度','技巧']);
  const sign=route==='forecast'?1:-1;
  for(const [label,a,b,d] of rows.slice(0,9)){
   const index=data.names.indexOf(label);
   assert.equal(+a,data.forecast[index]);assert.equal(+b,data.plan[index]);
   assert.equal(+d,sign*(a-b)||0)
  }
  assert.deepEqual(rows.slice(-3).map(row=>+row[3]),[-6,-4,11].map(x=>x*sign))
 };
 await compare('forecast');await check('p48-compare-320');
 assert.equal(await page.isVisible('.wsVizFold .vizStatRow'),false);
 await page.click('.wsVizFold summary');assert(await page.isVisible('.wsVizFold .vizStatRow'));
 await page.click('[data-ws-route="plan"]');await compare('plan');
 assert.match(await page.innerText('.wsBaseline'),/当前配置直接升级/);
 await width(390);await page.evaluate(()=>{document.body.classList.add('night');el('wsOutput').scrollIntoView()});
 await check('p48-compare-night-390');
 await page.evaluate(()=>document.body.classList.remove('night'));
 await step(8);
 const original=await page.evaluateHandle(()=>wsState.result);
 await run();
 assert(await page.evaluate(prev=>wsState.result!==prev&&wsState.result.routeKind==='plan',original));
 assert.deepEqual(await read(),before);
 console.log('PASS paired route deltas, baseline definitions, progressive detail and real recalculation on step eight');
 await step(4);await page.click('#wsForm [onclick="wsEditKit()"]');
 // Populate the test kit so the eligible pool extends the set of owned jobs.
 await page.evaluate(()=>document.querySelectorAll('#accessJobs [data-confirmed]:enabled').forEach(c=>c.checked=true));
 await page.click('#saveKit');
 await page.waitForSelector('#wsForm .wsStepChip.active');
 assert.equal(await page.innerText('.wsStepChip.active span'),'篇章');
 assert.equal(await page.inputValue('#wsSwaps'),'15');
 await step(5);
 assert.equal(await page.inputValue('#wsEnd'),'35');
 assert.equal(await page.inputValue('#wsTickets'),'20');
 assert.equal(await page.evaluate(()=>wsState.weights[4]),8);
 assert.equal(await page.isVisible('#wsTimeline'),false);
 console.log('PASS kit save returns to the same step with unsaved overrides and invalidates stale results');
 const afterKit=await read();
 await page.click('#wsQuickBtn');
 await goal('unlimited');await page.click('[data-ws-preset="mag"]');
 assert.equal(await page.isVisible('#wsTickets'),false);
 await page.fill('#wsEnd','27');
 const inputs=await page.locator('#wsScope option').evaluateAll(options=>options.map(o=>o.value));
 assert.deepEqual(inputs,['current','kit','all']);
 const routes=[];
 for(const scope of inputs){
  await page.selectOption('#wsScope',scope);
  await run();
  const trial=await page.evaluate(()=>({
   scope:wsState.scope,weights:wsState.weights,limited:wsState.result.limited,
   rows:wsState.result.rows.map(r=>[r.config.job,r.extraExams,r.step.gains,r.step.next])
  }));
  assert.equal(trial.scope,scope);assert(trial.limited);
  assert.equal(trial.rows.length,6);
  routes.push(trial.rows);
  await page.evaluate(({weights,scope})=>{
   go(10);el('freeLevels').value='6';el('freeScope').value=scope;
   weights.forEach((v,i)=>el('freeW'+i).value=v)
  },trial);
  await page.click('#runFree');
  await page.waitForFunction(()=>freeSession?.rows.length===6&&!freeSession.running);
  assert.deepEqual(trial.rows,await page.evaluate(()=>freeSession.rows.map(r=>[r.config.job,r.wait,r.step.gains,r.step.next])));
  await page.evaluate(()=>go(12));assert.equal(await page.inputValue('#wsScope'),scope)
 }
 assert.notDeepEqual(routes[0],routes[2]);
 await page.click('#wsAdvBtn');await step(4);
 assert.equal(await page.inputValue('#wsScope'),'all');
 await page.selectOption('#wsScope','current');await step(8);await run();
 assert.deepEqual(routes[0],await page.evaluate(()=>wsState.result.rows.map(r=>[r.config.job,r.extraExams,r.step.gains,r.step.next])));
 assert.deepEqual(await read(),afterKit);
 console.log('PASS current, owned and all scopes match dedicated free planning first pass including waits and next seeds');
 await page.click('#wsQuickBtn');await goal('staged');
 await page.fill('#wsEnd','35');
 if(!await page.isVisible('#wsAddPoint'))await page.click('#wsAdvancedFold > summary');
 await page.click('#wsAddPoint');
 await page.fill('#wsPtLv0','29');await page.fill('#wsPtFame0','9');
 await page.fill('#wsEnd','25');await page.click('#wsRunBtn');
 assert.match(await page.innerText('#wsStatus'),/节点须低于目标等级/);
 await page.fill('#wsEnd','36');await page.click('[data-ws-preset="tank"]');
 assert.equal(await page.inputValue('#wsPtLv0'),'29');assert.equal(await page.inputValue('#wsPtFame0'),'9');
 assert.deepEqual(await read(),afterKit);
 console.log('PASS a temporary shorter goal warns and retains future milestone details');
 await page.fill('#wsEnd','25');await page.fill('#wsPtLv0','23');
 await page.check('#wsExtraExam');await page.selectOption('#wsExtraTier','1');
 await page.click('#wsAdvancedFold details.wsFold summary');
 await page.fill('#wsStT1','19');await page.check('#wsStHard1');
 await run();
 const saveTrial=async name=>{
  await page.click('#wsSavePlanBtn');await page.fill('#spNameInput',name);await page.click('#spConfirmSave');
  await page.waitForFunction(n=>!savingAction&&savedPlansOf().some(p=>p.name===n),name);
 };
 await saveTrial('节点条件');
 await page.uncheck('#wsExtraExam');await page.selectOption('#wsExtraTier','0');
 await page.click('#wsAdvancedFold details.wsFold summary');
 await page.uncheck('#wsStHard1');await page.fill('#wsStT1','20');
 await page.click('[data-ws-preset="phys"]');
 await run();await saveTrial('另一方向');
 await page.locator('[data-sp-cmp]').first().check();await page.locator('[data-sp-cmp]').last().check();
 assert.match(await page.innerText('#wsPlanCompare'),/权重不同[\s\S]*按首列权重/);
 await page.locator('[data-sp-load]').first().click();await page.waitForFunction(()=>!!wsState.result&&!wsState.running);
 assert.deepEqual(await page.evaluate(()=>[wsState.stagedTargets[1],wsState.stagedHard,wsState.allowExtraExam,wsState.extraExamTier]),[19,[1],true,1]);
 await page.click('#wsRestoreOrig');
 assert.deepEqual(await page.evaluate(()=>[wsState.stagedTargets[1],wsState.stagedHard,wsState.allowExtraExam,wsState.extraExamTier]),[20,[],false,0]);
 console.log('PASS saved staged criteria, jump budget, mixed weights comparison and full draft restoration')
};
