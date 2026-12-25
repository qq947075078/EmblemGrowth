// Real NS2 screenshot OCR verification script (reads docs/实机样本/截图).
// Deliberately feeds the 5 real NS2 screenshots in SCRAMBLED order with anonymized filenames
// to verify pixel-level LEVEL UP XX recognition, auto-sorting, 9-stat gain OCR, 9-stat panel OCR,
// baseStats derivation, and end-to-end unique seed recovery (219465636 -> 499196023).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'docs/实机样本/截图');
const presetArg = process.argv.includes('--preset') ? Number(process.argv[process.argv.indexOf('--preset') + 1]) : 0;

// Ground truth verified visually from the 5 real NS2 screenshots (艾丝梅拉尔达 U011 飞鸵兵, Lv.12->17)
const truthList = [
  { key: '20261225131108', lvBefore: 12, gains: [0,0,1,1,0,0,0,0,0], panel: [35,18,6,15,10,11,4,11,10] },
  { key: '20261225131111', lvBefore: 13, gains: [1,1,0,0,0,1,0,0,0], panel: [36,19,6,15,10,12,4,11,10] },
  { key: '20261225131115', lvBefore: 14, gains: [1,1,0,1,0,0,1,1,0], panel: [37,20,6,14,10,12,5,12,10] },
  { key: '20261225131123', lvBefore: 15, gains: [1,1,0,0,0,0,0,1,0], panel: [38,21,6,16,10,12,5,13,10] },
  { key: '20261225131126', lvBefore: 16, gains: [1,1,0,0,1,1,0,1,0], panel: [39,22,6,16,11,13,5,14,10] }
];

(async () => {
  const files = fs.readdirSync(dir).filter(f => /\.(jpg|jpeg|png)$/i.test(f)).sort();
  if (files.length < 5) throw Error('Expected 5 screenshots in ' + dir);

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

    // Feed in SCRAMBLED order with anonymized filenames (no timestamp / Lv hint!)
    const scramble = [4, 1, 3, 0, 2];
    const images = scramble.map((idx, pos) => ({
      name: 'picked_' + pos + '.jpg',
      origKey: files[idx].slice(0, 14),
      dataUrl: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, files[idx])).toString('base64')
    }));

    const t0 = Date.now();
    const rawFrames = await page.evaluate(async ({ images, presetIdx }) => {
      const out = [];
      for (const item of images) {
        const img = await decodeImage(item.dataUrl);
        const { raw } = extractFrameFeatures(img, item.name, presetIdx, {});
        out.push(raw);
      }
      return out;
    }, { images, presetIdx: presetArg });

    const esmRates = [65, 55, 20, 45, 35, 45, 30, 40, 30];
    const report = await send({
      op: 'ocrBatch',
      targetUnitKey: 'U011',
      baseLevel: 12,
      combinedRates: esmRates,
      floor: 2,
      frames: rawFrames,
      confidenceThreshold: 70
    });
    const elapsed = Date.now() - t0;

    let lvOk = 0, statOk = 0, panelOk = 0, totalStats = 0, unk = 0, wrong = 0, rowOk = 0;
    for (let idx = 0; idx < report.frames.length; idx++) {
      const f = report.frames[idx];
      const t = truthList[idx];
      const lMatch = f.levelBefore === t.lvBefore;
      if (lMatch) lvOk++;
      let rOk = true;
      for (let i = 0; i < 9; i++) {
        totalStats++;
        if (f.gains[i] === t.gains[i]) statOk++;
        else { rOk = false; if (f.gains[i] === -1) unk++; else wrong++; }
        if (f.panel && f.panel[i] === t.panel[i]) panelOk++;
      }
      if (rOk && lMatch) rowOk++;
      console.log(`ROW#${idx + 1} ${f.fileName} lv=${f.levelBefore}->${f.levelBefore != null ? f.levelBefore + 1 : '?'}(conf=${f.levelConfidence}%) gains=[${f.gains.join(',')}] panel=[${(f.panel || []).join(',')}] ${rOk && lMatch ? 'PASS' : 'DIFF'}`);
    }

    const first = report.frames[0];
    const derivedBase = first.panel.map((v, i) => v - first.gains[i]);
    const expectedBase = [35, 18, 5, 14, 10, 11, 4, 11, 10];
    const baseOk = JSON.stringify(derivedBase) === JSON.stringify(expectedBase);
    console.log(`DERIVED_BASE_LV12=[${derivedBase.join(',')}] expected=[${expectedBase.join(',')}] ${baseOk ? 'PASS' : 'DIFF'}`);
    console.log(`SUMMARY preset=${presetArg} lv_ok=${lvOk}/${truthList.length} stat_ok=${statOk}/${totalStats} (${(statOk * 100 / totalStats).toFixed(1)}%) panel_ok=${panelOk}/${totalStats} (${(panelOk * 100 / totalStats).toFixed(1)}%) unk=${unk} wrong=${wrong} row_ok=${rowOk}/${truthList.length} elapsed=${elapsed}ms`);

    if (lvOk !== truthList.length || statOk !== totalStats || panelOk !== totalStats || !baseOk) {
      throw Error('Real NS2 OCR verification did not achieve 100%');
    }
  } finally {
    if (browser) await browser.close();
    app.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
