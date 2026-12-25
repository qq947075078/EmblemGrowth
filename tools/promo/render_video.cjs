// Deterministic 1920x1080 @ 60fps parallel Chromium -> FFmpeg renderer.
// Outputs:
//   1. out/promo/EmblemGrowth_Promo_Clean_1080p60.mp4 (Clean 1080p60 master + audio)
//   2. out/promo/EmblemGrowth_Promo_1080p60.mp4       (With burned-in glassmorphic subtitles)
//   3. out/promo/EmblemGrowth_Cover_16x9.png          (1920x1080 Bilibili thumbnail cover)
//   4. out/promo/keyframes/act1..act6.png             (1080p QA inspection keyframes)
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');

let playwrightPkg;
for (const candidate of [
  'playwright',
  'D:/software/nvm/v24.22.0/node_modules/playwright',
  'D:/software/nvm/v20.18.0/node_modules/playwright'
]) {
  try {
    playwrightPkg = require(candidate);
    break;
  } catch {}
}
if (!playwrightPkg) throw new Error('Playwright package not found');
const { chromium } = playwrightPkg;

const root = path.resolve(__dirname, '../..');
const promoOut = path.join(root, 'out', 'promo');
const kfDir = path.join(promoOut, 'keyframes');
const subImgDir = path.join(promoOut, 'sub_overlays');
fs.mkdirSync(kfDir, { recursive: true });
fs.mkdirSync(subImgDir, { recursive: true });

function getFfmpegExe() {
  const out = execFileSync(
    'python',
    ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'],
    { encoding: 'utf8' }
  ).trim();
  if (!fs.existsSync(out)) throw new Error('FFmpeg binary not found: ' + out);
  return out;
}

function runFfmpeg(ffmpegExe, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegExe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let errLog = '';
    proc.stderr.on('data', d => { errLog += d.toString(); });
    proc.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited ${code}:\n${errLog.slice(-1800)}`));
    });
  });
}

async function main() {
  const ffmpegExe = getFfmpegExe();
  const timeline = JSON.parse(fs.readFileSync(path.join(promoOut, 'timeline.json'), 'utf8'));
  const audioPath = path.join(promoOut, 'master_audio.wav');
  const cleanMp4 = path.join(promoOut, 'EmblemGrowth_Promo_Clean_1080p60.mp4');
  const subMp4 = path.join(promoOut, 'EmblemGrowth_Promo_1080p60.mp4');
  const coverPng = path.join(promoOut, 'EmblemGrowth_Cover_16x9.png');

  const stageFileUrl = 'file:///' + path.join(__dirname, 'stage.html').replace(/\\/g, '/');
  const totalFrames = timeline.totalFrames;
  const fps = timeline.fps;

  console.log(`Starting 1080p60 render: ${totalFrames} frames (${timeline.totalDuration}s)...`);
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--disable-dev-shm-usage']
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      locale: 'zh-CN'
    });

    // 1. Render 1920x1080 Cover Image first
    const coverPage = await context.newPage();
    await coverPage.goto(stageFileUrl + '?cover=1');
    await coverPage.evaluate(() => window.__preloadImages());
    await coverPage.evaluate(() => window.renderCover());
    await coverPage.waitForTimeout(80);
    await coverPage.screenshot({ path: coverPng, type: 'png' });
    await coverPage.close();
    console.log(`Saved cover: ${coverPng}`);

    // 2. Render 12 transparent bottom-strip PNGs for exact Chromium-styled glassmorphic subtitles
    const subPage = await context.newPage();
    await subPage.goto(stageFileUrl + '?subOnly=1');
    const subOverlays = [];
    for (const sub of timeline.subtitles) {
      const midT = (sub.start + sub.end) * 0.5;
      await subPage.evaluate(({ t, tl }) => window.renderAt(t, tl), { t: midT, tl: timeline });
      const pngPath = path.join(subImgDir, `sub_${String(sub.index).padStart(2, '0')}.png`);
      await subPage.screenshot({
        path: pngPath,
        type: 'png',
        omitBackground: true,
        clip: { x: 0, y: 920, width: 1920, height: 160 }
      });
      subOverlays.push({ ...sub, pngPath });
    }
    await subPage.close();
    console.log(`Rendered ${subOverlays.length} transparent glassmorphic subtitle overlays.`);

    // 3. Parallel 4-worker deterministic 60fps clean video frame generation -> FFmpeg pipe
    const WORKERS = 8;
    const workers = [];
    for (let w = 0; w < WORKERS; w++) {
      const page = await context.newPage();
      await page.goto(stageFileUrl + '?subs=0');
      await page.evaluate(() => window.__preloadImages());
      await page.evaluate(tl => { window.__TL = tl; }, timeline);
      const cdp = await context.newCDPSession(page);
      workers.push({ page, cdp });
    }

    // Precompute keyframe indices for midpoints of each of the 6 Acts (+ 25% & 75% for multi-state check)
    const kfMap = new Map();
    timeline.acts.forEach((act, idx) => {
      const fMid = Math.min(totalFrames - 1, Math.round(((act.start + act.end) * 0.5) * fps));
      const fLate = Math.min(totalFrames - 1, Math.round((act.start + act.duration * 0.78) * fps));
      kfMap.set(fMid, `act${idx + 1}_mid.jpg`);
      kfMap.set(fLate, `act${idx + 1}_late.jpg`);
    });

    const ff = spawn(
      ffmpegExe,
      [
        '-y',
        '-f', 'image2pipe',
        '-vcodec', 'mjpeg',
        '-framerate', String(fps),
        '-i', '-',
        '-i', audioPath,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '15',
        '-pix_fmt', 'yuv420p',
        '-r', String(fps),
        '-c:a', 'aac',
        '-b:a', '192k',
        '-shortest',
        '-movflags', '+faststart',
        cleanMp4
      ],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }
    );
    let ffErr = '';
    ff.stderr.on('data', d => { ffErr += d.toString(); });
    const ffClose = new Promise((resolve, reject) => {
      ff.on('close', code => (code === 0 ? resolve() : reject(new Error(`FFmpeg encode failed (${code}):\n${ffErr.slice(-1800)}`))));
    });

    const t0 = Date.now();
    for (let base = 0; base < totalFrames; base += WORKERS) {
      const batchCount = Math.min(WORKERS, totalFrames - base);
      const buffers = await Promise.all(
        Array.from({ length: batchCount }, async (_, k) => {
          const frameIdx = base + k;
          const timeSec = frameIdx / fps;
          const { page, cdp } = workers[k];
          await page.evaluate(t => window.renderAt(t, window.__TL), timeSec);
          const { data } = await cdp.send('Page.captureScreenshot', {
            format: 'jpeg',
            quality: 96,
            optimizeForSpeed: true
          });
          return Buffer.from(data, 'base64');
        })
      );

      for (let k = 0; k < buffers.length; k++) {
        const frameIdx = base + k;
        const buf = buffers[k];
        if (kfMap.has(frameIdx)) {
          fs.writeFileSync(path.join(kfDir, kfMap.get(frameIdx)), buf);
        }
        if (!ff.stdin.write(buf)) {
          await once(ff.stdin, 'drain');
        }
      }

      if (base % 600 === 0 || base + batchCount === totalFrames) {
        const done = base + batchCount;
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`  Encoded ${done}/${totalFrames} frames (${((done / totalFrames) * 100).toFixed(1)}%) in ${elapsed}s`);
      }
    }

    ff.stdin.end();
    await ffClose;
    console.log(`Saved Clean Master: ${cleanMp4}`);

    for (const w of workers) await w.page.close();

    // 4. Composite burned-in glassmorphic subtitles onto Clean Master -> Subtitled Master (batched 12 per pass)
    console.log('Compositing burned-in glassmorphic subtitles onto 1080p60 master...');
    const CHUNK = 12;
    let currentIn = cleanMp4;
    const tempFiles = [];
    for (let c = 0; c < subOverlays.length; c += CHUNK) {
      const slice = subOverlays.slice(c, c + CHUNK);
      const isLast = c + CHUNK >= subOverlays.length;
      const currentOut = isLast ? subMp4 : path.join(promoOut, `_tmp_sub_pass_${c}.mp4`);
      if (!isLast) tempFiles.push(currentOut);

      const ffInputs = ['-y', '-i', currentIn];
      const filterParts = [];
      let prevLabel = '[0:v]';

      slice.forEach((sub, i) => {
        const idx = i + 1;
        const fadeInSt = Math.max(0, sub.start - 0.05);
        const clipDur = Math.max(0.3, (sub.end + 0.12) - fadeInSt);
        const fadeOutRel = Math.max(0.1, clipDur - 0.14);
        ffInputs.push('-loop', '1', '-framerate', String(fps), '-t', clipDur.toFixed(3), '-i', sub.pngPath);
        const sLbl = `[s${idx}]`;
        const oLbl = i === slice.length - 1 ? '[vout]' : `[v${idx}]`;
        filterParts.push(
          `[${idx}:v]format=rgba,fade=t=in:st=0:d=0.10:alpha=1,fade=t=out:st=${fadeOutRel.toFixed(3)}:d=0.12:alpha=1,setpts=PTS+${fadeInSt.toFixed(3)}/TB${sLbl}`
        );
        filterParts.push(
          `${prevLabel}${sLbl}overlay=0:920:eof_action=pass:enable='between(t,${fadeInSt.toFixed(3)},${(fadeInSt + clipDur).toFixed(3)})':format=auto${oLbl}`
        );
        prevLabel = oLbl;
      });

      await runFfmpeg(ffmpegExe, [
        ...ffInputs,
        '-filter_complex', filterParts.join(';'),
        '-map', '[vout]',
        '-map', '0:a',
        '-c:v', 'libx264',
        '-preset', isLast ? 'fast' : 'ultrafast',
        '-crf', isLast ? '16' : '12',
        '-pix_fmt', 'yuv420p',
        '-r', String(fps),
        '-c:a', 'copy',
        ...(isLast ? ['-movflags', '+faststart'] : []),
        currentOut
      ]);
      currentIn = currentOut;
    }
    for (const tf of tempFiles) {
      try { fs.unlinkSync(tf); } catch {}
    }
    console.log(`Saved Subtitled Master: ${subMp4}`);
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
