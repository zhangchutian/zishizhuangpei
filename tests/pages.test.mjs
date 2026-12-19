/* GitHub Pages 在线发布产物：轻量首屏 + 外置语音按需加载。
 * 运行：npm test（会先构建离线单文件），或 node --test tests/pages.test.mjs。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require(path.join(ROOT, 'node_modules', 'jsdom'));
const BUILD = path.join(ROOT, 'tools', 'build.mjs');
const AUDIO = path.join(ROOT, 'web', 'audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildPages() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zszp-pages-'));
  const out = path.join(tmp, 'index.html');
  const r = spawnSync(process.execPath, [BUILD, '--external-audio', '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, '在线发布构建失败：' + (r.stderr || r.stdout));
  return { tmp, out, html: fs.readFileSync(out, 'utf8') };
}

test('在线发布产物：首屏轻量且不内嵌语音，全部 MP3 按清单外置并与源文件一致', () => {
  const built = buildPages();
  try {
    const html = built.html;
    const rawBytes = Buffer.byteLength(html);
    const gzipBytes = zlib.gzipSync(Buffer.from(html)).length;
    assert.ok(rawBytes < 320 * 1024, '在线首屏原始大小应小于 320 KB，当前 ' + rawBytes);
    assert.ok(gzipBytes < 80 * 1024, '在线首屏 gzip 后应小于 80 KB，当前 ' + gzipBytes);
    assert.ok(!html.includes('data:audio/mpeg;base64,'), '在线首屏不应内嵌任何语音');
    assert.ok(html.includes('window.ZSZP_AUDIO = {};'));
    assert.ok(html.includes('window.ZSZP_AUDIO_BASE = "audio/";'));
    for (const marker of ['<!--STYLE-->', '<!--DATA-->', '<!--LOGIC-->', '<!--AUDIO-->', '<!--APP-->']) {
      assert.ok(!html.includes(marker), '残留占位符 ' + marker);
    }
    const match = html.match(/window\.ZSZP_AUDIO_FILES\s*=\s*(\{[\s\S]*?\});\s*\nwindow\.ZSZP_AUDIO_BASE/);
    assert.ok(match, '找不到外置语音清单 ZSZP_AUDIO_FILES');
    const manifest = JSON.parse(match[1]);
    const sourceIndex = JSON.parse(fs.readFileSync(path.join(AUDIO, 'index.json'), 'utf8'));
    const audioCount = Object.keys(sourceIndex).length;
    assert.equal(audioCount, 324);
    assert.equal(Object.keys(manifest).length, audioCount);
    for (const [text, file] of Object.entries(sourceIndex)) {
      assert.equal(manifest[text], file, '清单里的文件名应与语音索引一致：' + text);
      const source = fs.readFileSync(path.join(AUDIO, file));
      const published = fs.readFileSync(path.join(built.tmp, 'audio', file));
      assert.ok(source.equals(published), '外置 MP3 应与源文件逐字节一致：' + file);
      assert.ok(published.length > 600);
    }
    assert.equal(fs.readdirSync(path.join(built.tmp, 'audio')).length, audioCount);
  } finally {
    fs.rmSync(built.tmp, { recursive: true, force: true });
  }
});

test('在线发布产物：轻量页面能启动，点读时请求对应的外置 MP3，并显示在线语音说明', async () => {
  const built = buildPages();
  const errors = [];
  const audio = { created: [], played: [] };
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e && e.message)));
  vc.on('error', (...args) => errors.push('console.error: ' + args.map(String).join(' ')));
  const dom = new JSDOM(built.html, {
    url: 'https://example.test/zishizhuangpei/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.__ZSZP_TEST__ = false;
      function AudioStub(src) {
        this.src = src; this.currentTime = 0; this.preload = ''; this.listeners = {};
        audio.created.push(src);
      }
      AudioStub.prototype.addEventListener = function (type, fn) {
        (this.listeners[type] = this.listeners[type] || []).push(fn);
      };
      AudioStub.prototype.play = function () {
        audio.played.push(this.src);
        const self = this;
        setTimeout(() => { (self.listeners.ended || []).forEach((fn) => fn()); }, 0);
        return Promise.resolve();
      };
      AudioStub.prototype.pause = function () {};
      Object.defineProperty(win, 'Audio', { value: AudioStub, configurable: true });
    }
  });
  const win = dom.window;
  const doc = win.document;
  try {
    const Z = win.__ZSZP__;
    assert.ok(Z, '在线产物应执行内嵌 app.js 并暴露 __ZSZP__');
    assert.equal(Z.getView().name, 'home');
    assert.equal(doc.querySelectorAll('#app .a-card').length, 3);
    assert.equal(doc.querySelectorAll('#app .step-btn').length, 7);
    assert.equal(doc.querySelectorAll('#app .ext-card').length, 2);
    assert.equal(Object.keys(win.ZSZP_AUDIO || {}).length, 0);
    assert.equal(Object.keys(win.ZSZP_AUDIO_FILES || {}).length, 324);

    Z.openParent();
    await sleep(80);
    const parentText = doc.querySelector('#app').textContent;
    assert.ok(parentText.includes('内置语音（在线）'));
    assert.ok(parentText.includes('内置语音：324 条预录，用到哪条加载哪条。'));
    assert.ok(!parentText.includes('断网也能用'));
    assert.deepEqual(audio.created, ['audio/' + win.ZSZP_AUDIO_FILES[Z.D.LINES.parentIn]], '进入家长页只应加载开场白这一条');
    const beforeClick = audio.created.length;
    doc.querySelector('[data-act="voice-test"]').click();
    await sleep(80);
    const expected = 'audio/' + win.ZSZP_AUDIO_FILES[Z.D.LINES.voiceTest];
    assert.deepEqual(audio.created.slice(beforeClick), [expected], '点读时应只请求当前这句话的 MP3');
    assert.equal(audio.created.length, beforeClick + 1);
    assert.equal(audio.played.at(-1), expected);
    assert.ok(audio.created.every((src) => /^audio\/\d{4}\.mp3$/.test(src)), '在线版每次只请求单条外置 MP3，不应出现 data URI');
    assert.ok(!expected.startsWith('data:'));
    assert.ok(expected.endsWith('.mp3'));
    assert.deepEqual(errors, []);
  } finally {
    win.close();
    fs.rmSync(built.tmp, { recursive: true, force: true });
  }
});
