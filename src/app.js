/* 识字装配厂 v0.1 · 界面层
 * 全部界面都在这一个文件里：首页（一厂两线）→ A 线字表/题型 → 题目
 * → B 线台阶 → 综合工单 → 家长页。
 * 规则在 logic.js，内容在 data.js，语音由 build.mjs 内嵌成 ZSZP_AUDIO（离线版）
 * 或输出成 ZSZP_AUDIO_FILES + audio/*.mp3（在线版，用到哪条加载哪条）。
 */
(function () {
  'use strict';

  const D = window.ZSZP_DATA;
  const L = window.ZSZP_LOGIC;
  const AUDIO = window.ZSZP_AUDIO || {};
  const AUDIO_FILES = window.ZSZP_AUDIO_FILES || {};
  const AUDIO_BASE = typeof window.ZSZP_AUDIO_BASE === 'string' ? window.ZSZP_AUDIO_BASE : 'audio/';
  const AUDIO_EXTERNAL = Object.keys(AUDIO_FILES).length > 0;
  const SILENT = !!window.__ZSZP_TEST__;
  const app = document.getElementById('app');
  const storage = (function () {
    try { return window.localStorage; } catch (e) { return null; }
  })();

  const firstRead = L.readState(storage);
  let S = firstRead.state;
  let lastRaw = firstRead.status === 'ok' ? firstRead.raw : null;
  /* 读到坏档时保存原文；只有备份真的写进去了，才允许用新档覆盖主存档。 */
  let backupRaw = firstRead.status === 'corrupt' ? firstRead.raw : null;
  /* '' 正常 | 'corrupt' 坏档已备份 | 'backup' 坏档但备份失败 | 'unavailable' 读不了 | 'write' 写不进 */
  let storageProblem = '';
  if (firstRead.status === 'corrupt') storageProblem = L.backupCorrupt(storage, backupRaw) ? 'corrupt' : 'backup';
  else if (firstRead.status === 'unavailable') storageProblem = 'unavailable';
  let view = { name: 'home' };
  let hintTimer = 0;
  let toastTimer = 0;
  let parentHoldTimer = 0;
  let parentHoldFired = false;
  let dragState = null;
  let gameTimer = 0;
  let gameTicker = 0;
  const gameTimers = [];
  const spokenLog = [];

  /* ============================================================
   * 小图标（内联 SVG，不依赖网络）
   * ============================================================ */
  const ICON = {
    back: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 4.5 7.5 12 15 19.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="M15.5 8.2a5.2 5.2 0 0 1 0 7.6M18.3 5.6a9 9 0 0 1 0 12.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    mute: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="m15.5 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    replay: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M19 4v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm8.3 4.9v-2.2l-1.9-.5a6.5 6.5 0 0 0-.7-1.7l1-1.7-1.5-1.5-1.7 1a6.6 6.6 0 0 0-1.8-.7L13.2 4h-2.2l-.5 1.9a6.6 6.6 0 0 0-1.8.7l-1.7-1-1.5 1.5 1 1.7a6.5 6.5 0 0 0-.7 1.7L4 10.9v2.2l1.9.5c.2.6.4 1.2.7 1.7l-1 1.7 1.5 1.5 1.7-1c.5.3 1.1.5 1.8.7l.5 1.9h2.2l.5-1.9a6.6 6.6 0 0 0 1.8-.7l1.7 1 1.5-1.5-1-1.7c.3-.5.5-1.1.7-1.7l1.9-.5Z" fill="currentColor"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="3" fill="currentColor"/><path d="M8 10V8a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* ============================================================
   * 休息角：单纯好玩的小游戏。没有输赢，不记分，不写进学习存档。
   * ============================================================ */
  const GAMES = [
    { id: 'bubble', name: '戳泡泡', tag: '泡泡往上飘，连破更响' },
    { id: 'memory', name: '翻翻配对', tag: '认零件配对，一关比一关多' },
    { id: 'stack', name: '叠高高', tag: '看准塔顶松爪，歪了会晃倒' }
  ];
  const GAME_ICONS = {
    bubble: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="17" cy="30" r="12" fill="#8fd3ef"/><circle cx="34" cy="15" r="8" fill="#ffd36e"/><circle cx="13" cy="25" r="3" fill="#fff" opacity=".8"/><circle cx="32" cy="12" r="2" fill="#fff" opacity=".8"/><circle cx="21" cy="35" r="2" fill="#fff" opacity=".5"/></svg>',
    memory: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="14" width="19" height="26" rx="5" fill="#f6b87c" transform="rotate(-8 14 27)"/><rect x="21" y="9" width="19" height="26" rx="5" fill="#9fc7e8" transform="rotate(7 30 22)"/><path d="m30 16 1.9 3.8 4.2.6-3 3 .7 4.1-3.8-2-3.8 2 .7-4.1-3-3 4.2-.6z" fill="#fff"/></svg>',
    stack: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="29" width="30" height="10" rx="4" fill="#e8a45c"/><rect x="12" y="19" width="25" height="10" rx="4" fill="#7dc58d"/><rect x="9" y="9" width="22" height="10" rx="4" fill="#f1c45c"/></svg>'
  };

  /* ============================================================
   * 语音：内置语音包优先（离线版是 text → data URI；在线版是 text → audio/*.mp3）；
   * 没有对应录音时退回系统 speechSynthesis。全部静默失败都不拦游戏。
   * ============================================================ */
  const Speech = (function () {
    let turn = 0;
    let audioEl = null;
    let ttsKeep = null;
    let qTimer = 0;
    let ttsTimer = 0;
    let ttsToken = 0;
    let zhVoice = null;
    const WARM = /Xiaoshuang|Xiaoxiao|晓晓|Xiaoyi|晓伊|Xiaohan|Xiaomo|Xiaorui|Xiaozhen|Xiaoyan|Ting-?Ting|婷婷|Mei-?Jia|美佳|Hiu|Google|儿童|child|story/i;
    const STIFF = /Huihui|慧慧|Kangkang|康康|Yaoyao|瑶瑶|David|Mark|Zhiwei|志伟|Yunxi|云希|Yunyang|云扬|Yunjian|云健|male|男声/i;

    function ttsAvailable() {
      return !SILENT && typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
    }
    function nameOf(v) { return ((v && v.name) || '') + ' ' + ((v && v.voiceURI) || ''); }
    function pick() {
      if (!ttsAvailable()) return;
      let vs = [];
      try { vs = window.speechSynthesis.getVoices() || []; } catch (e) { vs = []; }
      const zh = vs.filter(function (v) { return /^zh/i.test(v.lang || '') || /Chinese|中文|普通话|國語|国语/i.test(v.name || ''); });
      let best = null, bestScore = -99;
      zh.forEach(function (v) {
        const n = nameOf(v);
        let sc = 0;
        if (WARM.test(n)) sc += 3;
        if (STIFF.test(n)) sc -= 4;
        if (v.localService !== false) sc += 2;
        if (/^zh/i.test(v.lang || '')) sc += 1;
        if (sc > bestScore) { bestScore = sc; best = v; }
      });
      zhVoice = best;
    }
    if (ttsAvailable()) {
      pick();
      try { window.speechSynthesis.onvoiceschanged = pick; } catch (e) {}
      setTimeout(pick, 300); setTimeout(pick, 1500);
    }

    function stopTts() { if (ttsAvailable()) { try { window.speechSynthesis.cancel(); } catch (e) {} } }
    function stop() {
      turn++;
      ttsToken++;
      clearTimeout(qTimer);
      clearTimeout(ttsTimer);
      ttsTimer = 0;
      if (audioEl) { try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) {} audioEl = null; }
      stopTts();
    }
    function audioSrc(text) {
      if (Object.prototype.hasOwnProperty.call(AUDIO, text)) return AUDIO[text];
      if (Object.prototype.hasOwnProperty.call(AUDIO_FILES, text)) return AUDIO_BASE + AUDIO_FILES[text];
      return '';
    }
    function hasAudio(text) { return !!audioSrc(text); }
    function playFile(text, done, onFail) {
      const src = audioSrc(text);
      if (!src) { if (onFail) onFail(); else done(); return; }
      let fin = false, a = null, guard = 0;
      const finish = function (failed) {
        if (fin) return; fin = true; clearTimeout(guard);
        if (audioEl === a) audioEl = null;
        if (failed && onFail) onFail(); else done();
      };
      try { a = new window.Audio(src); } catch (e) { finish(true); return; }
      audioEl = a;
      try { a.preload = 'auto'; } catch (e) {}
      a.addEventListener('ended', function () { finish(false); }, { once: true });
      a.addEventListener('error', function () { finish(true); }, { once: true });
      guard = setTimeout(function () { finish(true); }, Math.min(25000, 3000 + text.length * 340));
      try {
        const p = a.play();
        if (p && p.catch) p.catch(function () { finish(true); });
      } catch (e) { finish(true); }
    }
    function speakTts(text, done, onFail) {
      // 没有中文声音就不要让浏览器拿英文/默认声音硬读
      if (!ttsAvailable() || !zhVoice) { if (onFail) onFail(); else done(); return; }
      let u, fin = false, guard = 0;
      const my = ++ttsToken;
      try { u = new window.SpeechSynthesisUtterance(text); } catch (e) { if (onFail) onFail(); else done(); return; }
      const finish = function (failed) {
        if (fin) return; fin = true;
        clearTimeout(guard);
        // 只清理自己这一轮的延迟器：被 cancel 的旧朗读稍后触发 onend/onerror 时，
        // 不能把紧接着排队的新朗读也一并清掉。
        if (my === ttsToken) { clearTimeout(ttsTimer); ttsTimer = 0; }
        // 当前这条系统朗读报错/没出声时，交回给内置录音；过期或被 stop() 取消的旧朗读不回退。
        if (failed && onFail && my === ttsToken) onFail(); else done();
      };
      u.lang = 'zh-CN'; u.rate = 0.92; u.pitch = 1.12; u.volume = 1;
      if (zhVoice) u.voice = zhVoice;
      u.onend = function () { finish(false); };
      u.onerror = function () { finish(true); };
      ttsKeep = u;
      guard = setTimeout(function () { finish(true); }, 1800 + text.length * 330);
      try { window.speechSynthesis.cancel(); } catch (e) {}
      clearTimeout(ttsTimer);
      ttsTimer = setTimeout(function () {
        ttsTimer = 0;
        if (my !== ttsToken || !ttsAvailable() || !zhVoice || fin) { finish(); return; }
        try { window.speechSynthesis.speak(u); } catch (e) { finish(true); }
      }, 60);
    }
    function playOne(text, done) {
      if (S.mute) { done(); return; }
      const sys = ttsAvailable() && !!zhVoice;
      if (S.voice === 'sys' && sys) {
        const mine = turn;
        speakTts(text, done, function () {
          if (mine !== turn) return;
          // 系统朗读卡住/报错时先收掉它，免得它稍后又开口和内置录音叠在一起。
          try { window.speechSynthesis.cancel(); } catch (e) {}
          if (hasAudio(text)) playFile(text, done); else done();
        });
        return;
      }
      if (hasAudio(text)) {
        const mine = turn;
        /* 录音放不出来（解码失败、自动播放被拦、超时）时，用中文系统声音接着读；
         * 已经被 stop()/新的朗读取代的旧录音不准回退，避免迟到的声音。 */
        playFile(text, done, function () {
          if (mine !== turn) return;
          if (sys) speakTts(text, done); else done();
        });
        return;
      }
      if (sys) { speakTts(text, done); return; }
      done();
    }
    function saySeq(texts, cb) {
      stop();
      const mine = turn;
      if (!texts || !texts.length) { if (cb) cb(); return; }
      if (S.mute) { if (cb) cb(); return; }
      texts.forEach(function (t) { if (t) spokenLog.push(t); });
      if (SILENT) { if (cb) setTimeout(function () { if (turn === mine && cb) cb(); }, 0); return; }
      let i = 0;
      const next = function () {
        if (mine !== turn) return;
        if (i >= texts.length) { if (cb) cb(); return; }
        const text = texts[i++];
        playOne(text, function () {
          if (mine !== turn) return;
          qTimer = setTimeout(next, 120);
        });
      };
      next();
    }
    function say(text, cb) { saySeq([text], cb); }
    return {
      say: say, saySeq: saySeq, stop: stop,
      ttsAvailable: ttsAvailable,
      zhName: function () { return zhVoice ? (zhVoice.name || '中文') : ''; },
      voiceCount: function () { return new Set(Object.keys(AUDIO).concat(Object.keys(AUDIO_FILES))).size; }
    };
  })();

  /* ============================================================
   * 音效（WebAudio，无素材）
   * ============================================================ */
  const SFX = (function () {
    let ac = null;
    function ctx() {
      if (SILENT || S.mute) return null;
      try {
        if (!ac) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          ac = new AC();
        }
        if (ac.state === 'suspended') { const p = ac.resume(); if (p && p.catch) p.catch(function () {}); }
        return ac;
      } catch (e) { return null; }
    }
    function tone(freq, dur, type, vol, delay, slideTo) {
      const c = ctx(); if (!c) return;
      try {
        const o = c.createOscillator(), g = c.createGain();
        const t = c.currentTime + (delay || 0);
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + dur + 0.03);
      } catch (e) {}
    }
    return {
      unlock: function () { ctx(); },
      tap: function () { tone(520, 0.07, 'sine', 0.09, 0, 640); },
      good: function () { tone(523.25, 0.16, 'triangle', 0.1, 0); tone(659.25, 0.16, 'triangle', 0.1, 0.11); tone(783.99, 0.24, 'triangle', 0.11, 0.22); },
      soft: function () { tone(220, 0.15, 'sine', 0.07, 0, 180); },
      lamp: function () { tone(659.25, 0.2, 'triangle', 0.1, 0); tone(987.77, 0.34, 'triangle', 0.1, 0.16); },
      merge: function () { tone(392, 0.12, 'triangle', 0.09, 0); tone(587.33, 0.16, 'triangle', 0.09, 0.1); tone(783.99, 0.26, 'triangle', 0.11, 0.2); },
      pop: function (combo) { const n = Math.min(8, Math.max(1, combo || 1)); tone(470 + n * 55, 0.085, 'sine', 0.11, 0, 760 + n * 70); },
      sparkle: function () { tone(1318.5, 0.12, 'triangle', 0.06, 0); tone(1760, 0.18, 'triangle', 0.05, 0.06); },
      stack: function (n) { tone(175 + Math.min(n || 1, 7) * 15, 0.11, 'sine', 0.12, 0, 125); },
      tumble: function () { tone(270, 0.3, 'triangle', 0.07, 0, 110); tone(145, 0.32, 'sawtooth', 0.035, 0.07, 75); }
    };
  })();

  /* ============================================================
   * 通用小工具
   * ============================================================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function $(sel) { return app.querySelector(sel); }
  function $all(sel) { return Array.prototype.slice.call(app.querySelectorAll(sel)); }
  function save() {
    if (storageProblem === 'backup') {
      // 上次备份可能只是暂时失败（例如刚好空间满）：这次先重试备份，成功后才允许写新档。
      if (!L.backupCorrupt(storage, backupRaw)) {
        toast('本次进度未保存：原存档备份失败，请家长先检查浏览器存储空间', 6000);
        return false;
      }
      storageProblem = 'corrupt';
    }
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) ok = L.saveState(storage, S);
    if (ok) {
      try { lastRaw = JSON.stringify(S); } catch (e) { lastRaw = null; }
      storageProblem = '';
      return true;
    }
    storageProblem = 'write';
    toast('本次进度未保存：请让家长检查浏览器的存储设置', 6000);
    return false;
  }
  /* 别的标签页写了新存档：这边读回来，不拿旧快照覆盖。 */
  function syncFromStorage() {
    if (!storage) return false;
    const now = L.readState(storage);
    if (now.status === 'ok') {
      if (now.raw === lastRaw) return false;
      S = now.state;
      lastRaw = now.raw;
      storageProblem = '';
      return true;
    }
    if (now.status === 'empty') {
      if (lastRaw === null) return false;
      S = L.newState();
      lastRaw = null;
      storageProblem = '';
      return true;
    }
    if (now.status === 'corrupt') {
      /* 页面开着时也可能有别的页面/插件把主档写坏：先备份原文，绝不直接覆盖。 */
      if (now.raw === lastRaw) {
        /* 同一份坏档上次备份失败：存储空间若已恢复，借这次同步把备份补上。 */
        if (storageProblem !== 'backup' || !backupRaw || !L.backupCorrupt(storage, backupRaw)) return false;
        storageProblem = 'corrupt';
        return true;
      }
      lastRaw = now.raw;
      backupRaw = now.raw;
      storageProblem = L.backupCorrupt(storage, backupRaw) ? 'corrupt' : 'backup';
      return true;
    }
    return false;
  }
  function storageStatusText() {
    if (storageProblem === 'corrupt') return '原存档格式异常，已把原内容另存到备份；当前页面上的进度先保留，下一次保存会写回这台设备。';
    if (storageProblem === 'backup') return '原存档格式异常且备份失败。为避免丢失，暂不写入新进度；请家长检查浏览器存储空间后再试。';
    if (storageProblem === 'unavailable') return '存档不可用：这个浏览器没有提供本地存储，本次进度只保留在当前页面。';
    if (storageProblem === 'write') return '存档不可用：刚才的进度没有写进这台设备。请家长检查浏览器存储设置（或是否在无痕模式、空间已满）。';
    return '存档正常：进度写在这台设备的浏览器里。';
  }
  /* 存储空间可能在页面开着时被腾出来：回到页面时若备份还欠着，先补备份，下一次保存再写回主档。 */
  function retryPendingBackup() {
    if (storageProblem !== 'backup' || !backupRaw) return;
    if (!L.backupCorrupt(storage, backupRaw)) return;
    storageProblem = 'corrupt';
    if (view.name === 'parent') render();
    toast('已把原存档另存到备份，下一次保存会写回这台设备', 4500);
  }
  window.addEventListener('focus', retryPendingBackup);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) retryPendingBackup(); });
  function clearHint() { if (hintTimer) { clearInterval(hintTimer); hintTimer = 0; } }
  function toast(msg, ms) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }
  function shakeEl(el) {
    if (!el) return;
    el.classList.remove('shake');
    /* 强制重排后再加，连点也能晃 */
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(function () { if (el && el.classList) el.classList.remove('shake'); }, 520);
  }
  function show(v) {
    Speech.stop();
    clearHint();
    clearGameTimers();
    view = v;
    render();
  }
  function clearGameTimers() {
    clearTimeout(gameTimer);
    gameTimer = 0;
    if (gameTicker) { clearInterval(gameTicker); gameTicker = 0; }
    while (gameTimers.length) clearTimeout(gameTimers.pop());
  }
  /* 休息角的延迟动作统一登记，离开游戏时一次清干净。 */
  function gameLater(fn, ms) {
    const id = setTimeout(function () {
      const i = gameTimers.indexOf(id);
      if (i >= 0) gameTimers.splice(i, 1);
      fn();
    }, ms);
    gameTimers.push(id);
    return id;
  }
  function startGameTicker(fn, ms) {
    if (gameTicker) clearInterval(gameTicker);
    gameTicker = setInterval(fn, ms);
  }

  function topbar(title, backAct, opts) {
    opts = opts || {};
    return '<header class="topbar"' + (opts.headAttrs || '') + '>'
      + '<button class="tb-btn back" data-act="' + backAct + '"' + (opts.backAttrs || '') + ' aria-label="返回">' + ICON.back + '<span>返回</span></button>'
      + '<div class="tb-title" tabindex="-1">' + esc(title) + '</div>'
      + '<div class="tb-right">'
      + (opts.say === false ? '' : '<button class="tb-btn icon" data-act="say-prompt" data-fkey="topbar-say" aria-label="再听一遍" title="再听一遍">' + ICON.replay + '</button>')
      + muteBtn()
      + '</div></header>';
  }
  function muteBtn() {
    return '<button class="tb-btn icon mute-btn' + (S.mute ? ' muted' : '') + '" data-act="mute" aria-label="' + (S.mute ? '打开声音' : '静音') + '" aria-pressed="' + (S.mute ? 'true' : 'false') + '" title="' + (S.mute ? '打开声音' : '静音') + '">' + (S.mute ? ICON.mute : ICON.speaker) + '</button>';
  }
  function promptCard(text) {
    return '<div class="prompt-card"><button class="prompt-say" data-act="say-prompt" data-fkey="prompt-say" aria-label="再听一遍">' + ICON.speaker + '</button><p class="prompt-text" tabindex="-1" aria-live="polite" aria-atomic="true">' + esc(text) + '</p></div>';
  }
  function woDisplay(wo) { return wo.id === 'w6' ? '品 · 明' : wo.product; }
  function woCard(wo) {
    const done = !!S.woDone[wo.id];
    return '<button class="wo-card' + (done ? ' is-done' : '') + '" data-act="go-work" data-wo="' + wo.id + '">'
      + '<span class="wo-no">#' + wo.no + '</span>'
      + '<span class="wo-prod">' + esc(woDisplay(wo)) + '</span>'
      + '<span class="wo-name">' + esc(wo.name + ' · ' + wo.product) + '</span>'
      + (wo.recommend && !done ? '<span class="wo-flag">先试这张</span>' : '')
      + (done ? '<span class="wo-stamp">' + ICON.check + '</span>' : '')
      + '</button>';
  }
  function extCard(ext) {
    const done = ext.questions.every(function (q) { return !!S.extSolved[q.id]; });
    const n = ext.questions.filter(function (q) { return !!S.extSolved[q.id]; }).length;
    let pips = '';
    for (let i = 0; i < ext.questions.length; i++) pips += '<i class="' + (i < n ? 'on' : '') + '"></i>';
    return '<button class="ext-card' + (done ? ' is-done' : '') + '" data-act="start-ext" data-ext="' + ext.id + '">'
      + '<span class="ext-ico" aria-hidden="true">' + ext.icon + '</span>'
      + '<span class="ext-info"><b>' + esc(ext.name) + '</b><small>' + (ext.kind === 'twins' ? '找朋友 · 不算必做' : (ext.kind === 'share' ? '平均分 · 不算必做' : '选做 · 不算必做')) + '</small><span class="ext-pips">' + pips + '</span></span>'
      + (done ? '<span class="wo-stamp">' + ICON.check + '</span>' : '')
      + '</button>';
  }
  function gameCard(g) {
    return '<button class="game-card game-card-' + g.id + '" data-act="start-game" data-game="' + g.id + '">'
      + '<span class="game-ico" aria-hidden="true">' + GAME_ICONS[g.id] + '</span>'
      + '<span class="game-info"><b>' + esc(g.name) + '</b><small>' + esc(g.tag) + '</small></span>'
      + '</button>';
  }

  /* ============================================================
   * 首页
   * ============================================================ */
  function renderHome() {
    const workOpen = L.isWorkOpen(S);
    const aCards = D.GROUPS.map(function (g) {
      return '<button class="a-card c-' + g.id + '" data-act="go-agroup" data-gid="' + g.id + '">'
        + '<div class="a-card-top"><span class="a-code">' + g.id + '</span><span class="a-name">' + esc(g.name) + '</span></div>'
        + '<div class="a-eg">' + g.eg.map(function (x) { return '<span class="eg-char">' + x + '</span>'; }).join('<span class="eg-dot">·</span>') + '</div>'
        + '<div class="a-tag">' + esc(g.tag) + '</div>'
        + '<div class="a-count">' + g.count + ' 个字</div>'
        + '</button>';
    }).join('');

    const stairs = D.B_STEPS.map(function (step, i) {
      const open = L.isStepOpen(S, step.id);
      const lit = L.isStepLit(S, step.id);
      let pips = '';
      if (step.id === 'B7') {
        D.WORK_ORDERS.forEach(function (w) { pips += '<i class="' + (S.woDone[w.id] ? 'on' : '') + '"></i>'; });
      } else {
        step.questions.forEach(function (q) { pips += '<i class="' + (S.bSolved[q.id] ? 'on' : '') + '"></i>'; });
      }
      return '<li class="stair" style="--i:' + i + '">'
        + '<button class="step-btn ' + (lit ? 'is-lit ' : '') + (open ? 'is-open' : 'is-locked') + '" data-act="go-bstep" data-step="' + step.id + '" aria-label="' + step.id + ' ' + step.name + (open ? '' : '，还没解锁') + '">'
        + '<span class="step-no">' + step.id + '</span>'
        + '<span class="step-ico" aria-hidden="true">' + step.icon + '</span>'
        + '<span class="step-name">' + esc(step.name) + '</span>'
        + '<span class="step-pips" aria-hidden="true">' + pips + '</span>'
        + '<span class="step-lamp' + (lit ? ' on' : '') + '">' + (open ? '<i></i>' : ICON.lock) + '</span>'
        + '</button></li>';
    }).join('');

    let workSection = '';
    if (workOpen) {
      workSection = '<section class="line line-w">'
        + '<div class="line-head"><span class="line-pill pill-gold">综合工单</span><span class="line-title">用数学，把字拼出来</span>'
        + '<button class="mini-say" data-act="say-line" data-line="workIntro" aria-label="听一听">' + ICON.speaker + '</button></div>'
        + '<div class="wo-grid">' + D.WORK_ORDERS.map(woCard).join('') + '</div>'
        + '</section>';
    }
    // 选做小挑战从一开始就放在首页：孩子准备好了就能试，不等工单解锁，也不影响亮灯。
    const extSection = '<section class="line line-ext">'
      + '<div class="line-head"><span class="line-pill pill-ext">选做小挑战</span><span class="line-title">准备好了就试试</span><span class="line-sub">不算必做 · 不占亮灯</span></div>'
      + '<div class="ext-grid">' + D.EXTS.map(extCard).join('') + '</div>'
      + '</section>';
    const gameSection = '<section class="line line-games">'
      + '<div class="line-head"><span class="line-pill pill-game">休息角</span><span class="line-title">玩一会儿，给大脑放个假</span><span class="line-sub">不记分 · 随时可玩</span>'
      + '<button class="mini-say" data-act="say-line" data-line="gameIntro" aria-label="听一听">' + ICON.speaker + '</button></div>'
      + '<div class="game-grid">' + GAMES.map(gameCard).join('') + '</div>'
      + '</section>';

    return '<div class="home">'
      + '<header class="home-top">'
      + '<div class="brand"><div class="brand-mark" aria-hidden="true">厂</div><div class="brand-text"><h1 tabindex="-1">识字装配厂</h1><p>一厂两线 · 合起来 · 分出去</p></div></div>'
      + '<div class="home-actions">' + muteBtn() + '</div>'
      + '</header>'
      + '<main class="home-scroll">'
      + '<section class="line line-a">'
      + '<div class="line-head"><span class="line-pill pill-a">A 线</span><span class="line-title">字料线</span><span class="line-sub">合起来 / 拆开，认汉字</span>'
      + '<button class="mini-say" data-act="say-line" data-line="lineA" aria-label="听一听">' + ICON.speaker + '</button></div>'
      + '<div class="a-grid">' + aCards + '</div>'
      + '<div class="shelf-row"><button class="shelf-btn" data-act="go-parts"><span class="shelf-ico">字</span><span><b>字料架</b> · 24 种字料，点一下就读</span></button></div>'
      + '</section>'
      + '<section class="line line-b">'
      + '<div class="line-head"><span class="line-pill pill-b">B 线</span><span class="line-title">数料线</span><span class="line-sub">亮灯，上台阶</span>'
      + '<button class="mini-say" data-act="say-line" data-line="lineB" aria-label="听一听">' + ICON.speaker + '</button></div>'
      + '<ol class="stairs">' + stairs + '</ol>'
      + '</section>'
      + extSection
      + gameSection
      + workSection
      + '<footer class="home-foot">'
      + '<button class="parent-entry" id="parent-entry" data-act="parent-tap" aria-label="家长入口，长按">' + ICON.gear + '<span>家长入口 · 长按</span></button>'
      + '<span class="foot-progress">已亮灯 ' + D.B_STEPS.filter(function (s) { return L.isStepLit(S, s.id); }).length + ' / ' + D.B_STEPS.length + ' 阶 · 工单 ' + D.WORK_ORDERS.filter(function (w) { return !!S.woDone[w.id]; }).length + ' / ' + D.WORK_ORDERS.length + ' 张</span>'
      + '<span class="foot-note">v0.1 原型 · 不记分 · 不限时</span>'
      + '</footer>'
      + '</main>'
      + '</div>';
  }

  /* ============================================================
   * A 线：分组字表、题型弹层、题目
   * ============================================================ */
  function goHome() {
    clearTimeout(parentHoldTimer);
    parentHoldTimer = 0;
    parentHoldFired = false;
    show({ name: 'home' });
  }
  function goAGroup(gid, sheet, quiet) {
    view = { name: 'agroup', gid: gid, sheet: sheet || null };
    render();
    if (!sheet && !quiet) Speech.say(D.GROUP_BY_ID[gid].say);
  }
  function goParts() { show({ name: 'parts' }); Speech.say(D.LINES.partsIntro); }
  function goWorkList() {
    if (!L.isWorkOpen(S)) { goHome(); return; }
    show({ name: 'work-list' }); Speech.say(D.LINES.workIntro);
  }
  function goParent() { show({ name: 'parent', confirmReset: false }); Speech.say(D.LINES.parentIn); }

  function renderAGroup() {
    const g = D.GROUP_BY_ID[view.gid];
    const chars = D.CHARS_BY_GROUP[g.id];
    const kindLabel = { add: '合', sub: '拆', count: '数' };
    const cards = chars.map(function (c) {
      const qs = D.A_BY_CHAR[c.ch];
      const pips = qs.map(function (q) {
        return '<i class="' + (S.aSolved[q.id] ? 'on' : '') + '" title="' + kindLabel[q.kind] + '">' + kindLabel[q.kind] + '</i>';
      }).join('');
      return '<button class="char-card" data-act="open-char" data-ch="' + c.ch + '" aria-label="' + c.ch + '">'
        + '<span class="char-big">' + c.ch + '</span>'
        + '<span class="char-parts">' + c.parts.map(function (p) { return '<i>' + p + '</i>'; }).join('') + '</span>'
        + '<span class="char-pips">' + pips + '</span>'
        + '</button>';
    }).join('');
    const sheetOpen = !!view.sheet;
    return '<div class="screen agroup-screen">'
      + topbar(g.id + ' · ' + g.name, 'nav-home', { headAttrs: sheetOpen ? ' inert aria-hidden="true"' : '' })
      + '<main class="screen-body agroup-body"' + (sheetOpen ? ' inert aria-hidden="true"' : '') + '>'
      + '<div class="group-hero">'
      + '<span class="big-code">' + g.id + '</span>'
      + '<div class="group-hero-txt"><h2 tabindex="-1">' + esc(g.name) + '</h2><p>' + esc(g.tag) + ' · ' + g.count + ' 个字</p></div>'
      + '</div>'
      + '<div class="char-grid">' + cards + '</div>'
      + '<p class="tip-line">点一个字 → 选「合起来」「拆开」或「数一数」</p>'
      + '</main>'
      + (view.sheet ? renderSheet(view.sheet) : '')
      + '</div>';
  }

  function renderSheet(ch) {
    const c = D.CHAR[ch];
    const qs = D.A_BY_CHAR[ch] || [];
    const meta = {
      add: { icon: '合', label: '合起来', desc: c.parts.join('、') + ' 合起来，是哪个字？', cls: 'mode-add' },
      sub: { icon: '拆', label: '拆开', desc: '拿掉一块，还剩哪个字？', cls: 'mode-sub' },
      count: { icon: '数', label: '数一数', desc: '这里有几个？', cls: 'mode-count' }
    };
    const order = ['add', 'sub', 'count'];
    let btns = '';
    order.forEach(function (k) {
      const q = qs.find(function (x) { return x.kind === k; });
      if (!q) return;
      const m = meta[k];
      btns += '<button class="mode-btn ' + m.cls + '" data-act="start-a" data-ch="' + ch + '" data-kind="' + k + '">'
        + '<span class="mode-ico">' + m.icon + '</span>'
        + '<span class="mode-txt"><b>' + m.label + '</b><small>' + esc(m.desc) + '</small></span>'
        + '</button>';
    });
    return '<div class="sheet-layer">'
      + '<div class="sheet-back" data-act="close-sheet"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-label="选一种玩法">'
      + '<div class="sheet-head">'
      + '<div class="sheet-char">' + ch + '</div>'
      + '<div class="sheet-info"><div class="sheet-parts">' + c.parts.map(function (p) { return '<i>' + p + '</i>'; }).join('') + '</div><div class="sheet-read">' + esc(c.read) + '</div></div>'
      + '<button class="sheet-close" data-act="close-sheet" aria-label="关闭">×</button>'
      + '</div>'
      + '<div class="sheet-modes">' + btns + '</div>'
      + '</div></div>';
  }

  function startAQuestion(q) {
    show({ name: 'a-play', qid: q.id, solved: false, wrong: 0, countTaps: [] });
    sayWithOps(q.prompt, opsForA(q));
  }

  function renderAPlay() {
    const q = D.A_BY_ID[view.qid];
    const g = D.GROUP_BY_ID[q.group];
    const solved = !!view.solved;
    const modeName = { add: '合起来', sub: '拆开', count: '数一数' }[q.kind];
    let visual = '';
    if (q.kind === 'add') {
      const answerSlot = '<span class="answer-slot' + (solved ? ' filled' : '') + '">' + (solved ? q.answer : '?') + '</span>';
      if (q.layout) {
        // A3 巧结构：按字的真实位置摆（上下结构 / 半包围），不是排成一横行
        const partButtons = q.parts.map(function (p, i) {
          const side = q.layout === 'surround' ? (i === 0 ? ' struct-frame' : ' struct-inner') : '';
          return '<button class="part-tile big' + side + '" data-act="say-part" data-part="' + p + '" aria-label="' + p + '">' + p + '</button>';
        }).join('');
        visual = '<div class="a-formula add-formula struct-formula">'
          + '<div class="struct-board layout-' + q.layout + '" role="group" aria-label="' + esc(q.layoutHint) + '">' + partButtons + '</div>'
          + '<div class="struct-side"><div class="struct-caption">' + esc(q.layoutHint) + '</div>'
          + '<div class="struct-eq"><span class="merge-chip">合起来</span>' + answerSlot + '</div></div>'
          + '</div>';
      } else {
        visual = '<div class="a-formula add-formula">'
          + q.parts.map(function (p) { return '<button class="part-tile big" data-act="say-part" data-part="' + p + '">' + p + '</button>'; }).join('<span class="join-dot">·</span>')
          + '<span class="merge-chip">合起来</span>'
          + answerSlot
          + '</div>';
      }
    } else if (q.kind === 'sub') {
      visual = '<div class="a-formula sub-formula">'
        + '<button class="char-tile big" data-act="say-char" data-ch="' + q.ch + '">' + q.ch + '</button>'
        + '<span class="take-chip">拿掉 <b>' + q.take + '</b></span>'
        + '<span class="answer-slot' + (solved ? ' filled' : '') + '">' + (solved ? q.answer : '?') + '</span>'
        + '</div>';
    } else {
      const taps = view.countTaps || [];
      visual = '<div class="count-parts">' + q.parts.map(function (p, i) {
        const k = taps.indexOf(i);
        const on = k >= 0;
        return '<button class="count-token part-token' + (on ? ' counted' : '') + '" data-act="count-tap" data-idx="' + i + '">'
          + '<span class="ct-char">' + p + '</span>' + (on ? '<span class="ct-badge">' + (k + 1) + '</span>' : '')
          + '</button>';
      }).join('') + '</div>';
    }

    let answerArea;
    if (solved) {
      let line;
      let big = q.answer;
      if (q.kind === 'add') line = '合起来是「' + q.ch + '」';
      else if (q.kind === 'sub') line = '拿掉' + q.take + '，还剩「' + q.answer + '」';
      else {
        const allSame = q.parts.every(function (p) { return p === q.parts[0]; });
        line = allSame ? ('有 ' + q.answer + ' 个' + q.parts[0] + '字，可以拼成「' + q.ch + '」') : ('有 ' + q.answer + ' 个部件，可以拼成「' + q.ch + '」');
        big = q.ch;
      }
      answerArea = '<div class="success-panel">'
        + '<div class="success-flash">答对啦！</div>'
        + '<div class="success-row"><span class="success-big-char">' + esc(big) + '</span><span class="success-line">' + esc(line) + '</span></div>'
        + '<div class="success-actions"><button class="btn primary" data-act="a-next"><span class="btn-ico" aria-hidden="true">▶</span>再玩一个 →</button><button class="btn ghost" data-act="a-back-group">回字表</button></div>'
        + '</div>';
    } else {
      const isNum = q.kind === 'count';
      answerArea = '<div class="options-title">选一选</div><div class="opt-grid a-opts ' + (isNum ? 'num-opts' : 'char-opts') + '">'
        + q.options.map(function (o) {
          return '<button class="opt" data-act="answer-a" data-val="' + esc(o) + '">' + o + '</button>';
        }).join('') + '</div>';
    }

    return '<div class="screen aplay-screen">'
      + topbar(g.id + ' · ' + modeName, 'nav-group', { backAttrs: ' data-gid="' + q.group + '"', say: false })
      + '<main class="screen-body aplay-body">'
      + promptCard(q.prompt)
      + '<div class="visual-card a-visual k-' + q.kind + (solved ? ' is-solved' : '') + '">'
      + visual
      + (q.kind === 'count' && !solved ? '<button class="hint-btn" data-act="count-hint">' + ICON.replay + ' 再数一遍</button>' : '')
      + '</div>'
      + '<div class="answer-area">' + answerArea + '</div>'
      + '</main></div>';
  }

  /* ------ 字料架 ------ */
  function renderParts() {
    const tiles = D.PART_LIST.map(function (p) {
      return '<button class="part-card" data-act="say-part" data-part="' + p + '" aria-label="' + p + '">' + p + '</button>';
    }).join('');
    return '<div class="screen parts-screen">'
      + topbar('字料架 · 24 种字料', 'nav-home')
      + '<main class="screen-body parts-body">'
      + '<p class="parts-intro">这些是拼字的「零件」。点一下，它会读给你听。</p>'
      + '<div class="part-grid">' + tiles + '</div>'
      + '</main></div>';
  }

  /* ============================================================
   * B 线：题目
   * ============================================================ */
  function startBStep(stepId) {
    if (stepId === 'B7') { goWorkList(); return; }
    const step = D.B_BY_ID[stepId];
    const queue = L.stepQueue(S, stepId).map(function (q) { return q.id; });
    show({ name: 'b-play', stepId: stepId, extId: null, queue: queue, idx: 0, solved: false, wrong: 0, countTaps: [], place: [], showPairs: false, calcSwapped: false, wasLit: L.isStepLit(S, stepId) });
    const q = step.questions.find(function (x) { return x.id === queue[0]; });
    sayWithOps(q.prompt, opsForB(q));
  }

  function startExt(extId, from) {
    const ext = D.EXT_BY_ID[extId];
    if (ext.kind === 'twins') { startTwins(ext, from); return; }
    if (ext.kind === 'share') { startShare(ext, from); return; }
    const queue = L.extQueue(S, extId).map(function (q) { return q.id; });
    const wasLit = ext.questions.every(function (q) { return !!S.extSolved[q.id]; });
    show({ name: 'b-play', stepId: null, extId: extId, queue: queue, idx: 0, solved: false, wrong: 0, countTaps: [], place: [], showPairs: false, calcSwapped: false, wasLit: wasLit, extFrom: from === 'work-list' ? 'work-list' : 'home' });
    const q = ext.questions.find(function (x) { return x.id === queue[0]; });
    Speech.saySeq([ext.say, q.prompt, opsForB(q)]);
  }

  function currentBQuestion() {
    if (!view || view.name !== 'b-play') return null;
    const list = view.extId ? D.EXT_BY_ID[view.extId].questions : D.B_BY_ID[view.stepId].questions;
    const id = view.queue[view.idx];
    return list.find(function (q) { return q.id === id; }) || null;
  }
  function currentBBase() {
    if (!view || view.name !== 'b-play') return null;
    return view.extId ? D.EXT_BY_ID[view.extId] : D.B_BY_ID[view.stepId];
  }

  /* 读题之后接一句“怎么做”：题面语音 + 操作提示，帮助还不识字的孩子知道点哪里。 */
  function opsForA(q) {
    return q.kind === 'count' ? D.LINES.opCount : D.LINES.opChoose;
  }
  function opsForB(q) {
    if (q.type === 'count') return D.LINES.opCount;
    if (q.type === 'compare') return D.LINES.opCompare;
    if (q.type === 'split') return q.drag ? D.LINES.opDrag : D.LINES.opSplit;
    if (q.type === 'add' || q.type === 'sub') return D.LINES.opCalc;
    return D.LINES.opNumber;
  }
  function opsForWorkTask(task) {
    if (task.kind === 'number') return D.LINES.opNumber;
    if (task.kind === 'char') return D.LINES.opWorkChar;
    return D.LINES.opChoose;
  }
  function sayWithOps(text, op) {
    if (op) Speech.saySeq([text, op]); else Speech.say(text);
  }

  /* 给还不认识很多数字的孩子：答案不铺 0–11 一整排，只给 3–4 张卡；
   * 每张卡同时有数字和对应数量的点点，可以数点点来选。 */
  function bAnswerValue(q) {
    return Number(q.type === 'count' ? q.count : q.answer);
  }
  function numberChoiceValues(seed, answer, max, preferred) {
    const ans = Number(answer);
    const top = Math.max(ans, Number(max) || 10);
    const count = top <= 2 ? top + 1 : 4;
    const picked = [];
    function add(n) {
      n = Number(n);
      if (!Number.isFinite(n) || n < 0 || n > top || n === ans || picked.indexOf(n) >= 0) return;
      picked.push(n);
    }
    (preferred || []).forEach(add);
    for (let d = 1; picked.length < count - 1 && d <= top; d++) {
      add(ans - d);
      if (picked.length < count - 1) add(ans + d);
    }
    for (let n = 0; picked.length < count - 1 && n <= top; n++) add(n);
    const out = picked.slice(0, count - 1).concat(ans).sort(function (a, b) { return a - b; });
    /* 确定性轻微轮换，避免正确答案总是同一个位置；顺序按数量大小仍然一眼可比。 */
    const rnd = D.mulberry32(D.hashStr('choices-v2:' + seed));
    if (out.length > 2 && rnd() < 0.5) out.reverse();
    return out;
  }
  function bNumberChoices(q) {
    const ans = bAnswerValue(q);
    let max = 10;
    let preferred = [];
    if (q.type === 'split') { max = q.total; preferred = [q.given]; }
    else if (q.type === 'add') { preferred = [q.a, q.b]; }
    else if (q.type === 'sub') { preferred = [q.a, q.b]; }
    else if (q.type === 'moreless') { preferred = [q.left, q.right]; }
    return numberChoiceValues(q.id, ans, max, preferred);
  }
  function choiceTileHtml(n, act) {
    const pips = n > 0
      ? Array.from({ length: n }).map(function () { return '<i></i>'; }).join('')
      : '<i class="choice-empty"></i>';
    return '<button type="button" class="num-tile choice-tile" data-act="' + act + '" data-val="' + n + '" aria-label="' + L.numWord(n) + '">'
      + '<span class="choice-num" aria-hidden="true">' + n + '</span>'
      + '<span class="choice-pips' + (n === 0 ? ' is-zero' : '') + '" aria-hidden="true">' + pips + '</span>'
      + '</button>';
  }

  /* ------ B1 数一数 ------ */
  function scatterPositions(n, seed) {
    const rnd = D.mulberry32(D.hashStr(seed));
    const cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) cells.push([c, r]);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = cells[i]; cells[i] = cells[j]; cells[j] = t;
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const cell = cells[i % cells.length];
      const left = (cell[0] + 0.5) * 25 + (rnd() * 9 - 4.5);
      const top = (cell[1] + 0.5) * 33.33 + (rnd() * 7 - 3.5);
      const rot = Math.round((rnd() * 2 - 1) * 14);
      out.push({ left: left, top: top, rot: rot });
    }
    return out;
  }

  function tokenHtml(i, item, style, taps, extraCls) {
    const k = taps.indexOf(i);
    const on = k >= 0;
    return '<button class="count-token ' + item + (on ? ' counted' : '') + (extraCls ? ' ' + extraCls : '') + '" data-act="count-tap" data-idx="' + i + '"'
      + (style ? ' style="' + style + '"' : '') + ' aria-label="' + (item === 'wood' ? '木块' : '点子') + '">'
      + (item === 'wood' ? '<span class="wood-glyph">木</span>' : '<span class="dot-glyph"></span>')
      + (on ? '<span class="ct-badge">' + (k + 1) + '</span>' : '')
      + '</button>';
  }

  function renderCountStage(q, v) {
    const taps = v.countTaps || [];
    const n = q.count, item = q.item;
    let inner = '';
    if (q.layout === 'scatter') {
      const pos = scatterPositions(n, q.id);
      const styles = pos.map(function (p) { return 'left:' + p.left.toFixed(2) + '%;top:' + p.top.toFixed(2) + '%;--rot:' + p.rot + 'deg;'; });
      inner = '<div class="count-scatter">' + styles.map(function (s, i) { return tokenHtml(i, item, s, taps, 'scatter-token'); }).join('') + '</div>';
    } else if (q.layout === 'dice') {
      const cells = [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]];
      inner = '<div class="count-dice">' + cells.slice(0, n).map(function (cc, i) {
        return tokenHtml(i, item, 'grid-column:' + cc[0] + ';grid-row:' + cc[1] + ';', taps, 'dice-token');
      }).join('') + '</div>';
    } else if (q.layout === 'two') {
      const half = Math.ceil(n / 2);
      let a = '', b = '';
      for (let i = 0; i < half; i++) a += tokenHtml(i, item, '', taps, '');
      for (let i = half; i < n; i++) b += tokenHtml(i, item, '', taps, '');
      inner = '<div class="count-two"><div class="count-cluster">' + a + '</div><div class="count-cluster">' + b + '</div></div>';
    } else if (q.layout === 'frame') {
      let cells = '';
      for (let i = 0; i < 10; i++) {
        if (i < n) cells += '<div class="tf-cell filled">' + tokenHtml(i, item, '', taps, 'tf-token') + '</div>';
        else cells += '<div class="tf-cell empty"></div>';
      }
      inner = '<div class="tenframe tenframe-count">' + cells + '</div>';
    } else {
      inner = '<div class="count-row">' + Array.from({ length: n }).map(function (_, i) { return tokenHtml(i, item, '', taps, ''); }).join('') + '</div>';
    }
    return '<div class="count-stage layout-' + q.layout + ' item-' + item + '">' + inner + '</div>';
  }

  /* ------ B2 比一比 / 拓展：多几块少几块 ------ */
  function cmpItemsHtml(form, n, count, solved) {
    if (form === 'digit') return '<div class="digit-big">' + n + '</div>';
    let out = '';
    for (let i = 0; i < n; i++) {
      const extra = solved && i >= count ? ' extra' : '';
      out += '<span class="cmp-item ' + form + extra + '" data-pair-item>' + (form === 'wood' ? '木' : '') + '</span>';
    }
    return out;
  }
  function renderCompare(q, solved) {
    const form = q.form;
    const minN = Math.min(q.left, q.right);
    let leftDots = '', rightDots = '';
    if (form === 'digit') {
      /* 认数字不是比较大小的门槛：数字下面始终摆出同样多的点子。
       * 答对后再把多出来的那几粒点亮。 */
      for (let i = 0; i < q.left; i++) leftDots += '<span class="cmp-item dot' + (solved && i >= minN ? ' extra' : '') + '" data-pair-item></span>';
      for (let i = 0; i < q.right; i++) rightDots += '<span class="cmp-item dot' + (solved && i >= minN ? ' extra' : '') + '" data-pair-item></span>';
    }
    return '<div class="compare-wrap' + (solved ? ' is-answered' : '') + ' form-' + form + '">'
      + '<div class="cmp-cols">'
      + '<div class="cmp-col" data-side="left"><span class="cmp-side-tag"><i aria-hidden="true">←</i><span>左边</span></span><div class="cmp-items">' + cmpItemsHtml(form, q.left, minN, solved) + '</div>'
      + (form === 'digit' ? '<div class="cmp-dots">' + leftDots + '</div>' : '') + '</div>'
      + '<div class="cmp-col" data-side="right"><span class="cmp-side-tag"><span>右边</span><i aria-hidden="true">→</i></span><div class="cmp-items">' + cmpItemsHtml(form, q.right, minN, solved) + '</div>'
      + (form === 'digit' ? '<div class="cmp-dots">' + rightDots + '</div>' : '') + '</div>'
      + '</div>'
      + '<svg class="pair-lines" aria-hidden="true"></svg>'
      + '</div>';
  }

  function cmpChoiceHtml(val) {
    if (val === 'left') return '<button type="button" class="opt cmp-opt cmp-opt-side" data-act="answer-b" data-val="left" aria-label="左边"><span class="cmp-opt-glyph" aria-hidden="true">←</span><span class="cmp-opt-label">左边</span></button>';
    if (val === 'right') return '<button type="button" class="opt cmp-opt cmp-opt-side" data-act="answer-b" data-val="right" aria-label="右边"><span class="cmp-opt-glyph" aria-hidden="true">→</span><span class="cmp-opt-label">右边</span></button>';
    return '<button type="button" class="opt cmp-opt cmp-opt-same" data-act="answer-b" data-val="same" aria-label="一样多"><span class="cmp-opt-glyph cmp-opt-eq" aria-hidden="true"><i></i><b>＝</b><i></i></span><span class="cmp-opt-label">一样多</span></button>';
  }

  /* ------ B3 / B4 分与合 ------ */
  function splitToken(form, idx, asButton) {
    const inner = form === 'wood' ? '<span class="wood-glyph">木</span>' : '<span class="dot-glyph"></span>';
    if (asButton) return '<button class="split-token ' + form + ' drag-token" data-act="place-token" data-idx="' + idx + '" aria-label="' + (form === 'wood' ? '木块' : '点子') + '">' + inner + '</button>';
    return '<span class="split-token ' + form + '">' + inner + '</span>';
  }

  function bondScaffoldHtml(q, solved) {
    let known = '', missing = '';
    for (let i = 0; i < q.given; i++) known += '<i class="sp-pip known" aria-hidden="true"></i>';
    for (let i = 0; i < q.answer; i++) missing += '<i class="sp-pip missing" aria-hidden="true"></i>';
    return '<div class="bond-visual' + (solved ? ' is-solved' : '') + '" aria-hidden="true">'
      + '<div class="bond-visual-row"><span class="bond-group known">' + known + '</span><span class="bond-visual-plus">和</span><span class="bond-group missing">' + missing + '</span></div>'
      + '<div class="bond-visual-caption">看图数一数：虚线里的点子有几个？</div></div>';
  }

  function renderSplit(q, v, solved) {
    if (q.form === 'digit') {
      return '<div class="bond' + (solved ? ' is-solved' : '') + '">'
        + '<div class="bond-whole">' + q.total + '</div>'
        + '<div class="bond-tree" aria-hidden="true"><i></i><i></i></div>'
        + '<div class="bond-parts"><div class="bond-part">' + q.given + '</div><div class="bond-part unknown' + (solved ? ' filled' : '') + '">' + (solved ? q.answer : '?') + '</div></div>'
        + '<div class="bond-caption">分成</div>'
        + bondScaffoldHtml(q, solved)
        + '</div>';
    }
    if (q.container === 'frame') {
      let cells = '';
      for (let i = 0; i < 10; i++) {
        if (i < q.given) cells += '<div class="tf-cell filled">' + (q.form === 'wood' ? '<span class="wood-mini">木</span>' : '<span class="dot-mini"></span>') + '</div>';
        else if (solved && i < q.given + q.answer) cells += '<div class="tf-cell filled added">' + (q.form === 'wood' ? '<span class="wood-mini">木</span>' : '<span class="dot-mini"></span>') + '</div>';
        else cells += '<div class="tf-cell empty"></div>';
      }
      return '<div class="tenframe-wrap"><div class="tenframe tenframe-big">' + cells + '</div>'
        + '<div class="frame-legend">已经放了 <b>' + q.given + '</b> 个，再放几个就满？</div></div>';
    }
    // 筐 / 圈：分与合
    const isDrop = q.drag && v.name === 'b-play' && !solved;
    const placed = v.place || [];
    let aTokens = '';
    for (let i = 0; i < q.given; i++) aTokens += '<span class="split-token ' + q.form + '">' + (q.form === 'wood' ? '<span class="wood-glyph">木</span>' : '<span class="dot-glyph"></span>') + '</span>';
    let bTokens = '';
    if (isDrop) {
      if (placed.length) bTokens = placed.map(function (idx) { return splitToken(q.form, idx, false); }).join('');
      else bTokens = '<span class="basket-q">?</span>';
    } else if (solved) {
      for (let i = 0; i < q.answer; i++) bTokens += splitToken(q.form, i, false);
    } else {
      bTokens = '<span class="basket-q">?</span>';
    }
    let trayTokens = '';
    if (isDrop) {
      const leftIdxs = [];
      for (let i = 0; i < q.answer; i++) if (placed.indexOf(i) < 0) leftIdxs.push(i);
      trayTokens = leftIdxs.map(function (i) { return splitToken(q.form, i, true); }).join('');
    } else if (!solved) {
      for (let i = 0; i < q.answer; i++) trayTokens += splitToken(q.form, i, false);
    }
    // 答对后料已经全部分到两个筐里了，不能再把第二筐的答案同时摆在托盘里
    const trayHtml = solved ? '' : '<div class="split-tray"><span class="tray-tag">' + (isDrop ? '剩下的料' : '数一数剩下的料') + '</span><div class="tray-body">' + trayTokens + '</div></div>';
    return '<div class="split-baskets' + (isDrop ? ' is-drag' : '') + '">'
      + '<div class="basket"><div class="basket-tag">这边放好了</div><div class="basket-body">' + aTokens + '</div></div>'
      + '<div class="basket drop' + (isDrop ? ' droppable' : '') + '" data-drop="b"><div class="basket-tag">' + (isDrop ? '拖进来 或 点一点' : '还差几个？') + '</div><div class="basket-body">' + bTokens + '</div></div>'
      + trayHtml
      + '</div>';
  }

  /* ------ B5 / B6 加法 · 减法 ------
   * 先看图数数：木块题摆木块，点子和数字题摆感官更清楚的彩色点子。
   * 没答对前不把算式摆在眼前，答对后才出现完整算式，把图和符号对上。
   * 图中可以点的每一颗都带序号，点一下读一个数；「再数一遍」也数同一堆。 */
  function renderCalc(q, solved) {
    const isAdd = q.type === 'add';
    const opText = isAdd ? '＋' : '−';
    const useWood = q.form === 'wood';
    const swapped = isAdd && !!view.calcSwapped;
    const taps = view.countTaps || [];
    function badgeText(i) {
      const k = solved ? -1 : taps.indexOf(i);
      return k >= 0 ? '<span class="ct-badge">' + (k + 1) + '</span>' : '';
    }
    function isCounted(i) { return !solved && taps.indexOf(i) >= 0; }
    function woodToken(i, variant, gone) {
      const on = isCounted(i);
      const cls = 'calc-token wood' + (variant ? ' ' + variant : '') + (gone ? ' gone' : '') + (on ? ' counted' : '');
      const inner = '<span class="wood-glyph">木</span>' + badgeText(i);
      if (!solved && !gone) return '<button type="button" class="' + cls + ' calc-countable" data-act="count-tap" data-idx="' + i + '" aria-label="木块">' + inner + '</button>';
      return '<span class="' + cls + '">' + inner + '</span>';
    }
    function dotToken(i, color, gone) {
      const on = isCounted(i);
      const cls = 'calc-dot ' + color + (gone ? ' gone' : '') + (on ? ' counted' : '');
      if (!solved && !gone) return '<button type="button" class="' + cls + ' calc-countable" data-act="count-tap" data-idx="' + i + '" aria-label="点子">' + badgeText(i) + '</button>';
      return '<span class="' + cls + '">' + badgeText(i) + '</span>';
    }
    let body = '';
    if (isAdd) {
      let groupA = '', groupB = '';
      for (let i = 0; i < q.a; i++) groupA += useWood ? woodToken(i, '', false) : dotToken(i, 'a', false);
      for (let i = 0; i < q.b; i++) groupB += useWood ? woodToken(q.a + i, 'new', false) : dotToken(q.a + i, 'b', false);
      /* 换一换只交换两堆的位置，不改变每一堆有哪些木块/点子，也不改总数。
       * 原始编号继续跟着物体走，所以已经点过的序号和读出的数不会乱。 */
      const firstGroup = swapped
        ? '<div class="calc-group calc-group-from-b">' + groupB + '</div>'
        : '<div class="calc-group calc-group-from-a">' + groupA + '</div>';
      const secondGroup = swapped
        ? '<div class="calc-group calc-group-from-a">' + groupA + '</div>'
        : '<div class="calc-group calc-group-from-b">' + groupB + '</div>';
      body = firstGroup + '<span class="calc-op" aria-hidden="true">' + opText + '</span>' + secondGroup;
    } else {
      for (let i = 0; i < q.a; i++) {
        const gone = i >= q.a - q.b;
        body += useWood ? woodToken(i, '', gone) : dotToken(i, 'a', gone);
      }
      body += '<span class="calc-take-tag">拿走 ' + q.b + (useWood ? ' 块' : ' 个') + '</span>';
    }
    let equation = '';
    let swapNote = '';
    if (solved) {
      const first = swapped ? q.b : q.a;
      const second = swapped ? q.a : q.b;
      equation = '<div class="calc-row equation"><div class="row-body">'
        + '<span class="eq-num">' + first + '</span><span class="eq-op">' + opText + '</span><span class="eq-num">' + second + '</span><span class="eq-op">＝</span>'
        + '<span class="eq-blank filled">' + q.answer + '</span></div></div>';
      if (isAdd && q.a !== q.b) {
        swapNote = '<div class="calc-swap-note" aria-label="两堆换一换，算式变成 ' + second + ' 加 ' + first + ' 等于 ' + q.answer + '"><span class="swap-note-tag">换一换</span><span class="swap-note-arrow" aria-hidden="true">⇄</span><span class="swap-note-eq">' + second + ' ＋ ' + first + ' ＝ ' + q.answer + '</span></div>';
      }
    }
    const swapBtn = isAdd && q.a !== q.b && !solved
      ? '<button type="button" class="calc-swap-btn" data-act="calc-swap" aria-label="把两堆换一换位置，再数一数"><span class="calc-swap-glyph" aria-hidden="true">⇄</span><span>换一换</span></button>'
      : '';
    const helperText = isAdd && q.a !== q.b
      ? '用手指点一点木块或点子，点一个数一个；也可以点「换一换」把两堆调个头。答对后会在这里出现算式和交换后的算式。'
      : '用手指点一点图上的木块或点子，点一个数一个。答对后会在这里出现算式。';
    return '<div class="calc-card lead-' + q.form + (solved ? ' is-solved' : '') + '">'
      + '<div class="calc-row main ' + (useWood ? 'objects' : 'dots') + '"><span class="row-tag">' + (useWood ? '木块' : '点子') + '</span><div class="row-body">' + body + '</div></div>'
      + swapBtn
      + (solved
        ? equation + swapNote
        : '<div class="calc-helper">' + helperText + '</div>')
      + '</div>';
  }

  /* ------ B7 拓展：多几块 · 少几块 ------ */
  function renderMoreLess(q, solved) {
    return renderCompare(q, solved || !!view.showPairs);
  }

  function renderBPlay() {
    const q = currentBQuestion();
    if (!q) { return renderHome(); }
    const base = currentBBase();
    const solved = !!view.solved;
    const title = view.extId ? ('选做 · ' + base.name) : (base.id + ' ' + base.name);
    const pips = view.queue.map(function (_, i) {
      const cls = i < view.idx || (i === view.idx && solved) ? 'done' : (i === view.idx ? 'cur' : '');
      return '<i class="' + cls + '"></i>';
    }).join('');
    let visual = '';
    if (q.type === 'count') visual = renderCountStage(q, view);
    else if (q.type === 'compare') visual = renderCompare(q, solved);
    else if (q.type === 'split') visual = renderSplit(q, view, solved);
    else if (q.type === 'add' || q.type === 'sub') visual = renderCalc(q, solved);
    else if (q.type === 'moreless') visual = renderMoreLess(q, solved);

    let answerArea;
    if (solved) {
      answerArea = '<div class="success-panel compact">'
        + '<div class="success-flash">' + esc(q.doneSay || L.praiseFor(q.id)) + '</div>'
        + '<div class="success-actions"><button class="btn primary" data-act="b-next">'
        + '<span class="btn-ico" aria-hidden="true">▶</span>'
        + (view.idx + 1 < view.queue.length ? '下一题 →' : (view.extId ? '完成 →' : '完成这一阶 →'))
        + '</button></div></div>';
    } else if (q.type === 'compare') {
      answerArea = '<div class="options-title">哪边？选一选</div>'
        + '<div class="cmp-options">'
        + cmpChoiceHtml('left') + cmpChoiceHtml('right') + cmpChoiceHtml('same')
        + '</div>';
    } else {
      const opts = bNumberChoices(q);
      answerArea = '<div class="options-title">数一数，选数字卡</div><div class="num-pad choice-pad" style="--choice-cols:' + opts.length + '">'
        + opts.map(function (n) { return choiceTileHtml(n, 'answer-b'); }).join('') + '</div>';
    }

    const hintCount = !view.extId && !solved && canCountB(q);
    const hintLabel = q.type === 'moreless' ? '配一配，找多几块' : (hintCount ? '再数一遍' : '再听一遍');

    return '<div class="screen bplay-screen">'
      + topbar(title, view.extId && view.extFrom === 'work-list' ? 'nav-worklist' : 'nav-home', { say: false })
      + '<main class="screen-body bplay-body">'
      + '<div class="play-pips" aria-hidden="true">' + pips + '</div>'
      + promptCard(q.prompt)
      + '<div class="visual-card b-visual t-' + q.type + (solved ? ' is-solved' : '') + '">' + visual
      + (view.extId ? '' : (!solved ? '<button class="hint-btn" data-act="b-hint">' + ICON.replay + ' ' + hintLabel + '</button>' : ''))
      + (view.extId ? '<button class="hint-btn" data-act="b-hint">' + ICON.replay + ' ' + (q.type === 'moreless' ? '配一配，找多几块' : (canCountB(q) ? '再数一遍' : '再听一遍')) + '</button>' : '')
      + '</div>'
      + '<div class="answer-area">' + answerArea + '</div>'
      + '</main></div>';
  }

  /* ============================================================
   * 双胞胎算式 · 找朋友
   * 左边是原来的加法算式，右边是交换两个数后的算式。
   * 同一对用两个点组颜色表示：两堆只是换了位置，总数（点子数）不变。
   * 找到一对就把这一对记入 extSolved；只算选做进度，不算必做亮灯。
   * ============================================================ */
  function twinQuestion(id) {
    const ext = D.EXT_BY_ID['ext-twins'];
    return ext.questions.find(function (q) { return q.id === id; }) || null;
  }
  function shuffleTwins(items, seed) {
    const a = items.slice();
    const rnd = D.mulberry32(seed >>> 0);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function startTwins(ext, from) {
    const wasLit = ext.questions.every(function (q) { return !!S.extSolved[q.id]; });
    const remaining = ext.questions.filter(function (q) { return !S.extSolved[q.id]; });
    const active = remaining.length ? remaining : ext.questions.slice();
    const left = active.slice().sort(function (a, b) { return a.answer - b.answer || a.a - b.a; });
    let right = shuffleTwins(left, ((Date.now() & 0x7fffffff) ^ D.hashStr('twins-deal:' + left.map(function (q) { return q.id; }).join(','))) >>> 0);
    if (right.length > 1 && right.every(function (q, i) { return q.id === left[i].id; })) right = right.slice(1).concat(right.slice(0, 1));
    show({
      name: 'twins', extId: ext.id, extFrom: from === 'work-list' ? 'work-list' : 'home', wasLit: wasLit,
      left: left.map(function (q) { return q.id; }), right: right.map(function (q) { return q.id; }),
      selected: null, matched: [], lastMatch: null, wrong: 0, done: false
    });
    Speech.say(ext.intro);
  }
  function twinPipsHtml(color, n) {
    let out = '';
    for (let i = 0; i < n; i++) out += '<i class="twin-pip ' + color + '"></i>';
    return out;
  }
  function twinCardHtml(side, q, v) {
    const matched = (v.matched || []).indexOf(q.id) >= 0;
    const selected = !!v.selected && v.selected.side === side && v.selected.id === q.id;
    const right = side === 'right';
    const first = right ? q.b : q.a;
    const second = right ? q.a : q.b;
    /* 橙色那一堆永远是原来的第一个数，蓝色那一堆永远是第二个数。
     * 右边的卡片只是把两堆换到左右两边，颜色、颗数都不变。 */
    const firstColor = right ? 'b' : 'a';
    const secondColor = right ? 'a' : 'b';
    const label = first + ' 加 ' + second + (matched ? '，已经找到双胞胎朋友' : '，还没找到朋友');
    return '<button type="button" class="twin-card twin-' + side + (selected ? ' is-selected' : '') + (matched ? ' is-matched' : '') + '" data-act="twin-pick" data-side="' + side + '" data-id="' + q.id + '"' + (matched ? ' disabled' : '') + ' aria-label="' + label + '" aria-pressed="' + (selected ? 'true' : 'false') + '">'
      + '<span class="twin-eq"><b class="twin-num ' + firstColor + '">' + first + '</b><i>＋</i><b class="twin-num ' + secondColor + '">' + second + '</b><i class="twin-eq-mark">＝</i><b class="twin-sum">?</b></span>'
      + '<span class="twin-pics" aria-hidden="true"><span class="twin-pic-group">' + twinPipsHtml(firstColor, first) + '</span><i>＋</i><span class="twin-pic-group">' + twinPipsHtml(secondColor, second) + '</span></span>'
      + (matched ? '<span class="twin-check" aria-hidden="true">✓</span>' : '')
      + '</button>';
  }
  function renderTwins() {
    const ext = D.EXT_BY_ID[view.extId || 'ext-twins'];
    const backAct = view.extFrom === 'work-list' ? 'nav-worklist' : 'nav-home';
    const matched = view.matched || [];
    const total = (view.left || []).length;
    const done = !!view.done || matched.length >= total;
    let content = '';
    if (done) {
      const summary = ext.questions.map(function (q) {
        return '<div class="twin-summary-item"><span><b>' + q.a + '</b> ＋ <b>' + q.b + '</b></span><i aria-hidden="true">⇄</i><span><b>' + q.b + '</b> ＋ <b>' + q.a + '</b></span><em>都是 ' + q.answer + '</em></div>';
      }).join('');
      content = '<div class="game-result twins-result success-panel compact" role="status"><div class="twins-party" aria-hidden="true">👯</div><div class="success-flash">' + esc(ext.doneSay) + '</div><div class="twins-summary" aria-label="找到的双胞胎算式">' + summary + '</div><div class="success-actions"><button type="button" class="btn primary" data-act="twins-finish">完成 →</button><button type="button" class="btn soft" data-act="' + backAct + '">' + (backAct === 'nav-worklist' ? '回工单栏' : '回首页') + '</button></div></div>';
    } else {
      const leftHtml = (view.left || []).map(function (id) { return twinCardHtml('left', twinQuestion(id), view); }).join('');
      const rightHtml = (view.right || []).map(function (id) { return twinCardHtml('right', twinQuestion(id), view); }).join('');
      let cheer = '';
      if (view.lastMatch) {
        const q = twinQuestion(view.lastMatch);
        cheer = '<div class="twins-cheer" role="status"><span class="twin-cheer-eq"><b>' + q.a + '</b> ＋ <b>' + q.b + '</b></span><span class="twin-cheer-arrow" aria-hidden="true">⇄</span><span class="twin-cheer-eq"><b>' + q.b + '</b> ＋ <b>' + q.a + '</b></span><span class="twin-cheer-total">都是 <b>' + q.answer + '</b></span></div>';
      }
      const tip = view.selected ? '再点另一边的一张卡，找出它的双胞胎朋友。' : '先点左边的一张算式卡，再去右边找朋友。';
      content = '<div class="game-meter twins-meter" role="status" aria-live="polite">已找到 <b>' + matched.length + '</b> / ' + total + ' 对双胞胎</div>'
        + cheer
        + '<div class="twins-board">'
        + '<div class="twins-col twins-col-left"><div class="twins-col-tag"><span aria-hidden="true">①</span> 左边 · 先选一张</div>' + leftHtml + '</div>'
        + '<div class="twins-col twins-col-right"><div class="twins-col-tag"><span aria-hidden="true">②</span> 右边 · 找朋友</div>' + rightHtml + '</div>'
        + '</div>'
        + '<div class="twins-tip" role="status">' + tip + '</div>';
    }
    return '<div class="screen twins-screen">'
      + topbar('双胞胎算式 · 找朋友', backAct, { say: false })
      + '<main class="screen-body twins-body">'
      + promptCard(ext.intro)
      + content
      + '</main></div>';
  }
  function pickTwin(el) {
    if (view.name !== 'twins' || view.done) return;
    const side = el.getAttribute('data-side');
    const id = el.getAttribute('data-id');
    const q = twinQuestion(id);
    if (!q || (view.matched || []).indexOf(id) >= 0) return;
    const sel = view.selected;
    if (!sel || sel.side === side) {
      if (sel && sel.id === id) {
        view.selected = null;
        render();
        return;
      }
      view.selected = { side: side, id: id };
      view.lastMatch = null;
      render();
      SFX.tap();
      return;
    }
    if (sel.id === id) {
      /* 左右各一张、编号相同：两个数换了位置，总数仍是同一个。 */
      view.matched.push(id);
      view.selected = null;
      view.lastMatch = id;
      view.wrong = 0;
      L.markExt(S, id);
      save();
      if (view.matched.length >= view.left.length) {
        view.done = true;
        focusSelOnce = '.game-result .btn.primary';
        render();
        SFX.good();
        Speech.saySeq([q.doneSay, D.LINES.addSwap, D.EXT_BY_ID[view.extId].doneSay, D.LINES.opNext]);
      } else {
        focusSelOnce = '.twin-card:not(.is-matched)';
        render();
        SFX.good();
        Speech.saySeq([q.doneSay, D.LINES.addSwap]);
      }
    } else {
      view.wrong++;
      shakeEl(el);
      SFX.soft();
      Speech.say(L.retryFor('twins:' + view.wrong));
    }
  }

  /* ============================================================
   * 一样多小工坊 · 平均分
   * 一炉一炉来：料盘里有木料或点心，点一个筐就放一份。
   * 可以点「拿回一块」退回料盘；全部放完后才检查是不是每筐一样多。
   * 分得一样多就记入 extSolved；不要求先会除法或乘法口诀。
   * ============================================================ */
  function currentShareQuestion() {
    if (!view || view.name !== 'share') return null;
    const ext = D.EXT_BY_ID[view.extId || 'ext-share'];
    const id = view.queue[view.idx];
    return ext.questions.find(function (q) { return q.id === id; }) || null;
  }
  function shareRoundState(q) {
    return {
      tray: Array.from({ length: q.total }, function (_, i) { return i; }),
      baskets: Array.from({ length: q.baskets }, function () { return []; })
    };
  }
  function startShare(ext, from) {
    const wasLit = ext.questions.every(function (q) { return !!S.extSolved[q.id]; });
    const remaining = ext.questions.filter(function (q) { return !S.extSolved[q.id]; });
    const active = remaining.length ? remaining : ext.questions.slice();
    const q = active[0];
    const st = shareRoundState(q);
    show({
      name: 'share', extId: ext.id, extFrom: from === 'work-list' ? 'work-list' : 'home', wasLit: wasLit,
      queue: active.map(function (x) { return x.id; }), idx: 0, roundSolved: false, lastUneven: false, wrong: 0,
      tray: st.tray, baskets: st.baskets
    });
    Speech.saySeq([ext.intro, q.prompt]);
  }
  function shareTokenHtml(item) {
    return '<span class="share-token ' + item + '" aria-hidden="true">'
      + (item === 'wood' ? '<span class="wood-glyph">木</span>' : '<span class="dot-glyph"></span>')
      + '</span>';
  }
  function renderShare() {
    const q = currentShareQuestion();
    if (!q) return renderHome();
    const ext = D.EXT_BY_ID[view.extId || 'ext-share'];
    const backAct = view.extFrom === 'work-list' ? 'nav-worklist' : 'nav-home';
    const solved = !!view.roundSolved;
    const itemName = q.item === 'wood' ? '木料' : '点心';
    const unit = q.item === 'wood' ? '块' : '个';
    const tray = view.tray || [];
    const baskets = view.baskets || [];
    const placedCount = baskets.reduce(function (sum, arr) { return sum + arr.length; }, 0);
    const roundNo = ext.questions.findIndex(function (x) { return x.id === q.id; }) + 1;
    const pips = ext.questions.map(function (x) {
      const done = !!S.extSolved[x.id] || (solved && x.id === q.id);
      return '<i class="' + (done ? 'done' : (x.id === q.id ? 'cur' : '')) + '"></i>';
    }).join('');
    const trayHtml = tray.length
      ? tray.map(function () { return shareTokenHtml(q.item); }).join('')
      : '<span class="share-tray-empty">' + (solved ? '料盘空啦，每个筐一样多！' : '料盘空啦，看看是不是每个筐一样多') + '</span>';
    const basketsHtml = baskets.map(function (arr, i) {
      const n = arr.length;
      let cls = 'share-basket';
      if (solved) cls += ' is-full-ok';
      else if (view.lastUneven) {
        if (n > q.each) cls += ' is-over';
        else if (n < q.each) cls += ' is-short';
      }
      const disabled = solved || !tray.length;
      const pieces = n ? arr.map(function () { return shareTokenHtml(q.item); }).join('') : '<span class="share-basket-empty">空空的</span>';
      const hint = solved ? '一样多' : (tray.length ? '点一下放一' + unit : '再看一看');
      const label = '第 ' + (i + 1) + ' 个筐，现在有 ' + n + ' ' + unit + (solved ? '，已经一样多' : (tray.length ? '，点一下放一' + unit : '，料盘已空'));
      const back = !solved && n
        ? '<button type="button" class="share-back" data-act="share-take" data-basket="' + i + '" aria-label="从第 ' + (i + 1) + ' 个筐拿回一' + unit + '"><span aria-hidden="true">↩</span> 拿回一' + unit + '</button>'
        : '';
      return '<div class="share-basket-wrap">'
        + '<button type="button" class="' + cls + '" data-act="share-to" data-basket="' + i + '"' + (disabled ? ' disabled' : '') + ' aria-label="' + label + '">'
        + '<span class="share-basket-tag">筐 ' + (i + 1) + '</span>'
        + '<span class="share-basket-count" aria-hidden="true">' + n + '</span>'
        + '<span class="share-basket-items" aria-hidden="true">' + pieces + '</span>'
        + '<span class="share-drop-hint" aria-hidden="true">' + hint + '</span>'
        + '</button>' + back + '</div>';
    }).join('');
    let result = '';
    if (solved) {
      const groups = Array.from({ length: q.baskets }, function (_, i) {
        return '<span class="share-result-pill">筐 ' + (i + 1) + ' <b>' + q.each + '</b> ' + unit + '</span>';
      }).join('');
      const final = view.idx + 1 >= view.queue.length;
      result = '<div class="game-result share-result success-panel compact" role="status"><div class="success-flash">' + esc(q.doneSay) + '</div><div class="share-result-groups">' + groups + '<em>每筐一样多</em></div><div class="success-actions"><button type="button" class="btn primary" data-act="share-next">' + (final ? '完成 →' : '下一炉 →') + '</button><button type="button" class="btn soft" data-act="' + backAct + '">' + (backAct === 'nav-worklist' ? '回工单栏' : '回首页') + '</button></div></div>';
    }
    let tip = '点一下筐，就放一' + unit + '；点「拿回一' + unit + '」可以放回料盘再分。';
    if (view.lastUneven) tip = '还不一样多：哪个筐多了、哪个筐少了？点「拿回一' + unit + '」再分分看，或者全部倒回料盘。';
    else if (!tray.length && !solved) tip = '料盘空啦，看看每个筐是不是一样多。';
    const controls = solved ? '' : '<div class="share-controls">'
      + (placedCount ? '<button type="button" class="share-reset" data-act="share-reset">全部倒回料盘</button>' : '')
      + '<div class="share-tip' + (view.lastUneven ? ' is-warn' : '') + '" role="status">' + tip + '</div></div>';
    return '<div class="screen share-screen">'
      + topbar(ext.name, backAct, { say: false })
      + '<main class="screen-body share-body">'
      + '<div class="play-pips share-pips" aria-hidden="true">' + pips + '</div>'
      + promptCard(q.prompt)
      + '<div class="game-meter share-meter" role="status" aria-live="polite">第 ' + roundNo + ' / ' + ext.questions.length + ' 炉 · 料盘还剩 <b>' + tray.length + '</b> ' + unit + ' · 共 ' + q.baskets + ' 个筐</div>'
      + result
      + '<div class="share-stage' + (solved ? ' is-done' : '') + '">'
      + '<div class="share-tray-wrap"><div class="share-tray-label">料盘 · ' + itemName + '</div><div class="share-tray' + (tray.length ? '' : ' is-empty') + '">' + trayHtml + '</div></div>'
      + '<div class="share-baskets" style="--baskets:' + q.baskets + '">' + basketsHtml + '</div>'
      + '</div>' + controls
      + '</main></div>';
  }
  function checkShareCompletion() {
    const q = currentShareQuestion();
    if (!q) return;
    const equal = view.tray.length === 0 && view.baskets.every(function (arr) { return arr.length === q.each; });
    if (equal) {
      view.roundSolved = true;
      view.lastUneven = false;
      L.markExt(S, q.id);
      save();
      focusSelOnce = '.share-result .btn.primary';
      render();
      SFX.good();
      Speech.saySeq([q.doneSay, D.LINES.opNext]);
    } else {
      view.lastUneven = true;
      view.wrong++;
      render();
      SFX.soft();
      Speech.say(D.EXT_BY_ID[view.extId || 'ext-share'].unevenSay);
    }
  }
  function shareTo(idx) {
    if (view.name !== 'share' || view.roundSolved || !Number.isInteger(idx) || !view.baskets[idx] || !view.tray.length) return;
    view.baskets[idx].push(view.tray.shift());
    view.lastUneven = false;
    SFX.tap();
    if (!view.tray.length) checkShareCompletion();
    else render();
  }
  function shareTake(idx) {
    if (view.name !== 'share' || view.roundSolved || !Number.isInteger(idx) || !view.baskets[idx] || !view.baskets[idx].length) return;
    view.tray.push(view.baskets[idx].pop());
    view.tray.sort(function (a, b) { return a - b; });
    view.lastUneven = false;
    SFX.tap();
    render();
  }
  function shareReset() {
    if (view.name !== 'share' || view.roundSolved) return;
    const q = currentShareQuestion();
    if (!q) return;
    const st = shareRoundState(q);
    view.tray = st.tray;
    view.baskets = st.baskets;
    view.lastUneven = false;
    SFX.tap();
    render();
  }
  function shareNext() {
    if (view.name !== 'share' || !view.roundSolved) return;
    if (view.idx + 1 < view.queue.length) {
      view.idx++;
      const q = currentShareQuestion();
      const st = shareRoundState(q);
      view.tray = st.tray;
      view.baskets = st.baskets;
      view.roundSolved = false;
      view.lastUneven = false;
      view.wrong = 0;
      focusSelOnce = '.share-basket';
      render();
      SFX.tap();
      Speech.say(q.prompt);
    } else {
      finishBSession();
    }
  }

  function renderBDone() {
    const isExt = !!view.extId;
    const ext = isExt ? D.EXT_BY_ID[view.extId] : null;
    const name = ext ? ext.name : (D.B_BY_ID[view.stepId].id + ' ' + D.B_BY_ID[view.stepId].name);
    const skill = isExt ? '选做小挑战 · 不算必做' : D.B_BY_ID[view.stepId].skill;
    const backAct = isExt && view.extFrom === 'work-list' ? 'nav-worklist' : 'nav-home';
    let nextBtn = '';
    if (isExt) {
      nextBtn = view.extFrom === 'work-list'
        ? '<button class="btn primary" data-act="b-done-worklist"><span class="btn-ico" aria-hidden="true">▶</span>回工单栏</button>'
        : '<button class="btn primary" data-act="nav-home"><span class="btn-ico" aria-hidden="true">▶</span>回厂</button>';
    } else {
      // B5、B6 可以穿插：下一阶选任意一个已解锁、还没亮灯的台阶（如先做 B6，就回 B5）
      const next = D.B_STEPS.find(function (s) {
        return s.id !== view.stepId && L.isStepOpen(S, s.id) && !L.isStepLit(S, s.id);
      });
      if (view.fresh && next) {
        nextBtn = '<button class="btn primary" data-act="go-bstep" data-step="' + next.id + '"><span class="btn-ico" aria-hidden="true">▶</span>下一阶 · ' + next.id + ' ' + esc(next.name) + ' →</button>';
      } else {
        nextBtn = '<button class="btn primary" data-act="nav-home"><span class="btn-ico" aria-hidden="true">▶</span>回厂</button>';
      }
    }
    const retry = isExt
      ? '<button class="btn ghost" data-act="start-ext" data-ext="' + view.extId + '">再练一遍</button>'
      : (view.stepId === 'B7' ? '' : '<button class="btn ghost" data-act="go-bstep" data-step="' + view.stepId + '">再练一遍</button>');
    return '<div class="screen bdone-screen">'
      + topbar('这一阶', backAct, { say: false })
      + '<main class="screen-body bdone-body">'
      + (isExt
        ? '<div class="ext-done-icon" aria-hidden="true">' + (ext.icon || '✨') + '</div>'
        : '<div class="big-lamp' + (view.fresh ? ' on' : '') + '"><i></i></div>')
      + '<h2 class="bdone-title">' + esc(name) + '</h2>'
      + '<p class="bdone-msg' + (isExt ? ' ext-msg' : '') + '">'
      + (view.fresh ? (isExt ? '挑战完成，真棒！' : '亮灯啦！') : '又练了一遍，真棒！') + '</p>'
      + '<p class="bdone-skill">' + esc(skill) + '</p>'
      + '<div class="success-actions">' + nextBtn + retry
      + (isExt && view.extFrom === 'work-list' ? '<button class="btn ghost" data-act="nav-home">回厂</button>' : '')
      + '</div>'
      + '</main></div>';
  }

  /* ============================================================
   * 综合工单 / 选做拓展
   * ============================================================ */
  function startWork(woid) {
    show({ name: 'work-play', woid: woid, phase: 'task', ti: 0, ok: false, wrong: 0, hand: null, b7JustLit: false });
    sayWithOps(D.WO_BY_ID[woid].tasks[0].prompt, opsForWorkTask(D.WO_BY_ID[woid].tasks[0]));
  }
  function currentWorkQuestion() {
    if (view.name !== 'work-play' || view.phase !== 'task') return null;
    const wo = D.WO_BY_ID[view.woid];
    return wo.tasks[view.ti] || null;
  }
  function nextWorkOrder(currentId) {
    const curIdx = D.WORK_ORDERS.findIndex(function (w) { return w.id === currentId; });
    for (let k = 1; k <= D.WORK_ORDERS.length; k++) {
      const w = D.WORK_ORDERS[(curIdx + k) % D.WORK_ORDERS.length];
      if (!S.woDone[w.id]) return w;
    }
    return null;
  }

  function renderWorkList() {
    const extCards = D.EXTS.map(extCard).join('');

    return '<div class="screen worklist-screen">'
      + topbar('综合工单 · 6 张', 'nav-home')
      + '<main class="screen-body worklist-body">'
      + '<p class="work-intro">用数学，把字拼出来 · 听题 → 点数字答 → 亲手补料 / 拆件 → 成品入库</p>'
      + '<div class="wo-list">' + D.WORK_ORDERS.map(function (wo) {
        const done = !!S.woDone[wo.id];
        return '<button class="wo-big' + (done ? ' is-done' : '') + '" data-act="go-work" data-wo="' + wo.id + '">'
          + '<span class="wo-big-no">#' + wo.no + '</span>'
          + '<span class="wo-big-prod">' + esc(wo.id === 'w6' ? '品明' : woDisplay(wo)) + '</span>'
          + '<span class="wo-big-info"><b>' + esc(wo.name + ' · ' + wo.product) + '</b>'
          + '<small>' + esc(wo.recommend ? '可以先试这张' : (wo.id === 'w1' ? '还差几块？' : wo.id === 'w2' ? '每台一样多' : wo.id === 'w3' ? '一共要几块？' : wo.id === 'w4' ? '合起来，再添一个' : wo.id === 'w5' ? '拆下一块，还剩什么' : '哪个多？多几块？')) + '</small></span>'
          + (done ? '<span class="wo-stamp">' + ICON.check + '</span>' : '')
          + '</button>';
      }).join('') + '</div>'
      + '<section class="ext-section"><h3>选做小挑战 <small>给准备好了的孩子 · 不算必做</small></h3><div class="ext-grid">' + extCards + '</div></section>'
      + '</main></div>';
  }

  /* ------ 工单里的小标题 / 步骤条 ------ */
  function woStepBar(wo) {
    const phase = view.phase;
    const taskDone = phase === 'hands' || phase === 'done';
    const handsDone = phase === 'done';
    return '<div class="wo-steps" aria-hidden="true">'
      + '<span class="wo-step' + (phase === 'task' ? ' active' : (taskDone ? ' done' : '')) + '">1 答一答</span>'
      + '<span class="wo-step-arrow">›</span>'
      + '<span class="wo-step' + (phase === 'hands' ? ' active' : (handsDone ? ' done' : '')) + '">2 动手做</span>'
      + '<span class="wo-step-arrow">›</span>'
      + '<span class="wo-step' + (handsDone ? ' active' : '') + '">3 入库</span>'
      + '</div>';
  }

  /* ------ 工单任务阶段的画面（每张工单各自的蓝图） ------ */
  function renderWorkTaskVisual(wo, ti, solved) {
    if (wo.id === 'w1') {
      const h = wo.hands;
      let slots = '';
      for (let i = 0; i < h.total; i++) {
        if (i < h.have) slots += '<span class="hole filled"><span class="wood-glyph">木</span></span>';
        else slots += '<span class="hole empty">?</span>';
      }
      return '<div class="wo-blueprint"><div class="bp-title">要拼 <b>' + h.ch + '</b></div><div class="bp-slots">' + slots + '</div></div>';
    }
    if (wo.id === 'w2') {
      let tile = '';
      for (let i = 0; i < 6; i++) tile += '<span class="wo-tile ri">日</span>';
      return '<div class="wo-rows"><div class="wo-row-label">6 块日料</div><div class="wo-tile-row">' + tile + '</div>'
        + '<div class="wo-tables-mini"><span class="wo-table-mini">装配台 1 <b>?</b></span><span class="wo-table-mini">装配台 2 <b>?</b></span></div></div>';
    }
    if (wo.id === 'w3') {
      return '<div class="wo-rows"><div class="wo-two-tables">'
        + '<div class="wo-blueprint small"><div class="bp-title">每台拼 <b>林</b></div><div class="bp-slots"><span class="hole empty">?</span><span class="hole empty">?</span></div></div>'
        + '<div class="wo-blueprint small"><div class="bp-title">每台拼 <b>林</b></div><div class="bp-slots"><span class="hole empty">?</span><span class="hole empty">?</span></div></div>'
        + '</div></div>';
    }
    if (wo.id === 'w4') {
      if (ti === 0) return '<div class="wo-rows"><div class="wo-tile-row"><span class="wo-tile">人</span><span class="wo-tile">人</span></div><div class="wo-row-caption">合起来，是哪个字？</div></div>';
      if (ti === 1) return '<div class="wo-rows"><div class="wo-tile-row"><span class="wo-tile">人</span><span class="wo-tile">人</span><span class="wo-new-tile">+ 1</span></div><div class="wo-row-caption">再来一个人，变成哪个字？</div></div>';
      return '<div class="wo-rows"><div class="wo-tile-row"><span class="wo-tile">人</span><span class="wo-tile">人</span><span class="wo-tile">人</span></div><div class="wo-row-caption">数一数，一共有几个人？</div></div>';
    }
    if (wo.id === 'w5') {
      if (ti === 0) return '<div class="wo-rows"><div class="wo-char-big">明</div><div class="wo-row-caption">拆下 <b>日</b>，还剩几块？</div></div>';
      return '<div class="wo-rows"><div class="wo-tile-row"><span class="wo-tile dim">日</span><span class="wo-tile">月</span></div><div class="wo-row-caption">剩的那块是什么字？</div></div>';
    }
    // w6
    return '<div class="wo-rows"><div class="wo-compare-line"><span class="wo-side"><b>品</b> <i>口</i><i>口</i><i>口</i></span><span class="wo-side"><b>明</b> <i>日</i><i>月</i></span></div><div class="wo-row-caption">' + (ti === 0 ? '哪个用的部件多？' : '多几块？') + '</div></div>';
  }

  function renderWorkTaskAnswer(wo, task) {
    if (task.kind === 'number') {
      const opts = numberChoiceValues('work:' + task.id, task.answer, 6, []);
      return '<div class="options-title">数一数，选数字卡</div><div class="num-pad choice-pad" style="--choice-cols:' + opts.length + '">'
        + opts.map(function (n) { return choiceTileHtml(n, 'answer-work'); }).join('')
        + '</div>';
    }
    if (task.kind === 'char') {
      return '<div class="options-title">选一个字</div><div class="opt-grid char-opts">' + task.options.map(function (o) {
        return '<button class="opt" data-act="answer-work" data-val="' + esc(o) + '">' + o + '</button>';
      }).join('') + '</div>';
    }
    return '<div class="options-title">选一选</div><div class="opt-grid word-opts">' + task.options.map(function (o) {
      if (o === '一样多') return '<button type="button" class="opt word-opt choice-eq-opt" data-act="answer-work" data-val="一样多" aria-label="一样多"><span class="choice-eq-glyph" aria-hidden="true">＝</span><span>一样多</span></button>';
      return '<button type="button" class="opt word-opt" data-act="answer-work" data-val="' + esc(o) + '">' + o + '</button>';
    }).join('') + '</div>';
  }

  /* ------ 工单亲手做：补料 / 平分 / 加人 / 拆件 / 配对 ------ */
  function initHand(wo) {
    const h = wo.hands;
    if (h.kind === 'supply') return { placed: h.have };
    if (h.kind === 'share') return { sel: null, tables: h.tables === 2 ? [[], []] : Array.from({ length: h.tables }, function () { return []; }) };
    if (h.kind === 'addone') return { added: false };
    if (h.kind === 'remove') return { removed: false };
    if (h.kind === 'pair') return { sel: null, pairs: [] };
    return {};
  }

  function pairNeed(h) {
    return Math.min(h.left.parts.length, h.right.parts.length);
  }

  function glyphHtml(item) {
    if (item === '木') return '<span class="wood-glyph">木</span>';
    return '<span class="ri-glyph">' + item + '</span>';
  }

  function renderHands(wo) {
    const h = wo.hands;
    const st = view.hand;
    if (h.kind === 'supply') {
      let slots = '';
      for (let i = 0; i < h.total; i++) {
        if (i < st.placed) slots += '<span class="hole filled"><span class="wood-glyph">' + h.item + '</span></span>';
        else slots += '<span class="hole empty">?</span>';
      }
      let tray = '';
      for (let i = 0; i < h.total - st.placed; i++) tray += '<button class="supply-token wood" data-act="wo-supply-token" aria-label="木料"><span class="wood-glyph">' + h.item + '</span></button>';
      return '<div class="hand-box supply-box">'
        + '<div class="hand-title">要拼成 <b>' + h.ch + '</b>，还差 <b>' + (h.total - st.placed) + '</b> 块木</div>'
        + '<div class="bp-slots">' + slots + '</div>'
        + '<div class="conveyor"><div class="conveyor-belt">' + tray + '</div></div>'
        + '<p class="hand-tip">点一块木料，把它送到空位上</p>'
        + '</div>';
    }
    if (h.kind === 'share') {
      const tableTags = [];
      const placedIds = [];
      st.tables.forEach(function (arr) { arr.forEach(function (id) { placedIds.push(id); }); });
      let tray = '';
      for (let i = 0; i < h.total; i++) {
        if (placedIds.indexOf(i) < 0) tray += '<button class="supply-token' + (h.item === '木' ? ' wood' : ' ri') + (st.sel === i ? ' sel' : '') + '" data-act="wo-pick" data-tok="' + i + '">' + glyphHtml(h.item) + '</button>';
      }
      let tables = '';
      for (let t = 0; t < st.tables.length; t++) {
        const arr = st.tables[t];
        let inner = '';
        for (let k = 0; k < arr.length; k++) {
          inner += '<span class="placed-token" role="button" tabindex="0" data-act="wo-takeback" data-table="' + t + '" data-tok="' + arr[k] + '">' + glyphHtml(h.item) + '<small>拿走</small></span>';
        }
        if (!inner) inner = '<span class="table-empty">?</span>';
        tables += '<div class="wo-table" data-act="wo-table" data-table="' + t + '" role="button" tabindex="0">'
          + '<div class="table-tag">装配台 ' + (t + 1) + ' · <b>' + arr.length + '</b> 块</div>'
          + '<div class="table-parts">' + inner + '</div></div>';
      }
      return '<div class="hand-box share-box">'
        + '<div class="hand-title">把 ' + h.total + ' 块' + h.item + '料分到 ' + st.tables.length + ' 张装配台，每台一样多</div>'
        + '<div class="hand-tray"><span class="tray-tag">料盘</span><div class="tray-body">' + (tray || '<span class="tray-empty">料都分完啦</span>') + '</div></div>'
        + '<div class="wo-tables">' + tables + '</div>'
        + '<p class="hand-tip">' + (st.sel == null ? '先点一块料，再点一张装配台' : '已经拿起一块料，点一张装配台放上去') + ' · 点台上的料可以拿回来</p>'
        + '</div>';
    }
    if (h.kind === 'addone') {
      const added = st.added;
      return '<div class="hand-box addone-box">'
        + '<div class="hand-title">把 <b>从</b> 再加上一个人，会变成哪个字？</div>'
        + '<div class="addone-stage"><span class="wo-char big">从</span><span class="addone-plus">再来</span>'
        + (added
          ? '<span class="wo-char big">众</span>'
          : '<button class="supply-token person" data-act="wo-addone"><span class="ri-glyph">人</span></button>')
        + '</div>'
        + '<p class="hand-tip">点一下这个人，把他加进来</p>'
        + '</div>';
    }
    if (h.kind === 'remove') {
      return '<div class="hand-box remove-box">'
        + '<div class="hand-title">从 <b>明</b> 里拆下 <b>日</b></div>'
        + '<div class="wo-assembly big"><button class="wo-piece removable" data-act="wo-remove" data-part="日">日</button><span class="wo-piece stay">月</span></div>'
        + '<p class="hand-tip">点一下「日」，把它拆下来</p>'
        + '</div>';
    }
    // pair（w6）：孩子亲手一一配对，全部配完才找出多出来的一块
    const left = h.left, right = h.right;
    const hand = st || { sel: null, pairs: [] };
    const pairs = hand.pairs || [];
    const need = pairNeed(h);
    const ready = pairs.length >= need;
    function isPaired(side, i) {
      return pairs.some(function (p) { return (side === 'left' ? p.l : p.r) === i; });
    }
    function partHtml(side, p, i) {
      const paired = isPaired(side, i);
      const picked = !paired && hand.sel && hand.sel.side === side && hand.sel.idx === i;
      const extra = ready && side === 'left' && !paired;
      let cls = 'cmp-item part pair-choice';
      if (paired) cls += ' is-paired';
      if (picked) cls += ' is-picked';
      if (extra) cls += ' pair-extra';
      let attrs = 'type="button" data-pair-item data-side="' + side + '" data-idx="' + i + '"';
      if (paired) attrs += ' disabled aria-label="已配对"';
      else if (extra) attrs += ' data-act="wo-extra" aria-label="多出来的这一块，点一下"';
      else attrs += ' data-act="pair-pick" aria-label="' + (side === 'left' ? '品' : '明') + '的 ' + p + '，第 ' + (i + 1) + ' 块"';
      return '<button class="' + cls + '" ' + attrs + '>' + p + '</button>';
    }
    let tip = '先点品的一块，再点明的一块，配成一对。';
    if (hand.sel) {
      const selPart = hand.sel.side === 'left' ? left.parts[hand.sel.idx] : right.parts[hand.sel.idx];
      tip = '已经选了「' + selPart + '」，再点另一边的一块。';
    }
    if (ready) tip = '都配好啦！多出来的一块在哪里？点一下它。';
    return '<div class="hand-box pair-box">'
      + '<div class="hand-title">给 <b>品</b> 和 <b>明</b> 的部件一一配对</div>'
      + '<div class="pair-wrap">'
      + '<div class="cmp-cols">'
      + '<div class="cmp-col" data-side="left"><span class="cmp-side-tag">品 · 3 块</span><div class="cmp-items">'
      + left.parts.map(function (p, i) { return partHtml('left', p, i); }).join('')
      + '</div></div>'
      + '<div class="cmp-col" data-side="right"><span class="cmp-side-tag">明 · 2 块</span><div class="cmp-items">'
      + right.parts.map(function (p, i) { return partHtml('right', p, i); }).join('')
      + '</div></div>'
      + '</div>'
      + '<svg class="pair-lines" aria-hidden="true"></svg>'
      + '</div>'
      + '<p class="hand-tip">' + esc(tip) + '</p>'
      + '<p class="pair-progress" role="status">已配成 ' + pairs.length + ' / ' + need + ' 对</p>'
      + '</div>';
  }

  function renderWorkDone(wo) {
    const display = { w1: ['森'], w2: ['晶', '晶'], w3: ['林', '林'], w4: ['众'], w5: ['月'], w6: ['品', '明'] }[wo.id] || [];
    const prods = display.map(function (c) { return '<span class="done-char">' + c + '</span>'; }).join('');
    const next = nextWorkOrder(wo.id);
    const allDone = D.WORK_ORDERS.every(function (w) { return !!S.woDone[w.id]; });
    return '<main class="screen-body wo-done-body">'
      + '<div class="done-stamp"><span>成品入库</span><i>' + ICON.check + '</i></div>'
      + '<div class="done-prods' + (display.length > 1 ? ' multi' : '') + '">' + prods + '</div>'
      + '<h2 class="wo-done-title">' + esc(wo.name + ' · ' + wo.product) + ' 完成！</h2>'
      + (view.b7JustLit ? '<p class="done-b7">B7 用起来 · 亮灯啦！</p>' : '')
      + (allDone ? '<p class="done-all">6 张综合工单都做完啦，真了不起！</p>' : '')
      + '<div class="success-actions">'
      + (next ? '<button class="btn primary" data-act="wo-done-next"><span class="btn-ico" aria-hidden="true">▶</span>下一张工单 →</button>' : '')
      + '<button class="btn ghost" data-act="wo-done-list">回工单栏</button>'
      + '</div></main>';
  }

  function renderWorkPlay() {
    const wo = D.WO_BY_ID[view.woid];
    const title = '工单 #' + wo.no + ' · ' + wo.name;
    let body;
    if (view.phase === 'task') {
      const task = wo.tasks[view.ti];
      const solved = !!view.ok;
      let answerArea;
      if (solved) {
        let goLabel = { w1: '去补料 →', w2: '去分一分 →', w3: '去送料 →', w4: '去加人 →', w5: '去拆件 →', w6: '去配对 →' }[wo.id] || '下一步 →';
        if (view.ti + 1 < wo.tasks.length) goLabel = '下一问 →';
        answerArea = '<div class="success-panel compact">'
          + '<div class="success-flash">' + esc(task.doneSay || L.praiseFor(task.id)) + '</div>'
          + '<div class="success-actions"><button class="btn primary" data-act="work-next"><span class="btn-ico" aria-hidden="true">▶</span>' + goLabel + '</button></div></div>';
      } else {
        answerArea = renderWorkTaskAnswer(wo, task);
      }
      body = promptCard(task.prompt)
        + '<div class="visual-card wo-visual">' + renderWorkTaskVisual(wo, view.ti, solved)
        + (solved ? '' : '<button class="hint-btn" data-act="wo-hint">' + ICON.replay + ' 再数一遍</button>')
        + '</div>'
        + '<div class="answer-area">' + answerArea + '</div>';
    } else {
      const solved = view.phase === 'done';
      if (solved) {
        body = renderWorkDone(wo);
      } else {
        body = '<div class="wo-hand">' + renderHands(wo)
          + '<div class="wo-help-row">'
          + '<button class="hint-btn" data-act="say-prompt">' + ICON.speaker + ' 再听一遍</button>'
          + '<button class="hint-btn" data-act="wo-hint">' + ICON.replay + ' 再数一遍</button>'
          + '</div></div>';
      }
    }
    return '<div class="screen workplay-screen">'
      + topbar(title, 'nav-worklist', { say: view.phase === 'done' })
      + '<main class="screen-body workplay-body">'
      + woStepBar(wo)
      + body
      + '</main></div>';
  }

  /* ============================================================
   * 家长页
   * ============================================================ */
  function renderParent() {
    const rows = D.B_STEPS.map(function (step) {
      const open = L.isStepOpen(S, step.id);
      const lit = L.isStepLit(S, step.id);
      const solved = L.solvedCount(S, step.id);
      const total = step.id === 'B7' ? D.WORK_ORDERS.length : step.questions.length;
      return '<tr><td><b>' + step.id + '</b> ' + esc(step.name) + '</td><td>' + (lit ? '已亮灯' : open ? '可以进' : '未解锁') + '</td><td>' + solved + ' / ' + total + '</td></tr>';
    }).join('');
    const aDone = Object.keys(S.aSolved).filter(function (k) { return !!D.A_BY_ID[k]; }).length;
    const aTotal = D.A_QUESTIONS.length;
    const packLabel = AUDIO_EXTERNAL ? '内置语音（在线）' : '内置语音（离线）';
    const voiceInfo = S.voice === 'pack'
      ? (AUDIO_EXTERNAL
        ? '内置语音：' + Speech.voiceCount() + ' 条预录，用到哪条加载哪条。'
        : '内置语音：' + Speech.voiceCount() + ' 条预录，断网也能用。')
      : '系统语音：' + (!Speech.ttsAvailable() ? '这个浏览器没有 speechSynthesis，会自动改用内置语音'
        : (Speech.zhName() || '没有找到中文声音，会自动改用内置语音'));
    return '<div class="screen parent-screen">'
      + '<header class="topbar"><button class="tb-btn back" data-act="parent-close" aria-label="返回">' + ICON.back + '<span>回厂</span></button><div class="tb-title">家长页</div><span class="tb-spacer"></span></header>'
      + '<main class="screen-body parent-body">'
      + '<section class="p-card p-storage' + (storageProblem ? ' is-warn' : '') + '"><h2>存档</h2>'
      + '<p class="p-line storage-status" role="status">' + esc(storageStatusText()) + '</p></section>'
      + '<section class="p-card"><h2>进度</h2>'
      + '<p class="p-line">A 线字料：练过 ' + L.practicedChars(S) + ' / 24 个字，做对过 ' + aDone + ' / ' + aTotal + ' 道题。<br>综合工单：' + L.solvedCount(S, 'B7') + ' / 6 张' + (L.aLineDone(S) ? '（A 线 24 个字都练过）' : '') + '</p>'
      + '<table class="p-table"><tbody>' + rows + '</tbody></table></section>'
      + '<section class="p-card"><h2>家长解锁</h2>'
      + '<label class="p-switch"><input type="checkbox" data-act="toggle-openall"' + (S.openAll ? ' checked' : '') + '><span>全部解锁（跳过台阶，工单也直接出现）</span></label>'
      + '<p class="p-note">默认：本阶 8 道题都答对过就亮灯并解锁下一阶；B5 加法、B6 减法可以穿插着做，两阶都亮灯（或 A 线 24 个字都练过），综合工单就会出现。亮灯只是练习记录，不等于已经掌握；这里不记录错误次数，也不记录是否独立作答。</p></section>'
      + '<section class="p-card"><h2>语音</h2>'
      + '<div class="p-voice"><button class="vbtn' + (S.voice === 'pack' ? ' on' : '') + '" data-act="voice-mode" data-val="pack" aria-pressed="' + (S.voice === 'pack' ? 'true' : 'false') + '">' + packLabel + '</button><button class="vbtn' + (S.voice === 'sys' ? ' on' : '') + '" data-act="voice-mode" data-val="sys" aria-pressed="' + (S.voice === 'sys' ? 'true' : 'false') + '">系统语音</button></div>'
      + '<p class="p-note">' + esc(voiceInfo) + '</p>'
      + '<button class="btn soft" data-act="voice-test"><span aria-hidden="true">🔊</span> 点这里试一下声音</button></section>'
      + '<section class="p-card"><h2>重置</h2>'
      + (view.confirmReset
        ? '<p class="p-line">确定要清空所有进度吗？</p><div class="btn-row"><button class="btn danger" data-act="reset-yes">确定重置</button><button class="btn ghost" data-act="reset-no">先不重置</button></div>'
        : '<button class="btn ghost" data-act="reset-ask">重置全部进度</button>')
      + '</section>'
      + '<p class="p-foot">识字装配厂 v0.1 原型 · 内容依据 docs/题表.md · 不记分、不限时</p>'
      + '</main></div>';
  }

  /* ============================================================
   * 休息角：三个单纯的小游戏
   * 只改 view 里的临时状态；不记分、不限时、不调用 save()。
   * ============================================================ */
  function shuffleOrder(n, rnd) {
    const a = Array.from({ length: n }, function (_, i) { return i; });
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ----- 小游戏 1：戳泡泡 -----
   * 三波浪花。泡泡从池底往上飘，飘出池口就不算；点破泡泡，手快能连破，
   * 金泡泡还会把当时池里的其他泡泡一起带走。漏掉不罚，池子会补上新泡泡。 */
  const BUBBLE_WAVES = [
    { need: 5, active: 3, minMs: 7600, maxMs: 9400, goldEvery: 3 },
    { need: 6, active: 4, minMs: 6400, maxMs: 8000, goldEvery: 3 },
    { need: 7, active: 4, minMs: 5400, maxMs: 7000, goldEvery: 3 }
  ];
  const BUBBLE_WORDS = ['啵', '噗', '咕', '啪', '噜', '哇'];
  const BUBBLE_HUES = [198, 38, 330, 154, 264, 16, 184];
  const BUBBLE_LANES = [22, 50, 78, 36, 64];
  const BUBBLE_COMBO_MS = 1350;
  function bubbleSpec() {
    return BUBBLE_WAVES[Math.min(BUBBLE_WAVES.length - 1, Math.max(0, (view.wave || 1) - 1))];
  }
  function bubbleSpeedFactor() {
    return Math.max(0.72, 1 - Math.max(0, (view.round || 1) - 1) * 0.05);
  }
  function bubbleProgress(b, now) {
    return Math.max(0, Math.min(1.08, (now - b.startAt) / b.duration));
  }
  function bubbleXY(b, progress) {
    const p = Math.max(0, Math.min(1, progress));
    return { x: b.x + b.drift * p, y: 102 - 111 * p };
  }
  function addBubbleToPool() {
    const spec = bubbleSpec();
    const seq = view.seq++;
    const rnd = D.mulberry32(D.hashStr('bubble-v2:' + view.round + ':' + view.wave + ':' + seq));
    const gold = seq > 0 && seq % spec.goldEvery === 0;
    const sizes = [68, 82, 74, 90];
    const size = gold ? 88 : sizes[seq % sizes.length];
    const b = {
      id: seq,
      gold: gold,
      word: gold ? '✦' : BUBBLE_WORDS[(seq + view.wave - 1) % BUBBLE_WORDS.length],
      hue: gold ? 42 : BUBBLE_HUES[(seq + view.wave - 1) % BUBBLE_HUES.length],
      size: size,
      x: BUBBLE_LANES[seq % BUBBLE_LANES.length] + (rnd() * 9 - 4.5),
      drift: rnd() * 13 - 6.5,
      startAt: Date.now(),
      duration: (spec.minMs + rnd() * (spec.maxMs - spec.minMs)) * bubbleSpeedFactor() * (gold ? 0.9 : 1),
      state: 'active'
    };
    view.bubbles.push(b);
    return b;
  }
  function fillBubblePool() {
    const spec = bubbleSpec();
    let active = view.bubbles.filter(function (b) { return b.state === 'active'; }).length;
    while (active < spec.active && view.popped + active < spec.need) {
      addBubbleToPool();
      active++;
    }
  }
  function renderBubble() {
    const spec = bubbleSpec();
    const wave = view.wave || 1;
    const now = Date.now();
    const bubbles = view.bubbles.filter(function (b) { return b.state === 'active'; }).map(function (b) {
      const pos = bubbleXY(b, bubbleProgress(b, now));
      return '<button type="button" class="bubble' + (b.gold ? ' is-gold' : '') + '" style="left:' + pos.x.toFixed(2) + '%;top:' + pos.y.toFixed(2) + '%;--bsize:' + b.size + 'px;--h:' + b.hue + '" data-act="bubble-pop" data-idx="' + b.id + '" aria-label="' + (b.gold ? '金泡泡，戳破它会把还没飘走的泡泡一起带着破' : '泡泡，快要飘走了，快戳破它') + '" aria-pressed="false"><span class="bubble-word" aria-hidden="true">' + b.word + '</span></button>';
    }).join('');
    const dots = BUBBLE_WAVES.map(function (_, i) {
      return '<i class="' + (i < wave - 1 ? 'is-done' : i === wave - 1 ? 'is-now' : '') + '"></i>';
    }).join('');
    const comboText = view.combo >= 2 ? '连破 ×' + view.combo : '金泡泡会连破';
    let result = '';
    if (view.phase === 'clear') {
      result = '<div class="game-result success-panel compact bubble-result" role="status"><div class="success-flash">第 ' + wave + ' 浪清空啦！</div><div class="bubble-result-sub">戳破了 ' + view.popped + ' 个泡泡 · 下一浪会飘得更快</div><div class="success-actions"><button type="button" class="btn primary" data-act="bubble-next">迎接下一浪</button><button type="button" class="btn soft" data-act="nav-home">回首页</button></div></div>';
    } else if (view.phase === 'done') {
      result = '<div class="game-result success-panel compact bubble-result" role="status"><div class="success-flash">' + esc(D.LINES.gameBubbleDone) + '</div><div class="bubble-result-sub">三波浪花都追上了，真轻松！</div><div class="success-actions"><button type="button" class="btn primary" data-act="bubble-again">再玩一池</button><button type="button" class="btn soft" data-act="nav-home">回首页</button></div></div>';
    }
    const resting = view.phase === 'clear' || view.phase === 'done';
    return '<div class="screen game-screen bubble-screen">'
      + topbar('戳泡泡', 'nav-home')
      + '<main class="screen-body game-body bubble-body' + (resting ? ' is-finished' : '') + '">'
      + promptCard(D.LINES.gameBubbleIntro)
      + '<div class="game-meter bubble-meter" role="status" aria-live="polite"><span class="wave-dots" aria-label="第 ' + wave + ' 浪，共 ' + BUBBLE_WAVES.length + ' 浪">' + dots + '</span><span id="bubble-count">第 ' + wave + '/' + BUBBLE_WAVES.length + ' 浪 · 已戳破 <b>' + Math.min(view.popped, spec.need) + '</b> / ' + spec.need + '</span><span id="bubble-combo" class="combo-tag' + (view.combo >= 2 ? ' is-hot' : '') + '">' + comboText + '</span></div>'
      + result
      + (resting ? '' : '<div class="bubble-pond">' + bubbles
        + '<div class="bubble-ripple" aria-hidden="true"></div><span class="bubble-bottom-glow" aria-hidden="true"></span></div>')
      + '</main></div>';
  }
  function updateBubbleHud() {
    const spec = bubbleSpec();
    const count = document.getElementById('bubble-count');
    if (count) count.innerHTML = '第 ' + view.wave + '/' + BUBBLE_WAVES.length + ' 浪 · 已戳破 <b>' + Math.min(view.popped, spec.need) + '</b> / ' + spec.need;
    const combo = document.getElementById('bubble-combo');
    if (combo) {
      combo.textContent = view.combo >= 2 ? '连破 ×' + view.combo : '金泡泡会连破';
      combo.classList.toggle('is-hot', view.combo >= 2);
    }
  }
  function bubbleMarkPopped(b, now) {
    if (b.state !== 'active') return false;
    b.state = 'popped';
    view.popped++;
    view.combo = (view.lastPopAt && now - view.lastPopAt <= BUBBLE_COMBO_MS) ? view.combo + 1 : 1;
    view.lastPopAt = now;
    const el = app.querySelector('.bubble[data-idx="' + b.id + '"]');
    if (el) {
      el.classList.add('is-popped');
      if (b.gold) el.classList.add('is-gold-pop');
      el.setAttribute('aria-pressed', 'true');
      el.setAttribute('tabindex', '-1');
      el.setAttribute('aria-label', b.gold ? '金泡泡，已经戳破' : '泡泡，已经戳破');
    }
    return true;
  }
  function popBubble(el) {
    if (view.name !== 'game-bubble' || view.phase !== 'playing') return;
    const id = Number(el.getAttribute('data-idx'));
    const b = view.bubbles.filter(function (x) { return x.id === id && x.state === 'active'; })[0];
    if (!b) return;
    const now = Date.now();
    bubbleMarkPopped(b, now);
    SFX.pop(view.combo);
    if (b.gold) {
      view.goldPopped = (view.goldPopped || 0) + 1;
      SFX.sparkle();
      view.bubbles.forEach(function (other) {
        if (other.state === 'active') bubbleMarkPopped(other, now);
      });
    }
    updateBubbleHud();
    if (view.popped >= bubbleSpec().need) finishBubbleWave();
    else scheduleBubbleRefill();
  }
  function scheduleBubbleRefill() {
    if (view.phase !== 'playing' || view.refillPending) return;
    view.refillPending = true;
    gameLater(function () {
      view.refillPending = false;
      if (view.name !== 'game-bubble' || view.phase !== 'playing') return;
      view.bubbles = view.bubbles.filter(function (b) { return b.state === 'active'; });
      fillBubblePool();
      render();
    }, 300);
  }
  function bubbleTick() {
    if (view.name !== 'game-bubble' || view.phase !== 'playing') return;
    const now = Date.now();
    let escaped = false;
    view.bubbles.forEach(function (b) {
      if (b.state !== 'active') return;
      const p = bubbleProgress(b, now);
      const el = app.querySelector('.bubble[data-idx="' + b.id + '"]');
      if (p >= 1) {
        b.state = 'escaped';
        escaped = true;
        if (el) {
          el.classList.add('is-escaped');
          el.setAttribute('tabindex', '-1');
          el.setAttribute('aria-label', '泡泡飘走了');
        }
      } else if (el) {
        const pos = bubbleXY(b, p);
        el.style.left = pos.x.toFixed(2) + '%';
        el.style.top = pos.y.toFixed(2) + '%';
      }
    });
    if (escaped) {
      view.combo = 0;
      view.lastPopAt = 0;
      view.escaped = (view.escaped || 0) + 1;
      updateBubbleHud();
      SFX.soft();
      scheduleBubbleRefill();
    }
  }
  function finishBubbleWave() {
    view.phase = 'resolving';
    if (gameTicker) { clearInterval(gameTicker); gameTicker = 0; }
    const final = view.wave >= BUBBLE_WAVES.length;
    gameLater(function () {
      if (view.name !== 'game-bubble' || view.phase !== 'resolving') return;
      if (final) {
        view.phase = 'done';
        view.done = true;
        focusSelOnce = '.game-result .btn.primary';
        render();
        SFX.good();
        Speech.say(D.LINES.gameBubbleDone);
      } else {
        view.phase = 'clear';
        focusSelOnce = '.game-result .btn.primary';
        render();
        SFX.lamp();
      }
    }, 420);
  }
  function beginBubbleWave(wave) {
    view.wave = wave;
    view.phase = 'playing';
    view.bubbles = [];
    view.seq = 0;
    view.popped = 0;
    view.escaped = 0;
    view.goldPopped = 0;
    view.combo = 0;
    view.lastPopAt = 0;
    view.refillPending = false;
    view.done = false;
    fillBubblePool();
    startGameTicker(bubbleTick, 70);
    render();
  }
  function startBubble(round) {
    show({ name: 'game-bubble', round: round || 1, wave: 1, phase: 'playing', bubbles: [], seq: 0, popped: 0, escaped: 0, goldPopped: 0, combo: 0, lastPopAt: 0, refillPending: false, done: false });
    beginBubbleWave(1);
    Speech.say(D.LINES.gameBubbleIntro);
  }

  /* ----- 小游戏 2：翻翻配对 -----
   * 三关递进：3 对 → 4 对 → 6 对。翻到的是装配厂的真实零件（齿轮、弹簧、螺丝……），
   * 每配成一对就放进「零件筐」；连着配对成功会亮起连对标记，翻错只轻轻扣回。 */
  const MEMORY_STAGES = [
    { pairs: 3, cols: 3, name: '三对热身' },
    { pairs: 4, cols: 4, name: '四对加速' },
    { pairs: 6, cols: 4, name: '六对满筐' }
  ];
  const MEMORY_PARTS = [
    { id: 'gear', name: '齿轮', icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 12a20 20 0 1 0 0 40 20 20 0 0 0 0-40Zm0 12a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0-2 4-8h8l-2 9 7 4 8-3 4 8-8 5v8l8 5-4 8-8-3-7 4 2 9h-8l-4-8-4 8h-8l2-9-7-4-8 3-4-8 8-5v-8l-8-5 4-8 8 3 7-4-2-9h8l4 8Z" fill="#e39a3b" stroke="#a45f1d" stroke-width="2.4" stroke-linejoin="round"/><circle cx="32" cy="32" r="7" fill="#fff4db" stroke="#a45f1d" stroke-width="2"/></svg>' },
    { id: 'spring', name: '弹簧', icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 10h28M15 18h34L15 26h34L15 34h34L15 42h34L15 50h34M18 56h28" fill="none" stroke="#328a8a" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
    { id: 'nut', name: '螺母', icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6 54 19v26L32 58 10 45V19Z" fill="#8a9db0" stroke="#4b6379" stroke-width="2.8" stroke-linejoin="round"/><circle cx="32" cy="32" r="13" fill="#fff9ec" stroke="#4b6379" stroke-width="2.8"/><circle cx="32" cy="32" r="8" fill="none" stroke="#c5d2dd" stroke-width="2"/></svg>' },
    { id: 'bolt', name: '螺丝', icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 9h24v11H20z" fill="#7fb5d6" stroke="#3f6a86" stroke-width="2.6" stroke-linejoin="round"/><path d="M25 20h14l4 7H21z" fill="#9cc9e2" stroke="#3f6a86" stroke-width="2.6" stroke-linejoin="round"/><path d="M26 27h12v28H26z" fill="#7fb5d6" stroke="#3f6a86" stroke-width="2.6" stroke-linejoin="round"/><path d="M23 34h18M23 41h18M25 48h14M28 14h8" fill="none" stroke="#2f5670" stroke-width="2.8" stroke-linecap="round"/></svg>' },
    { id: 'wheel', name: '轮子', icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="25" fill="#3f4c58"/><circle cx="32" cy="32" r="17" fill="#a9bccb"/><path d="M32 17v11M32 36v11M17 32h11M36 32h11M21 21l8 8M35 35l8 8M43 21l-8 8M29 35l-8 8" fill="none" stroke="#63798b" stroke-width="4.2" stroke-linecap="round"/><circle cx="32" cy="32" r="6" fill="#ffd36e" stroke="#99611b" stroke-width="2.2"/></svg>' },
    { id: 'cell', name: '电池', icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="25" y="6" width="14" height="9" rx="3" fill="#557a60"/><rect x="15" y="13" width="34" height="44" rx="8" fill="#7fbf72" stroke="#39764c" stroke-width="2.8"/><path d="M34 20 24 36h8l-2 12 11-17h-8z" fill="#fff4b0" stroke="#c89b2e" stroke-width="1.8" stroke-linejoin="round"/></svg>' }
  ];
  const MEMORY_BY_ID = {};
  MEMORY_PARTS.forEach(function (k) { MEMORY_BY_ID[k.id] = k; });
  function memorySpec(stage) {
    return MEMORY_STAGES[Math.min(MEMORY_STAGES.length - 1, Math.max(0, (stage || 1) - 1))];
  }
  function memoryPartsFor(round, stage) {
    const n = memorySpec(stage).pairs;
    const off = ((Math.max(1, round || 1) - 1) * 2) % MEMORY_PARTS.length;
    const out = [];
    for (let i = 0; i < n; i++) out.push(MEMORY_PARTS[(off + i) % MEMORY_PARTS.length]);
    return out;
  }
  function memoryDeck(round, stage) {
    const bag = [];
    memoryPartsFor(round, stage).forEach(function (k) { bag.push(k.id); bag.push(k.id); });
    const order = shuffleOrder(bag.length, D.mulberry32(D.hashStr('memory-v2:' + round + ':' + stage)));
    return order.map(function (i) { return bag[i]; });
  }
  function memoryTokenHtml(k) {
    return '<span class="memory-token token-' + k.id + '">' + k.icon + '<small>' + esc(k.name) + '</small></span>';
  }
  function renderMemory() {
    const stage = view.stage || 1;
    const spec = memorySpec(stage);
    const round = view.round || 1;
    const open = view.open || [], matched = view.matched || [], bin = view.bin || [];
    const found = bin.length;
    let body = '';
    if (view.phase === 'clear' || view.phase === 'done') {
      const final = view.phase === 'done';
      const head = final ? esc(D.LINES.gameMemoryDone) : '第 ' + stage + ' 关，' + spec.pairs + ' 对零件全配齐！';
      const sub = final ? '三关全部通过，六个零件都进了零件筐。' : '零件筐满了！下一关的卡片会更多。';
      const primary = final
        ? '<button type="button" class="btn primary" data-act="memory-again">再洗一次牌</button>'
        : '<button type="button" class="btn primary" data-act="memory-next">下一关</button>';
      body = '<div class="game-result success-panel compact memory-result" role="status"><div class="success-flash">' + head + '</div><div class="memory-reward" aria-label="配齐的零件">' + bin.map(function (id) { return memoryTokenHtml(MEMORY_BY_ID[id]); }).join('') + '</div><div class="memory-result-sub">' + sub + ' 最多连对 ' + (view.bestStreak || 0) + ' 次。</div><div class="success-actions">' + primary + '<button type="button" class="btn soft" data-act="nav-home">回首页</button></div></div>';
    } else {
      let cards = '';
      (view.deck || []).forEach(function (kindId, i) {
        const k = MEMORY_BY_ID[kindId];
        if (!k) return;
        const isOpen = open.indexOf(i) >= 0, isMatched = matched.indexOf(i) >= 0;
        const face = isOpen || isMatched;
        const label = isMatched ? k.name + '，已经配对' : isOpen ? k.name + '，翻开了' : '第 ' + (i + 1) + ' 张卡片，背面朝上';
        cards += '<button type="button" class="memory-card memory-' + k.id + (face ? ' is-open' : '') + (isMatched ? ' is-matched' : '') + '" data-act="memory-flip" data-idx="' + i + '"' + (isMatched ? ' tabindex="-1"' : '') + ' aria-label="' + label + '" aria-pressed="' + (face ? 'true' : 'false') + '"><span class="memory-card-in" aria-hidden="true"><span class="memory-face memory-front"><span class="memory-front-mark">?</span></span><span class="memory-face memory-back"><span class="memory-back-tile">' + k.icon + '</span><span class="memory-back-name">' + esc(k.name) + '</span></span></span></button>';
      });
      let slots = '';
      for (let i = 0; i < spec.pairs - found; i++) slots += '<span class="memory-slot" aria-hidden="true"></span>';
      const tray = '<div class="memory-tray" aria-label="零件筐，已放进 ' + found + ' 个零件，共 ' + spec.pairs + ' 个"><span class="memory-tray-tag">零件筐</span><div class="memory-tray-items">' + bin.map(function (id) { return memoryTokenHtml(MEMORY_BY_ID[id]); }).join('') + slots + '</div></div>';
      body = tray + '<div class="memory-grid memory-cols-' + spec.cols + ' memory-grid-' + (view.deck || []).length + '" role="group" aria-label="翻牌区，' + spec.pairs + ' 对零件">' + cards + '</div>';
    }
    const streakText = view.streak >= 2 ? '连对 ×' + view.streak : (found ? '再记一记，接着找' : '翻两张，找一样的零件');
    return '<div class="screen game-screen memory-screen memory-stage-' + stage + '">'
      + topbar('翻翻配对', 'nav-home')
      + '<main class="screen-body game-body memory-body' + (view.phase === 'clear' || view.phase === 'done' ? ' is-finished' : '') + '">'
      + promptCard(D.LINES.gameMemoryIntro)
      + '<div class="game-meter memory-meter" role="status" aria-live="polite"><span id="memory-count">第 ' + stage + '/' + MEMORY_STAGES.length + ' 关 · 已配成 <b>' + found + '</b> / ' + spec.pairs + ' 对</span><span id="memory-streak" class="combo-tag' + (view.streak >= 2 ? ' is-hot' : '') + '">' + streakText + '</span></div>'
      + body
      + '</main></div>';
  }
  function beginMemoryStage(stage) {
    clearTimeout(gameTimer);
    gameTimer = 0;
    view.stage = stage;
    view.phase = 'playing';
    view.done = false;
    view.deck = memoryDeck(view.round || 1, stage);
    view.open = [];
    view.matched = [];
    view.bin = [];
    view.lock = false;
    view.streak = 0;
    render();
  }
  function startMemory(round) {
    show({ name: 'game-memory', round: round || 1, stage: 1, phase: 'playing', deck: [], open: [], matched: [], bin: [], lock: false, done: false, streak: 0, bestStreak: 0 });
    beginMemoryStage(1);
    Speech.say(D.LINES.gameMemoryIntro);
  }
  function flipMemory(idx) {
    if (view.name !== 'game-memory' || view.phase !== 'playing' || view.lock) return;
    if (!Number.isInteger(idx) || idx < 0 || idx >= view.deck.length || view.matched.indexOf(idx) >= 0 || view.open.indexOf(idx) >= 0) return;
    view.open.push(idx);
    if (view.open.length === 1) { render(); SFX.tap(); return; }
    const a = view.open[0], b = view.open[1];
    if (view.deck[a] === view.deck[b]) {
      view.matched.push(a, b);
      view.bin.push(view.deck[a]);
      view.open = [];
      view.streak++;
      view.bestStreak = Math.max(view.bestStreak || 0, view.streak);
      SFX.good();
      Speech.say(D.LINES.pairOneDone);
      if (view.matched.length >= view.deck.length) {
        const final = view.stage >= MEMORY_STAGES.length;
        view.phase = final ? 'done' : 'clear';
        view.done = final;
        view.lock = false;
        focusSelOnce = '.game-result .btn.primary';
        render();
        if (final) { SFX.good(); Speech.say(D.LINES.gameMemoryDone); } else SFX.lamp();
      } else {
        render();
      }
    } else {
      view.lock = true;
      view.streak = 0;
      view.misses = (view.misses || 0) + 1;
      render();
      SFX.soft();
      clearTimeout(gameTimer);
      gameTimer = setTimeout(function () {
        gameTimer = 0;
        if (view.name !== 'game-memory' || !view.lock) return;
        view.open = [];
        view.lock = false;
        render();
      }, 1050);
    }
  }

  /* ----- 小游戏 3：叠高高 -----
   * 吊车带着下一块木料左右摆动，看准塔顶按「松爪」把它放下。
   * 每块有真实宽度：搭得住要看接触面够不够，还要看上面所有积木的重心
   * 有没有落在接触面里。没搭上只滑掉这一块；重心出界，整座小塔会晃倒重来。 */
  const STACK_STAGES = [
    { goal: 4, speed: 0.00125 },
    { goal: 5, speed: 0.00145 },
    { goal: 6, speed: 0.00165 }
  ];
  const STACK_PIECES = [
    { color: 'sun', name: '长梁', w: 36, h: 22 },
    { color: 'leaf', name: '方木', w: 30, h: 22 },
    { color: 'lake', name: '窄板', w: 26, h: 22 },
    { color: 'flower', name: '花砖', w: 24, h: 22 },
    { color: 'sun', name: '横梁', w: 26, h: 22 },
    { color: 'leaf', name: '顶板', w: 20, h: 22 }
  ];
  const STACK_BASE = { x: 50, w: 44 };
  const STACK_FLOOR = 26;
  const STACK_ARM = 34;
  const STACK_FALL_MS = 460;
  function stackStageSpec() {
    return STACK_STAGES[Math.min(STACK_STAGES.length - 1, Math.max(0, (view.stage || 1) - 1))];
  }
  function stackCraneX() {
    return 50 + STACK_ARM * Math.sin(view.angle || 0);
  }
  function stackRoundSpeed() {
    return Math.min(1.25, 1 + Math.max(0, (view.round || 1) - 1) * 0.08);
  }
  /* 一维叠块稳定性：
   * 1）新块与下面一块必须有足够接触宽度；
   * 2）对每一层接缝，上方所有积木的合重心必须投影在接触面内，否则绕边翻倒。
   * 更宽的梁更重（重量按宽度计），所以宽底梁能压住上面的小偏移。 */
  function stackStability(blocks) {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], below = i ? blocks[i - 1] : STACK_BASE;
      const left = Math.max(b.x - b.w / 2, below.x - below.w / 2);
      const right = Math.min(b.x + b.w / 2, below.x + below.w / 2);
      const overlap = right - left;
      if (overlap < Math.min(b.w, below.w) * 0.3) return { stable: false, index: i, reason: 'contact' };
      let mass = 0, moment = 0;
      for (let j = i; j < blocks.length; j++) { mass += blocks[j].w; moment += blocks[j].w * blocks[j].x; }
      const com = moment / mass;
      if (com < left - 0.01 || com > right + 0.01) return { stable: false, index: i, reason: 'balance', com: com };
    }
    return { stable: true };
  }
  function stackCom(blocks) {
    let mass = 0, moment = 0;
    blocks.forEach(function (b) { mass += b.w; moment += b.w * b.x; });
    return mass ? moment / mass : 50;
  }
  function stackTick() {
    if (view.name !== 'game-stack' || view.phase !== 'playing') return;
    const now = Date.now();
    let dt = now - (view.lastTickAt || now);
    if (!(dt > 0)) dt = 0;
    if (dt > 120) dt = 120;
    view.lastTickAt = now;
    const speed = stackStageSpec().speed * stackRoundSpeed() * (1 + 0.035 * (view.blocks || []).length);
    view.angle = (view.angle || 0) + dt * speed;
    view.craneX = stackCraneX();
    const stage = app.querySelector('.stack-stage');
    if (stage) stage.style.setProperty('--crane-x', view.craneX.toFixed(2) + '%');
  }
  function renderStack() {
    const spec = stackStageSpec();
    const stageNo = view.stage || 1;
    const blocks = view.blocks || [];
    const phase = view.phase || 'playing';
    let bottom = STACK_FLOOR;
    let tower = '';
    blocks.forEach(function (b, i) {
      const prevX = i ? blocks[i - 1].x : 50;
      const tilt = Math.max(-2.6, Math.min(2.6, (b.x - prevX) * 0.16));
      const tumbling = phase === 'collapse';
      const dir = b.x >= 50 ? 1 : -1;
      tower += '<span class="stack-block stack-' + b.color + (i === blocks.length - 1 && !tumbling ? ' is-new' : '') + (tumbling ? ' is-tumbling' : '') + '" style="left:' + b.x.toFixed(2) + '%;bottom:' + bottom + 'px;width:' + b.w + '%;height:' + b.h + 'px;--tilt:' + tilt.toFixed(2) + 'deg;--tumble-x:' + (dir * (26 + i * 15)) + 'px;--tumble-r:' + (dir * (34 + i * 17)) + 'deg;--tumble-delay:' + (i * 28) + 'ms" aria-hidden="true"></span>';
      bottom += b.h;
    });
    const showCrane = phase === 'playing' || phase === 'dropping';
    const held = phase === 'playing' ? STACK_PIECES[blocks.length % STACK_PIECES.length] : null;
    const nextPiece = STACK_PIECES[blocks.length % STACK_PIECES.length];
    const crane = showCrane
      ? '<span class="stack-guide" aria-hidden="true"></span><span class="stack-crane" aria-hidden="true"><i class="stack-trolley"></i><i class="stack-rope"></i><i class="stack-claw"></i></span>'
        + (held ? '<span class="stack-cargo-held stack-' + held.color + '" style="width:' + held.w + '%;height:' + held.h + 'px" aria-hidden="true"></span>' : '')
      : '';
    const fall = phase === 'dropping' && view.drop
      ? '<span class="stack-block stack-fall stack-' + view.drop.piece.color + '" style="--drop-x:' + view.drop.x.toFixed(2) + '%;width:' + view.drop.piece.w + '%;height:' + view.drop.piece.h + 'px;--to-bottom:' + view.drop.bottom + 'px" aria-hidden="true"></span>'
      : '';
    const com = blocks.length && phase !== 'collapse' ? '<span class="stack-com" style="left:' + stackCom(blocks).toFixed(2) + '%;bottom:' + (bottom + 3) + 'px" aria-hidden="true"></span>' : '';
    const canDrop = phase === 'playing';
    let result = '';
    if (phase === 'clear') {
      result = '<div class="game-result success-panel compact stack-result" role="status"><div class="success-flash">第 ' + stageNo + ' 座封顶啦！</div><div class="stack-result-sub">稳稳叠了 ' + spec.goal + ' 块 · 下一座更高、吊车也会更快</div><div class="success-actions"><button type="button" class="btn primary" data-act="stack-next">搭下一座</button><button type="button" class="btn soft" data-act="nav-home">回首页</button></div></div>';
    } else if (phase === 'done') {
      result = '<div class="game-result success-panel compact stack-result" role="status"><div class="success-flash">' + esc(D.LINES.gameStackDone) + '</div><div class="stack-result-sub">三座小塔全部封顶，重心都稳稳落在底座里。</div><div class="success-actions"><button type="button" class="btn primary" data-act="stack-again">再叠一座</button><button type="button" class="btn soft" data-act="nav-home">回首页</button></div></div>';
    }
    let feedback = '红针移到塔顶上方时，点「松爪，放下！」或直接点工地。';
    if (phase === 'dropping') feedback = '松爪啦，等它落稳……';
    else if (phase === 'collapse') feedback = '哗啦——重心偏出底座，小塔晃倒啦！马上重新开工。';
    else if (view.lastOutcome === 'miss') feedback = '这块没搭稳，自己滑下去了。下一次瞄准塔顶再松爪。';
    else if (view.lastOutcome === 'collapse') feedback = '小塔刚刚重心偏出底座，晃倒啦，没关系。先放长梁打底，再稳稳往上搭。';
    else if (view.lastOutcome === 'reset') feedback = '已经推倒重来。先放长梁打底，再慢慢往高处叠。';
    else if (view.lastOutcome === 'landed') feedback = blocks.length ? '稳！红针再对准塔顶，下一块就能接上去。' : '';
    const controls = phase === 'clear' || phase === 'done' ? '' : '<div class="stack-controls">'
      + (phase === 'collapse' ? '' : '<div class="stack-next"><span class="stack-next-tag">' + (phase === 'dropping' ? '落下的这块' : '爪子里') + '</span><span class="stack-next-chip stack-' + nextPiece.color + '" aria-hidden="true"></span><b>' + nextPiece.name + '</b></div>')
      + '<button type="button" class="btn primary stack-release" data-act="stack-drop"' + (canDrop ? '' : ' disabled') + '>' + (phase === 'dropping' ? '积木下落中…' : phase === 'collapse' ? '小塔晃倒啦' : '松爪，放下！') + '</button>'
      + (canDrop && blocks.length ? '<button type="button" class="stack-reset" data-act="stack-reset">推倒重来</button>' : '')
      + '<div class="stack-tip' + (view.lastOutcome === 'miss' || phase === 'collapse' ? ' is-warn' : '') + '" role="status">' + feedback + '</div>'
      + '</div>';
    return '<div class="screen game-screen stack-screen">'
      + topbar('叠高高', 'nav-home')
      + '<main class="screen-body game-body stack-body">'
      + promptCard(D.LINES.gameStackIntro)
      + '<div class="game-meter stack-meter" role="status" aria-live="polite">第 ' + stageNo + '/' + STACK_STAGES.length + ' 座 · 已叠 <b>' + blocks.length + '</b> / ' + spec.goal + ' 层</div>'
      + result
      + '<button type="button" class="stack-stage' + (phase === 'done' ? ' is-done' : '') + (phase === 'collapse' ? ' is-collapsing' : '') + '" style="--crane-x:' + (view.craneX || 50).toFixed(2) + '%" data-act="stack-drop"' + (canDrop ? '' : ' disabled') + ' aria-label="' + (canDrop ? '叠高高工地：点一下松爪放下积木' : phase === 'dropping' ? '积木正在下落' : phase === 'collapse' ? '小塔正在晃倒' : '叠好的小塔') + '">'
      + '<span class="stack-sky" aria-hidden="true"><i class="stack-cloud c1"></i><i class="stack-cloud c2"></i><i class="stack-sun-disc"></i></span>'
      + '<span class="stack-rail" aria-hidden="true"></span><span class="stack-ground" aria-hidden="true"></span>'
      + tower + com + '<span class="stack-base" aria-hidden="true"><i></i></span>' + crane + fall
      + '</button>'
      + controls
      + '</main></div>';
  }
  function beginStackStage(stage) {
    clearGameTimers();
    view.stage = stage;
    view.phase = 'playing';
    view.done = false;
    view.blocks = [];
    view.angle = 0;
    view.craneX = 50;
    view.drop = null;
    view.lastOutcome = '';
    view.lastTickAt = Date.now();
    startGameTicker(stackTick, 35);
    render();
  }
  function startStack(round) {
    show({ name: 'game-stack', round: round || 1, stage: 1, phase: 'playing', done: false, blocks: [], angle: 0, craneX: 50, drop: null, lastOutcome: '', collapses: 0, lastTickAt: Date.now() });
    beginStackStage(1);
    Speech.say(D.LINES.gameStackIntro);
  }
  function dropStack() {
    if (view.name !== 'game-stack' || view.phase !== 'playing') return;
    stackTick();
    const idx = view.blocks.length;
    const piece = STACK_PIECES[idx % STACK_PIECES.length];
    view.craneX = stackCraneX();
    view.drop = { id: idx, piece: piece, x: view.craneX, bottom: STACK_FLOOR + view.blocks.reduce(function (sum, b) { return sum + b.h; }, 0) };
    view.phase = 'dropping';
    view.lastOutcome = '';
    if (gameTicker) { clearInterval(gameTicker); gameTicker = 0; }
    render();
    SFX.tap();
    gameLater(resolveStackDrop, STACK_FALL_MS + 20);
  }
  function resolveStackDrop() {
    if (view.name !== 'game-stack' || view.phase !== 'dropping' || !view.drop) return;
    const piece = view.drop.piece;
    const candidate = { id: view.drop.id, color: piece.color, name: piece.name, w: piece.w, h: piece.h, x: view.drop.x };
    const before = view.blocks;
    const next = before.concat([candidate]);
    const verdict = stackStability(next);
    view.drop = null;
    if (!verdict.stable) {
      if (verdict.index >= before.length) {
        /* 只有刚放下的新块没站住：它自己滑下去，已经叠好的塔不受牵连。 */
        view.phase = 'playing';
        view.lastOutcome = 'miss';
        view.lastTickAt = Date.now();
        if (!gameTicker) startGameTicker(stackTick, 35);
        focusSelOnce = '.stack-release';
        render();
        SFX.soft();
      } else {
        /* 新块把上面整体的重心推到了下层接触面之外：从失稳的那一层翻倒。 */
        view.blocks = next;
        view.phase = 'collapse';
        view.lastOutcome = 'collapse';
        view.collapses = (view.collapses || 0) + 1;
        render();
        SFX.tumble();
        gameLater(function () {
          if (view.name !== 'game-stack' || view.phase !== 'collapse') return;
          view.blocks = [];
          view.angle = 0;
          view.craneX = 50;
          view.phase = 'playing';
          view.lastOutcome = 'collapse';
          view.lastTickAt = Date.now();
          startGameTicker(stackTick, 35);
          focusSelOnce = '.stack-release';
          render();
        }, 780);
      }
      return;
    }
    view.blocks = next;
    view.lastOutcome = 'landed';
    SFX.stack(next.length);
    if (next.length >= stackStageSpec().goal) {
      if (gameTicker) { clearInterval(gameTicker); gameTicker = 0; }
      focusSelOnce = '.game-result .btn.primary';
      if (view.stage >= STACK_STAGES.length) {
        view.phase = 'done';
        view.done = true;
        render();
        SFX.good();
        Speech.say(D.LINES.gameStackDone);
      } else {
        view.phase = 'clear';
        view.done = false;
        render();
        SFX.lamp();
      }
    } else {
      view.phase = 'playing';
      view.lastTickAt = Date.now();
      if (!gameTicker) startGameTicker(stackTick, 35);
      render();
    }
  }
  function resetStack() {
    if (view.name !== 'game-stack' || view.phase !== 'playing' || !view.blocks.length) return;
    view.blocks = [];
    view.angle = 0;
    view.craneX = 50;
    view.lastOutcome = 'reset';
    view.lastTickAt = Date.now();
    render();
  }
  function startGame(id) {
    if (id === 'bubble') startBubble(1);
    else if (id === 'memory') startMemory(1);
    else if (id === 'stack') startStack(1);
  }

  /* ============================================================
   * 渲染分发 + 渲染后处理（配对连线、滚动回顶）
   * ============================================================ */
  /* 键盘焦点：render() 会整体换掉 DOM，先记住当前控件的语义位置，
   * 重绘后再还回去；没有可还的旧控件时，落到新屏幕最该操作的地方。 */
  let focusSelOnce = null;
  function attrFocusSel(name, value) {
    return '[' + name + '="' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]';
  }
  function focusKeyFor(el) {
    if (!el || el === app || !el.getAttribute) return '';
    if (el.id) return '#' + el.id;
    const act = el.getAttribute('data-act');
    if (!act) return '';
    let sel = attrFocusSel('data-act', act);
    ['data-fkey', 'data-val', 'data-idx', 'data-side', 'data-id', 'data-basket', 'data-wo', 'data-ext', 'data-gid', 'data-ch', 'data-kind', 'data-line', 'data-step', 'data-table', 'data-tok', 'data-part'].forEach(function (name) {
      const v = el.getAttribute(name);
      if (v !== null && v !== '') sel += attrFocusSel(name, v);
    });
    return sel;
  }
  function captureFocus() {
    const ae = document.activeElement;
    if (!ae || ae === app || !app.contains(ae)) return null;
    return { sel: focusKeyFor(ae), act: ae.getAttribute ? (ae.getAttribute('data-act') || '') : '', table: ae.getAttribute ? ae.getAttribute('data-table') : null };
  }
  function focusFallback(prev) {
    const act = prev ? prev.act : '';
    function pick(sel) { try { return app.querySelector(sel); } catch (e) { return null; } }
    if (view.name === 'agroup') {
      if (view.sheet) return pick('.sheet .mode-btn') || pick('.sheet-close');
      return pick('.group-hero-txt h2') || pick('.char-card');
    }
    if (view.name === 'home') return pick('.brand-text h1');
    if (view.name === 'a-play') {
      if (view.solved) return pick('.success-actions .btn.primary') || pick('.success-actions .btn');
      return pick('.answer-area .opt') || pick('.tb-title') || pick('.tb-btn.back');
    }
    if (view.name === 'b-play') {
      if (view.solved) return pick('.success-actions .btn.primary') || pick('.success-actions .btn');
      if (act === 'place-token') {
        const drag = pick('.visual-card .drag-token');
        if (drag) return drag;
      }
      return pick('.answer-area .opt') || pick('.answer-area .num-tile') || pick('.tb-title') || pick('.tb-btn.back');
    }
    if (view.name === 'b-done') return pick('.bdone-body .success-actions .btn') || pick('.tb-title');
    if (view.name === 'work-list') return pick('.wo-list .wo-big') || pick('.tb-title');
    if (view.name === 'parts') return pick('.part-grid .part-card') || pick('.tb-title');
    if (view.name === 'parent') {
      if (act === 'reset-ask') return pick('[data-act="reset-no"]') || pick('.parent-body input');
      if (act === 'reset-no') return pick('[data-act="reset-ask"]') || pick('.parent-body input');
      return pick('.parent-body .p-switch input') || pick('.parent-body input') || pick('.tb-btn.back');
    }
    if (view.name === 'work-play') {
      if (view.phase === 'task') {
        if (view.ok) return pick('.success-actions .btn.primary') || pick('.success-actions .btn');
        return pick('.answer-area .opt') || pick('.answer-area .num-tile') || pick('.tb-title') || pick('.tb-btn.back');
      }
      if (view.phase === 'hands') {
        if (act === 'wo-takeback' && prev && prev.table != null) {
          const table = pick('.wo-table' + attrFocusSel('data-table', prev.table));
          if (table) return table;
        }
        const preferred = ['[data-act="wo-supply-token"]', '[data-act="wo-pick"]', '[data-act="wo-table"]', '[data-act="wo-addone"]', '[data-act="wo-remove"]', '[data-act="pair-pick"]', '[data-act="wo-extra"]'];
        for (let i = 0; i < preferred.length; i++) {
          const hit = pick('.workplay-body ' + preferred[i]);
          if (hit) return hit;
        }
        return pick('.tb-btn.back');
      }
      return pick('.workplay-body .success-actions .btn') || pick('.tb-title') || pick('.tb-btn.back');
    }
    if (view.name === 'game-bubble') {
      if (view.phase === 'clear' || view.phase === 'done' || view.phase === 'resolving') return pick('.game-result .btn.primary') || pick('.tb-title');
      return pick('.bubble:not(.is-popped):not(.is-escaped)') || pick('.tb-btn.back');
    }
    if (view.name === 'game-memory') {
      if (view.phase === 'clear' || view.phase === 'done') return pick('.game-result .btn.primary') || pick('.game-result .btn');
      return pick('.memory-card:not(.is-matched)') || pick('.tb-btn.back');
    }
    if (view.name === 'game-stack') {
      if (view.phase === 'clear' || view.phase === 'done') return pick('.game-result .btn.primary') || pick('.game-result .btn');
      return pick('.stack-release:not([disabled])') || pick('.stack-stage:not([disabled])') || pick('.tb-btn.back');
    }
    if (view.name === 'twins') {
      if (view.done) return pick('.game-result .btn.primary') || pick('.game-result .btn');
      return pick('.twin-card:not(.is-matched):not([disabled])') || pick('.tb-btn.back');
    }
    if (view.name === 'share') {
      if (view.roundSolved) return pick('.share-result .btn.primary') || pick('.share-result .btn');
      return pick('.share-basket:not([disabled])') || pick('.share-back') || pick('.share-reset') || pick('.tb-btn.back');
    }
    return pick('.tb-title') || pick('.tb-btn.back');
  }
  function applyRenderFocus(prev, forced) {
    let target = null;
    if (forced) {
      try { target = app.querySelector(forced); } catch (e) { target = null; }
    }
    if (!target && prev && prev.sel) {
      try { target = app.querySelector(prev.sel); } catch (e) { target = null; }
      /* 后台重绘时，不要落进被弹层盖住、已设 inert 的控件。 */
      if (target && target.closest && target.closest('[inert]')) target = null;
    }
    if (!target) target = focusFallback(prev);
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); }
      catch (e) { try { target.focus(); } catch (e2) {} }
    }
  }
  function render() {
    clearHint();
    const prevFocus = captureFocus();
    const forcedFocus = focusSelOnce;
    focusSelOnce = null;
    app.className = 'app view-' + view.name;
    let html;
    switch (view.name) {
      case 'home': html = renderHome(); break;
      case 'agroup': html = renderAGroup(); break;
      case 'a-play': html = renderAPlay(); break;
      case 'parts': html = renderParts(); break;
      case 'b-play': html = renderBPlay(); break;
      case 'b-done': html = renderBDone(); break;
      case 'work-list': html = renderWorkList(); break;
      case 'work-play': html = renderWorkPlay(); break;
      case 'parent': html = renderParent(); break;
      case 'game-bubble': html = renderBubble(); break;
      case 'game-memory': html = renderMemory(); break;
      case 'game-stack': html = renderStack(); break;
      case 'twins': html = renderTwins(); break;
      case 'share': html = renderShare(); break;
      default: html = renderHome();
    }
    app.innerHTML = html;
    afterRender();
    applyRenderFocus(prevFocus, forcedFocus);
  }

  function afterRender() {
    if (view.name === 'b-play') {
      const q = currentBQuestion();
      if (q && ((q.type === 'compare' && view.solved) || (q.type === 'moreless' && (view.solved || view.showPairs)))) drawPairLines();
    } else if (view.name === 'work-play' && view.phase === 'hands' && view.woid === 'w6') {
      drawPairLines();
    }
  }

  function drawPairLines() {
    const wraps = $all('.compare-wrap.is-answered, .pair-wrap');
    wraps.forEach(function (wrap) {
      const svg = wrap.querySelector('.pair-lines');
      if (!svg) return;
      let wr;
      try { wr = wrap.getBoundingClientRect(); } catch (e) { return; }
      if (!wr || !wr.width || !wr.height) return;
      svg.setAttribute('viewBox', '0 0 ' + wr.width + ' ' + wr.height);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      function drawOne(aEl, bEl, delay) {
        const a = aEl.getBoundingClientRect();
        const b = bEl.getBoundingClientRect();
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(a.right - wr.left));
        line.setAttribute('y1', String(a.top + a.height / 2 - wr.top));
        line.setAttribute('x2', String(b.left - wr.left));
        line.setAttribute('y2', String(b.top + b.height / 2 - wr.top));
        line.setAttribute('class', 'pair-line');
        line.style.animationDelay = delay + 'ms';
        svg.appendChild(line);
      }
      if (wrap.classList.contains('pair-wrap')) {
        // 工单 W6：只画孩子已经亲手配好的对子，不替孩子作答
        const handPairs = (view.hand && view.hand.pairs) || [];
        handPairs.forEach(function (p, i) {
          const aEl = wrap.querySelector('.cmp-col[data-side="left"] [data-pair-item][data-idx="' + p.l + '"]');
          const bEl = wrap.querySelector('.cmp-col[data-side="right"] [data-pair-item][data-idx="' + p.r + '"]');
          if (aEl && bEl) drawOne(aEl, bEl, i * 90);
        });
        return;
      }
      const leftItems = wrap.querySelectorAll('.cmp-col[data-side="left"] [data-pair-item]');
      const rightItems = wrap.querySelectorAll('.cmp-col[data-side="right"] [data-pair-item]');
      const n = Math.min(leftItems.length, rightItems.length);
      for (let i = 0; i < n; i++) {
        drawOne(leftItems[i], rightItems[i], i * 90);
      }
    });
  }

  /* ============================================================
   * 当前屏幕该说什么（顶栏「再听一遍」用）
   * ============================================================ */
  function currentSpeech() {
    switch (view.name) {
      case 'home': return [D.LINES.home];
      case 'agroup': return [D.GROUP_BY_ID[view.gid].say];
      case 'a-play': { const aq = D.A_BY_ID[view.qid]; return [aq.prompt, opsForA(aq)]; }
      case 'parts': return [D.LINES.partsIntro];
      case 'b-play': { const q = currentBQuestion(); return q ? [q.prompt, opsForB(q)] : []; }
      case 'b-done': return [view.line || ''];
      case 'work-list': return [D.LINES.workIntro];
      case 'work-play': {
        const wo = D.WO_BY_ID[view.woid];
        if (view.phase === 'task') { const task = wo.tasks[view.ti]; return [task.prompt, opsForWorkTask(task)]; }
        if (view.phase === 'hands') {
          if (wo.hands.kind === 'pair' && view.hand) {
            if (view.hand.pairs && view.hand.pairs.length >= pairNeed(wo.hands)) return [D.LINES.pairReady];
            if (view.hand.sel) return [D.LINES.pairPicked];
            if (view.hand.pairs && view.hand.pairs.length > 0) return [D.LINES.pairOneDone];
          }
          return [wo.hands.say];
        }
        return wo.hands.finishSay.concat([D.LINES.opNext]);
      }
      case 'parent': return [D.LINES.voiceTest];
      case 'game-bubble': return view.phase === 'done' ? [D.LINES.gameBubbleDone, D.LINES.gameIntro] : view.phase === 'clear' ? [D.LINES.gameIntro] : [D.LINES.gameBubbleIntro];
      case 'game-memory': return view.phase === 'done' ? [D.LINES.gameMemoryDone, D.LINES.gameIntro] : view.phase === 'clear' ? [D.LINES.gameIntro] : [D.LINES.gameMemoryIntro];
      case 'game-stack': return view.phase === 'done' ? [D.LINES.gameStackDone, D.LINES.gameIntro] : view.phase === 'clear' ? [D.LINES.gameIntro] : [D.LINES.gameStackIntro];
      case 'twins': return view.done ? [D.EXT_BY_ID[view.extId].doneSay, D.EXT_BY_ID[view.extId].intro] : [D.EXT_BY_ID[view.extId].intro];
      case 'share': {
        const sq = currentShareQuestion();
        const se = D.EXT_BY_ID[view.extId || 'ext-share'];
        return sq ? (view.roundSolved ? [sq.doneSay, se.intro] : [sq.prompt, se.intro]) : [];
      }
      default: return [];
    }
  }

  /* ============================================================
   * 答题：A 线
   * ============================================================ */
  function answerA(value, el) {
    if (view.name !== 'a-play' || view.solved) return;
    const q = D.A_BY_ID[view.qid];
    if (L.checkAnswer(q, value)) {
      view.solved = true;
      L.markA(S, q.id);
      save();
      render();
      SFX.good();
      Speech.saySeq([L.praiseFor(q.id + ':' + q.kind), q.read, D.LINES.opNext]);
    } else {
      clearHint(); // 孩子点错时先停下自动数数，别让旧提示的语音盖过“再试一次”
      view.wrong++;
      shakeEl(el);
      SFX.soft();
      Speech.say(L.retryFor(q.id + ':' + view.wrong));
    }
  }

  /* ============================================================
   * 答题：B 线（含选做拓展）
   * ============================================================ */
  function solveB() {
    if (view.name !== 'b-play' || view.solved) return;
    const q = currentBQuestion();
    view.solved = true;
    if (view.extId) L.markExt(S, q.id); else L.markB(S, q.id);
    save();
    render();
    SFX.good();
    const praise = [q.doneSay || L.praiseFor(q.id)];
    if (q.type === 'add') praise.push(D.LINES.addSwap);
    praise.push(D.LINES.opNext);
    Speech.saySeq(praise);
  }

  function answerB(value, el) {
    if (view.name !== 'b-play' || view.solved) return;
    const q = currentBQuestion();
    if (L.checkAnswer(q, value)) { solveB(); }
    else {
      clearHint();
      view.wrong++;
      shakeEl(el);
      SFX.soft();
      Speech.say(L.retryFor(q.id + ':' + view.wrong));
    }
  }

  function finishBSession() {
    const wasExt = !!view.extId;
    const wasLit = !!view.wasLit;
    let line, fresh;
    if (wasExt) {
      const ext = D.EXT_BY_ID[view.extId];
      fresh = ext.questions.every(function (q) { return !!S.extSolved[q.id]; }) && !wasLit;
      line = fresh ? D.LINES.extDone : D.LINES.stepAgain;
    } else {
      const nowLit = L.isStepLit(S, view.stepId);
      fresh = nowLit && !wasLit;
      line = fresh ? D.LINES.stepLit : D.LINES.stepAgain;
    }
    view = { name: 'b-done', stepId: view.stepId || null, extId: view.extId || null, extFrom: wasExt ? (view.extFrom === 'work-list' ? 'work-list' : 'home') : null, fresh: fresh, line: line };
    Speech.stop();
    render();
    if (fresh) { if (wasExt) SFX.good(); else SFX.lamp(); }
    Speech.say(line);
  }

  /* ---------- B3：把点子送进筐（点一下或拖进去都行） ---------- */
  function placeToken(idx) {
    if (view.name !== 'b-play' || view.solved) return;
    const q = currentBQuestion();
    if (!q || q.type !== 'split' || !q.drag) return;
    view.place = view.place || [];
    if (view.place.indexOf(idx) >= 0) return;
    view.place.push(idx);
    const done = view.place.length >= q.answer;
    if (!done) { render(); SFX.tap(); Speech.say(L.numWord(view.place.length)); }
    else { solveB(); }
  }

  /* ============================================================
   * 答题：综合工单
   * ============================================================ */
  function answerWork(value, el) {
    if (view.name !== 'work-play' || view.phase !== 'task' || view.ok) return;
    const wo = D.WO_BY_ID[view.woid];
    const task = wo.tasks[view.ti];
    if (L.checkAnswer(task, value)) {
      view.ok = true;
      view.wrong = 0;
      render();
      SFX.good();
      Speech.saySeq([task.doneSay || L.praiseFor(task.id), D.LINES.opNext]);
    } else {
      clearHint();
      view.wrong++;
      shakeEl(el);
      SFX.soft();
      Speech.say(L.retryFor(task.id + ':' + view.wrong));
    }
  }

  function finishWork(wo) {
    const wasLit = L.isStepLit(S, 'B7');
    L.markWO(S, wo.id);
    save();
    view.phase = 'done';
    view.b7JustLit = !wasLit && L.isStepLit(S, 'B7');
    render();
    SFX.merge();
    if (view.b7JustLit) SFX.lamp();
    Speech.saySeq(wo.hands.finishSay.concat([D.LINES.opNext]));
  }

  function workContinue() {
    if (view.name !== 'work-play' || view.phase !== 'task' || !view.ok) return;
    const wo = D.WO_BY_ID[view.woid];
    if (view.ti + 1 < wo.tasks.length) {
      view.ti++;
      view.ok = false;
      view.wrong = 0;
      render();
      sayWithOps(wo.tasks[view.ti].prompt, opsForWorkTask(wo.tasks[view.ti]));
    } else {
      view.phase = 'hands';
      view.ok = false;
      view.wrong = 0;
      view.hand = initHand(wo);
      Speech.stop();
      render();
      Speech.say(wo.hands.say);
    }
  }

  /* ============================================================
   * 点击事件（事件委托）
   * ============================================================ */
  function onClick(e) {
    const el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    const act = el.getAttribute('data-act');
    try {
      /* 先把别的标签页刚写入的进度同步回来，再做这一次修改。 */
      if (syncFromStorage()) render();
      switch (act) {
        case 'mute': {
          S.mute = !S.mute;
          const ok = save();
          if (S.mute) { Speech.stop(); }
          else { Speech.say(D.LINES.voiceOn); }
          render();
          if (!ok) toast('本次进度未保存：请让家长检查浏览器的存储设置', 6000);
          break;
        }
        case 'say-prompt': {
          const texts = currentSpeech().filter(Boolean);
          if (texts.length) Speech.saySeq(texts);
          break;
        }
        case 'say-line': {
          const line = D.LINES[el.getAttribute('data-line')];
          if (line) Speech.say(line);
          break;
        }
        case 'say-part': {
          const part = D.PARTS[el.getAttribute('data-part')];
          if (part) Speech.say(part.read);
          break;
        }
        case 'say-char': {
          const ch = D.CHAR[el.getAttribute('data-ch')];
          if (ch) Speech.say(ch.read);
          break;
        }
        case 'nav-home': goHome(); break;
        case 'nav-group': goAGroup(el.getAttribute('data-gid') || view.gid, null, true); break;
        case 'nav-worklist': goWorkList(); break;
        case 'go-agroup': goAGroup(el.getAttribute('data-gid')); break;
        case 'go-parts': goParts(); break;
        /* ----- 休息角小游戏 ----- */
        case 'start-game': startGame(el.getAttribute('data-game')); break;
        case 'bubble-pop': popBubble(el); break;
        case 'bubble-again': startBubble((view.round || 1) + 1); break;
        case 'bubble-next': if (view.phase === 'clear') beginBubbleWave((view.wave || 1) + 1); break;
        case 'memory-flip': flipMemory(Number(el.getAttribute('data-idx'))); break;
        case 'memory-again': startMemory((view.round || 1) + 1); break;
        case 'memory-next': if (view.phase === 'clear') beginMemoryStage((view.stage || 1) + 1); break;
        case 'stack-drop': dropStack(); break;
        case 'stack-reset': resetStack(); break;
        case 'stack-next': if (view.phase === 'clear') beginStackStage((view.stage || 1) + 1); break;
        case 'stack-again': startStack((view.round || 1) + 1); break;
        case 'go-bstep': {
          const stepId = el.getAttribute('data-step');
          if (!L.isStepOpen(S, stepId)) {
            shakeEl(el);
            SFX.soft();
            Speech.say(D.LINES.locked);
            toast('先亮起上一阶，或请爸爸妈妈长按左下角齿轮解锁');
            break;
          }
          if (stepId === 'B7') goWorkList(); else startBStep(stepId);
          break;
        }
        case 'go-work': startWork(el.getAttribute('data-wo')); break;
        case 'start-ext': {
          const from = view.name === 'work-list' ? 'work-list'
            : (view.name === 'b-done' && view.extId && view.extFrom === 'work-list' ? 'work-list' : 'home');
          startExt(el.getAttribute('data-ext'), from);
          break;
        }
        case 'twin-pick': pickTwin(el); break;
        case 'twins-finish': if (view.name === 'twins' && view.done) finishBSession(); break;
        case 'share-to': shareTo(Number(el.getAttribute('data-basket'))); break;
        case 'share-take': shareTake(Number(el.getAttribute('data-basket'))); break;
        case 'share-reset': shareReset(); break;
        case 'share-next': shareNext(); break;
        case 'parent-tap': {
          if (parentHoldFired) { parentHoldFired = false; break; }
          /* 读屏/辅助技术的合成 click 没有 pointerdown，没法做 800ms 长按；按非指针激活直接进家长页。 */
          if (e && e.detail === 0) { goParent(); break; }
          Speech.say(D.LINES.parentGate);
          toast('这里是家长页：请爸爸妈妈长按左下角的齿轮');
          break;
        }
        case 'parent-close': goHome(); break;
        /* ----- A 线 ----- */
        case 'open-char': {
          const ch = el.getAttribute('data-ch');
          view.sheet = ch;
          focusSelOnce = '.sheet .mode-btn';
          render();
          SFX.tap();
          Speech.say(D.CHAR[ch].read);
          break;
        }
        case 'close-sheet': {
          const closedCh = view.sheet;
          view.sheet = null;
          Speech.stop();
          if (closedCh) focusSelOnce = '.char-card' + attrFocusSel('data-ch', closedCh);
          render();
          break;
        }
        case 'start-a': {
          const ch = el.getAttribute('data-ch');
          const kind = el.getAttribute('data-kind');
          const same = (D.A_BY_CHAR[ch] || []).filter(function (x) { return x.kind === kind; });
          // 有的字有两种拆法（妈 − 女、妈 − 马）：先出还没做对的那一道
          const q = same.find(function (x) { return !S.aSolved[x.id]; }) || same[0];
          if (q) startAQuestion(q);
          break;
        }
        case 'answer-a': answerA(el.getAttribute('data-val'), el); break;
        case 'a-next': {
          const q = D.A_BY_ID[view.qid];
          const nq = L.nextAQuestion(S, q);
          if (nq) startAQuestion(nq);
          else goAGroup(q.group, null, true);
          break;
        }
        case 'a-back-group': {
          const q = D.A_BY_ID[view.qid];
          goAGroup(q.group, null, true);
          break;
        }
        case 'count-tap': {
          if (view.solved) break;
          const idx = Number(el.getAttribute('data-idx'));
          const q = view.name === 'a-play' ? D.A_BY_ID[view.qid] : currentBQuestion();
          if (!q) break;
          if (view.name === 'a-play' && q.kind !== 'count') break;
          if (view.name === 'b-play' && q.type !== 'count' && q.type !== 'add' && q.type !== 'sub') break;
          view.countTaps = view.countTaps || [];
          if (view.countTaps.indexOf(idx) >= 0) break;
          view.countTaps.push(idx);
          const k = view.countTaps.length;
          render();
          SFX.tap();
          const seq = [L.numWord(k)];
          if (view.name === 'a-play' && q.kind === 'count' && q.parts[idx]) seq.push(D.PARTS[q.parts[idx]].read);
          Speech.saySeq(seq);
          break;
        }
        case 'calc-swap': {
          if (view.name !== 'b-play' || view.solved) break;
          const q = currentBQuestion();
          if (!q || q.type !== 'add' || q.a === q.b) break;
          clearHint();
          view.calcSwapped = !view.calcSwapped;
          view.countTaps = [];
          focusSelOnce = '.calc-swap-btn';
          render();
          SFX.tap();
          Speech.say(D.LINES.addSwap);
          break;
        }
        case 'count-hint':
        case 'b-hint': {
          runHint();
          break;
        }
        case 'wo-hint': startWoHint(); break;
        case 'place-token': placeToken(Number(el.getAttribute('data-idx'))); break;
        case 'answer-b': answerB(el.getAttribute('data-val'), el); break;
        case 'b-next': {
          if (!view.solved) break;
          if (view.idx + 1 < view.queue.length) {
            view.idx++;
            view.solved = false;
            view.wrong = 0;
            view.countTaps = [];
            view.place = [];
            view.showPairs = false;
            view.calcSwapped = false;
            render();
            SFX.tap();
            const nq = currentBQuestion();
            sayWithOps(nq.prompt, opsForB(nq));
          } else {
            finishBSession();
          }
          break;
        }
        case 'b-done-worklist': goWorkList(); break;
        case 'b-done-home': goHome(); break;
        /* ----- 工单 ----- */
        case 'answer-work': answerWork(el.getAttribute('data-val'), el); break;
        case 'work-next': workContinue(); break;
        case 'wo-supply-token': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          const wo = D.WO_BY_ID[view.woid];
          if (view.hand.placed < wo.hands.total) {
            view.hand.placed++;
            if (view.hand.placed >= wo.hands.total) finishWork(wo);
            else { render(); SFX.tap(); }
          }
          break;
        }
        case 'wo-pick': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          view.hand.sel = Number(el.getAttribute('data-tok'));
          render();
          SFX.tap();
          break;
        }
        case 'wo-table': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          const wo = D.WO_BY_ID[view.woid];
          if (view.hand.sel == null) {
            shakeEl(el);
            Speech.say(D.LINES.pickFirst);
            break;
          }
          const t = Number(el.getAttribute('data-table'));
          view.hand.tables[t].push(view.hand.sel);
          view.hand.sel = null;
          const placedN = view.hand.tables.reduce(function (n, arr) { return n + arr.length; }, 0);
          if (placedN >= wo.hands.total) {
            const equal = view.hand.tables.every(function (arr) { return arr.length === wo.hands.each; });
            if (equal) { finishWork(wo); }
            else { render(); SFX.soft(); Speech.say(D.LINES.notEqual); }
          } else {
            render();
            SFX.tap();
          }
          break;
        }
        case 'wo-takeback': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          const t = Number(el.getAttribute('data-table'));
          const tok = Number(el.getAttribute('data-tok'));
          const arr = view.hand.tables[t];
          const at = arr.indexOf(tok);
          if (at >= 0) arr.splice(at, 1);
          view.hand.sel = null;
          render();
          SFX.tap();
          break;
        }
        case 'wo-addone': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          const wo = D.WO_BY_ID[view.woid];
          if (view.hand.added) break;
          view.hand.added = true;
          finishWork(wo);
          break;
        }
        case 'wo-remove': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          if (el.getAttribute('data-part') !== '日') break;
          const wo = D.WO_BY_ID[view.woid];
          view.hand.removed = true;
          finishWork(wo);
          break;
        }
        case 'pair-pick': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          const wo = D.WO_BY_ID[view.woid];
          if (wo.hands.kind !== 'pair') break;
          const side = el.getAttribute('data-side');
          const idx = Number(el.getAttribute('data-idx'));
          if ((side !== 'left' && side !== 'right') || !Number.isInteger(idx) || idx < 0 || idx >= wo.hands[side].parts.length) break;
          if (!view.hand || !view.hand.pairs) view.hand = initHand(wo);
          const hand = view.hand;
          if (hand.pairs.some(function (p) { return (side === 'left' ? p.l : p.r) === idx; })) break;
          if (!hand.sel) {
            hand.sel = { side: side, idx: idx };
            render();
            SFX.tap();
            Speech.say(D.LINES.pairPicked);
            break;
          }
          if (hand.sel.side === side) {
            // 同一边再点：点自己就取消，点另一块就改选那一块
            const canceling = hand.sel.idx === idx;
            hand.sel = canceling ? null : { side: side, idx: idx };
            render();
            SFX.tap();
            Speech.say(canceling ? D.LINES.pairCanceled : D.LINES.pairPicked);
            break;
          }
          const l = side === 'left' ? idx : hand.sel.idx;
          const r = side === 'right' ? idx : hand.sel.idx;
          if (hand.pairs.some(function (p) { return p.l === l || p.r === r; })) { hand.sel = null; render(); break; }
          hand.pairs.push({ l: l, r: r });
          hand.sel = null;
          const ready = hand.pairs.length >= pairNeed(wo.hands);
          render();
          SFX.tap();
          if (ready) Speech.say(D.LINES.pairReady);
          else Speech.say(D.LINES.pairOneDone);
          break;
        }
        case 'wo-extra': {
          if (view.name !== 'work-play' || view.phase !== 'hands') break;
          const wo = D.WO_BY_ID[view.woid];
          if (wo.hands.kind !== 'pair') break;
          if (!view.hand || !view.hand.pairs || view.hand.pairs.length < pairNeed(wo.hands)) break;
          const extraSide = el.getAttribute('data-side');
          const extraIdx = Number(el.getAttribute('data-idx'));
          if (extraSide !== 'left' || view.hand.pairs.some(function (p) { return p.l === extraIdx; })) break;
          finishWork(wo);
          break;
        }
        case 'wo-done-list': goWorkList(); break;
        case 'wo-done-next': {
          const next = nextWorkOrder(view.woid);
          if (next) startWork(next.id); else goWorkList();
          break;
        }
        /* ----- 家长页 ----- */
        case 'toggle-openall': {
          S.openAll = !!el.checked;
          const ok = save();
          render();
          toast(ok ? (S.openAll ? '已全部解锁' : '已恢复按进度解锁') : '本次进度未保存：请让家长检查浏览器的存储设置', ok ? 2600 : 6000);
          break;
        }
        case 'voice-mode': {
          S.voice = el.getAttribute('data-val') === 'sys' ? 'sys' : 'pack';
          save();
          render();
          Speech.say(D.LINES.voiceTest);
          break;
        }
        case 'voice-test': Speech.say(D.LINES.voiceTest); break;
        case 'reset-ask': view.confirmReset = true; render(); break;
        case 'reset-no': view.confirmReset = false; render(); break;
        case 'reset-yes': {
          S = L.resetProgress(S);
          const ok = save();
          view = { name: 'parent', confirmReset: false };
          render();
          toast(ok ? '进度已清空' : '进度已清空，但没有写进这台设备：请让家长检查浏览器的存储设置', ok ? 2600 : 6000);
          break;
        }
      }
    } catch (err) {
      if (window.console && console.error) console.error('[zszp]', err);
    }
  }

  /* ---------- 再数一遍 / 再听一遍 ---------- */
  function canCountB(q) {
    if (!q) return false;
    if (q.type === 'count') return true;
    if (q.type === 'compare') return true;
    if (q.type === 'split') return true;
    if (q.type === 'add' || q.type === 'sub') return true;
    if (q.type === 'moreless') return q.form !== 'digit';
    return false;
  }
  function startTokenHint(text, tokens, labels) {
    clearHint();
    let i = 0;
    Speech.say(text, function () {
      clearHint();
      hintTimer = setInterval(function () {
        if (i >= tokens.length) { clearHint(); return; }
        const t = tokens[i];
        if (!t.isConnected) { clearHint(); return; }
        const n = labels && labels[i] ? labels[i] : i + 1;
        t.classList.add('counted');
        if (!t.querySelector('.ct-badge')) {
          const b = document.createElement('span');
          b.className = 'ct-badge';
          b.textContent = String(n);
          t.appendChild(b);
        }
        SFX.tap();
        Speech.say(L.numWord(n));
        i++;
      }, 700);
    });
  }
  function runHint() {
    if (view.name === 'a-play') {
      const q = D.A_BY_ID[view.qid];
      if (q.kind !== 'count') { Speech.say(q.prompt); return; }
      startCountHint(q, '.a-visual', true);
      return;
    }
    if (view.name === 'b-play') {
      const q = currentBQuestion();
      if (!q) return;
      if (q.type === 'count') { startCountHint(q, '.visual-card', false); return; }
      if (canCountB(q)) {
        if (q.type === 'compare') { startCompareHint(q); return; }
        if (q.type === 'split') { startSplitHint(q); return; }
        if (q.type === 'add' || q.type === 'sub') { startCalcHint(q); return; }
        if (q.type === 'moreless') { startMoreLessHint(q); return; }
      }
      Speech.say(q.prompt);
    }
  }
  function startCompareHint(q) {
    clearHint();
    render();
    const tokens = $all('.visual-card .cmp-col .cmp-item');
    const leftN = $all('.visual-card .cmp-col[data-side="left"] .cmp-item').length;
    if (!tokens.length) { Speech.say(q.prompt); return; }
    // 左边从左数、右边也重新从 1 数，方便一一对应
    const labels = tokens.map(function (_, i) { return i < leftN ? i + 1 : i - leftN + 1; });
    startTokenHint(q.prompt, tokens, labels);
  }
  function startSplitHint(q) {
    clearHint();
    render();
    let tokens;
    if (q.form === 'digit') tokens = $all('.visual-card .bond-visual .bond-group.missing .sp-pip');
    else if (q.container === 'frame') tokens = $all('.visual-card .tf-cell.empty');
    else tokens = $all('.visual-card .split-tray .split-token');
    if (!tokens.length) { Speech.say(q.prompt); return; }
    // 空格子 / 托盘里剩下的料：点一个数一个
    startTokenHint(q.prompt, tokens, tokens.map(function (_, i) { return i + 1; }));
  }
  function startCalcHint(q) {
    clearHint();
    view.countTaps = [];
    render();
    const tokens = $all('.visual-card .calc-row.main .calc-countable');
    if (!tokens.length) { Speech.say(q.prompt); return; }
    startTokenHint(q.prompt, tokens, tokens.map(function (_, i) { return i + 1; }));
  }
  function startMoreLessHint(q) {
    clearHint();
    view.showPairs = true;
    render();
    SFX.tap();
    Speech.say(q.prompt);
  }
  function startCountHint(q, scopeSel, isA) {
    clearHint();
    if (isA) { view.countTaps = []; } else { view.countTaps = []; }
    render();
    const tokens = $all(scopeSel + ' .count-token');
    startTokenHint(q.prompt, tokens, tokens.map(function (_, i) { return i + 1; }));
  }

  /* ---------- 工单：把料摆出来，再数一遍 ---------- */
  function woHintToken(item, removed, n) {
    let cls, inner;
    if (item === '木') { cls = 'wood'; inner = '<span class="wood-glyph">木</span>'; }
    else if (item === '●' || item === '点') { cls = 'dot'; inner = '<span class="dot-glyph"></span>'; }
    else { cls = 'char'; inner = '<span class="ri-glyph">' + esc(item) + '</span>'; }
    return '<span class="count-token ' + cls + ' wo-hint-token' + (removed ? ' is-removed' : '') + '"'
      + (removed ? '' : ' data-hint-label="' + n + '"') + '>' + inner + '</span>';
  }
  function woHintModel(wo) {
    const rep = function (item, n) { return Array.from({ length: n }, function () { return item; }); };
    if (view.phase === 'task') {
      if (wo.id === 'w1') {
        return {
          groups: [
            { label: '已经送来（先不数）', items: rep('木', wo.hands.have).map(function (t) { return { t: t, removed: true }; }) },
            { label: '还差的空位', items: rep('?', wo.hands.total - wo.hands.have) }
          ],
          caption: '已经送来的木块划掉了，数一数还差几个空位？'
        };
      }
      if (wo.id === 'w2') {
        return {
          groups: [1, 2].map(function (n) { return { label: '装配台 ' + n + '（一样多）', items: rep('日', wo.hands.each) }; }),
          caption: '6 块日料平均分给两张装配台，每张分到几块？数一数一张台子。'
        };
      }
      if (wo.id === 'w3') {
        return {
          groups: [1, 2].map(function (n) { return { label: '装配台 ' + n, items: rep('木', wo.hands.each) }; }),
          caption: '每张台子拼一个林，要用 2 块木。数一数两张台子一共要几块？'
        };
      }
      if (wo.id === 'w4') {
        if (view.ti === 0) return { groups: [{ items: rep('人', 2) }], caption: '两个人合起来，是哪个字？' };
        return { groups: [{ items: rep('人', 3) }], caption: view.ti === 1 ? '原来有两个人，再来一个人，一共几个人？' : '数一数，一共有几个人？' };
      }
      if (wo.id === 'w5') {
        if (view.ti === 0) return { groups: [{ items: [{ t: '日', removed: true }, '月'] }], caption: '明由日和月拼成。拆下日，数一数还剩几块？' };
        return { groups: [{ items: ['月'] }], caption: '拆下日，剩下的是哪一块？' };
      }
      return {
        groups: [{ label: '品', items: rep('口', 3) }, { label: '明', items: ['日', '月'] }],
        caption: view.ti === 0 ? '品有3个口，明有2块。哪边用的部件多？' : '一一配对，看看多出来几块？'
      };
    }
    const h = wo.hands, st = view.hand || {};
    if (h.kind === 'supply') {
      const left = Math.max(0, h.total - (typeof st.placed === 'number' ? st.placed : h.have));
      return { groups: [{ items: rep(h.item || '木', left) }], caption: '还差几块？数一数要补上的木料。' };
    }
    if (h.kind === 'share') {
      const groups = [];
      for (let t = 0; t < h.tables; t++) groups.push({ label: '装配台 ' + (t + 1), items: rep(h.item, h.each) });
      return { groups: groups, caption: '每张装配台一样多。数一数每台分到几块？' };
    }
    if (h.kind === 'addone') return { groups: [{ items: rep('人', 3) }], caption: '从里面原来有两个人，再来一个人，一共有几个人？' };
    if (h.kind === 'remove') return { groups: [{ items: [{ t: '日', removed: true }, '月'] }], caption: '明由日和月拼成。拆下日，数一数还剩的部件。' };
    return {
      groups: [{ label: '品', items: rep('口', 3) }, { label: '明', items: ['日', '月'] }],
      caption: '一一配对，数一数多出来的是哪一块？'
    };
  }
  function renderWoHint(model) {
    let html = '<div class="wo-hint-panel"><div class="wo-hint-title">摆一摆 · 再数一遍</div>';
    model.groups.forEach(function (g) {
      let n = 0;
      let row = '';
      g.items.forEach(function (it) {
        const o = typeof it === 'string' ? { t: it } : it;
        if (!o.removed) n++;
        row += woHintToken(o.t, !!o.removed, n);
      });
      html += '<div class="wo-hint-group">' + (g.label ? '<div class="wo-hint-group-label">' + esc(g.label) + '</div>' : '')
        + '<div class="wo-hint-row">' + row + '</div></div>';
    });
    return html + '<div class="wo-hint-caption">' + esc(model.caption) + '</div></div>';
  }
  function startWoHint() {
    if (view.name !== 'work-play' || view.phase === 'done') return;
    const wo = D.WO_BY_ID[view.woid];
    if (!wo) return;
    const model = woHintModel(wo);
    clearHint();
    const old = app.querySelector('.wo-hint-panel');
    if (old) old.remove();
    const host = view.phase === 'task' ? app.querySelector('.wo-visual') : app.querySelector('.wo-hand');
    if (!host) return;
    host.insertAdjacentHTML('beforeend', renderWoHint(model));
    const tokens = Array.prototype.slice.call(host.querySelectorAll('.wo-hint-panel .wo-hint-token[data-hint-label]'));
    const speechText = view.phase === 'task' ? wo.tasks[view.ti].prompt : wo.hands.say;
    if (!tokens.length) { Speech.say(speechText); return; }
    const labels = tokens.map(function (t) { return Number(t.getAttribute('data-hint-label')) || 1; });
    startTokenHint(speechText, tokens, labels);
  }

  /* ============================================================
   * 指针：长按家长入口、B3 拖点子
   * ============================================================ */
  app.addEventListener('click', onClick);
  app.addEventListener('pointerdown', function (e) {
    SFX.unlock();
    const target = e.target;
    if (target && target.closest) {
      const parentBtn = target.closest('#parent-entry');
      if (parentBtn) {
        clearTimeout(parentHoldTimer);
        parentHoldFired = false;
        parentHoldTimer = setTimeout(function () {
          parentHoldTimer = 0;
          parentHoldFired = true;
          goParent();
        }, 800);
      }
      const dragTok = target.closest('.drag-token');
      if (dragTok && view.name === 'b-play' && !view.solved) {
        dragState = { el: dragTok, idx: Number(dragTok.getAttribute('data-idx')), x0: e.clientX, y0: e.clientY, moved: false, pid: e.pointerId };
      }
    }
  });
  app.addEventListener('pointermove', function (e) {
    if (!dragState) return;
    const dx = e.clientX - dragState.x0, dy = e.clientY - dragState.y0;
    if (!dragState.moved && Math.sqrt(dx * dx + dy * dy) > 8) {
      dragState.moved = true;
      dragState.el.classList.add('dragging');
    }
    if (dragState.moved) {
      dragState.el.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.12)';
    }
  });
  function endDrag(e) {
    if (!dragState) return;
    const d = dragState;
    dragState = null;
    if (d.el && d.el.classList) d.el.classList.remove('dragging');
    if (d.moved) {
      if (d.el && d.el.style) d.el.style.transform = '';
      let drop = null;
      try { const at = document.elementFromPoint(e.clientX, e.clientY); drop = at && at.closest ? at.closest('[data-drop="b"]') : null; } catch (err) {}
      if (drop) {
        /* 拖拽落定也可能触发保存；和点击一样，写入前先同步别页进度。 */
        if (syncFromStorage()) render();
        placeToken(d.idx);
      }
    }
  }
  function finishParentHold() {
    clearTimeout(parentHoldTimer);
    parentHoldTimer = 0;
    /* 等这次 pointerup 可能带来的合成 click 走完，再清掉“长按已触发”标记，避免它吞掉以后第一次读屏 click。 */
    if (parentHoldFired) setTimeout(function () { parentHoldFired = false; }, 0);
  }
  app.addEventListener('pointerup', endDrag);
  app.addEventListener('pointercancel', function (e) {
    if (dragState) { if (dragState.el && dragState.el.style) dragState.el.style.transform = ''; dragState = null; }
    clearTimeout(parentHoldTimer);
    parentHoldTimer = 0;
    parentHoldFired = false;
  });
  app.addEventListener('pointerleave', finishParentHold);
  document.addEventListener('pointerup', finishParentHold);
  window.addEventListener('blur', function () {
    clearTimeout(parentHoldTimer);
    parentHoldTimer = 0;
    parentHoldFired = false;
  });

  /* 另一个标签页保存了进度（或清空/重置了）：立即读回来重绘，页面里的 S 不再过期。 */
  window.addEventListener('storage', function (e) {
    if (e.key !== null && e.key !== L.STORAGE_KEY) return;
    if (!syncFromStorage()) return;
    clearHint();
    dragState = null;
    Speech.stop();
    render();
    if (storageProblem === 'corrupt') toast('另一个页面写来的存档格式异常，已把原文另存到备份；当前页面上的进度先保留');
    else if (storageProblem === 'backup') toast('另一个页面写来的存档格式异常，而且备份失败：暂不写入新进度，请家长检查浏览器存储空间', 6000);
    else if (e.key === L.STORAGE_KEY && e.newValue === null) toast('另一个页面清空了进度，已经同步过来');
    else toast('另一个页面更新了进度，已经同步过来');
  });

  /* 弹层开着时把 Tab 圈在弹层里，别落到背后被 inert 的页面上。 */
  function trapSheetFocus(e) {
    const sheet = app.querySelector('.sheet');
    if (!sheet) return;
    const nodes = Array.prototype.slice.call(sheet.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter(function (x) { return !x.disabled && x.getAttribute('aria-hidden') !== 'true'; });
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1], active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !sheet.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last || !sheet.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  /* 键盘：Enter/空格能使用自绘的 role=button 控件；家长入口支持键盘进入；Esc 返回上一层。 */
  document.addEventListener('keydown', function (e) {
    if (view.name === 'agroup' && view.sheet && e.key === 'Tab') { trapSheetFocus(e); return; }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      const target = e.target && e.target.closest ? e.target : null;
      if (target && target.closest('#parent-entry')) {
        /* 原生按钮的长按入口用指针；键盘没有长按，Enter/空格直接进家长页。 */
        e.preventDefault();
        goParent();
        return;
      }
      const pseudo = target ? target.closest('[role="button"][data-act]') : null;
      if (pseudo && pseudo.tagName !== 'BUTTON') {
        e.preventDefault();
        if (!e.repeat) pseudo.click();
        return;
      }
    }
    if (e.key !== 'Escape') return;
    if (view.name === 'agroup' && view.sheet) {
      const ch = view.sheet;
      view.sheet = null;
      Speech.stop();
      focusSelOnce = '.char-card' + attrFocusSel('data-ch', ch);
      render();
    }
    else if (view.name === 'a-play') { const q = D.A_BY_ID[view.qid]; goAGroup(q.group, null, true); }
    else if (view.name === 'b-play') { if (view.extId) { if (view.extFrom === 'work-list') goWorkList(); else goHome(); } else goHome(); }
    else if (view.name === 'work-play' || view.name === 'work-list' || view.name === 'parts') goHome();
    else if (view.name === 'parent') goHome();
    else if (view.name === 'twins') { if (view.extFrom === 'work-list') goWorkList(); else goHome(); }
    else if (view.name === 'share') { if (view.extFrom === 'work-list') goWorkList(); else goHome(); }
    else if (view.name === 'game-bubble' || view.name === 'game-memory' || view.name === 'game-stack') goHome();
    else if (view.name === 'b-done') { if (view.extId && view.extFrom === 'work-list') goWorkList(); else goHome(); }
  });

  window.addEventListener('resize', function () {
    if (view.name === 'b-play' || view.name === 'work-play') drawPairLines();
  });

  /* 首次使用：解锁音效（在真实手势里恢复 AudioContext）；点击任何地方都行 */
  document.addEventListener('pointerdown', function () { SFX.unlock(); }, { once: true });

  /* 给测试用的只读/调试接口（不参与游戏流程） */
  window.__ZSZP__ = {
    D: D, L: L,
    getState: function () { return S; },
    getView: function () { return view; },
    spoken: spokenLog,
    openParent: goParent,
    goHome: goHome,
    startBStep: startBStep,
    startWork: startWork
  };

  render();
})();
