// All outputs, costs and durations are deterministic teaching examples.
const Bench = (() => {
  const width = 360, minimum = 36;
  const profiles = ['Atlas', 'Lumen'];
  const repeats = [1,2,3];
  const fixtures = [
    // Independent direct answers (E = enlarge, K = keep) and height estimates.
    { direct:['EKKKEEKKKEKK','EEKKEEKEEKKK','EKEKEKKKEEKK'],
      heights:[84,103,105,121,77,96,99,117,88,102,104,123] },
    { direct:['EEKKEKEKEEKK','EKKKEEKKEEKK','EEKKKEKKEKEK'],
      heights:[77,96,97,118,80,94,101,119,75,95,96,114] }
  ];
  function simulate(index, profile, run, truth) {
    const p = profiles.indexOf(profile);
    const f = fixtures[p], key = index + 3*run + p;
    const ms = 460 + p*510 + (key*117)%390;
    const usd = (p ? 0.007 : 0.003) + (key%3)*0.0002;
    if (index === 10 && run === 3 && p === 0) return {raw:'{invalid',usd,ms};
    const h = f.heights[index] + [0,2,-3][run-1];
    const [x,y,w] = truth.box;
    const body = {
      text:key%11===0 ? truth.text.replace('0','O').replace('5','S') : truth.text,
      direct:f.direct[run-1][index]==='E' ? 'Enlarge' : 'Keep',
      box:[x+(key%5-2)*5, y+(key%4-2)*6, w+(key%7-3)*6, h]
    };
    if (index === 4 && p === 1 && run === 2) delete body.box;
    return {raw:JSON.stringify(body),usd,ms};
  }
  function validBox(b) {
    return Array.isArray(b) && b.length===4 && b.every(Number.isFinite)
      && b[0]>=0 && b[1]>=0 && b[2]>0 && b[3]>0 && b[0]+b[2]<=1000 && b[1]+b[3]<=1000;
  }
  function decide(h) {
    return Number.isFinite(h) && h>0 && h<=1000 ? (h*width < minimum*1000 ? 'Enlarge':'Keep') : null;
  }
  function overlap([x,y,w,h],[a,b,c,d]) {
    const common=Math.max(0,Math.min(x+w,a+c)-Math.max(x,a))*Math.max(0,Math.min(y+h,b+d)-Math.max(y,b));
    return common/(w*h+c*d-common);
  }
  function score(truth,raw) {
    let r;
    try { r=JSON.parse(raw); } catch { r=null; }
    const valid=r && !Array.isArray(r) && typeof r==='object';
    const direct=valid && ['Enlarge','Keep'].includes(r.direct) ? r.direct:null;
    const box=valid && validBox(r.box) ? r.box:null;
    const text=valid && typeof r.text==='string' && r.text.trim() ? r.text.trim():null;
    const actual=truth.box[3], predicted=box?.[3] ?? null;
    const expected=decide(actual), rule=decide(predicted);
    const issue=!valid ? 'Invalid response' : !box ? 'Missing or invalid box' :
      !direct || !text ? 'Incomplete response' : null;
    return {direct,expected,rule,box,text,actual,predicted,issue,
      directOK: direct ? direct===expected : null, ruleOK: rule ? rule===expected : null,
      ocrOK: text===null ? null : text===truth.text,
      error:box ? Math.abs(predicted-actual)*width/1000 : null,
      iou:box ? overlap(truth.box,box) : null};
  }
  function evaluate(cases) {
    return profiles.flatMap(profile=>repeats.flatMap(run=>cases.map((c,i)=>{
      const sample=simulate(i,profile,run,c.truth);
      return {id:c.id,profile,run,...sample,...score(c.truth,sample.raw)};
    })));
  }
  const mean=a=>a.length ? a.reduce((x,y)=>x+Number(y),0)/a.length:null;
  function summarize(rows) {
    const values=k=>rows.map(r=>r[k]).filter(v=>v!=null);
    const paired=rows.filter(r=>r.directOK!=null && r.ruleOK!=null);
    const times=values('ms').sort((a,b)=>a-b), mid=Math.floor(times.length/2);
    return {n:rows.length, complete:rows.filter(r=>!r.issue).length, paired:paired.length,
      ocr:mean(values('ocrOK')), ocrN:values('ocrOK').length,
      mae:mean(values('error')), boxN:values('error').length, iou:mean(values('iou')),
      direct:mean(paired.map(r=>r.directOK)), rule:mean(paired.map(r=>r.ruleOK)),
      cost:rows.length ? rows.reduce((s,r)=>s+r.usd,0):null,
      p50:times.length ? (times[mid]+times[Math.floor((times.length-1)/2)])/2:null};
  }
  function csv(rows) {
    const fields=['id','profile','run','expected','direct','rule','actual','predicted','text','ocrOK',
      'directOK','ruleOK','error','iou','issue','usd','ms','raw'];
    const quote=v=>'"'+String(v??'N/A').replaceAll('"','""')+'"';
    return ['source,version,'+fields.join(','),...rows.map(r=>
      'synthetic-demo,v1,'+fields.map(k=>quote(k==='usd'?r.usd.toFixed(4):r[k])).join(','))].join('\r\n');
  }
  return {width,minimum,profiles,repeats,decide,score,evaluate,summarize,csv};
})();
if (typeof module !== 'undefined') module.exports = Bench;
