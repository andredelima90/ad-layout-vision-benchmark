'use strict';
// Run from the project root. No dependencies, HTTP requests or external files.
const fs = require('node:fs');
const Art = require('./src/art.js');
const Bench = require('./src/benchmark.js');
const read = name=>fs.readFileSync(name,'utf8').replace(/\r\n/g,'\n');
function write(file, content) {
  const expected=content.trimEnd()+'\n';
  if(process.argv.includes('--check')) {
    if(read(file)!==expected) throw Error('Out of date: '+file);
  } else {
    fs.writeFileSync(file,expected);
  }
}
const script=['art','benchmark','app'].map(name=>read('src/'+name+'.js')).join('\n');
const html=read('src/page.html').replace('/* STYLE */',()=>read('src/style.css')).replace('/* SCRIPT */',()=>script);
const ranking=require('./ranking.cjs');
write('results.md',ranking.markdown);
write('demo.html',html.replace('<!-- RANKING -->',()=>ranking.html));
write('index.html',require('./site.cjs'));
if(!process.argv.includes('--check')) fs.mkdirSync('samples',{recursive:true});
for(const c of Art.cases) write('samples/'+c.id+'.svg',c.svg);
write('reference.json', JSON.stringify(Art.cases.map(({id,family,layout,truth})=>({id,family,layout,...truth})),null,2));
const rows=Bench.evaluate(Art.cases);
write('synthetic-trials.csv',Bench.csv(rows).replace(/\r\n/g,'\n'));
const plates=[1,6,11].map((index,i)=>{
  const c=Art.cases[index],x=28+i*390;
  return c.svg.replace('<svg ',`<svg x="${x}" y="88" `).replace('width="1000" height="1000"','width="364" height="364"')+
    `<text x="${x}" y="489" font-size="19" font-weight="700">${c.id}  /  ${c.family}</text>
    <text x="${x}" y="517" font-size="17">${(c.truth.box[3]*Bench.width/1000).toFixed(2)} px  ·  ${Bench.decide(c.truth.box[3])}</text>`;
});
write('preview.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="548" viewBox="0 0 1200 548" font-family="Arial, sans-serif" fill="#172a28">
  <rect width="1200" height="548" fill="#eff3ee"/>
  <text x="28" y="51" font-size="25" font-weight="700">Ad Layout Vision Benchmark</text>
  <text x="1169" y="50" font-size="18" text-anchor="end">July 2026 study  /  Synthetic examples  /  36 px minimum</text>
  ${plates.join('\n')}
</svg>`);
console.log('Verified companion v1 · '+Art.cases.length+' illustrations · '+rows.length+' synthetic trials');
