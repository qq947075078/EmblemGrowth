// Render a luxury tactical-RPG emblem app icon (1024px master + adaptive foreground/background + all Android mipmap densities).
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'out');
const resDir = path.join(root, 'src/App/Platforms/Android/Resources');

const bgSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="bgGrad" cx="50%" cy="44%" r="68%">
      <stop offset="0%" stop-color="#1E5D59"/>
      <stop offset="48%" stop-color="#11363A"/>
      <stop offset="100%" stop-color="#071B1E"/>
    </radialGradient>
    <radialGradient id="centerGlow" cx="50%" cy="50%" r="42%">
      <stop offset="0%" stop-color="#5CE2BE" stop-opacity="0.34"/>
      <stop offset="52%" stop-color="#228674" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#0A2326" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ringGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F8E2A6" stop-opacity="0.55"/>
      <stop offset="50%" stop-color="#C89B49" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#F3D48B" stop-opacity="0.45"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bgGrad)"/>
  <rect width="1024" height="1024" fill="url(#centerGlow)"/>
  <!-- Celestial astrolabe rings & cardinal ticks -->
  <g fill="none" stroke="url(#ringGold)">
    <circle cx="512" cy="512" r="415" stroke-width="3" opacity="0.55"/>
    <circle cx="512" cy="512" r="372" stroke-width="2" stroke-dasharray="18 14" opacity="0.45"/>
    <circle cx="512" cy="512" r="326" stroke-width="2.5" opacity="0.6"/>
    <circle cx="512" cy="512" r="245" stroke-width="1.5" opacity="0.38"/>
    <!-- Subtle diagonal star rays -->
    <path d="M512 72 V146 M512 878 V952 M72 512 H146 M878 512 H952" stroke-width="3" opacity="0.5"/>
    <path d="M202 202 L254 254 M770 770 L822 822 M822 202 L770 254 M254 770 L202 822" stroke-width="2" opacity="0.32"/>
  </g>
  <!-- Subtle background star dust -->
  <g fill="#F8E2A6" opacity="0.55">
    <circle cx="248" cy="312" r="3.5"/><circle cx="776" cy="312" r="3.5"/>
    <circle cx="230" cy="680" r="2.8"/><circle cx="794" cy="680" r="2.8"/>
    <circle cx="350" cy="196" r="2.5"/><circle cx="674" cy="196" r="2.5"/>
    <circle cx="350" cy="828" r="2.5"/><circle cx="674" cy="828" r="2.5"/>
  </g>
</svg>`;

// Foreground emblem strictly centered within 64% safe zone (approx 184..840 on 1024 canvas)
const fgSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <filter id="drop" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#031113" flood-opacity="0.68"/>
    </filter>
    <filter id="gemGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="14" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="goldLight" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0%" stop-color="#FFF7D6"/>
      <stop offset="35%" stop-color="#F3CE7A"/>
      <stop offset="72%" stop-color="#C99236"/>
      <stop offset="100%" stop-color="#8C5D16"/>
    </linearGradient>
    <linearGradient id="goldDark" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E5B75B"/>
      <stop offset="50%" stop-color="#B07A23"/>
      <stop offset="100%" stop-color="#6F470E"/>
    </linearGradient>
    <linearGradient id="goldBright" x1="0.5" y1="0" x2="0.5" y2="1">
      <stop offset="0%" stop-color="#FFFCE6"/>
      <stop offset="45%" stop-color="#F5D384"/>
      <stop offset="100%" stop-color="#B78028"/>
    </linearGradient>
    <linearGradient id="cavity" x1="0.5" y1="0" x2="0.5" y2="1">
      <stop offset="0%" stop-color="#0B272B"/>
      <stop offset="100%" stop-color="#174849"/>
    </linearGradient>
    <linearGradient id="jadeTopL" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E6FFF8"/>
      <stop offset="100%" stop-color="#6AECC8"/>
    </linearGradient>
    <linearGradient id="jadeTopR" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#76F0CE"/>
      <stop offset="100%" stop-color="#28B594"/>
    </linearGradient>
    <linearGradient id="jadeBotL" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#45CFA9"/>
      <stop offset="100%" stop-color="#147C66"/>
    </linearGradient>
    <linearGradient id="jadeBotR" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1A9478"/>
      <stop offset="100%" stop-color="#0B4F43"/>
    </linearGradient>
  </defs>

  <g filter="url(#drop)">
    <!-- Ornate golden halo ring with 4 cardinal stars -->
    <circle cx="512" cy="512" r="298" fill="none" stroke="url(#goldLight)" stroke-width="6" opacity="0.72"/>
    <circle cx="512" cy="512" r="278" fill="none" stroke="url(#goldDark)" stroke-width="2.5" opacity="0.55"/>
    <!-- Cardinal star ornaments -->
    <g fill="url(#goldBright)">
      <path d="M512 190 L522 214 L512 226 L502 214 Z"/>
      <path d="M512 834 L522 810 L512 798 L502 810 Z"/>
      <path d="M190 512 L214 502 L226 512 L214 522 Z"/>
      <path d="M834 512 L810 502 L798 512 L810 522 Z"/>
    </g>

    <!-- Upper sweeping tactical wings (3-tiered heraldic blades, left & right) -->
    <!-- Left Wing Outer Blade -->
    <path d="M466 472 L248 316 C284 390 322 444 374 484 L452 508 Z" fill="url(#goldLight)"/>
    <path d="M466 472 L248 316 L360 448 L452 508 Z" fill="url(#goldBright)" opacity="0.5"/>
    <path d="M374 484 L248 316 L342 426 Z" fill="url(#goldDark)" opacity="0.45"/>
    <!-- Left Wing Mid Blade -->
    <path d="M454 518 L244 422 C282 480 322 522 376 550 L446 554 Z" fill="url(#goldLight)"/>
    <path d="M376 550 L244 422 L352 512 Z" fill="url(#goldDark)" opacity="0.4"/>
    <!-- Left Wing Lower Blade -->
    <path d="M448 564 L288 534 C324 584 362 618 410 638 L458 608 Z" fill="url(#goldDark)"/>
    <path d="M448 564 L288 534 L388 598 Z" fill="url(#goldLight)" opacity="0.72"/>

    <!-- Right Wing Outer Blade (mirror) -->
    <path d="M558 472 L776 316 C740 390 702 444 650 484 L572 508 Z" fill="url(#goldDark)"/>
    <path d="M558 472 L776 316 L664 448 L572 508 Z" fill="url(#goldLight)" opacity="0.78"/>
    <!-- Right Wing Mid Blade -->
    <path d="M570 518 L780 422 C742 480 702 522 648 550 L578 554 Z" fill="url(#goldDark)"/>
    <path d="M570 518 L780 422 L672 512 Z" fill="url(#goldLight)" opacity="0.75"/>
    <!-- Right Wing Lower Blade -->
    <path d="M576 564 L736 534 C700 584 662 618 614 638 L566 608 Z" fill="url(#goldDark)"/>
    <path d="M576 564 L736 534 L636 598 Z" fill="url(#goldLight)" opacity="0.58"/>

    <!-- Central Royal Crest Shield & Crown Spire (faceted left-bright / right-shaded) -->
    <!-- Top Crown Spire -->
    <path d="M512 222 L560 356 L512 396 L464 356 Z" fill="url(#goldLight)"/>
    <path d="M512 222 L560 356 L512 396 Z" fill="url(#goldDark)"/>
    <!-- Side Crown Horns -->
    <path d="M452 372 L408 292 L476 346 Z" fill="url(#goldBright)"/>
    <path d="M572 372 L616 292 L548 346 Z" fill="url(#goldDark)"/>
    <!-- Main Shield Outer Frame -->
    <path d="M512 344 L616 472 L578 656 L512 794 L446 656 L408 472 Z" fill="url(#goldLight)"/>
    <path d="M512 344 L616 472 L578 656 L512 794 Z" fill="url(#goldDark)"/>
    <!-- Crisp inner highlight bevel -->
    <path d="M512 362 L600 474 L566 644 L512 764 L458 644 L424 474 Z" fill="none" stroke="#FFF6D4" stroke-width="3" opacity="0.65"/>

    <!-- Deep Emerald Recessed Cavity -->
    <path d="M512 388 L586 484 L556 628 L512 726 L468 628 L438 484 Z" fill="url(#cavity)" stroke="#C6943C" stroke-width="4"/>

    <!-- Glowing Faceted Jade-Emerald Crystal Diamond Heart -->
    <g filter="url(#gemGlow)">
      <!-- Outer soft emerald aura -->
      <path d="M512 426 L562 518 L512 670 L462 518 Z" fill="#5CE2BE" opacity="0.28"/>
      <!-- 4 Main Facets -->
      <path d="M512 430 L512 536 L464 518 Z" fill="url(#jadeTopL)"/>
      <path d="M512 430 L560 518 L512 536 Z" fill="url(#jadeTopR)"/>
      <path d="M464 518 L512 536 L512 664 Z" fill="url(#jadeBotL)"/>
      <path d="M560 518 L512 664 L512 536 Z" fill="url(#jadeBotR)"/>
      <!-- Inner Table Facet (jewel brilliance) -->
      <path d="M512 468 L536 522 L512 604 L488 522 Z" fill="#B8FFF0" opacity="0.38"/>
      <path d="M512 468 L512 536 L488 522 Z" fill="#FFFFFF" opacity="0.52"/>
      <!-- Gold Prongs Holding the Crystal -->
      <path d="M498 432 L512 414 L526 432 L512 444 Z" fill="url(#goldBright)"/>
      <path d="M498 662 L512 684 L526 662 L512 650 Z" fill="url(#goldBright)"/>
      <!-- Crisp Specular Star Glint on Gem -->
      <path d="M494 494 L498 480 L502 494 L516 498 L502 502 L498 516 L494 502 L480 498 Z" fill="#FFFFFF"/>
    </g>

    <!-- Upward Growth Chevrons / Star Sparks above wings -->
    <g fill="#FFF4CC">
      <path d="M342 292 L347 278 L352 292 L366 297 L352 302 L347 316 L342 302 L328 297 Z" opacity="0.92"/>
      <path d="M682 292 L687 278 L692 292 L706 297 L692 302 L687 316 L682 302 L668 297 Z" opacity="0.82"/>
    </g>
  </g>
</svg>`;

const combinedHtml = (mode) => `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden">
<div style="position:relative;width:1024px;height:1024px">
${mode === 'bg' || mode === 'full' ? `<div style="position:absolute;inset:0">${bgSvg}</div>` : ''}
${mode === 'fg' || mode === 'full' ? `<div style="position:absolute;inset:0">${fgSvg}</div>` : ''}
</div></body></html>`;

const previewHtml = (fullDataUrl) => `<!doctype html><html><body style="margin:0;background:#1a2224;color:#eef3ed;font:600 15px system-ui,'Microsoft YaHei',sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding:32px;width:960px;height:460px;box-sizing:border-box">
<div style="font-size:20px;letter-spacing:2px;color:#f3d48b">纹章助手 · 成长工坊 App Icon 预览</div>
<div style="display:flex;align-items:flex-end;gap:36px">
  <div style="text-align:center"><img src="${fullDataUrl}" style="width:180px;height:180px;border-radius:38px;box-shadow:0 12px 32px #0007"><div style="margin-top:10px">圆角矩形</div></div>
  <div style="text-align:center"><img src="${fullDataUrl}" style="width:180px;height:180px;border-radius:50%;box-shadow:0 12px 32px #0007"><div style="margin-top:10px">圆形遮罩</div></div>
  <div style="text-align:center"><img src="${fullDataUrl}" style="width:96px;height:96px;border-radius:22px;box-shadow:0 8px 20px #0007"><div style="margin-top:10px">96px</div></div>
  <div style="text-align:center"><img src="${fullDataUrl}" style="width:48px;height:48px;border-radius:11px;box-shadow:0 6px 14px #0007"><div style="margin-top:10px">48dp 桌面</div></div>
</div></body></html>`;

async function run() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.EG_CHROME || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });

    // 1. Render 1024px master, foreground, and background PNGs
    for (const [mode, file] of [['full', 'appicon-master.png'], ['fg', 'appicon-fg.png'], ['bg', 'appicon-bg.png']]) {
      await page.setContent(combinedHtml(mode));
      await page.screenshot({ path: path.join(out, file), omitBackground: mode === 'fg' });
    }

    // 2. Render all Android mipmap densities (legacy icon + adaptive foreground/background)
    const densities = [
      ['mipmap-mdpi', 48, 108],
      ['mipmap-hdpi', 72, 162],
      ['mipmap-xhdpi', 96, 216],
      ['mipmap-xxhdpi', 144, 324],
      ['mipmap-xxxhdpi', 192, 432]
    ];
    for (const [folder, legacyPx, adaptPx] of densities) {
      const dir = path.join(resDir, folder);
      fs.mkdirSync(dir, { recursive: true });

      // Legacy full icon
      await page.setViewportSize({ width: legacyPx, height: legacyPx });
      await page.setContent(`<!doctype html><html><body style="margin:0;overflow:hidden"><img src="data:image/png;base64,${fs.readFileSync(path.join(out, 'appicon-master.png')).toString('base64')}" style="display:block;width:${legacyPx}px;height:${legacyPx}px"></body></html>`);
      await page.screenshot({ path: path.join(dir, 'appicon.png') });

      // Adaptive foreground (transparent) & background
      await page.setViewportSize({ width: adaptPx, height: adaptPx });
      await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden"><img src="data:image/png;base64,${fs.readFileSync(path.join(out, 'appicon-fg.png')).toString('base64')}" style="display:block;width:${adaptPx}px;height:${adaptPx}px"></body></html>`);
      await page.screenshot({ path: path.join(dir, 'appicon_fg.png'), omitBackground: true });

      await page.setContent(`<!doctype html><html><body style="margin:0;overflow:hidden"><img src="data:image/png;base64,${fs.readFileSync(path.join(out, 'appicon-bg.png')).toString('base64')}" style="display:block;width:${adaptPx}px;height:${adaptPx}px"></body></html>`);
      await page.screenshot({ path: path.join(dir, 'appicon_bg.png') });
    }

    // 3. Write Android 8+ adaptive icon XML
    const anydpi = path.join(resDir, 'mipmap-anydpi-v26');
    fs.mkdirSync(anydpi, { recursive: true });
    fs.writeFileSync(path.join(anydpi, 'appicon.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@mipmap/appicon_bg"/>
  <foreground android:drawable="@mipmap/appicon_fg"/>
</adaptive-icon>
`);

    // 4. Generate multi-mask preview sheet
    await page.setViewportSize({ width: 960, height: 460 });
    const fullB64 = 'data:image/png;base64,' + fs.readFileSync(path.join(out, 'appicon-master.png')).toString('base64');
    await page.setContent(previewHtml(fullB64));
    await page.screenshot({ path: path.join(out, 'appicon-preview.png') });

    console.log('PASS generated 1024px master, adaptive mipmaps (mdpi..xxxhdpi + anydpi-v26), and out/appicon-preview.png');
  } finally {
    await browser.close();
  }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
