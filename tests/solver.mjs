// 求解正确性：node tests/solver.mjs [每个来源的数量，默认 200]
// 从 index.html 取出 core、solver、validate、lbl 原样运行，每个解都交给 cube.mjs 独立转一遍。
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import vm from 'node:vm';
import * as cube from './cube.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = (id) => html.match(new RegExp(`<script[^>]*id="src-${id}"[^>]*>([\\s\\S]*?)</script>`))[1];
function load() {
  for (const id of ['core', 'solver', 'validate', 'lbl']) vm.runInThisContext(src(id), { filename: id + '.js' });
  return globalThis.CubeX;
}
function walk(n) { // 自己的打乱，不用被测代码的 scramble
  const out = [];
  while (out.length < n) { const f = 'URFDLB'[randomInt(6)]; if (out.length && out.at(-1)[0] === f) continue; out.push(f + ['', "'", '2'][randomInt(3)]); }
  return out;
}
// 七个阶段的目标，按教学文案独立写成色块条件
const C = (s, f) => s['URFDLB'.indexOf(f) * 9 + 4], SIDES = ['R', 'F', 'L', 'B'], at = (s, f, k) => s['URFDLB'.indexOf(f) * 9 + k];
const all = (s, f, ks) => ks.every((k) => at(s, f, k) === C(s, f)), sides = (s, ks) => SIDES.every((f) => all(s, f, ks));
const GOAL = [null, (s) => all(s, 'D', [1, 3, 5, 7]) && sides(s, [7]), (s) => all(s, 'D', [0, 1, 2, 3, 5, 6, 7, 8]) && sides(s, [6, 7, 8]),
  (s) => sides(s, [3, 5]), (s) => all(s, 'U', [1, 3, 5, 7]), (s) => all(s, 'U', [0, 2, 6, 8]), (s) => SIDES.every((f) => at(s, f, 0) === at(s, f, 2)), cube.solved];

if (!isMainThread) {
  const { Core, Solver, Validate, LBL } = load(), t = performance.now();
  Solver.init();
  const init = performance.now() - t, rows = [];
  for (const [kind, given] of workerData) {
    const s = given || (kind === 'app' ? Core.randomState() : cube.run(cube.SOLVED, walk(25))), bad = [];
    let t0 = performance.now(); const a = Solver.solve(s), fastMs = performance.now() - t0;
    t0 = performance.now(); const b = LBL.solve(s), lblMs = performance.now() - t0;
    if (!Validate.check(s).ok) bad.push('合法状态被判为不合法');
    if (!a.ok || !cube.solved(cube.run(s, a.moves))) bad.push('最快解法没有复原 ' + (a.error || a.moves.join(' ')));
    if (!b.ok || !cube.solved(cube.run(s, b.moves))) bad.push('层先法没有复原 ' + (b.error || b.moves.join(' ')));
    let cur = s;
    for (const g of b.stages) { cur = cube.run(cur, g.moves); for (let k = 1; k <= g.id; k++) if (!GOAL[k](cur)) bad.push(`层先法做完第 ${g.id} 步时，第 ${k} 步的目标不成立`); }
    rows.push({ kind, s, bad, fast: a.moves.length, fastMs, lbl: b.moves.length, lblMs, stages: b.stages.map((g) => g.moves.length) });
  }
  parentPort.postMessage({ init, rows });
} else {
  const begin = performance.now(), n = +process.argv[2] || 200, fails = [];
  console.log(`独立模型自查：${cube.selfTest()} 条已知事实全部成立`);
  const jobs = [];
  for (let i = 0; i < n; i++) jobs.push(['walk'], ['app']);
  const superflip = "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2";
  const special = [cube.SOLVED, cube.run(cube.SOLVED, superflip), cube.run(cube.SOLVED, 'M2 E2 S2'), cube.run(cube.SOLVED, "U D' R L' F B' U D'")];
  for (const f of 'URFDLB') for (const x of ['', "'", '2']) special.push(cube.run(cube.SOLVED, f + x));
  // 整个魔方换 24 种朝向（中心块不在原位）
  for (const a of ['', 'x', 'x2', "x'", 'z', "z'"]) for (const b of ['', 'y', 'y2', "y'"]) special.push(cube.run(cube.SOLVED, [...walk(25), a, b].filter(Boolean)));
  special.forEach((s) => jobs.push(['special', s]));

  const K = 6, parts = await Promise.all(Array.from({ length: K }, (_, k) => new Promise((res, rej) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % K === k) }); w.on('message', res); w.on('error', rej);
  })));
  const rows = parts.flatMap((p) => p.rows);
  const stat = (a, d = 1) => { a = a.slice().sort((x, y) => x - y); return `平均 ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(d)}，中位 ${a[a.length >> 1].toFixed(d)}，最小 ${a[0].toFixed(d)}，最大 ${a.at(-1).toFixed(d)}`; };
  for (const r of rows) for (const b of r.bad) fails.push(`[${r.kind}] ${r.s}：${b}`);
  const rnd = rows.filter((r) => r.kind !== 'special');
  console.log(`随机状态 ${rnd.length} 个（${n} 个 25 步打乱 + ${n} 个均匀随机），另有特殊状态 ${special.length} 个`);
  console.log('最快解法 步数：' + stat(rnd.map((r) => r.fast)) + '\n最快解法 毫秒：' + stat(rnd.map((r) => r.fastMs)));
  console.log('层先法   步数：' + stat(rnd.map((r) => r.lbl), 0) + '\n层先法   毫秒：' + stat(rnd.map((r) => r.lblMs), 2));
  console.log('层先法各阶段平均步数：' + [0, 1, 2, 3, 4, 5, 6].map((k) => (rnd.reduce((x, r) => x + r.stages[k], 0) / rnd.length).toFixed(1)).join(' / '));
  console.log('求解表初始化毫秒：' + parts.map((p) => p.init.toFixed(0)).join('、') + `（${K} 个线程同时跑）`);

  // 不合法的状态必须被拒绝
  const { Core, Solver, Validate, LBL } = load(), E = Core.EDGE_F, Q = Core.CORNER_F;
  const put = (s, to, from) => { const o = [...s]; to.forEach((t, k) => { o[t] = s[from[k]]; }); return o.join(''); };
  const pick = (m) => { const a = randomInt(m); return [a, (a + 1 + randomInt(m - 1)) % m]; };
  const BAD = {
    棱块翻面: (s) => { const e = E[randomInt(12)]; return put(s, e, [e[1], e[0]]); },
    角块拧转: (s) => { const q = Q[randomInt(8)]; return put(s, q, [q[1], q[2], q[0]]); },
    两棱对调: (s) => { const [a, b] = pick(12); return put(s, [...E[a], ...E[b]], [...E[b], ...E[a]]); },
    两角对调: (s) => { const [a, b] = pick(8); return put(s, [...Q[a], ...Q[b]], [...Q[b], ...Q[a]]); },
    两格填串: (s) => { for (;;) { const [a, b] = pick(54); if (a % 9 !== 4 && b % 9 !== 4 && s[a] !== s[b]) return put(s, [a, b], [b, a]); } },
    一格填错: (s) => { for (;;) { const a = randomInt(54), c = 'URFDLB'[randomInt(6)]; if (a % 9 !== 4 && s[a] !== c) return s.slice(0, a) + c + s.slice(a + 1); } },
  };
  for (const k in BAD) for (let i = 0; i < 100; i++) {
    const s = BAD[k](cube.run(cube.SOLVED, walk(25))), v = Validate.check(s);
    if (v.ok || !v.errors[0].message) fails.push(`${k} 没有被录入检测拦下 ${s}`);
    if (Solver.solve(s).ok) fails.push(`${k} 没有被求解器拒绝 ${s}`);
    if (LBL.solve(s).ok) fails.push(`${k} 没有被层先法拒绝 ${s}`);
  }
  console.log(`不合法状态 ${Object.keys(BAD).length} 类 × 100 个：录入检测、求解器、层先法都检查过`);

  // 教学里的每个公式演示：独立转动后与声明的结果一致，且属于该步骤
  let demos = 0;
  for (const g of LBL.STAGES) for (const f of g.formulas) for (const c of f.cases) {
    const d = LBL.demoOf(c), tag = `教学第 ${g.id} 步「${c.name}」`; demos++;
    if (cube.run(d.start, d.moves) !== d.end) fails.push(tag + ' 演示结果不符');
    if (!Validate.check(d.start).ok) fails.push(tag + ' 起始状态不合法');
    for (let k = 1; k < g.id; k++) if (!GOAL[k](d.start) || !GOAL[k](d.end)) fails.push(`${tag} 破坏了第 ${k} 步的成果`);
    const x = LBL.nextStep(d.start);
    if (!x || x.stage !== g.id || x.moves.join(' ') !== d.moves.join(' ')) fails.push(`${tag} 与讲解器给出的下一招不同：${d.moves.join(' ')} / ${x && x.moves.join(' ')}`);
  }
  console.log(`教学公式演示 ${demos} 个`);

  // 公式库：OLL、PLL 不能破坏下两层，PLL 还要保持顶面；图案公式从复原态开始应得到不同状态
  const LIB = vm.runInThisContext('(' + src('panel-lab').match(/const LIB = (\[[\s\S]*?\n {2}\]);/)[1] + ')'); let algs = 0;
  for (const [cat, items] of LIB) for (const [name, alg] of items) {
    algs++;
    const p = Core.parseAlg(alg), s = cube.run(cube.SOLVED, alg);
    if (!p.ok || Core.applyAlg(Core.SOLVED, alg) !== s) fails.push(`公式「${name}」与独立模型结果不同`);
    if (/OLL|PLL/.test(cat) && !([1, 2, 3].every((k) => GOAL[k](s)))) fails.push(`公式「${name}」破坏了下面两层`);
    if (/PLL/.test(cat) && !(GOAL[4](s) && GOAL[5](s))) fails.push(`公式「${name}」破坏了顶面`);
    if (s === cube.SOLVED) fails.push(`公式「${name}」没有效果`);
    if (/三棱换/.test(name)) { // 从上往下看，顶层三个棱块的走向要和名称一致
      const ring = [['B', 46], ['R', 10], ['F', 19], ['L', 37]].filter(([f, i]) => s[i] !== f); // 顺时针排列，去掉没动的
      const cw = ring.length === 3 && ring.every(([f], k) => s[ring[(k + 1) % 3][1]] === f);
      if (ring.length !== 3 || cw !== name.includes('顺')) fails.push(`公式「${name}」的方向与名称不符`);
    }
  }
  console.log(`公式库 ${algs} 条`);
  fails.slice(0, 30).forEach((f) => console.log('✗ ' + f));
  console.log(`${fails.length ? '未通过 ' + fails.length + ' 处' : '全部通过'}，总用时 ${((performance.now() - begin) / 1000).toFixed(1)} 秒`);
  process.exitCode = fails.length ? 1 : 0;
}
