// Captures 22 genuine, high-DPI Retina UI states from the live C# Checks.dll --bridge
// covering the complete 4-step user tutorial + 4 advanced workflows, with strict
// public-release portrait compliance (blocking third-party portraits so native
// emerald-gold initial badges render cleanly).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { DatabaseSync } = require('node:sqlite');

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
const outDir = path.join(root, 'out', 'promo', 'screens');
fs.mkdirSync(outDir, { recursive: true });

function resolveDotnet() {
  const sdkDotnet = 'E:/workspace/eg-sdk/dotnet/dotnet.exe';
  if (fs.existsSync(sdkDotnet)) return sdkDotnet;
  return process.env.EG_DOTNET || 'dotnet';
}

async function main() {
  const dbPath = path.join(outDir, 'promo-session.sqlite');
  try { fs.unlinkSync(dbPath); } catch {}
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE saves(id INTEGER PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE cursors(query TEXT UNIQUE NOT NULL,value TEXT NOT NULL); CREATE TABLE backups(id INTEGER PRIMARY KEY,reason TEXT,data TEXT)');
  db.prepare('INSERT INTO saves VALUES(1,?)').run(
    fs.readFileSync(path.join(root, 'tests/fixtures/legacy-demo.json'), 'utf8')
  );

  const dotnetExe = resolveDotnet();
  const bridgeDll = path.join(root, 'tests/bin/Release/net10.0/Checks.dll');
  assert(fs.existsSync(bridgeDll), 'Missing Checks.dll — run tools/check.ps1 first');

  const app = spawn(dotnetExe, [bridgeDll, '--bridge'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit']
  });
  const pending = [];
  createInterface({ input: app.stdout }).on('line', line => {
    const fn = pending.shift();
    if (fn) fn(JSON.parse(line));
  });
  const send = payload => new Promise((resolve, reject) => {
    pending.push(x => (x.error ? reject(new Error(x.error)) : resolve(x.result)));
    app.stdin.write(JSON.stringify(payload) + '\n');
  });

  let settings = { theme: 'light', haptic: true, awake: true };
  let browser;
  const manifest = { viewport: { width: 390, height: 844, scale: 2.0 }, screens: {} };

  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2.0,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN'
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    async function rpc(p) {
      const { op } = p;
      if (op === 'save') {
        const prev = db.prepare('SELECT data FROM saves WHERE id=1').get()?.data;
        const value = JSON.stringify(p.archive);
        if (prev === value) return null;
        db.exec('BEGIN');
        try {
          if (prev) db.prepare('INSERT INTO backups(reason,data) VALUES(?,?)').run(p.reason || '自动快照', prev);
          db.exec('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 20)');
          db.prepare('INSERT OR REPLACE INTO saves(id,data) VALUES(1,?)').run(value);
          db.exec('COMMIT');
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
        return null;
      }
      if (op === 'history') return db.prepare("SELECT id,reason,'刚刚' AS [when] FROM backups ORDER BY id DESC").all();
      if (op === 'snapshot') return db.prepare('SELECT data FROM backups WHERE id=?').get(p.snapshot).data;
      if (op === 'settings') { settings = { theme: p.theme, haptic: p.haptic, awake: p.awake }; return null; }
      if (op === 'screen' || op === 'pulse') return true;
      if (op === 'boot') {
        return {
          settings,
          catalog: await send(p),
          archive: db.prepare('SELECT data FROM saves WHERE id=1').get()?.data
        };
      }
      if (op === 'checkpoint' || op === 'search') {
        const key = await send({ ...p, op: 'key' });
        if (op === 'checkpoint') {
          return JSON.parse(db.prepare('SELECT value FROM cursors WHERE query=?').get(key)?.value || 'null');
        }
        const cache = Object.fromEntries(
          db.prepare('SELECT * FROM cursors').all().map(x => [x.query, JSON.parse(x.value)])
        );
        const found = await send({ ...p, cache });
        db.prepare('INSERT OR REPLACE INTO cursors(query,value) VALUES(?,?)').run(key, JSON.stringify(found));
        return found;
      }
      return await send(p);
    }

    await page.exposeFunction('desktop', rpc);
    await page.addInitScript(() => {
      window.eg = {
        post: async json => {
          const p = JSON.parse(json);
          try {
            window.receive({ id: p.id, result: await window.desktop(p) });
          } catch (e) {
            window.receive({ id: p.id, error: e.message });
          }
        }
      };
    });

    const html = fs.readFileSync(path.join(root, 'src/App/index.html'), 'utf8')
      .replace('/* dashboard.css */', fs.readFileSync(path.join(root, 'src/App/dashboard.css'), 'utf8'))
      .replace(/<script src="([a-z-]+\.js)"><\/script>/g, (_, f) =>
        '<script>' + fs.readFileSync(path.join(root, 'src/App', f), 'utf8') + '</script>'
      );

    await page.route('https://local.test/**', r => {
      const url = r.request().url();
      if (/\/portraits\/U\d{3}\.png$/i.test(url)) {
        return r.fulfill({ status: 404, body: '' });
      }
      return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    });

    async function assertNoPortraitsLoaded(tag) {
      const loaded = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img[src*="portraits/"]'));
        return imgs.filter(img => !img.hidden && img.naturalWidth > 0).length;
      });
      assert.equal(loaded, 0, `Compliance error: portrait image loaded on ${tag}`);
      await page.evaluate(() => {
        if (!document.getElementById('promoCompliantBadgeStyle')) {
          const st = document.createElement('style');
          st.id = 'promoCompliantBadgeStyle';
          st.textContent = `
            .face {
              font-family: Georgia, "Songti SC", "STSong", serif !important;
              font-weight: 700 !important;
              letter-spacing: 0 !important;
              background: radial-gradient(circle at 38% 30%, #2d6a62 0%, #133836 68%, #0c2423 100%) !important;
              color: #f4d590 !important;
              text-shadow: 0 1px 3px rgba(0,0,0,0.45) !important;
            }
            ::-webkit-scrollbar { width: 0 !important; height: 0 !important; }
          `;
          document.head.appendChild(st);
        }
      });
    }

    async function snap(name, opts = {}) {
      await page.evaluate(({ hideToast, hideFixed }) => {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
        const t = document.getElementById('toast');
        if (hideToast && t) t.hidden = true;
        const nav = document.querySelector('nav');
        const dock = document.querySelector('.dock');
        const applyBtn = document.getElementById('apply');
        if (nav) nav.style.display = hideFixed ? 'none' : '';
        if (dock) dock.style.display = hideFixed ? 'none' : '';
        if (applyBtn) applyBtn.style.position = hideFixed ? 'static' : '';
      }, { hideToast: !opts.keepToast, hideFixed: !!opts.fullPage });
      await page.waitForTimeout(90);
      await assertNoPortraitsLoaded(name);
      const file = path.join(outDir, `${name}.png`);
      await page.screenshot({ path: file, fullPage: !!opts.fullPage });
      if (opts.fullPage) {
        await page.evaluate(() => {
          const nav = document.querySelector('nav');
          const dock = document.querySelector('.dock');
          const applyBtn = document.getElementById('apply');
          if (nav) nav.style.display = '';
          if (dock) dock.style.display = '';
          if (applyBtn) applyBtn.style.position = '';
        });
      }
      const dims = await page.evaluate(full => ({
        w: window.innerWidth,
        h: full ? Math.max(document.documentElement.scrollHeight, window.innerHeight) : window.innerHeight
      }), !!opts.fullPage);
      manifest.screens[name] = { file: `${name}.png`, fullPage: !!opts.fullPage, ...dims };
      console.log(`Captured ${name}.png (${dims.w}x${dims.h})`);
    }

    await page.goto('https://local.test/');
    await page.waitForSelector('#nextButton');

    // Act 1: Initial Home before solving
    await snap('s1_home_observe');

    // Act 2 (Step 1 Tutorial - Profile Setup, 64-Unit Roster Picker, Job & Mount Picker, Auto Growth Rates)
    await page.evaluate(() => { go(3); create(); });
    await page.waitForSelector('#apply:enabled');
    // Open 64-character roster picker dialog
    await page.click('#chooseUnit');
    await page.waitForSelector('#roster[open]');
    await snap('s2a_roster_picker');
    await page.evaluate(() => el('roster').close());

    // Open Job Tier & Class picker dialog (show Medium/High classes)
    await page.click('.jobOpen');
    await page.waitForSelector('#jobPicker[open]');
    await page.evaluate(() => {
      const tabs = document.querySelectorAll('#tierTabs button');
      if (tabs[2]) tabs[2].click(); // 中阶兵种
    });
    await snap('s2b_job_picker');
    // Select 轻骑兵 (cavalier with mount support!) so mount & bond fields show!
    await page.evaluate(() => {
      const jobBtns = Array.from(document.querySelectorAll('#jobList button'));
      const cav = jobBtns.find(b => b.textContent.includes('轻骑')) || jobBtns[0];
      if (cav) cav.click();
      if (el('jobPicker')?.open) el('jobPicker').close();
    });
    await page.waitForSelector('#apply:enabled');
    await page.evaluate(() => {
      if (el('animal') && el('animal').options.length > 1) {
        el('animal').selectedIndex = 1;
        el('animal').dispatchEvent(new Event('change'));
      }
      if (el('bond')) {
        el('bond').value = '5';
        el('bond').dispatchEvent(new Event('change'));
      }
      el('base').value = '8';
      el('nick').value = '迪托主力档';
      const gOpt = document.getElementById('growthOptions');
      if (gOpt) gOpt.open = true;
    });
    await page.waitForSelector('#apply:enabled');
    await snap('s2c_setup_rates', { fullPage: true });
    // Dismiss setup back to demo profile for clean 6-level solver tutorial
    await page.click('#dismiss');
    await page.evaluate(() => go(0));

    // Act 3 (Step 2 Tutorial - 9-Stat Grid Tapping + Offline NS2 Screenshot Batch Importer)
    await page.evaluate(() => {
      go(0);
      mark(0);           // HP +1
      mark(1); mark(1);  // Str +2 (gold double)
      mark(3);           // Spd +1
      mark(4);           // Dex +1
      mark(7, true);     // Lck ? (unknown dashed)
    });
    await snap('s3a_record_tap');
    await page.evaluate(() => { ob = zero(); render(); });

    // Act 4 (Step 3 Tutorial - 6-Thread 2.14B Seed Solver + "游戏进度在哪里？" Position Picker!)
    await page.evaluate(async () => {
      go(1);
      s.threads = 6;
      s.solved = {
        complete: true,
        scanned: 2147483648,
        total: 1,
        samples: [{ start: 766043, current: 1266728945 }]
      };
      await save('反解唯一命中');
      render();
      const adv = document.getElementById('advancedSearch');
      if (adv) adv.open = true;
    });
    await snap('s4a_solve_unique', { fullPage: true });

    // Trigger choosePosition(0) to show the crucial "游戏进度在哪里？" modal!
    await page.evaluate(() => choosePosition(0));
    await page.waitForSelector('#positionPicker[open]');
    await snap('s4b_position_picker');
    await page.evaluate(() => el('positionPicker').close());

    // Capture NS2 Offline Screenshot Batch OCR Modal
    await page.evaluate(async () => {
      const a = fresh(false);
      a.unit = 3; a.unitKey = 'U004'; a.job = 6; a.base = 8; a.nick = '迪托实机档';
      a.rates = [60, 45, 30, 65, 70, 40, 30, 55, 65];
      archive.files.push(a);
      archive.index = archive.files.length - 1;
      archive.activeProfileId = a.id;
      s = a;
      await save('截图识别演示');
      go(0);
      openOcrImporter();
      const glyphs = {
        '1': '00100011000010000100001000010001110',
        '2': '01110100010000100110010001000011111',
        '+': '00000001000010011111001000010000000'
      };
      function makePng(gains) {
        const cv = document.createElement('canvas');
        cv.width = 640; cv.height = 360;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#102024';
        ctx.fillRect(0, 0, 640, 360);
        ocrPresets[1].boxes.forEach(([rx, ry], i) => {
          const g = gains[i];
          if (!g) return;
          const bx = Math.floor(rx * 640), by = Math.floor(ry * 360);
          ctx.fillStyle = '#f8ffea';
          const draw = (ch, ox) => {
            const b = glyphs[ch];
            for (let y = 0; y < 7; y++)
              for (let x = 0; x < 5; x++)
                if (b[y * 5 + x] === '1') ctx.fillRect(bx + ox + x * 5, by + 12 + y * 4, 5, 4);
          };
          draw('+', 20);
          draw(g === 2 ? '2' : '1', 56);
        });
        return cv.toDataURL('image/png');
      }
      await processOcrImages([
        { name: 'NS2-Lv08-结算.png', dataUrl: makePng([1, 2, 0, 1, 1, 0, 0, 1, 0]) },
        { name: 'NS2-Lv08-重复.png', dataUrl: makePng([1, 2, 0, 1, 1, 0, 0, 1, 0]) },
        { name: 'NS2-Lv10-结算.png', dataUrl: makePng([1, 1, 0, 1, 1, 1, 0, 1, 1]) }
      ], 1);
    });
    await snap('s3b_ocr_batch');
    await page.evaluate(async () => {
      closeP9Modal();
      archive.files.pop();
      archive.index = 0;
      archive.activeProfileId = archive.files[0].id;
      s = archive.files[0];
      s.seed = 1266728945;
      s.verified = true;
      s.tickets = 8;
      s.kit = {
        jobs: [6, 12, 13],
        mounts: [{ id: 'RID_ロシナン', bond: 5 }],
        stage: 1, fame: 5, elephant: 0, levels: 3, minimum: 0, required: []
      };
      s.limits = {
        stats: [28, 10, 10, 10, 10, 10, 10, 10, 10],
        caps: [99, 99, 99, 99, 99, 99, 99, 99, 99],
        minimums: zero(),
        stock: [8, 3, 1, 0],
        tier: 0
      };
      const br = currentBranch();
      br.inventory = { mode: 'shared', stock: [8, 3, 1, 0], elephant: 1, confirmedAt: nowText() };
      br.ledger.push({
        id: uid('tx'), when: nowText(), kind: 'enable_shared', branchId: br.id,
        profileId: null, profileName: '全队账本', tier: -1, delta: 0,
        before: { stock: [0, 0, 0, 0], elephant: 0 },
        after: { stock: [8, 3, 1, 0], elephant: 1 },
        refTxId: null, undoneBy: null, note: '启用共享库存'
      });
      await save('已确认全量唯一种子');
      go(4);
    });
    await page.waitForFunction(() => !savingAction && el('nextButton'));
    await snap('s4c_home_verified');

    // Act 5a: P7 Zero-Cost Loadout Comparison (配装 -> 零消耗比较)
    await page.evaluate(async () => {
      go(7);
      const lic = document.getElementById('licenses');
      if (lic) lic.open = true;
      await rankKit(true);
    });
    await page.waitForFunction(() => el('ranked') && el('ranked').children.length > 0);
    await snap('s5a_outfits_rank', { fullPage: true });

    // Act 5b-d: P9.5 Manual Workbench (Raw 10 levels -> Insert Exam Skip -> Same-Slot Gear Switch -> Totals Matrix View)
    await page.evaluate(() => { setStatListMode('gains'); go(9); });
    await page.waitForFunction(() => typeof manualDraft !== 'undefined' && manualDraft?.report?.rows?.length === 10);
    await snap('s5b_manual_raw', { fullPage: true });
    await snap('s5b_manual_vp');

    await page.evaluate(() => addManualExam(0));
    await page.waitForFunction(() => manualDraft?.report?.totalExams === 1);
    await snap('s5c_manual_exam', { fullPage: true });

    await page.evaluate(() => {
      applyManualGear(0, 13, 'RID_ロシナン', 5, false);
      setStatListMode('totals');
    });
    await page.waitForFunction(() => manualDraft?.report?.rows?.[1]?.config?.job === 13);
    await snap('s5d_manual_totals', { fullPage: true });
    await page.evaluate(() => setStatListMode('gains'));

    // Act 6: Target Training (Mandatory Str & Spd -> 3-Route Comparison) + Home Single-hand Step + Smart Mismatch Fix
    await page.evaluate(async () => {
      go(8);
      el('endLevel').value = 16;
      for (let i = 0; i < 9; i++) el('from' + i).value = i ? 10 : 28;
      el('aim1').value = 12; el('mustEnd1').checked = true;
      el('aim3').value = 12; el('mustEnd3').checked = true;
      el('trainBudget').value = 8;
      await solveTraining();
    });
    await page.waitForFunction(() => typeof trainingReport !== 'undefined' && trainingReport?.r?.best);
    await snap('s6a_training_goal', { fullPage: true });

    await page.evaluate(async () => {
      if (el('adopt-best')) await adoptTraining('best');
    });
    await page.waitForFunction(() => !savingAction && planned && el('nextButton'));
    await page.evaluate(() => {
      el('nextButton').click();
      if (el('examDialog')?.open) el('failed').click();
    });
    await page.waitForFunction(() => !savingAction && s.done.length >= 1 && el('nextButton'));
    await snap('s6b_home_step');

    await page.evaluate(() => {
      if (typeof openFix === 'function') openFix();
      else if (el('fix') && !el('fix').open) el('fix').showModal();
      const btns = el('fixStats')?.querySelectorAll('button');
      if (btns && btns.length >= 5) { btns[0].click(); btns[1].click(); btns[3].click(); }
    });
    await snap('s6c_fix_modal');
    await page.evaluate(() => { if (el('fix')?.open) el('fix').close(); });

    // Act 7: Multi-Run, Trial Branch, Checkpoints & Whole-Team Shared Certificate Optimizer
    await page.evaluate(async () => { await undo(); });
    await page.waitForFunction(() => !savingAction && s.done.length === 0);
    await page.evaluate(async () => {
      await endGoal();
      s.nick = '主力迪托';
      s.seed = 1266728945; s.verified = true; s.tickets = 8; s.levels = 2;
      s.limits = {
        stats: [28, 10, 10, 10, 10, 10, 10, 10, 10],
        caps: [99, 99, 99, 99, 99, 99, 99, 99, 99],
        minimums: zero(), stock: [3, 2, 1, 0], tier: 0
      };
      archive.files = [s];
      const b = fresh(true);
      b.unit = 2; b.unitKey = 'U003'; b.nick = '副手凯伊';
      b.seed = 766043; b.verified = true; b.tickets = 8; b.levels = 2; b.demo = false;
      b.limits = {
        stats: [25, 11, 8, 12, 10, 9, 8, 9, 10],
        caps: [99, 99, 99, 99, 99, 99, 99, 99, 99],
        minimums: zero(), stock: [3, 2, 1, 0], tier: 0
      };
      const c = fresh(true);
      c.unit = 6; c.unitKey = 'U007'; c.nick = '重装防线';
      c.seed = 98451231; c.verified = true; c.tickets = 6; c.levels = 2; c.demo = false;
      c.limits = {
        stats: [31, 13, 6, 8, 9, 14, 7, 8, 9],
        caps: [99, 99, 99, 99, 99, 99, 99, 99, 99],
        minimums: zero(), stock: [3, 2, 1, 0], tier: 0
      };
      archive.files.push(b, c);
      const br = currentBranch();
      br.name = '主线正式存档';
      br.inventory = { mode: 'shared', stock: [3, 2, 1, 0], elephant: 1, confirmedAt: nowText() };
      await save('第12章战前整备');
      go(3);
    });
    await page.waitForSelector('#openTeamAllocBtn');
    await page.evaluate(() => el('pinCpBtn').click());
    await page.waitForSelector('#p9SaveCp');
    await page.evaluate(() => {
      el('p9CpNote').value = '第12章决战前 · 满证节点';
      el('p9SaveCp').click();
    });
    await page.waitForFunction(() => !savingAction);
    await snap('s7a_team_ledger', { fullPage: true });

    await page.evaluate(() => openTeamAllocate());
    await page.waitForSelector('#runTeamOptBtn');
    await page.evaluate(async () => { await runTeamOptimize(); });
    await page.waitForFunction(() => typeof teamAllocState !== 'undefined' && teamAllocState?.report?.balanced);
    await snap('s7b_team_alloc');
    await page.evaluate(async () => { await adoptTeamPlan('balanced'); });
    await page.waitForFunction(() => !savingAction);

    // Act 8: More Settings (Awake + Haptic + 20 Snapshots Backup) + Dark Mobile + Landscape Tablet
    await page.evaluate(() => go(5));
    await page.waitForSelector('#settings');
    await snap('s8a_settings_backup', { fullPage: true });

    await page.click('[data-theme=dark]');
    await page.waitForSelector('body.night');
    await page.evaluate(() => go(4));
    await page.waitForSelector('body.night #nextButton');
    await snap('s8b_home_dark');

    await page.evaluate(() => go(5));
    await page.click('[data-theme=light]');
    await page.waitForSelector('body:not(.night)');
    await page.setViewportSize({ width: 820, height: 470 });
    await page.evaluate(() => go(4));
    await page.waitForSelector('#nextButton');
    await snap('s8c_home_landscape');

    assert.deepEqual(pageErrors, [], 'Unexpected page errors: ' + pageErrors.join('; '));
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`All ${Object.keys(manifest.screens).length} compliant Retina tutorial states captured successfully.`);
  } finally {
    if (browser) await browser.close();
    app.kill();
    db.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
