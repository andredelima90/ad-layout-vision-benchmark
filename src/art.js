// Original vector fixtures. One design unit is 1/1000 of the source width.
const Art = (() => {
  const families = [
    { name: 'Northline', layout: 'Alpine landscape', offer: '25%', x: 78, y: 372, ink: '#daff76', bg: '#122f48' },
    { name: 'Arco', layout: 'Product still life', offer: '30%', x: 75, y: 418, ink: '#442115', bg: '#ffdfb9' },
    { name: 'Side B', layout: 'Record sleeve', offer: '50%', x: 520, y: 335, ink: '#192c22', bg: '#c4eab5' }
  ];
  const heights = [80, 98, 100, 120];

  // The outlined digits have a known ink height. System font metrics cannot
  // change the tested region. The percent sign ends at x = 300.
  const paths = {
    0: 'M38 0Q76 0 76 50T38 100Q0 100 0 50T38 0Z M38 20Q23 20 23 50T38 80Q53 80 53 50T38 20Z',
    2: 'M0 34Q1 0 39 0Q76 0 76 31Q76 47 56 62L32 80H76V100H0V82L40 50Q53 40 53 31Q53 20 38 20Q24 20 23 34Z',
    3: 'M0 29Q4 0 39 0Q74 0 74 27Q74 42 60 48Q76 52 76 71Q76 100 38 100Q3 100 0 69H23Q25 81 39 81Q53 81 53 70Q53 58 35 58H27V40H36Q51 40 51 29Q51 19 38 19Q25 19 23 29Z',
    5: 'M6 0H72V20H25L23 38Q32 32 44 32Q76 32 76 65Q76 100 38 100Q4 100 0 71H23Q26 81 38 81Q53 81 53 66Q53 51 38 51Q27 51 22 58H1Z'
  };
  function lettering(text) {
    return `<path fill-rule="evenodd" d="${paths[text[0]]}"/><path transform="translate(86)" fill-rule="evenodd" d="${paths[text[1]]}"/>
    <path d="M185 100L265 0H286L206 100Z"/>
    <g stroke="currentColor" stroke-width="13" fill="none"><circle cx="195" cy="24" r="16.5"/><circle cx="277" cy="76" r="16.5"/></g>`;
  }
  function poster(f, h) {
    const { name, x, y, offer, ink, bg } = f;
    const label = (x,y,size,str,weight=700,space=0) =>
      `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" letter-spacing="${space}">${str}</text>`;
    let scene;
    if (name === 'Northline') {
      scene = `<circle cx="770" cy="405" r="170" fill="#ff9863"/>
      <path fill="#659baf" d="M0 668L182 575L296 635L500 475L550 499L722 324L1000 583V1000H0Z"/>
      <path fill="#f7f3db" d="M565 484L722 324L869 461L763 408L777 465L698 392L679 445L649 431Z"/>
      <path fill="#286177" d="M0 580L299 765L507 604L578 645L740 507L1000 684V1000H0Z"/>
      <path fill="#133a50" d="M0 784L410 649L616 817L1000 556V1000H0Z"/>
      <path fill="#081f32" d="M0 713L480 884L1000 745V1000H0Z"/>
      <path d="M758 1000Q453 925 680 883T644 790L606 761" stroke="#f3c979" stroke-width="7" fill="none"/>
      <g fill="#f9f9ed"><path d="M78 108L102 63L126 108H113L102 87L91 108Z"/>
      ${label(140,106,33,'NORTHLINE',700,5)}${label(71,261,122,'Trail days',800,-6)}
      ${label(78,317,32,'ALL HIKING GEAR',600,4)}${label(78,562,34,'OFF',700,4)}
      ${label(78,929,31,'Shop the collection  ↗',600)}</g>`;
    } else if (name === 'Arco') {
      scene = `<path fill="#f6b57d" d="M480 815V367a228 228 0 0 1 456 0V815Z"/>
      <path fill="#eaa064" d="M0 801H1000V1000H0Z"/><ellipse cx="759" cy="820" rx="206" ry="26" fill="#c87444"/>
      <path fill="#b73f25" d="M618 304H785L758 471C940 555 900 742 818 820H588C489 696 499 552 645 471Z"/>
      <path fill="#e65a32" d="M618 304H708L700 478Q536 613 675 820H588C489 696 499 552 645 471Z"/>
      <ellipse cx="702" cy="304" rx="84" ry="12" fill="#6e2e1e"/>
      <path d="M552 580Q693 636 853 580M538 628Q693 681 867 628" fill="none" stroke="#ffce91" stroke-width="12"/>
      <g fill="${ink}">${label(69,141,104,'arco.',800,-4)}${label(75,252,34,'STUDIO SALE',700,4)}
      ${label(75,313,37,'Handmade',500)}${label(75,359,37,'ceramics',500)}
      ${label(75,608,33,'OFF',700,5)}${label(75,930,32,'Explore the series  ↗')}</g>`;
    } else {
      const grooves = Array.from({length:22},(_,i)=>`<circle r="${144+i*10}" fill="none" stroke="#405847" stroke-width="2"/>`).join('');
      scene = `<g transform="translate(40 594)"><circle r="379" fill="#182e27"/>${grooves}
      <circle r="130" fill="#f591b6"/><circle r="13" fill="${bg}"/></g>
      <g fill="${ink}">${label(65,150,129,'Side B',800,-8)}${label(523,261,36,'VINYL WEEK',700,5)}
      ${label(523,536,35,'OFF',700,5)}${label(523,675,35,'Selected records',500)}
      ${label(523,720,35,'and box sets',500)}</g>
      <path fill="${ink}" d="M511 811H926V921H511Z"/><g fill="${bg}">${label(552,881,34,'Dig the crates  ↗')}</g>
      <circle cx="867" cy="108" r="42" fill="#f591b6"/><circle cx="867" cy="108" r="11" fill="${ink}"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000" role="img" aria-label="${name} fictional campaign" font-family="Arial, sans-serif">
    <rect width="1000" height="1000" fill="${bg}"/>${scene}
    <svg data-role="offer" x="${x}" y="${y}" width="${3*h}" height="${h}" viewBox="0 0 300 100" color="${ink}" fill="${ink}"><title>${offer}</title>${lettering(offer)}</svg>
</svg>`;
  }
  // Only for the fixed, trusted template above. Never parse arbitrary user XML.
  function read(svg) {
    const m = svg.match(/<svg data-role="offer" x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" [^>]*><title>(\d{2}%)<\/title>/);
    if (!m) throw Error('Missing offer geometry');
    const [x,y,w,h] = m.slice(1,5).map(Number);
    if (w !== h*3 || h <= 0 || x+w > 1000 || y+h > 1000) throw Error('Invalid offer bounds');
    return {text:m[5], box:[x,y,w,h]};
  }
  const cases = families.flatMap((f,i)=>heights.map((h,j)=>{
    const svg = poster(f,h);
    return {id:'ABC'[i]+(j+1), family:f.name, layout:f.layout, svg, truth:read(svg)};
  }));
  return {cases, read};
})();
if (typeof module !== 'undefined') module.exports = Art;
