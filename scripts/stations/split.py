"""
駅のファイル（public/data/stations-YYYY.json。全国 約 9000 駅・約 1.9MB）を、場所ごと（緯度・経度 0.25 度のます）の小さなファイルに分ける
（PERF-02）。アプリは物件のまわりのますだけを読む（lib/roadmap/walk.ts の stationsAround）。前は 1 回目の検索で全国の駅を全部読んでいた。

- 駅は、その駅の点（ホームの点 p・出入口の点 e）が入るますのすべてに入れる（どのますから読んでも、その駅の点のある所なら見つかる）。
- ids は全国のファイルでの並び順。いくつかのますを読んで合わせるとき、この順に並べ直す（距離が同じ駅の順も前と同じにする）。
- 駅の中身は全国のファイルのまま（書き換えない）。年・入口の点の日付・ライセンス（ODbL。OpenStreetMap から作った入口の点を含むので、
  全国のファイルと同じく、ますのファイルの中にも書く）も写す。
- 駅の入っているますの一覧を lib/roadmap/data/station-source.json の cells に書く（一覧に無いますは読まない）。

使い方：python3 scripts/stations/split.py（build.py --install の最後にも呼ぶ）
"""
import json
import math
import os
import shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SOURCE = os.path.join(ROOT, "lib", "roadmap", "data", "station-source.json")
CELL = 0.25


def cell_key(lng: float, lat: float) -> str:
    return f"{math.floor(lat / CELL)}_{math.floor(lng / CELL)}"


def split() -> None:
    meta = json.load(open(SOURCE, encoding="utf-8"))
    path = meta["url"]  # /data/stations-2025.json
    full = json.load(open(os.path.join(ROOT, "public", path.lstrip("/")), encoding="utf-8"))
    out_url = path[: -len(".json")]  # /data/stations-2025
    out_dir = os.path.join(ROOT, "public", out_url.lstrip("/"))
    # 前の年のますのフォルダは消す（全国のファイルと同じく、新しい年だけを置く）
    old = (meta.get("cells") or {}).get("dir")
    if old and old != out_url and os.path.isdir(os.path.join(ROOT, "public", old.lstrip("/"))):
        shutil.rmtree(os.path.join(ROOT, "public", old.lstrip("/")))
    if os.path.isdir(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir)
    cells: dict[str, list[int]] = {}
    for i, s in enumerate(full["stations"]):
        for k in sorted({cell_key(p[0], p[1]) for p in s["p"] + s.get("e", [])}):
            cells.setdefault(k, []).append(i)
    for k, ids in cells.items():
        with open(os.path.join(out_dir, f"{k}.json"), "w", encoding="utf-8") as f:
            head = {k: full[k] for k in ("year", "doorsDate", "license") if k in full}
            json.dump({**head, "stations": [full["stations"][i] for i in ids], "ids": ids}, f, ensure_ascii=False, separators=(",", ":"))
    meta["cells"] = {"dir": out_url, "size": CELL, "keys": sorted(cells)}
    json.dump(meta, open(SOURCE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    open(SOURCE, "a").write("\n")
    print(f"駅のます：{len(cells)}（{out_url}/）")


if __name__ == "__main__":
    split()
