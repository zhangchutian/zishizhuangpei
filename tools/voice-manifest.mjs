#!/usr/bin/env node
/* 从 src/data.js 收集所有需要朗读的文本 → tools/.tmp/voice-texts.json
 * 之后运行 python tools/tts.py 合成语音，再 node tools/build.mjs 打包。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'data.js'), 'utf8'), ctx);
const texts = ctx.ZSZP_DATA.collectVoiceTexts();
const out = path.join(ROOT, 'tools', '.tmp', 'voice-texts.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(texts, null, 1), 'utf8');
console.log(`[voice] ${texts.length} 条文本 → ${path.relative(ROOT, out)}`);
