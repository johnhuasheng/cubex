// browser.mjs 的补充流程：撤销重做、外观主题、爆炸与透视、电影展示、自检、横屏与宽屏、Canvas 兼容画面。
// 每项：[名称, 预置存储, 流程, 选项]。选项 kind 是应当使用的渲染方式，args 是单独启动浏览器的参数，expect 是该流程本来就会出现的控制台信息。
import * as cube from './cube.mjs';

const TABS = ['play', 'solve', 'input', 'teach', 'timer', 'lab'];
const KEYS = [...'RLUDFB'].flatMap((f) => [f, f + "'", f + '2']);
const done = (page, ms = 60000) => page.waitForFunction(() => [...document.querySelectorAll('.panel:not([hidden]) h2')].some((x) => x.textContent === '复原成功'), null, { timeout: ms });
const view = (page) => page.evaluate(() => __cubex.engine.getView && __cubex.engine.getView());
const history = (page) => page.evaluate(() => ({ undo: __cubex.canUndo, redo: __cubex.canRedo, lock: __cubex.lock, count: +document.querySelector('.pl-count b').textContent }));
async function reset(T) { await T.page.click('[data-act=reset]'); await T.page.waitForTimeout(80); if (await T.page.locator('.dlg').count()) await T.dialog('复位'); await T.idle(); }
async function press(T, moves) { for (const m of moves) { await T.page.click(`[data-move="${m}"]`); await T.idle(); } }
const menu = async (T) => { if (await T.page.locator('#view-menu').isHidden()) await T.page.click('#btn-view'); await T.page.waitForSelector('#view-menu:visible'); };
const toggle = async (T, name) => { await menu(T); await T.page.locator('#view-menu .switch', { hasText: name }).click(); };
const checked = (T, name) => T.page.evaluate((n) => [...document.querySelectorAll('#view-menu .switch')].find((b) => b.textContent.includes(n)).getAttribute('aria-checked') === 'true', name);
const closeMenu = async (T) => { if (await T.page.locator('#view-menu').isVisible()) await T.page.click('#btn-view'); };
const cinema = (T) => ({
  start: async () => { await menu(T); await T.page.click('[data-act=cinema]'); await T.page.waitForSelector('#cine'); },
  ended: async () => { await T.page.waitForFunction(() => !document.getElementById('cine') && !__cubex.cinema.active && !__cubex.busy, null, { timeout: 8000 }); await T.page.waitForTimeout(500); },
  line: (re) => T.page.waitForFunction((x) => new RegExp(x).test((document.querySelector('#cine p') || {}).textContent || ''), re, { timeout: 20000 }),
});

export default [
  // —— 撤销重做：18 个旋转键、逐步撤销与重做、手指拖动、连点、各处切换之后 ——
  ['撤销', {}, async (T) => {
    const { page, ok, state, idle, tab, shot } = T, U = '[aria-label=撤销]', R = '[aria-label=重做]';
    await reset(T); ok(cube.solved(await state()) && await page.locator(U).isDisabled() && await page.locator(R).isDisabled(), '复位后没有可撤销、可重做的步骤');
    const states = [cube.SOLVED]; let bad = [];
    for (const k of KEYS) { await press(T, [k]); states.push(cube.turn(states.at(-1), k)); if ((await state()) !== states.at(-1)) bad.push(k); }
    ok(!bad.length, '18 个旋转键的结果都正确' + bad); ok((await history(page)).count === 18, '步数显示 18');
    bad = []; for (let i = 17; i >= 0; i--) { await page.click(U); await idle(); if ((await state()) !== states[i]) bad.push(i); }
    ok(!bad.length && await page.locator(U).isDisabled(), '逐步撤销 18 次，每次都回到对应状态' + bad); ok((await history(page)).count === 0, '撤销完步数回到 0');
    bad = []; for (let i = 1; i <= 18; i++) { await page.click(R); await idle(); if ((await state()) !== states[i]) bad.push(i); }
    ok(!bad.length && await page.locator(R).isDisabled(), '逐步重做 18 次，每次都正确' + bad);
    for (let i = 0; i < 5; i++) await page.locator(U).click({ delay: 0 }); await idle(); ok((await state()) === states[13], '连点 5 次撤销，正好退 5 步');
    await press(T, ['R']); ok((await history(page)).redo === false, '撤销后再转新的一步，重做记录作废');
    const s = await state(); await T.swipe(page, 'U'); ok((await state()) === cube.turn(s, 'U'), '手指拖动转一层'); await page.click(U); await idle(); ok((await state()) === s, '手指拖动的一步也能撤销');
    await shot('撤销之后');
    const before = await history(page); await tab('lab'); await tab('play'); let h = await history(page); ok((await state()) === s && h.undo && h.count === before.count, `去公式页再回来，撤销记录和步数都在（步数 ${before.count} → ${h.count}）`);
    await tab('teach'); await tab('play'); h = await history(page); ok((await state()) === s && h.undo, '去教学页再回来，撤销记录还在'); ok(h.count === before.count, `去教学页再回来，步数不变（${before.count} → ${h.count}）`);
    await page.click(U); await idle(); ok((await state()) === states[13], '回来后撤销的结果正确');
    await press(T, ['L']); await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await page.click('.pb-play:visible'); await idle(); await page.click('.pb-exit:visible'); await tab('play'); h = await history(page); ok(!h.undo && h.count === 0, `看过解法再回来，撤销记录已清空，步数也是 0（${h.count}）`);
    await reset(T); await press(T, ['R', 'U']); await tab('teach'); await tab('play'); await press(T, ["U'", "R'"]); ok((await T.text('.pl-say')).includes('共 4 步'), '去过教学页再接着转到复原，报的步数正确：' + await T.text('.pl-say'));
    await page.click('[data-scramble="5"]'); await page.waitForFunction(() => __cubex.lock); ok(await page.locator(U).isDisabled(), '打乱过程中不能撤销'); await idle(); await page.waitForFunction(() => !__cubex.lock);
    h = await history(page); ok(!h.undo && !h.redo && h.count === 0, '打乱后重新计步，没有可撤销的步骤');
    const reopen = async (ms) => { await press(T, ['R']); const x = await state(); await page.waitForTimeout(ms); await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.ready === '1'); return (await state()) === x; };
    ok(await reopen(700), '转动后稍等再刷新，状态还在'); ok(await reopen(0), '转动后 0.4 秒内就刷新，最后一步也还在');
  }],
  // —— 外观：四个主题、呼吸悬浮、刷新后保留 ——
  ['外观', {}, async (T) => {
    const { page, ok, state, shot } = T, s = await state(), pics = {};
    await menu(T); await shot('菜单');
    const m = await page.locator('#view-menu').boundingBox(), vp = page.viewportSize(); ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= vp.width && m.y + m.height <= vp.height, '菜单完整显示在屏幕内');
    await toggle(T, '呼吸悬浮'); ok(!(await checked(T, '呼吸悬浮')), '呼吸悬浮可以关掉'); await closeMenu(T); await page.waitForTimeout(2000);
    const at = () => page.evaluate(() => [18, 26, 2].map((i) => { const p = __cubex.engine.project(i); return p.x.toFixed(2) + ',' + p.y.toFixed(2); }).join()), still = async () => { const a = await at(); await page.waitForTimeout(900); return a === (await at()); };
    ok(await still(), '关掉后画面静止');
    for (const [id, name] of [['classic', '经典'], ['matte', '磨砂'], ['crystal', '水晶'], ['blackgold', '黑金']]) {
      await menu(T); await page.click(`#view-menu [data-theme=${id}]`); ok((await page.getAttribute(`#view-menu [data-theme=${id}]`, 'aria-pressed')) === 'true', name + '：按钮显示为选中');
      await closeMenu(T); await page.waitForTimeout(700); const c = await T.colors(); ok(c.seen >= 20 && !c.wrong.length, `${name}：画面上 ${c.seen} 个色块颜色都认得出、与数据一致${c.wrong.length ? '；不符：' + c.wrong.join(' ') : ''}`);
      pics[name] = await T.stage(); await shot(name); await T.swipe(page, 'R'); await T.swipe(page, "R'"); ok((await state()) === s, name + '：手指转动正常');
    }
    await page.waitForTimeout(700); // 状态在转动 0.4 秒后才保存
    ok(new Set(Object.values(pics)).size === 4, '四个主题的画面各不相同');
    await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.ready === '1'); await page.waitForTimeout(1500);
    ok((await page.getAttribute('#view-menu [data-theme=blackgold]', 'aria-pressed')) === 'true' && !(await checked(T, '呼吸悬浮')), '刷新后主题和呼吸悬浮的选择还在');
    ok((await state()) === s, '刷新后魔方状态还在'); ok(await still(), '刷新后画面仍是静止的');
    await toggle(T, '呼吸悬浮'); await closeMenu(T); await page.waitForTimeout(1500); ok(!(await still()), '打开呼吸悬浮后画面会动');
    await menu(T); await page.mouse.click(60, 300); ok(await page.locator('#view-menu').isHidden(), '点菜单外面会收起菜单');
  }],
  // —— 爆炸与透视：展开收起、展开时不能拖转、按键仍可转、三种透视、进其它页自动收起 ——
  ['爆炸', { idle: false }, async (T) => {
    const { page, ok, state, idle, tab, shot } = T; await page.waitForTimeout(500);
    const gap = () => page.evaluate(() => { const a = __cubex.engine.project(18), b = __cubex.engine.project(20); return Math.hypot(a.x - b.x, a.y - b.y); });
    const g0 = await gap(), s = await state(); await toggle(T, '爆炸视图'); await closeMenu(T); await page.waitForTimeout(1500); const g1 = await gap();
    ok(g1 > g0 * 1.15, `展开后块与块拉开（同一面两角相距 ${g0.toFixed(0)} → ${g1.toFixed(0)} 像素）`); await shot('展开');
    let c = await T.colors(); ok(c.seen >= 20 && !c.wrong.length, `展开时 ${c.seen} 个色块颜色正确${c.wrong}`);
    const box = await T.box(); ok(box.fits, `展开后整个魔方仍在可见区域内（${box.text}）`);
    await T.swipe(page, 'R'); ok((await state()) === s && (await T.text('#toast')).includes('爆炸视图中不能转动'), '展开时用手指转层会说明原因，状态不变');
    await press(T, ['R', 'U2', "F'"]); const s1 = cube.run(s, "R U2 F'"); ok((await state()) === s1, '展开时按键转动结果正确'); await page.click('#btn-reset-view'); await page.waitForTimeout(900); c = await T.colors(); ok(!c.wrong.length, '展开时按键转动后，画面与数据一致' + c.wrong);
    await toggle(T, '爆炸视图'); await closeMenu(T); await page.waitForTimeout(1500); ok(Math.abs((await gap()) - g0) < 2, '收起后恢复原来的大小'); await T.swipe(page, 'U'); ok((await state()) === cube.turn(s1, 'U'), '收起后手指又能转动'); await page.waitForTimeout(600);
    const kindOf = (i) => (i % 9 === 4 ? 'centers' : i % 9 % 2 ? 'edges' : 'corners'), full = await T.pixels();
    for (const [k, name] of [['edges', '棱块'], ['corners', '角块'], ['centers', '中心块']]) {
      await menu(T); await page.click(`#view-menu [data-x=${k}]`); await closeMenu(T); await page.waitForTimeout(900); await shot('透视' + name);
      const now = await T.pixels(), far = (i) => Math.abs(now[i].r - full[i].r) + Math.abs(now[i].g - full[i].g) + Math.abs(now[i].b - full[i].b), ids = Object.keys(full).filter((i) => now[i]).map(Number);
      const keep = ids.filter((i) => kindOf(i) === k), fade = ids.filter((i) => kindOf(i) !== k);
      ok(keep.length && keep.every((i) => far(i) < 60) && fade.filter((i) => far(i) > 60).length >= fade.length * 0.8, `透视${name}：${keep.length} 个${name}色块保持原样，其余 ${fade.length} 个变淡`);
    }
    const s2 = await state(); await press(T, ['L']); ok((await state()) === cube.turn(s2, 'L'), '透视时按键转动正确');
    for (const id of ['input', 'teach', 'timer']) {
      if ((await page.evaluate(() => __cubex.ui.current)) !== 'play') await tab('play'); // 再点当前标签会收起面板
      if (!(await checked(T, '爆炸视图'))) await toggle(T, '爆炸视图'); await menu(T); await page.click('#view-menu [data-x=edges]'); await closeMenu(T); await page.waitForTimeout(200); await tab(id); await page.waitForTimeout(1300);
      ok(!(await checked(T, '爆炸视图')) && (await page.getAttribute('#view-menu [data-x=null]', 'aria-pressed')) === 'true', `进入${{ input: '录入', teach: '教学', timer: '竞速' }[id]}页会自动收起爆炸和透视`);
    }
    await tab('play'); await page.waitForTimeout(300); await toggle(T, '爆炸视图'); await closeMenu(T); await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await T.speed(4); await page.waitForTimeout(1500); await shot('展开时播放'); await done(page);
    ok(cube.solved(await state()), '展开状态下播放解法，能复原');
  }],
  // —— 电影展示：完整循环、轻触退出、Esc 退出、从各个页面进入 ——
  ['电影', {}, async (T) => {
    const { page, ok, state, tab, shot, idle } = T; await reset(T); await press(T, ['R', 'U', "F'"]);
    const s = await state(), h0 = await history(page);
    const { start, ended, line } = cinema(T);
    await toggle(T, '爆炸视图'); await start(); await line('^复原 \\d'); const v0 = await view(page);
    ok(await page.evaluate(() => { const r = document.getElementById('sheet').getBoundingClientRect(); return getComputedStyle(document.getElementById('sheet')).pointerEvents === 'none' && document.documentElement.classList.contains('cine') && r.height > 0; }), '进入后面板和顶栏隐藏'); ok(!(await checked(T, '爆炸视图')), '进入时自动收起爆炸视图');
    await line('复原完成，共 \\d+ 步'); ok(cube.solved(await state()), '电影里真的复原了：' + await T.text('#cine p')); const v1 = await view(page); ok(Math.abs(v1.yaw - v0.yaw) > 5, '镜头在自动环绕'); await shot('庆祝');
    await line('^打乱 [5-9]'); await shot('打乱'); ok(true, '复原后会接着打乱，循环播放'); ok(!cube.solved(await state()), '正在打乱时魔方确实是乱的');
    await page.mouse.click(195, 400); await ended(); const h1 = await history(page);
    ok((await state()) === s, '轻触退出后，原来的魔方归还'); ok(h1.undo && !h1.lock, '退出后撤销记录还在，可以继续转动'); ok(h1.count === h0.count, `退出后步数不变（${h0.count} → ${h1.count}）`);
    ok(await page.locator('#tabs').isVisible() && !(await page.evaluate(() => document.documentElement.classList.contains('cine'))), '退出后界面恢复'); await page.waitForTimeout(700); const a = await view(page); await page.waitForTimeout(700); const b = await view(page); ok(Math.abs(a.yaw - b.yaw) < 0.5, '退出后镜头停止环绕'); await shot('退出后');
    await page.click('[aria-label=撤销]'); await idle(); ok((await state()) === cube.run(cube.SOLVED, 'R U'), '退出后撤销正确');
    await start(); await line('^复原 1'); await page.keyboard.press('Escape'); await ended(); ok((await state()) === cube.run(cube.SOLVED, 'R U'), '按 Esc 也能退出并归还');
    await start(); await page.mouse.click(195, 300); await page.mouse.click(195, 300); await ended(); ok((await state()) === cube.run(cube.SOLVED, 'R U'), '刚进入就连点两下退出，也能归还');
  }],
  // —— 魔方被借去演示时直接刷新、关掉：自己的魔方不能丢 ——
  ['借用', { speed: 4 }, async (T) => {
    const { page, ok, state, tab, idle } = T, ready = (p) => p.waitForFunction(() => document.documentElement.dataset.ready === '1'), saved = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('cubex.state')));
    await page.click('[data-act=random]'); await press(T, ['R']); let s = await state();
    const reload = async () => { const during = await state(); await page.waitForTimeout(550); await page.reload(); await ready(page); await page.waitForTimeout(500); return during; };
    const cases = [
      ['教学首页', async () => { await tab('teach'); }],
      ['教学演示播放中', async () => { await tab('teach'); await page.click('.te-strip [data-n="3"]'); await T.btn('公式演示'); await page.locator('.te-case').first().click(); await page.waitForSelector('.pb-strip:visible'); await page.waitForTimeout(700); }],
      ['跟练随机魔方', async () => { await tab('teach'); await T.btn('随机打乱一个'); await page.waitForSelector('.te-now:visible'); await T.btn('自动做完这招'); await page.waitForFunction(() => !__cubex.lock && !__cubex.busy); }],
      ['电影展示中', async () => { await cinema(T).start(); await cinema(T).line('^复原 [3-9]'); }],
      ['公式图案演示中', async () => { await tab('lab'); await page.locator('.lab-item', { hasText: '六面棋盘' }).click(); await page.click('[data-act=run]'); await page.waitForTimeout(900); }],
      ['自检转动中', async () => { await menu(T); await page.click('[data-act=check]'); await page.waitForFunction(() => document.querySelectorAll('.ck')[3]?.className === 'ck run' && __cubex.lock === '正在自检', null, { timeout: 40000 }); await page.waitForTimeout(150); }],
    ];
    for (const [name, go] of cases) {
      await go(); const during = name === '自检转动中' ? (await page.reload(), await ready(page), null) : await reload();
      ok((await state()) === s && during !== s, `${name}直接刷新，自己的魔方还在`);
    }
    // 演示正常退出后，继续转动要照常保存
    await tab('teach'); await tab('play'); await press(T, ['U']); s = cube.turn(s, 'U'); await reload(); ok((await state()) === s, '从教学回来再转一步，照常保存');
    await cinema(T).start(); await cinema(T).line('^复原 2'); await page.mouse.click(195, 400); await cinema(T).ended(); await press(T, ['F']); s = cube.turn(s, 'F'); await reload(); ok((await state()) === s, '从电影回来再转一步，照常保存');
    await tab('lab'); await page.locator('.lab-item', { hasText: '六面棋盘' }).click(); await page.click('[data-act=run]'); await page.waitForFunction(() => __cubex.player.info.done); await T.btn('退出'); await idle(); await tab('play'); await press(T, ['L']); s = cube.turn(s, 'L'); await reload(); ok((await state()) === s, '从公式演示回来再转一步，照常保存');
    await menu(T); await page.click('[data-act=check]'); await page.waitForFunction(() => document.querySelectorAll('.ck.ok').length === 4, null, { timeout: 40000 }); await T.dialog('关闭'); await press(T, ['D']); s = cube.turn(s, 'D'); await reload(); ok((await state()) === s, '自检之后再转一步，照常保存');
    // 用自己的魔方跟着做：进度要留下，整体朝向要翻回来
    await tab('teach'); await T.btn('用我的魔方'); await page.waitForSelector('.te-now:visible'); await T.btn('自动做完这招'); await page.waitForFunction(() => !__cubex.lock && !__cubex.busy); const x = await reload(), y = await state();
    ok(y !== s && y[4] === s[4] && y[22] === s[22] && ['z2', 'x', "x'", 'z', "z'"].some((t) => cube.turn(y, t) === x), '用自己的魔方跟练时刷新，做到哪一步就留在哪一步'); s = y;
    // 切到后台、关掉页面
    await press(T, ['B']); s = cube.turn(s, 'B'); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); ok((await saved()) === s, '切到后台时立即保存'); await page.evaluate(() => { delete document.hidden; });
    const other = await page.context().newPage(); await other.goto(page.url()); await ready(other); await other.click('[data-move=R]'); await other.evaluate(() => __cubex.idle()); await other.close({ runBeforeUnload: true }); await page.waitForTimeout(600); ok((await saved()) === cube.turn(s, 'R'), '转完立刻关掉页面，最后一步也已保存');
  }],
  // —— 从其它页面、各种进行中的状态进入电影展示，再退出 ——
  ['入口', {}, async (T) => {
    const { page, ok, state, tab, shot, idle } = T; await reset(T); await press(T, ['R', 'U']);
    const { start, ended, line } = cinema(T);
    const enter = async (name, prep) => {
      await prep(); await idle(); const was = await state(), p = await page.evaluate(() => __cubex.ui.current); await start(); await line('^(复原|打乱) [12]'); await page.mouse.click(195, 400); await ended();
      const e = await page.evaluate(() => ({ cur: __cubex.ui.current, err: !!document.querySelector('.panel-error'), lock: __cubex.lock })); return { was, now: await state(), same: e.cur === p && !e.err, lock: e.lock, name };
    };
    let r = await enter('录入', async () => { await tab('input'); await page.click('.in-pal [data-c=R]'); }); ok(r.same && r.now === cube.run(cube.SOLVED, 'R U'), '从录入页进入再退出，回到录入页'); ok(await page.evaluate(() => /R/.test(JSON.parse(localStorage.getItem('cubex.input.draft')).replace(/^(.{13}).(.*)/, '$1$2'))), '录入到一半的颜色还在');
    r = await enter('公式', async () => { await tab('lab'); await page.fill('.lab-in textarea', '(R U)20'); await page.click('[data-act=run]'); await page.waitForTimeout(900); }); ok(r.same && !r.lock, '公式播放到一半进入电影再退出，回到公式页'); await shot('从公式页返回');
    r = await enter('复原', async () => { await tab('play'); await page.click('[data-act=random]'); await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await page.waitForTimeout(1500); await page.click('.pb-play:visible'); }); ok(r.same && !cube.solved(r.now), '解法播放到一半进入电影再退出，回到复原页'); await shot('从复原页返回');
    ok(await page.locator('[data-act=solve]:visible').count() > 0 || await page.locator('.pb-strip:visible').count() > 0, '复原页退出后仍可继续操作');
    r = await enter('教学', async () => { await tab('teach'); await T.btn('随机打乱一个'); await page.waitForSelector('.te-now:visible'); }); ok(r.same, '跟练时进入电影再退出，回到教学页'); await shot('从教学页返回');
    r = await enter('竞速', async () => { await tab('timer'); await page.click('.tm-len [data-v="5"]'); await page.click('.tm-main'); await page.waitForFunction(() => /观察魔方/.test(document.querySelector('.tm-note').textContent)); }); ok(r.same, '竞速观察时进入电影再退出，回到竞速页'); await shot('从竞速页返回');
    await tab('play'); const e = await history(page); ok(!e.lock && cube.solved(cube.run(await state(), [])) === cube.solved(await state()), '最后回到自由页，没有残留锁定'); await press(T, ['R']);
  }],
  // —— 自检：正常跑完、中途关闭、播放时运行 ——
  ['自检', {}, async (T) => {
    const { page, ok, state, tab, shot, idle } = T; await press(T, ['R', 'U']); const s = await state(), h0 = await history(page);
    const start = async () => { await menu(T); await page.click('[data-act=check]'); await page.waitForSelector('.ck'); };
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.ck')].map((r) => [r.className, r.innerText.replace(/\s+/g, ' ')]));
    await start(); await page.waitForTimeout(300); await shot('进行中'); await page.waitForFunction(() => document.querySelectorAll('.ck.ok,.ck.bad').length === 4, null, { timeout: 40000 }); const r = await rows();
    ok(r.every((x) => x[0] === 'ck ok'), '四项全部通过：' + r.map((x) => x[1]).join(' | ')); await shot('完成'); await T.dialog('关闭'); await page.waitForTimeout(200); const h1 = await history(page);
    ok((await state()) === s && h1.undo && !h1.lock && h1.count === h0.count, '自检后魔方、撤销记录、步数都不变');
    await start(); await page.waitForTimeout(500); await T.dialog('关闭'); await page.waitForTimeout(2500); await idle(); ok((await state()) === s && !(await history(page)).lock, '中途关闭，魔方不变、不锁定');
    await start(); await page.waitForFunction(() => document.querySelectorAll('.ck')[3].className === 'ck run', null, { timeout: 40000 }); await page.waitForTimeout(400); await T.dialog('关闭'); await page.waitForTimeout(3000); await idle(); ok((await state()) === s && !(await history(page)).lock, '转动核对到一半时关闭，魔方仍回到原状'); ok(await page.locator('.dlg').count() === 0, '对话框已关闭');
    await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await start(); await page.waitForFunction(() => document.querySelectorAll('.ck.ok,.ck.bad').length === 4, null, { timeout: 40000 }); const q = await rows();
    ok(q.slice(0, 3).every((x) => x[0] === 'ck ok') && q[3][1].includes('请先退出播放或录入'), '播放时运行，第四项说明原因：' + q[3][1]); await shot('播放时'); await T.dialog('关闭');
  }],
  // —— 电脑宽屏：六个页面排版、鼠标、键盘、滚轮；再缩成平板 ——
  ['宽屏', {}, async (T) => {
    const { page, ok, state, tab, shot, idle } = T; await reset(T);
    ok(await page.evaluate(() => document.documentElement.classList.contains('side')), '面板停靠在右侧');
    for (const id of TABS) { await tab(id); await page.waitForTimeout(300); const a = await T.audit(); ok(!a.length, `${id} 页排版正常${a.length ? '：' + a.join('；') : ''}`); await shot(id); }
    await tab('play'); const box = await T.box(); ok(box.fits, `魔方完整显示在左侧区域（${box.text}）`);
    await reset(T); let s = await state(); for (const m of ['R', "U'", 'F']) { await T.swipe(page, m); s = cube.turn(s, m); } ok((await state()) === s, '鼠标拖动转层正确');
    for (const [k, m] of [['r', 'R'], ['Shift+U', "U'"], ['l', 'L'], ['Shift+D', "D'"], ['f', 'F'], ['Shift+B', "B'"]]) { await page.keyboard.press(k); await idle(); s = cube.turn(s, m); } ok((await state()) === s, '键盘 R/U/L/D/F/B 转动、加 Shift 反转');
    await page.keyboard.press('Control+z'); await idle(); ok((await state()) === cube.turn(s, 'B'), 'Ctrl+Z 撤销'); await page.keyboard.press('Control+Shift+Z'); await idle(); ok((await state()) === s, 'Ctrl+Shift+Z 重做');
    const z0 = (await view(page)).zoom; await page.mouse.move(500, 450); await page.mouse.wheel(0, -300); await page.waitForTimeout(300); const z1 = (await view(page)).zoom; ok(z1 > z0, `滚轮放大（${z0.toFixed(2)} → ${z1.toFixed(2)}）`);
    await page.click('#btn-reset-view'); await page.waitForTimeout(900); const y0 = (await view(page)).yaw; await page.mouse.move(60, 760); await page.mouse.down(); await page.mouse.move(220, 740, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300); ok(Math.abs((await view(page)).yaw - y0) > 5 && (await state()) === s, '拖空白处只换视角'); await page.waitForTimeout(1500);
    await page.click('#btn-reset-view'); await page.waitForTimeout(900); const v = await view(page); ok(Math.abs(v.yaw - y0) < 1 && Math.abs(v.zoom - z0) < 0.02, '复位视角有效');
    await menu(T); await shot('菜单'); const m = await page.locator('#view-menu').boundingBox(), b = await page.locator('#btn-view').boundingBox(); ok(Math.abs(m.y - b.y - b.height) < 40 && m.x + m.width <= 1440, '外观菜单挨着按钮弹出，没有出界'); await closeMenu(T);
    await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await T.speed(4); await page.waitForTimeout(900); await shot('播放'); await done(page); ok(cube.solved(await state()), '宽屏下播放解法能复原'); await shot('复原成功');
    await tab('timer'); await page.click('.tm-mode [data-v=real]'); await page.click('.tm-main'); await page.waitForSelector('.tm-stage:visible'); await page.waitForTimeout(300); await shot('实体计时'); await page.keyboard.press('Escape'); await page.waitForTimeout(200); const stuck = await page.locator('.tm-stage:visible').count(); if (stuck) { await page.mouse.move(400, 400); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await page.waitForTimeout(300); await page.mouse.down(); await page.mouse.up(); await page.waitForSelector('.tm-s-done:visible'); await page.click('.tm-s-done [data-s=ok]'); } ok(await page.locator('.tm-stage:visible').count() === 0, '实体计时能走完并返回');
    for (const [w, h, name] of [[1024, 768, '平板横'], [768, 1024, '平板竖'], [1920, 1080, '全高清']]) { await page.setViewportSize({ width: w, height: h }); for (const id of ['play', 'input', 'timer']) { await tab(id); await page.waitForTimeout(500); const a = await T.audit(); ok(!a.length, `${name} ${w}×${h} ${id} 页排版正常${a.length ? '：' + a.join('；') : ''}`); if (id === 'play') { const x = await T.box(); ok(x.fits, `${name}：魔方完整可见（${x.text}）`); } await shot(name + '-' + id); } }
  }, { viewport: { width: 1440, height: 900 }, desktop: true }],
  // —— 手机横屏：从大到小五种尺寸的六个页面 ——
  ['横屏', {}, async (T) => {
    const { page, ok, state, tab, shot } = T;
    for (const [w, h] of [[844, 390], [780, 360], [667, 375], [640, 360], [568, 320]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      for (const id of TABS) {
        await tab(id); await page.waitForTimeout(450); const a = await T.audit(); ok(!a.length, `${w}×${h} ${id} 页排版正常${a.length ? '：' + a.join('；') : ''}`); await shot(`${w}-${id}`);
        const x = await T.box(); if (id === 'play') ok(x.fits && x.size >= 150, `${w}×${h} 魔方完整可见、大小够用（${x.text}）`);
      }
      await menu(T); const m = await page.locator('#view-menu').boundingBox(); ok(m.y >= 0 && m.y + m.height <= h && m.x >= 0 && m.x + m.width <= w, `${w}×${h} 外观菜单没有出界`); await closeMenu(T);
    }
  }],
  // —— 横着拿实际操作：连填颜色、弹出键盘、播放中来回旋转手机 ——
  ['旋转', {}, async (T) => {
    const { page, ok, state, tab, shot } = T;
    for (const [w, h] of [[667, 375], [568, 320]]) { // 横着拿逐格连填，正在填的那一格不能被底部色板挡住
      await page.setViewportSize({ width: w, height: h }); await tab('play'); await tab('input'); let hidden = 0;
      const seen = () => page.evaluate(() => { const c = document.querySelector('.in-cells .cur'), r = c.getBoundingClientRect(); return c.contains(document.elementFromPoint(r.left + 6, r.top + 6)) && c.contains(document.elementFromPoint(r.right - 6, r.bottom - 6)); });
      await page.click('[data-a=all]'); await page.waitForTimeout(150); if (await page.locator('.dlg').count()) await T.dialog('清空');
      for (let k = 0; k < 16; k++) { await page.click(`.in-pal [data-c=${'URFDLB'[k % 6]}]`); await page.waitForTimeout(80); if (!(await seen())) hidden++; }
      for (let k = 0; k < 14; k++) await page.click(`.in-pal [data-c=${'URFDLB'[k % 6]}]`); await page.waitForTimeout(300); if (!(await seen())) hidden++; // 不停顿地快速连点
      await shot(`${w}-连填`); ok(!hidden, `${w}×${h} 横着连填 30 格（含快速连点），当前格始终完整看得见${hidden ? `（有 ${hidden} 次被挡住）` : ''}`);
    }
    for (const [w, h] of [[390, 380], [430, 400]]) { await page.setViewportSize({ width: w, height: h }); await tab('play'); await tab('lab'); await page.waitForTimeout(300); ok(await page.evaluate(() => !document.documentElement.classList.contains('side')), `竖屏弹出键盘（剩 ${w}×${h}）时不会误切成横屏布局`); }
    await page.setViewportSize({ width: 390, height: 844 }); await tab('play'); await page.click('[data-act=random]'); await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await page.waitForTimeout(1500);
    await page.setViewportSize({ width: 844, height: 390 }); await T.speed(4); await page.waitForTimeout(1200); await shot('播放中转为横屏'); const a = await T.audit(); ok(!a.length, '播放中转成横屏，排版正常' + a.join('；')); await page.setViewportSize({ width: 390, height: 844 }); await done(page); ok(cube.solved(await state()), '播放中来回旋转手机，仍能播放到复原'); await page.waitForTimeout(1200); const x = await T.box(); ok(x.fits, `转回竖屏后魔方位置正常（${x.text}）`); await shot('转回竖屏');
  }],
  // —— Canvas 兼容画面：浏览器真的关掉 WebGL，常用功能走一遍 ——
  ['兼容', {}, async (T) => {
    const { page, ok, state, tab, shot, idle } = T; ok((await T.text('#toast')).includes('Canvas'), '会提示已切换到兼容画面'); await shot('首屏'); await page.waitForFunction(() => !document.getElementById('toast').classList.contains('on')); await page.waitForTimeout(400);
    let c = await T.colors(); ok(c.seen >= 20 && !c.wrong.length, `画面上 ${c.seen} 个色块颜色正确${c.wrong}`); await reset(T); let s = cube.SOLVED, bad = [];
    for (const m of KEYS) { await T.swipe(page, m); s = cube.turn(s, m); if ((await state()) !== s) { bad.push(m); s = await state(); } } ok(!bad.length, '18 种手指拖动都正确' + bad); await press(T, ['R', "D'", 'B2']); s = cube.run(s, "R D' B2"); ok((await state()) === s, '按键转动正确');
    await page.waitForTimeout(300); c = await T.colors(); ok(!c.wrong.length, '转动之后画面与数据一致' + c.wrong);
    await page.mouse.move(30, 130); await page.mouse.down(); await page.mouse.move(230, 160, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(1200); c = await T.colors(); ok((await state()) === s && c.seen >= 9 && !c.wrong.length, `换个视角，${c.seen} 个色块仍正确${c.wrong}`); await page.click('#btn-reset-view'); await page.waitForTimeout(900);
    for (const [id, name] of [['matte', '磨砂'], ['crystal', '水晶'], ['blackgold', '黑金'], ['classic', '经典']]) { await menu(T); await page.click(`#view-menu [data-theme=${id}]`); await closeMenu(T); await page.waitForTimeout(500); c = await T.colors(); ok(c.seen >= 20 && !c.wrong.length, `${name}主题颜色正确${c.wrong}`); await shot(name); }
    await toggle(T, '爆炸视图'); await closeMenu(T); await page.waitForTimeout(1500); await shot('爆炸'); const b = await T.box(); ok(b.fits, `爆炸视图完整可见（${b.text}）`); await T.swipe(page, 'R'); ok((await state()) === s, '爆炸视图中不能拖转'); await toggle(T, '爆炸视图'); await page.click('#view-menu [data-x=corners]'); await closeMenu(T); await page.waitForTimeout(1300); await shot('透视角块'); await menu(T); await page.click('#view-menu [data-x=null]'); await closeMenu(T);
    await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await T.speed(4); await page.waitForTimeout(900); await shot('播放');
    const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 1500 ? requestAnimationFrame(f) : r(n / 1.5); }; f(); })); ok(fps > 30, `播放时约 ${fps.toFixed(0)} 帧/秒`);
    await done(page); ok(cube.solved(await state()), '播放解法能复原'); await shot('复原成功');
    await tab('teach'); await page.waitForTimeout(500); await shot('教学'); await tab('play'); await menu(T); await page.click('[data-act=cinema]'); await page.waitForFunction(() => /^打乱 3/.test((document.querySelector('#cine p') || {}).textContent || ''), null, { timeout: 30000 }); await shot('电影'); await page.mouse.click(195, 400); await page.waitForFunction(() => !__cubex.cinema.active && !__cubex.busy); await page.waitForTimeout(400); ok(cube.solved(await state()), '电影展示能播放、退出归还');
    await menu(T); await page.click('[data-act=check]'); await page.waitForFunction(() => document.querySelectorAll('.ck.ok,.ck.bad').length === 4, null, { timeout: 40000 }); ok(await page.locator('.ck.ok').count() === 4, '自检四项通过'); await T.dialog('关闭');
  }, { kind: 'canvas', args: ['--disable-3d-apis'], expect: /WebGL context|Three\.js 引擎不可用/ }],
  // —— 显卡画面中断：短暂中断自动恢复；彻底中断换成兼容画面，正在播放的解法不受影响 ——
  ['中断', { theme: 'crystal' }, async (T) => {
    const { page, ok, state, tab, shot } = T, lose = () => page.evaluate(() => { const c = document.querySelector('#stage canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); window.__lose = g.getExtension('WEBGL_lose_context'); __lose.loseContext(); });
    const s = await state(); await lose(); await page.waitForTimeout(800); await page.evaluate(() => __lose.restoreContext()); await page.waitForTimeout(1500); let c = await T.colors();
    ok(await page.evaluate(() => __cubex.engineKind === 'three') && (await state()) === s && c.seen >= 20 && !c.wrong.length, `中断 0.8 秒后恢复，${c.seen} 个色块正确${c.wrong}`); await shot('恢复后');
    await tab('solve'); await page.click('[data-act=solve]'); await page.waitForSelector('.pb-strip:visible'); await page.waitForTimeout(1200); await lose(); await page.waitForFunction(() => __cubex.engineKind === 'canvas', null, { timeout: 8000 }); ok((await T.text('#toast')).includes('兼容渲染'), '彻底中断后切换到兼容画面并提示'); await page.waitForTimeout(600); await shot('切换后');
    await T.speed(4); await done(page); ok(cube.solved(await state()), '切换时正在播放的解法继续播到复原'); await tab('play'); await press(T, ['R', 'U', 'F']); await page.waitForTimeout(3500); await page.click('#btn-reset-view'); await page.waitForTimeout(900); c = await T.colors(); ok(c.seen >= 20 && !c.wrong.length, `切换后画面与数据一致（${c.seen} 个色块）${c.wrong}`); const q = await state(); await T.swipe(page, 'R'); ok((await state()) === cube.turn(q, 'R'), '切换后手指转动正常');
  }, { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'], expect: /CONTEXT_LOST_WEBGL|object does not belong to this context/ }],
];
