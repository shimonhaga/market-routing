"""map.pdf (文具女子博2026 会場MAP) から会場データ JSON を抽出する。

使い方:
    uvx --with pymupdf python -I tools/extract_venue.py \
        sources/bungu-joshi-2026/map.pdf tools/venue-overrides.json src/data/venue.json

元資料の PDF は著作物のため git に含めない (ADR 0011)。overrides の sourceSha256 と
照合し、別の版の PDF なら警告する。

- ブース: 塗り色でグループ (A/B/C, D, E, F) を判別し、内部にある ID テキストと名前テキストを紐付ける
- 壁: 太い紫の線 (外周・総合レジ区画など)
- 障害物: 総合レジ区画・落し物・事務局・配布場所
- 手作業の補正は overrides JSON で行う (名前の修正、始点・終点の座標など)
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf

Point = tuple[float, float]

# 塗り色 (RGB 小数 2 桁) → ブースのグループ
BOOTH_FILLS: dict[tuple[float, ...], str] = {
    (0.88, 0.96, 0.99): "D",
    (0.99, 0.93, 0.94): "E",
    (0.91, 0.96, 0.95): "F",
    (0.96, 0.92, 0.96): "ABC",
}
# 塗りなし・紫の細線で描かれた外周ブース (A/B/C)
WALL_BOOTH_STROKE = (0.6, 0.36, 0.6)
WALL_COLOR = (0.6, 0.36, 0.6)
FACILITY_FILL = (1.0, 0.96, 0.84)
ID_PATTERN = re.compile(r"^[A-F]-\d{2}$")


def rgb(t: tuple[float, ...] | None) -> tuple[float, ...]:
    return tuple(round(v, 2) for v in (t or ()))


def r1(v: float) -> float:
    return round(v, 1)


@dataclass
class Shape:
    polygon: list[Point]
    group: str
    texts: list[tuple[float, float, str]] = field(default_factory=list)

    @property
    def bbox(self) -> tuple[float, float, float, float]:
        xs = [p[0] for p in self.polygon]
        ys = [p[1] for p in self.polygon]
        return min(xs), min(ys), max(xs), max(ys)

    @property
    def area(self) -> float:
        x0, y0, x1, y1 = self.bbox
        return (x1 - x0) * (y1 - y0)


def path_polygon(drawing: dict) -> list[Point]:
    """描画パスを多角形の頂点列に変換する (矩形 or 直線のみのパス)。"""
    items = drawing["items"]
    if len(items) == 1 and items[0][0] == "re":
        r = items[0][1]
        return [(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)]
    if all(it[0] == "l" for it in items):
        pts: list[Point] = [(items[0][1].x, items[0][1].y)]
        for it in items:
            pts.append((it[2].x, it[2].y))
        # 閉じた多角形なら終点の重複を除く
        if abs(pts[0][0] - pts[-1][0]) < 0.5 and abs(pts[0][1] - pts[-1][1]) < 0.5:
            pts.pop()
        return pts
    raise ValueError(f"unsupported path items: {[it[0] for it in items]}")


def point_in_polygon(x: float, y: float, poly: list[Point]) -> bool:
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < xi:
                inside = not inside
    return inside


def extract(pdf_path: Path) -> tuple[list[Shape], list[dict], list[list[Point]], list[tuple[float, float, str]]]:
    page = pymupdf.open(pdf_path)[0]
    shapes: list[Shape] = []
    facilities: list[dict] = []
    walls: list[list[Point]] = []

    for d in page.get_drawings():
        fill = rgb(d.get("fill"))
        color = rgb(d.get("color"))
        width = d.get("width") or 0
        kind = d["type"]
        if kind in ("f", "fs") and fill in BOOTH_FILLS:
            try:
                poly = path_polygon(d)
            except ValueError:
                continue
            shapes.append(Shape(poly, BOOTH_FILLS[fill]))
        elif kind == "s" and color == WALL_BOOTH_STROKE and width < 1 and len(d["items"]) == 1 and d["items"][0][0] == "re":
            shapes.append(Shape(path_polygon(d), "ABC"))
        elif kind == "s" and color == WALL_COLOR and width > 1:
            pts = [(d["items"][0][1].x, d["items"][0][1].y)] + [(it[2].x, it[2].y) for it in d["items"]]
            walls.append(pts)
        elif kind == "f" and fill == FACILITY_FILL:
            facilities.append({"polygon": path_polygon(d)})

    texts: list[tuple[float, float, str]] = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            t = "".join(s["text"] for s in line["spans"])
            if not t.strip():
                continue
            x0, y0, x1, y1 = line["bbox"]
            texts.append(((x0 + x1) / 2, (y0 + y1) / 2, t))
    return shapes, facilities, walls, texts


def dedupe_shapes(shapes: list[Shape]) -> list[Shape]:
    """同じ位置に重なった図形 (塗りと線の二重描画など) を 1 つにまとめる。"""
    seen: dict[tuple[float, ...], Shape] = {}
    for s in shapes:
        key = tuple(round(v) for v in s.bbox)
        if key not in seen or len(s.polygon) > len(seen[key].polygon):
            seen[key] = s
    return list(seen.values())


def build(pdf_path: Path, overrides: dict) -> dict:
    shapes, facilities, walls, texts = extract(pdf_path)
    shapes = [s for s in dedupe_shapes(shapes) if s.area >= 1]

    for s in shapes:
        s.texts = [(x, y, t) for x, y, t in texts if point_in_polygon(x, y, s.polygon)]

    def ids_of(s: Shape) -> list[str]:
        return [t.strip() for _, _, t in s.texts if ID_PATTERN.match(t.strip())]

    # ID をちょうど 1 つ含む図形のうち最大のものをブースの外形とする
    # (内側の装飾矩形や、2 ブースをまとめた図形を避ける)
    chosen: dict[str, Shape] = {}
    for s in shapes:
        ids = ids_of(s)
        if len(ids) == 1 and (ids[0] not in chosen or s.area > chosen[ids[0]].area):
            chosen[ids[0]] = s

    manual = {m["id"]: m for m in overrides.get("manualBooths", [])}
    booths = []
    for booth_id, s in chosen.items():
        if booth_id in manual:
            continue
        name_lines = sorted(((y, x, t) for x, y, t in s.texts if not ID_PATTERN.match(t.strip())))
        name = "".join(t for _, _, t in name_lines)
        name = re.sub(r"\s+", " ", name).strip()
        booths.append({
            "id": booth_id,
            "name": name,
            "group": booth_id[0],
            "polygon": [[r1(px), r1(py)] for px, py in s.polygon],
        })
    for m in manual.values():
        booths.append({"id": m["id"], "name": m["name"], "group": m["id"][0], "polygon": m["polygon"]})

    booth_polys = [b["polygon"] for b in booths]
    unlabeled = []
    unmatched_shapes = []
    for s in shapes:
        if s in chosen.values():
            continue
        x0, y0, x1, y1 = s.bbox
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        if any(point_in_polygon(cx, cy, [tuple(p) for p in poly]) for poly in booth_polys):
            continue  # ブース内の装飾
        if ids_of(s):
            unmatched_shapes.append({"bbox": [r1(v) for v in s.bbox], "ids": ids_of(s)})
            continue
        # ID のない区画 (空きスペース等) は通行不可として扱う
        unlabeled.append({
            "label": "",
            "polygon": [[r1(px), r1(py)] for px, py in s.polygon],
            "center": [r1(cx), r1(cy)],
        })

    booths.sort(key=lambda b: (b["id"][0], int(b["id"][2:])))
    ids_seen = [b["id"] for b in booths]
    dupes = sorted({i for i in ids_seen if ids_seen.count(i) > 1})
    if dupes:
        raise SystemExit(f"duplicate booth ids: {dupes}")

    for b in booths:
        if b["id"] in overrides.get("names", {}):
            b["name"] = overrides["names"][b["id"]]

    facility_labels = overrides.get("facilities", {})
    obstacles = []
    for f in facilities:
        poly = f["polygon"]
        cx = sum(p[0] for p in poly) / len(poly)
        cy = sum(p[1] for p in poly) / len(poly)
        label = next((t for x, y, t in texts if point_in_polygon(x, y, poly)), "")
        obstacles.append({
            "label": facility_labels.get(label, label),
            "polygon": [[r1(px), r1(py)] for px, py in poly],
            "center": [r1(cx), r1(cy)],
        })
    obstacles.extend(unlabeled)
    obstacles.extend(overrides.get("extraObstacles", []))

    if unmatched_shapes:
        print(f"[warn] {len(unmatched_shapes)} shapes with multiple ids (need manualBooths):", file=sys.stderr)
        for u in unmatched_shapes:
            print("  ", u, file=sys.stderr)

    all_ids = {t.strip() for _, _, t in texts if ID_PATTERN.match(t.strip())}
    missing = sorted(all_ids - set(ids_seen))
    if missing:
        print(f"[warn] ids in text but not matched to a shape: {missing}", file=sys.stderr)

    return {
        "version": 1,
        "name": overrides["name"],
        "source": overrides["source"],
        "bounds": overrides["bounds"],
        "metersPerUnit": overrides["metersPerUnit"],
        "start": overrides["start"],
        "end": overrides["end"],
        "labels": overrides.get("labels", []),
        "walls": [[[r1(x), r1(y)] for x, y in w] for w in walls],
        "obstacles": obstacles,
        "booths": booths,
    }


def warn_if_different_source(pdf_path: Path, expected: str | None) -> None:
    """overrides が前提とする PDF と同じ版かを sha256 で確認する。"""
    actual = hashlib.sha256(pdf_path.read_bytes()).hexdigest()
    if expected is None:
        print(f"[warn] overrides に sourceSha256 がありません (この PDF: {actual})", file=sys.stderr)
    elif actual != expected:
        print(
            "[warn] PDF が overrides の前提と異なる版です。"
            f"overrides の座標補正を見直してください\n  expected: {expected}\n  actual:   {actual}",
            file=sys.stderr,
        )


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: extract_venue.py <map.pdf> <overrides.json> <out.json>")
    pdf_path, overrides_path, out_path = map(Path, sys.argv[1:])
    if not pdf_path.is_file():
        raise SystemExit(f"PDF が見つかりません: {pdf_path} (元資料は sources/ に置く。ADR 0011)")
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    warn_if_different_source(pdf_path, overrides.get("sourceSha256"))
    venue = build(pdf_path, overrides)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(venue, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {out_path}: {len(venue['booths'])} booths, {len(venue['walls'])} walls, {len(venue['obstacles'])} obstacles")


if __name__ == "__main__":
    main()
