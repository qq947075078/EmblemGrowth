/* 纹章助手 · 成长工坊 0.3.0 — 面板与转职证库存组件
 * 独立、无第三方依赖的原生 JS；由页面内联加载后使用 window.Limits。
 *   Limits.html(state)               返回设置区 HTML
 *   Limits.read()                    从 DOM 读取并校验，返回状态或 null
 *   Limits.apply(state, step, pass)  纯函数：模拟一步升级或考试，返回新状态或 null
 * 状态结构：{stats:[9], caps:[9], stock:[4], tier:0..3, minimums:[9]}
 * stats 与 caps 成对为 null 表示未启用面板；stock 为 null 表示未启用库存。
 */
(function (global) {
  'use strict';

  var FALLBACK_NAMES = ['HP', '力量', '魔力', '速度', '技巧', '防守', '魔防', '幸运', '魅力'];
  var TIER_NAMES = ['初级', '中级', '上级', '最上级'];
  var STAT_MIN = 0, STAT_MAX = 999;
  var CAP_MIN = 1, CAP_MAX = 999, CAP_DEFAULT = 99;
  var COUNT_MIN = 0, COUNT_MAX = 999;

  /* 开关变化时同步字段可用性与顶部启用状态摘要；只操作自己的节点。 */
  var SYNC_JS = "var f=this.closest('details').querySelector('fieldset');if(f){f.disabled=!this.checked;f.style.opacity=this.checked?'1':'.6'}" +
    "var a=document.getElementById('limPanel'),b=document.getElementById('limStock'),on=!!(a&&a.checked),st=!!(b&&b.checked);" +
    "var q=document.getElementById('limPanelBadge');if(q)q.textContent='面板与封顶 · '+(on?'已启用':'未启用');" +
    "q=document.getElementById('limStockBadge');if(q)q.textContent='转职证库存 · '+(st?'已启用':'未启用');" +
    "q=document.getElementById('limSummary');if(q)q.textContent='面板与封顶：'+(on?'已启用':'未启用')+'；转职证库存：'+(st?'已启用':'未启用')+'。未启用项仅按主界面次数上限计算。';";

  function statNames() {
    return typeof names !== 'undefined' && names && names.length >= 9 ? names : FALLBACK_NAMES;
  }
  function esc(v) {
    if (typeof txt === 'function') return txt(v);
    return String(v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function byId(id) {
    if (typeof el === 'function') return el(id);
    if (typeof document !== 'undefined' && document.getElementById) return document.getElementById(id);
    return null;
  }
  function zeroes(n) { var a = [], i; for (i = 0; i < n; i++) a.push(0); return a; }
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
  function intOr(v, fallback, min, max) {
    return isInt(v) && v >= min && v <= max ? v : fallback;
  }
  function intList(v, n, fallback, min, max) {
    var out = [], i;
    for (i = 0; i < n; i++) out.push(intOr(Array.isArray(v) ? v[i] : undefined, fallback, min, max));
    return out;
  }
  function checkboxHtml(id, checked) {
    return '<input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') +
      ' style="width:20px;height:20px;margin:0;padding:0;flex:none;accent-color:#166653" onchange="' + SYNC_JS + '">';
  }

  /* ---------- 1. HTML ---------- */

  function html(state) {
    var src = state && typeof state === 'object' ? state : null;
    var panelOn = !!(src && Array.isArray(src.stats) && Array.isArray(src.caps));
    var stockOn = !!(src && Array.isArray(src.stock));
    var ns = statNames();

    var stats = intList(panelOn ? src.stats : null, 9, 0, STAT_MIN, STAT_MAX);
    var caps = intList(panelOn ? src.caps : null, 9, CAP_DEFAULT, CAP_MIN, CAP_MAX);
    var mins = intList(panelOn ? src.minimums : null, 9, 0, STAT_MIN, STAT_MAX);
    var counts = stockOn ? intList(src.stock, 4, 0, COUNT_MIN, COUNT_MAX) : zeroes(4);
    var tier = intOr(src ? src.tier : 0, 0, 0, 3);

    var statInputs = '', capInputs = '', minInputs = '', countInputs = '', tierOptions = '';
    var i;
    for (i = 0; i < 9; i++) {
      var name = esc(ns[i]);
      statInputs += '<label>' + name + '<input type="number" inputmode="numeric" step="1" id="limStat' + i +
        '" min="' + STAT_MIN + '" max="' + STAT_MAX + '" value="' + stats[i] + '"></label>';
      capInputs += '<label>' + name + '<input type="number" inputmode="numeric" step="1" id="limCap' + i +
        '" min="' + CAP_MIN + '" max="' + CAP_MAX + '" value="' + caps[i] + '"></label>';
      minInputs += '<label>' + name + '<input type="number" inputmode="numeric" step="1" id="limMin' + i +
        '" min="' + STAT_MIN + '" max="' + STAT_MAX + '" value="' + mins[i] + '"></label>';
    }
    for (i = 0; i < 4; i++) {
      countInputs += '<label>' + esc(TIER_NAMES[i]) + '证书<input type="number" inputmode="numeric" step="1" id="limCount' + i +
        '" min="' + COUNT_MIN + '" max="' + COUNT_MAX + '" value="' + counts[i] + '"></label>';
      tierOptions += '<option value="' + i + '"' + (i === tier ? ' selected' : '') + '>' + esc(TIER_NAMES[i]) + '</option>';
    }

    var panelState = panelOn ? '已启用' : '未启用';
    var stockState = stockOn ? '已启用' : '未启用';

    return '<div class="lim">' +
      '<div style="margin-bottom:8px">' +
        '<div class="line" style="flex-wrap:wrap;gap:6px;justify-content:flex-start">' +
          '<b>面板与转职证</b>' +
          '<span class="badge" id="limPanelBadge">面板与封顶 · ' + panelState + '</span>' +
          '<span class="badge" id="limStockBadge">转职证库存 · ' + stockState + '</span>' +
        '</div>' +
        '<p class="hint" id="limSummary">面板与封顶：' + panelState + '；转职证库存：' + stockState + '。未启用项仅按主界面次数上限计算。</p>' +
        '<p class="hint">保底仅在用户确认考试通过时结算，不参与自动预判。</p>' +
      '</div>' +
      '<details class="card" id="limPanelBox"' + (panelOn ? ' open' : '') + '>' +
        '<summary>面板与封顶设置</summary>' +
        '<label style="display:flex;align-items:center;justify-content:space-between;gap:9px;margin:10px 0 2px"><b>启用面板与封顶</b>' + checkboxHtml('limPanel', panelOn) + '</label>' +
        '<p class="hint">九项顺序与记录页一致（HP → 魅力）。启用后每次升级加点累加到面板并裁至封顶；面板与封顶成对生效。</p>' +
        '<fieldset id="limPanelFields" style="border:0;margin:0;padding:0;min-width:0;opacity:' + (panelOn ? '1' : '.6') + '"' + (panelOn ? '' : ' disabled') + '>' +
          '<h3>当前面板<small>只填基本值，不含兵种、赋予等加成</small></h3>' +
          '<div class="grid stats">' + statInputs + '</div>' +
          '<h3 style="margin-top:10px">封顶上限<small>1–999，默认 99</small></h3>' +
          '<div class="grid stats">' + capInputs + '</div>' +
          '<h3 style="margin-top:10px">转职考试保底<small>0 表示无，不能超过封顶上限；通过后清零一次</small></h3>' +
          '<div class="grid stats">' + minInputs + '</div>' +
        '</fieldset>' +
      '</details>' +
      '<details class="card" id="limStockBox"' + (stockOn ? ' open' : '') + '>' +
        '<summary>转职证库存</summary>' +
        '<label style="display:flex;align-items:center;justify-content:space-between;gap:9px;margin:10px 0 2px"><b>启用转职证库存</b>' + checkboxHtml('limStock', stockOn) + '</label>' +
        '<p class="hint">四阶证书库存各 0–999。仅「当前考试消耗档位」会在每次模拟考试扣 1 张；该档为 0 张时不允许考试。未启用时仅按主界面次数上限计算。</p>' +
        '<fieldset id="limStockFields" style="border:0;margin:0;padding:0;min-width:0;opacity:' + (stockOn ? '1' : '.6') + '"' + (stockOn ? '' : ' disabled') + '>' +
          '<h3>各阶库存<small>0–999，默认 0</small></h3>' +
          '<div class="grid two">' + countInputs + '</div>' +
          '<label style="margin-top:10px">当前考试消耗档位<select id="limTier">' + tierOptions + '</select></label>' +
        '</fieldset>' +
      '</details>' +
    '</div>';
  }

  /* ---------- 2. 读取与校验 ---------- */

  function parseDomInt(id, label, min, max) {
    var box = byId(id);
    if (!box) throw new Error('找不到' + label + '输入框');
    var raw = box.value == null ? '' : String(box.value).trim();
    if (raw === '') throw new Error('请填写' + label + '，不能留空');
    if (!/^\d+$/.test(raw)) throw new Error(label + '须为 ' + min + ' 至 ' + max + ' 的整数');
    var n = Number(raw);
    if (n < min || n > max) throw new Error(label + '须为 ' + min + ' 至 ' + max + ' 的整数');
    return n;
  }

  function readPanel() {
    var ns = statNames(), stats = [], caps = [], mins = [], i, name, m;
    for (i = 0; i < 9; i++) {
      name = ns[i];
      stats.push(parseDomInt('limStat' + i, '面板「' + name + '」当前值', STAT_MIN, STAT_MAX));
      caps.push(parseDomInt('limCap' + i, '封顶「' + name + '」上限', CAP_MIN, CAP_MAX));
      if (stats[i] > caps[i]) throw new Error('面板「' + name + '」当前值不能超过封顶上限 ' + caps[i]);
    }
    for (i = 0; i < 9; i++) {
      name = ns[i];
      m = parseDomInt('limMin' + i, '保底「' + name + '」', STAT_MIN, STAT_MAX);
      if (m > caps[i]) throw new Error('保底「' + name + '」不能超过封顶上限 ' + caps[i]);
      mins.push(m);
    }
    return { stats: stats, caps: caps, minimums: mins };
  }

  function readStock() {
    var stock = [], i;
    for (i = 0; i < 4; i++) {
      stock.push(parseDomInt('limCount' + i, '「' + TIER_NAMES[i] + '」证书库存', COUNT_MIN, COUNT_MAX));
    }
    var sel = byId('limTier');
    if (!sel) throw new Error('找不到当前考试消耗档位选择框');
    var raw = sel.value == null ? '' : String(sel.value).trim();
    if (!/^[0-3]$/.test(raw)) throw new Error('请选择 0 至 3 的当前考试消耗档位');
    return { stock: stock, tier: Number(raw) };
  }

  function read() {
    var panelBox = byId('limPanel'), stockBox = byId('limStock');
    if (!panelBox || !stockBox) throw new Error('面板与转职证设置尚未渲染');
    var panelOn = !!panelBox.checked, stockOn = !!stockBox.checked;
    if (!panelOn && !stockOn) return null;

    var stats = null, caps = null, stock = null, tier = 0, minimums = zeroes(9);
    if (panelOn) {
      var p = readPanel();
      stats = p.stats;
      caps = p.caps;
      minimums = p.minimums;
    }
    if (stockOn) {
      var s = readStock();
      stock = s.stock;
      tier = s.tier;
    } else {
      var sel = byId('limTier');
      if (sel && /^[0-3]$/.test(String(sel.value))) tier = Number(sel.value);
    }
    return { stats: stats, caps: caps, stock: stock, tier: tier, minimums: minimums };
  }

  /* ---------- 3. 纯函数推进 ---------- */

  function apply(state, step, passed) {
    if (passed === undefined) passed = false;
    if (!state || typeof state !== 'object' || !step || typeof step !== 'object') return null;

    var panelOn = Array.isArray(state.stats) && Array.isArray(state.caps) &&
      state.stats.length === 9 && state.caps.length === 9;
    var stockOn = Array.isArray(state.stock) && state.stock.length === 4;
    if (!panelOn && !stockOn) return null;

    var next = {
      stats: panelOn ? state.stats.slice() : null,
      caps: panelOn ? state.caps.slice() : null,
      stock: stockOn ? state.stock.slice() : null,
      tier: state.tier,
      minimums: Array.isArray(state.minimums) && state.minimums.length === 9 ? state.minimums.slice() : zeroes(9)
    };

    var i;
    if (step.exam) {
      /* 每次考试扣当前档 1 张；0 张时不允许考试，返回 null。 */
      if (stockOn) {
        var t = next.tier;
        if (!isInt(t) || t < 0 || t > 3) return null;
        if (!isInt(next.stock[t]) || next.stock[t] <= 0) return null;
        next.stock[t] = next.stock[t] - 1;
      }
      /* 仅用户确认通过时结算保底：提升至 minimums 且不超封顶，然后清零一次性保底。 */
      if (passed && panelOn) {
        for (i = 0; i < 9; i++) {
          var cur = next.stats[i];
          var floor = next.minimums[i];
          var raised = Math.max(cur, floor);
          next.stats[i] = Math.min(next.caps[i], raised);
        }
        next.minimums = zeroes(9);
      }
      return next;
    }

    /* 升级：加点并按封顶裁剪。未启用面板时不受影响。 */
    if (panelOn) {
      if (!Array.isArray(step.gains) || step.gains.length !== 9) return null;
      for (i = 0; i < 9; i++) {
        var g = step.gains[i];
        if (!isInt(g)) return null;
        var v = next.stats[i] + g;
        if (v > next.caps[i]) v = next.caps[i];
        if (v < 0) v = 0;
        next.stats[i] = v;
      }
    }
    return next;
  }

  global.Limits = { html: html, read: read, apply: apply };
})(typeof window !== 'undefined' ? window : this);
