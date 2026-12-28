/* 识字装配厂 v0.1 原型 · 自动化测试
 *
 * 运行： npm install 后执行 npm test；也可单独 node --test tests/app.test.mjs
 *        （需要 Node 22 或 24；已验证 v24.22.3。Node 20 加载 jsdom 31 会报 ERR_REQUIRE_ESM）
 * 依赖： package.json / package-lock.json 中锁定版本的 jsdom（开发期测试用，不参与交付）
 *   - 只从项目 ./node_modules 加载；先 npm install 或 npm ci
 * 测试在 jsdom 里真正执行 src/data.js → logic.js → app.js，并用点击事件
 * 走完 A 线 86 题、B 线 48 题 + 拓展 12 题、6 张综合工单的全部流程。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const readSrc = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');

function loadJsdom() {
  try { return require(path.join(ROOT, 'node_modules', 'jsdom')); }
  catch (e) { throw new Error('找不到项目锁定的 jsdom：请先在项目根目录执行 npm install 或 npm ci（Node 22.22.2+ / 24.15+）'); }
}
const { JSDOM, VirtualConsole } = loadJsdom();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// B 线“数一数”题的正确答案在 count 字段，其余题在 answer 字段
const answerOfB = (q) => (q.type === 'count' ? q.count : q.answer);
// 本轮教学/内容修订后新增了操作提示、成功反馈、配对反馈、分组开场白、加法交换提示、双胞胎玩法和平均分小工坊，共 339 条（唯一文本）
const VOICE_COUNT = 339;

/* ------------------------------------------------------------------ */
/* 测试小工具：每个用例一个独立的 jsdom 窗口                              */
/* ------------------------------------------------------------------ */
function boot(storedRaw, opts = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e && e.message)));
  vc.on('error', (...args) => errors.push('console.error: ' + args.map(String).join(' ')));
  const speech = opts.speech || null;
  const audioCtx = opts.audio || null;
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><div id="toast" role="status" aria-live="polite"></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.__ZSZP_TEST__ = opts.silent === false ? false : true;
      if (storedRaw) win.localStorage.setItem('zszp.v0.1', storedRaw);
      if (speech) {
        const synth = {
          getVoices() { return speech.voices || []; },
          speak(u) {
            speech.spoken.push(u.text);
            speech.active = u;
            if (!speech.hold) setTimeout(() => u.onend && u.onend(), 0);
          },
          cancel() {
            speech.cancels = (speech.cancels || 0) + 1;
            // 真浏览器 cancel() 后可能异步补发被取消那句话的 onend / onerror
            const old = speech.active;
            if (old) {
              speech.active = null;
              setTimeout(() => { if (old.onerror) old.onerror({ error: 'canceled' }); }, 30);
            }
          },
          addEventListener() {},
          removeEventListener() {},
          onvoiceschanged: null
        };
        Object.defineProperty(win, 'speechSynthesis', { value: synth, configurable: true });
        win.SpeechSynthesisUtterance = function (text) {
          this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1;
          this.volume = 1; this.voice = null; this.onend = null; this.onerror = null;
        };
      }
      if (audioCtx) {
        function AudioStub(src) {
          this.src = src; this.currentTime = 0; this.preload = ''; this.listeners = {};
          audioCtx.created.push(src);
        }
        AudioStub.prototype.addEventListener = function (type, fn) {
          (this.listeners[type] = this.listeners[type] || []).push(fn);
        };
        AudioStub.prototype.play = function () {
          audioCtx.played.push(this.src);
          const self = this;
          const fail = typeof opts.audioFail === 'function' ? opts.audioFail(this.src) : !!opts.audioFail;
          if (fail) {
            setTimeout(() => { (self.listeners.error || []).forEach((fn) => fn({ error: 'decode' })); }, 0);
            return Promise.resolve();
          }
          setTimeout(() => { (self.listeners.ended || []).forEach((fn) => fn()); }, 0);
          return Promise.resolve();
        };
        AudioStub.prototype.pause = function () {};
        Object.defineProperty(win, 'Audio', { value: AudioStub, configurable: true });
      }
    }
  });
  const win = dom.window;
  win.eval(readSrc('data.js'));
  win.eval(readSrc('logic.js'));
  if (opts.beforeApp) opts.beforeApp(win);
  if (opts.audioMap) {
    win.ZSZP_AUDIO = typeof opts.audioMap === 'function' ? opts.audioMap(win.ZSZP_DATA) : opts.audioMap;
  }
  win.eval(readSrc('app.js'));
  const Z = win.__ZSZP__;
  const doc = win.document;
  const app = doc.getElementById('app');
  const toastEl = doc.getElementById('toast');

  const env = {
    dom, win, doc, app, toastEl, Z, errors,
    D: Z.D, L: Z.L,
    view: () => Z.getView(),
    state: () => Z.getState(),
    acts(act, attrs) {
      const out = [];
      doc.querySelectorAll('[data-act="' + act + '"]').forEach((el) => {
        if (!attrs) { out.push(el); return; }
        for (const k of Object.keys(attrs)) {
          if (el.getAttribute(k) !== String(attrs[k])) return;
        }
        out.push(el);
      });
      return out;
    },
    one(act, attrs) {
      const list = env.acts(act, attrs);
      assert.equal(list.length, 1, `期望恰好 1 个 data-act=${act} ${JSON.stringify(attrs || {})}，实际 ${list.length}\n视图: ${env.view().name}\nHTML: ${app.innerHTML.slice(0, 400)}`);
      return list[0];
    },
    clickAct(act, attrs) {
      const el = env.one(act, attrs);
      el.click();
      return el;
    },
    text: () => app.textContent.replace(/\s+/g, ' '),
    close() { try { win.close(); } catch (e) { /* ignore */ } }
  };
  return env;
}

test('数据与规则层：内容完整、解锁/亮灯规则、队列与存档', () => {
  const env = boot();
  const { D, L, win } = env;
  try {
    assert.equal(env.view().name, 'home');
    // 内容规模
    assert.equal(D.A_QUESTIONS.length, 86);
    assert.equal(D.GROUPS.length, 3);
    assert.equal(D.CHARS.length, 24);
    assert.equal(D.B_STEPS.length, 7);
    for (const id of ['B1', 'B2', 'B3', 'B4', 'B5', 'B6']) assert.equal(D.B_BY_ID[id].questions.length, 8, id);
    assert.equal(D.B_BY_ID.B7.questions.length, 0);
    assert.equal(D.WORK_ORDERS.length, 6);
    assert.equal(D.EXTS.length, 4);
    assert.equal(D.EXT_BY_ID['ext-moreless'].questions.length, 6);
    assert.equal(D.EXT_BY_ID['ext-ten'].questions.length, 6);
    assert.equal(D.EXT_BY_ID['ext-twins'].questions.length, 4);
    assert.equal(D.EXT_BY_ID['ext-twins'].kind, 'twins');
    assert.deepEqual(Array.from(D.EXT_BY_ID['ext-twins'].questions, (q) => [q.a, q.b, q.answer]), [[1, 2, 3], [2, 3, 5], [3, 4, 7], [7, 2, 9]], '双胞胎卡应是四组交换对子');
    assert.equal(D.EXT_BY_ID['ext-share'].questions.length, 4);
    assert.equal(D.EXT_BY_ID['ext-share'].kind, 'share');
    assert.deepEqual(Array.from(D.EXT_BY_ID['ext-share'].questions, (q) => [q.item, q.total, q.baskets, q.each]), [['wood', 6, 2, 3], ['dot', 8, 2, 4], ['wood', 6, 3, 2], ['dot', 9, 3, 3]], '平均分四炉应从两块筐到三块筐，且都能正好分完');
    // 题目 id 全局唯一，答案合法
    const ids = new Set();
    for (const q of D.A_QUESTIONS) {
      assert.ok(!ids.has(q.id), '重复 id ' + q.id); ids.add(q.id);
      assert.equal(q.options.length, 4, q.id);
      assert.ok(q.options.map(String).includes(String(q.answer)), 'A 答案不在选项里: ' + q.id);
    }
    // 数一数题面要说清数什么：同字部件点名（“几个木字”），混合部件先点名再问总数
    for (const q of D.A_QUESTIONS.filter((x) => x.kind === 'count')) {
      if (q.parts.every((p) => p === q.parts[0])) {
        assert.equal(q.prompt, '数一数，这里有几个' + q.parts[0] + '字？', q.id);
        assert.equal((q.prompt.match(/几个/g) || []).length, 1, q.id + ' 只问一次“几个”');
      } else {
        assert.equal(q.prompt, '这里有' + q.parts.join('和') + '，数一数，一共有几个部件？', q.id);
        assert.equal((q.prompt.match(/几/g) || []).length, 1, q.id + ' 只问一次数量，不重复追问');
      }
    }
    assert.equal(D.A_BY_ID['a-count-林'].prompt, '数一数，这里有几个木字？');
    assert.equal(D.A_BY_ID['a-count-明'].prompt, '这里有日和月，数一数，一共有几个部件？');
    // A3 的加法按真实字形位置布局，并带可读的结构提示；其他加法仍用横排
    const a3Layouts = { 尖: 'above-below', 尘: 'above-below', 泉: 'above-below', 岩: 'above-below', 歪: 'above-below', 间: 'surround' };
    for (const [ch, layout] of Object.entries(a3Layouts)) {
      const q = D.A_BY_ID['a-add-' + ch];
      assert.equal(q.layout, layout, ch + ' 布局');
      assert.ok(q.layoutHint && q.prompt.includes(q.layoutHint.slice(0, 1)), ch + ' 题面与结构说明应对应');
    }
    assert.equal(D.A_BY_ID['a-add-尖'].prompt, '上面一个小，下面一个大，合起来是哪个字？');
    assert.equal(D.A_BY_ID['a-add-间'].prompt, '日藏在门字框里，合起来是哪个字？');
    assert.equal(D.A_BY_ID['a-add-间'].layoutHint, '日藏在门字框里');
    assert.ok(D.A_QUESTIONS.filter((q) => q.kind === 'add' && q.group !== 'A3').every((q) => !q.layout));
    for (const s of D.B_STEPS) for (const q of s.questions) {
      assert.ok(!ids.has(q.id), '重复 id ' + q.id); ids.add(q.id);
      if (q.type === 'compare') assert.ok(['left', 'right', 'same'].includes(q.answer), q.id);
      else if (q.type === 'count') assert.ok(Number.isInteger(q.count) && q.count > 0, q.id + ' 数一数题应带 count');
      else assert.ok(Number.isInteger(q.answer) && q.answer >= 0, q.id);
    }
    for (const ext of D.EXTS) for (const q of ext.questions) {
      assert.ok(!ids.has(q.id), '重复 id ' + q.id); ids.add(q.id);
      if (q.type === 'share') {
        assert.ok(Number.isInteger(q.total) && Number.isInteger(q.baskets) && Number.isInteger(q.each), q.id + ' 平均分题应带总量、筐数和每筐数量');
        assert.equal(q.total, q.baskets * q.each, q.id + ' 平均分题的总量应能正好分完');
      } else {
        assert.ok(Number.isInteger(q.answer) && q.answer >= 0, q.id);
      }
    }
    for (const w of D.WORK_ORDERS) for (const t of w.tasks) {
      assert.ok(!ids.has(t.id), '重复 id ' + t.id); ids.add(t.id);
      if (t.kind !== 'number') assert.ok(t.options.includes(t.answer), '工单选项缺答案: ' + t.id);
    }
    // B5 加法按“交换对子”相邻编排：先让孩子看见 1+2，再马上对比 2+1，后面还有 5 和 7 的两组。
    const b5 = D.B_BY_ID.B5.questions;
    assert.deepEqual(Array.from(b5, (q) => [q.a, q.b]), [[1, 2], [2, 1], [3, 2], [2, 3], [3, 4], [4, 3], [5, 5], [7, 2]], 'B5 应由相邻的交换对子和同数相加组成');
    for (const q of b5) assert.equal(q.answer, q.a + q.b, q.id + ' 加法答案应是两部分合起来的数');
    assert.equal(b5[0].prompt, '1 块木和 2 块木，合起来一共几块？');
    assert.equal(b5[1].prompt, '2 块木和 1 块木，合起来一共几块？');
    assert.ok(b5.every((q) => !/左边|右边/.test(q.prompt)), 'B5 题面不绑左右位置，换一换后原来的题面仍然成立');
    assert.ok(D.LINES.opChoose && D.LINES.opNumber && D.LINES.opWorkChar && D.LINES.opCount && D.LINES.opCompare && D.LINES.opDrag && D.LINES.opSplit && D.LINES.opCalc && D.LINES.opNext && D.LINES.pairReady, '操作提示和下一步语音都应有文案');
    assert.equal(D.LINES.addSwap, '两堆换一换，合起来还是一样多。', '要有一句专门讲清交换位置不改变总数的语音');
    assert.ok(D.EXT_BY_ID['ext-twins'].intro.includes('双胞胎算式') && D.EXT_BY_ID['ext-twins'].doneSay.includes('四对'), '双胞胎游戏应有开场和完成文案');
    assert.ok(D.EXT_BY_ID['ext-share'].intro.includes('一样多小工坊') && D.EXT_BY_ID['ext-share'].unevenSay.includes('一样多'), '平均分游戏应有开场和“不一样多”的重试语音');
    assert.ok(D.WO_BY_ID.w6.hands.say.includes('先点品的一块，再点明的一块'), 'W6 动手前先教孩子怎么配对');
    assert.ok(!/自动.*配对|多出来的 口 在这里/.test(D.WO_BY_ID.w6.hands.say), 'W6 不再替孩子指认多出来的那块');

    // 初始解锁
    const S = L.newState();
    assert.equal(L.STORAGE_KEY, 'zszp.v0.1');
    assert.equal(L.isStepOpen(S, 'B1'), true);
    assert.equal(L.isStepOpen(S, 'B2'), false);
    assert.equal(L.isStepOpen(S, 'B7'), false);
    assert.equal(L.isWorkOpen(S), false);
    assert.equal(L.firstOpenStep(S), 'B1');
    assert.equal(L.stepQueue(S, 'B1').length, 8);

    // B1 全对 → 亮灯 → B2 解锁
    D.B_BY_ID.B1.questions.forEach((q) => L.markB(S, q.id));
    assert.equal(L.isStepLit(S, 'B1'), true);
    assert.equal(L.isStepOpen(S, 'B2'), true);
    assert.equal(L.isStepOpen(S, 'B3'), false);
    assert.equal(L.firstOpenStep(S), 'B2');
    // 队列：优先没做过的；全做完 → 整阶重练
    assert.equal(L.stepQueue(S, 'B1').length, 8);
    const qB1 = D.B_BY_ID.B1.questions;
    const S2 = L.newState(); L.markB(S2, qB1[0].id); L.markB(S2, qB1[4].id);
    assert.deepEqual(L.stepQueue(S2, 'B1').map((q) => q.id), qB1.filter((q) => ![0, 4].includes(qB1.indexOf(q))).map((q) => q.id));

    // B5 加法、B6 减法只依赖 B4：B4 亮后两阶同时可做，可以穿插、各自亮灯
    const S6 = L.newState();
    for (const id of ['B1', 'B2', 'B3', 'B4']) D.B_BY_ID[id].questions.forEach((q) => L.markB(S6, q.id));
    assert.equal(L.isStepOpen(S6, 'B5'), true);
    assert.equal(L.isStepOpen(S6, 'B6'), true);
    assert.equal(L.isStepLit(S6, 'B5'), false);
    D.B_BY_ID.B6.questions.forEach((q) => L.markB(S6, q.id));
    assert.equal(L.isStepLit(S6, 'B6'), true);
    assert.equal(L.isStepLit(S6, 'B5'), false);
    assert.equal(L.isStepOpen(S6, 'B5'), true);
    assert.equal(L.isStepOpen(S6, 'B7'), false);
    assert.equal(L.isWorkOpen(S6), false);
    assert.equal(L.firstOpenStep(S6), 'B5');
    D.B_BY_ID.B5.questions.forEach((q) => L.markB(S6, q.id));
    assert.equal(L.isStepLit(S6, 'B5'), true);
    assert.equal(L.isWorkOpen(S6), true);
    assert.equal(L.isStepOpen(S6, 'B7'), true);

    // 做到 B6 亮灯才出现工单 / B7
    for (const id of ['B2', 'B3', 'B4', 'B5']) D.B_BY_ID[id].questions.forEach((q) => L.markB(S, q.id));
    assert.equal(L.isWorkOpen(S), false);
    D.B_BY_ID.B6.questions.forEach((q) => L.markB(S, q.id));
    assert.equal(L.isWorkOpen(S), true);
    assert.equal(L.isStepOpen(S, 'B7'), true);
    assert.equal(L.isStepLit(S, 'B7'), false);

    // 另一条路：A 线 24 个字各练过一道就开工单
    const SA = L.newState();
    D.CHARS.forEach((c) => { const q = D.A_BY_CHAR[c.ch][0]; L.markA(SA, q.id); });
    assert.equal(L.practicedChars(SA), 24);
    assert.equal(L.aLineDone(SA), true);
    assert.equal(L.isWorkOpen(SA), true);
    // 只练了 23 个字不算
    const SA2 = L.newState();
    D.CHARS.slice(0, 23).forEach((c) => L.markA(SA2, D.A_BY_CHAR[c.ch][0].id));
    assert.equal(L.aLineDone(SA2), false);
    assert.equal(L.isWorkOpen(SA2), false);

    // 家长全部解锁
    const SO = L.newState(); SO.openAll = true;
    assert.equal(L.isWorkOpen(SO), true);
    for (const st of D.B_STEPS) assert.equal(L.isStepOpen(SO, st.id), true, st.id);

    // B7 要 6 张工单全做完
    const SW = L.newState(); SW.openAll = true;
    D.WORK_ORDERS.slice(0, 5).forEach((w) => L.markWO(SW, w.id));
    assert.equal(L.isStepLit(SW, 'B7'), false);
    assert.equal(L.solvedCount(SW, 'B7'), 5);
    L.markWO(SW, 'w6');
    assert.equal(L.isStepLit(SW, 'B7'), true);
    assert.equal(L.solvedCount(SW, 'B7'), 6);

    // 拓展题队列
    const SE = L.newState();
    const ext = D.EXT_BY_ID['ext-moreless'];
    L.markExt(SE, ext.questions[0].id);
    assert.equal(L.extQueue(SE, 'ext-moreless').length, 5);
    assert.equal(L.extQueue(SE, 'ext-moreless')[0].id, ext.questions[1].id);
    for (const q of ext.questions) L.markExt(SE, q.id);
    assert.equal(L.extQueue(SE, 'ext-moreless').length, 6);

    // 答案比较把数字和字符串视为相同
    assert.equal(L.checkAnswer({ answer: 5 }, '5'), true);
    assert.equal(L.checkAnswer({ answer: 5 }, 5), true);
    assert.equal(L.checkAnswer({ answer: '从' }, '从'), true);
    assert.equal(L.checkAnswer({ answer: 5 }, 4), false);

    // “再玩一个”：同组同题型的下一个字
    const qAdd = D.A_QUESTIONS.find((q) => q.group === 'A1' && q.kind === 'add');
    const nq = L.nextAQuestion(S, qAdd);
    assert.ok(nq && nq.group === 'A1' && nq.kind === 'add' && nq.id !== qAdd.id);
    assert.equal(L.nextAQuestion(S, nq).ch !== qAdd.ch, true);

    // 存档：写入 → 读回；坏数据不炸
    const store = {};
    const fake = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); } };
    L.saveState(fake, SE);
    const loaded = L.loadState(fake);
    assert.deepEqual(Object.keys(loaded.extSolved).sort(), Array.from(ext.questions, (q) => q.id).sort());
    assert.equal(L.loadState({ getItem: () => '{坏的 json' }).aSolved && Object.keys(L.loadState({ getItem: () => '{坏的 json' }).aSolved).length, 0);
    assert.equal(L.loadState(null).openAll, false);
    // 重置：清进度，保留设置
    SE.mute = true; SE.voice = 'sys'; SE.openAll = true;
    const SR = L.resetProgress(SE);
    assert.equal(Object.keys(SR.extSolved).length, 0);
    assert.equal(SR.mute, true); assert.equal(SR.voice, 'sys'); assert.equal(SR.openAll, true);

    // 语音清单 & 小工具
    const texts = D.collectVoiceTexts();
    assert.equal(texts.length, VOICE_COUNT);
    assert.equal(new Set(texts).size, VOICE_COUNT);
    D.GROUPS.forEach(function (g) {
      assert.ok(texts.includes(g.say), 'A 线分组开场白也要进离线语音清单：' + g.say);
    });
    assert.equal(L.numWord(0), D.CN_NUM[0]);
    assert.equal(L.numWord(10), D.CN_NUM[10]);
    assert.equal(L.numWord(3), '三');
    assert.equal(typeof L.praiseFor('x'), 'string');
    assert.equal(L.praiseFor('seed-1'), L.praiseFor('seed-1'));
    assert.ok(['retry1', 'retry2', 'retry3'].map((k) => D.LINES[k]).includes(L.retryFor('r-1')));
    assert.equal(win.localStorage.getItem('zszp.v0.1'), null, '仅构造状态不应写 localStorage');
  } finally { env.close(); }
});

test('首页：三条 A 线入口、7 级台阶、锁着的台阶不可进、长按齿轮进家长页', async () => {
  const env = boot();
  try {
    const { D, app, doc, win, Z } = env;
    assert.equal(env.view().name, 'home');
    assert.ok(env.text().includes('识字装配厂'));
    assert.equal(env.acts('go-agroup').length, 3);
    assert.equal(env.acts('go-bstep').length, 7);
    assert.equal(app.querySelector('.wo-grid'), null, '初始不显示综合工单');
    assert.equal(app.querySelectorAll('.line-ext .ext-card').length, 4, '首页一开始就有四张选做小挑战');
    // B1 开着，B2 锁着
    assert.ok(env.one('go-bstep', { 'data-step': 'B1' }).classList.contains('is-open'));
    assert.ok(env.one('go-bstep', { 'data-step': 'B2' }).classList.contains('is-locked'));
    // 点锁着的 B2：不进、提示
    env.one('go-bstep', { 'data-step': 'B2' }).click();
    assert.equal(env.view().name, 'home');
    assert.ok(env.toastEl.classList.contains('show'));
    assert.ok(env.toastEl.textContent.includes('先亮起上一阶'));
    assert.ok(Z.spoken.includes(D.LINES.locked));
    // 点 B1 进入第一题
    env.one('go-bstep', { 'data-step': 'B1' }).click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().stepId, 'B1');
    assert.equal(env.view().queue.length, 8);
    assert.ok(env.text().includes(D.B_BY_ID.B1.questions[0].prompt));
    assert.ok(Z.spoken.includes(D.B_BY_ID.B1.questions[0].prompt), '进入题目应自动读题');
    // 返回首页
    env.one('nav-home').click();
    assert.equal(env.view().name, 'home');
    // 轻点齿轮：只提示
    env.one('parent-tap').dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    assert.ok(env.toastEl.textContent.includes('长按'));
    assert.equal(env.view().name, 'home');
    // 长按齿轮（模拟 pointerdown 800ms）
    const entry = doc.getElementById('parent-entry');
    assert.ok(entry, '首页应有 #parent-entry');
    entry.dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    await sleep(900);
    assert.equal(env.view().name, 'parent');
    assert.ok(env.text().includes('家长页'));
    assert.ok(env.text().includes('A 线字料：练过 0 / 24 个字'));
    assert.ok(env.text().includes('B7'));
    // 长按被 pointerup 打断不会进入：先回首页
    env.clickAct('parent-close');
    assert.equal(env.view().name, 'home');
    doc.getElementById('parent-entry').dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    await sleep(200);
    doc.dispatchEvent(new win.Event('pointerup', { bubbles: true }));
    await sleep(800);
    assert.equal(env.view().name, 'home', '松开后不应再进入家长页');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('选做小挑战：首页从一开始就能玩，退出/完成回首页，不写必做进度也不提前露出工单', async () => {
  const env = boot();
  const { D, L, app, doc, win } = env;
  try {
    const S = env.state();
    const ext = D.EXT_BY_ID['ext-moreless'];
    assert.equal(env.view().name, 'home');
    assert.equal(L.isWorkOpen(S), false, '初始工单应锁着');
    assert.equal(app.querySelector('.wo-grid'), null, '初始不显示综合工单');
    assert.ok(env.one('go-bstep', { 'data-step': 'B7' }).classList.contains('is-locked'));
    assert.equal(app.querySelectorAll('.line-ext .ext-card').length, 4, '首页常驻四张选做卡');
    assert.ok(env.text().includes('选做小挑战'));
    assert.ok(env.text().includes('不算必做'));

    // 从首页直接进入选做，不走工单列表
    env.one('start-ext', { 'data-ext': ext.id }).click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().extId, ext.id);
    assert.equal(env.view().stepId, null);
    assert.equal(env.view().extFrom, 'home');
    assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-home', '从首页进入，返回应回首页');
    assert.equal(env.acts('nav-worklist').length, 0, '不应出现回工单栏入口');
    app.querySelector('.topbar .tb-btn.back').click();
    assert.equal(env.view().name, 'home', '返回键回首页而不是工单栏');

    // 做完一项选做：只记 extSolved，完成后仍回首页
    env.one('start-ext', { 'data-ext': ext.id }).click();
    for (const q of ext.questions) {
      env.one('answer-b', { 'data-val': answerOfB(q) }).click();
      assert.equal(env.state().extSolved[q.id], true, q.id + ' 应记入选做进度');
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extId, ext.id);
    assert.equal(env.view().extFrom, 'home');
    assert.equal(env.view().fresh, true);
    assert.ok(env.text().includes('挑战完成'), '选做完成页说“挑战完成”');
    assert.equal(env.text().includes('亮灯啦'), false, '选做完成不说“亮灯啦”');
    assert.equal(app.querySelector('.big-lamp'), null, '选做完成页不使用必做大灯');
    assert.ok(app.querySelector('.ext-done-icon'), '选做完成页使用自己的挑战图标');
    assert.equal(app.querySelectorAll('.success-actions [data-act="start-ext"]').length, 1, '选做完成页有且只有一个“再练一遍”');
    assert.equal(env.one('start-ext', { 'data-ext': ext.id }).textContent.trim(), '再练一遍');
    assert.equal(app.querySelectorAll('.success-actions [data-act="b-done-worklist"]').length, 0, '首页进入的选做，完成页不应引导去未解锁的工单栏');
    const homeBtns = app.querySelectorAll('.success-actions [data-act="nav-home"]');
    assert.equal(homeBtns.length, 1, '只有一个回厂主按钮，不重复');
    assert.equal(Object.keys(env.state().bSolved).length, 0, '选做不写入必做题');
    assert.equal(Object.keys(env.state().aSolved).length, 0, '选做不写 A 线进度');
    assert.equal(Object.keys(env.state().woDone).length, 0, '选做不写工单进度');
    assert.equal(L.isWorkOpen(env.state()), false, '做完选做不应解锁工单');
    assert.equal(L.isStepLit(env.state(), 'B7'), false);
    assert.equal(L.isStepOpen(env.state(), 'B1'), true);
    assert.equal(L.isStepOpen(env.state(), 'B2'), false, 'B2 仍锁着');
    assert.equal(L.isStepOpen(env.state(), 'B7'), false);
    homeBtns[0].click();
    assert.equal(env.view().name, 'home');
    assert.equal(app.querySelectorAll('.wo-grid').length, 0, '做完选做不应提前露出综合工单');
    assert.equal(app.querySelectorAll('.line-ext .ext-card.is-done').length, 1);
    assert.equal(app.querySelectorAll('.line-ext .ext-card[data-ext="ext-moreless"] .ext-pips i.on').length, 6);
    assert.equal(app.querySelectorAll('.line-ext .ext-card[data-ext="ext-ten"] .ext-pips i.on').length, 0);
    // 从首页来源的选做完成页点“再练一遍”：仍是首页来源，Esc 回首页
    env.one('start-ext', { 'data-ext': ext.id }).click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().extFrom, 'home');
    for (const q of ext.questions) {
      env.one('answer-b', { 'data-val': answerOfB(q) }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().fresh, false);
    assert.equal(app.querySelector('.big-lamp'), null);
    assert.equal(app.querySelectorAll('.success-actions [data-act="start-ext"]').length, 1);
    env.one('start-ext', { 'data-ext': ext.id }).click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().extId, ext.id);
    assert.equal(env.view().extFrom, 'home');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'home');

    // Esc 也回首页，不经过工单栏
    env.one('start-ext', { 'data-ext': 'ext-ten' }).click();
    assert.equal(env.view().extId, 'ext-ten');
    assert.equal(env.view().extFrom, 'home');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'home');
    // 必做工单入口仍然锁着
    env.one('go-bstep', { 'data-step': 'B7' }).click();
    assert.equal(env.view().name, 'home');
    assert.ok(env.toastEl.textContent.includes('先亮起上一阶'));
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('双胞胎算式找朋友：两堆换位点数不变，点选配对、错配可再试、完成不写必做进度', () => {
  const env = boot();
  const { D, L, app, doc, win, Z } = env;
  try {
    const ext = D.EXT_BY_ID['ext-twins'];
    assert.equal(ext.kind, 'twins');
    assert.equal(ext.questions.length, 4);
    assert.equal(app.querySelectorAll('.line-ext .ext-card').length, 4, '首页选做区应有三张数学挑战和一张双胞胎卡');
    const entry = app.querySelector('.line-ext .ext-card[data-ext="ext-twins"]');
    assert.ok(entry && entry.textContent.includes('双胞胎算式 · 找朋友'));
    assert.ok(entry.textContent.includes('找朋友 · 不算必做'));
    Z.spoken.length = 0;
    entry.click();
    assert.equal(env.view().name, 'twins');
    assert.equal(env.view().extId, 'ext-twins');
    assert.equal(env.view().extFrom, 'home');
    assert.equal(env.view().wasLit, false);
    assert.ok(Z.spoken.includes(ext.intro), '进入游戏自动读玩法');
    assert.equal(env.view().left.length, 4);
    assert.equal(env.view().right.length, 4);
    assert.equal(app.querySelectorAll('.twin-card').length, 8, '四张左边算式卡 + 四张右边算式卡');
    assert.equal(app.querySelectorAll('.twins-col-left .twin-card').length, 4);
    assert.equal(app.querySelectorAll('.twins-col-right .twin-card').length, 4);
    assert.deepEqual(Array.from(app.querySelectorAll('.twins-col-left .twin-card'), (x) => x.getAttribute('data-id')), Array.from(ext.questions, (q) => q.id), '左边按总数量从小到大排好，供孩子选一张');

    for (const q of ext.questions) {
      const left = app.querySelector('.twin-left[data-id="' + q.id + '"]');
      const right = app.querySelector('.twin-right[data-id="' + q.id + '"]');
      assert.ok(left && right, q.id + ' 左右各一张');
      assert.equal(left.querySelector('.twin-eq').textContent, q.a + '＋' + q.b + '＝?');
      assert.equal(right.querySelector('.twin-eq').textContent, q.b + '＋' + q.a + '＝?', q.id + ' 右边把两个数换了位置');
      assert.equal(left.querySelector('.twin-eq .twin-sum').textContent, '?', '还没选朋友前不直接亮出答案');
      assert.equal(left.querySelectorAll('.twin-pip').length, q.answer, q.id + ' 左边点子总数');
      assert.equal(right.querySelectorAll('.twin-pip').length, q.answer, q.id + ' 右边点数要和左边一样多');
      const leftColors = Array.from(left.querySelectorAll('.twin-pip'), (p) => p.classList.contains('a') ? 'a' : 'b');
      const rightColors = Array.from(right.querySelectorAll('.twin-pip'), (p) => p.classList.contains('a') ? 'a' : 'b');
      assert.deepEqual(leftColors, Array(q.a).fill('a').concat(Array(q.b).fill('b')), q.id + ' 左卡先橙组 a 个、再蓝组 b 个');
      assert.deepEqual(rightColors, Array(q.b).fill('b').concat(Array(q.a).fill('a')), q.id + ' 右卡只是把蓝组和橙组换了位置，颜色颗数不变');
    }

    // 先点左边一张，再点同一张变成取消；换选另一张；错配右边会保留第一张选择，允许继续找
    env.one('twin-pick', { 'data-id': 'ext-twin-1', 'data-side': 'left' }).click();
    assert.deepEqual(JSON.parse(JSON.stringify(env.view().selected)), { side: 'left', id: 'ext-twin-1' });
    assert.equal(app.querySelectorAll('.twin-card.is-selected').length, 1);
    assert.ok(app.querySelector('.twins-tip').textContent.includes('再点另一边'));
    env.one('twin-pick', { 'data-id': 'ext-twin-1', 'data-side': 'left' }).click();
    assert.equal(env.view().selected, null, '再点同一张可取消');
    env.one('twin-pick', { 'data-id': 'ext-twin-2', 'data-side': 'left' }).click();
    assert.equal(env.view().selected.id, 'ext-twin-2');
    Z.spoken.length = 0;
    env.one('twin-pick', { 'data-id': 'ext-twin-1', 'data-side': 'right' }).click();
    assert.equal(env.view().matched.length, 0, '2+3 和 2+1 不是双胞胎，不能只凭有一个相同数字就配');
    assert.equal(env.view().selected.id, 'ext-twin-2', '错配后保留第一张选择，可以继续试');
    assert.equal(env.view().wrong, 1);
    assert.equal(env.state().extSolved['ext-twin-2'], undefined);
    assert.ok([D.LINES.retry1, D.LINES.retry2, D.LINES.retry3].includes(Z.spoken[Z.spoken.length - 1]), '错配读鼓励再试');

    // 正确配成 2+3 / 3+2
    Z.spoken.length = 0;
    env.one('twin-pick', { 'data-id': 'ext-twin-2', 'data-side': 'right' }).click();
    assert.deepEqual(JSON.parse(JSON.stringify(env.view().matched)), ['ext-twin-2']);
    assert.equal(env.view().selected, null);
    assert.equal(env.view().lastMatch, 'ext-twin-2');
    assert.equal(env.state().extSolved['ext-twin-2'], true, '配成一对立即记入选做进度');
    assert.ok(Z.spoken.includes(ext.questions[1].doneSay));
    assert.ok(Z.spoken.includes(D.LINES.addSwap), '配成要读两堆换一换还是一样多');
    assert.equal(app.querySelectorAll('.twin-card.is-matched').length, 2);
    assert.ok(Array.from(app.querySelectorAll('.twin-card.is-matched')).every((x) => x.disabled), '已找到的双胞胎卡锁定');
    const cheerText = app.querySelector('.twins-cheer').textContent;
    assert.ok(cheerText.includes('2') && cheerText.includes('3') && cheerText.includes('5'), '配对成功栏显示 2+3 ⇄ 3+2，都是 5');
    assert.ok(app.querySelector('.twins-meter').textContent.includes('1') && app.querySelector('.twins-meter').textContent.includes('4'));
    assert.equal(doc.activeElement, env.one('twin-pick', { 'data-id': 'ext-twin-1', 'data-side': 'left' }), '配对后焦点回下一张未配卡');

    // 中途退出再进：只出还没找到的 3 对；这次允许先从右边点起
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'home');
    assert.equal(Object.keys(env.state().extSolved).length, 1);
    env.one('start-ext', { 'data-ext': 'ext-twins' }).click();
    assert.equal(env.view().name, 'twins');
    assert.equal(env.view().extFrom, 'home');
    assert.equal(env.view().left.length, 3, '只出还没配对的三对');
    assert.equal(env.view().right.length, 3);
    assert.equal(app.querySelectorAll('.twin-card').length, 6);
    assert.equal(app.querySelector('.twin-card[data-id="ext-twin-2"]'), null, '已经找到的双胞胎不再占位置');
    let guard = 0;
    while (!env.view().done && guard++ < 6) {
      const id = env.view().left.find((x) => env.view().matched.indexOf(x) < 0);
      const firstSide = guard === 1 ? 'right' : 'left';
      env.one('twin-pick', { 'data-id': id, 'data-side': firstSide }).click();
      assert.equal(app.querySelectorAll('.twin-card.is-selected').length, 1);
      env.one('twin-pick', { 'data-id': id, 'data-side': firstSide === 'right' ? 'left' : 'right' }).click();
    }
    assert.equal(guard, 3);
    assert.equal(env.view().done, true);
    assert.equal(env.view().matched.length, 3);
    assert.ok(Z.spoken.includes(ext.doneSay), '全部找到读出完成语音');
    assert.equal(doc.activeElement, env.one('twins-finish'), '完成后焦点到结算按钮');
    for (const q of ext.questions) assert.equal(env.state().extSolved[q.id], true);
    assert.equal(Object.keys(env.state().bSolved).length, 0, '双胞胎游戏只写 extSolved，不写必做题');
    assert.equal(L.isWorkOpen(env.state()), false, '不影响必做解锁');
    assert.equal(L.isStepOpen(env.state(), 'B2'), false);
    assert.ok(app.querySelector('.twins-result'));
    assert.equal(app.querySelectorAll('.twin-summary-item').length, 4);
    assert.equal(env.text().includes('亮灯啦'), false);
    env.one('twins-finish').click();
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extId, 'ext-twins');
    assert.equal(env.view().fresh, true);
    assert.equal(env.view().extFrom, 'home');
    assert.equal(app.querySelector('.big-lamp'), null);
    assert.ok(env.text().includes('挑战完成'));

    // 完成后重玩：四对重新发牌，fresh=false；Esc 回首页
    env.one('start-ext', { 'data-ext': 'ext-twins' }).click();
    assert.equal(env.view().name, 'twins');
    assert.equal(env.view().left.length, 4);
    assert.equal(env.view().matched.length, 0);
    assert.equal(env.view().wasLit, true);
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'home');
    assert.equal(app.querySelectorAll('.line-ext .ext-card.is-done').length, 1);
    assert.equal(app.querySelectorAll('.line-ext .ext-card[data-ext="ext-twins"] .ext-pips i.on').length, 4);
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('一样多小工坊：点筐平均分，分不均会提醒，拿回/倒回可重分，只记选做进度', () => {
  const env = boot();
  const { D, L, app, doc, win, Z } = env;
  try {
    const ext = D.EXT_BY_ID['ext-share'];
    assert.equal(ext.kind, 'share');
    assert.equal(ext.questions.length, 4);
    const entry = app.querySelector('.line-ext .ext-card[data-ext="ext-share"]');
    assert.ok(entry && entry.textContent.includes('一样多小工坊 · 平均分'));
    assert.ok(entry.textContent.includes('平均分 · 不算必做'));
    Z.spoken.length = 0;
    entry.click();
    assert.equal(env.view().name, 'share');
    assert.equal(env.view().extId, 'ext-share');
    assert.equal(env.view().extFrom, 'home');
    assert.equal(env.view().wasLit, false);
    assert.equal(env.view().idx, 0);
    assert.equal(env.view().queue.length, 4);
    assert.equal(env.view().tray.length, 6);
    assert.deepEqual(JSON.parse(JSON.stringify(env.view().baskets)), [[], []]);
    assert.ok(Z.spoken.includes(ext.intro) && Z.spoken.includes(ext.questions[0].prompt), '进入平均分工坊要读玩法与第一炉要求');
    assert.ok(env.text().includes(ext.questions[0].prompt));
    assert.ok(app.querySelector('.share-meter').textContent.includes('第 1 / 4 炉'));
    assert.ok(app.querySelector('.share-meter').textContent.includes('6'));
    assert.equal(app.querySelectorAll('.share-tray .share-token').length, 6, '料盘摆出 6 块可分的木料');
    assert.equal(app.querySelectorAll('.share-basket').length, 2, '第一炉有两个筐');
    assert.equal(app.querySelectorAll('.share-basket-count')[0].textContent, '0');
    assert.equal(app.querySelectorAll('.share-basket-count')[1].textContent, '0');
    assert.equal(app.querySelectorAll('.share-back').length, 0, '还没放料时没有拿回按钮');
    assert.equal(app.querySelector('.share-back'), null);

    // 故意全放进第一个筐：自动检查并提醒不一样多，允许拿回
    for (let i = 0; i < 6; i++) env.one('share-to', { 'data-basket': '0' }).click();
    assert.equal(env.view().roundSolved, false);
    assert.equal(env.view().lastUneven, true);
    assert.equal(env.view().wrong, 1);
    assert.equal(env.state().extSolved['ext-share-1'], undefined, '分得不均不能算完成');
    assert.ok(app.querySelectorAll('.share-basket')[0].classList.contains('is-over'));
    assert.ok(app.querySelectorAll('.share-basket')[1].classList.contains('is-short'));
    assert.equal(app.querySelectorAll('.share-basket-count')[0].textContent, '6');
    assert.equal(app.querySelectorAll('.share-basket-count')[1].textContent, '0');
    assert.equal(app.querySelectorAll('.share-basket')[0].disabled, true, '料盘空后不能继续放');
    assert.equal(app.querySelectorAll('.share-back').length, 1, '只有装了料的筐下面才有拿回按钮');
    assert.equal(app.querySelector('.share-tip.is-warn').textContent.includes('还不一样多'), true);
    assert.ok(Z.spoken.includes(ext.unevenSay), '分不均语音要告诉孩子拿回再调');

    // 每次从第一个筐拿回一块，再放到第二个筐；前两次仍不等，第三次变成 3 和 3 才通过
    for (let i = 0; i < 3; i++) {
      env.one('share-take', { 'data-basket': '0' }).click();
      assert.equal(env.view().tray.length, 1);
      assert.equal(env.view().baskets[0].length, 5 - i);
      env.one('share-to', { 'data-basket': '1' }).click();
      assert.equal(env.view().roundSolved, i === 2, '第 ' + (i + 1) + ' 次调整后均分状态');
      if (i < 2) {
        assert.equal(env.view().lastUneven, true);
        assert.equal(env.view().tray.length, 0);
      }
    }
    assert.equal(env.view().roundSolved, true);
    assert.equal(env.view().lastUneven, false);
    assert.equal(env.state().extSolved['ext-share-1'], true, '均分成功才记入选做进度');
    assert.deepEqual(JSON.parse(JSON.stringify(env.view().baskets)).map((x) => x.length), [3, 3]);
    assert.equal(app.querySelectorAll('.share-basket.is-full-ok').length, 2);
    assert.equal(app.querySelectorAll('.share-back').length, 0);
    assert.equal(app.querySelectorAll('.share-result .share-result-pill').length, 2);
    assert.ok(app.querySelector('.share-result').textContent.includes(ext.questions[0].doneSay));
    assert.ok(Z.spoken.includes(ext.questions[0].doneSay));
    assert.equal(doc.activeElement, env.one('share-next'), '完成一炉焦点到下一炉');
    assert.equal(Object.keys(env.state().bSolved).length, 0);

    // 第二炉换成 8 个点心和两个筐：测试倒回重分
    env.one('share-next').click();
    assert.equal(env.view().idx, 1);
    assert.equal(env.view().tray.length, 8);
    assert.equal(env.view().baskets.length, 2);
    assert.equal(app.querySelectorAll('.share-tray .share-token.dot').length, 8, '第二炉全是可数的点心');
    assert.ok(Z.spoken.includes(ext.questions[1].prompt), '下一炉要读新的要求');
    env.one('share-to', { 'data-basket': '0' }).click();
    env.one('share-to', { 'data-basket': '0' }).click();
    env.one('share-to', { 'data-basket': '1' }).click();
    assert.equal(env.view().tray.length, 5);
    assert.equal(env.one('share-reset').textContent.trim(), '全部倒回料盘');
    env.one('share-reset').click();
    assert.equal(env.view().tray.length, 8);
    assert.deepEqual(JSON.parse(JSON.stringify(env.view().baskets)), [[], []]);
    assert.equal(app.querySelector('[data-act="share-reset"]'), null, '没有放料时不需要倒回按钮');

    // 后面三炉都按一一轮着放；第三、四炉是三个筐
    for (let ri = 1; ri < ext.questions.length; ri++) {
      const q = ext.questions[ri];
      assert.equal(app.querySelectorAll('.share-basket').length, q.baskets, q.id + ' 筐数');
      assert.equal(app.querySelectorAll('.share-tray .share-token').length, q.total, q.id + ' 料数');
      for (let n = 0; n < q.total; n++) env.one('share-to', { 'data-basket': String(n % q.baskets) }).click();
      assert.equal(env.view().roundSolved, true, q.id + ' 轮着放应均分成功');
      assert.equal(env.state().extSolved[q.id], true, q.id + ' 写入选做进度');
      assert.equal(app.querySelectorAll('.share-basket.is-full-ok').length, q.baskets);
      assert.ok(app.querySelector('.share-result').textContent.includes(q.doneSay));
      assert.ok(app.querySelectorAll('.share-result .share-result-pill').length === q.baskets);
      env.one('share-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extId, 'ext-share');
    assert.equal(env.view().extFrom, 'home');
    assert.equal(env.view().fresh, true);
    assert.equal(app.querySelector('.big-lamp'), null, '选做完成不点亮必做大灯');
    assert.ok(env.text().includes('选做小挑战'));
    assert.equal(Object.keys(env.state().bSolved).length, 0, '平均分只记 extSolved，不写必做题');
    assert.equal(L.isWorkOpen(env.state()), false);
    assert.equal(L.isStepOpen(env.state(), 'B2'), false, '不应提前解锁下一阶');
    for (const q of ext.questions) assert.equal(env.state().extSolved[q.id], true);

    // 重玩：四炉重新摆出，wasLit=true；Esc 回首页，卡片四个进度点全亮
    env.one('start-ext', { 'data-ext': 'ext-share' }).click();
    assert.equal(env.view().name, 'share');
    assert.equal(env.view().wasLit, true);
    assert.equal(env.view().queue.length, 4);
    assert.equal(env.view().tray.length, 6);
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'home');
    assert.equal(app.querySelectorAll('.line-ext .ext-card.is-done').length, 1);
    assert.equal(app.querySelectorAll('.line-ext .ext-card[data-ext="ext-share"] .ext-pips i.on').length, 4);
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('A 线：24 个字 × 所有题型，从字表进入、答错可重试、全部答对', () => {
  const env = boot();
  const { D, L, app, doc } = env;
  try {
    let solvedViaUi = 0;
    let sawANext = false;
    for (const g of D.GROUPS) {
      env.clickAct('go-agroup', { 'data-gid': g.id });
      assert.equal(env.view().name, 'agroup');
      assert.equal(env.view().gid, g.id);
      const chars = D.CHARS_BY_GROUP[g.id] || [];
      assert.equal(chars.length, g.count, g.id + ' 字数应与分组说明一致');
      for (const ch of chars) {
        const qs = D.A_BY_CHAR[ch.ch] || [];
        assert.ok(qs.length >= 2, ch.ch + ' 题目太少');
        for (const q of qs) {
          // 点字卡 → 弹层里出现这个字的所有题型
          env.clickAct('open-char', { 'data-ch': q.ch });
          assert.equal(env.view().sheet, q.ch);
          const kinds = Array.from(new Set(qs.map((x) => x.kind))).sort();
          assert.deepEqual(env.acts('start-a', { 'data-ch': q.ch }).map((b) => b.getAttribute('data-kind')).sort(), kinds);
          env.clickAct('start-a', { 'data-ch': q.ch, 'data-kind': q.kind });
          assert.equal(env.view().name, 'a-play');
          assert.equal(env.view().qid, q.id);
          // 题面：提示卡 + 4 个选项
          assert.equal(doc.querySelectorAll('[data-act="answer-a"]').length, 4);
          assert.ok(env.text().includes(q.prompt));
          // A3 的加法要把部件摆在对的位置：尖/尘/泉/岩/歪上下叠放，间把“日”放在“门字框”里
          if (q.kind === 'add' && q.group === 'A3') {
            assert.ok(q.layout === 'above-below' || q.layout === 'surround', q.id + ' A3 应有结构布局');
            const board = app.querySelector('.struct-formula .struct-board');
            assert.ok(board, q.id + ' 应按结构摆放部件');
            assert.ok(board.classList.contains('layout-' + q.layout), q.id + ' 布局类名');
            assert.equal(board.getAttribute('aria-label'), q.layoutHint, q.id + ' 结构说明可读');
            assert.equal(app.querySelector('.struct-caption').textContent, q.layoutHint, q.id + ' 结构说明上屏');
            assert.deepEqual(Array.from(board.querySelectorAll('.part-tile')).map((b) => b.getAttribute('data-part')), Array.from(q.parts), q.id + ' 按顺序显示部件');
            if (q.layout === 'surround') {
              assert.equal(board.querySelector('.struct-frame').textContent, '门', q.id + ' 外框是门');
              assert.equal(board.querySelector('.struct-inner').textContent, '日', q.id + ' 里面是日');
            } else {
              assert.equal(board.children.length, 2, q.id + ' 上下结构由两块叠放');
            }
            board.querySelector('.part-tile').click();
            assert.equal(env.view().name, 'a-play', '点部件只读音，不改变题目');
          } else if (q.kind === 'add') {
            assert.equal(app.querySelector('.struct-formula'), null, q.id + ' 非 A3 不套用特殊布局');
          }
          // 先故意点一个错误的
          if (solvedViaUi % 7 === 0) {
            const wrong = Array.from(doc.querySelectorAll('[data-act="answer-a"]')).find((b) => b.getAttribute('data-val') !== String(q.answer));
            wrong.click();
            assert.equal(env.view().solved, false, q.id + ' 答错不应通过');
            assert.equal(env.view().wrong, 1);
            assert.equal(env.state().aSolved[q.id], undefined);
            assert.equal(wrong.classList.contains('shake'), true);
          }
          // 再点正确的
          env.one('answer-a', { 'data-val': q.answer }).click();
          assert.equal(env.view().solved, true, q.id + ' 答对应通过');
          assert.equal(env.state().aSolved[q.id], true);
          assert.ok(app.querySelector('.success-panel'), q.id + ' 答对后应有成功面板');
          assert.ok(env.text().includes('答对啦'));
          // “再玩一个”应跳到同组同题型的下一题（抽测一次；新题也顺手做对）
          if (!sawANext && solvedViaUi === 3) {
            const before = env.view().qid;
            env.clickAct('a-next');
            assert.equal(env.view().name, 'a-play');
            const nxt = D.A_BY_ID[env.view().qid];
            assert.notEqual(nxt.id, before);
            assert.equal(nxt.kind, q.kind);
            assert.equal(nxt.group, q.group);
            sawANext = true;
            env.one('answer-a', { 'data-val': nxt.answer }).click();
            assert.equal(env.view().solved, true);
            env.clickAct('a-back-group');
          } else {
            env.clickAct('a-back-group');
          }
          assert.equal(env.view().name, 'agroup');
          solvedViaUi++;
        }
      }
      // 回厂，换下一条线
      env.clickAct('nav-home');
      assert.equal(env.view().name, 'home');
    }
    assert.equal(solvedViaUi, D.A_QUESTIONS.length);
    assert.equal(solvedViaUi, 86);
    assert.equal(sawANext, true);
    assert.equal(Object.keys(env.state().aSolved).length, 86, '86 道 A 线题都应做对过');
    assert.equal(L.practicedChars(env.state()), 24);
    assert.equal(L.aLineDone(env.state()), true);
    // A 线 24 个字都练过 → 首页出现综合工单，B7 台阶可点
    assert.ok(app.querySelector('.wo-grid'), 'A 线走完后首页应出现综合工单');
    assert.ok(env.one('go-bstep', { 'data-step': 'B7' }).classList.contains('is-open'));
    env.one('go-bstep', { 'data-step': 'B7' }).click();
    assert.equal(env.view().name, 'work-list');
    assert.equal(env.acts('go-work').length, 6);
    assert.equal(env.acts('start-ext').length, 4);
    // 回厂
    env.clickAct('nav-home');
    assert.equal(env.view().name, 'home');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('A 线：数一数“再数一遍”逐个数、静音不朗读、喇叭重读、Esc 返回', async () => {
  const env = boot();
  const { D, Z, doc, win, app } = env;
  try {
    env.clickAct('go-agroup', { 'data-gid': 'A1' });
    const q = D.A_QUESTIONS.find((x) => x.group === 'A1' && x.kind === 'count');
    assert.ok(q, 'A1 应有数一数题');
    env.clickAct('open-char', { 'data-ch': q.ch });
    env.clickAct('start-a', { 'data-ch': q.ch, 'data-kind': 'count' });
    assert.equal(env.view().qid, q.id);
    const n = q.parts.length;
    assert.equal(app.querySelectorAll('.count-token').length, n);
    // 手动点第 0 个 → 有序号 1
    app.querySelector('.count-token').click();
    assert.equal(app.querySelectorAll('.count-token')[0].classList.contains('counted'), true);
    assert.equal(app.querySelector('.count-token .ct-badge').textContent, '1');
    assert.ok(Z.spoken.includes(Z.L.numWord(1)), '点料的同时应读出数字 1');
    assert.equal(Z.spoken[Z.spoken.length - 1], D.PARTS[q.parts[0]].read, '点料后应读出它是什么：' + D.PARTS[q.parts[0]].read);
    // 再数一遍：会清空手动序号，然后逐个数出来
    env.clickAct('count-hint');
    assert.equal(env.view().countTaps.length, 0);
    assert.equal(app.querySelectorAll('.count-token.counted').length, 0);
    await sleep(900); // 静默测试里读完题目后 700ms 点亮第一个
    assert.ok(app.querySelectorAll('.count-token.counted').length >= 1, '提示应在读题后开始逐个点亮');
    let waited = 0;
    while (app.querySelectorAll('.count-token.counted').length < n && waited < 12000) { await sleep(120); waited += 120; }
    assert.equal(app.querySelectorAll('.count-token.counted').length, n, '提示应把每个都数到');
    assert.equal(app.querySelectorAll('.count-token .ct-badge').length, n);
    Z.spoken.length = 0;
    // 点正确答案（渲染会清掉提示计时器）
    env.one('answer-a', { 'data-val': q.answer }).click();
    assert.equal(env.view().solved, true);
    assert.equal(app.querySelectorAll('.ct-badge').length, 0);
    // 喇叭重读
    env.clickAct('say-prompt');
    assert.deepEqual(Array.from(Z.spoken.slice(-2)), [q.prompt, D.LINES.opCount], '喇叭重读应读题面，再接一句怎么操作');
    // 静音：不朗读
    Z.spoken.length = 0;
    env.clickAct('mute');
    assert.equal(env.state().mute, true);
    env.clickAct('say-prompt');
    assert.equal(Z.spoken.length, 0, '静音时不应朗读');
    // 取消静音：播报 voiceOn
    env.clickAct('mute');
    assert.equal(env.state().mute, false);
    assert.equal(Z.spoken[Z.spoken.length - 1], D.LINES.voiceOn);
    // Esc → 回字表
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'agroup');
    // 打开一个字卡再 Esc 关闭
    const chTile = env.acts('open-char', { 'data-ch': q.ch })[0];
    assert.ok(chTile, '字表里应有 ' + q.ch);
    chTile.click();
    assert.equal(env.view().sheet, q.ch);
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(!env.view().sheet, 'Esc 应关闭字卡');
    // 回首页
    env.clickAct('nav-home');
    assert.equal(env.view().name, 'home');
    // 静音状态被保存，刷新后仍静音
    const saved = win.localStorage.getItem('zszp.v0.1');
    assert.ok(saved && JSON.parse(saved).mute === false);
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('B 线：按台阶做完 B1–B6（48 题），每阶亮灯解锁下一阶，B6 亮后出现工单', async () => {
  const env = boot();
  const { D, L, app, Z } = env;
  try {
    assert.equal(env.view().name, 'home');
    env.one('go-bstep', { 'data-step': 'B1' }).click();
    for (const step of D.B_STEPS) {
      if (step.id === 'B7') break;
      assert.equal(env.view().name, 'b-play', '应进入 ' + step.id);
      assert.equal(env.view().stepId, step.id);
      assert.equal(env.view().queue.length, 8);
      for (let i = 0; i < step.questions.length; i++) {
        const q = step.questions[i];
        assert.equal(env.view().name, 'b-play');
        assert.equal(Z.getView().queue[Z.getView().idx], q.id, q.id + ' 队列顺序');
        assert.ok(env.text().includes(q.prompt), q.id + ' 题面');
        assert.ok(Z.spoken.includes(q.prompt), q.id + ' 应自动读题');
        // 题型对应的视觉元素
        if (q.type === 'count') {
          assert.equal(app.querySelectorAll('.visual-card .count-token').length, q.count, q.id + ' 数一数实物数量');
          assert.equal(Z.getView().countTaps.length, 0);
        } else if (q.type === 'compare') {
          assert.equal(app.querySelectorAll('[data-act="answer-b"]').length, 3);
          assert.ok(app.querySelector('.cmp-cols'));
          assert.deepEqual(Array.from(app.querySelectorAll('.cmp-opt-glyph')).map((x) => x.textContent.trim()), ['←', '→', '＝'], q.id + ' 三个答案要能用箭头、等号看懂，不靠认字');
          assert.ok(app.querySelector('.cmp-opt-eq'), q.id + ' 一样多要有两个点子加等号的图形');
          if (q.form === 'digit') {
            assert.equal(app.querySelectorAll('.cmp-dots .cmp-item').length, q.left + q.right, q.id + ' 数字比较也必须同时摆出点子');
            assert.equal(app.querySelectorAll('.cmp-dots .cmp-item.extra').length, 0, q.id + ' 没答对前不替孩子圈出多出来的');
          }
        } else if (q.type === 'split') {
          if (q.form === 'digit') {
            assert.ok(app.querySelector('.bond-whole'), q.id + ' 分合式');
            assert.equal(app.querySelectorAll('.bond-visual .sp-pip').length, q.total, q.id + ' 分合式要配上同样多的可数点子');
            assert.equal(app.querySelectorAll('.bond-visual .bond-group.known .sp-pip').length, q.given, q.id + ' 已知部分点数');
            assert.equal(app.querySelectorAll('.bond-visual .bond-group.missing .sp-pip').length, q.answer, q.id + ' 未知部分也摆出可数点位，不要求先会算');
          }
          else if (q.container === 'frame') assert.equal(app.querySelectorAll('.tenframe-big .tf-cell').length, 10, q.id);
          else assert.ok(app.querySelector('.basket.drop'), q.id);
        } else if (q.type === 'add' || q.type === 'sub') {
          assert.ok(app.querySelector('.calc-row.main'), q.id + ' 要先摆出能点数的图');
          assert.equal(app.querySelector('.calc-row.equation'), null, q.id + ' 还没答对时不把算式直接摆在孩子面前');
          assert.ok(app.querySelector('.calc-helper').textContent.includes('答对后会在这里出现算式'));
          const expectRow = q.type === 'add' ? (q.a + q.b) : q.a;
          const expectCountable = q.type === 'add' ? (q.a + q.b) : q.answer;
          if (q.form === 'wood') {
            assert.ok(app.querySelector('.calc-row.main.objects'));
            assert.equal(app.querySelectorAll('.calc-row.main .calc-token').length, expectRow, q.id + ' 木块数量');
            assert.equal(app.querySelectorAll('.calc-row.main .calc-token.gone').length, q.type === 'add' ? 0 : q.b, q.id);
            assert.equal(app.querySelectorAll('.calc-row.main .calc-dot').length, 0, q.id);
          } else {
            assert.ok(app.querySelector('.calc-row.main.dots'));
            assert.equal(app.querySelectorAll('.calc-row.main .calc-dot').length, expectRow, q.id + ' 点子和数字题要用彩色点子替代实物');
            assert.equal(app.querySelectorAll('.calc-row.main .calc-dot.gone').length, q.type === 'add' ? 0 : q.b, q.id);
            assert.equal(app.querySelectorAll('.calc-row.main .calc-token').length, 0, q.id);
          }
          assert.equal(app.querySelectorAll('.calc-row.main .calc-countable').length, expectCountable, q.id + ' 只有结果中可数的颗数能点，拿走的不能点');
          assert.equal(expectRow > 0, true);
        }
        if (q.type !== 'compare') {
          const tiles = env.acts('answer-b');
          const wantChoices = q.type === 'split' && q.total === 2 ? 3 : 4;
          assert.equal(tiles.length, wantChoices, q.id + ' 只给少量带点点的数字卡，不铺 0–10 一整排');
          assert.ok(tiles.every((b) => b.classList.contains('choice-tile')), q.id + ' 应是带点点的选项卡');
          for (const b of tiles) {
            const n = Number(b.getAttribute('data-val'));
            assert.equal(b.querySelector('.choice-num').textContent, String(n), q.id + ' 数字卡上的数字');
            assert.equal(b.querySelectorAll('.choice-pips i:not(.choice-empty)').length, n, q.id + ' 数字卡上的点点数应等于数字 ' + n);
          }
          assert.ok(tiles.some((b) => b.getAttribute('data-val') === String(answerOfB(q))), q.id + ' 正确答案应在选项里');
        }
        // “再数一遍”：比较 / 分料 / 十格图 / 加减图都要真的把料摆出来、逐个数给孩子看
        if (!Z.getView().solved && (q.id === 'b2-1' || q.id === 'b3-1' || q.id === 'b4-2' || q.id === 'b5-1' || q.id === 'b6-1')) {
          const hb = env.one('b-hint');
          assert.ok(hb.textContent.includes('再数一遍'), q.id + ' 应能摆料重数');
          hb.click();
          if (q.id === 'b2-1') {
            assert.equal(app.querySelectorAll('.visual-card .cmp-col .cmp-item').length, 5, 'b2-1 应摆出左3+右2个实物');
            await sleep(900);
            assert.equal(app.querySelectorAll('.visual-card .cmp-col[data-side="left"] .cmp-item.counted').length, 1, 'b2-1 先数左边第一个');
            assert.equal(app.querySelector('.visual-card .cmp-col[data-side="left"] .cmp-item .ct-badge').textContent, '1');
            assert.equal(app.querySelectorAll('.visual-card .cmp-item.counted').length, 1, '一次只点一个');
          } else if (q.id === 'b3-1') {
            assert.equal(app.querySelectorAll('.visual-card .split-tray .split-token').length, 2, 'b3-1 托盘里应摆出 2 个剩料');
            await sleep(900);
            assert.equal(app.querySelectorAll('.visual-card .split-tray .split-token.counted').length, 1);
            assert.equal(app.querySelector('.visual-card .split-tray .split-token .ct-badge').textContent, '1');
          } else if (q.id === 'b4-2') {
            assert.equal(app.querySelectorAll('.visual-card .tf-cell.empty').length, 9, 'b4-2 应有 9 个空格待数');
            await sleep(900);
            assert.equal(app.querySelectorAll('.visual-card .tf-cell.empty.counted').length, 1);
            assert.equal(app.querySelector('.visual-card .tf-cell.empty .ct-badge').textContent, '1');
          } else if (q.id === 'b5-1') {
            assert.equal(app.querySelectorAll('.visual-card .calc-countable').length, 3, 'b5-1 1 块和 2 块合起来一共 3 块可数的木块');
            await sleep(900);
            assert.equal(app.querySelectorAll('.visual-card .calc-countable.counted').length, 1);
            assert.equal(app.querySelector('.visual-card .calc-countable .ct-badge').textContent, '1');
            assert.deepEqual(Array.from(Z.getView().countTaps), [], '自动数数不冒充孩子自己点了');
          } else {
            assert.equal(app.querySelectorAll('.visual-card .calc-countable').length, 4, 'b6-1 只数剩下的 4 块，拿走的 2 块不在可数列表');
            await sleep(900);
            assert.equal(app.querySelectorAll('.visual-card .calc-countable.counted').length, 1);
            assert.equal(app.querySelector('.visual-card .calc-countable .ct-badge').textContent, '1');
          }
        }
        if (q.id === 'b3-7') {
          const hb = env.one('b-hint');
          assert.ok(hb.textContent.includes('再数一遍'), 'b3-7 数字分合式也配了可数的点子帮手');
          hb.click();
          await sleep(900);
          assert.equal(app.querySelectorAll('.visual-card .bond-group.missing .sp-pip.counted').length, 1, 'b3-7 先点亮未知部分的第一颗点子');
          assert.equal(app.querySelector('.visual-card .bond-group.missing .sp-pip .ct-badge').textContent, '1');
        }
        // B1 第一题：先点一个错数字
        if (q.id === 'b1-1') {
          Z.spoken.length = 0;
          const wrong = Array.from(app.querySelectorAll('[data-act="answer-b"]')).find((b) => Number(b.getAttribute('data-val')) !== q.count);
          wrong.click();
          assert.equal(Z.getView().solved, false);
          assert.equal(Z.getView().wrong, 1);
          assert.equal(Z.getState().bSolved[q.id], undefined);
          assert.ok(Z.spoken.length === 1, '答错应读一句鼓励');
          assert.ok(env.acts('b-next').length === 0);
        }
        // B1 第二题（打乱）：点第一个点子应显示计数序号
        if (q.id === 'b1-2') {
          const tok = app.querySelector('.visual-card .count-token');
          tok.click();
          assert.equal(app.querySelectorAll('.visual-card .count-token')[0].classList.contains('counted'), true);
          assert.equal(app.querySelector('.visual-card .count-token .ct-badge').textContent, '1');
          assert.equal(Z.getView().countTaps.length, 1);
          Z.spoken.length = 0;
        }
        if (q.id === 'b5-2') {
          Z.spoken.length = 0;
          const tok = app.querySelector('.visual-card .calc-token.calc-countable');
          tok.click();
          assert.equal(app.querySelectorAll('.visual-card .calc-token.calc-countable.counted').length, 1, '进位前的图也能一颗一颗点着数');
          assert.equal(app.querySelector('.visual-card .calc-token.calc-countable .ct-badge').textContent, '1');
          assert.ok(Z.spoken.includes('一'), '点一颗应读一个数');
          Z.spoken.length = 0;
        }
        if (q.type === 'add') {
          const swapBtn = app.querySelector('.calc-swap-btn');
          if (q.a === q.b) {
            assert.equal(swapBtn, null, q.id + ' 两堆一样多时换位置没有变化，不显示多余按钮');
          } else {
            assert.ok(swapBtn && swapBtn.getAttribute('data-act') === 'calc-swap', q.id + ' 两个部分不一样多时应能换一换');
            assert.equal(swapBtn.querySelector('.calc-swap-glyph').textContent, '⇄');
            assert.ok(app.querySelector('.calc-helper').textContent.includes('换一换'), q.id + ' 文字助手也提示可以换位置');
          }
          if (q.id === 'b5-1') {
            assert.deepEqual(Array.from(app.querySelectorAll('.calc-row.main .calc-countable')).map((x) => x.getAttribute('data-idx')), ['0', '1', '2'], '1+2 初始从左到右是 1 块再 2 块');
            assert.deepEqual(Array.from(app.querySelectorAll('.calc-row.main .calc-group')).map((x) => x.className), ['calc-group calc-group-from-a', 'calc-group calc-group-from-b']);
            Z.spoken.length = 0;
            swapBtn.click();
            assert.equal(Z.getView().calcSwapped, true, '换一换应真正交换两堆位置');
            assert.deepEqual(Array.from(Z.getView().countTaps), [], '换位置后从新的左边重新数');
            assert.ok(Z.spoken.includes(D.LINES.addSwap), '换一换时应读出“合起来还是一样多”');
            assert.deepEqual(Array.from(app.querySelectorAll('.calc-row.main .calc-group')).map((x) => x.className), ['calc-group calc-group-from-b', 'calc-group calc-group-from-a']);
            assert.deepEqual(Array.from(app.querySelectorAll('.calc-row.main .calc-countable')).map((x) => x.getAttribute('data-idx')), ['1', '2', '0'], '原先的 2 块蓝木块到左边，1 块黄木块到右边，一颗没多一颗没少');
            assert.equal(app.querySelectorAll('.calc-row.main .calc-countable').length, 3);
            assert.equal(app.querySelector('.calc-row.equation'), null, '换完位置还没作答，仍不直接亮算式');
            app.querySelectorAll('.calc-row.main .calc-countable')[0].click();
            app.querySelectorAll('.calc-row.main .calc-countable')[1].click();
            const counted = app.querySelectorAll('.calc-row.main .calc-countable.counted');
            assert.equal(counted.length, 2);
            assert.equal(counted[0].querySelector('.ct-badge').textContent, '1', '换位置后从新左边第一颗数起');
            assert.equal(counted[1].querySelector('.ct-badge').textContent, '2');
          }
        }
        // B3 第一题（拖点入筐）：点第一个可拖的点子 → 入筐；B4 第二题是非拖拽
        if (q.type === 'split' && q.drag) {
          const tokens = app.querySelectorAll('.visual-card .drag-token');
          assert.equal(tokens.length, q.answer, q.id + ' 应显示剩余可拖的 ' + q.answer + ' 个');
          Z.spoken.length = 0;
          let guard = 0;
          while (!Z.getView().solved && guard < 15) {
            const remain = app.querySelectorAll('.visual-card .drag-token');
            assert.ok(remain.length > 0, q.id + ' 还没点满就该有可拖的点子');
            if (guard === 0) assert.equal(Z.getView().place.length, 0, q.id + ' 开始时筐里是空的');
            remain[0].click();
            guard++;
            if (!Z.getView().solved) {
              assert.equal(Z.getView().place.length, guard, q.id + ' 每点一个入筐一个');
            }
          }
          assert.equal(guard, q.answer, q.id + ' 应正好点 ' + q.answer + ' 下方才判定');
          assert.equal(Z.getView().solved, true, q.id + ' 点满应自动判定通过');
          assert.equal(Z.getView().place.length, q.answer, q.id + ' place 数量应等于答案');
          assert.equal(app.querySelectorAll('.visual-card .drag-token').length, 0, q.id + ' 全部入筐后不剩可拖的点子');
        } else if (q.type === 'split' && q.form !== 'digit' && q.container !== 'frame') {
          // B4：没有可拖按钮，只从带点点提示的少量数字卡里选
          assert.equal(app.querySelectorAll('.visual-card .drag-token').length, 0, q.id + ' 不应再是可拖题');
          assert.equal(app.querySelectorAll('.choice-tile').length, 4);
        }
        // 数一数：把没点过的实物逐一点一遍（会亮序号），再选数字
        if (q.type === 'count') {
          let taps = 0;
          while (app.querySelector('.visual-card .count-token:not(.counted)') && taps < 20) {
            app.querySelector('.visual-card .count-token:not(.counted)').click();
            taps++;
          }
          assert.equal(app.querySelectorAll('.visual-card .count-token.counted').length, q.count, q.id + ' 每个实物都应点亮过');
          assert.equal(Z.getView().countTaps.length, q.count, q.id + ' 点过的数量应记下来');
        }
        if (!Z.getView().solved) env.one('answer-b', { 'data-val': answerOfB(q) }).click();
        assert.equal(Z.getView().solved, true, q.id + ' 作答后应判定正确');
        assert.equal(Z.getState().bSolved[q.id], true, q.id + ' 应记入 bSolved');
        assert.ok(app.querySelector('.success-panel'), q.id + ' 成功面板');
        if (q.type === 'split' && q.form !== 'digit') {
          if (q.container === 'frame') {
            assert.equal(app.querySelectorAll('.visual-card .tf-cell.filled').length, q.total, q.id + ' 十格图答对后共显示 ' + q.total + ' 块，不重复');
          } else {
            assert.equal(app.querySelectorAll('.visual-card .split-token').length, q.total, q.id + ' 两个筐合计应正好 ' + q.total + ' 块，不重复');
            assert.equal(app.querySelectorAll('.visual-card .split-tray').length, 0, q.id + ' 答对后托盘收起，料不重复摆');
          }
        }
        if (q.type === 'split' && q.form === 'digit') {
          assert.ok(app.querySelector('.bond-visual.is-solved'), q.id + ' 答对后图示网格也要亮起');
          assert.equal(app.querySelector('.bond-part.filled').textContent, String(q.answer));
        }
        if (q.type === 'add' || q.type === 'sub') {
          assert.ok(app.querySelector('.calc-row.equation'), q.id + ' 答对后才把完整算式总结出来');
          assert.equal(app.querySelector('.calc-row.equation .eq-blank.filled').textContent, String(q.answer), q.id + ' 算式应填上正确答案');
          assert.equal(app.querySelectorAll('.calc-row.main .calc-countable').length, 0, q.id + ' 答对后图只做回顾，不再当按钮点');
          assert.deepEqual(Array.from(app.querySelectorAll('.calc-row.equation .eq-op')).map((x) => x.textContent), [q.type === 'add' ? '＋' : '−', '＝']);
          if (q.type === 'add') {
            const wasSwapped = !!Z.getView().calcSwapped;
            const first = wasSwapped ? q.b : q.a;
            const second = wasSwapped ? q.a : q.b;
            assert.equal(app.querySelector('.calc-row.equation .row-body').textContent, first + '＋' + second + '＝' + q.answer, q.id + ' 算式顺序要和当前图的位置一致');
            assert.ok(Z.spoken.includes(D.LINES.addSwap), q.id + ' 加法答对后应读出两堆换一换还是一样多');
            assert.equal(app.querySelector('.calc-swap-btn'), null, q.id + ' 答对后展示交换结果，不再需要按钮');
            const note = app.querySelector('.calc-swap-note');
            if (q.a !== q.b) {
              assert.ok(note, q.id + ' 答对后要同时展示交换前后的两种算式');
              assert.equal(note.querySelector('.swap-note-eq').textContent, second + ' ＋ ' + first + ' ＝ ' + q.answer, q.id + ' 交换后的算式只调换两个部分，结果仍是 ' + q.answer);
            } else {
              assert.equal(note, null, q.id + ' 两个部分相同不需要重复写一遍同样的交换式');
            }
          } else {
            assert.equal(app.querySelector('.calc-swap-note'), null, q.id + ' 减法拿走有顺序，不能交换');
          }
        }
        const nextBtn = env.one('b-next');
        assert.ok(nextBtn.textContent.includes(i === 7 ? '完成这一阶' : '下一题'));
        nextBtn.click();
      }
      // 这一阶结束 → 亮灯页
      assert.equal(env.view().name, 'b-done', step.id + ' 完成后应到亮灯页');
      assert.equal(env.view().stepId, step.id);
      assert.equal(env.view().fresh, true, step.id + ' 首次点亮');
      assert.ok(app.querySelector('.big-lamp.on'), step.id + ' 亮灯动画');
      assert.ok(env.text().includes('亮灯啦'));
      assert.equal(L.isStepLit(env.state(), step.id), true);
      assert.ok(env.text().includes(step.skill), step.id + ' 应展示能力标签');
      const idx = D.B_STEPS.findIndex((s) => s.id === step.id);
      const next = D.B_STEPS[idx + 1];
      // 下一阶已解锁
      assert.equal(L.isStepOpen(env.state(), next.id), true, '应解锁 ' + next.id);
      // 首页数据同步：B7 在 B6 亮灯后出现
      if (step.id === 'B4') assert.equal(L.isWorkOpen(env.state()), false);
      if (step.id === 'B6') assert.equal(L.isWorkOpen(env.state()), true);
      if (step.id === 'B4') assert.equal(L.isStepOpen(env.state(), 'B5'), true);
      // 点“下一阶”继续（B6 的下一阶是 B7 → 工单栏）
      env.one('go-bstep', { 'data-step': next.id }).click();
      if (step.id === 'B6') {
        assert.equal(env.view().name, 'work-list', 'B6 亮灯后点下一阶应进入综合工单');
      }
    }
    // 工单栏：6 张工单待做 + 2 个选做拓展
    assert.equal(env.acts('go-work').length, 6);
    assert.equal(env.acts('start-ext').length, 4);
    assert.ok(env.text().includes('综合工单'));
    // 回首页 -> B6 已亮灯、B7 可点、出现 6 张工单
    env.clickAct('nav-home');
    assert.equal(env.view().name, 'home');
    assert.equal(app.querySelectorAll('.wo-card').length, 6);
    assert.ok(env.one('go-bstep', { 'data-step': 'B6' }).classList.contains('is-lit'));
    assert.ok(env.one('go-bstep', { 'data-step': 'B7' }).classList.contains('is-open'));
    assert.equal(env.state().bSolved ? Object.keys(env.state().bSolved).length : 0, 48);
    assert.equal(L.isStepLit(env.state(), 'B6'), true);
    assert.equal(L.isStepLit(env.state(), 'B7'), false, '还没做工单，B7 不应亮');
    // 再练一遍：完成页 fresh=false
    env.one('go-bstep', { 'data-step': 'B1' }).click();
    assert.equal(env.view().queue.length, 8, '已做全的阶整阶重练');
    for (let i = 0; i < 8; i++) {
      const q = D.B_BY_ID.B1.questions.find((x) => x.id === env.view().queue[env.view().idx]);
      env.one('answer-b', { 'data-val': answerOfB(q) }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().fresh, false, '重复练不应再亮灯');
    assert.equal(app.querySelector('.big-lamp.on'), null);
    assert.ok(env.text().includes('又练了一遍'));
    assert.equal(env.acts('go-bstep', { 'data-step': 'B2' }).length, 0, '重复练完不显示下一阶按钮');
    env.acts('nav-home')[0].click();
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('综合工单：家长解锁 → 6 张工单逐张答→动手→入库 → B7 亮灯；拓展 4 项可选做', async () => {
  const env = boot();
  const { D, L, app, Z, doc, win } = env;
  try {
    // 家长页 → 全部解锁
    Z.openParent();
    assert.equal(env.view().name, 'parent');
    const cb = app.querySelector('input[data-act="toggle-openall"]');
    assert.ok(cb);
    cb.click();
    assert.equal(env.state().openAll, true);
    assert.equal(app.querySelector('input[data-act="toggle-openall"]').checked, true);
    env.clickAct('parent-close');
    assert.equal(env.view().name, 'home');
    assert.ok(app.querySelector('.wo-grid'), '全部解锁后首页应出现综合工单');
    assert.ok(env.one('go-bstep', { 'data-step': 'B7' }).classList.contains('is-open'));
    // 从 B7 台阶进入工单栏
    env.one('go-bstep', { 'data-step': 'B7' }).click();
    assert.equal(env.view().name, 'work-list');
    assert.equal(env.acts('go-work').length, 6);

    for (let wi = 0; wi < D.WORK_ORDERS.length; wi++) {
      const wo = D.WORK_ORDERS[wi];
      if (wi > 0) {
        assert.equal(env.view().name, 'work-play', '下一张工单应自动开始');
        assert.equal(env.view().woid, wo.id);
      }
      // 从工单栏点入
      if (wi === 0) env.clickAct('go-work', { 'data-wo': wo.id });
      assert.equal(env.view().name, 'work-play');
      assert.equal(env.view().woid, wo.id);
      assert.equal(env.view().phase, 'task');
      // 依次答完所有小问
      for (let ti = 0; ti < wo.tasks.length; ti++) {
        const task = wo.tasks[ti];
        assert.equal(env.view().ti, ti, wo.id + ' task ' + ti);
        assert.ok(env.text().includes(task.prompt), task.id + ' 题面');
        assert.ok(Z.spoken.includes(task.prompt), task.id + ' 应自动读题');
        assert.equal(env.acts('answer-work').length, task.kind === 'number' ? 4 : task.options.length, task.id + ' 作答区只给 4 张带点点的数字卡或原选项');
        if (task.kind === 'number') {
          const workTiles = env.acts('answer-work');
          assert.ok(workTiles.every((b) => b.classList.contains('choice-tile')));
          assert.ok(workTiles.some((b) => b.getAttribute('data-val') === String(task.answer)), task.id + ' 正确答案应在四张数字卡里');
          for (const b of workTiles) assert.equal(b.querySelectorAll('.choice-pips i:not(.choice-empty)').length, Number(b.getAttribute('data-val')), task.id + ' 数字卡带对应点数');
        }
        assert.ok(app.querySelector('.visual-card.wo-visual'), task.id + ' 应有蓝图');
        // “再数一遍”：每张小问都能在屏幕把料摆出来，拆掉的料要划掉
        const taskHint = env.one('wo-hint');
        assert.ok(taskHint.textContent.includes('再数一遍'), task.id + ' 应有摆料重数入口');
        taskHint.click();
        const hintPanel = app.querySelector('.wo-hint-panel');
        assert.ok(hintPanel, task.id + ' 再数一遍应摆出料');
        const hintTokens = app.querySelectorAll('.wo-hint-panel .wo-hint-token[data-hint-label]');
        assert.ok(hintTokens.length > 0, task.id + ' 摆出的料应有可数序号');
        assert.equal(app.querySelectorAll('.wo-hint-panel .wo-hint-token.is-removed').length, task.id === 'w5-t1' || task.id === 'w1-t1' ? 1 : 0, task.id + ' 已有的料或拆下的料要划掉，不混进要数的部分');
        if (task.id === 'w1-t1') {
          assert.equal(hintTokens.length, 2, 'w1-t1 只数还没送来的两个空位；已经送来的一块划掉');
          await sleep(900);
          assert.equal(app.querySelectorAll('.wo-hint-panel .wo-hint-token.counted').length, 1, '先点亮还差的第一个空位');
          assert.equal(app.querySelector('.wo-hint-panel .wo-hint-token .ct-badge').textContent, '1');
          assert.ok(Z.spoken.includes('一'), '点数的同时应读出数字');
        }
        if (task.id === 'w2-t1') {
          const equalRows = Array.from(app.querySelectorAll('.wo-hint-panel .wo-hint-group')).map((g) => g.querySelectorAll('.wo-hint-token[data-hint-label]').length);
          assert.deepEqual(equalRows, [3, 3], 'w2 再数一遍应直接摆出两张一样多的装配台，每台 3 块，不要求孩子先会除法');
        }
        // 第一张第一问先答错
        if (task.id === 'w1-t1') {
          const wrong = Array.from(app.querySelectorAll('[data-act="answer-work"]')).find((b) => Number(b.getAttribute('data-val')) !== task.answer);
          wrong.click();
          assert.equal(env.view().ok, false);
          assert.equal(env.view().wrong, 1);
          assert.equal(env.state().woDone[wo.id], undefined);
          await sleep(800);
          assert.equal(app.querySelectorAll('.wo-hint-panel .wo-hint-token.counted').length, 1, '答错后应停止旧的自动数数，不再继续往后点');
        }
        env.one('answer-work', { 'data-val': task.answer }).click();
        assert.equal(env.view().ok, true, task.id + ' 答对应通过');
        assert.ok(app.querySelector('.success-panel.compact'), task.id);
        const nextLabel = ti + 1 < wo.tasks.length ? '下一问' : null;
        const nextBtn = env.one('work-next');
        if (nextLabel) assert.ok(nextBtn.textContent.includes(nextLabel));
        nextBtn.click();
      }
      // 进入动手做阶段
      assert.equal(env.view().phase, 'hands', wo.id + ' 应在答题后进入动手');
      const h = wo.hands;
      // 动手阶段同样可以“再听一遍”和“再数一遍”
      assert.equal(env.acts('say-prompt').length, 1, wo.id + ' 动手阶段应能再听一遍');
      assert.equal(env.acts('wo-hint').length, 1, wo.id + ' 动手阶段应能再数一遍');
      env.clickAct('wo-hint');
      assert.ok(app.querySelector('.wo-hint-panel'), wo.id + ' 动手阶段的再数一遍应摆出料');
      let expectHint = 0;
      if (h.kind === 'supply') expectHint = h.total - h.have;
      else if (h.kind === 'share') expectHint = h.tables * h.each;
      else if (h.kind === 'addone') expectHint = 3;
      else if (h.kind === 'remove') expectHint = 1;
      else if (h.kind === 'pair') expectHint = 5;
      else assert.fail('未知的 hands.kind: ' + h.kind);
      const handTokens = app.querySelectorAll('.wo-hint-panel .wo-hint-token[data-hint-label]');
      assert.equal(handTokens.length, expectHint, wo.id + ' 动手提示应摆出可数的 ' + expectHint + ' 块料');
      if (h.kind === 'remove') assert.equal(app.querySelectorAll('.wo-hint-panel .wo-hint-token.is-removed').length, 1, wo.id + ' 拆下的日要划掉');
      if (wo.id === 'w1') {
        await sleep(900);
        assert.equal(app.querySelectorAll('.wo-hint-panel .wo-hint-token.counted').length, 1, '动手提示也逐个数');
        assert.equal(app.querySelector('.wo-hint-panel .wo-hint-token .ct-badge').textContent, '1');
        assert.ok(Z.spoken.includes('一'));
        Z.spoken.length = 0;
        env.clickAct('say-prompt');
        assert.ok(Z.spoken.includes(h.say), '动手阶段再听一遍应重读动手提示');
      }
      if (h.kind === 'supply') {
        // 还差 total-have 块；逐个点木料
        let guard = 0;
        while (env.view().phase === 'hands' && guard++ < 10) {
          const before = app.querySelectorAll('.hole.filled').length;
          const tray = env.acts('wo-supply-token');
          assert.equal(tray.length, h.total - before, wo.id + ' 料盘里应还剩 ' + (h.total - before) + ' 块');
          tray[0].click();
          if (env.view().phase === 'hands') assert.equal(app.querySelectorAll('.hole.filled').length, before + 1, wo.id + ' 每点一块木料应补进一个空位');
        }
        assert.ok(guard <= 10, '补料按钮应可完成工单');
      } else if (h.kind === 'share') {
        const each = h.each, tables = h.tables;
        if (wo.id === 'w2') {
          // 先故意分得不均：台0放4块，台1放2块 → 提示“不一样多”，要能拿回来重分
          for (let t = 0; t < tables; t++) {
            const n = t === 0 ? 4 : 2;
            for (let k = 0; k < n; k++) {
              env.acts('wo-pick')[0].click();
              env.one('wo-table', { 'data-table': t }).click();
            }
          }
          assert.equal(env.view().phase, 'hands', '不均不应入库');
          assert.equal(env.acts('wo-takeback').length, 6, '每块已放的料都应能拿回来');
          assert.equal(app.querySelectorAll('.placed-token').length, 6);
          assert.ok(Z.spoken.includes(D.LINES.notEqual), '应提示两边不一样多');
          assert.equal(app.querySelectorAll('.placed-token').length, 6);
          // 从台0拿回一块（再放回台1）
          env.acts('wo-takeback', { 'data-table': '0' })[0].click();
          assert.equal(app.querySelectorAll('.placed-token').length, 5);
          env.acts('wo-pick')[0].click();
          env.one('wo-table', { 'data-table': '1' }).click();
          assert.equal(env.view().phase, 'done', '拿回重分均匀后应完成');
        } else {
          for (let t = 0; t < tables; t++) {
            for (let k = 0; k < each; k++) {
              env.acts('wo-pick')[0].click();
              env.one('wo-table', { 'data-table': t }).click();
            }
          }
          assert.equal(env.view().phase, 'done', wo.id + ' 分匀后应完成');
        }
      } else if (h.kind === 'addone') {
        assert.ok(env.text().includes('从'));
        env.one('wo-addone').click();
      } else if (h.kind === 'remove') {
        assert.ok(env.text().includes('明'));
        env.one('wo-remove', { 'data-part': '日' }).click();
      } else if (h.kind === 'pair') {
        assert.equal(app.querySelectorAll('.pair-wrap [data-pair-item]').length, 5, '3+2 五个部件');
        assert.equal(app.querySelectorAll('.pair-extra').length, 0, '还没配完，不应替孩子指出多出来的块');
        assert.equal(app.querySelector('[data-act="wo-extra"]'), null, '还没配完，不应能直接点“多余块”');
        assert.equal(app.querySelector('.pair-progress').textContent, '已配成 0 / 2 对');
        // 同边点选：选一块、改选另一块、再点自己取消
        env.one('pair-pick', { 'data-side': 'left', 'data-idx': '2' }).click();
        assert.deepEqual(JSON.parse(JSON.stringify(env.view().hand.sel)), { side: 'left', idx: 2 });
        assert.ok(Z.spoken.includes(D.LINES.pairPicked), '选好一块后要读出来，不能只靠屏幕文字');
        env.one('pair-pick', { 'data-side': 'left', 'data-idx': '0' }).click();
        assert.deepEqual(JSON.parse(JSON.stringify(env.view().hand.sel)), { side: 'left', idx: 0 });
        env.one('pair-pick', { 'data-side': 'left', 'data-idx': '0' }).click();
        assert.equal(env.view().hand.sel, null, '再点自己应取消选择');
        assert.ok(Z.spoken.includes(D.LINES.pairCanceled), '取消选择也应读出来');
        // 第一对：先点品的一块，再点明的一块
        env.one('pair-pick', { 'data-side': 'left', 'data-idx': '0' }).click();
        assert.deepEqual(JSON.parse(JSON.stringify(env.view().hand.sel)), { side: 'left', idx: 0 });
        env.one('pair-pick', { 'data-side': 'right', 'data-idx': '0' }).click();
        assert.deepEqual(JSON.parse(JSON.stringify(env.view().hand.pairs)), [{ l: 0, r: 0 }]);
        assert.equal(env.view().hand.sel, null);
        assert.equal(env.view().phase, 'hands');
        assert.equal(app.querySelector('.pair-progress').textContent, '已配成 1 / 2 对');
        assert.ok(Z.spoken.includes(D.LINES.pairOneDone), '配成第一对后应读中间反馈');
        assert.equal(Z.spoken.includes(D.LINES.pairReady), false, '只配了一对时不应提前读完成提示');
        const beforeReplay = Z.spoken.length;
        env.acts('say-prompt')[0].click();
        assert.deepEqual(Array.from(Z.spoken.slice(beforeReplay)), [D.LINES.pairOneDone], '重听应反映当前配对进度');
        assert.equal(app.querySelectorAll('.pair-extra').length, 0, '只配了一对时还不该显示多余块');
        assert.equal(env.acts('pair-pick').length, 3, '已配好的两块不能再选，剩 3 块可选');
        const pairedBtns = app.querySelectorAll('.pair-choice.is-paired');
        assert.equal(pairedBtns.length, 2, '已配好的两块应标记为已配对');
        assert.ok(Array.from(pairedBtns).every((b) => b.disabled && !b.getAttribute('data-act')), '已配对的按钮应禁用且不可再触发配对');
        // 第二对：这次先点明的一块，再点品的一块也成立
        env.one('pair-pick', { 'data-side': 'right', 'data-idx': '1' }).click();
        env.one('pair-pick', { 'data-side': 'left', 'data-idx': '1' }).click();
        assert.deepEqual(JSON.parse(JSON.stringify(env.view().hand.pairs)), [{ l: 0, r: 0 }, { l: 1, r: 1 }]);
        assert.equal(env.view().phase, 'hands', '配完只是准备好，还要孩子自己找多出来的一块，才算完成');
        assert.equal(app.querySelector('.pair-progress').textContent, '已配成 2 / 2 对');
        assert.ok(Z.spoken.includes(D.LINES.pairReady), '配对完成应读“都配好啦…”');
        assert.equal(env.acts('pair-pick').length, 0);
        const extraBtn = env.one('wo-extra');
        assert.equal(extraBtn.getAttribute('data-side'), 'left');
        assert.equal(extraBtn.getAttribute('data-idx'), '2', '多出来的是品剩下的一块口');
        assert.equal(extraBtn.textContent, '口');
        assert.ok(extraBtn.classList.contains('pair-extra'));
        env.one('wo-extra').click();
      } else {
        assert.fail('未知的 hands.kind: ' + h.kind);
      }
      // 入库页
      assert.equal(env.view().phase, 'done', wo.id + ' 应完成');
      assert.equal(env.state().woDone[wo.id], true, wo.id + ' 应记入 woDone');
      assert.ok(env.text().includes('成品入库'), wo.id + ' 成品入库印章');
      assert.ok(env.text().includes(wo.name + ' · ' + wo.product + ' 完成！'), wo.id + ' 完成标题');
      const expectChars = { w1: ['森'], w2: ['晶', '晶'], w3: ['林', '林'], w4: ['众'], w5: ['月'], w6: ['品', '明'] }[wo.id];
      assert.deepEqual(Array.from(app.querySelectorAll('.done-char')).map((e) => e.textContent), expectChars, wo.id + ' 成品展示');
      assert.equal(env.state().b7JustLit, undefined, '内部字段不应写到存档根');
      if (wi < D.WORK_ORDERS.length - 1) {
        assert.equal(env.view().b7JustLit, false, wo.id + ' 未全部完成时 B7 不应亮');
        assert.equal(app.querySelector('.done-b7'), null);
        const doneNext = env.one('wo-done-next');
        assert.ok(doneNext.textContent.includes('下一张工单'));
        doneNext.click();
      } else {
        assert.equal(env.view().b7JustLit, true, '最后一张入库时 B7 应刚亮灯');
        assert.ok(app.querySelector('.done-b7'), '应展示 B7 亮灯提示');
        assert.ok(app.querySelector('.done-all'), '应展示 6 张全部完成');
        assert.equal(L.isStepLit(env.state(), 'B7'), true, 'B7 应已亮灯');
        assert.equal(env.acts('wo-done-next').length, 0, '没有下一张工单了');
        env.one('wo-done-list').click();
        assert.equal(env.view().name, 'work-list');
        assert.equal(app.querySelectorAll('.wo-big.is-done').length, 6);
        assert.ok(app.querySelectorAll('.wo-big.is-done .wo-stamp').length === 6);
      }
    }

    // 回首页：B7 亮灯、6 张工单已盖章
    env.clickAct('nav-home');
    assert.ok(env.one('go-bstep', { 'data-step': 'B7' }).classList.contains('is-lit'), '首页 B7 应亮灯');
    assert.equal(app.querySelectorAll('.wo-card.is-done').length, 6);
    assert.ok(app.querySelector('.home-foot').textContent.includes('6 / 6'), '首页底部应显示 6 / 6 已点亮');

    // ---------- 选做拓展：从工单栏点入 ----------
    env.one('go-bstep', { 'data-step': 'B7' }).click();
    assert.equal(env.view().name, 'work-list');
    for (const ext of D.EXTS.filter((e) => e.kind !== 'twins' && e.kind !== 'share')) {
      env.clickAct('start-ext', { 'data-ext': ext.id });
      assert.equal(env.view().name, 'b-play');
      assert.equal(env.view().extId, ext.id);
      assert.equal(env.view().extFrom, 'work-list');
      assert.equal(env.view().stepId, null);
      assert.equal(env.view().queue.length, ext.questions.length);
      for (const q of ext.questions) {
        assert.equal(Z.getView().queue[Z.getView().idx], q.id, q.id + ' 拓展顺序');
        assert.ok(env.text().includes(q.prompt), q.id + ' 题面');
        assert.ok(Z.spoken.includes(q.prompt), q.id + ' 应读题');
        // 拓展题目的视觉元素
        if (q.type === 'moreless' || (q.type === 'compare')) assert.ok(app.querySelector('.cmp-cols'), q.id);
        else if (q.type === 'add' || q.type === 'sub') assert.ok(app.querySelector('.calc-card.lead-digit'), q.id);
        else if (q.type === 'split') assert.ok(app.querySelector('.bond-whole'), q.id);
        assert.equal(app.querySelectorAll('.hint-btn').length, 1, q.id + ' 拓展题也有再听一遍');
        const extHint = env.one('b-hint');
        if (ext.id === 'ext-moreless') {
          assert.ok(extHint.textContent.includes('配一配，找多几块'), q.id + ' 选做比较题也有一一配对的图示帮手');
          if (q.id === 'ext-ml-1') {
            extHint.click();
            assert.ok(app.querySelector('.compare-wrap.is-answered'), '配一配后应把两边一一对齐');
            assert.equal(app.querySelectorAll('.compare-wrap .cmp-item.extra').length, 1, '配完剩下的 1 块就是多出来的答案');
          }
        } else {
          assert.ok(extHint.textContent.includes('再数一遍'), q.id + ' 选做凑十题不靠背口诀，可以数点子');
          if (q.id === 'ext-ten-1') {
            assert.equal(app.querySelectorAll('.calc-row.main .calc-countable').length, 10, '8 加 2 要把两堆共 10 个点子都摆出来');
            extHint.click();
            await sleep(900);
            assert.equal(app.querySelectorAll('.calc-row.main .calc-countable.counted').length, 1, '选做凑十也逐颗点数');
            assert.equal(app.querySelector('.calc-row.main .calc-countable .ct-badge').textContent, '1');
          }
        }
        env.one('answer-b', { 'data-val': answerOfB(q) }).click();
        assert.equal(Z.getView().solved, true, q.id + ' 应判对');
        assert.equal(env.state().extSolved[q.id], true, q.id + ' 应记入 extSolved');
        env.one('b-next').click();
      }
      assert.equal(env.view().name, 'b-done', ext.id + ' 完成后应到完成页');
      assert.equal(env.view().extId, ext.id);
      assert.equal(env.view().extFrom, 'work-list', '从工单栏进入的选做，完成页仍应回工单栏');
      assert.equal(env.view().fresh, true, ext.id + ' 首次完成');
      assert.ok(env.text().includes('选做小挑战'), ext.id + ' 完成页标注选做');
      assert.ok(env.text().includes('挑战完成'), ext.id + ' 用挑战完成文案');
      assert.equal(env.text().includes('亮灯啦'), false, ext.id + ' 选做不说亮灯');
      assert.equal(app.querySelector('.big-lamp'), null, ext.id + ' 选做不用必做大灯');
      assert.ok(app.querySelector('.ext-done-icon'), ext.id + ' 选做使用自己的挑战图标');
      assert.equal(app.querySelectorAll('.success-actions [data-act="start-ext"]').length, 1, ext.id + ' 完成页有且只有一个再练一遍');
      assert.equal(env.one('start-ext', { 'data-ext': ext.id }).textContent.trim(), '再练一遍');
      assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-worklist', ext.id + ' 工单栏来源的完成页顶栏返回也回工单栏');
      assert.equal(env.state().bSolved && Object.keys(env.state().bSolved).length, 0, '做拓展不应写入必做题');
      assert.equal(L.isStepLit(env.state(), 'B7'), true);
      env.one('b-done-worklist').click();
      assert.equal(env.view().name, 'work-list');
    }
    // 第三张选做卡：双胞胎算式找朋友（从工单栏进入）
    const twins = D.EXT_BY_ID['ext-twins'];
    Z.spoken.length = 0;
    env.clickAct('start-ext', { 'data-ext': 'ext-twins' });
    assert.equal(env.view().name, 'twins');
    assert.equal(env.view().extId, 'ext-twins');
    assert.equal(env.view().extFrom, 'work-list');
    assert.ok(Z.spoken.includes(twins.intro), '进入双胞胎游戏要读玩法');
    assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-worklist');
    let twinGuard = 0;
    while (!env.view().done && twinGuard++ < 8) {
      const id = env.view().left.find((x) => env.view().matched.indexOf(x) < 0);
      env.one('twin-pick', { 'data-id': id, 'data-side': 'left' }).click();
      env.one('twin-pick', { 'data-id': id, 'data-side': 'right' }).click();
    }
    assert.equal(twinGuard, 4);
    assert.equal(env.view().done, true);
    assert.equal(env.view().matched.length, 4);
    for (const q of twins.questions) assert.equal(env.state().extSolved[q.id], true, q.id + ' 应记入选做进度');
    assert.equal(env.state().bSolved && Object.keys(env.state().bSolved).length, 0, '双胞胎游戏不写必做题');
    assert.ok(app.querySelector('.twins-result .twins-summary'));
    assert.equal(app.querySelectorAll('.twin-summary-item').length, 4);
    env.one('twins-finish').click();
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extId, 'ext-twins');
    assert.equal(env.view().extFrom, 'work-list');
    assert.equal(env.view().fresh, true);
    assert.ok(env.text().includes('选做小挑战'));
    assert.equal(app.querySelector('.big-lamp'), null);
    assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-worklist');
    env.one('b-done-worklist').click();
    assert.equal(env.view().name, 'work-list');
    // 第四张选做卡：一样多小工坊 · 平均分（从工单栏进入）
    const share = D.EXT_BY_ID['ext-share'];
    Z.spoken.length = 0;
    env.clickAct('start-ext', { 'data-ext': 'ext-share' });
    assert.equal(env.view().name, 'share');
    assert.equal(env.view().extId, 'ext-share');
    assert.equal(env.view().extFrom, 'work-list');
    assert.equal(env.view().queue.length, 4);
    assert.ok(Z.spoken.includes(share.intro) && Z.spoken.includes(share.questions[0].prompt), '进入平均分工坊要读玩法与第一炉要求');
    assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-worklist');
    for (let ri = 0; ri < share.questions.length; ri++) {
      const q = share.questions[ri];
      assert.equal(env.view().idx, ri);
      for (let n = 0; n < q.total; n++) env.one('share-to', { 'data-basket': String(n % q.baskets) }).click();
      assert.equal(env.view().roundSolved, true, q.id + ' 平均分完自动通过');
      assert.equal(env.state().extSolved[q.id], true, q.id + ' 记入选做进度');
      assert.ok(app.querySelector('.share-result'));
      env.one('share-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extId, 'ext-share');
    assert.equal(env.view().extFrom, 'work-list');
    assert.equal(env.view().fresh, true);
    assert.equal(env.state().bSolved && Object.keys(env.state().bSolved).length, 0, '平均分游戏不写必做题');
    assert.equal(app.querySelector('.big-lamp'), null);
    assert.ok(env.text().includes('选做小挑战'));
    assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-worklist');
    env.one('b-done-worklist').click();
    assert.equal(env.view().name, 'work-list');
    assert.equal(app.querySelectorAll('.ext-card.is-done').length, 4, '四张选做卡都应显示已完成');
    // 重做拓展：fresh=false
    env.one('start-ext', { 'data-ext': 'ext-ten' }).click();
    assert.equal(env.view().extFrom, 'work-list');
    for (const q of D.EXT_BY_ID['ext-ten'].questions) {
      env.one('answer-b', { 'data-val': q.answer }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extId, 'ext-ten');
    assert.equal(env.view().extFrom, 'work-list');
    assert.equal(env.view().fresh, false);
    assert.equal(app.querySelector('.big-lamp'), null, '选做重练也不用必做大灯');
    assert.ok(env.text().includes('又练了一遍，真棒！'));
    // 工单栏来源的选做完成页：Esc 回工单栏
    assert.equal(app.querySelector('.topbar .tb-btn.back').getAttribute('data-act'), 'nav-worklist');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'work-list', '选做完成页 Esc 应回工单栏');
    // 再完成一次，点完成页的“再练一遍”：保留工单栏来源，Esc 回工单栏
    env.one('start-ext', { 'data-ext': 'ext-ten' }).click();
    for (const q of D.EXT_BY_ID['ext-ten'].questions) {
      env.one('answer-b', { 'data-val': q.answer }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().extFrom, 'work-list');
    const retryExt = env.one('start-ext', { 'data-ext': 'ext-ten' });
    assert.equal(retryExt.textContent.trim(), '再练一遍');
    retryExt.click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().extId, 'ext-ten');
    assert.equal(env.view().extFrom, 'work-list', '完成页“再练一遍”应保留工单栏来源');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(env.view().name, 'work-list');
    // 完成页顶栏返回按钮也应回工单栏
    env.one('start-ext', { 'data-ext': 'ext-ten' }).click();
    for (const q of D.EXT_BY_ID['ext-ten'].questions) {
      env.one('answer-b', { 'data-val': q.answer }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    app.querySelector('.topbar .tb-btn.back').click();
    assert.equal(env.view().name, 'work-list', '选做完成页顶栏返回应回工单栏');
    // 回首页
    env.clickAct('nav-home');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('家长页：进度、全部解锁开关、语音设置、重置；进度写入 localStorage 并能恢复', async () => {
  const env = boot();
  const { D, L, app, win, Z } = env;
  try {
    // 先做一道 A 题和 B1 第一题，留下进度
    env.clickAct('go-agroup', { 'data-gid': 'A1' });
    const aq = D.A_QUESTIONS.find((q) => q.group === 'A1');
    env.clickAct('open-char', { 'data-ch': aq.ch });
    env.clickAct('start-a', { 'data-ch': aq.ch, 'data-kind': aq.kind });
    env.one('answer-a', { 'data-val': aq.answer }).click();
    env.clickAct('a-back-group');
    env.clickAct('nav-home');
    env.one('go-bstep', { 'data-step': 'B1' }).click();
    env.one('answer-b', { 'data-val': D.B_BY_ID.B1.questions[0].count }).click();
    env.clickAct('nav-home');
    assert.equal(Object.keys(env.state().aSolved).length, 1);
    assert.equal(Object.keys(env.state().bSolved).length, 1);

    Z.openParent();
    assert.equal(env.view().name, 'parent');
    const txt = env.text();
    assert.ok(txt.includes('A 线字料：练过 1 / 24 个字，做对过 1 / 86 道题'));
    assert.ok(txt.includes('综合工单：0 / 6 张'));
    assert.ok(txt.includes('B1') && txt.includes('B2'));
    // 内置语音统计（测试里没注入音频 → 0 条；真机见 VOICE_COUNT）
    assert.ok(txt.includes('内置语音：0 条预录'));
    const table = Array.from(app.querySelectorAll('.p-table tr')).map((tr) => tr.textContent.replace(/\s+/g, ' ').trim());
    assert.equal(table.length, 7);
    assert.ok(table[0].includes('1 / 8'), 'B1 显示 1/8: ' + table[0]);
    // 语音：切系统 → 切回内置；试听
    Z.spoken.length = 0;
    env.clickAct('voice-mode', { 'data-val': 'sys' });
    assert.equal(env.state().voice, 'sys');
    assert.ok(env.text().includes('系统语音：'));
    assert.ok(app.querySelector('.vbtn.on').getAttribute('data-val') === 'sys');
    env.clickAct('voice-mode', { 'data-val': 'pack' });
    assert.equal(env.state().voice, 'pack');
    assert.ok(app.querySelector('.vbtn.on').getAttribute('data-val') === 'pack');
    Z.spoken.length = 0;
    env.clickAct('voice-test');
    assert.equal(Z.spoken[0], D.LINES.voiceTest);
    // 全部解锁开关：开 → 再关
    app.querySelector('input[data-act="toggle-openall"]').click();
    assert.equal(env.state().openAll, true);
    assert.ok(env.toastEl.textContent.includes('全部解锁'));
    assert.equal(app.querySelector('input[data-act="toggle-openall"]').checked, true);
    assert.ok(env.text().includes('B1 基础数数') || env.text().includes('B1'));
    app.querySelector('input[data-act="toggle-openall"]').click();
    assert.equal(env.state().openAll, false);
    assert.ok(env.toastEl.textContent.includes('恢复按进度'));
    // 重置：先取消，再确认
    env.clickAct('reset-ask');
    assert.ok(env.text().includes('确定要清空所有进度吗'));
    env.clickAct('reset-no');
    assert.ok(!env.text().includes('确定要清空所有进度吗'));
    assert.equal(Object.keys(env.state().aSolved).length, 1, '取消后进度还在');
    env.clickAct('reset-ask');
    env.clickAct('reset-yes');
    assert.equal(env.view().name, 'parent');
    assert.equal(Object.keys(env.state().aSolved).length, 0);
    assert.equal(Object.keys(env.state().bSolved).length, 0);
    assert.ok(env.toastEl.textContent.includes('进度已清空'));
    assert.equal(env.state().voice, 'pack', '重置保留语音设置');
    assert.ok(env.text().includes('A 线字料：练过 0 / 24 个字，做对过 0 / 86 道题'));
    // 保存到 localStorage
    const raw = win.localStorage.getItem('zszp.v0.1');
    assert.ok(raw, '应有存档');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.voice, 'pack');
    assert.deepEqual(parsed.aSolved, {});
    // 重新打开（同一份存档）：设置与进度恢复
    env.clickAct('voice-test'); // 无副作用
    env.clickAct('parent-close');
    // 用当前存档重新 boot 一个窗口
    const env2 = boot(raw);
    try {
      assert.equal(env2.state().voice, 'pack');
      assert.equal(env2.state().mute, false);
      assert.equal(Object.keys(env2.state().aSolved).length, 0);
      // 再存一点进度：答一道 B1 然后刷新恢复
      env2.one('go-bstep', { 'data-step': 'B1' }).click();
      env2.one('answer-b', { 'data-val': D.B_BY_ID.B1.questions[0].count }).click();
      const raw2 = env2.win.localStorage.getItem('zszp.v0.1');
      env2.close();
      const env3 = boot(raw2);
      try {
        assert.equal(Object.keys(env3.state().bSolved).length, 1, '刷新后 B 线进度应恢复');
        env3.one('go-bstep', { 'data-step': 'B1' }).click();
        assert.equal(env3.view().queue.length, 7, '已做过的题不再出现，剩 7 题');
        assert.notEqual(env3.view().queue[0], D.B_BY_ID.B1.questions[0].id);
        // A 题练过 0 个，不显示工单
        env3.clickAct('nav-home');
        assert.equal(env3.app.querySelector('.wo-grid'), null);
      } finally { env3.close(); }
    } finally { env2.close(); }
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('B5、B6 可穿插：B4 亮后两阶同时解锁；先做 B6 仍不出工单，补做 B5 后才解锁 B7 与工单', async () => {
  const env = boot();
  const { D, L, app, Z } = env;
  try {
    for (const id of ['B1', 'B2', 'B3', 'B4']) {
      for (const q of D.B_BY_ID[id].questions) L.markB(env.state(), q.id);
    }
    Z.goHome();
    assert.equal(L.isStepOpen(env.state(), 'B5'), true);
    assert.equal(L.isStepOpen(env.state(), 'B6'), true);
    assert.equal(L.isStepOpen(env.state(), 'B7'), false);
    assert.equal(L.isWorkOpen(env.state()), false);
    assert.equal(app.querySelector('.wo-grid'), null, 'B4 亮后还不应有工单');
    env.one('go-bstep', { 'data-step': 'B6' }).click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().stepId, 'B6');
    for (let i = 0; i < 8; i++) {
      const q = D.B_BY_ID.B6.questions.find((x) => x.id === env.view().queue[env.view().idx]);
      env.one('answer-b', { 'data-val': answerOfB(q) }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().stepId, 'B6');
    assert.equal(env.view().fresh, true);
    assert.equal(L.isStepLit(env.state(), 'B6'), true);
    assert.equal(L.isStepLit(env.state(), 'B5'), false);
    assert.equal(L.isWorkOpen(env.state()), false, '只做 B6 不应出工单');
    env.clickAct('nav-home');
    assert.equal(app.querySelector('.wo-grid'), null, '只做完 B6 首页不出现工单');
    env.one('go-bstep', { 'data-step': 'B5' }).click();
    assert.equal(env.view().name, 'b-play');
    assert.equal(env.view().stepId, 'B5');
    for (let i = 0; i < 8; i++) {
      const q = D.B_BY_ID.B5.questions.find((x) => x.id === env.view().queue[env.view().idx]);
      env.one('answer-b', { 'data-val': answerOfB(q) }).click();
      env.one('b-next').click();
    }
    assert.equal(env.view().name, 'b-done');
    assert.equal(env.view().stepId, 'B5');
    assert.equal(env.view().fresh, true);
    assert.equal(L.isWorkOpen(env.state()), true, '两阶都亮灯后才出工单');
    assert.equal(env.acts('go-bstep', { 'data-step': 'B7' }).length, 1, '两阶都亮后才显示 B7 下一阶');
    env.clickAct('go-bstep', { 'data-step': 'B7' });
    assert.equal(env.view().name, 'work-list');
    assert.equal(env.acts('go-work').length, 6);
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('语音：没有中文系统声音时回退内置；有中文声音才调用 speechSynthesis；停止后不再迟到朗读', async () => {
  // 1) 没有中文声音：即使选了“系统语音”，也不调用系统 TTS，改用内置录音
  const sp1 = { voices: [], spoken: [], cancels: 0 };
  const au1 = { created: [], played: [] };
  const env1 = boot(null, {
    silent: false, speech: sp1, audio: au1,
    audioMap: (D) => ({ [D.LINES.voiceTest]: 'data:audio/mpeg;base64,AA' })
  });
  try {
    env1.Z.openParent();
    env1.clickAct('voice-mode', { 'data-val': 'sys' });
    assert.equal(env1.state().voice, 'sys');
    assert.ok(env1.text().includes('没有找到中文声音，会自动改用内置语音'), '无中文声音时设置页要说明会回退');
    await sleep(120);
    assert.equal(sp1.spoken.length, 0, '没有中文声音不应拿英文/默认声音硬读');
    assert.equal(au1.played.length, 1, '应改用内置录音');
    assert.ok(env1.text().includes('会自动改用内置语音'));
    assert.deepEqual(env1.errors, []);
  } finally { env1.close(); }

  // 2) 有中文声音：选择系统语音后确实调用 speechSynthesis；stop() 清除尚未发出的 60ms 排队
  const sp2 = { voices: [{ name: 'Microsoft Xiaoxiao Online', lang: 'zh-CN', voiceURI: 'x' }], spoken: [], cancels: 0, hold: true };
  const env2 = boot(null, { silent: false, speech: sp2 });
  try {
    env2.Z.openParent();
    env2.clickAct('voice-mode', { 'data-val': 'sys' });
    await sleep(120);
    assert.ok(sp2.spoken.includes(env2.D.LINES.voiceTest), '有中文声音应调用 speechSynthesis');
    sp2.spoken.length = 0;
    // 上一句被 cancel 后，浏览器可能在 30ms 后补发旧句的 onerror；新一句在 60ms 后排队开口
    env2.clickAct('voice-test');
    await sleep(120);
    assert.ok(sp2.spoken.includes(env2.D.LINES.voiceTest), '旧朗读迟到的 onerror 不应清掉紧接着的新朗读');
    assert.ok(sp2.cancels >= 2, '换一句前应 cancel 旧朗读');
    // 把尚未开口的排队朗读停掉，之后不应再迟到开口
    sp2.spoken.length = 0;
    env2.clickAct('voice-test');
    env2.Z.goHome();
    env2.clickAct('mute');
    await sleep(150);
    assert.equal(sp2.spoken.length, 0, 'stop()/静音后不应再迟到朗读');
    assert.equal(env2.state().mute, true);
    assert.deepEqual(env2.errors, []);
  } finally { env2.close(); }
});

test('离线产物：web/index.html 单文件、内嵌 339 条语音、无外链、无未替换占位符', () => {
  const htmlPath = path.join(ROOT, 'web', 'index.html');
  assert.ok(fs.existsSync(htmlPath), '先运行 node tools/build.mjs');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const size = fs.statSync(htmlPath).size;
  // 至少 4MB（339 条语音内嵌）；单文件
  assert.ok(size > 4 * 1024 * 1024, '单文件应内嵌语音，当前 ' + size);
  for (const marker of ['<!--STYLE-->', '<!--DATA-->', '<!--LOGIC-->', '<!--AUDIO-->', '<!--APP-->']) {
    assert.ok(!html.includes(marker), '残留占位符 ' + marker);
  }
  assert.ok(html.includes('<title>识字装配厂</title>'));
  assert.ok(/<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+">/.test(html), '应有内嵌 SVG favicon，避免请求 /favicon.ico 404');
  const icoPath = path.join(ROOT, 'web', 'favicon.ico');
  assert.ok(fs.existsSync(icoPath), '本地预览应有 web/favicon.ico，直接访问 /favicon.ico 不再 404');
  const icoBytes = fs.readFileSync(icoPath);
  assert.deepEqual([...icoBytes.subarray(0, 4)], [0, 0, 1, 0], 'favicon.ico 应为 ICO 格式');
  assert.ok(icoBytes.length > 2000, 'favicon.ico 尺寸异常');
  assert.ok(html.includes('window.ZSZP_DATA'));
  assert.ok(html.includes('window.ZSZP_LOGIC'));
  assert.ok(html.includes('window.ZSZP_AUDIO'));
  assert.ok(html.includes('id="app"'));
  assert.ok(html.includes('id="toast"'));
  // 运行时不需要任何外链：不允许 script/link/img 外链、@import、url(http
  const externalRefs = html.match(/<(?:script|link|img|audio|source|iframe)[^>]+(?:src|href)\s*=\s*["'](?!data:)[^"']+["']/gi) || [];
  assert.deepEqual(externalRefs, [], '发现外链资源');
  assert.ok(!/@import\s+url\(\s*["']?https?:/i.test(html), 'CSS 不应 @import 外网');
  assert.ok(!/url\(\s*["']?https?:\/\//i.test(html), 'CSS 不应引用外网 url()');
  // 音频清单：339 条，每条有对应 mp3 且大小正常
  const audioDir = path.join(ROOT, 'web', 'audio');
  const index = JSON.parse(fs.readFileSync(path.join(audioDir, 'index.json'), 'utf8'));
  assert.equal(Object.keys(index).length, VOICE_COUNT);
  const env = boot();
  let texts;
  try { texts = env.D.collectVoiceTexts(); } finally { env.close(); }
  for (const t of texts) {
    assert.ok(index[t], '缺少语音: ' + t);
    const f = path.join(audioDir, index[t]);
    assert.ok(fs.existsSync(f), '音频文件不存在: ' + index[t]);
    const st = fs.statSync(f);
    assert.ok(st.size > 600, '音频过小: ' + index[t] + ' ' + st.size);
  }
  // 每条语音都真正内嵌进了 HTML（以 data URI 出现）
  const audioMapMatch = html.match(/window\.ZSZP_AUDIO\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  assert.ok(audioMapMatch, '找不到内嵌的 ZSZP_AUDIO');
  const audioMap = JSON.parse(audioMapMatch[1]);
  assert.equal(Object.keys(audioMap).length, VOICE_COUNT);
  for (const t of texts) assert.ok(audioMap[t] && audioMap[t].startsWith('data:audio/mpeg;base64,'), '未内嵌语音: ' + t);
  // 真正的 mp3 头（ID3 或帧同步 0xFF Ex/Ex）抽检若干条
  for (const t of texts.filter((_, i) => i % 23 === 0)) {
    const b = Buffer.from(audioMap[t].split(',')[1], 'base64');
    assert.ok(b.length > 600);
    assert.ok(b[0] === 0x49 || b[0] === 0xff, '不像 mp3 数据: ' + t + ' first=' + b[0]);
  }
});

test('存档容错：坏档先备份再开新档；备份失败不覆盖原档；写失败有家长提示', () => {
  const rawBad = '{坏掉的存档';
  // 1) 坏档：原样备份，本次从新档开始；第一次保存成功后才替换主存档
  const env = boot(rawBad);
  try {
    const { win, Z, L } = env;
    const KEY = L.STORAGE_KEY;
    assert.equal(win.localStorage.getItem(KEY), rawBad, '初始化时不应先覆盖坏档');
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBad, '坏档应另存一份原文备份');
    assert.deepEqual(Object.keys(env.state().aSolved), []);
    Z.openParent();
    assert.ok(env.text().includes('原存档格式异常，已把原内容另存到备份；当前页面上的进度先保留，下一次保存会写回这台设备。'));
    assert.ok(env.app.querySelector('.p-storage.is-warn'), '存档有异常时家长页应高亮提示');
    env.clickAct('parent-close');
    env.clickAct('mute');
    assert.equal(JSON.parse(win.localStorage.getItem(KEY)).mute, true, '新档应能正常保存');
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBad, '备份不应被新档覆盖');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }

  // 2) 坏档且备份写不进去：保留原档不再写，避免把唯一原文覆盖掉
  let backupBlocked = true;
  const env2 = boot(rawBad, {
    beforeApp(win) {
      const proto = win.Storage.prototype;
      const orig = proto.setItem;
      proto.setItem = function (k, v) {
        if (k === win.ZSZP_LOGIC.BACKUP_KEY && backupBlocked) throw new Error('QuotaExceededError');
        return orig.call(this, k, v);
      };
      win.__allowBackup = function () { backupBlocked = false; };
    }
  });
  try {
    const { win, Z, L } = env2;
    assert.equal(win.localStorage.getItem(L.STORAGE_KEY), rawBad, '备份失败时原档必须原样保留');
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), null);
    Z.openParent();
    assert.ok(env2.text().includes('原存档格式异常且备份失败。为避免丢失，暂不写入新进度'));
    env2.clickAct('parent-close');
    env2.clickAct('mute');
    assert.equal(env2.state().mute, true, '仍可继续玩');
    assert.ok(env2.toastEl.textContent.includes('未保存'), '要明确告诉家长这次没保存');
    assert.equal(win.localStorage.getItem(L.STORAGE_KEY), rawBad, '备份失败时绝不能覆盖原档');
    // 存储空间恢复后不刷新页面也能再试：先补上备份，再把当前进度写进主档
    win.__allowBackup();
    env2.clickAct('mute');
    assert.equal(JSON.parse(win.localStorage.getItem(L.STORAGE_KEY)).mute, false, '备份恢复后应把当前状态写进主档');
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBad, '恢复写入时仍应保留坏档原文备份');
    env2.Z.openParent();
    assert.ok(!env2.app.querySelector('.p-storage.is-warn'), '恢复写入后家长页不应继续高亮异常');
    assert.ok(env2.text().includes('存档正常'));
    assert.deepEqual(env2.errors, []);
  } finally { env2.close(); }

  // 3) 正常开局但之后写失败（空间满/无痕等）：游戏不崩，家长页显示“没写进设备”
  const env3 = boot(null, {
    beforeApp(win) {
      const proto = win.Storage.prototype;
      const orig = proto.setItem;
      proto.setItem = function (k, v) {
        if (k === win.ZSZP_LOGIC.STORAGE_KEY) throw new Error('QuotaExceededError');
        return orig.call(this, k, v);
      };
    }
  });
  try {
    env3.clickAct('mute');
    assert.equal(env3.state().mute, true);
    assert.ok(env3.toastEl.textContent.includes('本次进度未保存'), '写失败要弹提示');
    assert.equal(env3.win.localStorage.getItem(env3.L.STORAGE_KEY), null);
    env3.Z.openParent();
    assert.ok(env3.text().includes('刚才的进度没有写进这台设备'));
    assert.ok(env3.app.querySelector('.p-storage.is-warn'));
    assert.deepEqual(env3.errors, []);
  } finally { env3.close(); }

  // 4) 页面开着时，别的页面/插件把主档写坏：先备份这次读到的坏档，不抹掉当前进度，下一次保存再修复主档
  const env4 = boot();
  try {
    const { win, Z, L } = env4;
    env4.clickAct('mute');
    const rawBadLater = '{"v":1,"aSolved":';
    win.localStorage.setItem(L.STORAGE_KEY, rawBadLater);
    win.dispatchEvent(new win.StorageEvent('storage', { key: L.STORAGE_KEY, newValue: rawBadLater }));
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBadLater, '运行中读到的坏档也必须先备份');
    assert.equal(env4.state().mute, true, '当前页面已加载的进度不应被坏档抹掉');
    assert.ok(env4.toastEl.textContent.includes('存档格式异常'), '坏档同步要说明格式异常，而不是假装正常同步');
    assert.ok(!env4.toastEl.textContent.includes('另一个页面更新了进度'), '坏档不能用普通同步成功的提示');
    Z.openParent();
    assert.ok(env4.text().includes('原存档格式异常，已把原内容另存到备份'));
    assert.ok(env4.app.querySelector('.p-storage.is-warn'));
    env4.clickAct('parent-close');
    env4.clickAct('mute');
    assert.equal(JSON.parse(win.localStorage.getItem(L.STORAGE_KEY)).mute, false, '下一次保存应修复主档');
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBadLater, '修复时备份保持不变');
    Z.openParent();
    assert.ok(env4.text().includes('存档正常'));
    assert.deepEqual(env4.errors, []);
  } finally { env4.close(); }

  // 5) 运行中读到坏档但备份暂时写不进去：不丢当前进度；空间恢复后回到页面
  //    （focus / 可见性变化）会重试补备份，备份补齐后家长页刷新状态，下一次保存写回主档
  let backupBlocked5 = true;
  const env5 = boot(null, {
    beforeApp(win) {
      const proto = win.Storage.prototype;
      const orig = proto.setItem;
      proto.setItem = function (k, v) {
        if (k === win.ZSZP_LOGIC.BACKUP_KEY && backupBlocked5) throw new Error('QuotaExceededError');
        return orig.call(this, k, v);
      };
      win.__allowBackup5 = function () { backupBlocked5 = false; };
    }
  });
  try {
    const { win, Z, L, app } = env5;
    env5.clickAct('mute');
    const rawBadLater = '{"v":1,';
    win.localStorage.setItem(L.STORAGE_KEY, rawBadLater);
    win.dispatchEvent(new win.StorageEvent('storage', { key: L.STORAGE_KEY, newValue: rawBadLater }));
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), null, '空间不足时备份确实没写成');
    assert.equal(win.localStorage.getItem(L.STORAGE_KEY), rawBadLater, '备份失败时绝不覆盖主档');
    assert.equal(env5.state().mute, true, '当前页面已加载的进度要保留');
    assert.ok(env5.toastEl.textContent.includes('备份失败'), '提示要说清楚坏档备份失败');
    assert.ok(!env5.toastEl.textContent.includes('已经同步过来'), '不能让家长以为已经正常同步');
    Z.openParent();
    assert.ok(env5.text().includes('原存档格式异常且备份失败'));
    win.dispatchEvent(new win.Event('focus'));
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), null, '存储仍不可写时重试不成功也不崩');
    win.__allowBackup5();
    win.dispatchEvent(new win.Event('focus'));
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBadLater, '空间恢复后回到页面应重试补备份');
    assert.equal(win.localStorage.getItem(L.STORAGE_KEY), rawBadLater, '只补备份，不擅自写主档');
    assert.ok(env5.text().includes('原存档格式异常，已把原内容另存到备份'), '补备份后家长页要刷新为最新状态');
    assert.ok(env5.toastEl.textContent.includes('已把原存档另存到备份'));
    env5.clickAct('parent-close');
    env5.clickAct('mute');
    assert.equal(JSON.parse(win.localStorage.getItem(L.STORAGE_KEY)).mute, false, '补备份成功后下一次保存应写回正常主档');
    assert.equal(win.localStorage.getItem(L.BACKUP_KEY), rawBadLater, '主档恢复后备份仍保留');
    Z.openParent();
    assert.ok(env5.text().includes('存档正常'));
    assert.ok(!app.querySelector('.p-storage.is-warn'));
    assert.deepEqual(env5.errors, []);
  } finally { env5.close(); }
});

test('存档同步：别的页面更新/清空后立即读回；点击前先同步，不拿旧状态覆盖新进度', () => {
  const env = boot();
  try {
    const { win, Z, L } = env;
    const KEY = L.STORAGE_KEY;
    const remote = {
      v: 1, aSolved: { 'a-add-林': true }, bSolved: {}, woDone: {}, extSolved: {},
      openAll: true, mute: false, voice: 'pack', firstHome: false
    };
    win.localStorage.setItem(KEY, JSON.stringify(remote));
    win.dispatchEvent(new win.StorageEvent('storage', { key: KEY, newValue: JSON.stringify(remote) }));
    assert.equal(env.state().openAll, true);
    assert.equal(env.state().aSolved['a-add-林'], true);
    assert.ok(env.app.querySelector('.wo-grid'), '同步到全部解锁后首页应重绘出工单');
    assert.ok(env.toastEl.textContent.includes('另一个页面更新了进度'));
    // 别的页面清空了进度：本页也回到空档，而不是继续拿旧 S 写入
    win.localStorage.removeItem(KEY);
    win.dispatchEvent(new win.StorageEvent('storage', { key: KEY, newValue: null }));
    assert.deepEqual(Object.keys(env.state().aSolved), []);
    assert.equal(env.state().openAll, false);
    assert.equal(env.app.querySelector('.wo-grid'), null);
    // 没收到 storage 事件（例如事件丢了）：下一次点击开始时先读回，再在最新进度上修改
    const remote2 = {
      ...remote,
      aSolved: { 'a-add-林': true, 'a-sub-林': true },
      mute: false
    };
    win.localStorage.setItem(KEY, JSON.stringify(remote2));
    env.clickAct('mute');
    const stored = JSON.parse(win.localStorage.getItem(KEY));
    assert.equal(stored.mute, true, '本次修改应写入');
    assert.equal(stored.openAll, true, '别的页面写的解锁状态不能被旧快照冲掉');
    assert.equal(stored.aSolved['a-sub-林'], true, '别的页面写的答题进度不能被旧快照冲掉');
    assert.equal(env.state().openAll, true);
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }

  // 拖拽落筐也会触发保存（B3/B4）：pointerup 之前同样先同步，不能拿着旧快照覆盖别页新进度
  const envD = boot(JSON.stringify({ v: 1, openAll: true }));
  try {
    const { win, doc, app, Z, L } = envD;
    const KEY = L.STORAGE_KEY;
    Z.startBStep('B3');
    const vD = Z.getView();
    const q = envD.D.B_BY_ID.B3.questions.find((x) => x.id === vD.queue[vD.idx]);
    assert.ok(q && q.drag, 'B3 第一题应是拖拽子子题');
    const remoteDrag = {
      v: 1, aSolved: { 'a-add-林': true }, bSolved: { 'b1-1': true }, woDone: {}, extSolved: {},
      openAll: true, mute: false, voice: 'pack', firstHome: false
    };
    win.localStorage.setItem(KEY, JSON.stringify(remoteDrag));
    doc.elementFromPoint = () => app.querySelector('[data-drop="b"]');
    function dragOneChip() {
      const chip = app.querySelector('.visual-card .drag-token');
      assert.ok(chip, '应有可拖的算子');
      chip.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 40 }));
      app.dispatchEvent(new win.MouseEvent('pointermove', { bubbles: true, clientX: 90, clientY: 40 }));
      app.dispatchEvent(new win.MouseEvent('pointerup', { bubbles: true, clientX: 90, clientY: 40 }));
    }
    dragOneChip();
    assert.equal(Z.getState().bSolved['b1-1'], true, '拖拽落下前应先同步别页的新进度');
    assert.equal(Z.getView().place.length, 1, '第一块先落筐，还未完成');
    dragOneChip();
    assert.equal(Z.getView().solved, true, '第二块落筐后该题应完成');
    const saved = JSON.parse(win.localStorage.getItem(KEY));
    assert.equal(saved.bSolved['b1-1'], true, '拖拽保存不能冲掉别页写入的进度');
    assert.equal(saved.bSolved[q.id], true, '本次拖拽完成的题应写进主档');
    assert.equal(saved.aSolved['a-add-林'], true);
    assert.deepEqual(envD.errors, []);
  } finally { envD.close(); }
});

test('语音失败回退：系统语音报错改用内置录音；录音失败改用中文系统声音', async () => {
  // 1) 已选系统语音、也有中文声音，但系统朗读报错 → 同一个声音内容改用内置录音
  const sp1 = { voices: [{ name: 'Microsoft Xiaoxiao Online', lang: 'zh-CN', voiceURI: 'x' }], spoken: [], cancels: 0, hold: true };
  const au1 = { created: [], played: [] };
  const env1 = boot(JSON.stringify({ v: 1, voice: 'sys', mute: false }), {
    silent: false, speech: sp1, audio: au1,
    audioMap: (D) => ({ [D.LINES.voiceTest]: 'data:audio/mpeg;base64,AA' })
  });
  try {
    env1.Z.openParent();
    env1.clickAct('voice-test');
    await sleep(120);
    assert.ok(sp1.spoken.includes(env1.D.LINES.voiceTest), '先尝试系统中文声音');
    assert.equal(sp1.active.text, env1.D.LINES.voiceTest);
    sp1.active.onerror({ error: 'synthesis-failed' });
    await sleep(30);
    assert.equal(au1.played.length, 1, '系统语音失败后应回退内置录音');
    assert.equal(au1.played[0], 'data:audio/mpeg;base64,AA');
    assert.deepEqual(env1.errors, []);
  } finally { env1.close(); }

  // 2) 默认内置录音，但解码/播放失败 → 用有中文声音的系统 TTS 接着读
  const sp2 = { voices: [{ name: 'Microsoft Xiaoxiao Online', lang: 'zh-CN', voiceURI: 'x' }], spoken: [], cancels: 0, hold: true };
  const au2 = { created: [], played: [] };
  const env2 = boot(null, {
    silent: false, speech: sp2, audio: au2, audioFail: true,
    audioMap: (D) => ({ [D.LINES.voiceTest]: 'data:audio/mpeg;base64,AA' })
  });
  try {
    env2.Z.openParent();
    env2.clickAct('voice-test');
    await sleep(160);
    assert.equal(au2.created.length, 1, '先尝试内置录音');
    assert.ok(sp2.spoken.includes(env2.D.LINES.voiceTest), '录音失败后应用中文系统声音回退');
    assert.deepEqual(env2.errors, []);
  } finally { env2.close(); }
});

test('键盘与焦点：弹层 Tab 循环、Esc 回原字卡、答题重绘焦点跟随', () => {
  const env = boot();
  const { D, doc, win, app } = env;
  try {
    env.clickAct('go-agroup', { 'data-gid': 'A1' });
    const tile = env.one('open-char', { 'data-ch': '林' });
    tile.focus();
    tile.click();
    assert.equal(env.view().sheet, '林');
    assert.ok(doc.activeElement && doc.activeElement.closest('.sheet'), '打开弹层后焦点应进入弹层');
    const sheet = app.querySelector('.sheet');
    const nodes = Array.from(sheet.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter((x) => !x.disabled && x.getAttribute('aria-hidden') !== 'true');
    assert.ok(nodes.length >= 2);
    const first = nodes[0], last = nodes[nodes.length - 1];
    last.focus();
    let ev = new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    doc.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true, '弹层末尾 Tab 应被拦截');
    assert.equal(doc.activeElement, first, 'Tab 应循环回弹层第一个控件');
    first.focus();
    ev = new win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    doc.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true);
    assert.equal(doc.activeElement, last, 'Shift+Tab 应循环到弹层最后一个控件');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(env.view().sheet, null);
    assert.equal(doc.activeElement, env.one('open-char', { 'data-ch': '林' }), '关闭弹层后焦点回到原字卡');
    // 进入一道 A 线题：作答区应自动获得焦点；答错不丢焦点，答对后落到成功面板的下一步
    env.one('open-char', { 'data-ch': '林' }).click();
    const q = D.A_BY_CHAR['林'].find((x) => x.kind === 'add');
    env.clickAct('start-a', { 'data-ch': '林', 'data-kind': 'add' });
    assert.equal(env.view().qid, q.id);
    assert.ok(doc.activeElement && doc.activeElement.closest('.answer-area'), '进入题目后焦点应在作答区');
    const wrong = Array.from(doc.querySelectorAll('[data-act="answer-a"]')).find((b) => b.getAttribute('data-val') !== String(q.answer));
    wrong.focus();
    wrong.click();
    assert.equal(env.view().solved, false);
    assert.equal(doc.activeElement, wrong, '答错不重绘，焦点留在刚点的按钮');
    const right = env.one('answer-a', { 'data-val': q.answer });
    right.focus();
    right.click();
    assert.equal(env.view().solved, true);
    assert.ok(doc.activeElement && doc.activeElement.closest('.success-actions'), '答对重绘后焦点应到成功面板的下一步');
    env.clickAct('a-next');
    assert.equal(env.view().name, 'a-play');
    assert.ok(doc.activeElement && doc.activeElement.closest('.answer-area'), '换下一题后焦点应在新题作答区');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('键盘可用性：工单自绘按钮可用 Enter/空格，家长入口支持 Enter 与读屏合成 click', async () => {
  const env = boot();
  const { D, doc, win, app, Z } = env;
  try {
    // 家长入口是原生按钮，但长按逻辑只认指针；键盘 Enter 应能直接进入家长页
    const entry = doc.getElementById('parent-entry');
    assert.ok(entry);
    entry.focus();
    const enter = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    entry.dispatchEvent(enter);
    assert.equal(enter.defaultPrevented, true);
    assert.equal(env.view().name, 'parent', '家长入口按 Enter 应进入家长页');
    // 读屏等辅助技术通常只派发一个合成的 click（没有 pointerdown/长按过程）
    env.clickAct('parent-close');
    assert.equal(env.view().name, 'home');
    doc.getElementById('parent-entry').click();
    assert.equal(env.view().name, 'parent', '读屏合成 click 应直接进入家长页');
    env.clickAct('parent-close');
    // 回归：长按已进入家长页后返回首页，不能留下旧标记吞掉下一次读屏合成 click
    doc.getElementById('parent-entry').dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    await sleep(900);
    assert.equal(env.view().name, 'parent', '长按 800ms 应进入家长页');
    env.clickAct('parent-close');
    doc.getElementById('parent-entry').click();
    assert.equal(env.view().name, 'parent', '长按返回首页后的第一次合成 click 不应被吞');
    env.clickAct('parent-close');
    // 长按后 pointerup 到来（随后可能还有一次落在旧 DOM 上的合成 click）也不应留下旧标记
    doc.getElementById('parent-entry').dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    await sleep(900);
    assert.equal(env.view().name, 'parent');
    doc.dispatchEvent(new win.Event('pointerup', { bubbles: true }));
    await sleep(0);
    env.clickAct('parent-close');
    doc.getElementById('parent-entry').click();
    assert.equal(env.view().name, 'parent', 'pointerup 清理后下一次合成 click 应正常进入家长页');
    env.clickAct('parent-close');
    // w2 动手做：台子、已放的木料是自绘 role=button；补上 Enter/空格激活
    Z.startWork('w2');
    const wo = D.WO_BY_ID.w2;
    let guard = 0;
    while (env.view().phase === 'task' && guard++ < 10) {
      const task = wo.tasks[env.view().ti];
      env.one('answer-work', { 'data-val': task.answer }).click();
      assert.equal(env.view().ok, true);
      env.clickAct('work-next');
    }
    assert.equal(env.view().phase, 'hands', wo.id + ' 答完小问应进入动手阶段');
    env.acts('wo-pick')[0].click();
    const table = app.querySelector('.wo-table[data-table="0"]');
    assert.ok(table);
    assert.equal(table.getAttribute('role'), 'button');
    assert.equal(table.tabIndex, 0);
    table.focus();
    let ev = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    table.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true);
    assert.equal(env.view().hand.tables[0].length, 1, '台子按 Enter 应放入选中的木料');
    const placed = app.querySelector('.placed-token');
    assert.ok(placed);
    assert.equal(placed.getAttribute('role'), 'button');
    assert.equal(placed.tabIndex, 0);
    placed.focus();
    ev = new win.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    placed.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true);
    assert.equal(env.view().hand.tables[0].length, 0, '已放的木料按空格应能拿回来');
    assert.ok(doc.activeElement && doc.activeElement.classList.contains('wo-table'), '拿走一块后焦点回到原台子');
    assert.equal(doc.activeElement.getAttribute('data-table'), '0');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('视口与横屏：模板允许缩放，构建产物保留 B 线分筐和休息角小游戏的新横屏布局', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'src', 'template.html'), 'utf8');
  const vm = tpl.match(/<meta name="viewport" content="([^"]+)"/);
  assert.ok(vm, '模板应有 viewport');
  assert.ok(vm[1].includes('width=device-width') && vm[1].includes('initial-scale=1'));
  assert.ok(vm[1].includes('viewport-fit=cover'));
  assert.ok(!/maximum-scale|user-scalable\s*=\s*no/i.test(vm[1]), '不要禁止家长/孩子双指缩放');
  const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
  assert.ok(html.includes('content="width=device-width, initial-scale=1, viewport-fit=cover"'), '构建产物应使用新视口');
  assert.ok(/@media \(orientation: landscape\) and \(max-height: 480px\) and \(min-width: 560px\)/.test(html), '构建产物应包含矮屏横屏规则');
  assert.ok(/\.bplay-body \.b-visual\.t-split \.split-baskets \{[^}]*flex-direction:\s*row/.test(html), 'B3 分筐在横屏应左右排');
  assert.ok(/\.bplay-body \.count-scatter \{\s*height:\s*156px;/.test(html), '横屏数一数画板应压矮');
  assert.ok(/\.game-screen \.screen-body\.game-body \{[^}]*display:\s*grid;/.test(html), '小游戏屏在矮屏横屏应改用网格');
  assert.ok(/\.bubble-body \{ grid-template-columns: clamp\(168px, 24vw, 204px\) minmax\(0, 1fr\); grid-template-rows: auto auto minmax\(0, 1fr\); grid-template-areas: "prompt prompt" "meter pond" "result pond"; \}/.test(html), '戳泡泡横屏应把进度/结果与泡泡池分列');
  assert.ok(/\.memory-body \{ grid-template-columns: clamp\(168px, 24vw, 204px\) minmax\(0, 1fr\); grid-template-rows: auto auto auto minmax\(0, 1fr\); \}/.test(html), '翻翻配对横屏应把进度、零件筐和牌区排成两栏');
  assert.ok(/\.memory-screen\.memory-stage-3 \.memory-grid-12 \{ grid-template-columns: repeat\(6, minmax\(0, 1fr\)\); max-width: 540px; \}/.test(html), '六对关横屏应改六列两行，避免第三行出屏');
  assert.ok(/\.stack-body \{ grid-template-columns: minmax\(0, 1fr\) clamp\(218px, 30vw, 258px\); grid-template-rows: auto auto auto minmax\(0, 1fr\); \}/.test(html), '叠高高横屏应把工地和松爪控件分列');
  assert.ok(/@media \(orientation: landscape\) and \(max-height: 340px\) and \(min-width: 560px\)[^{]*\{[\s\S]*?\.memory-body \.memory-card \{\s*aspect-ratio: 1 \/ 1; \}/.test(html), '特别矮的横屏应把配对卡片压成方形');
});

test('休息角：三款小游戏从首页直接可进，退出回首页，不写存档也不亮灯', () => {
  const env = boot();
  const { Z, L, doc, win, app } = env;
  try {
    const before = JSON.stringify(env.state());
    assert.equal(app.querySelectorAll('.game-card').length, 3, '首页应有三张游戏卡片');
    assert.equal(app.querySelectorAll('.game-card').length, app.querySelectorAll('[data-act="start-game"]').length);
    assert.ok(app.textContent.includes('连破更响') && app.textContent.includes('一关比一关多') && app.textContent.includes('歪了会晃倒'), '首页卡片应说明新玩法');
    for (const id of ['bubble', 'memory', 'stack']) {
      const card = env.one('start-game', { 'data-game': id });
      assert.equal(card.tagName, 'BUTTON', '游戏入口应是原生按钮');
      card.focus();
      card.click();
      assert.equal(env.view().name, 'game-' + id, '应进入游戏 ' + id);
      assert.equal(JSON.stringify(env.state()), before, '进游戏不能改存档状态');
      env.clickAct('nav-home');
      assert.equal(env.view().name, 'home', id + ' 应能返回首页');
      assert.ok(app.querySelector('.game-card'), '回首页后应仍能看到游戏卡片');
    }
    // Esc 也是退出游戏：从叠高高进入后按 Esc 应回首页
    env.clickAct('start-game', { 'data-game': 'stack' });
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(env.view().name, 'home', 'Esc 应能从游戏返回首页');
    const { D } = env;
    for (const line of ['gameIntro', 'gameBubbleIntro', 'gameBubbleDone', 'gameMemoryIntro', 'gameMemoryDone', 'gameStackIntro', 'gameStackDone']) {
      assert.ok(D.LINES[line], '题库应包含游戏语音文案 ' + line);
    }
    assert.equal(JSON.stringify(env.state()), before, '玩过游戏也不能写入任何必做进度');
    assert.equal(L.isWorkOpen(env.state()), false, '游戏不应提前打开工单');
    assert.equal(L.isStepOpen(env.state(), 'B1'), true, '未解锁时仍可进入 B1，但游戏不应改变进度');
    assert.deepEqual(env.errors, []);
  } finally { env.close(); }
});

test('戳泡泡：泡泡会往上飘、漏掉会补位，连破与金泡泡成串，三波浪花逐浪加快并可再玩一池', async () => {
  const env = boot();
  const { win, doc, app } = env;
  let now = 200000;
  win.Date.now = () => now;
  try {
    env.clickAct('start-game', { 'data-game': 'bubble' });
    let v = env.view();
    assert.equal(v.name, 'game-bubble');
    assert.equal(v.round, 1);
    assert.equal(v.wave, 1);
    assert.equal(v.phase, 'playing');
    assert.equal(v.done, false);
    assert.equal(v.bubbles.length, 3, '第一浪同时只飘 3 个泡泡');
    assert.ok(v.bubbles.every((b) => b.duration >= 7000 && b.duration <= 9400), '第一浪应该慢慢飘');
    assert.equal(env.acts('bubble-pop').length, 3);
    assert.equal(app.querySelectorAll('.wave-dots i').length, 3, '应显示三波浪花的进度点');
    assert.ok(app.querySelector('.wave-dots .is-now'), '当前是第一浪');
    const first = v.bubbles[0];
    const topBefore = parseFloat(env.one('bubble-pop', { 'data-idx': String(first.id) }).style.top);
    now += 1000;
    await sleep(130);
    const movedTop = parseFloat(env.one('bubble-pop', { 'data-idx': String(first.id) }).style.top);
    assert.ok(movedTop < topBefore - 1, '泡泡应随真实计时向上飘，而不是原地等点击');

    env.one('bubble-pop', { 'data-idx': String(first.id) }).click();
    assert.equal(env.view().popped, 1);
    assert.equal(env.view().combo, 1);
    assert.ok(env.one('bubble-pop', { 'data-idx': String(first.id) }).classList.contains('is-popped'));
    const second = v.bubbles.find((b) => b.id !== first.id && b.state === 'active');
    now += 180;
    env.one('bubble-pop', { 'data-idx': String(second.id) }).click();
    assert.equal(env.view().popped, 2);
    assert.equal(env.view().combo, 2, '1.35 秒内接着戳破应算连破');
    assert.ok(doc.getElementById('bubble-combo').textContent.includes('连破 ×2'));
    assert.ok(doc.getElementById('bubble-combo').classList.contains('is-hot'));
    env.one('bubble-pop', { 'data-idx': String(first.id) }).click();
    assert.equal(env.view().popped, 2, '已经戳破的泡泡再点不应重复计数');

    await sleep(350);
    v = env.view();
    assert.equal(v.bubbles.filter((b) => b.state === 'active').length, 3, '戳破后应补位到当前上限');
    assert.ok(v.bubbles.some((b) => b.gold && b.state === 'active'), '补位后应出现带光圈的金泡泡');
    assert.equal(app.querySelectorAll('.bubble.is-gold').length, 1);

    const victim = v.bubbles.find((b) => b.state === 'active' && !b.gold);
    victim.startAt = now - victim.duration - 1;
    await sleep(150);
    assert.equal(victim.state, 'escaped', '飘出池口的泡泡应算漏掉');
    assert.equal(env.view().combo, 0, '漏掉一个会断掉连破');
    assert.ok(doc.getElementById('bubble-combo').textContent.includes('金泡泡会连破'));
    assert.equal(env.view().popped, 2, '漏掉不扣已经戳破的数量');
    await sleep(350);
    v = env.view();
    assert.equal(v.bubbles.filter((b) => b.state === 'active').length, 3, '漏掉后会补一个新泡泡');

    const gold = v.bubbles.find((b) => b.state === 'active' && b.gold);
    assert.ok(gold);
    env.one('bubble-pop', { 'data-idx': String(gold.id) }).click();
    v = env.view();
    assert.equal(v.goldPopped, 1);
    assert.equal(v.popped, 5, '金泡泡应把当时池里的其余泡泡一起带着破');
    assert.equal(v.bubbles.filter((b) => b.state === 'active').length, 0);
    assert.ok(v.combo >= 2, '连破会接着累计');
    assert.equal(v.phase, 'resolving');
    await sleep(470);
    v = env.view();
    assert.equal(v.phase, 'clear');
    assert.equal(v.done, false);
    assert.ok(app.textContent.includes('第 1 浪清空啦'));
    assert.equal(doc.activeElement, env.one('bubble-next'), '清完一浪焦点应到下一浪按钮');

    env.one('bubble-next').click();
    v = env.view();
    assert.equal(v.wave, 2);
    assert.equal(v.phase, 'playing');
    assert.equal(v.popped, 0);
    assert.equal(v.bubbles.length, 4, '第二浪同时飘 4 个泡泡');
    assert.ok(v.bubbles.filter((b) => !b.gold).every((b) => b.duration <= 8001 && b.duration >= 6400), '第二浪普通泡泡会比第一浪快');
    assert.ok(v.bubbles.filter((b) => b.gold).every((b) => b.duration <= 7201 && b.duration >= 5760), '金泡泡更快一些，但连破奖励更大');
    assert.equal(v.combo, 0);
    assert.equal(env.acts('bubble-pop').length, 4);

    const clearCurrentWave = async () => {
      let guard = 0;
      while (env.view().phase === 'playing' && guard++ < 30) {
        const active = env.view().bubbles.filter((b) => b.state === 'active');
        if (!active.length) { await sleep(80); continue; }
        env.one('bubble-pop', { 'data-idx': String(active[0].id) }).click();
        if (env.view().phase === 'playing') await sleep(350);
      }
      assert.equal(env.view().phase, 'resolving');
      await sleep(470);
    };
    await clearCurrentWave();
    v = env.view();
    assert.equal(v.wave, 2);
    assert.equal(v.phase, 'clear');
    assert.ok(app.textContent.includes('第 2 浪清空啦'));
    assert.ok(v.popped >= 6);

    env.one('bubble-next').click();
    v = env.view();
    assert.equal(v.wave, 3);
    assert.equal(v.phase, 'playing');
    assert.equal(v.bubbles.length, 4);
    assert.ok(v.bubbles.filter((b) => !b.gold).every((b) => b.duration <= 7001 && b.duration >= 5400), '第三浪最快');
    assert.ok(v.bubbles.filter((b) => b.gold).every((b) => b.duration <= 6301 && b.duration >= 4860), '第三浪的金泡泡也更快');
    assert.ok(v.popped === 0 && doc.getElementById('bubble-count').textContent.includes('/ 7'), '第三浪要追 7 个泡泡');
    await clearCurrentWave();
    v = env.view();
    assert.equal(v.phase, 'done');
    assert.equal(v.done, true);
    assert.ok(v.popped >= 7);
    assert.ok(app.textContent.includes(env.D.LINES.gameBubbleDone));
    assert.equal(doc.activeElement, env.one('bubble-again'));

    env.one('bubble-again').click();
    v = env.view();
    assert.equal(v.round, 2);
    assert.equal(v.wave, 1);
    assert.equal(v.phase, 'playing');
    assert.equal(v.done, false);
    assert.equal(v.popped, 0);
    assert.equal(v.bubbles.length, 3);
    assert.equal(env.acts('bubble-pop').length, 3);
    env.clickAct('nav-home');
    assert.deepEqual(env.errors, []);
  } finally { win.close(); }
});

test('翻翻配对：错配自动翻回，零件逐关 3→4→6 对、连对与零件筐即时奖励，三关通关后再洗牌', async () => {
  const env = boot();
  const { win, doc, app } = env;
  try {
    env.clickAct('start-game', { 'data-game': 'memory' });
    let v = env.view();
    assert.equal(v.name, 'game-memory');
    assert.equal(v.round, 1);
    assert.equal(v.stage, 1);
    assert.equal(v.phase, 'playing');
    let pairs = Object.values(v.deck.reduce((by, k, i) => { (by[k] = by[k] || []).push(i); return by; }, {}));
    assert.equal(v.deck.length, 6, '第一关是 3 对 6 张');
    assert.equal(pairs.length, 3);
    assert.ok(pairs.every((p) => p.length === 2), '每种零件应各有两张');
    assert.equal(env.acts('memory-flip').length, 6);
    assert.equal(app.querySelectorAll('.memory-back-tile svg').length, 6, '牌面应是画出来的装配零件，不是表情符号');
    assert.ok(!/🍎|🍌|🍇|🍓/.test(app.innerHTML), '旧的水果表情应全部移除');
    assert.equal(app.querySelectorAll('.memory-token').length, 0, '开局零件筐是空的');
    assert.equal(app.querySelectorAll('.memory-slot').length, 3);
    assert.ok(app.querySelector('.memory-screen').classList.contains('memory-stage-1'));

    const flip = (idx) => env.one('memory-flip', { 'data-idx': String(idx) }).click();
    const matchPair = (pair) => { flip(pair[0]); flip(pair[1]); };
    // 先翻两张不同的：都亮起、短暂锁定，到时间自己翻回并断掉连对
    const a = pairs[0][0], b = pairs[1][0], c = pairs[2][0];
    flip(a);
    assert.deepEqual(Array.from(v.open), [a]);
    flip(b);
    assert.equal(v.lock, true);
    assert.deepEqual(Array.from(v.open), [a, b]);
    assert.equal(v.streak, 0);
    assert.equal(v.misses, 1);
    assert.equal(app.querySelectorAll('.memory-card.is-open').length, 2);
    flip(c);
    assert.deepEqual(Array.from(v.open), [a, b], '锁定期间点其它牌不应改变翻开状态');
    await sleep(1100);
    assert.equal(v.lock, false);
    assert.deepEqual(Array.from(v.open), []);
    assert.equal(app.querySelectorAll('.memory-card.is-open').length, 0, '错配的两张应自动翻回');
    assert.equal(app.querySelectorAll('.memory-token').length, 0);

    // 第一对：进零件筐、连对 1
    matchPair(pairs[0]);
    assert.deepEqual(Array.from(v.matched).sort((x, y) => x - y), pairs[0].slice().sort((x, y) => x - y));
    assert.equal(v.bin.length, 1);
    assert.equal(v.streak, 1);
    assert.equal(app.querySelectorAll('.memory-token').length, 1);
    assert.equal(app.querySelectorAll('.memory-slot').length, 2);
    const matchedCards = env.acts('memory-flip').filter((x) => x.classList.contains('is-matched'));
    assert.equal(matchedCards.length, 2);
    assert.ok(matchedCards.every((x) => x.getAttribute('tabindex') === '-1'), '已配对的牌不应再被 Tab 到');
    assert.ok(app.querySelector('.memory-token svg'), '零件筐里的奖励应显示对应零件');
    // 第二对紧接着配成：连对 ×2
    matchPair(pairs[1]);
    assert.equal(v.bin.length, 2);
    assert.equal(v.streak, 2);
    assert.equal(v.bestStreak, 2);
    assert.ok(doc.getElementById('memory-streak').textContent.includes('连对 ×2'));
    assert.ok(doc.getElementById('memory-streak').classList.contains('is-hot'));
    assert.equal(app.querySelectorAll('.memory-token').length, 2);
    assert.equal(app.querySelectorAll('.memory-slot').length, 1);
    // 最后一对：第一关通关，显示整筐零件并可进下一关
    matchPair(pairs[2]);
    assert.equal(v.stage, 1);
    assert.equal(v.phase, 'clear');
    assert.equal(v.done, false);
    assert.equal(v.matched.length, 6);
    assert.equal(v.bin.length, 3);
    assert.equal(v.bestStreak, 3);
    assert.ok(app.textContent.includes('第 1 关，3 对零件全配齐'));
    assert.equal(app.querySelectorAll('.memory-reward .memory-token').length, 3);
    assert.equal(doc.activeElement, env.one('memory-next'), '通关后焦点应到下一关按钮');

    env.one('memory-next').click();
    v = env.view();
    assert.equal(v.stage, 2);
    assert.equal(v.phase, 'playing');
    assert.equal(v.deck.length, 8, '第二关加到 4 对 8 张');
    assert.equal(v.bin.length, 0);
    assert.equal(v.streak, 0);
    assert.equal(env.acts('memory-flip').length, 8);
    assert.equal(app.querySelectorAll('.memory-slot').length, 4);
    assert.ok(app.querySelector('.memory-screen').classList.contains('memory-stage-2'));
    const autoClearStage = () => {
      const nowPairs = Object.values(env.view().deck.reduce((by, k, i) => { (by[k] = by[k] || []).push(i); return by; }, {}));
      for (const p of nowPairs) matchPair(p);
    };
    autoClearStage();
    v = env.view();
    assert.equal(v.stage, 2);
    assert.equal(v.phase, 'clear');
    assert.equal(v.bestStreak, 4, '4 对连续配对成功');
    assert.equal(app.querySelectorAll('.memory-reward .memory-token').length, 4);
    assert.ok(app.textContent.includes('第 2 关，4 对零件全配齐'));

    env.one('memory-next').click();
    v = env.view();
    assert.equal(v.stage, 3);
    assert.equal(v.phase, 'playing');
    assert.equal(v.deck.length, 12, '第三关加到 6 对 12 张');
    assert.equal(env.acts('memory-flip').length, 12);
    assert.equal(app.querySelectorAll('.memory-slot').length, 6);
    assert.ok(app.querySelector('.memory-grid').classList.contains('memory-grid-12'));
    autoClearStage();
    v = env.view();
    assert.equal(v.stage, 3);
    assert.equal(v.phase, 'done');
    assert.equal(v.done, true);
    assert.equal(v.matched.length, 12);
    assert.equal(v.bestStreak, 6);
    assert.ok(app.textContent.includes(env.D.LINES.gameMemoryDone));
    assert.equal(app.querySelectorAll('.memory-reward .memory-token').length, 6);
    assert.equal(doc.activeElement, env.one('memory-again'), '三关全部通过后焦点应到再洗牌按钮');

    env.one('memory-again').click();
    v = env.view();
    assert.equal(v.name, 'game-memory');
    assert.equal(v.round, 2);
    assert.equal(v.stage, 1);
    assert.equal(v.phase, 'playing');
    assert.equal(v.deck.length, 6);
    assert.equal(v.bestStreak, 0);
    assert.equal(v.bin.length, 0);
    env.clickAct('nav-home');
    assert.deepEqual(env.errors, []);
  } finally { win.close(); }
});

test('叠高高：吊车左右摆、松爪落块，偏了会滑落、重心出界会晃倒；三座塔逐座加高并可重来', async () => {
  const env = boot();
  const { win, doc, app } = env;
  let now = 400000;
  win.Date.now = () => now;
  try {
    env.clickAct('start-game', { 'data-game': 'stack' });
    let v = env.view();
    assert.equal(v.name, 'game-stack');
    assert.equal(v.round, 1);
    assert.equal(v.stage, 1);
    assert.equal(v.phase, 'playing');
    assert.equal(v.blocks.length, 0);
    assert.equal(env.acts('stack-drop').length, 2, '工地和松爪按钮都可放下积木');
    assert.ok(app.querySelector('.stack-cargo-held.stack-sun'), '爪子里应吊着第一块长梁');
    assert.ok(app.querySelector('.stack-stage').style.getPropertyValue('--crane-x').includes('50'));
    assert.equal(app.querySelectorAll('.stack-pick').length, 0, '不再是点颜色自动叠的旧玩法');

    now += 500;
    await sleep(100);
    v = env.view();
    assert.ok(v.angle > 0);
    assert.ok(v.craneX > 50, '吊车应随时间左右摆动');
    assert.ok(parseFloat(app.querySelector('.stack-stage').style.getPropertyValue('--crane-x')) > 50, '工地上的红针要跟着吊车动');

    const aim = (x) => { v = env.view(); v.angle = Math.asin(Math.max(-1, Math.min(1, (x - 50) / 34))); v.craneX = x; v.lastTickAt = now; };
    const drop = async () => {
      const btn = app.querySelector('.stack-stage:not([disabled])') || app.querySelector('.stack-release:not([disabled])');
      assert.ok(btn, '应该在可松爪状态');
      btn.click();
      assert.equal(env.view().phase, 'dropping');
      assert.ok(btn.disabled || app.querySelector('.stack-release').disabled, '下落中不能重复松爪');
      assert.ok(app.querySelector('.stack-block.stack-fall'), '应显示正在下落的独立积木');
      await sleep(530);
      return env.view();
    };

    aim(50);
    v = await drop();
    assert.equal(v.blocks.length, 1);
    assert.equal(v.phase, 'playing');
    assert.equal(v.lastOutcome, 'landed');
    assert.equal(app.querySelectorAll('.stack-block:not(.stack-fall)').length, 1);
    assert.ok(app.querySelector('.stack-com'), '塔上应出现重心标记');
    assert.ok(app.textContent.includes('已叠 1 / 4 层'));
    assert.ok(app.textContent.includes('稳！'));

    // 太快偏到最右边：新块够不着塔顶，只滑掉这一块，已经叠好的塔保住
    aim(84);
    v = await drop();
    assert.equal(v.phase, 'playing');
    assert.equal(v.lastOutcome, 'miss');
    assert.equal(v.blocks.length, 1, '没搭上的新块不应加入小塔');
    assert.equal(v.collapses, 0);
    assert.ok(app.querySelector('.stack-tip').textContent.includes('滑下去'));

    // 把第二块偏右放在 67.5：宽梁还压得住，塔还稳
    aim(67.5);
    v = await drop();
    assert.equal(v.blocks.length, 2);
    assert.equal(v.phase, 'playing');
    assert.equal(v.lastOutcome, 'landed');
    assert.ok(Math.abs(v.blocks[1].x - 67.5) < 0.05);
    assert.ok(app.querySelectorAll('.stack-block').length === 2);

    // 第三块再往右放到 82：上面三块合起来的重心越过下层的接触边，整座塔会晃倒
    aim(82);
    app.querySelector('.stack-stage:not([disabled])').click();
    await sleep(530);
    v = env.view();
    assert.equal(v.phase, 'collapse');
    assert.equal(v.blocks.length, 3);
    assert.equal(v.collapses, 1);
    assert.equal(app.querySelectorAll('.stack-block.is-tumbling').length, 3, '失稳后整座塔都应翻倒');
    await sleep(830);
    v = env.view();
    assert.equal(v.phase, 'playing');
    assert.equal(v.blocks.length, 0, '晃倒后清空小塔重新搭');
    assert.equal(v.lastOutcome, 'collapse');
    assert.ok(app.querySelector('.stack-tip').textContent.includes('晃倒'));
    assert.ok(app.querySelector('.stack-tip').textContent.includes('重心'));

    // 重来一次后可以手动推倒重来，不记录分数
    aim(50);
    v = await drop();
    assert.equal(v.blocks.length, 1);
    env.one('stack-reset').click();
    v = env.view();
    assert.equal(v.phase, 'playing');
    assert.equal(v.blocks.length, 0);
    assert.equal(v.lastOutcome, 'reset');
    assert.equal(app.querySelectorAll('.stack-block').length, 0);
    assert.ok(app.querySelector('.stack-tip').textContent.includes('推倒重来'));

    const buildCentered = async (n) => {
      for (let i = 0; i < n; i++) {
        aim(50);
        v = await drop();
        if (i < n - 1) {
          assert.equal(v.phase, 'playing');
          assert.equal(v.blocks.length, i + 1);
        }
      }
      return env.view();
    };
    v = await buildCentered(4);
    assert.equal(v.stage, 1);
    assert.equal(v.phase, 'clear');
    assert.equal(v.done, false);
    assert.equal(v.blocks.length, 4);
    assert.ok(app.textContent.includes('第 1 座封顶啦'));
    assert.equal(doc.activeElement, env.one('stack-next'), '封顶后焦点应到下一座按钮');

    env.one('stack-next').click();
    v = env.view();
    assert.equal(v.stage, 2);
    assert.equal(v.phase, 'playing');
    assert.equal(v.blocks.length, 0);
    v = await buildCentered(5);
    assert.equal(v.stage, 2);
    assert.equal(v.phase, 'clear');
    assert.equal(v.blocks.length, 5);

    env.one('stack-next').click();
    v = env.view();
    assert.equal(v.stage, 3);
    assert.equal(v.blocks.length, 0);
    v = await buildCentered(6);
    assert.equal(v.stage, 3);
    assert.equal(v.phase, 'done');
    assert.equal(v.done, true);
    assert.equal(v.blocks.length, 6);
    assert.ok(app.textContent.includes(env.D.LINES.gameStackDone));
    assert.equal(doc.activeElement, env.one('stack-again'));

    env.one('stack-again').click();
    v = env.view();
    assert.equal(v.name, 'game-stack');
    assert.equal(v.round, 2);
    assert.equal(v.stage, 1);
    assert.equal(v.phase, 'playing');
    assert.equal(v.blocks.length, 0);
    assert.equal(v.collapses, 0);
    env.clickAct('nav-home');
    assert.deepEqual(env.errors, []);
  } finally { win.close(); }
});
