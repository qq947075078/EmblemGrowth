// Build an isolated, instrumented 1.2.4 QA app (x64 for MuMu) to benchmark real Android Mono LLVM AOT full 2^31 search.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'out','qa124');
process.chdir(root);
fs.rmSync(dir,{recursive:true,force:true});
fs.mkdirSync(dir,{recursive:true});
for(const f of ['src/App','src/Core','Directory.Build.props','tools/android.ps1','tools/environment.ps1','docs/头像来源.json']){
 fs.cpSync(f,path.join(dir,f),{recursive:true,filter:name=>!['bin','obj'].includes(path.basename(name))});
}
process.chdir(dir);
function replace(file,from,to){
 const contents=fs.readFileSync(file,'utf8');
 if(!contents.includes(from))throw Error(file);
 fs.writeFileSync(file,contents.replace(from,()=>to));
}
replace('src/App/EmblemGrowth.csproj','studio.emblem.growth<','studio.emblem.growth.p124qa<');
replace('src/App/EmblemGrowth.csproj','纹章助手','纹章助手测速');
replace('src/App/AndroidManifest.xml','纹章助手','纹章助手测速');
replace('tools/android.ps1','studio.emblem.growth-Signed.apk','studio.emblem.growth.p124qa-Signed.apk');
const exercise=fs.readFileSync(path.join(root,'tests/mumu-p124.js'),'utf8');
replace('src/App/index.html','boot()',exercise+'\nboot().then(exerciseP124)');
cp.execFileSync('pwsh',['-NoProfile','-File','tools/android.ps1','-Abi','x64'],{stdio:'inherit',windowsHide:true});
