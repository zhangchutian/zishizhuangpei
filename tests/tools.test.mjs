/* 构建工具回归：语音索引和题库对不上、或 data URI 过小时必须拒绝出包。
 * 运行：npm test（会先构建），或 node --test tests/tools.test.mjs。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(ROOT, 'tools', 'build.mjs');
const AUDIO = path.join(ROOT, 'web', 'audio');

function runBuildWithChangedIndex(change) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zszp-build-'));
  try {
    const audioDir = path.join(tmp, 'audio');
    fs.cpSync(AUDIO, audioDir, { recursive: true });
    const audioIndex = path.join(audioDir, 'index.json');
    const idx = JSON.parse(fs.readFileSync(audioIndex, 'utf8'));
    change(idx);
    fs.writeFileSync(audioIndex, JSON.stringify(idx), 'utf8');
    const out = path.join(tmp, 'should-not-exist.html');
    const r = spawnSync(process.execPath, [BUILD, '--audio', audioIndex, '--out', out], { encoding: 'utf8' });
    return { status: r.status, stderr: r.stderr || '', outExists: fs.existsSync(out) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('工具：语音索引缺一条题库文案时构建报错且不写出产物', () => {
  const r = runBuildWithChangedIndex((idx) => { delete idx[Object.keys(idx)[0]]; });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /语音索引与题库不一致：缺 1 条/);
  assert.equal(r.outExists, false);
});

test('工具：索引里的 data URI 过小时构建报错且不写出产物', () => {
  const r = runBuildWithChangedIndex((idx) => { idx[Object.keys(idx)[0]] = 'data:audio/mpeg;base64,AAAA'; });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /语音包不完整：缺 0 个文件.*过小 1 个/);
  assert.equal(r.outExists, false);
});
