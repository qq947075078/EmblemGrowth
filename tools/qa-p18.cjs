// Build an isolated, instrumented P18 QA app. Never patch the regular package.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'out','qa180');
process.chdir(root);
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
replace('src/App/EmblemGrowth.csproj','studio.emblem.growth<','studio.emblem.growth.p18qa<');
replace('src/App/EmblemGrowth.csproj','纹章助手','纹章助手测试');
replace('src/App/AndroidManifest.xml','纹章助手','纹章助手测试');
replace('tools/android.ps1','studio.emblem.growth-Signed.apk','studio.emblem.growth.p18qa-Signed.apk');
const samples=path.join(root,'docs/实机样本/截图');
const first=fs.readdirSync(samples).filter(n=>/\.jpe?g$/i.test(n)).sort()[0];
const exercise=fs.readFileSync(path.join(root,'tests/mumu-p18.js'),'utf8').replace('QA_SAMPLE',fs.readFileSync(path.join(samples,first)).toString('base64'));
replace('src/App/index.html','boot()',exercise+'\nboot().then(exerciseP18)');
cp.execFileSync('pwsh',['-NoProfile','-File','tools/android.ps1','-Abi','x64'],{stdio:'inherit',windowsHide:true});
