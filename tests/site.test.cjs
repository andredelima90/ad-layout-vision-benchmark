const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const data=require('../july-2026.json');
const actual=require('../benchmark/perception.json');
const configs=require('../benchmark/results/probe-matrix.json').models;
assert.equal(Object.keys(configs).length,20);
assert.equal(Object.values(configs).flatMap(x=>x.recommended_levels).length,34);
for(const r of data){
 assert(configs[r.model].recommended_levels.includes(r.setting));
 const p=actual.find(p=>p.model===r.model&&p.setting===r.setting);
 assert.equal(p.n,120);
 assert(Math.abs(r.perception-p.perception)<.006);
}
assert.equal(actual.filter(p=>p.n<120).length,1);
for(const id of ['explorer','images','code','method','prompt','perception','compliance','verdict']){
 assert(html.includes('data-tab="'+id+'"'));
 assert(html.includes('data-tab-panel="'+id+'"'));
}
assert(!html.includes('Atlas')&&!html.includes('Lumen'));
for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1]);
for(const path of ['inputs','benchmark/overlays','benchmark/capheight-overlays'])
 assert.equal(fs.readdirSync(path).length,24);
for(const m of fs.readFileSync('README.md','utf8').matchAll(/\]\(([^)]+)\)/g))
 if(!/^(https:|#)/.test(m[1])) assert(fs.existsSync(m[1]),m[1]);
console.log('20 models, 34 configurations, 1 pilot, 8 tabs and 72 image files verified');
