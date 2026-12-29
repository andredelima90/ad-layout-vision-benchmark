const el=id=>document.getElementById(id);
const number=(v,k)=>v==null?'—':v.toFixed(k==='usd'?4:1);
const label=r=>r.model.split('/')[1]+' · '+r.setting;
let selected=0;
function profile(r){
 selected=r.id;
 const items={perception:'Perception',compliance:'Compliance',layout:'Layout',ocr:'OCR',geometry:'Geometry',edge:'Edge contact',subject:'Subject count',direct:'Direct decision',v2:'Measured v2',v21:'Measured v2.1',p50:'Median seconds',usd:'USD / valid analysis'};
 el('profile').innerHTML='<div class="mono eyebrow">'+r.provider+' / '+r.setting+'</div><h2>'+r.model.split('/')[1]+'</h2><p>Perception · 95% CI '+r.ci95.join(' – ')+'</p>'+
 Object.entries(items).map(([k,v])=>'<div class="pair">'+v+'<b>'+number(r[k],k)+'</b></div>').join('')+
 '<p>120 observations · 24 ads<br>— indicates an untested metric.</p>';
 for(const b of el('boards').children)b.setAttribute('aria-pressed',String(+b.dataset.row===selected));
}
function draw(){
 const key=el('metric').value,provider=el('vendor').value;
 const rows=matrix.filter(r=>!provider||r.provider===provider);
 const low=['p50','usd'].includes(key);
 rows.sort((a,b)=>a[key]==null?(b[key]==null?b.perception-a.perception:1):b[key]==null?-1:(low?1:-1)*(a[key]-b[key]));
 const max=low?Math.max(...rows.map(r=>r[key])):100;
 el('shown').textContent=rows.length+' configurations · '+(low?'Lower is better':'Higher is better');
 el('boards').innerHTML=rows.map((r,i)=>{
 const v=r[key],w=v==null?0:100*v/max;
 return '<button class="model" data-row="'+r.id+'"><small>'+(v==null?'—':String(i+1).padStart(2,'0'))+'</small><span>'+label(r)+'</span><span class="rail"><i style="width:'+w+'%"></i></span><b>'+(v==null?'N/A':number(v,key))+'</b></button>';
 }).join('');
 profile(rows.find(r=>r.id===selected)||rows[0]);
}
el('boards').onclick=e=>{
 const b=e.target.closest('button');
 if(b){profile(matrix[+b.dataset.row]);if(matchMedia('(max-width:760px)').matches)el('profile').scrollIntoView({block:'nearest'});}
};
el('metric').onchange=el('vendor').onchange=draw;
draw();
let current=0;
function show(i){
 current=(i+images.length)%images.length;
 const a=images[current],file=a.files[el('layer').selectedIndex];
 el('imName').textContent='Ad '+a.id+' / '+a.layout+' · '+a.language.toUpperCase();
 el('large').src=file;
 el('large').alt=el('imName').textContent+' · '+el('layer').value;
 el('full').href=file;
 if(!el('light').open)el('light').showModal();
}
for(const b of document.querySelectorAll('.shot'))b.onclick=()=>{el('layer').selectedIndex=0;show(+b.dataset.image);};
el('prevAd').onclick=()=>show(current-1);
el('nextAd').onclick=()=>show(current+1);
el('layer').onchange=()=>show(current);
el('closeAd').onclick=()=>el('light').close();
el('light').onkeydown=e=>{
 if(e.target===el('layer'))return;
 if(e.key==='ArrowLeft')show(current-1);
 if(e.key==='ArrowRight')show(current+1);
};
