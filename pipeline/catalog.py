"""Build the browser catalog from the shared SQLite snapshot."""
import json
import re
import sqlite3
from collections import defaultdict
from contextlib import closing
from datetime import datetime, timedelta, timezone

ARMOR = {"Light": "红甲", "Heavy": "黄甲", "Special": "蓝甲", "Elastic": "紫甲"}
SOURCE_ARMOR = {"LightArmor": "Light", "HeavyArmor": "Heavy", "Unarmed": "Special", "ElasticArmor": "Elastic"}
JST = timezone(timedelta(hours=9))
BEIJING = timezone(timedelta(hours=8))

# Event rewards do not appear in the pickup feed. Dates are the JP start of
# the original event in Yuzu Trends, with the event ID for verification.
EVENT_RELEASES = {
    "26006": ("2021-04-29", 802), "16005": ("2021-06-30", 803),
    "16006": ("2021-07-29", 804), "16007": ("2021-11-30", 808),
    "16008": ("2022-01-26", 810), "16009": ("2022-04-27", 813),
    "26007": ("2022-06-22", 814), "26008": ("2022-07-20", 815),
    "16010": ("2022-09-28", 817), "16011": ("2022-10-26", 818),
    "16012": ("2022-12-28", 820), "26009": ("2023-04-26", 825),
    "26010": ("2023-06-21", 827), "16013": ("2023-07-24", 828),
    "26011": ("2023-10-24", 831), "16014": ("2024-01-24", 833),
    "16015": ("2024-04-24", 836), "26012": ("2024-06-26", 837),
    "26013": ("2024-07-22", 838), "16016": ("2024-10-23", 841),
    "26014": ("2025-01-20", 843), "16017": ("2025-04-22", 846),
    "26015": ("2025-07-22", 848),
}

def connection(path):
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    return db


def project_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig").split("=", 1)[1].strip().removesuffix(";"))


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(BEIJING).strftime("%Y-%m-%d %H:%M:%S")


def read_data(directory, site):
    i18n = project_json(site / "i18n.js")
    roster = project_json(site / "avatars.js")["idx"]
    profiles = json.loads((directory / "student-dates.json").read_text(encoding="utf-8"))
    with closing(connection(directory / "catalog.sqlite3")) as db, closing(connection(directory / "usage.sqlite3")) as usage:
        schedules = [json.loads(r[0]) for r in db.execute("SELECT payload_json FROM v1_yuzu_records WHERE dataset='schedule/jp'")]
        pickup = {}
        for event in sorted(schedules, key=lambda e: e["Start"]):
            if event["Track"] != "pickup" or event["Prediction"] == "yes":continue
            day = datetime.fromisoformat(event["Start"]).astimezone(JST).date().isoformat()
            for sid, flags in re.findall(r"\((\d+)([^()]*)\)", event["Details"]):
                if "rerun" not in flags.split(","):pickup.setdefault(sid, day)
        pickup["10099"] = "2024-07-22"  # Second combat role of the same Armed Hoshino.
        order = {str(r[0]):json.loads(r[1]).get("DefaultOrder", 9999)
                 for r in db.execute("SELECT student_id,payload_json FROM v1_students WHERE language='jp'")}
        students = []
        for student in db.execute("SELECT record_id,payload_json FROM v1_yuzu_records WHERE dataset='students'"):
            sid, raw = student
            if sid == "10143":continue
            raw = json.loads(raw)
            profile = profiles.get(sid, {})
            roster_order = order.get(sid,roster.get(sid,9999))
            release = profile.get("release") or ("2021-02-04" if roster_order < 45 else pickup.get(sid))
            if not release and sid in EVENT_RELEASES:
                release = EVENT_RELEASES[sid][0]
            students.append({"id":int(sid), "name":profile.get("name",i18n["students"].get(sid,raw["Name"])),
                             "en":raw["Name"], "release":release,
                             "order":roster_order,
                             "templateOrder":profile.get("template_order"),
                             "role":profile.get("role"), "avatar":roster.get(sid),
                             "type":{"Permanent":"常驻","Limited":"限定","Event":"活动赠送","Fes":"Fes","Archive":"常驻"}.get(raw["Recruit"],raw["Recruit"])})
        known = [(s["order"],s["release"]) for s in students if s["release"]]
        def release_key(s):
            if s["release"]:
                within_day = s["templateOrder"] if s["templateOrder"] is not None else 10000+s["order"]
                return s["release"],within_day,s["id"]
            after = [(o,d) for o,d in known if o>s["order"]]
            return min(after,default=(99999,"9999-12-31"))[1],s["order"],s["id"]
        students.sort(key=release_key)
        snapshot = {r[0]:json.loads(r[1]) for r in usage.execute("SELECT key,value_json FROM snapshot")}
        battle_rows = [dict(r) for r in usage.execute("SELECT * FROM battle ORDER BY date DESC, armor")]
        bands = defaultdict(list)
        for bid, bracket in usage.execute("SELECT DISTINCT battle_id,bracket FROM usage WHERE sample_size>0"):
            bands[bid].append(bracket)
        check = db.execute("SELECT last_success_utc FROM v1_feed_status WHERE id='yuzu/raids/jp'").fetchone()
        public = [(r[0],SOURCE_ARMOR.get(r[1],r[1] or ""),json.loads(r[2])) for r in db.execute(
            "SELECT season_id,armor,payload_json FROM v1_yuzu_raids WHERE server='jp'")]
    for battle in battle_rows:
        battle["season"] = ("G" if battle["type"]=="GA" else "S") + str(battle["season"]).lstrip("SGER")
        battle["label"] = " ".join(filter(None,(battle["season"], ARMOR.get(battle["armor"]), battle["terrain"], battle["boss"])))
        battle["brackets"] = bands[battle["id"]]
    coverage = {(("E" if b["type"]=="GA" else "R")+b["season"][1:],b["armor"] or "") for b in battle_rows}
    oldest = min(b["date"] for b in battle_rows)
    missing = sorted({season+(f" {ARMOR.get(armor,armor)}" if armor else "") for season,armor,p in public
                      if p.get("Date") and (season,armor) not in coverage
                      and int(p["Date"].replace("-",""))>=oldest})
    latest_by_type = {kind:next(b for b in battle_rows if b["type"]==kind) for kind in ("TA","GA")}
    by_season = {(b["season"],b["armor"] or ""):b["id"] for b in battle_rows}
    rules = []
    for sid, season, armor, count, average in (
        (10129,"S85","",False,False), (10129,"S89","",False,False),
        (10130,"S89","",True,True), (10131,"G31","Light",True,True),
        (20055,"G32","Special",True,True), (10141,"S91","",True,True),
        (10144,"S91","",True,False),
    ):
        battle = by_season.get((season,armor))
        if battle:
            rules.append({"student":sid,"battle":battle,"bracket":"1-100名",
                          "mark":True,"count":count,"average":average})
    return {"students":students, "battles":battle_rows, "snapshot":snapshot,
            "synced":timestamp(check[0]) if check and check[0] else None,
            "snapshotTime":snapshot.get("generatedAt"), "latest":latest_by_type,
            "oldest":oldest,"missing":missing,"rules":rules}


