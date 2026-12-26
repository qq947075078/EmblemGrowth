/* 纹章助手 · 成长工坊 — 角色选择与头像组件
 * 角色界面函数：unitName、avatar、updateChoice、showRoster。
 * 角色弹窗在 #query 与 #matchesList 之间注入筛选栏（全部 / 最近使用 / 已建档）及其样式。
 * 数据约定：
 *   archive.recent  按最近使用排序的稳定键（如 'U001'，与 unit.portrait 对应）
 *   archive.files[] 已建档档案，unit 为角色整数索引，nick 为档案昵称
 * 最近使用的记录与持久化由调用方负责；本文件只读取 archive.recent。
 */
'use strict';

// Earlier Chinese labels remain searchable. Keep saved nicknames untouched.
const rosterAliases = {
 "U007": ["提亚拉"],
 "U008": ["彼得"],
 "U010": ["法比奥"],
 "U011": ["艾丝梅拉达"],
 "U012": ["米凯拉"],
 "U013": ["波拿巴"],
 "U015": ["莉莉安"],
 "U016": ["莱桑德"],
 "U018": ["西罗科"],
 "U019": ["奥林匹亚"],
 "U021": ["贝尔特兰"],
 "U022": ["塔里穆恩"],
 "U023": ["奥尔赫尔"],
 "U024": ["安纳托利亚"],
 "U025": ["森特里昂"],
 "U027": ["寇卡"],
 "U029": ["乌苏拉"],
 "U030": ["迭戈"],
 "U031": ["萨兰"],
 "U033": ["西蒙"],
 "U034": ["妮妮"],
 "U035": ["娜嘉"],
 "U036": ["古扎兰"],
 "U037": ["努迪娜"],
 "U039": ["卡塔尼亚"],
 "U040": ["本迪茨"],
 "U041": ["亚历山德拉"],
 "U042": ["诺克图拉"],
 "U043": ["妖怪"],
 "U044": ["索菲亚"],
 "U046": ["马吉德"],
 "U047": ["扎科内"],
 "U048": ["歌利亚"],
 "U049": [
  "杰斯特",
  "马克西姆"
 ],
 "U050": ["露露迪亚"],
 "U051": ["菲亚娜"],
 "U052": ["大东"],
 "U053": ["哈尔文"],
 "U055": ["洛蕾塔"],
 "U057": ["基利克"],
 "U058": ["茉莉"],
 "U059": ["基罗伊卡"],
 "U060": ["伊尼奥尼"],
 "U062": ["阿斯旺"],
 "U063": ["塔霍尼亚"],
 "U064": ["克拉普卡"]
};
var ROSTER_FILTER_BAR_ID = 'rosterFilters';
var ROSTER_FILTER_STYLE_ID = 'rosterFilterStyle';
var ROSTER_FILTER_KEYS = ['all', 'recent', 'saved'];
var ROSTER_FILTER_HTML =
  '<button type="button" data-filter="all" aria-pressed="true" aria-controls="matchesList">全部</button>' +
  '<button type="button" data-filter="recent" aria-pressed="false" aria-controls="matchesList">最近使用</button>' +
  '<button type="button" data-filter="saved" aria-pressed="false" aria-controls="matchesList">已建档</button>';

var ROSTER_FILTER_CSS = `
#roster>.rosterFilters{
  flex:none;display:flex;gap:3px;margin:0 0 10px;padding:3px;
  background:#edf1e8;border:1px solid #dbe2d6;border-radius:13px;
}
#roster>.rosterFilters button{
  flex:1 1 0;min-width:0;min-height:38px;margin:0;padding:7px 5px;
  border:1px solid transparent;border-radius:10px;background:transparent;
  color:#4d655d;font-size:13px;font-weight:600;line-height:1.25;letter-spacing:.2px;
  white-space:normal;overflow-wrap:anywhere;box-shadow:none;touch-action:manipulation;
}
#roster>.rosterFilters button[aria-pressed="true"]{
  background:#15353a;border-color:#15353a;color:#fff4d8;
  box-shadow:0 2px 5px rgba(15,41,45,.18);
}
#roster>.rosterFilters button:focus-visible{outline:2px solid #176957;outline-offset:1px}
#roster>.rosterFilters button:active{transform:none}
@media (hover:hover){
  #roster>.rosterFilters button[aria-pressed="false"]:hover{background:#e2e9df;color:#183f35}
}
#roster>#query{margin:8px 0 8px}
#matchesList .rosterText{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:2px}
#matchesList .rosterName{display:block;max-width:100%;overflow-wrap:anywhere}
#matchesList .rosterNick{
  display:block;max-width:100%;padding:1px 6px;border-radius:6px;
  background:#eef2ea;color:#50665f;font-size:11px;font-weight:500;line-height:1.45;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
#matchesList button[aria-pressed="true"] .rosterNick{background:#fffefa;color:#15513f}
#matchesList .rosterEmpty{
  grid-column:1/-1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  min-height:128px;margin:0;padding:22px 16px;border:1px dashed #d5ded2;border-radius:13px;
  background:#f7f8f2;color:#5c726b;text-align:center;font-size:12px;line-height:1.55;
}
#matchesList .rosterEmpty b{display:block;font-size:14px;font-weight:600;color:#294b44}
#matchesList .rosterEmpty span{display:block;max-width:25em}
@media(max-width:360px){
  #roster>.rosterFilters button{font-size:12.5px;letter-spacing:0;min-height:36px;padding:6px 3px}
  #matchesList .rosterText{gap:1px}
  #matchesList .rosterNick{font-size:10.5px}
}
@media(max-height:550px){
  #roster>.rosterFilters{margin-bottom:6px;padding:2px;border-radius:11px}
  #roster>.rosterFilters button{min-height:32px;padding:5px 4px;font-size:12.5px}
  #roster>#query{margin:3px 0 6px}
  #matchesList .rosterEmpty{min-height:96px;padding:16px 12px}
}
`;

function rosterEscape(value){
  if(typeof txt === 'function') return txt(value);
  return String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
}

function rosterById(id){
  return typeof el === 'function' ? el(id) : document.getElementById(id);
}

function rosterUnits(){
  return typeof catalog !== 'undefined' && catalog && Array.isArray(catalog.units) ? catalog.units : [];
}

function rosterArchive(){
  return typeof archive !== 'undefined' && archive && typeof archive === 'object' ? archive : null;
}

function unitName(index){
  const unit = rosterUnits()[index];
  return unit && unit.name ? String(unit.name) : '未知角色';
}

function vectorCrestSvg(index){
  const initial = rosterEscape(Array.from(unitName(index))[0] || '纹');
  const palettes = [
    ['#1b4d46','#d8b468'],['#233c5a','#e2c179'],['#4d2a37','#e6be82'],
    ['#2b4a33','#d9c074'],['#3c3357','#dfc284'],['#4b3b24','#e8c97d']
  ];
  const [bg,gold] = palettes[Math.abs(index|0) % palettes.length];
  return '<svg class="crestSvg" viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">' +
    '<rect width="48" height="48" fill="'+bg+'"/>' +
    '<path d="M24 5L39 11V24C39 33 32 39 24 43C16 39 9 33 9 24V11Z" fill="none" stroke="'+gold+'" stroke-width="2" opacity=".9"/>' +
    '<path d="M24 9L34 13.5V23.5C34 30 29.5 34.8 24 38C18.5 34.8 14 30 14 23.5V13.5Z" fill="'+gold+'" opacity=".16"/>' +
    '<text x="24" y="29" text-anchor="middle" fill="#fff6dd" font-size="17" font-weight="700" font-family="Georgia,system-ui,sans-serif">'+initial+'</text>' +
  '</svg>';
}

function avatar(index,lazy=false){
  if(typeof prefs !== 'undefined' && prefs && prefs.vectorAvatar){
    return '<span aria-hidden="true" class="face faceCrest">' + vectorCrestSvg(index) + '</span>';
  }
  const unit = rosterUnits()[index];
  const portrait = unit && unit.portrait;
  const src = typeof portrait === 'string' && /^U\d{3}$/.test(portrait) ? 'portraits/' + portrait + '.png' : '';
  const initial = Array.from(unitName(index))[0] || '未';
  return '<span aria-hidden="true" class="face"><span>' + rosterEscape(initial) + '</span>' +
    (src ? '<img alt="" decoding="async" ' + (lazy ? 'loading="lazy" ' : '') + 'src="' + src + '" onload="this.previousElementSibling.hidden=true" onerror="this.hidden=true">' : '') + '</span>';
}

function updateChoice(){
  const index = +rosterById('unit').value;
  rosterById('chooseUnit').innerHTML = avatar(index) + '<span class="grow"><small>角色</small>' + rosterEscape(unitName(index)) + '</span><span class="text">更换 ›</span>';
}

function rosterRecentEntries(units){
  const byKey = new Map();
  for(let i = 0; i < units.length; i++){
    const unit = units[i];
    if(unit && typeof unit.portrait === 'string' && !byKey.has(unit.portrait)) byKey.set(unit.portrait, i);
  }
  const recent = rosterArchive() ? rosterArchive().recent : null;
  const entries = [];
  const seen = new Set();
  if(Array.isArray(recent)){
    for(const raw of recent){
      if(typeof raw !== 'string') continue;
      const key = raw.trim();
      if(seen.has(key)) continue;
      const index = byKey.get(key);
      if(index === undefined) continue;
      seen.add(key);
      entries.push({index, nicks: []});
    }
  }
  return entries;
}

function rosterSavedEntries(units){
  const saved = rosterArchive() ? rosterArchive().files : null;
  const entries = [];
  const byUnit = new Map();
  if(!Array.isArray(saved)) return entries;
  for(const file of saved){
    if(!file) continue;
    const index = file.unit;
    if(!Number.isInteger(index) || index < 0 || index >= units.length || !units[index]) continue;
    let entry = byUnit.get(index);
    if(!entry){
      entry = {index, nicks: []};
      byUnit.set(index, entry);
      entries.push(entry);
    }
    const nick = typeof file.nick === 'string' ? file.nick.trim() : '';
    if(nick && !entry.nicks.includes(nick)) entry.nicks.push(nick);
  }
  return entries;
}

function rosterEntries(units, filter){
  if(filter === 'recent') return rosterRecentEntries(units);
  if(filter === 'saved') return rosterSavedEntries(units);
  return units.map((unit, index) => ({index, nicks: []}));
}

function rosterFilterMatches(entries, filter, query){
  const needle = String(query == null ? '' : query).trim().toLowerCase();
  if(!needle) return entries;
  return entries.filter(entry => {
    if(unitName(entry.index).toLowerCase().includes(needle)) return true;
    const aliases = rosterAliases[catalog.units[entry.index].portrait];
    if(aliases?.some(name=>name.includes(needle))) return true;
    return filter === 'saved' && entry.nicks.some(nick => nick.toLowerCase().includes(needle));
  });
}

function rosterEmptyHtml(filter, hasEntries){
  if(filter === 'all'){
    return '<p class="hint rosterEmpty" role="status">未找到角色，请试试中文名中的一个字。</p>';
  }
  if(!hasEntries){
    return filter === 'recent'
      ? '<div class="hint rosterEmpty" role="status"><b>还没有最近使用的角色</b><span>选择过的角色会按最近使用顺序显示在这里。</span></div>'
      : '<div class="hint rosterEmpty" role="status"><b>还没有已建档的角色</b><span>保存档案后，对应角色会显示在这里。</span></div>';
  }
  return filter === 'recent'
    ? '<div class="hint rosterEmpty" role="status"><b>最近使用中没有找到角色</b><span>请试试中文名中的一个字。</span></div>'
    : '<div class="hint rosterEmpty" role="status"><b>已建档角色中没有找到</b><span>请试试中文名或档案名中的一个字。</span></div>';
}

function rosterCardHtml(entry, filter, selected){
  const name = unitName(entry.index);
  let body = avatar(entry.index, true);
  if(filter === 'saved' && entry.nicks.length){
    const nicks = entry.nicks.join('、');
    body += '<span class="rosterText"><span class="rosterName">' + rosterEscape(name) + '</span>' +
      '<small class="rosterNick" title="' + rosterEscape('档案名：' + nicks) + '">' + rosterEscape(nicks) + '</small></span>';
  }else{
    body += rosterEscape(name);
  }
  return '<button type="button" data-unit="' + entry.index + '" aria-pressed="' + selected + '">' + body + '</button>';
}

function rosterEnsureStyle(){
  if(document.getElementById(ROSTER_FILTER_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = ROSTER_FILTER_STYLE_ID;
  style.textContent = ROSTER_FILTER_CSS;
  (document.head || document.documentElement).appendChild(style);
}

function rosterPrepareFilters(box, list){
  let bar = document.getElementById(ROSTER_FILTER_BAR_ID);
  if(!bar){
    bar = document.createElement('div');
    bar.id = ROSTER_FILTER_BAR_ID;
  }
  bar.className = 'rosterFilters';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '角色筛选');
  bar.innerHTML = ROSTER_FILTER_HTML;
  if(bar.parentNode !== box || bar.nextElementSibling !== list) box.insertBefore(bar, list);
  return bar;
}

function showRoster(){
  const q = rosterById('query'), list = rosterById('matchesList'), choice = rosterById('unit'), box = rosterById('roster');
  let filter = 'all';
  rosterEnsureStyle();
  const bar = rosterPrepareFilters(box, list);

  function syncFilters(){
    for(const button of bar.querySelectorAll('button[data-filter]')){
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    }
    const label = filter === 'saved' ? '搜索中文名或档案名' : '搜索中文名';
    q.placeholder = label;
    q.setAttribute('aria-label', label);
  }

  function draw(){
    const units = rosterUnits();
    const entries = rosterEntries(units, filter);
    const matches = rosterFilterMatches(entries, filter, q.value);
    list.innerHTML = matches.length
      ? matches.map(entry => rosterCardHtml(entry, filter, entry.index === +choice.value)).join('')
      : rosterEmptyHtml(filter, entries.length > 0);
    list.scrollTop = 0;
  }

  function setFilter(next){
    filter = ROSTER_FILTER_KEYS.indexOf(next) >= 0 ? next : 'all';
    syncFilters();
    draw();
  }

  bar.onclick = e => {
    const button = e.target.closest('button[data-filter]');
    if(!button || !bar.contains(button)) return;
    setFilter(button.dataset.filter);
  };
  q.oninput = draw;
  list.onclick = e => {
    const button = e.target.closest('button[data-unit]');
    if(!button || !list.contains(button)) return;
    box.close();
    if(choice.value !== button.dataset.unit){
      choice.value = button.dataset.unit;
      choice.dispatchEvent(new Event('change'));
    }
  };
  q.value = '';
  setFilter('all');
  if(!box.open) box.showModal();
  list.querySelector('[aria-pressed="true"]')?.scrollIntoView({block: 'nearest'});
}
