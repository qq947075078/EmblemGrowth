// Run from the repository root with Node. Never fetch remote content at runtime.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const data=JSON.parse(fs.readFileSync('docs/头像来源.json','utf8'))
const names=fs.readFileSync('src/Core/UnitDisplay.cs','utf8')
const keys=new Set(),hashes=new Set()
for (const entry of data) {
  const {key,name,sha256,width,height}=entry
  assert(/^U\d{3}$/.test(key)&&names.includes('("'+key+'","'+name+'")'),key)
  const bytes=fs.readFileSync('src/App/Portraits/'+key+'.png')
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),width)
  assert.equal(bytes.readUInt32BE(20),height)
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),sha256,key)
  assert(!keys.has(key)&&!hashes.has(sha256),key)
  keys.add(key);hashes.add(sha256)
}
assert.equal(keys.size,64)
assert.equal(fs.readdirSync('src/App/Portraits').filter(x=>x.endsWith('.png')).length,64)
console.log('PASS 64 distinct local PNGs, Chinese names, dimensions and source checksums')
