// Run with Node.js and sharp. Artwork is bundled locally, never fetched at build time.
'use strict';
const fs = require('node:fs'), path = require('node:path'), sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'out');
const resources = path.join(root, 'src/App/Platforms/Android/Resources');
const sword = path.join(__dirname, 'winged-sword.png');
const size = 1536, visible = 1024; // Android adaptive canvas 108dp; nominal mask 72dp.
const densities = { mdpi:1, hdpi:1.5, xhdpi:2, xxhdpi:3, xxxhdpi:4 };

const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-768 -768 1536 1536">
 <defs>
  <radialGradient id="sea" cy="43%" r="42%">
   <stop stop-color="#167f78"/><stop offset=".4" stop-color="#075863"/>
   <stop offset=".74" stop-color="#032d3d"/><stop offset="1" stop-color="#071625"/>
  </radialGradient>
  <linearGradient id="gold" x2=".18" y2="1">
   <stop stop-color="#f9c576"/><stop offset=".52" stop-color="#56eee1"/><stop offset="1" stop-color="#f6c175"/>
  </linearGradient>
  <path id="star" d="M0 -24 L5 -5 L17 0 L5 5 L0 24 L-5 5 L-17 0 L-5 -5Z"/>
 </defs>
 <rect x="-768" y="-768" width="1536" height="1536" fill="url(#sea)"/>
 <g fill="none" stroke="url(#gold)">
  <circle r="371" stroke-width="6" opacity=".54"/>
  <circle r="391" stroke-width="2" opacity=".4"/>
  <circle r="337" stroke-width="12" stroke-dasharray="4 24" opacity=".28"/>
 </g>
 <g fill="#fff3c9">${[-1,1].map(side=>`
  <use href="#star" x="${side*165}" y="-291"/>
  <use href="#star" x="${side*291}" y="291"/>
  <use href="#star" transform="translate(${side*240} -195) scale(.45)"/>
  <use href="#star" transform="translate(${side*185} 347) scale(.45)"/>`).join('')}
 </g></svg>`);

async function main() {
 fs.mkdirSync(out,{recursive:true});
 const bg = await sharp(background).png().toBuffer();
 const fg = await sharp(sword).resize(875,875,{fit:'contain',background:'#0000'})
   .png().toBuffer();
 const transparent = {width:size,height:size,channels:4,background:'#0000'};
 const layer = await sharp({create:transparent}).composite([{input:fg}]).png().toBuffer();
 const full = await sharp(bg).composite([{input:layer}]).png().toBuffer();
 const master = await sharp(full).extract({left:256,top:256,width:visible,height:visible}).png().toBuffer();
 for(const [name,input] of [['master',master],['fg',layer],['bg',bg]])
  fs.writeFileSync(path.join(out,'appicon-'+name+'.png'),input);

 for(const [density,scale] of Object.entries(densities)){
  const folder=path.join(resources,'mipmap-'+density);
  fs.mkdirSync(folder,{recursive:true});
  for(const [name,input,dp] of [['appicon',master,48],['appicon_fg',layer,108],['appicon_bg',bg,108]])
   await sharp(input).resize(dp*scale).png().toFile(path.join(folder,name+'.png'));
 }
 for(const api of [26,33]){
  const folder=path.join(resources,'mipmap-anydpi-v'+api);
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'appicon.xml'),`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@mipmap/appicon_bg"/>
  <foreground android:drawable="@mipmap/appicon_fg"/>
${api>=33?'  <monochrome android:drawable="@mipmap/appicon_fg"/>\n':''}</adaptive-icon>
`);
 }
 // The same center crop that launchers apply, under rectangular and round masks.
 const previews=[];
 for(const [x,n,r] of [[44,240,54],[324,240,120],[608,120,28],[770,64,32],[876,48,11]]){
  const mask=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><rect width="${n}" height="${n}" rx="${r}"/></svg>`);
  const input=await sharp(master).resize(n).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
  previews.push({input,left:x,top:164-n/2});
 }
 await sharp({create:{width:968,height:328,channels:3,background:'#101b25'}})
  .composite(previews).png().toFile(path.join(out,'appicon-preview.png'));
 console.log('PASS 5 Android densities, legacy / adaptive / themed icons, preview');
}
main().catch(e=>{console.error(e);process.exitCode=1});
