/* 真实交付物冒烟测试：不读 src，直接加载 web/index.html。
 * 运行：npm test（会先构建），或 node --test tests/dist.test.mjs（需先构建）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(ROOT, 'web', 'index.html');

test('真实产物：加载 web/index.html 能启动，并能从首页走到 A 线第一题', () => {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e && e.message)));
  vc.on('error', (...args) => errors.push('console.error: ' + args.map(String).join(' ')));
  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.__ZSZP_TEST__ = true;
    }
  });
  const win = dom.window;
  const doc = win.document;
  try {
    const Z = win.__ZSZP__;
    assert.ok(Z, '真实产物应执行内嵌 app.js 并暴露 __ZSZP__');
    assert.equal(Z.getView().name, 'home');
    assert.equal(doc.querySelectorAll('#app .a-card').length, 3);
    assert.equal(doc.querySelectorAll('#app .step-btn').length, 7);
    assert.equal(doc.querySelectorAll('#app .ext-card').length, 2);
    assert.equal(Object.keys(win.ZSZP_AUDIO || {}).length, 324, '真实产物应内嵌 324 条语音');

    const fixedLine = '这里是家长页，请爸爸妈妈长按左下角的齿轮。';
    assert.equal(Z.D.LINES.parentGate, fixedLine, '产物应包含最新的家长入口语音文案');
    assert.ok(win.ZSZP_AUDIO[fixedLine], '修正后的家长入口语音应已内嵌，而不是旧录音');
    const audioIndex = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'audio', 'index.json'), 'utf8'));
    const audioFile = audioIndex[fixedLine];
    assert.match(audioFile || '', /^\d{4}\.mp3$/, '新文案应指向重录后的录音文件，清单编号可随后续加句而顺移');
    assert.ok(!audioIndex['这里是家长页，请爸爸妈妈长按右下角的齿轮。'], '旧文案不应还留在语音索引里');
    assert.equal(
      win.ZSZP_AUDIO[fixedLine],
      'data:audio/mpeg;base64,' + fs.readFileSync(path.join(ROOT, 'web', 'audio', audioFile)).toString('base64'),
      '内嵌的新文案语音应与 web/audio 中重录的音频逐字节一致'
    );
    assert.deepEqual(errors, []);

    doc.querySelector('[data-act="go-agroup"][data-gid="A1"]').click();
    assert.equal(Z.getView().name, 'agroup');
    assert.equal(doc.querySelectorAll('#app .char-card').length, 8);
    doc.querySelector('[data-act="open-char"][data-ch="林"]').click();
    assert.equal(Z.getView().sheet, '林');
    doc.querySelector('[data-act="start-a"][data-ch="林"][data-kind="add"]').click();
    assert.equal(Z.getView().name, 'a-play');
    assert.ok(doc.querySelector('#app .a-visual'), '应渲染 A 线题目的字料画板');
    assert.deepEqual(errors, []);
  } finally {
    win.close();
  }
});
