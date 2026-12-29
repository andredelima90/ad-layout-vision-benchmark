'use strict';
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {score,summarize} = require('./src/benchmark.js');
const ads = require('./reference.json');
const prompts = {
  direct: 'The square ad will be displayed at 360 px wide. The large percentage offer, excluding OFF, must be at least 36 px tall. Should it be enlarged? Return only JSON with direct set to "Keep" or "Enlarge".',
  measure: 'Read the large percentage offer including % but excluding OFF. Locate its tight bounds in the 1000 by 1000 image. Return only JSON with text (string) and box [left, top, width, height] in pixels from the top left.'
};
function plan(models, repeats) {
  if (!models.length || new Set(models).size !== models.length || models.some(m=>!m.trim()) ||
      !Number.isInteger(repeats) || repeats<1) throw Error('Specify distinct model IDs and a positive repeat count');
  const tasks=[];
  for(let run=1;run<=repeats;run++) for (const [i,{id}] of ads.entries()) {
    for(let j=0;j<models.length;j++) for(const route of Object.keys(prompts))
      tasks.push({model:models[(i+j+run-1)%models.length],id,run,route});
  }
  return tasks;
}
function report({models,repeats,records}) {
  const tasks=plan(models,repeats);
  if(records.length!==tasks.length || tasks.some((task,i)=>Object.keys(task).some(k=>records[i][k]!==task[k])))
    throw Error('Incomplete or reordered observations');
  return models.map(model=>{
    const data=records.filter(r=>r.model===model);
    const rows=[];
    for(let i=0;i<data.length;i+=2){
      const [a,b]=data.slice(i,i+2);
      const truth=ads.find(x=>x.id===a.id);
      const {direct}=score(truth,a.raw);
      const {text,box}=score(truth,b.raw);
      rows.push({...score(truth,JSON.stringify({direct,text,box})),ms:a.ms+b.ms});
    }
    const stats=summarize(rows);
    return {model,n:rows.length,paired:stats.paired,directHits:rows.filter(r=>r.directOK).length,
      ruleHits:rows.filter(r=>r.ruleOK).length,exactReads:rows.filter(r=>r.ocrOK).length,
      boxes:stats.boxN,maePx:stats.mae,iou:stats.iou,p50PairMs:stats.p50};
  }).sort((a,b)=>b.ruleHits-a.ruleHits);
}
async function main([mode,file,count,...models]){
  if(mode==='report') return console.table(report(JSON.parse(fs.readFileSync(file))));
  if(!['plan','run'].includes(mode)) throw Error('Use plan|run images.json repeats model... or report observations.json');
  const repeats=Number(count), tasks=plan(models,repeats);
  const images=JSON.parse(fs.readFileSync(file));
  const hashes={};
  for(const {id} of ads){
    const data=images[id];
    if(typeof data!=='string'||!data.startsWith('data:image/png;base64,')) throw Error('Missing PNG '+id);
    const bytes=Buffer.from(data.split(',')[1],'base64');
    if(bytes.toString('hex',0,8)!=='89504e470d0a1a0a'||bytes.readUInt32BE(16)!==1000||bytes.readUInt32BE(20)!==1000)
      throw Error('Expected 1000 x 1000 PNG '+id);
    hashes[id]=createHash('sha256').update(bytes).digest('hex');
  }
  console.log(models,tasks.length,'requests');
  if(mode==='plan') return;
  const endpoint=new URL(process.env.VISION_URL || 'http://127.0.0.1:1234/v1/chat/completions');
  if(endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    !(endpoint.protocol==='https:' || (endpoint.protocol==='http:' && endpoint.hostname==='127.0.0.1')))
    throw Error('Use HTTPS or loopback HTTP with no credentials or query in URL');
  const headers={'Content-Type':'application/json'};
  if(process.env.VISION_KEY) headers.Authorization='Bearer '+process.env.VISION_KEY;
  const records=[], started=new Date().toISOString();
  const out='observations-'+Date.now()+'.json';
  for(const task of tasks){
    const start=performance.now();
    let raw=null, error=null, returnedModel=null, usage=null;
    try{
      const res=await fetch(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(120000),
        body:JSON.stringify({model:task.model,messages:[{role:'user',content:[
          {type:'text',text:prompts[task.route]},{type:'image_url',image_url:{url:images[task.id]}}
        ]}]})});
      if(!res.ok) throw Error('HTTP '+res.status);
      const body=await res.json();
      returnedModel=body.model??null;
      usage=body.usage??null;
      const value=body.choices?.[0]?.message?.content;
      if(typeof value!=='string') throw Error('No text');
      raw=value;
    }catch(e){error=e.message;}
    records.push({...task,returnedModel,raw,error,usage,ms:Math.round(performance.now()-start)});
    fs.writeFileSync(out,JSON.stringify({started,provider:endpoint.origin,models,repeats,prompts,hashes,records},null,2));
    if(error && /^(fetch failed|HTTP (401|403|429))$/.test(error)) throw Error(error+'; partial log in '+out);
  }
  console.log(out);
  console.table(report({models,repeats,records}));
}
module.exports={plan,report};
if(require.main===module) main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
