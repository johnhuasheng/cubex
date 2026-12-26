// 独立的魔方模型：不引用 index.html 里的任何代码，专门用来核对它。
// 每个色块 = 位置 + 朝向，转动用叉积公式计算；54 格的顺序是 Kociemba 标准 URFDLB。
const N = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
// 每面左上角的位置、向右一格、向下一格
const GRID = {
  U: [[-1, 1, -1], [1, 0, 0], [0, 0, 1]], R: [[1, 1, 1], [0, 0, -1], [0, -1, 0]], F: [[-1, 1, 1], [1, 0, 0], [0, -1, 0]],
  D: [[-1, -1, 1], [1, 0, 0], [0, 0, -1]], L: [[-1, 1, -1], [0, 0, 1], [0, -1, 0]], B: [[1, 1, -1], [-1, 0, 0], [0, -1, 0]],
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const id = (p, n) => [...p, ...n].map((v) => v + 1).join('');
const SLOT = [], AT = {};
for (const f of 'URFDLB') for (let k = 0; k < 9; k++) {
  const [o, r, d] = GRID[f], p = o.map((v, a) => v + r[a] * (k % 3) + d[a] * Math.floor(k / 3));
  AT[id(p, N[f])] = SLOT.length; SLOT.push([p, N[f]]);
}
// 记号 → [转轴面, 哪些层参与（沿该面法向的坐标）]
const TURN = { x: ['R', [-1, 0, 1]], y: ['U', [-1, 0, 1]], z: ['F', [-1, 0, 1]], M: ['L', [0]], E: ['D', [0]], S: ['F', [0]] };
for (const f of 'URFDLB') { TURN[f] = [f, [1]]; TURN[f.toLowerCase()] = [f, [0, 1]]; }
const quarter = {};
for (const b in TURN) {
  const [f, layers] = TURN[b], n = N[f];
  const cw = (v) => cross(v, n).map((c, a) => c + n[a] * dot(n, v)); // 正对该面看，顺时针 90°
  quarter[b] = SLOT.map(([p, m]) => (layers.includes(dot(p, n)) ? AT[id(cw(p), cw(m))] : AT[id(p, m)]));
}
export const SOLVED = [...'URFDLB'].map((f) => f.repeat(9)).join('');
export function turn(s, token) {
  const m = /^([URFDLBurfdlbMESxyz])(['2]?)$/.exec(token);
  if (!m) throw new Error('不认识的记号 ' + token);
  for (let k = m[2] === '2' ? 2 : m[2] ? 3 : 1; k; k--) { const o = []; quarter[m[1]].forEach((to, i) => { o[to] = s[i]; }); s = o.join(''); }
  return s;
}
export const run = (s, moves) => (Array.isArray(moves) ? moves : moves.split(' ').filter(Boolean)).reduce(turn, s);
export const solved = (s) => [0, 1, 2, 3, 4, 5].every((f) => new Set(s.slice(f * 9, f * 9 + 9)).size === 1);

// 先证明这个模型自己是对的：用公开的已知事实
export function selfTest() {
  const order = (alg) => { let s = run(SOLVED, alg), n = 1; while (s !== SOLVED) { s = run(s, alg); n++; } return n; };
  const facts = [
    ['R 后的标准字符串', run(SOLVED, 'R') === 'UUFUUFUUFRRRRRRRRRFFDFFDFFDDDBDDBDDBLLLLLLLLLUBBUBBUBB'],
    ["R U R' U' 周期 6", order("R U R' U'") === 6], ['R U 周期 105', order('R U') === 105],
    ["R U2 D' B D' 周期 1260", order("R U2 D' B D'") === 1260],
    ['T 换做两次还原', order("R U R' U' R' F R2 U' R' U' R U R' F'") === 2],
    ["x = R M' L'", run(SOLVED, 'x') === run(SOLVED, "R M' L'")], ["z = F S B'", run(SOLVED, 'z') === run(SOLVED, "F S B'")],
  ];
  const bad = facts.filter((f) => !f[1]);
  if (bad.length) throw new Error('独立模型自身有误：' + bad.map((f) => f[0]).join('、'));
  return facts.length;
}
