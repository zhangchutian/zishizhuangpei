#!/usr/bin/env node
/* 把 src 拼成一个可离线、双击即用的单文件 web/index.html。
 * 用法：node tools/build.mjs [--audio web/audio/index.json] [--no-audio] [--out web/index.html]
 *       node tools/build.mjs --external-audio --out _site/index.html
 * 默认把语音内嵌进单文件；--external-audio 改为把 mp3 放到输出目录的 audio/ 下按需加载，
 * 供 GitHub Pages 等在线发布使用（首屏无需下载整包语音）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
}
const outFile = path.resolve(ROOT, arg('out', 'web/index.html'));
const noAudio = args.includes('--no-audio');
const externalAudio = args.includes('--external-audio');
const audioIndexFile = path.resolve(ROOT, arg('audio', 'web/audio/index.json'));
const src = (name) => fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');

const template = src('template.html');
const css = src('style.css');
const dataJs = src('data.js');
const logicJs = src('logic.js');
const appJs = src('app.js');

/* ---- 语音包：索引 { text: "file.mp3" | "data:..." } ----
 * 默认嵌成文本→data URI；外置模式写成文本→相对文件名，并把 mp3 复制到 audio/。 */
let audioMap = {};
let audioFiles = {};
const externalCopies = new Map();
let audioCount = 0;
let audioBytes = 0;
if (!noAudio) {
  if (!fs.existsSync(audioIndexFile)) {
    throw new Error('找不到语音索引：' + audioIndexFile + '（只生成系统语音调试版请加 --no-audio）');
  }
  const idx = JSON.parse(fs.readFileSync(audioIndexFile, 'utf8'));
  const dir = path.dirname(audioIndexFile);
  const externalAudioDir = path.join(path.dirname(outFile), 'audio');
  if (externalAudio && path.resolve(externalAudioDir) === path.resolve(dir)) {
    throw new Error('外置语音的输出目录不能覆盖语音源目录：请用 --out 指向独立发布目录，例如 _site/index.html');
  }
  const missing = [];
  const tiny = [];
  for (const [text, file] of Object.entries(idx)) {
    let uri;
    let externalName;
    if (/^data:/.test(file)) {
      const comma = file.indexOf(',');
      const header = comma > 0 ? file.slice(0, comma) : '';
      let buf = null;
      if (/;base64$/i.test(header)) {
        try { buf = Buffer.from(file.slice(comma + 1), 'base64'); } catch (e) { buf = null; }
      }
      if (!buf || buf.length <= 600) { tiny.push(text); continue; }
      audioBytes += buf.length;
      if (externalAudio) {
        externalName = 'embedded-' + String(audioCount + 1).padStart(4, '0') + '.mp3';
        externalCopies.set(externalName, buf);
      } else {
        uri = file;
      }
    } else {
      const p = path.resolve(dir, file);
      if (!fs.existsSync(p)) { missing.push(file); continue; }
      const buf = fs.readFileSync(p);
      if (buf.length <= 600) { tiny.push(file); continue; }
      audioBytes += buf.length;
      if (externalAudio) {
        const rel = path.relative(dir, p);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('语音索引包含非法文件路径：' + file);
        externalName = rel.split(path.sep).join('/');
        externalCopies.set(externalName, buf);
      } else {
        uri = 'data:audio/mpeg;base64,' + buf.toString('base64');
      }
    }
    if (externalAudio) audioFiles[text] = externalName;
    else audioMap[text] = uri;
    audioCount++;
  }
  const sandbox = {};
  vm.runInNewContext(dataJs, sandbox);
  const expected = sandbox.ZSZP_DATA.collectVoiceTexts();
  const expectedSet = new Set(expected);
  const missingTexts = expected.filter((text) => !Object.prototype.hasOwnProperty.call(idx, text));
  const extraTexts = Object.keys(idx).filter((text) => !expectedSet.has(text));
  if (missingTexts.length || extraTexts.length) {
    throw new Error('语音索引与题库不一致：缺 ' + missingTexts.length + ' 条【' + missingTexts.slice(0, 3).join(' | ') + '】；多出 ' + extraTexts.length + ' 条【' + extraTexts.slice(0, 3).join(' | ') + '】。请先运行 node tools/voice-manifest.mjs，再运行 python tools/tts.py');
  }
  if (missing.length || tiny.length) {
    throw new Error('语音包不完整：缺 ' + missing.length + ' 个文件【' + missing.slice(0, 5).join(', ') + '】；过小 ' + tiny.length + ' 个【' + tiny.slice(0, 5).join(', ') + '】。请重新运行 tools/tts.py');
  }
  if (!audioCount) throw new Error('语音索引为空：' + audioIndexFile);
}
/* 用 JSON.parse 的 _zs 字段载入，避免 `</script>` 之类的意外；只转义 `<` 足够安全 */
let audioJs;
if (externalAudio && !noAudio) {
  const filesJson = JSON.stringify(audioFiles).replace(/</g, '\\u003c');
  audioJs = `window.ZSZP_AUDIO = {};\nwindow.ZSZP_AUDIO_FILES = ${filesJson};\nwindow.ZSZP_AUDIO_BASE = "audio/";`;
} else {
  const audioJson = JSON.stringify(audioMap).replace(/</g, '\\u003c');
  audioJs = `window.ZSZP_AUDIO = ${audioJson};`;
}

function inject(html, marker, content) {
  if (!html.includes(marker)) throw new Error('模板缺少占位符 ' + marker);
  return html.replace(marker, () => content);
}
let html = template;
html = inject(html, '<!--STYLE-->', '<style>\n' + css + '\n</style>');
html = inject(html, '<!--DATA-->', '<script>\n' + dataJs + '\n</script>');
html = inject(html, '<!--LOGIC-->', '<script>\n' + logicJs + '\n</script>');
html = inject(html, '<!--AUDIO-->', '<script>\n' + audioJs + '\n</script>');
html = inject(html, '<!--APP-->', '<script>\n' + appJs + '\n</script>');

const outDir = path.dirname(outFile);
fs.mkdirSync(outDir, { recursive: true });
if (externalAudio) {
  const audioOutDir = path.join(outDir, 'audio');
  fs.rmSync(audioOutDir, { recursive: true, force: true });
  for (const [rel, buf] of externalCopies) {
    const dest = path.resolve(audioOutDir, ...rel.split('/'));
    if (!dest.startsWith(path.resolve(audioOutDir) + path.sep)) throw new Error('非法的外置语音输出路径：' + rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
  }
}
fs.writeFileSync(outFile, html, 'utf8');

/* 校验：除了 README 里的说明，不该再留下构建占位符 */
const leftover = ['<!--STYLE-->', '<!--DATA-->', '<!--LOGIC-->', '<!--AUDIO-->', '<!--APP-->'].filter((m) => html.includes(m));
if (leftover.length) throw new Error('仍有未替换的占位符：' + leftover.join(', '));
console.log(externalAudio
  ? `[build] ${path.relative(ROOT, outFile)}  ${(html.length / 1024).toFixed(0)} KB  ·  语音 ${audioCount} 条外置到 audio/ / ${(audioBytes / 1024 / 1024).toFixed(2)} MB（按需加载）`
  : `[build] ${path.relative(ROOT, outFile)}  ${(html.length / 1024).toFixed(0)} KB  ·  语音 ${audioCount} 条 / ${(audioBytes / 1024 / 1024).toFixed(2)} MB`);
