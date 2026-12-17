# -*- coding: utf-8 -*-
"""用 edge-tts 合成离线语音包（只需在联网的开发机上运行一次）。

用法：
    node tools/voice-manifest.mjs
    python tools/tts.py            # 按内容指纹只补新增/改动/缺失；--force 全部重来
    node tools/build.mjs           # 把 mp3 嵌进 web/index.html

输出：web/audio/NNNN.mp3 + index.json（text → 文件名）+ tts-cache.json（文件 → 内容指纹）

缓存指纹包含文本、声音、语速和音高。只改文案时，即使还落在同一个编号文件上，
也会判定为过期并重新合成；文件先写 .part，成功后才替换正式文件。

文件按清单位置编号。中间插入、删除或重排文本时，后面的条目会换编号并按指纹重新合成；
末尾追加或原地改文案则只处理真正新增/改动的条目。

调试用的 --limit 只写 tools/.tmp/tts-limit（或显式指定的 --out），不会动正式索引和缓存。
"""
import argparse
import asyncio
import hashlib
import json
import pathlib
import sys

try:
    import edge_tts
except ImportError:
    print("缺少依赖：pip install edge-tts", file=sys.stderr)
    raise

ROOT = pathlib.Path(__file__).resolve().parent.parent


def signature(text, voice, rate, pitch):
    payload = json.dumps([text, voice, rate, pitch], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def parse_args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--texts", default=str(ROOT / "tools" / ".tmp" / "voice-texts.json"))
    ap.add_argument("--out", default=None, help="输出目录（默认 web/audio；--limit 时默认 tools/.tmp/tts-limit）")
    ap.add_argument("--voice", default="zh-CN-XiaoxiaoNeural")
    ap.add_argument("--rate", default="+10%")
    ap.add_argument("--pitch", default="+6Hz")
    ap.add_argument("--concurrency", type=int, default=5)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--limit", type=int, default=0, help="只试做前 N 条到临时试听目录（不碰正式语音包）")
    return ap.parse_args()


async def main():
    args = parse_args()
    texts = json.loads(pathlib.Path(args.texts).read_text(encoding="utf-8"))
    if args.limit:
        texts = texts[: args.limit]
    formal_dir = (ROOT / "web" / "audio").resolve()
    if args.limit:
        outdir = pathlib.Path(args.out) if args.out else ROOT / "tools" / ".tmp" / "tts-limit"
        if outdir.resolve() == formal_dir:
            print("--limit 是试听模式，不能写入正式语音目录 web/audio；请省略 --out 或指定临时目录。", file=sys.stderr)
            sys.exit(2)
        print("[tts] --limit 试听：只写 %s，不改正式 index.json / tts-cache.json" % outdir, flush=True)
    else:
        outdir = pathlib.Path(args.out) if args.out else formal_dir
    outdir.mkdir(parents=True, exist_ok=True)
    index_path = outdir / "index.json"
    cache_path = outdir / "tts-cache.json"
    cache = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8"))
        except Exception:
            cache = {}
    sem = asyncio.Semaphore(args.concurrency)
    index = {}
    stats = {"ok": 0, "skip": 0, "fail": 0}
    failures = []
    done = 0

    async def synth(i, text):
        fname = "%04d.mp3" % (i + 1)
        fpath = outdir / fname
        sig = signature(text, args.voice, args.rate, args.pitch)
        tmp = outdir / (fname + ".part")
        async with sem:
            if (not args.force and cache.get(fname) == sig
                    and fpath.exists() and fpath.stat().st_size > 600):
                index[text] = fname
                stats["skip"] += 1
                return
            last_err = None
            for attempt in range(1, 4):
                try:
                    if tmp.exists():
                        tmp.unlink()
                    comm = edge_tts.Communicate(text, args.voice, rate=args.rate, pitch=args.pitch)
                    await comm.save(str(tmp))
                    if tmp.exists() and tmp.stat().st_size > 600:
                        tmp.replace(fpath)
                        cache[fname] = sig
                        index[text] = fname
                        stats["ok"] += 1
                        return
                    last_err = "empty audio"
                except Exception as e:  # noqa: BLE001
                    last_err = repr(e)
                await asyncio.sleep(0.8 * attempt)
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
            stats["fail"] += 1
            failures.append((text, last_err))
            print("[fail]", text, last_err, file=sys.stderr)

    async def run():
        nonlocal done
        tasks = [asyncio.create_task(synth(i, t)) for i, t in enumerate(texts)]
        for fut in asyncio.as_completed(tasks):
            await fut
            done += 1
            if done % 25 == 0 or done == len(tasks):
                print("[tts] %d / %d  ok=%d skip=%d fail=%d" % (done, len(tasks), stats["ok"], stats["skip"], stats["fail"]), flush=True)
        await asyncio.gather(*tasks)

    await run()
    # 只保留本次清单里的条目；保持清单顺序
    final = {t: index[t] for t in texts if t in index}
    index_path.write_text(json.dumps(final, ensure_ascii=False, indent=0), encoding="utf-8", newline="\n")
    cache_out = {fname: cache[fname] for fname in final.values() if fname in cache}
    cache_path.write_text(json.dumps(cache_out, ensure_ascii=False, indent=0), encoding="utf-8", newline="\n")
    print("[tts] index.json: %d / %d  %s" % (len(final), len(texts), args.voice))
    if failures:
        print("[tts] failures:", len(failures))
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
