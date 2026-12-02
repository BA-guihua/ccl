"""Read the public Yuzu Trends directory and stage its SQLite tables."""
import csv
import sqlite3
import json
from contextlib import closing
from datetime import datetime, timezone
from urllib.request import Request, urlopen

FEEDS = {
    "students": ("txt/en/students.txt", ("Id", "Name", "Recruit")),
    "schedule/jp": ("txt/en/schedule/jp.txt", ("Track", "Start", "End", "Prediction", "Details")),
    "raids": ("txt/raids/jp.txt", ("Id", "Armor", "Date", "Boss")),
}


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def public_feed(spec):
    path, required = spec
    request = Request("https://yuzutrends.app/" + path,headers={"User-Agent":"BA-Employment-Catalog/1.0"})
    with urlopen(request,timeout=25) as response:
        payload = response.read(5_000_001)
    if len(payload)>5_000_000:
        raise ValueError("目录文件过大")
    lines = payload.decode("utf-8-sig").splitlines()
    if "# format: v1" not in lines:
        raise ValueError("Yuzu 目录版本异常")
    result = csv.DictReader((line for line in lines if line and not line.startswith("#")),
                            delimiter="\t",quoting=csv.QUOTE_NONE)
    if not set(required).issubset(result.fieldnames or ()):
        raise ValueError(f"Yuzu 字段缺失：{path}")
    rows=list(result)
    if not rows or any(None in row or None in row.values() for row in rows):
        raise ValueError(f"Yuzu 数据为空或列数异常：{path}")
    return rows


def rebuild_catalog(path):
    feeds={k:public_feed(v) for k,v in FEEDS.items()}
    with closing(sqlite3.connect(path)) as db, db:
        for key in ("students","schedule/jp"):
            old=db.execute("SELECT COUNT(*) FROM v1_yuzu_records WHERE dataset=?",(key,)).fetchone()[0]
            if len(feeds[key])<max(1,old*.8):
                raise ValueError(f"Yuzu 目录数量异常：{key}")
            db.execute("DELETE FROM v1_yuzu_records WHERE dataset=?",(key,))
            db.executemany("INSERT INTO v1_yuzu_records(dataset,record_id,payload_json) VALUES (?,?,?)",
                           ((key,row.get("Id",str(i)),json.dumps(row,ensure_ascii=False))
                            for i,row in enumerate(feeds[key])))
        count=db.execute("SELECT COUNT(*) FROM v1_yuzu_raids").fetchone()[0]
        if len(feeds["raids"])<max(1,count*.8):
            raise ValueError("Yuzu 赛季列表数量异常")
        db.execute("DELETE FROM v1_yuzu_raids")
        db.executemany("INSERT INTO v1_yuzu_raids(server,season_id,armor,payload_json) VALUES (?,?,?,?)",
                       (("jp",r["Id"],r["Armor"],json.dumps(r,ensure_ascii=False)) for r in feeds["raids"]))
        db.execute("UPDATE v1_feed_status SET last_success_utc=? WHERE id='yuzu/raids/jp'",(utc_now(),))


