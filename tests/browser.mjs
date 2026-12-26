// 真实浏览器全流程：node tests/browser.mjs
// 用系统自带的 Edge，默认手机竖屏尺寸，只通过点按和手指拖动操作；最多八个页面并行。
// 主要流程在本文件，其余功能的流程在 scenes-more.mjs。后面跟名称可只跑其中几项，--show 显示窗口。
// playwright-core 借用旁边项目的，也可用环境变量 PLAYWRIGHT_CORE 指定目录。截图在 tests/output/。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync, rmSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import * as cube from './cube.mjs';
import more from './scenes-more.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, 'output');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || path.join(here, '../../森林守林人/node_modules/playwright-core'));
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
const url = pathToFileURL(path.join(here, '../index.html')).href;
const launch = (args) => chromium.launch({ channel: 'msedge', headless: !process.argv.includes('--show'), args });
const browser = await launch(['--use-angle=d3d11', '--ignore-gpu-blocklist']);
const KNOWN = /build\/three\.min\.js" are deprecated/; // three.js 自带的弃用提示，不影响使用
const results = [], begin = performance.now();

async function scene(name, store, fn, { viewport = { width: 390, height: 844 }, desktop = false, kind = 'three', args = null, expect = null } = {}) {
  const own = args && await launch(args); // 需要特殊启动参数、或会影响别的页面的流程，单独用一个浏览器
  const ctx = await (own || browser).newContext({ viewport, deviceScaleFactor: desktop ? 1 : 2, hasTouch: !desktop, isMobile: !desktop, locale: 'zh-CN' });
  const page = await ctx.newPage(), log = [], net = []; let shots = 0;
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => log.push('脚本错误：' + e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !KNOWN.test(m.text()) && !(expect && expect.test(m.text()))) log.push(`控制台${m.type()}：${m.text()}`); });
  page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) net.push(r.url()); });
  await page.addInitScript((s) => { for (const k in s) if (localStorage.getItem('cubex.' + k) === null) localStorage.setItem('cubex.' + k, JSON.stringify(s[k])); }, store);
  const T = {
    page, state: () => page.evaluate(() => __cubex.state), shot: async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(out, `${name}-${++shots}-${n}.png`) }); },
    tab: async (id) => { await page.click(`#tabs [data-tab=${id}]`); await page.waitForSelector(`[data-panel=${id}]:not([hidden])`); await T.idle(); },
    idle: () => page.waitForFunction(() => !__cubex.busy),
    btn: (t, root = '#panels .panel:not([hidden])') => page.locator(`${root} button:visible`, { hasText: t }).first().click(),
    dialog: (t) => page.locator('.dlg button', { hasText: t }).click(),
    text: (sel) => page.locator(sel).first().innerText(),
    speed: async (v) => { await page.click('.pb-speed:visible'); await page.click(`.pb-speeds button[aria-label="${v} 倍速"]`); },
    ok: (cond, what) => { results.push([name, what, !!cond]); if (!cond) console.log(`✗ ${name}：${what}`); },
    known: (cond, what) => results.push([name, what, cond ? true : 'known']), // 已记在 CLAUDE.md 的问题：如实列出，不算失败
    swipe, ...look(page),
  };
  const t0 = performance.now();
  try {
    await page.goto(url); await page.waitForFunction(() => document.documentElement.dataset.ready === '1'); await page.waitForTimeout(600);
    T.ok((await page.evaluate(() => __cubex.engineKind)) === kind, kind === 'three' ? '使用显卡 3D 渲染' : '没有 WebGL，使用 Canvas 兼容画面');
    await fn(T);
  } catch (e) { T.ok(false, '流程中断：' + e.message.split('\n').slice(0, 3).join(' ')); await page.screenshot({ path: path.join(out, `${name}-中断.png`) }).catch(() => {}); }
  T.ok(!log.length, '没有脚本错误或警告' + (log.length ? '：' + [...new Set(log)].join('；').slice(0, 500) : ''));
  T.ok(!net.length, '没有网络请求' + (net.length ? '：' + net[0] : ''));
  console.log(`  ${name} 用时 ${((performance.now() - t0) / 1000).toFixed(1)} 秒`);
  await ctx.close(); if (own) await own.close();
}
// 从屏幕截图上核对：读每个色块中心的颜色、魔方占的范围、页面排版
function look(page) {
  const covered = () => page.evaluate(() => { // 看得见、又没被面板或按钮挡住的色块
    const o = [], P = Array.from({ length: 54 }, (_, i) => __cubex.engine.project(i));
    const thin = (f) => { const [a, b, c] = [P[f * 9], P[f * 9 + 2], P[f * 9 + 6]], u = [b.x - a.x, b.y - a.y], v = [c.x - a.x, c.y - a.y]; return Math.abs(u[0] * v[1] - u[1] * v[0]) / Math.max(Math.hypot(...u), Math.hypot(...v)) < 30; }; // 几乎侧对着的面只剩一条细线，读不准颜色
    for (let i = 0; i < 54; i++) { const p = P[i]; if (p.visible && !thin(Math.floor(i / 9)) && document.elementFromPoint(p.x, p.y)?.closest('#stage')) o.push([i, p.x, p.y]); } return o;
  });
  async function pixels() {
    await page.waitForFunction(() => !document.getElementById('toast').classList.contains('on')); await page.waitForTimeout(350); // 提示条会盖住底部的色块
    const pts = await covered(), png = (await page.screenshot({ scale: 'css' })).toString('base64');
    return page.evaluate(async ([data, list]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); const o = {};
      for (const [i, px, py] of list) { const d = x.getImageData(Math.round(px) - 2, Math.round(py) - 2, 5, 5).data; let r = 0, g = 0, b = 0; for (let k = 0; k < 100; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; } o[i] = { r: r / 25, g: g / 25, b: b / 25 }; }
      return o;
    }, [png, pts]);
  }
  const name = ({ r, g, b }) => { // 只按色相与饱和度判断，不受明暗影响；分界取在两种颜色正中，反光变淡也认得出
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo; if (d / hi < 0.2) return 'U';
    const h = (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    return h < 5 || h > 330 ? 'R' : h < 34 ? 'L' : h < 72 ? 'D' : h < 175 ? 'F' : 'B';
  };
  return {
    pixels,
    async colors() { const px = await pixels(), s = await page.evaluate(() => __cubex.state), ids = Object.keys(px); return { seen: ids.length, wrong: ids.filter((i) => name(px[i]) !== s[i]).map((i) => `${i}:应${s[i]}见${name(px[i])}(${Object.values(px[i]).map(Math.round)})`) }; },
    async stage() { const h = await page.evaluate(() => document.documentElement.classList.contains('side') ? innerHeight : document.getElementById('sheet').getBoundingClientRect().top - 20); const v = page.viewportSize(); return (await page.screenshot({ clip: { x: 0, y: 64, width: v.width, height: h - 64 } })).toString('base64'); },
    box: () => page.evaluate(() => {
      const P = Array.from({ length: 54 }, (_, i) => __cubex.engine.project(i)), x = P.map((p) => p.x), y = P.map((p) => p.y), side = document.documentElement.classList.contains('side'), sh = document.getElementById('sheet').getBoundingClientRect();
      const L = Math.min(...x), R = Math.max(...x), A = Math.min(...y), B = Math.max(...y), right = side ? sh.left : innerWidth, bottom = side ? innerHeight : sh.top;
      return { fits: L >= 0 && R <= right && A >= 0 && B <= bottom, size: Math.min(R - L, B - A), text: `宽 ${Math.round(R - L)} 高 ${Math.round(B - A)}，可用 ${Math.round(right)}×${Math.round(bottom)}，上 ${Math.round(A)} 下 ${Math.round(bottom - B)}` };
    }),
    // 当前页：有没有横向溢出、出界、文字被截断、点不到的按钮（会逐个滚到可见处再查）
    audit: () => page.evaluate(() => {
      const el = document.querySelector('.panel:not([hidden])'), bad = [], box = el.getBoundingClientRect(), top = el.scrollTop, tag = (b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 14);
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('整页横向溢出');
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'hidden') bad.push(`面板横向溢出 ${el.scrollWidth - el.clientWidth}px`);
      if (box.height < 120) bad.push(`面板可见高度只有 ${Math.round(box.height)}px`);
      for (const b of [...el.querySelectorAll('button'), ...document.querySelectorAll('#tabs button, .top-actions button')]) {
        if (!b.offsetParent || b.disabled || b.closest('.scroll-x, [class*=strip]')) continue;
        const inside = el.contains(b); if (inside) b.scrollIntoView({ block: 'center' });
        const at = () => { const q = b.getBoundingClientRect(); return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); };
        if (inside && !b.contains(at())) b.scrollIntoView({ block: 'start' }); // 居中时可能在底部工具条后面，再往上滚
        const r = b.getBoundingClientRect(), hit = at();
        if (r.left < (inside ? box.left : 0) - 1 || r.right > (inside ? box.right : innerWidth) + 1 || r.top < -1 || r.bottom > innerHeight + 1) bad.push('出界：' + tag(b));
        else if (!hit || !(b.contains(hit) || hit.contains(b) && !hit.matches('.panel, #sheet, #panels'))) bad.push(`点不到：${tag(b)}（被 ${hit ? hit.id || hit.className || hit.tagName : '无'} 挡住）`);
        if (b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflow !== 'visible') bad.push('文字被截：' + tag(b));
      }
      el.scrollTop = top; return [...new Set(bad)].slice(0, 6);
    }),
  };
}
const walk = (n) => { const o = []; while (o.length < n) { const f = 'URFDLB'[randomInt(6)]; if (!o.length || o.at(-1)[0] !== f) o.push(f + ['', "'", '2'][randomInt(3)]); } return o; };
const strip = (page) => page.locator('.pb-strip:visible button').allInnerTexts();

// 用手指在 3D 魔方上拖出一次转动：在可见面上找一格，沿该层的运动方向拖过去
async function swipe(page, token) {
  const plan = await page.evaluate((f) => {
    const { FACELETS } = CubeX.Core, n = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] }[f];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let best = null;
    for (const a of FACELETS) {
      if (dot(a.pos, n) !== 1 || a.normal.join() === n.join()) continue;
      const v = cross(a.normal, n); // 顺时针转时，这一面上色块的移动方向
      const b = FACELETS.find((x) => x.normal.join() === a.normal.join() && x.pos.every((p, i) => p === a.pos[i] + 2 * v[i]));
      if (!b) continue;
      const p = __cubex.engine.project(a.index), q = __cubex.engine.project(b.index);
      if (p.visible && q.visible) { const len = Math.hypot(p.x - q.x, p.y - q.y); if (!best || len > best.len) best = { p, q, len }; }
    }
    return best;
  }, token[0]);
  if (!plan) throw new Error('看不到可拖动的一层：' + token);
  const [p, q] = token.endsWith("'") ? [plan.q, plan.p] : [plan.p, plan.q];
  for (let k = token.endsWith('2') ? 2 : 1; k; k--) {
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(p.x + (q.x - p.x) * i / 8, p.y + (q.y - p.y) * i / 8); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(60); await page.waitForFunction(() => !__cubex.busy);
  }
}

const scenes = [
  // —— 一键复原：两种解法都从打乱播放到“复原成功” ——
  ['复原', {}, async ({ page, tab, btn, shot, ok, state, speed, text, idle }) => {
    await page.click('[data-act=random]'); await idle();
    for (const [method, label] of [['fast', '最快解法'], ['lbl', '层先法']]) {
      if (method === 'fast') await tab('solve');
      else { await page.click('[data-act=mix]'); await page.waitForSelector('[data-act=solve]:visible'); }
      await page.click(`[data-method=${method}]`);
      const from = await state(); ok(!cube.solved(from), label + '：开始时是打乱的');
      if (method === 'fast') await shot('分析');
      await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible');
      const moves = await strip(page);
      ok(cube.solved(cube.run(from, moves)), `${label}：屏幕上的 ${moves.length} 步经独立检查能复原`);
      await speed(4); await page.waitForTimeout(1200); await shot('播放' + label);
      await page.waitForFunction(() => [...document.querySelectorAll('.panel:not([hidden]) h2')].some((x) => x.textContent === '复原成功'), null, { timeout: 60000 });
      ok(cube.solved(await state()), label + '：播放结束时魔方已复原'); await shot('完成' + label);
      ok(await page.evaluate(() => __cubex.engine.getFacelets() === __cubex.state), label + '：3D 画面与数据一致');
    }
    ok((await text('.sv-big')).includes('步'), '显示复原统计');
  }],
  // —— 录入：逐格填 48 格，先故意填错一格，再改正、检测、计算、播放 ——
  ['录入', {}, async ({ page, tab, shot, ok, state, speed, text, dialog, idle }) => {
    const target = cube.run(cube.SOLVED, walk(25)), base = (f) => 'URFDLB'.indexOf(f) * 9, before = await state();
    await tab('input'); await shot('空白');
    const order = [...'FRBLUD'].flatMap((f) => [0, 1, 2, 3, 5, 6, 7, 8].map((k) => base(f) + k)), wrong = order[13];
    for (const i of order) await page.click(`.in-pal [data-c=${i === wrong ? [...'URFDLB'].find((c) => c !== target[i]) : target[i]}]`);
    const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('cubex.input.draft')));
    const d = await draft(); ok([...d].filter((c, i) => c !== target[i]).length === 1, '48 格按顺序连填，落点全部正确（只差故意填错的一格）');
    ok((await page.locator('.in-errs button').count()) > 0 && !(await page.locator('.in-main.primary').count()), '填错一格会报错，且不能开始计算'); await shot('填错一格');
    console.log('    报错示例：' + (await page.locator('.in-errs button').allInnerTexts()).slice(0, 2).join(' | '));
    await page.click(`.in-f[data-f=${'URFDLB'[Math.floor(wrong / 9)]}] [data-i="${wrong}"]`);
    if (await page.evaluate((i) => !document.querySelector(`.in-cells [data-i="${i}"]`).classList.contains('cur'), wrong)) await page.click(`.in-cells [data-i="${wrong}"]`);
    await page.click(`.in-pal [data-c=${target[wrong]}]`);
    ok((await draft()) === target && (await text('.in-main')) === '计算复原步骤', '改正后检测通过'); await shot('检测通过');
    ok((await state()) === before, '确认之前没有改动原来的魔方');
    await page.click('.in-main'); await dialog('拿好了'); await page.waitForSelector('.pb-strip:visible');
    ok((await state()) === target, '录入的颜色已成为当前魔方');
    const moves = await strip(page); ok(cube.solved(cube.run(target, moves)), `给出的 ${moves.length} 步经独立检查能复原录入的魔方`);
    await page.waitForTimeout(1300); ok(await page.evaluate(() => __cubex.player.info.index === 0 && !__cubex.player.info.playing), '停在第一步等用户拿好魔方'); await shot('等待开始');
    await page.click('.pb-next:visible'); await page.waitForFunction(() => __cubex.player.info.index > 0); await page.waitForTimeout(500); ok((await state()) === cube.turn(target, moves[0]), '点右箭头只走一步');
    await speed(4); await page.click('.pb-play:visible');
    await page.waitForFunction(() => [...document.querySelectorAll('.panel:not([hidden]) h2')].some((x) => x.textContent === '复原成功'), null, { timeout: 30000 });
    ok(cube.solved(await state()), '播放结束时已复原');
  }],
  // —— 教学：每步讲解页、全部演示、跟着做到底 ——
  ['教学', { speed: 4 }, async ({ page, tab, btn, shot, ok, state, idle }) => {
    const before = await state();
    await tab('teach'); await shot('首页');
    for (let n = 1; n <= 7; n++) {
      await page.click(`.te-strip [data-n="${n}"]`); await btn('公式演示'); const cases = await page.locator('.te-case').count();
      ok(cases >= 2, `第 ${n} 步有 ${cases} 个演示`);
      if (n === 3) await shot('第3步公式');
      await page.locator('.te-case').first().click(); await page.waitForSelector('.pb-strip:visible'); // 从头到尾看一遍
      await page.waitForFunction(() => __cubex.player.info.done, null, { timeout: 40000 }); await page.waitForTimeout(80);
      const note = await page.locator('.te-note').innerText(); ok(note.includes(`第${n}步完成`), `第 ${n} 步完整演示做到了目标`);
      if (n === 1 || n === 7) await shot(`第${n}步演示完`);
      await page.click('.te-head button[aria-label=返回]'); await idle();
    }
    await page.click('.te-strip [data-n="0"]'); await btn('随机打乱一个'); await page.waitForSelector('.te-now:visible'); await shot('跟着做');
    let rounds = 0, tried = false; const seen = new Set();
    while (rounds++ < 80 && !(await page.locator('.te-done:visible').count())) {
      seen.add(await page.evaluate(() => (document.querySelector('.te-strip [aria-current]') || { dataset: {} }).dataset.n));
      if (!tried && seen.has('3')) { // 第 3 步的公式转到一半，故意用手指转错一层
        tried = true; await btn('帮我转一下'); await page.waitForTimeout(400); await idle(); await page.waitForTimeout(700);
        const want = (await page.locator('.te-now b').innerText())[0], other = [...'RFU'].find((f) => f !== want);
        await swipe(page, other); const tip = await page.locator('.te-now').innerText();
        ok(tip.includes('转到别处了，先转回来') && tip.startsWith(other + "'"), `跟练时转错一层，会提示转回来（${tip.replace(/\s+/g, ' ')}）`); await shot('转错提示');
      }
      await btn('自动做完这招'); await page.waitForFunction(() => !__cubex.lock && !__cubex.busy, null, { timeout: 15000 });
    }
    ok(cube.solved(await state()) && (await page.locator('.te-done').innerText()).includes('魔方还原了'), `跟着做：${rounds - 1} 招后还原，经过第 ${[...seen].join('、')} 步`); await shot('跟着做完成');
    await tab('play'); ok((await state()) === before, '离开教学后，自己的魔方原样归还');
  }],
  // —— 竞速：虚拟魔方用手指拖动还原；实体魔方按住、松手、点停 ——
  ['竞速', {}, async ({ page, tab, btn, shot, ok, state, dialog }) => {
    await tab('timer'); await page.click('.tm-len [data-v="5"]');
    await page.click('.tm-main'); await page.waitForFunction(() => /观察魔方/.test(document.querySelector('.tm-note').textContent)); await shot('观察');
    const scr = (await page.locator('.tm-moves span').allInnerTexts()), s0 = await state();
    ok(scr.length === 5 && cube.run(cube.SOLVED, scr) === s0, '打乱公式与魔方状态一致');
    const back = scr.slice().reverse().map((m) => (m.endsWith('2') ? m : m.endsWith("'") ? m[0] : m + "'")); let s = s0;
    for (const m of back) { await swipe(page, m); s = cube.run(s, m); if (back.indexOf(m) === 1) await shot('计时中'); if ((await state()) !== s) { ok(false, `手指拖动 ${m} 的结果不对`); break; } }
    ok(cube.solved(await state()), `手指拖动 ${back.join(' ')} 后复原`); await shot('完成');
    const rec = () => page.evaluate(() => JSON.parse(localStorage.getItem('cubex.timer.records') || '[]'));
    let r = await rec(); const turns = back.reduce((n, m) => n + (m.endsWith('2') ? 2 : 1), 0);
    ok(r.length === 1 && r[0].moves === turns && r[0].ms > 500 && r[0].penalty === '', `自动停表并记录：${r[0] && r[0].ms} 毫秒，${r[0] && r[0].moves} 步`);
    // 实体魔方：5 次，验证去头去尾平均
    await page.click('.tm-mode [data-v=real]'); await page.click('.tm-switch'); await shot('实体魔方');
    const press = async (ms) => { await page.mouse.move(195, 380); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); };
    for (let k = 0; k < 5; k++) {
      await page.click('.tm-main'); await page.waitForSelector('.tm-stage:visible'); await press(80);
      if (k === 0) ok((await page.locator('.tm-s-time').innerText()) === '0.00', '按得太短不会起表');
      await press(700); await page.waitForTimeout(300 + 150 * k); if (k === 0) await shot('实体计时中');
      await press(30); await page.waitForSelector('.tm-s-done:visible');
      if (k === 4) { await page.click('.tm-s-done [data-pen="+2"]'); await shot('实体停表'); }
      await page.click('.tm-s-done [data-s=ok]');
    }
    r = (await rec()).filter((x) => x.mode === 'real'); const v = r.map((x) => x.ms + (x.penalty === '+2' ? 2000 : 0)).sort((a, b) => a - b);
    const want = (Math.round((v[1] + v[2] + v[3]) / 30) / 100).toFixed(2), tiles = await page.locator('.tm-stat').allInnerTexts();
    ok(r.length === 5 && v[4] > 2000, '实体魔方 5 次都已记录，+2 生效'); ok(tiles[2].includes(want), `Ao5 显示正确（${want}）`); await shot('统计');
    await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.ready === '1'); ok((await rec()).length === 6, '刷新后成绩还在');
  }],
  // —— 公式：输入、报错、循环、逆公式、公式库 ——
  ['公式', { speed: 4 }, async ({ page, tab, btn, shot, ok, state, text, idle }) => {
    const before = await state(); await tab('lab'); await shot('首页');
    await page.fill('.lab-in textarea', "R U R' U'"); ok((await text('.lab-msg')).includes('重复 6 次后回到原样'), "R U R' U' 识别为周期 6");
    await page.fill('.lab-in textarea', 'R U Q'); ok((await text('.lab-msg')).includes('第 5 个字符') && await page.locator('[data-act=run]').isDisabled(), '写错的公式会指出位置并禁止执行'); await shot('公式有误');
    await page.fill('.lab-in textarea', "(R U R' U')2 M x"); await page.click('[data-act=run]'); await page.waitForFunction(() => __cubex.player.info.done);
    ok((await state()) === cube.run(before, "R U R' U' R U R' U' M x"), '括号重复、中间层、整体转动的结果正确'); await btn('退出'); await idle();
    await page.click('[data-act=invert]'); await page.click('[data-act=run]'); await page.waitForFunction(() => __cubex.player.info.done); ok((await state()) === before, '接着执行逆公式回到原样'); await btn('退出'); await idle();
    await page.fill('.lab-in textarea', "R U R' U'"); await page.click('[data-act=cycle]'); await page.click('[data-act=run]'); await page.waitForFunction(() => __cubex.player.info.done && __cubex.player.info.total === 24); ok((await state()) === before, '循环 6 次回到原样'); await btn('退出'); await idle();
    await page.locator('.lab-item', { hasText: '六面棋盘' }).click(); await page.click('[data-act=run]'); await page.waitForFunction(() => __cubex.player.info.done);
    ok((await state()) === cube.run(cube.SOLVED, 'M2 E2 S2'), '六面棋盘图案正确'); await shot('六面棋盘'); await btn('退出'); await idle(); ok((await state()) === before, '退出后恢复原来的魔方');
  }],
];
console.log('Edge ' + browser.version());
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
// 最多同时开八页，免得抢显卡影响计时；最久的先跑
const LONG = ['教学', '兼容', '复原', '电影', '入口', '借用', '爆炸', '宽屏', '横屏', '自检'], rank = (s) => (LONG.indexOf(s[0]) + 1) || 99;
const queue = [...scenes, ...more].filter((s) => !only.length || only.includes(s[0])).sort((a, b) => rank(a) - rank(b));
await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await scene(...queue.shift()); }));
await browser.close();
for (const r of results) console.log(`${r[2] === 'known' ? '！已知问题' : r[2] ? '✓' : '✗'} ${r[0]}：${r[1]}`);
const bad = results.filter((r) => !r[2]).length, known = results.filter((r) => r[2] === 'known').length;
console.log(`${results.length - bad - known} / ${results.length} 项通过${known ? `，${known} 项是已知问题` : ''}，用时 ${((performance.now() - begin) / 1000).toFixed(1)} 秒，截图在 tests/output/`);
process.exitCode = bad ? 1 : 0;
