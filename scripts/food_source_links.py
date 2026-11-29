"""Apply verified source changes without altering the underlying dining facts."""

import json
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

ROOT = Path(__file__).resolve().parents[1]
OVERRIDES = json.loads((Path(__file__).with_name("food-source-overrides.json")).read_text())


def url_key(url):
    parts = urlsplit(url)
    return ((parts.hostname or "").removeprefix("www."), parts.path.rstrip("/"),
            tuple(sorted(parse_qsl(parts.query, keep_blank_values=True))))


UNAVAILABLE = {url_key(url) for url in OVERRIDES["unavailable"]}
REPLACEMENTS = {url_key(url): replacement for url, replacement in OVERRIDES["replacements"].items()}


def records(payload):
    if isinstance(payload, dict):
        yield payload
        for value in payload.values():
            yield from records(value)
    elif isinstance(payload, list):
        for value in payload:
            yield from records(value)


def apply_source_links(payload):
    rows = list(records(payload))
    metadata = {url_key(row["url"]): row.copy() for row in rows if row.get("url") and row.get("title")}
    for row in rows:
        for field, value in list(row.items()):
            if not isinstance(value, str) or not value.startswith(("https://", "http://")):
                continue
            if field != "url" and not field.endswith("_url"):
                continue
            key = url_key(value)
            if key in REPLACEMENTS:
                if field == "url":
                    allowed = ("url", "title", "publisher", "source_type", "published_at", "retrieved_at")
                    row.update({name: REPLACEMENTS[key][name] for name in allowed if name in row})
                else:
                    row[field] = REPLACEMENTS[key]["url"]
            elif key in UNAVAILABLE:
                row[field] = ""
                if field == "url":
                    row["access_status"] = "unavailable"
                elif field == "source_url":
                    row["source_access_status"] = "unavailable"
                    for name in ("title", "retrieved_at"):
                        if metadata.get(key, {}).get(name):
                            row.setdefault(f"source_{name}", metadata[key][name])
        if row.get("guide_id") == "G011":
            row["evidence_summary"] = "杭州网报道介绍张生记的招牌笋干老鸭煲及其食材和做法。"


if __name__ == "__main__":
    for name in ("data/evidence.json", "data/ranking.json", "public/city-dining.json", "data/breakfast_spots.json"):
        path = ROOT / name
        before = path.read_text()
        data = json.loads(before)
        apply_source_links(data)
        if data != json.loads(before):
            path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
