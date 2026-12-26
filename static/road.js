// 고등학교로 이어지는 길 그림. 첫 화면과 회원 화면의 머리말에 함께 씁니다.
const SVG = 'http://www.w3.org/2000/svg';
const make = (tag, props, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); n.append(...kids); return n; };
const p = (cls, d) => make('path', { class: cls, d });
export function road(box) {
  const windows = [0, 1, 2, 3, 4, 5].flatMap((i) => [make('rect', { class: 'win', x: 512 + i * 17 + (i > 2 ? 26 : 0), y: 89, width: 9, height: 11 }), make('rect', { class: 'win', x: 512 + i * 17 + (i > 2 ? 26 : 0), y: 108, width: 9, height: 11 })]);
  const tree = (x, y, s) => make('g', { transform: `translate(${x} ${y}) scale(${s})` }, p('trunk', 'M-2 0v-22h4V0z'), make('ellipse', { class: 'tree', cx: 0, cy: -30, rx: 13, ry: 18 }));
  const school = make('g', {}, p('wall', 'M504 128V80h56V62h22v18h56v48z'), p('roof', 'M498 80h146l-8-9H506zM554 62l17-17 17 17z'), ...windows, p('door', 'M563 128v-20h16v20z'), make('circle', { class: 'win', cx: 571, cy: 74, r: 6 }), p('pole', 'M571 46V20'), p('flag', 'M572 20l20 6-20 7z'));
  box.prepend(make('svg', { class: 'road', viewBox: '0 0 720 300', preserveAspectRatio: 'xMaxYMax slice', 'aria-hidden': 'true' },
    make('circle', { class: 'sun', cx: 404, cy: 74, r: 30 }), p('far', 'M0 190Q150 96 300 158T560 126T720 118V300H0z'), school, tree(478, 134, 1), tree(660, 130, 1.15), tree(690, 134, .9),
    p('mid', 'M0 226Q180 140 400 166T720 124V300H0z'), p('way', 'M586 127C600 150 520 156 452 170C350 190 384 214 480 222C600 232 560 262 400 300H640C740 262 716 214 574 202C484 194 470 186 520 176C600 162 624 150 598 127z'), p('line', 'M592 130C606 154 548 160 486 174C404 192 432 208 526 214C652 224 640 262 520 300'), tree(330, 198, 1.2), tree(300, 206, .9), tree(676, 190, 1.3), p('near', 'M0 262Q160 206 330 252T420 300H0z'), tree(120, 256, 1.5), tree(164, 262, 1.1)));
}
document.querySelectorAll('[data-road]').forEach(road);
