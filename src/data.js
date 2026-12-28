/* 识字装配厂 v0.1 · 数据层
 * 内容唯一来源：docs/题表.md
 * 24 个成品字（A 线）· 24 种字料 · B 线 7 级台阶 · 6 张综合工单 · 12 道选做拓展
 * 这个文件不碰 DOM，在 Node 里也能直接跑（测试、语音清单生成都用它）。
 */
(function (root) {
  'use strict';

  /* ---------------- 小工具 ---------------- */
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function uniq(arr) {
    const out = [];
    arr.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }

  /* ---------------- 字料（24 种） ---------------- */
  const PART_READ = {
    木: '木，木头的木。',
    人: '人，大人的人。',
    火: '火，火车的火。',
    月: '月，月亮的月。',
    口: '口，人口的口。',
    日: '日，日出的日。',
    女: '女，女儿的女。',
    马: '马，小马的马。',
    子: '子，儿子的子。',
    禾: '禾，禾苗的禾。',
    田: '田，田地的田。',
    力: '力，力气的力。',
    门: '门，大门的门。',
    鸟: '鸟，小鸟的鸟。',
    生: '生，生日的生。',
    小: '小，大小的小。',
    大: '大，大小的大。',
    土: '土，泥土的土。',
    白: '白，白云的白。',
    水: '水，喝水的水。',
    山: '山，大山的山。',
    石: '石，石头的石。',
    不: '不，不要的不。',
    正: '正，立正的正。'
  };
  const PART_LIST = ['木', '人', '火', '月', '口', '日', '女', '马', '子', '禾', '田', '力', '门', '鸟', '生', '小', '大', '土', '白', '水', '山', '石', '不', '正'];
  const PARTS = {};
  PART_LIST.forEach(function (p, i) { PARTS[p] = { ch: p, read: PART_READ[p], idx: i }; });

  /* ---------------- A 线：24 个成品字 ---------------- */
  const GROUPS = [
    { id: 'A1', name: '叠字', tag: '相同的料，叠起来', eg: ['林', '森'], say: 'A1 叠字。相同的料，叠起来。', count: 8 },
    { id: 'A2', name: '两块合体', tag: '左右、上下、包围', eg: ['妈', '明'], say: 'A2 两块合体。左右、上下、包围，合起来。', count: 10 },
    { id: 'A3', name: '巧结构', tag: '部件会摆位置', eg: ['尖', '间'], say: 'A3 巧结构。部件会摆位置。', count: 6 }
  ];
  const GROUP_BY_ID = {};
  GROUPS.forEach(function (g) { GROUP_BY_ID[g.id] = g; });

  const CHAR_READ = {
    林: '林，树林的林。', 森: '森，森林的森。', 从: '从，从前的从。', 众: '众，观众的众。',
    炎: '炎，炎热的炎。', 朋: '朋，朋友的朋。', 品: '品，品尝的品。', 晶: '晶，亮晶晶的晶。',
    妈: '妈，妈妈的妈。', 好: '好，好人的好。', 明: '明，明亮的明。', 鸣: '鸣，鸣叫的鸣。',
    男: '男，男孩的男。', 问: '问，问路的问。', 闪: '闪，闪亮的闪。', 秋: '秋，秋天的秋。',
    星: '星，星星的星。', 李: '李，李子的李。', 尖: '尖，笔尖的尖。', 尘: '尘，灰尘的尘。',
    泉: '泉，泉水的泉。', 岩: '岩，岩石的岩。', 歪: '歪，歪歪扭扭的歪。', 间: '间，中间的间。'
  };

  // [成品字, 部件, 组, 结构]
  const CHAR_ROWS = [
    ['林', ['木', '木'], 'A1', '左右'],
    ['森', ['木', '木', '木'], 'A1', '品字形'],
    ['从', ['人', '人'], 'A1', '左右'],
    ['众', ['人', '人', '人'], 'A1', '品字形'],
    ['炎', ['火', '火'], 'A1', '上下'],
    ['朋', ['月', '月'], 'A1', '左右'],
    ['品', ['口', '口', '口'], 'A1', '品字形'],
    ['晶', ['日', '日', '日'], 'A1', '品字形'],
    ['妈', ['女', '马'], 'A2', '左右'],
    ['好', ['女', '子'], 'A2', '左右'],
    ['明', ['日', '月'], 'A2', '左右'],
    ['鸣', ['口', '鸟'], 'A2', '左右'],
    ['男', ['田', '力'], 'A2', '上下'],
    ['问', ['门', '口'], 'A2', '半包围'],
    ['闪', ['门', '人'], 'A2', '半包围'],
    ['秋', ['禾', '火'], 'A2', '左右'],
    ['星', ['日', '生'], 'A2', '上下'],
    ['李', ['木', '子'], 'A2', '上下'],
    ['尖', ['小', '大'], 'A3', '上下'],
    ['尘', ['小', '土'], 'A3', '上下'],
    ['泉', ['白', '水'], 'A3', '上下'],
    ['岩', ['山', '石'], 'A3', '上下'],
    ['歪', ['不', '正'], 'A3', '上下'],
    ['间', ['门', '日'], 'A3', '半包围']
  ];

  // 叠字的减法只认题表给出的答案（品、晶不做减法）
  const A1_SUBS = {
    林: [['木', '木']],
    森: [['木', '林']],
    从: [['人', '人']],
    众: [['人', '从']],
    炎: [['火', '火']],
    朋: [['月', '月']]
  };
  // 拿掉东西时，只有这些字料配得上量词，其余不加量词更自然
  const TAKE_MW = { 木: '块', 人: '个', 火: '团', 鸟: '只', 水: '滴', 山: '座' };
  // A3 巧结构：合起来时按字的真实结构摆位，题面也把位置说出来
  const A3_ADD = {
    尖: { layout: 'above-below', hint: '小在上，大在下', prompt: '上面一个小，下面一个大，合起来是哪个字？' },
    尘: { layout: 'above-below', hint: '小在上，土在下', prompt: '上面一个小，下面一个土，合起来是哪个字？' },
    泉: { layout: 'above-below', hint: '白在上，水在下', prompt: '上面一个白，下面一个水，合起来是哪个字？' },
    岩: { layout: 'above-below', hint: '山在上，石在下', prompt: '上面一个山，下面一个石，合起来是哪个字？' },
    歪: { layout: 'above-below', hint: '不在上，正在下', prompt: '上面一个不，下面一个正，合起来是哪个字？' },
    间: { layout: 'surround', hint: '日藏在门字框里', prompt: '日藏在门字框里，合起来是哪个字？' }
  };

  const CHARS = [];
  const CHAR = {};
  CHAR_ROWS.forEach(function (row) {
    const ch = row[0], parts = row[1], group = row[2], struct = row[3];
    let subs = [];
    if (group === 'A1') {
      (A1_SUBS[ch] || []).forEach(function (s) { subs.push({ take: s[0], left: s[1] }); });
    } else {
      subs = [{ take: parts[0], left: parts[1] }, { take: parts[1], left: parts[0] }];
    }
    const c = { ch: ch, parts: parts.slice(), group: group, struct: struct, read: CHAR_READ[ch], subs: subs };
    CHARS.push(c);
    CHAR[ch] = c;
  });
  const CHARS_BY_GROUP = { A1: [], A2: [], A3: [] };
  CHARS.forEach(function (c) { CHARS_BY_GROUP[c.group].push(c); });

  /* ---------------- 选项生成 ---------------- */
  function buildOptions(answer, pool, seed, count, extras) {
    const rnd = mulberry32(hashStr(seed));
    const opts = [answer];
    (extras || []).forEach(function (e) {
      if (opts.indexOf(e) < 0) opts.push(e);
    });
    const rest = uniq(pool).filter(function (x) { return opts.indexOf(x) < 0; });
    shuffle(rest, rnd);
    while (opts.length < count && rest.length) opts.push(rest.shift());
    shuffle(opts, rnd);
    return opts.slice(0, count);
  }

  /* ---------------- A 线题库：每个字的 合起来 / 拿掉 / 数一数 ---------------- */
  const A_QUESTIONS = [];
  const A_BY_ID = {};
  const A_BY_CHAR = {};
  function addAQuestion(q) {
    q.id = 'a-' + q.kind + '-' + q.ch + (q.take ? '-' + q.take : '');
    A_QUESTIONS.push(q);
    A_BY_ID[q.id] = q;
    if (!A_BY_CHAR[q.ch]) A_BY_CHAR[q.ch] = [];
    A_BY_CHAR[q.ch].push(q);
  }

  CHARS.forEach(function (c) {
    // 1) 合起来
    const same = c.parts.every(function (p) { return p === c.parts[0]; });
    const a3 = A3_ADD[c.ch] || null;
    const promptAdd = a3 ? a3.prompt : (same && c.parts.length === 3
      ? c.parts.join('、') + '合起来，是哪个字？'
      : c.parts[0] + '和' + c.parts[1] + '合起来，是哪个字？');
    const sameGroup = CHARS_BY_GROUP[c.group].map(function (x) { return x.ch; }).filter(function (x) { return x !== c.ch; });
    const restChars = CHARS.map(function (x) { return x.ch; });
    addAQuestion({
      kind: 'add', ch: c.ch, group: c.group, parts: c.parts.slice(),
      prompt: promptAdd, answer: c.ch,
      options: buildOptions(c.ch, sameGroup.concat(restChars), 'add:' + c.ch, 4, c.parts.length === 3 ? [] : []),
      read: c.read,
      layout: a3 ? a3.layout : '', layoutHint: a3 ? a3.hint : ''
    });

    // 2) 拿掉一块（只认题表给出的答案）
    c.subs.forEach(function (s) {
      const mw = TAKE_MW[s.take];
      const sayTake = mw ? '一' + mw + s.take : s.take;
      const promptSub = c.ch + '，拿掉' + sayTake + '，还剩哪个字？';
      const pool = sameGroup.concat(PART_LIST).concat(restChars);
      const readOfLeft = CHAR[s.left] ? CHAR[s.left].read : PARTS[s.left].read;
      addAQuestion({
        kind: 'sub', ch: c.ch, group: c.group, parts: c.parts.slice(),
        take: s.take, left: s.left, prompt: promptSub, answer: s.left,
        options: buildOptions(s.left, pool, 'sub:' + c.ch + ':' + s.take, 4, s.take !== s.left ? [s.take] : []),
        read: readOfLeft
      });
    });

    // 3) 数一数：全同件就点名字；混合部件先点名有什么，再问一共有几个
    const allSame = c.parts.every(function (p) { return p === c.parts[0]; });
    const promptCount = allSame
      ? '数一数，这里有几个' + c.parts[0] + '字？'
      : '这里有' + c.parts.join('和') + '，数一数，一共有几个部件？';
    addAQuestion({
      kind: 'count', ch: c.ch, group: c.group, parts: c.parts.slice(),
      prompt: promptCount, answer: c.parts.length,
      options: buildOptions(c.parts.length, [1, 2, 3, 4], 'count:' + c.ch, 4, []),
      read: c.read
    });
  });

  /* ---------------- B 线 7 级台阶 ---------------- */
  const B_STEPS = [
    {
      id: 'B1', name: '数一数', icon: '🔢', skill: '1–10 点数，手口一致；从带点点的少量数字卡里选总数',
      hint: 'count',
      questions: [
        { id: 'b1-1', type: 'count', item: 'wood', count: 3, layout: 'row', prompt: '数一数，这里有几块木？', doneSay: '一共 3 块木，数对啦！' },
        { id: 'b1-2', type: 'count', item: 'wood', count: 5, layout: 'scatter', prompt: '数一数，这里有几块木？', doneSay: '一共 5 块木，数对啦！' },
        { id: 'b1-3', type: 'count', item: 'dot', count: 4, layout: 'row', prompt: '数一数，这里有几个点子？', doneSay: '一共 4 个点子，数对啦！' },
        { id: 'b1-4', type: 'count', item: 'dot', count: 5, layout: 'dice', prompt: '数一数，这里有几个点子？', doneSay: '一共 5 个点子，数对啦！' },
        { id: 'b1-5', type: 'count', item: 'wood', count: 6, layout: 'two', prompt: '数一数，这里有几块木？', doneSay: '一共 6 块木，数对啦！' },
        { id: 'b1-6', type: 'count', item: 'dot', count: 7, layout: 'scatter', prompt: '数一数，这里有几个点子？', doneSay: '一共 7 个点子，数对啦！' },
        { id: 'b1-7', type: 'count', item: 'wood', count: 9, layout: 'scatter', prompt: '数一数，这里有几块木？', doneSay: '一共 9 块木，数对啦！' },
        { id: 'b1-8', type: 'count', item: 'dot', count: 10, layout: 'frame', prompt: '数一数，这里有几个点子？', doneSay: '一共 10 个点子，数对啦！' }
      ]
    },
    {
      id: 'B2', name: '比一比', icon: '⚖️', skill: '看图比多少：用箭头选左、右，或用等号选一样多，不用先认字',
      hint: 'count',
      questions: [
        { id: 'b2-1', type: 'compare', form: 'wood', left: 3, right: 2, ask: '多', answer: 'left' },
        { id: 'b2-2', type: 'compare', form: 'wood', left: 2, right: 4, ask: '多', answer: 'right' },
        { id: 'b2-3', type: 'compare', form: 'wood', left: 4, right: 4, ask: '多', answer: 'same' },
        { id: 'b2-4', type: 'compare', form: 'dot', left: 6, right: 4, ask: '多', answer: 'left' },
        { id: 'b2-5', type: 'compare', form: 'dot', left: 5, right: 7, ask: '多', answer: 'right' },
        { id: 'b2-6', type: 'compare', form: 'dot', left: 6, right: 6, ask: '少', answer: 'same' },
        { id: 'b2-7', type: 'compare', form: 'digit', left: 8, right: 5, ask: '多', answer: 'left' },
        { id: 'b2-8', type: 'compare', form: 'digit', left: 4, right: 9, ask: '少', answer: 'right' }
      ]
    },
    {
      id: 'B3', name: '5 的分与合', icon: '🧺', skill: '先把实物分到两个筐里；数字分合式也配着点子数，不靠背',
      hint: 'count',
      questions: [
        { id: 'b3-1', type: 'split', form: 'wood', container: 'split', total: 3, given: 1, answer: 2, drag: true, prompt: '3 块木，一个筐里放 1 块，另一个筐放几块？', doneSay: '对啦，3 可以分成 1 和 2。' },
        { id: 'b3-2', type: 'split', form: 'wood', container: 'split', total: 4, given: 2, answer: 2, drag: true, prompt: '4 块木，一个筐里放 2 块，另一个筐放几块？', doneSay: '对啦，4 可以分成 2 和 2。' },
        { id: 'b3-3', type: 'split', form: 'wood', container: 'split', total: 5, given: 2, answer: 3, drag: true, prompt: '5 块木，一个筐里放 2 块，另一个筐放几块？', doneSay: '对啦，5 可以分成 2 和 3。' },
        { id: 'b3-4', type: 'split', form: 'dot', container: 'split', total: 4, given: 1, answer: 3, drag: true, prompt: '4 个点，一个圈里有 1 个，另一个圈里有几个？', doneSay: '对啦，4 可以分成 1 和 3。' },
        { id: 'b3-5', type: 'split', form: 'dot', container: 'split', total: 5, given: 3, answer: 2, drag: true, prompt: '5 个点，一个圈里有 3 个，另一个圈里有几个？', doneSay: '对啦，5 可以分成 3 和 2。' },
        { id: 'b3-6', type: 'split', form: 'dot', container: 'split', total: 5, given: 1, answer: 4, drag: true, prompt: '5 个点，一个圈里有 1 个，另一个圈里有几个？', doneSay: '对啦，5 可以分成 1 和 4。' },
        { id: 'b3-7', type: 'split', form: 'digit', total: 2, given: 1, answer: 1, prompt: '2 分成 1 和几？', doneSay: '对啦，2 可以分成 1 和 1。' },
        { id: 'b3-8', type: 'split', form: 'digit', total: 3, given: 2, answer: 1, prompt: '3 分成 2 和几？', doneSay: '对啦，3 可以分成 2 和 1。' }
      ]
    },
    {
      id: 'B4', name: '10 的分与合', icon: '🔟', skill: '用十格图、成堆点子和数字分合式找还差几个；不用先会加减',
      hint: 'count',
      questions: [
        { id: 'b4-1', type: 'split', form: 'wood', container: 'split', total: 6, given: 2, answer: 4, drag: false, prompt: '6 块木，一个筐里放 2 块，另一个筐放几块？', doneSay: '对啦，6 可以分成 2 和 4。' },
        { id: 'b4-2', type: 'split', form: 'wood', container: 'frame', total: 10, given: 1, answer: 9, drag: false, prompt: '10 个格子，已经放了 1 块，再放几块就满？', doneSay: '对啦，10 可以分成 1 和 9。' },
        { id: 'b4-3', type: 'split', form: 'dot', container: 'frame', total: 10, given: 2, answer: 8, drag: false, prompt: '10 个格子，已经放了 2 个点，再放几个就满？', doneSay: '对啦，10 可以分成 2 和 8。' },
        { id: 'b4-4', type: 'split', form: 'dot', container: 'split', total: 7, given: 3, answer: 4, drag: false, prompt: '7 个点，一个圈里有 3 个，另一个圈里有几个？', doneSay: '对啦，7 可以分成 3 和 4。' },
        { id: 'b4-5', type: 'split', form: 'dot', container: 'split', total: 8, given: 5, answer: 3, drag: false, prompt: '8 个点，一个圈里有 5 个，另一个圈里有几个？', doneSay: '对啦，8 可以分成 5 和 3。' },
        { id: 'b4-6', type: 'split', form: 'digit', total: 10, given: 3, answer: 7, prompt: '10 分成 3 和几？', doneSay: '对啦，10 可以分成 3 和 7。' },
        { id: 'b4-7', type: 'split', form: 'digit', total: 10, given: 4, answer: 6, prompt: '10 分成 4 和几？', doneSay: '对啦，10 可以分成 4 和 6。' },
        { id: 'b4-8', type: 'split', form: 'digit', total: 10, given: 5, answer: 5, prompt: '10 分成 5 和几？', doneSay: '对啦，10 可以分成 5 和 5。' }
      ]
    },
    {
      id: 'B5', name: '10 以内加法', icon: '➕', skill: '先把两堆木块或点子合起来数；用「换一换」发现两个部分互换位置，合起来一样多；答对后再看算式',
      hint: 'replay',
      questions: [
        { id: 'b5-1', type: 'add', form: 'wood', a: 1, b: 2, answer: 3, prompt: '1 块木和 2 块木，合起来一共几块？' },
        { id: 'b5-2', type: 'add', form: 'wood', a: 2, b: 1, answer: 3, prompt: '2 块木和 1 块木，合起来一共几块？' },
        { id: 'b5-3', type: 'add', form: 'wood', a: 3, b: 2, answer: 5, prompt: '3 块木和 2 块木，合起来一共几块？' },
        { id: 'b5-4', type: 'add', form: 'dot', a: 2, b: 3, answer: 5, prompt: '2 个点和 3 个点，合起来一共几个点？' },
        { id: 'b5-5', type: 'add', form: 'dot', a: 3, b: 4, answer: 7, prompt: '3 个点和 4 个点，合起来一共几个点？' },
        { id: 'b5-6', type: 'add', form: 'dot', a: 4, b: 3, answer: 7, prompt: '4 个点和 3 个点，合起来一共几个点？' },
        { id: 'b5-7', type: 'add', form: 'digit', a: 5, b: 5, answer: 10, prompt: '5 和 5，合起来是几？' },
        { id: 'b5-8', type: 'add', form: 'digit', a: 7, b: 2, answer: 9, prompt: '7 和 2，合起来是几？' }
      ]
    },
    {
      id: 'B6', name: '10 以内减法', icon: '➖', skill: '先数剩下的木块或点子；答对后再把图和减法算式对上',
      hint: 'replay',
      questions: [
        { id: 'b6-1', type: 'sub', form: 'wood', a: 6, b: 2, answer: 4, prompt: '有 6 块木，拿走 2 块，还剩几块？' },
        { id: 'b6-2', type: 'sub', form: 'wood', a: 5, b: 3, answer: 2, prompt: '有 5 块木，拿走 3 块，还剩几块？' },
        { id: 'b6-3', type: 'sub', form: 'wood', a: 7, b: 3, answer: 4, prompt: '有 7 块木，拿走 3 块，还剩几块？' },
        { id: 'b6-4', type: 'sub', form: 'dot', a: 8, b: 2, answer: 6, prompt: '有 8 个点，拿走 2 个，还剩几个点？' },
        { id: 'b6-5', type: 'sub', form: 'dot', a: 9, b: 4, answer: 5, prompt: '有 9 个点，拿走 4 个，还剩几个点？' },
        { id: 'b6-6', type: 'sub', form: 'dot', a: 10, b: 6, answer: 4, prompt: '有 10 个点，拿走 6 个，还剩几个点？' },
        { id: 'b6-7', type: 'sub', form: 'digit', a: 10, b: 3, answer: 7, prompt: '10 减 3，等于几？' },
        { id: 'b6-8', type: 'sub', form: 'digit', a: 9, b: 2, answer: 7, prompt: '9 减 2，等于几？' }
      ]
    },
    {
      id: 'B7', name: '用起来', icon: '🏭', skill: '把分合、加减用到 6 张综合工单里：还差几块、每台一样多、多几块',
      hint: 'work',
      questions: [] // B7 的 6 道题就是 6 张综合工单，见 WORK_ORDERS
    }
  ];
  const B_BY_ID = {};
  B_STEPS.forEach(function (s) { B_BY_ID[s.id] = s; });
  B_STEPS.forEach(function (step) {
    if (step.id === 'B2') {
      step.questions.forEach(function (q) {
        const word = q.form === 'wood' ? '木块' : q.form === 'dot' ? '点子' : '数';
        q.prompt = '哪边的' + word + q.ask + '？';
        if (q.answer === 'same') q.doneSay = '一样多，答对啦！';
        else q.doneSay = '对啦，' + (q.answer === 'left' ? '左边' : '右边') + q.ask + '！';
      });
    }
    if (step.id === 'B5' || step.id === 'B6') {
      const opName = step.id === 'B5' ? '加' : '减';
      step.questions.forEach(function (q) { q.doneSay = q.a + ' ' + opName + ' ' + q.b + ' 等于 ' + q.answer + '，答对啦！'; });
    }
  });

  /* ---------------- 6 张综合工单（B7 的 6 道题） ---------------- */
  const WORK_ORDERS = [
    {
      id: 'w1', no: 1, name: '补料单', product: '森', icon: '木',
      recommend: false,
      tasks: [
        { id: 'w1-t1', kind: 'number', prompt: '要拼一个森，需要 3 块木。已经送来 1 块，还差几块？', answer: 2, doneSay: '答对啦！还差 2 块。我们把木料送来吧！' }
      ],
      hands: {
        kind: 'supply', item: '木', total: 3, have: 1, ch: '森',
        say: '还差两块木料。点一块木料，把它送到空位上。',
        finishSay: ['森，森林的森。', '成品入库！']
      }
    },
    {
      id: 'w2', no: 2, name: '平分单', product: '晶', icon: '日',
      recommend: false,
      tasks: [
        { id: 'w2-t1', kind: 'number', prompt: '6 块日料，分给 2 张装配台，每台一样多。每台分到几块？', answer: 3, doneSay: '答对啦！每台分到 3 块。我们把日料分到两张装配台上吧！' }
      ],
      hands: {
        kind: 'share', item: '日', total: 6, tables: 2, each: 3, ch: '晶',
        say: '点一块日料，再点一张装配台，把它放上去。两张台子要一样多哦。',
        finishSay: ['两个晶都拼好啦！', '晶，亮晶晶的晶。', '成品入库！']
      }
    },
    {
      id: 'w3', no: 3, name: '备料单', product: '林', icon: '木',
      recommend: false,
      tasks: [
        { id: 'w3-t1', kind: 'number', prompt: '每台要拼一个林，两张台子一共要几块木？', answer: 4, doneSay: '答对啦！一共要 4 块木。给两张台子送木料吧！' }
      ],
      hands: {
        kind: 'share', item: '木', total: 4, tables: 2, each: 2, ch: '林',
        say: '每台要两块木。点一块木料，再点一张台子，给两张台子都送够两块木。',
        finishSay: ['两台都拼出林啦！', '林，树林的林。', '成品入库！']
      }
    },
    {
      id: 'w4', no: 4, name: '加料单', product: '众', icon: '人',
      recommend: true,
      tasks: [
        { id: 'w4-t1', kind: 'char', prompt: '已经有 2 个人，他们合成了哪个字？', options: ['从', '众', '人', '林'], answer: '从' },
        { id: 'w4-t2', kind: 'char', prompt: '再来 1 个人，变成哪个字？', options: ['众', '从', '人', '木'], answer: '众' },
        { id: 'w4-t3', kind: 'number', prompt: '一共有几个人？', answer: 3, doneSay: '答对啦！一共有 3 个人。把最后一个人加进来吧！' }
      ],
      hands: {
        kind: 'addone', base: ['人', '人'], add: '人', ch: '众',
        say: '再来一个人，把这个人加进从里，会变成哪个字？点一下他试试！',
        finishSay: ['众，观众的众。', '成品入库！']
      }
    },
    {
      id: 'w5', no: 5, name: '拆件单', product: '明', icon: '明',
      recommend: true,
      tasks: [
        { id: 'w5-t1', kind: 'number', prompt: '明由 2 块部件拼成。拆下日，还剩几块？', answer: 1 },
        { id: 'w5-t2', kind: 'char', prompt: '剩的那块是什么字？', options: ['月', '日', '明', '朋'], answer: '月', doneSay: '对啦！剩下一块月。我们把日拆下来吧！' }
      ],
      hands: {
        kind: 'remove', parts: ['日', '月'], remove: '日', remain: '月', ch: '月',
        say: '点一下日，把它从明里拆下来。',
        finishSay: ['月，月亮的月。', '成品入库！']
      }
    },
    {
      id: 'w6', no: 6, name: '对料单', product: '品和明', icon: '口',
      recommend: false,
      tasks: [
        { id: 'w6-t1', kind: 'choice', prompt: '品要 3 个口，明要 2 块。哪个用的部件多？', options: ['品', '明', '一样多'], answer: '品' },
        { id: 'w6-t2', kind: 'number', prompt: '多几块？', answer: 1, doneSay: '答对啦，多 1 块。我们把它们的部件一一配对，看看多出来的是不是一块口。' }
      ],
      hands: {
        kind: 'pair', left: { ch: '品', parts: ['口', '口', '口'] }, right: { ch: '明', parts: ['日', '月'] }, extra: '口',
        say: '先点品的一块，再点明的一块，就能配成一对。配完以后，多出来的那一块在哪里？点一下它。',
        finishSay: ['对啦！品比明多一块。', '工单完成！']
      }
    }
  ];
  const WO_BY_ID = {};
  WORK_ORDERS.forEach(function (w) { WO_BY_ID[w.id] = w; });

  /* ---------------- B7 选做拓展（不算必做，不参与亮灯） ---------------- */
  const EXTS = [
    {
      id: 'ext-moreless', name: '多几块 · 少几块', icon: '⚖️', say: '选做小挑战：多几块，少几块。',
      questions: [
        { id: 'ext-ml-1', type: 'moreless', form: 'wood', left: 3, right: 2, prompt: '左边有 3 块木，右边有 2 块木。左边比右边多几块？', answer: 1, doneSay: '对啦，左边比右边多 1 块。' },
        { id: 'ext-ml-2', type: 'moreless', form: 'wood', left: 2, right: 5, prompt: '左边有 2 块木，右边有 5 块木。右边比左边多几块？', answer: 3, doneSay: '对啦，右边比左边多 3 块。' },
        { id: 'ext-ml-3', type: 'moreless', form: 'dot', left: 6, right: 4, prompt: '左边有 6 个点，右边有 4 个点。左边比右边多几个？', answer: 2, doneSay: '对啦，左边比右边多 2 个。' },
        { id: 'ext-ml-4', type: 'moreless', form: 'dot', left: 4, right: 4, prompt: '左边有 4 个点，右边有 4 个点。左边比右边多几个？', answer: 0, doneSay: '对啦，一样多，多 0 个。' },
        { id: 'ext-ml-5', type: 'moreless', form: 'dot', left: 8, right: 3, prompt: '左边有 8 个点，右边有 3 个点。右边比左边少几个？', answer: 5, doneSay: '对啦，右边比左边少 5 个。' },
        { id: 'ext-ml-6', type: 'moreless', form: 'dot', left: 7, right: 5, prompt: '左边有 7 个点，右边有 5 个点。左边比右边多几个？', answer: 2, doneSay: '对啦，左边比右边多 2 个。' }
      ]
    },
    {
      id: 'ext-ten', name: '凑十小挑战', icon: '✨', say: '选做小挑战：凑十。',
      questions: [
        { id: 'ext-ten-1', type: 'add', form: 'digit', a: 8, b: 2, answer: 10, prompt: '8 加 2，等于几？', doneSay: '8 加 2 等于 10，答对啦！' },
        { id: 'ext-ten-2', type: 'add', form: 'digit', a: 9, b: 1, answer: 10, prompt: '9 再添 1，就是几？', doneSay: '9 添上 1 就是 10，答对啦！' },
        { id: 'ext-ten-3', type: 'add', form: 'digit', a: 7, b: 3, answer: 10, prompt: '7 加 3，等于几？', doneSay: '7 加 3 等于 10，答对啦！' },
        { id: 'ext-ten-4', type: 'add', form: 'digit', a: 5, b: 5, answer: 10, prompt: '5 加 5，等于几？', doneSay: '5 加 5 等于 10，答对啦！' },
        { id: 'ext-ten-5', type: 'split', form: 'digit', total: 10, given: 9, answer: 1, prompt: '9 再添几就是 10？', doneSay: '对啦，9 再添 1 就是 10。' },
        { id: 'ext-ten-6', type: 'split', form: 'digit', total: 10, given: 6, answer: 4, prompt: '6 再加几就是 10？', doneSay: '对啦，6 再添 4 就是 10。' }
      ]
    },
    {
      id: 'ext-twins', name: '双胞胎算式 · 找朋友', icon: '👯', kind: 'twins',
      intro: '双胞胎算式找朋友。先点左边的一张算式卡，再在右边找出两个数换了位置、合起来总数一样的那一张。',
      doneSay: '四对双胞胎算式都找到朋友啦，真棒！',
      questions: [
        { id: 'ext-twin-1', type: 'twins', a: 1, b: 2, answer: 3, doneSay: '1 加 2 等于 3，答对啦！' },
        { id: 'ext-twin-2', type: 'twins', a: 2, b: 3, answer: 5, doneSay: '2 加 3 等于 5，答对啦！' },
        { id: 'ext-twin-3', type: 'twins', a: 3, b: 4, answer: 7, doneSay: '3 加 4 等于 7，答对啦！' },
        { id: 'ext-twin-4', type: 'twins', a: 7, b: 2, answer: 9, doneSay: '7 加 2 等于 9，答对啦！' }
      ]
    },
    {
      id: 'ext-share', name: '一样多小工坊 · 平均分', icon: '🧺', kind: 'share',
      intro: '一样多小工坊。把料盘里的木料或点心，一样多地分进每个筐里。点一下筐就放一个，点筐下面的拿回，可以把料拿回来重新分。',
      unevenSay: '每个筐要一样多哦。点筐下面的拿回，把料拿回来再调一调。',
      doneSay: '每一炉都分得一样多，小师傅真棒！',
      questions: [
        { id: 'ext-share-1', type: 'share', item: 'wood', total: 6, baskets: 2, each: 3, prompt: '6 块木料，一样多地分到 2 个筐里。', doneSay: '6 块木料，分到 2 个筐，每筐 3 块，一样多！' },
        { id: 'ext-share-2', type: 'share', item: 'dot', total: 8, baskets: 2, each: 4, prompt: '8 个点心，一样多地分到 2 个筐里。', doneSay: '8 个点心，分到 2 个筐，每筐 4 个，一样多！' },
        { id: 'ext-share-3', type: 'share', item: 'wood', total: 6, baskets: 3, each: 2, prompt: '6 块木料，一样多地分到 3 个筐里。', doneSay: '6 块木料，分到 3 个筐，每筐 2 块，一样多！' },
        { id: 'ext-share-4', type: 'share', item: 'dot', total: 9, baskets: 3, each: 3, prompt: '9 个点心，一样多地分到 3 个筐里。', doneSay: '9 个点心，分到 3 个筐，每筐 3 个，一样多！' }
      ]
    }
  ];
  const EXT_BY_ID = {};
  EXTS.forEach(function (e) { EXT_BY_ID[e.id] = e; });

  /* ---------------- 通用语音句子 ---------------- */
  const LINES = {
    home: '欢迎来到识字装配厂！',
    lineA: '字料线。合起来，拆开，认汉字。',
    lineB: '数料线。数一数，比一比，分与合，加减法。',
    gameIntro: '休息角。玩一会儿小游戏，给大脑放个假。',
    gameBubbleIntro: '戳泡泡。泡泡往上飘，看准就点破；戳得快，还会连破！',
    gameBubbleDone: '三波浪花全追上啦，真轻松！',
    gameMemoryIntro: '翻翻配对。一次翻两张零件卡，把一样的零件配成一对。',
    gameMemoryDone: '三关零件全配齐啦，好记性！',
    gameStackIntro: '叠高高。看准塔顶，点一下松爪，把积木轻轻放到塔上。',
    gameStackDone: '三座小塔全都叠好啦，真稳当！',
    partsIntro: '字料架。点一个字料，听一听它读什么。',
    locked: '这一阶还没有亮灯。先亮上一阶，或者请爸爸妈妈来解锁。',
    parentGate: '这里是家长页，请爸爸妈妈长按左下角的齿轮。',
    parentIn: '家长页。',
    workIntro: '综合工单。听题，答数，动手拼一拼，成品入库。',
    workOpen: '综合工单出现啦！选一张你喜欢的工单吧。',
    stepLit: '亮灯啦！这一阶完成了，可以上下一阶了。',
    stepAgain: '又练了一遍，真棒！',
    workDone: '工单完成！',
    store: '成品入库！',
    voiceTest: '声音没问题，我们出发吧！',
    voiceOff: '声音关掉啦。',
    voiceOn: '声音打开啦。',
    retry1: '不着急，再想一想。',
    retry2: '没关系，再听一遍，再试一试。',
    retry3: '轻轻地再试一次吧。',
    countAll: '一共这么多，选一选数字吧。',
    opChoose: '想好了，就点下面的答案。',
    opNumber: '想好了，就点下面的数字。',
    opWorkChar: '想好了，就点下面正确的字。',
    opCount: '点一个，数一个，数完再选下面的数字。',
    opCompare: '想好了，就点下面的左边、右边，或者一样多。',
    opDrag: '把料拖进筐里，或者点一下料，把它放进筐里。也可以直接点下面的数字。',
    opSplit: '数一数，还差几个？想好了就点下面的数字。',
    opCalc: '看木块和点子，点一个数一个。想好了，就点下面的数字卡。答对后有算式。',
    opNext: '要继续，就点绿色的按钮。',
    pairPicked: '选好啦。再点另一边的一块，配成一对。',
    pairCanceled: '取消这一块啦，重新点一块吧。',
    pairOneDone: '配成一对啦！再配一对。',
    pairReady: '都配好啦！多出来的一块在哪里？点一下它。',
    notEqual: '两张台子要一样多哦，再调一调。',
    pickFirst: '先点一块料，再点一张装配台。',
    extDone: '选做小挑战完成啦，真了不起！',
    allWorkDone: '六张综合工单都做完啦，真了不起！',
    addSwap: '两堆换一换，合起来还是一样多。'
  };
  const PRAISE = ['太棒了！', '答对啦！', '真厉害！', '好眼力！'];
  const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  /* ---------------- 给语音生成器 / 测试用：所有可能念到的句子 ---------------- */
  function collectVoiceTexts() {
    const out = [];
    const add = function (s) { if (typeof s === 'string' && s.trim()) out.push(s.trim()); };
    PART_LIST.forEach(function (p) { add(PARTS[p].read); });
    GROUPS.forEach(function (g) { add(g.say); });
    CHARS.forEach(function (c) { add(c.read); });
    A_QUESTIONS.forEach(function (q) { add(q.prompt); });
    B_STEPS.forEach(function (step) {
      step.questions.forEach(function (q) { add(q.prompt); add(q.doneSay); });
    });
    CN_NUM.slice(1, 11).forEach(add);
    WORK_ORDERS.forEach(function (w) {
      w.tasks.forEach(function (t) { add(t.prompt); add(t.doneSay); });
      add(w.hands.say);
      (w.hands.finishSay || []).forEach(add);
    });
    EXTS.forEach(function (e) {
      if (e.kind === 'share') return;
      add(e.say);
      e.questions.forEach(function (q) { add(q.prompt); add(q.doneSay); });
    });
    Object.keys(LINES).forEach(function (k) { add(LINES[k]); });
    PRAISE.forEach(add);
    EXTS.forEach(function (e) {
      if (e.kind === 'share') return;
      add(e.intro); add(e.doneSay);
    });
    const shareExt = EXT_BY_ID['ext-share'];
    if (shareExt) {
      add(shareExt.intro); add(shareExt.doneSay); add(shareExt.unevenSay);
      shareExt.questions.forEach(function (q) { add(q.prompt); add(q.doneSay); });
    }
    return uniq(out);
  }

  /* ---------------- 导出一份总表 ---------------- */
  const DATA = {
    GROUPS: GROUPS, GROUP_BY_ID: GROUP_BY_ID,
    PARTS: PARTS, PART_LIST: PART_LIST,
    CHARS: CHARS, CHAR: CHAR, CHARS_BY_GROUP: CHARS_BY_GROUP,
    A_QUESTIONS: A_QUESTIONS, A_BY_ID: A_BY_ID, A_BY_CHAR: A_BY_CHAR,
    B_STEPS: B_STEPS, B_BY_ID: B_BY_ID,
    WORK_ORDERS: WORK_ORDERS, WO_BY_ID: WO_BY_ID,
    EXTS: EXTS, EXT_BY_ID: EXT_BY_ID,
    LINES: LINES, PRAISE: PRAISE, CN_NUM: CN_NUM,
    collectVoiceTexts: collectVoiceTexts,
    hashStr: hashStr, mulberry32: mulberry32
  };
  root.ZSZP_DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
