/* 识字装配厂 v0.1 · 规则层（纯函数，不碰 DOM，可在 Node 里测）
 * 存档 · 亮灯 · 解锁 · 下一站
 */
(function (root) {
  'use strict';
  const D = root.ZSZP_DATA;
  if (!D) throw new Error('logic.js 需要先加载 data.js');

  const STORAGE_KEY = 'zszp.v0.1';
  const BACKUP_KEY = STORAGE_KEY + '.corrupt-backup';

  function newState() {
    return {
      v: 1,
      aSolved: {},   // "a-add-林": true
      bSolved: {},   // "b1-1": true
      woDone: {},    // "w1": true
      extSolved: {}, // "ext-ml-1": true
      openAll: false,
      mute: false,
      voice: 'pack', // 'pack' 内置离线语音 | 'sys' 系统语音
      firstHome: false
    };
  }

  function isPlainObject(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function sanitize(raw) {
    const s = newState();
    if (!isPlainObject(raw)) return s;
    ['aSolved', 'bSolved', 'woDone', 'extSolved'].forEach(function (k) {
      if (isPlainObject(raw[k])) {
        Object.keys(raw[k]).forEach(function (id) { if (raw[k][id]) s[k][id] = true; });
      }
    });
    s.openAll = !!raw.openAll;
    s.mute = !!raw.mute;
    s.voice = raw.voice === 'sys' ? 'sys' : 'pack';
    s.firstHome = !!raw.firstHome;
    return s;
  }

  /* 读存档时把"没有、正常、损坏、读不了"分清楚，界面才能如实告诉家长。 */
  function readState(storage) {
    if (!storage) return { status: 'unavailable', state: newState(), raw: null };
    let rawText;
    try { rawText = storage.getItem(STORAGE_KEY); }
    catch (e) { return { status: 'unavailable', state: newState(), raw: null }; }
    if (rawText == null || rawText === '') return { status: 'empty', state: newState(), raw: null };
    try {
      const parsed = JSON.parse(rawText);
      if (!isPlainObject(parsed)) return { status: 'corrupt', state: newState(), raw: rawText };
      return { status: 'ok', state: sanitize(parsed), raw: rawText };
    } catch (e) {
      return { status: 'corrupt', state: newState(), raw: rawText };
    }
  }

  function loadState(storage) {
    return readState(storage).state;
  }

  /* 返回是否真的写进去了，调用方据此提示"未保存"或重试。 */
  function saveState(storage, S) {
    try {
      if (!storage) return false;
      storage.setItem(STORAGE_KEY, JSON.stringify(S));
      return true;
    } catch (e) { return false; }
  }

  /* 坏档不直接丢：先原样另存一份，再允许用新档继续玩。 */
  function backupCorrupt(storage, rawText) {
    if (!storage || rawText == null) return false;
    try { storage.setItem(BACKUP_KEY, String(rawText)); return true; }
    catch (e) { return false; }
  }

  /* ---------- 查询 ---------- */
  function stepOf(stepId) { return D.B_BY_ID[stepId] || null; }

  function stepQuestionIds(stepId) {
    if (stepId === 'B7') return D.WORK_ORDERS.map(function (w) { return w.id; });
    const step = stepOf(stepId);
    return step ? step.questions.map(function (q) { return q.id; }) : [];
  }

  function isStepLit(S, stepId) {
    if (stepId === 'B7') return D.WORK_ORDERS.every(function (w) { return !!S.woDone[w.id]; });
    const step = stepOf(stepId);
    if (!step || !step.questions.length) return false;
    return step.questions.every(function (q) { return !!S.bSolved[q.id]; });
  }

  function solvedCount(S, stepId) {
    if (stepId === 'B7') return D.WORK_ORDERS.filter(function (w) { return !!S.woDone[w.id]; }).length;
    return stepQuestionIds(stepId).filter(function (id) { return !!S.bSolved[id]; }).length;
  }

  function practicedChars(S) {
    let n = 0;
    D.CHARS.forEach(function (c) {
      const qs = D.A_BY_CHAR[c.ch] || [];
      if (qs.some(function (q) { return !!S.aSolved[q.id]; })) n++;
    });
    return n;
  }

  /* 走到了 A 线后面：24 个字都至少练过一道 */
  function aLineDone(S) { return practicedChars(S) >= D.CHARS.length; }

  /* 综合工单 / B7 出现条件：加法、减法都亮灯（可以穿插做）或 A 线后面；家长可全部解锁 */
  function isWorkOpen(S) { return !!(S.openAll || (isStepLit(S, 'B5') && isStepLit(S, 'B6')) || aLineDone(S)); }

  function isStepOpen(S, stepId) {
    if (S.openAll) return true;
    if (stepId === 'B1') return true;
    if (stepId === 'B7') return isWorkOpen(S);
    if (stepId === 'B6') return isStepLit(S, 'B4');
    const idx = D.B_STEPS.findIndex(function (s) { return s.id === stepId; });
    if (idx <= 0) return false;
    return isStepLit(S, D.B_STEPS[idx - 1].id);
  }

  function firstOpenStep(S) {
    // 当前正走到的台阶：第一个已解锁、还没亮灯的；全亮之后从 B1 重新走
    for (let i = 0; i < D.B_STEPS.length; i++) {
      if (isStepOpen(S, D.B_STEPS[i].id) && !isStepLit(S, D.B_STEPS[i].id)) return D.B_STEPS[i].id;
    }
    return 'B1';
  }

  /* ---------- 做题队列：优先没做过的，全部做过就整阶重练 ---------- */
  function stepQueue(S, stepId) {
    const step = stepOf(stepId);
    if (!step) return [];
    const fresh = step.questions.filter(function (q) { return !S.bSolved[q.id]; });
    return fresh.length ? fresh : step.questions.slice();
  }

  function extQueue(S, extId) {
    const ext = D.EXT_BY_ID[extId];
    if (!ext) return [];
    const fresh = ext.questions.filter(function (q) { return !S.extSolved[q.id]; });
    return fresh.length ? fresh : ext.questions.slice();
  }

  /* 同一组里，同题型的下一道（用于 A 线“再玩一个”）
   * 一个字可能不止一道减法题（妈 − 女、妈 − 马……），所以按“题”轮，
   * 不止按“字”轮；优先换到还没做对的那一道，全都做对就按顺序再练。 */
  function nextAQuestion(S, q) {
    const chars = D.CHARS_BY_GROUP[q.group] || [];
    const pool = [];
    chars.forEach(function (c) {
      const qs = D.A_BY_CHAR[c.ch] || [];
      qs.forEach(function (x) { if (x.kind === q.kind) pool.push(x); });
    });
    if (!pool.length) return null;
    const at = pool.findIndex(function (x) { return x.id === q.id; });
    if (at < 0) return pool[0];
    for (let k = 1; k <= pool.length; k++) {
      const cand = pool[(at + k) % pool.length];
      if (!S.aSolved[cand.id]) return cand;
    }
    return pool[(at + 1) % pool.length] || null;
  }

  /* ---------- 记录 ---------- */
  function markA(S, qid) { S.aSolved[qid] = true; return S; }
  function markB(S, qid) { S.bSolved[qid] = true; return S; }
  function markWO(S, woid) { S.woDone[woid] = true; return S; }
  function markExt(S, qid) { S.extSolved[qid] = true; return S; }

  function checkAnswer(q, value) {
    // B1 数一数题的正确答案存在 count 字段里，其余题在 answer 字段里。
    const expected = q.answer != null ? q.answer : q.count;
    return String(value) === String(expected);
  }

  function resetProgress(S) {
    const s = newState();
    s.openAll = S.openAll;
    s.mute = S.mute;
    s.voice = S.voice;
    s.firstHome = S.firstHome;
    return s;
  }

  /* ---------- 给界面用的小挑句 ---------- */
  function praiseFor(seed) {
    const n = D.hashStr(String(seed || '')) % D.PRAISE.length;
    return D.PRAISE[n];
  }
  function retryFor(seed) {
    const keys = ['retry1', 'retry2', 'retry3'];
    const n = D.hashStr(String(seed || '')) % keys.length;
    return D.LINES[keys[n]];
  }
  function numWord(n) { return D.CN_NUM[n] || String(n); }

  root.ZSZP_LOGIC = {
    STORAGE_KEY: STORAGE_KEY,
    BACKUP_KEY: BACKUP_KEY,
    newState: newState,
    sanitize: sanitize,
    readState: readState,
    loadState: loadState,
    saveState: saveState,
    backupCorrupt: backupCorrupt,
    stepOf: stepOf,
    stepQuestionIds: stepQuestionIds,
    isStepLit: isStepLit,
    solvedCount: solvedCount,
    practicedChars: practicedChars,
    aLineDone: aLineDone,
    isWorkOpen: isWorkOpen,
    isStepOpen: isStepOpen,
    firstOpenStep: firstOpenStep,
    stepQueue: stepQueue,
    extQueue: extQueue,
    nextAQuestion: nextAQuestion,
    markA: markA,
    markB: markB,
    markWO: markWO,
    markExt: markExt,
    checkAnswer: checkAnswer,
    resetProgress: resetProgress,
    praiseFor: praiseFor,
    retryFor: retryFor,
    numWord: numWord
  };
})(typeof window !== 'undefined' ? window : globalThis);
