// Real NS2 screenshot OCR verification script (reads docs/实机样本/截图).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'docs/实机样本/截图');
const presetArg = process.argv.includes('--preset') ? Number(process.argv[process.argv.indexOf('--preset') + 1]) : 0;
const dumpCoords = process.argv.includes('--coords');

// Ground truth verified visually from the 5 real NS2 screenshots (艾丝梅拉尔达 U011 飞鸵兵, Lv.12->17)
const truthMap = {
  '20261225131108': { lvBefore: 12, gains: [0,0,1,1,0,0,0,0,0] },
  '20261225131111': { lvBefore: 13, gains: [1,1,0,0,0,1,0,0,0] },
  '20261225131115': { lvBefore: 14, gains: [1,1,0,1,0,0,1,1,0] },
  '20261225131123': { lvBefore: 15, gains: [1,1,0,0,0,0,0,1,0] },
  '20261225131126': { lvBefore: 16, gains: [1,1,0,0,1,1,0,1,0] }
};

(async () => {
  const files = fs.readdirSync(dir).filter(f => /\.(jpg|jpeg|png)$/i.test(f)).sort();
  if (!files.length) throw Error('No screenshots in ' + dir);

  const app = spawn(process.env.EG_DOTNET || 'dotnet', [path.join(root, 'tests/bin/Release/net10.0/Checks.dll'), '--bridge'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const pending = [];
  createInterface({ input: app.stdout }).on('line', l => pending.shift()(JSON.parse(l)));
  const send = p => new Promise((res, rej) => { pending.push(x => x.error ? rej(Error(x.error)) : res(x.result)); app.stdin.write(JSON.stringify(p) + '\n'); });

  const browser = await chromium.launch({ headless: true, executablePath: process.env.EG_CHROME || undefined });
  try {
    const page = await browser.newPage();
    const ocrCode = fs.readFileSync(path.join(root, 'src/App/ocr.js'), 'utf8');
    await page.setContent('<!doctype html><html><body><script>let uidSeq=0;const uid=p=>p+"_"+(++uidSeq);\n' + ocrCode + '</script></body></html>');
    const images = files.map(f => ({
      name: f,
      key: f.slice(0, 14),
      dataUrl: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64')
    }));

    const t0 = Date.now();
    const rawFrames = await page.evaluate(async ({ imgs, presetIdx }) => {
      const out = [];
      for (const it of imgs) {
        const img = await decodeImage(it.dataUrl);
        const { raw } = extractFrameFeatures(img, it.name, presetIdx, {});
        out.push(raw);
      }
      return out;
    }, { imgs: images, presetIdx: presetArg });

    const rep = await send({
      op: 'ocrBatch', targetUnitKey: 'U011', baseLevel: 12,
      combinedRates: [60, 55, 30, 50, 60, 40, 30, 50, 60], floor: 2,
      frames: rawFrames, confidenceThreshold: 70
    });
    const elapsed = Date.now() - t0;

    let ok = 0, unk = 0, wrong = 0, rowOk = 0;
    rep.frames.forEach(f => {
      const gt = truthMap[f.fileName.slice(0, 14)];
      let rOk = true;
      for (let k = 0; k < 9; k++) {
        if (f.gains[k] === gt.gains[k]) ok++;
        else if (f.gains[k] === -1) { unk++; rOk = false; }
        else { wrong++; rOk = false; }
      }
      if (rOk) rowOk++;
      console.log(`IMG ${f.fileName.slice(0, 14)} (${f.imageWidth}x${f.imageHeight}) lv=${f.levelBefore} got=${JSON.stringify(f.gains)} conf=${JSON.stringify(f.gainConfidences)} truth=${JSON.stringify(gt.gains)} ${rOk ? 'PASS' : 'DIFF'}`);
    });
    console.log(`SUMMARY preset=${presetArg} stat_ok=${ok}/45 (${(100 * ok / 45).toFixed(1)}%) unk=${unk}/45 wrong=${wrong}/45 row_ok=${rowOk}/5 elapsed=${elapsed}ms`);

    if (dumpCoords) {
      const coords = await page.evaluate(async imgs => {
        const res = [];
        for (const it of imgs) {
          const img = await decodeImage(it.dataUrl);
          const w = img.naturalWidth, h = img.naturalHeight;
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
          const px = ctx.getImageData(0, 0, w, h).data;
          const hitsL = [], hitsR = [];
          for (let y = Math.floor(0.35 * h); y < Math.floor(0.62 * h); y++) {
            for (let x = Math.floor(0.76 * w); x < Math.floor(0.995 * w); x++) {
              const i = (y * w + x) * 4;
              const r = px[i], g = px[i + 1], b = px[i + 2];
              if (r > 205 && g > 175 && b < 135 && r - b > 80) {
                if (x < 0.84 * w) hitsL.push([x / w, y / h]);
                else if (x > 0.93 * w) hitsR.push([x / w, y / h]);
              }
            }
          }
          const cluster = pts => {
            const bands = [];
            for (const [x, y] of pts) {
              let b = bands.find(k => Math.abs(k.ym - y) < 0.02);
              if (!b) { b = { x0: x, x1: x, y0: y, y1: y, ym: y, n: 0 }; bands.push(b); }
              b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
              b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
              b.ym = (b.ym * b.n + y) / (b.n + 1); b.n++;
            }
            return bands.filter(b => b.n > 15).map(b => ({ x0: +b.x0.toFixed(4), x1: +b.x1.toFixed(4), y0: +b.y0.toFixed(4), y1: +b.y1.toFixed(4), n: b.n }));
          };
          res.push({ file: it.name.slice(0, 14), w, h, L: cluster(hitsL), R: cluster(hitsR) });
        }
        return res;
      }, images);
      console.log('COORDS:', JSON.stringify(coords, null, 2));
    }
  } finally {
    await browser.close();
    app.stdin.end();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
