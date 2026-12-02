"""Build the static site from one validated snapshot and enrich missing rule data."""
import argparse
import gzip
import json
import re
import shutil
import tempfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import updater
from catalog import connection, read_data
from catalog_sync import rebuild_catalog

ROOT = Path(__file__).resolve().parent
SEED = ROOT / "seed"
SITE = ROOT.parent / "site"
MANIFEST = "_meta/manifest.json"


def load_json(path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else default


def save_json(path, content):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def validate(directory, model, data):
    for name in ("catalog.sqlite3", "usage.sqlite3"):
        with closing(connection(directory / name)) as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError(f"SQLite 校验失败：{name}")
    if data["meta"] != model["snapshot"]:
        raise ValueError("查询页与 SQLite 统计快照版本不一致")
    if model["missing"]:
        raise ValueError("已结算场次缺少统计数据：" + "、".join(model["missing"]))
    sources = defaultdict(set)
    for battle in model["battles"]:
        sources[battle["source_db"]].add(battle["armor"])
    for entry in load_json(directory / MANIFEST)["databases"]["JP"]:
        if entry["db"] in sources and not set(entry.get("armors") or ()) <= sources[entry["db"]]:
            raise ValueError("赛季缺少护甲：" + entry["db"])


def sync(recompute):
    previous = load_json(SEED / "update-status.json", {})
    attempt = datetime.now(timezone.utc).isoformat(timespec="seconds")
    status = {"attempted": attempt, "last_success": previous.get("last_success"),
              "pending": previous.get("pending", {})}
    try:
        with tempfile.TemporaryDirectory() as temporary:
            stage = Path(temporary) / "data"
            shutil.copytree(SEED, stage)
            result = updater.update_site(str(stage), recompute=recompute)
            status["pending"] = result.get("pending", {})
            if not result["ok"]:
                raise ValueError(result.get("error") or "完整榜单未齐，继续使用上次的快照")
            data = updater.load_data(stage / "data.js")
            rebuild_catalog(stage / "catalog.sqlite3")
            validate(stage, read_data(stage, SITE), data)
            for name in ("catalog.sqlite3", "usage.sqlite3", "data.js", MANIFEST, "_meta/students.txt"):
                if (stage / name).is_file():
                    shutil.copyfile(stage / name, SEED / name)
            status.update(result, last_success=attempt)
    except Exception as error:
        print(f"保留上次的数据：{error}", flush=True)
        status.update(ok=False, error=str(error))
    save_json(SEED / "update-status.json", status)


def download(relative, target):
    if not re.fullmatch(r"JP/\d{8}(?:\.db|_unfiltered_runs\.parquet)", relative):
        raise ValueError("原始文件名无效")
    raw, _ = updater.http_get(updater.CDN_BASE + relative, timeout=45)
    is_parquet = relative.endswith(".parquet")
    def valid(blob):
        return blob.startswith(b"PAR1") if is_parquet else blob[8:12] == b"DUCK"
    if raw.startswith(b"\x1f\x8b"):
        raw = gzip.decompress(raw)
    elif not valid(raw):
        import brotli
        raw = brotli.decompress(raw)
    if not valid(raw):
        raise ValueError("原始文件格式异常")
    target.write_bytes(raw)
    return target.as_posix()


def enrich(source, meta, battles):
    if not meta:
        raise ValueError("赛季缺少原始文件索引")
    with tempfile.TemporaryDirectory() as temporary:
        directory = Path(temporary)
        raw = download(source, directory / "raid.db")
        unf = None
        if battles[0]["type"] == "GA":
            unf = download(meta.get("unfiltered_runs") or updater.unfiltered_name(source), directory / "full.parquet")
        raids, students = updater.compute_db(raw, meta, unf, include_all=True)
    if set(raids) != {b["id"] for b in battles} or not students:
        raise ValueError("完整统计的护甲覆盖与发布快照不一致")
    # The browser only needs percentages and builds for these exceptional samples.
    return {sid: [{"k": e["k"], "br": [{k: b[k] for k in ("b", "u", "o", "p", "d", "s")}
                                         for b in e["br"]]} for e in entries]
            for sid, entries in students.items()}


def full_index(model, online, recompute):
    battles = defaultdict(list)
    for battle in model["battles"]:
        battles[battle["source_db"]].append(battle)
    manifest = {m["db"]: m for m in load_json(SEED / MANIFEST)["databases"]["JP"]}
    status = load_json(SITE / "snapshot/full-status.json", {})
    directory = SITE / "snapshot/full"
    years = {source[3:7] for source in battles}
    archives = {year: load_json(directory / f"{year}.json", {}) for year in years}

    def prepare(source):
        day = source[3:-3]
        if source != recompute:
            cached = archives[day[:4]].get(day) or load_json(directory / f"{day}.json")
            if cached:
                return day, cached, {"ok": True}
        if not online:
            message = status.get(day, {}).get("error") or "该期完整出场明细尚未同步"
            return day, None, {"ok": False, "error": message}
        try:
            stats = enrich(source, manifest.get(source), battles[source])
            print(f"{source}: 完整出场明细已生成", flush=True)
            return day, stats, {"ok": True}
        except Exception as error:
            print(f"{source}: {error}", flush=True)
            return day, None, {"ok": False, "error": "该期完整出场明细暂不可用，发布任务将重试"}

    with ThreadPoolExecutor(max_workers=4) as pool:
        prepared = list(pool.map(prepare, battles))
    updated = defaultdict(dict)
    for day, stats, outcome in sorted(prepared):
        if outcome["ok"]:
            updated[day[:4]][day] = stats
    for year in sorted(years):
        if updated[year] != archives[year]:
            save_json(directory / f"{year}.json", updated[year])
    for day, _, _ in prepared:
        (directory / f"{day}.json").unlink(missing_ok=True)
    return {day: outcome for day, _, outcome in prepared}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sync", action="store_true")
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--recompute", metavar="JP/YYYYMMDD.db")
    opts = parser.parse_args()
    if opts.recompute:
        if not re.fullmatch(r"JP/\d{8}\.db", opts.recompute):
            parser.error("请使用 JP/YYYYMMDD.db 格式")
        opts.sync = opts.full = True
    if opts.sync:
        sync(opts.recompute)
    model = read_data(SEED, SITE)
    data = updater.load_data(SEED / "data.js")
    validate(SEED, model, data)
    status = load_json(SEED / "update-status.json", {"ok": True})
    model["syncError"] = status.get("error")
    model["attempted"] = status.get("attempted")
    model["full"] = full_index(model, opts.full, opts.recompute if status["ok"] else None)
    save_json(SITE / "snapshot/full-status.json", model["full"])
    save_json(SITE / "snapshot/catalog.json", model)
    save_json(SITE / "update-status.json", status)
    shutil.copyfile(SEED / "data.js", SITE / "data.js")
    updater.bump_build(SITE, data)


if __name__ == "__main__":
    main()
