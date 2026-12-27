// Keep selection values as original class indices. Browsing a tier never commits a change.
function jobIcon(j){
 return j?.icon?'<img class="jobIcon" src="classicons/'+j.icon+'" width="32" height="32" alt="" aria-hidden="true" onerror="this.hidden=true">':''
}
function jobLock(j,unit){
 return j.femaleOnly&&!unit.female?'仅限女性':j.mountType&&unit.footOnly?'该角色仅限步行':''
}
function jobCaption(index){
 const j=catalog.jobs[index];
 return j?jobIcon(j)+'<span class="jobTier">'+j.tier+'</span>'+txt(j.name):'仅当前配置'
}
function jobField(id,value){
 const heading=id==='job'?'职业':'备选职业';
 return '<div class="jobField"><input type="hidden" id="'+id+'" value="'+value+'">'+
  '<button class="jobOpen" type="button" id="'+id+'Open" aria-haspopup="dialog" onclick="chooseJob(\''+id+'\')">'+
  '<small>'+heading+'</small><span class="jobValue" id="'+id+'Label">'+jobCaption(value)+'</span>'+
  '<span class="jobArrow" aria-hidden="true">›</span></button></div>'
}
function chooseJob(id){
 const alt=id==='altJob',input=el(id), selected=+input.value,box=el('jobPicker');
 const unit=catalog.units[alt?s.unit:+el('unit').value];
 const tiers=[...new Set(catalog.jobs.map(j=>j.tier))];
 const selectedTier=catalog.jobs[selected<0?current(s).job:selected].tier;
 el('pickHeading').textContent=alt?'选择备选职业':'选择职业';
 el('noAlt').hidden=!alt;
 function commit(value){
   box.close();
   if(value===selected)return;
   input.value=value;
   el(id+'Label').innerHTML=jobCaption(value);
   if(alt){invalidate();animalsForAlt()}
   else input.dispatchEvent(new Event('change'));
 }
 function draw(tier){
   for(const button of el('tierTabs').children)button.setAttribute('aria-pressed',String(button.dataset.tier===tier));
   el('jobList').innerHTML=catalog.jobs.map((j,i)=>{
     if(j.tier!==tier)return '';
     const locked=jobLock(j,unit);
     const note=locked||(j.mountType?'坐骑 · '+j.mountType:'');
     return '<button type="button" data-job="'+i+'" aria-pressed="'+(i===selected)+'" '+(locked?'disabled':'')+'>'+
       jobIcon(j)+'<span>'+txt(j.name)+(note?'<small>'+note+'</small>':'')+'</span></button>'
   }).join('');
   el('jobList').scrollTop=0;
 }
 el('tierTabs').innerHTML=tiers.map(t=>'<button type="button" data-tier="'+t+'">'+t+'</button>').join('');
 el('tierTabs').onclick=e=>{if(e.target.dataset.tier)draw(e.target.dataset.tier)};
 el('jobList').onclick=e=>{
   const btn=e.target.closest('button[data-job]');
   if(btn&&!btn.disabled)commit(+btn.dataset.job)
 };
 el('noAlt').onclick=()=>commit(-1);
 draw(selectedTier);box.showModal();
 el('jobList').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
}
function mountFields(job,animal,bond,alt){
 const id=alt?'altAnimal':'animal',level=alt?'altBond':'bond',j=catalog.jobs[job];
 const i=j.animals.findIndex(a=>a.id===animal)+1;
 return '<div class="mountRow" '+(!j.animals.length?'hidden':'')+'>'+
   select(id,'坐骑 · '+j.mountType,['未装备',...j.animals.map(a=>a.name)],i)+
   select(level,'友好度',[0,1,2,3,4,5],bond)+'</div>'
}
// Keep option values stable because setup/recovery use the original job indices.
function filterMountSelect(selectEl,job,unit,k){
 const animals=catalog.jobs[job].animals;
 animals.forEach((a,i)=>{
  const option=selectEl.options[i+1];
  option.disabled=option.hidden=!mountAllowed(a,unit,k);
  if(option.disabled&&option.selected)selectEl.value='0'
 });
 selectEl.disabled=!animals.some(a=>mountAllowed(a,unit,k));
 if(animals.length&&k?.stage===1)selectEl.closest('label').insertAdjacentHTML('afterend','<small class="hint">'+txt(mountHint(k,unit))+'</small>')
}
function syncMount(alt){
 const mount=el(alt?'altAnimal':'animal'),bond=el(alt?'altBond':'bond');
 bond.disabled=mount.value==='0';
}
