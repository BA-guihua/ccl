"""Export the exact offline snapshot for other local applications."""
import json
import os
import sqlite3
import tempfile
from pathlib import Path


def export_snapshot(data, destination):
    destination = Path(destination)
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as handle:
        staging = Path(handle.name)
    try:
        db = sqlite3.connect(staging)
        try:
            db.executescript("""
                PRAGMA user_version=1;
                PRAGMA foreign_keys=ON;
                CREATE TABLE snapshot(key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
                CREATE TABLE student(id INTEGER PRIMARY KEY, name TEXT NOT NULL,
                                     school TEXT, stars INTEGER, armor TEXT);
                CREATE TABLE battle(id TEXT PRIMARY KEY, source_db TEXT NOT NULL, type TEXT,
                                    season TEXT, boss TEXT, date INTEGER, terrain TEXT, armor TEXT);
                CREATE TABLE usage(battle_id TEXT REFERENCES battle(id), student_id INTEGER REFERENCES student(id),
                                   bracket TEXT, total_pct REAL, own_pct REAL, own_share_pct REAL,
                                   appearances INTEGER, unique_users INTEGER, own_users INTEGER,
                                   borrowed_users INTEGER, sample_size INTEGER, ranked_size INTEGER,
                                   no_ue_pct REAL, s1_pct REAL, s2_pct REAL, s3_pct REAL, s4_pct REAL,
                                   PRIMARY KEY(battle_id,student_id,bracket));
                CREATE INDEX usage_by_student ON usage(student_id,bracket);
                CREATE VIEW v1_student_usage AS
                  SELECT u.*, s.name AS student_name, b.source_db, b.type, b.season,
                         b.boss, b.date, b.terrain, b.armor
                  FROM usage u JOIN student s ON s.id=u.student_id JOIN battle b ON b.id=u.battle_id;
            """)
            with db:
                db.executemany("INSERT INTO snapshot VALUES (?,?)",
                               ((k,json.dumps(v,ensure_ascii=False)) for k,v in data["meta"].items()))
                students = {int(s["id"]): (s["name"],s.get("school"),s.get("star"),s.get("armor"))
                            for s in data["students"]}
                for sid in data["stats"]:
                    students.setdefault(int(sid), (sid,None,None,None))
                db.executemany("INSERT INTO student VALUES (?,?,?,?,?)",
                               ((sid,*fields) for sid,fields in students.items()))
                db.executemany("INSERT INTO battle VALUES (?,?,?,?,?,?,?,?)",
                               ((key,*(r.get(k) for k in ("db","type","season","label","date","terrain","armor")))
                                for key,r in data["raids"].items()))
                columns = ("b","u","o","p","n","nu","no","ns","d","dn")
                db.executemany("INSERT INTO usage VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                               ((entry["k"],int(sid),*(b.get(k) for k in columns),*b["s"])
                                for sid,entries in data["stats"].items()
                                for entry in entries for b in entry["br"]))
        finally:
            db.close()
        os.replace(staging, destination)
    finally:
        staging.unlink(missing_ok=True)
