// Real NS2 screenshot OCR verification script across ALL collected real NS2 batches:
//   1. Esmeralda (U011 飞鸵兵, Lv.12->17, 5 screenshots in docs/实机样本/截图)
//   2. Michaela  (U012 猎兵,   Lv.11->16, 5 screenshots in docs/实机样本/截图/米加艾拉)
// Deliberately feeds each batch in SCRAMBLED order with anonymized filenames to verify
// pixel-level LEVEL UP XX recognition, auto-sorting, 9-stat gain OCR, 9-stat panel OCR, and baseStats derivation.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const presetArg = process.argv.includes('--preset') ? Number(process.argv[process.argv.indexOf('--preset') + 1]) : 0;

const suites = [
  {
    name: 'Esmeralda_U011_Lv12-17',
    dir: path.join(root, 'docs/实机样本/截图'),
    unitKey: 'U011',
    baseLevel: 12,
    rates: [65, 55, 20, 45, 35, 45, 30, 40, 30],
    expectedBase: [35, 18, 5, 14, 10, 11, 4, 11, 10],
    truth: [
      { lvBefore: 12, gains: [0,0,1,1,0,0,0,0,0], panel: [35,18,6,15,10,11,4,11,10] },
      { lvBefore: 13, gains: [1,1,0,0,0,1,0,0,0], panel: [36,19,6,15,10,12,4,11,10] },
      { lvBefore: 14, gains: [1,1,0,1,0,0,1,1,0], panel: [37,20,6,14,10,12,5,12,10] },
      { lvBefore: 15, gains: [1,1,0,0,0,0,0,1,0], panel: [38,21,6,16,10,12,5,13,10] },
      { lvBefore: 16, gains: [1,1,0,0,1,1,0,1,0], panel: [39,22,6,16,11,13,5,14,10] }
    ]
  },
  {
    name: 'Michaela_U012_Lv11-16',
    dir: path.join(root, 'docs/实机样本/截图/米加艾拉'),
    unitKey: 'U012',
    baseLevel: 11,
    rates: [60, 45, 30, 50, 45, 40, 25, 30, 40],
    expectedBase: [31, 16, 6, 10, 10, 10, 6, 7, 12],
    truth: [
      { lvBefore: 11, gains: [1,0,0,0,0,1,0,0,0], panel: [32,16,6,10,10,11,6,7,12] },
      { lvBefore: 12, gains: [1,1,1,1,1,1,1,0,0], panel: [33,17,7,11,11,12,7,7,12] },
      { lvBefore: 13, gains: [1,0,0,0,0,1,0,0,1], panel: [34,17,7,11,11,13,7,7,13] },
      { lvBefore: 14, gains: [1,1,0,1,0,1,1,1,1], panel: [35,18,7,12,11,14,8,8,14] },
      { lvBefore: 15, gains: [1,0,1,0,0,1,0,1,0], panel: [36,18,8,12,11,15,8,9,14] }
    ]
  }
];

(async () => {
  const app = spawn(process.env.EG_DOTNET || 'dotnet', [path.join(root, 'tests/bin/Release/net10.0/Checks.dll'), '--bridge'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const pending = [];
  createInterface({ input: app.stdout }).on('line', l => pending.shift()(JSON.parse(l)));
  const send = p => new Promise((res, rej) => { pending.push(x => x.error ? rej(Error(x.error)) : res(x.result)); app.stdin.write(JSON.stringify(p) + '\n'); });

  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.EG_CHROME || undefined });
    const page = await browser.newPage();
    const ocrCode = fs.readFileSync(path.join(root, 'src/App/ocr.js'), 'utf8');
    await page.setContent('<!doctype html><html><body><script>let uidSeq=0;const uid=p=>p+"_"+(++uidSeq);\n' + ocrCode + '</script></body></html>');

    const stress=process.argv.includes('--stress');
    for(const variant of stress?['original','dim','scaled','jpeg','bars','combined']:['original']){
    let wrong=0,unknown=0;
    let allLv = 0, allStat = 0, allPanel = 0, allRows = 0, allTotal = 0, allImgs = 0;
    for (const suite of suites) {
      if (!fs.existsSync(suite.dir)) continue;
      const files = fs.readdirSync(suite.dir).filter(f => /\.(jpg|jpeg|png)$/i.test(f)).sort();
      if (files.length < suite.truth.length) continue;

      const scramble = [4, 1, 3, 0, 2];
      const images = scramble.map((idx, pos) => ({
        name: 'picked_' + pos + '.jpg',
        dataUrl: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(suite.dir, files[idx])).toString('base64')
      }));

      const t0 = Date.now();
      const rawFrames = await page.evaluate(async ({ images, presetIdx, variant }) => {
        const out = [];
        for (const item of images) {
          let img = await decodeImage(item.dataUrl);
          if(variant!=='original'){
            const combined=variant==='combined';
            const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
            const scale=variant==='scaled'||combined?0.75:1;
            const border=variant==='bars'||combined?48:0;
            const w=Math.round(img.width*scale),h=Math.round(img.height*scale);
            cv.width=w+border*2;cv.height=h+border*2;ctx.fillRect(0,0,cv.width,cv.height);
            if(variant==='dim'||combined)ctx.filter='brightness(75%)';
            ctx.drawImage(img,border,border,w,h);
            img=variant==='jpeg'||combined?await decodeImage(cv.toDataURL('image/jpeg',0.7)):cv
          }
          const { raw } = extractFrameFeatures(img, item.name, presetIdx, {});
          out.push(raw);
        }
        return out;
      }, { images, presetIdx: presetArg, variant });

      const report = await send({
        op: 'ocrBatch',
        targetUnitKey: suite.unitKey,
        baseLevel: suite.baseLevel,
        combinedRates: suite.rates,
        floor: 2,
        frames: rawFrames,
        confidenceThreshold: 70
      });
      const elapsed = Date.now() - t0;

      let lvOk = 0, statOk = 0, panelOk = 0, rowOk = 0, totalStats = 0;
      console.log(`=== ${suite.name} (${elapsed}ms) ===`);
      for (let idx = 0; idx < suite.truth.length; idx++) {
        const f = report.frames.find(r=>r.fileName===images[scramble.indexOf(idx)].name);
        if(f!==report.frames[idx])throw Error('Incorrect level ordering');
        const t = suite.truth[idx];
        const lMatch = f.levelBefore === t.lvBefore;
        if (lMatch) lvOk++;
        let rOk = true;
        for (let i = 0; i < 9; i++) {
          totalStats++;
          if (f.gains[i] === t.gains[i]) statOk++; else {rOk=false;if(f.gains[i]<0)unknown++;else wrong++}
          if (f.panel && f.panel[i] === t.panel[i]) panelOk++; else rOk=false;
        }
        if (rOk && lMatch) rowOk++;
        console.log(`  #${idx + 1} ${f.fileName} lv=${f.levelBefore}->${f.levelBefore != null ? f.levelBefore + 1 : '?'}(conf=${f.levelConfidence}%) gains=[${f.gains.join(',')}] panel=[${(f.panel || []).join(',')}] ${rOk && lMatch ? 'PASS' : 'DIFF'}`);
      }
      const first = report.frames[0];
      console.log('Minimum panel confidence',Math.min(...report.frames.flatMap(f=>f.panelConfidences)),'first', Math.min(...first.panelConfidences));
      const derivedBase = (first.panel||[]).map((v, i) => v - first.gains[i]);
      const baseOk = JSON.stringify(derivedBase) === JSON.stringify(suite.expectedBase);
      console.log(`  BASE=[${derivedBase.join(',')}] ${baseOk ? 'PASS' : 'DIFF'}`);
      allLv += lvOk; allStat += statOk; allPanel += panelOk; allRows += rowOk; allTotal += totalStats; allImgs += suite.truth.length;
      if (lvOk !== suite.truth.length || statOk !== totalStats || panelOk !== totalStats || !baseOk) {
        throw Error(`Suite ${suite.name} did not achieve 100%`);
      }
    }
    if(allImgs!==10)throw Error('Expected both 5-image suites');
    console.log(`TOTAL variant=${variant} wrong=${wrong} unknown=${unknown} preset=${presetArg} imgs=${allImgs} lv_ok=${allLv}/${allImgs} stat_ok=${allStat}/${allTotal} (${(allStat * 100 / allTotal).toFixed(1)}%) panel_ok=${allPanel}/${allTotal} (${(allPanel * 100 / allTotal).toFixed(1)}%) row_ok=${allRows}/${allImgs}`);
    }
  } finally {
    if (browser) await browser.close();
    app.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
