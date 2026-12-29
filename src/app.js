(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {cases}=Art, rows=Bench.evaluate(cases);
  const names=['All layouts', ...new Set(cases.map(c=>c.family))];
  let position=1, family=names[0];
  const format=(n,d=1,unit='')=>n==null?'N/A':n.toFixed(d)+unit;
  const percent=n=>n==null?'N/A':format(n*100,1,'%');
  const px=h=>h==null?'N/A':format(h*Bench.width/1000,2,' px');
  const verdict=(ok,value)=>`<span class="${ok==null?'na':ok?'good':'bad'}">${value??'N/A'}</span>`;
  const box=([x,y,w,h],guess)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#142d2b" stroke-width="10" opacity=".7" />
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${guess?'#ff6085':'#66fcf7'}" stroke-width="6" ${guess?'stroke-dasharray="19 10"':''}/>`;
  function explain(r) {
    if (r.issue) return [r.issue,'This trial is excluded from paired decisions. Valid individual fields still count toward their own metrics.'];
    const reading=r.ocrOK ? '' : ' The offer text is also incorrect.';
    if (!r.ruleOK) return ['The measurement crosses the cutoff',
      `The predicted height is ${format(r.error,2)} px ${r.predicted>r.actual?'above':'below'} the reference. That changes the rule’s answer from ${r.expected} to ${r.rule}.`+reading];
    if (!r.directOK) return ['Only the direct answer misses',
      'The predicted height stays on the correct side of 36 px. Applying the rule recovers the reference decision.'+reading];
    return [r.ocrOK?'Both decisions match':'The reading is wrong',
      'Both routes agree with the reference. The box and the offer text are scored independently.'+reading];
  }
  function render() {
    const c=cases[position], r=rows.find(t=>t.id===c.id && t.profile===$('profile').value && t.run===Number($('run').value));
    const overlay=($('truth').checked?box(c.truth.box,false):'')+($('guess').checked&&r.box?box(r.box,true):'');
    $('artTitle').innerHTML=`<b>${c.id} · ${c.family}</b> ${position+1} / 12`;
    $('art').innerHTML=c.svg.slice(0,-6)+overlay+'</svg>';
    $('raw').textContent=r.raw;
    const [title,why]=explain(r);
    const bar=(name,h)=>`<div class="reading">${name}<div class="track"><span style="width:${h==null?0:h*Bench.width/500}%"></span></div><b>${px(h)}</b></div>`;
    const line=(label,decision,status)=>`<div class="choice">${label}<b>${decision??'N/A'}</b>${status}</div>`;
    $('detail').innerHTML=`<div class="micro">Synthetic · ${c.id} / ${r.profile} / Run ${r.run}</div>
      <h3>Should the offer be enlarged?</h3>
      <p>Fit the square to a 360 × 640 slot. Keep the offer if its height reaches the 36 px mark.</p>
      <div class="ruler">${bar('Reference',r.actual)}${bar('Prediction',r.predicted)}</div>
      ${line('Reference rule',r.expected,'<span class="na">Control</span>')}
      ${line('Direct answer',r.direct,verdict(r.directOK,r.directOK==null?'N/A':r.directOK?'Correct':'Wrong'))}
      ${line('Measured + rule',r.rule,verdict(r.ruleOK,r.ruleOK==null?'N/A':r.ruleOK?'Correct':'Wrong'))}
      <div class="diagnosis"><b>${title}</b>${why}</div>
      <div class="note">Offer <b>${c.truth.text}</b> &nbsp; / &nbsp; Read <b>${r.text??'N/A'}</b> &nbsp; / &nbsp; Box IoU <b>${format(r.iou,2)}</b></div>`;
    for(const btn of $('gallery').querySelectorAll('button')) btn.setAttribute('aria-pressed',String(Number(btn.dataset.case)===position));
  }
  function table() {
    const ids=cases.filter(c=>family===names[0]||c.family===family).map(c=>c.id);
    const data=rows.filter(r=>ids.includes(r.id));
    $('caption').textContent=`Synthetic · ${family} · ${ids.length} ads × 3 runs per tested profile`;
    $('metrics').innerHTML=[...Bench.profiles,'Untested'].map(p=>{
      const m=Bench.summarize(data.filter(t=>t.profile===p));
      const cells=m.n?[m.complete+'/'+m.n,percent(m.ocr)+' ('+m.ocrN+')',format(m.mae,2,' px'),format(m.iou,2),m.paired,percent(m.direct),percent(m.rule),'$'+format(m.cost,4),format(m.p50,1,' ms')]:Array(9).fill('N/A');
      return `<tr><td><b>${p}</b></td>${cells.map(v=>'<td>'+v+'</td>').join('')}</tr>`;
    }).join('');
    const tests={all:()=>true, wrong:r=>r.directOK===false||r.ruleOK===false,
      diff:r=>r.direct&&r.rule&&r.direct!==r.rule, invalid:r=>r.issue, ocr:r=>r.ocrOK===false};
    const filtered=data.filter(tests[$('filter').value]);
    $('count').textContent=`Synthetic · ${family} · ${filtered.length} of ${data.length} trials`;
    $('log').innerHTML=filtered.map(r=>`<tr><td><button class="link" data-id="${r.id}" data-run="${r.run}" data-profile="${r.profile}" aria-label="Inspect ${r.id} ${r.profile} run ${r.run}">${r.id} ↗</button></td>
      <td>${r.profile}</td><td>${r.run}</td><td>${r.expected}</td><td>${verdict(r.directOK,r.direct)}</td><td>${verdict(r.ruleOK,r.rule)}</td>
      <td>${format(r.error,2,' px')}</td><td>${verdict(r.ocrOK,r.text)}</td><td>${r.issue??'Complete'}</td></tr>`).join('') ||
      '<tr><td colspan="9">No trials match these filters.</td></tr>';
    for(const b of $('filters').querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.family===family));
  }
  function save(blob,name) {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download=name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  $('gallery').innerHTML=cases.map((c,i)=>`<button data-case="${i}" aria-label="${c.id} ${c.family}">${c.svg}${c.id}</button>`).join('');
  $('filters').innerHTML=names.map(n=>`<button data-family="${n}">${n}</button>`).join('');
  $('gallery').onclick=e=>{const b=e.target.closest('button'); if(b){position=Number(b.dataset.case);render();}};
  $('filters').onclick=e=>{const b=e.target.closest('button'); if(b){family=b.dataset.family;table();}};
  $('filter').onchange=table;
  $('log').onclick=e=>{
    const b=e.target.closest('button'); if(!b)return;
    position=cases.findIndex(c=>c.id===b.dataset.id);
    $('profile').value=b.dataset.profile; $('run').value=b.dataset.run;
    render(); $('profile').focus({preventScroll:true}); $('explorer').scrollIntoView();
  };
  for(const id of ['profile','run','truth','guess']) $(id).onchange=render;
  $('prev').onclick=()=>{position=(position+cases.length-1)%cases.length;render();};
  $('next').onclick=()=>{position=(position+1)%cases.length;render();};
  $('export').onclick=()=>save(new Blob([Bench.csv(rows)],{type:'text/csv;charset=utf-8'}),'synthetic-trials-v1.csv');
  $('bundle').onclick=async()=>{
    const button=$('bundle'), images={};
    button.disabled=true;
    try {
      for(const c of cases){
        const canvas=await raster(c);
        images[c.id]=canvas.toDataURL('image/png');
      }
      save(new Blob([JSON.stringify(images)],{type:'application/json'}),'images.json');
      button.textContent='Download images.json';
    } catch {button.textContent='Retry export';}
    finally {button.disabled=false;}
  };
  async function raster(c){
    const url=URL.createObjectURL(new Blob([c.svg],{type:'image/svg+xml'}));
    try {
      const img=new Image(); img.src=url; await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=1000;
      canvas.getContext('2d').drawImage(img,0,0);
      return canvas;
    } finally {URL.revokeObjectURL(url);}
  }
  $('png').onclick=async()=>{
    const c=cases[position], button=$('png');
    button.disabled=true;
    try {
      const canvas=await raster(c);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob) throw Error('Empty export');
      save(blob,'synthetic-'+c.id+'.png'); button.textContent='Save PNG ↓';
    } catch {button.textContent='Retry PNG ↓';}
    finally {button.disabled=false;}
  };
  render(); table();
})();
