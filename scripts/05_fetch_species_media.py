#!/usr/bin/env python3
"""
Fetch CC-licensed species images & thumbnails from Wikidata (P18 -> Wikimedia Commons)
with GBIF Occurrence Media fallback, and generate an idempotent PostgreSQL seed file:
    netdex/database/04_species_media_seed.sql

Uses Python standard library only (zero external dependencies).
Usage:
    python3 netdex/scripts/05_fetch_species_media.py
    python3 netdex/scripts/05_fetch_species_media.py --limit 50
"""

import argparse
import csv
import html
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Tuple

USER_AGENT = "NatDexBot/1.0 (https://github.com/EmreCanAras/netdex; biodiversity encyclopedia)"
WIKIDATA_API = "https://www.wikidata.org/w/api.php"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
GBIF_OCC_API = "https://api.gbif.org/v1/occurrence/search"


def fetch_json(url: str, timeout: int = 20) -> Optional[dict]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print(f"  [warn] GET failed ({exc}): {url[:110]}")
        return None


def strip_html(raw: Optional[str], max_len: int = 280) -> Optional[str]:
    if not raw:
        return None
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return None
    return text[:max_len]


def sql_str(val: Optional[str]) -> str:
    if val is None:
        return "NULL"
    return "'" + val.replace("'", "''") + "'"


def sql_int(val: Optional[int]) -> str:
    return "NULL" if val is None else str(int(val))


def batch_wikidata_p18(qids: List[str]) -> Dict[str, str]:
    """Return {qid: commons_filename} for Wikidata P18 (image) claims."""
    result: Dict[str, str] = {}
    for i in range(0, len(qids), 50):
        chunk = qids[i : i + 50]
        params = urllib.parse.urlencode(
            {
                "action": "wbgetentities",
                "ids": "|".join(chunk),
                "props": "claims",
                "format": "json",
            }
        )
        data = fetch_json(f"{WIKIDATA_API}?{params}")
        if not data or "entities" not in data:
            continue
        for qid, ent in data["entities"].items():
            p18 = ent.get("claims", {}).get("P18", [])
            for claim in p18:
                val = claim.get("mainsnak", {}).get("datavalue", {}).get("value")
                if isinstance(val, str) and val.strip():
                    result[qid] = val.strip()
                    break
        time.sleep(0.15)
    return result


def batch_commons_imageinfo(filenames: List[str], thumb_width: int = 480) -> Dict[str, dict]:
    """Return {filename: media_metadata} from Wikimedia Commons."""
    result: Dict[str, dict] = {}
    unique_files = list(dict.fromkeys(filenames))
    for i in range(0, len(unique_files), 35):
        chunk = unique_files[i : i + 35]
        titles = "|".join(f"File:{fn}" for fn in chunk)
        params = urllib.parse.urlencode(
            {
                "action": "query",
                "titles": titles,
                "prop": "imageinfo",
                "iiprop": "url|size|extmetadata",
                "iiurlwidth": str(thumb_width),
                "format": "json",
            }
        )
        data = fetch_json(f"{COMMONS_API}?{params}")
        if not data or "query" not in data:
            continue

        # Map normalized titles back to original filenames
        norm_map = {
            n["to"]: n["from"] for n in data["query"].get("normalized", []) if "to" in n and "from" in n
        }
        for page in data["query"].get("pages", {}).values():
            title = page.get("title", "")
            ii_list = page.get("imageinfo", [])
            if not ii_list:
                continue
            ii = ii_list[0]
            img_url = ii.get("url")
            if not img_url or not img_url.startswith("http"):
                continue
            ext = ii.get("extmetadata", {})
            artist = strip_html(ext.get("Artist", {}).get("value"), 280)
            lic = strip_html(ext.get("LicenseShortName", {}).get("value"), 75)
            desc = strip_html(ext.get("ImageDescription", {}).get("value"), 300)

            meta = {
                "image_url": img_url,
                "thumb_url": ii.get("thumburl") or img_url,
                "width_px": ii.get("width"),
                "height_px": ii.get("height"),
                "attribution": artist,
                "license_code": lic,
                "caption": desc,
                "source_url": ii.get("descriptionurl"),
                "source_provider": "WIKIMEDIA",
            }
            orig_title = norm_map.get(title, title)
            clean_key = orig_title[5:] if orig_title.startswith("File:") else orig_title
            result[clean_key] = meta
            if title.startswith("File:"):
                result[title[5:]] = meta
        time.sleep(0.15)
    return result


def fetch_gbif_fallback(usage_key: int) -> Optional[dict]:
    params = urllib.parse.urlencode(
        {"taxonKey": str(usage_key), "mediaType": "StillImage", "limit": "3"}
    )
    data = fetch_json(f"{GBIF_OCC_API}?{params}", timeout=15)
    if not data:
        return None
    for occ in data.get("results", []):
        for m in occ.get("media", []):
            url = m.get("identifier")
            if isinstance(url, str) and url.startswith("http"):
                return {
                    "image_url": url,
                    "thumb_url": url,
                    "width_px": None,
                    "height_px": None,
                    "attribution": strip_html(m.get("creator") or occ.get("recordedBy"), 280),
                    "license_code": strip_html(m.get("license") or occ.get("license"), 75),
                    "caption": strip_html(m.get("title") or m.get("description"), 300),
                    "source_url": m.get("references") or f"https://www.gbif.org/species/{usage_key}",
                    "source_provider": "GBIF",
                }
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch species_media seed SQL from Wikidata/Wikimedia + GBIF.")
    parser.add_argument("--limit", type=int, default=0, help="Limit number of species processed (0 = all)")
    parser.add_argument("--skip-gbif", action="store_true", help="Skip GBIF fallback for species without P18")
    args = parser.parse_args()

    netdex_dir = Path(__file__).resolve().parent.parent
    species_csv = netdex_dir / "processed_data" / "csv" / "animal_species.csv"
    wd_json = netdex_dir / "raw_data" / "wikidata_species.json"
    gbif_json = netdex_dir / "raw_data" / "gbif_species.json"
    out_sql = netdex_dir / "database" / "04_species_media_seed.sql"

    wd_data = json.loads(wd_json.read_text(encoding="utf-8"))
    gbif_data = json.loads(gbif_json.read_text(encoding="utf-8"))

    species_rows: List[Tuple[int, str, str]] = []
    with species_csv.open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            species_rows.append((int(row["species_id"]), row["scientific_name"], row["life_status"]))

    if args.limit > 0:
        species_rows = species_rows[: args.limit]

    print(f"==> Resolving Wikidata P18 images for {len(species_rows)} species...")
    qid_by_species: Dict[int, str] = {}
    for sid, sci, _ in species_rows:
        qid = (wd_data.get(sci) or {}).get("qid")
        if qid:
            qid_by_species[sid] = qid

    p18_map = batch_wikidata_p18(list(dict.fromkeys(qid_by_species.values())))
    print(f"    Found {len(p18_map)} Wikidata P18 filenames.")

    commons_meta = batch_commons_imageinfo(list(p18_map.values()))
    print(f"    Resolved {len(commons_meta)} Wikimedia Commons imageinfo records.")

    records: List[Tuple[int, str, dict]] = []
    gbif_hits = 0
    for sid, sci, life_status in species_rows:
        role = "FOSSIL" if life_status == "EXTINCT" else "PRIMARY"
        qid = qid_by_species.get(sid)
        fname = p18_map.get(qid) if qid else None
        meta = commons_meta.get(fname) if fname else None

        if not meta and not args.skip_gbif:
            usage_key = (gbif_data.get(sci) or {}).get("usageKey")
            if usage_key:
                meta = fetch_gbif_fallback(int(usage_key))
                if meta:
                    gbif_hits += 1
                time.sleep(0.1)

        if meta:
            records.append((sid, role, meta))

    print(f"==> Total species with resolved media: {len(records)} / {len(species_rows)} (GBIF fallback: {gbif_hits})")

    lines = [
        "-- =============================================================================",
        "-- Seed 04: Species Media & Visual Plates (Generated by 05_fetch_species_media.py)",
        "-- =============================================================================",
        "BEGIN;",
        "",
    ]
    for sid, role, m in records:
        lines.append(
            "INSERT INTO species_media "
            "(species_id, image_url, thumb_url, media_role, caption, attribution, license_code, "
            "source_url, source_provider, width_px, height_px, is_primary, display_order) VALUES ("
            f"{sid}, {sql_str(m['image_url'])}, {sql_str(m['thumb_url'])}, {sql_str(role)}, "
            f"{sql_str(m['caption'])}, {sql_str(m['attribution'])}, {sql_str(m['license_code'])}, "
            f"{sql_str(m['source_url'])}, {sql_str(m['source_provider'])}, "
            f"{sql_int(m['width_px'])}, {sql_int(m['height_px'])}, TRUE, 0) "
            "ON CONFLICT (species_id, image_url) DO NOTHING;"
        )
    lines.extend(["", "COMMIT;", ""])

    out_sql.write_text("\n".join(lines), encoding="utf-8")
    print(f"==> Wrote {len(records)} INSERT statements to {out_sql}")


if __name__ == "__main__":
    main()
