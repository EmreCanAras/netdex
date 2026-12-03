#!/usr/bin/env python3
"""
Stage 1: 10-Species Targeted Multi-Source API Validation Script (scripts/01_validate_sample.py)
Validates the complete recommended Animalia-only dataset stack before full extraction:
1. Catalogue of Life Extended Release (COL XR via ChecklistBank API)
2. Wikidata SPARQL (multilingual names + cross-DB taxon IDs)
3. IUCN Red List (IUCN v4 API if IUCN_API_TOKEN is set, backed by GBIF IUCN Red List Checklist)
4. Paleobiology Database (PBDB v1.2 full parent lineage + occurrences)
5. GloBI API (with target_taxon_path strict Animalia gatekeeper)
6. Mangal API v2 (food-web nodes, interaction methods & BibTeX citations)

Saves validation report to raw_data/sample_10_validation.json.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from etl_common import (
     extract_clean_binomial,
    is_animalia_classification,
    is_animalia_taxon_path,
    map_interaction_predicate,
    normalize_lang_code,
    normalize_lineage_ranks,
)

RAW_DIR = Path(__file__).resolve().parent.parent / "raw_data"
RAW_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENT = "NetdexBiodiversityETL/3.0 (Academic DBMS Project; mailto:netdex@example.org)"

SAMPLE_SPECIES = [
    # 7 Extant Animalia species
    {"scientific_name": "Panthera leo", "is_extinct": False},
    {"scientific_name": "Canis lupus", "is_extinct": False},
    {"scientific_name": "Aquila chrysaetos", "is_extinct": False},
    {"scientific_name": "Delphinus delphis", "is_extinct": False},
    {"scientific_name": "Apis mellifera", "is_extinct": False},
    {"scientific_name": "Caretta caretta", "is_extinct": False},
    {"scientific_name": "Panthera uncia", "is_extinct": False},
    # 3 Extinct Prehistoric Animalia species
    {"scientific_name": "Tyrannosaurus rex", "is_extinct": True},
    {"scientific_name": "Mammuthus primigenius", "is_extinct": True},
    {"scientific_name": "Smilodon fatalis", "is_extinct": True},
]


def fetch_json(url: str, headers: dict | None = None, timeout: int = 20, retries: int = 3):
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read().decode("utf-8")
                return json.loads(data), resp.status
        except Exception as exc:
            if attempt == retries:
                return {"error": str(exc)}, getattr(exc, "code", 0)
            time.sleep(0.8 * attempt)
    return {"error": "Max retries exceeded"}, 0


def discover_col_xr_dataset_key() -> str:
    """Discover the latest Catalogue of Life Extended Release (COL XR) dataset key on ChecklistBank."""
    data, status = fetch_json("https://api.checklistbank.org/dataset?q=Extended%20Release&limit=8")
    if status == 200 and isinstance(data, dict):
        for item in data.get("result", []):
            alias = item.get("alias") or ""
            if "COL" in alias and "XR" in alias and item.get("key"):
                return str(item["key"])
    return "3LR"


def validate_col_xr(sci_name: str, dataset_key: str) -> dict:
    encoded = urllib.parse.quote(sci_name)
    search_url = (
        f"https://api.checklistbank.org/dataset/{dataset_key}/nameusage/search"
        f"?q={encoded}&content=SCIENTIFIC_NAME&type=EXACT&limit=5"
    )
    data, status = fetch_json(search_url)
    results = data.get("result", []) if isinstance(data, dict) else []

    chosen = None
    for cand in results:
        cls = cand.get("classification", [])
        st = (cand.get("usage", {}).get("status") or "").lower()
        if is_animalia_classification(cls) and ("accepted" in st or not chosen):
            chosen = cand
            if st == "accepted":
                break

    if not chosen:
        return {"status": status, "matched": False}

    usage = chosen.get("usage", {})
    uid = usage.get("id")
    cls = chosen.get("classification", [])
    normalized_ranks = normalize_lineage_ranks(cls, fallback_genus=sci_name.split()[0])

    vernaculars = {}
    synonyms = []
    distributions = []

    if uid:
        info, info_st = fetch_json(f"https://api.checklistbank.org/dataset/{dataset_key}/taxon/{uid}/info")
        if info_st == 200 and isinstance(info, dict):
            for v in info.get("vernacularNames", []):
                lang = normalize_lang_code(v.get("language"))
                vname = (v.get("name") or "").strip()
                if lang and vname:
                    vernaculars.setdefault(lang, [])
                    if vname not in vernaculars[lang]:
                        vernaculars[lang].append(vname)

            syn_obj = info.get("synonyms") or {}
            if isinstance(syn_obj, dict):
                for syn_key in ("homotypic", "heterotypic"):
                    for s_item in syn_obj.get(syn_key) or []:
                        if isinstance(s_item, dict):
                            sname = s_item.get("name", {}).get("scientificName")
                            b = extract_clean_binomial(sname)
                            if b and b not in synonyms:
                                synonyms.append(b)

            for d in info.get("distributions") or []:
                area = (d.get("area") or {}).get("name")
                if area and area not in distributions:
                    distributions.append(area)

    return {
        "status": status,
        "matched": True,
        "col_id": uid,
        "usage_status": usage.get("status"),
        "normalized_ranks": normalized_ranks,
        "synonyms": synonyms[:10],
        "vernaculars": vernaculars,
        "distributions": distributions[:10],
    }


def validate_iucn_and_gbif(sci_name: str, is_extinct: bool) -> dict:
    encoded = urllib.parse.quote(sci_name)
    match_data, status = fetch_json(f"https://api.gbif.org/v1/species/match?name={encoded}&kingdom=Animalia")
    usage_key = match_data.get("speciesKey") or match_data.get("usageKey") if isinstance(match_data, dict) else None

    iucn_cat = "EXTINCT" if is_extinct else None
    iucn_taxon_id = None
    iucn_citation = None

    token = os.environ.get("IUCN_API_TOKEN", "").strip()
    if token and not is_extinct:
        parts = sci_name.split()
        v4_url = (
            f"https://api.iucnredlist.org/api/v4/taxa/scientific_name"
            f"?genus_name={urllib.parse.quote(parts[0])}&species_name={urllib.parse.quote(parts[1])}"
        )
        v4_data, v4_st = fetch_json(v4_url, headers={"Authorization": f"Bearer {token}"})
        if v4_st == 200 and isinstance(v4_data, dict):
            taxon_obj = v4_data.get("taxon") or {}
            iucn_taxon_id = str(taxon_obj.get("sis_id") or "")
            assessments = v4_data.get("assessments") or []
            if assessments:
                iucn_cat = assessments[0].get("red_list_category_code")

    if usage_key and not is_extinct:
        iucn_data, iucn_st = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/iucnRedListCategory")
        if iucn_st == 200 and isinstance(iucn_data, dict):
            iucn_cat = iucn_cat or iucn_data.get("category")
            iucn_taxon_id = iucn_taxon_id or iucn_data.get("iucnTaxonID")
            iucn_ukey = iucn_data.get("usageKey")
            if iucn_ukey:
                d_data, d_st = fetch_json(f"https://api.gbif.org/v1/species/{iucn_ukey}/distributions?limit=5")
                if d_st == 200 and isinstance(d_data, dict):
                    for d in d_data.get("results", []):
                        if d.get("source"):
                            iucn_citation = d["source"]
                            break

    return {
        "status": status,
        "gbif_usage_key": usage_key,
        "iucn_category": iucn_cat,
        "iucn_taxon_id": iucn_taxon_id,
        "iucn_citation": iucn_citation,
    }


def validate_wikidata_batch(species_list: list) -> dict:
    values_clause = " ".join(f'"{s["scientific_name"]}"' for s in species_list)
    sparql = f"""
    SELECT ?sciName ?item ?colId ?gbifId ?iucnId ?pbdbId ?labelEn ?labelTr ?descEn ?iucnLabel ?habitatLabel WHERE {{
      VALUES ?sciName {{ {values_clause} }}
      ?item wdt:P225 ?sciName .
      OPTIONAL {{ ?item wdt:P10585 ?colId }}
      OPTIONAL {{ ?item wdt:P846 ?gbifId }}
      OPTIONAL {{ ?item wdt:P627 ?iucnId }}
      OPTIONAL {{ ?item wdt:P842 ?pbdbId }}
      OPTIONAL {{ ?item rdfs:label ?labelEn FILTER(LANG(?labelEn) = "en") }}
      OPTIONAL {{ ?item rdfs:label ?labelTr FILTER(LANG(?labelTr) = "tr") }}
      OPTIONAL {{ ?item schema:description ?descEn FILTER(LANG(?descEn) = "en") }}
      OPTIONAL {{ ?item wdt:P141 ?iucn . ?iucn rdfs:label ?iucnLabel FILTER(LANG(?iucnLabel) = "en") }}
      OPTIONAL {{ ?item wdt:P2974 ?hab . ?hab rdfs:label ?habitatLabel FILTER(LANG(?habitatLabel) = "en") }}
    }}
    """
    url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(sparql)
    data, status = fetch_json(url, headers={"Accept": "application/sparql-results+json"}, timeout=30)

    out = {
        s["scientific_name"]: {
            "status": status,
            "qid": None,
            "crosswalk_ids": {},
            "label_en": None,
            "label_tr": None,
            "desc_en": None,
            "iucn_status": None,
            "habitats": [],
        }
        for s in species_list
    }
    if status == 200 and isinstance(data, dict):
        for row in data.get("results", {}).get("bindings", []):
            sci = row.get("sciName", {}).get("value")
            if sci not in out:
                continue
            e = out[sci]
            if row.get("item") and not e["qid"]:
                e["qid"] = row["item"]["value"].split("/")[-1]
            for key, prop in (("col", "colId"), ("gbif", "gbifId"), ("iucn", "iucnId"), ("pbdb", "pbdbId")):
                if row.get(prop):
                    e["crosswalk_ids"][key] = row[prop]["value"]
            if row.get("labelEn") and not e["label_en"]:
                e["label_en"] = row["labelEn"]["value"]
            if row.get("labelTr") and not e["label_tr"]:
                e["label_tr"] = row["labelTr"]["value"]
            if row.get("descEn") and not e["desc_en"]:
                e["desc_en"] = row["descEn"]["value"]
            if row.get("iucnLabel") and not e["iucn_status"]:
                e["iucn_status"] = row["iucnLabel"]["value"]
            if row.get("habitatLabel"):
                h = row["habitatLabel"]["value"]
                if h not in e["habitats"]:
                    e["habitats"].append(h)
    return out


def validate_globi_animalia(sci_name: str) -> dict:
    encoded = urllib.parse.quote(sci_name)
    url = (
        f"https://api.globalbioticinteractions.org/interaction?"
        f"sourceTaxon={encoded}&targetTaxon=Animalia&"
        f"field=source_taxon_name&field=source_taxon_path&field=interaction_type&"
        f"field=target_taxon_name&field=target_taxon_path&field=study_citation&limit=100"
    )
    data, status = fetch_json(url)
    accepted = []
    rejected_non_animal = 0
    if status == 200 and isinstance(data, dict):
        cols = data.get("columns", [])
        for r in data.get("data", []):
            rec = dict(zip(cols, r))
            tgt_path = rec.get("target_taxon_path")
            if is_animalia_taxon_path(tgt_path) is False:
                rejected_non_animal += 1
                continue
            if is_animalia_taxon_path(tgt_path) is not True:
                continue
            tgt_binom = extract_clean_binomial(rec.get("target_taxon_name"))
            if not tgt_binom or tgt_binom == sci_name:
                continue
            mapped = map_interaction_predicate(rec.get("interaction_type"), sci_name, tgt_binom)
            if not mapped:
                continue
            accepted.append({
                "source": sci_name,
                "relationship_type": mapped[0],
                "target": tgt_binom,
                "citation": rec.get("study_citation"),
            })
    return {
        "status": status,
        "animalia_interactions": len(accepted),
        "rejected_non_animal_targets": rejected_non_animal,
        "sample": accepted[:6],
    }


def validate_mangal(sci_name: str) -> dict:
    encoded = urllib.parse.quote(sci_name)
    tax_data, st = fetch_json(f"https://mangal.io/api/v2/taxonomy?name={encoded}")
    if st != 200 or not isinstance(tax_data, list) or not tax_data:
        return {"status": st, "matched": False, "interactions": 0}
    tid = tax_data[0]["id"]
    nodes, _ = fetch_json(f"https://mangal.io/api/v2/node?taxonomy_id={tid}")
    if not isinstance(nodes, list) or not nodes:
        return {"status": st, "matched": True, "taxonomy_id": tid, "interactions": 0}
    nid = nodes[0]["id"]
    inters, _ = fetch_json(f"https://mangal.io/api/v2/interaction?node_from={nid}")
    count = len(inters) if isinstance(inters, list) else 0
    methods = list({i.get("method") for i in (inters or []) if isinstance(i, dict) and i.get("method")})
    return {"status": st, "matched": True, "taxonomy_id": tid, "interactions": count, "methods": methods}


def validate_pbdb(sci_name: str) -> dict:
    encoded = urllib.parse.quote(sci_name)
    p_data, p_st = fetch_json(f"https://paleobiodb.org/data1.2/taxa/list.json?name={encoded}&rel=all_parents&show=attr")
    o_data, o_st = fetch_json(f"https://paleobiodb.org/data1.2/occs/list.json?base_name={encoded}&show=loc,time,env,ref&limit=15")

    p_recs = p_data.get("records", []) if isinstance(p_data, dict) else []
    o_recs = o_data.get("records", []) if isinstance(o_data, dict) else []

    raw_lineage = [{"rank": r.get("rnk", ""), "name": r.get("nam", "")} for r in p_recs]
    norm_ranks = normalize_lineage_ranks(raw_lineage, fallback_genus=sci_name.split()[0]) if p_recs else []

    return {
        "taxon_status": p_st,
        "occ_status": o_st,
        "normalized_pbdb_ranks": norm_ranks,
        "occurrences_found": len(o_recs),
    }


def main():
    print("=== STAGE 1: 10-SPECIES MULTI-SOURCE STACK VALIDATION (ANIMALIA ONLY) ===")
    col_key = discover_col_xr_dataset_key()
    print(f"Discovered Catalogue of Life XR dataset key: {col_key}")

    wd_map = validate_wikidata_batch(SAMPLE_SPECIES)
    report = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "col_xr_dataset_key": col_key,
        "species_count": len(SAMPLE_SPECIES),
        "results": {},
    }

    for sp in SAMPLE_SPECIES:
        sci = sp["scientific_name"]
        ext = sp["is_extinct"]
        col_res = validate_col_xr(sci, col_key)
        iucn_res = validate_iucn_and_gbif(sci, ext)
        globi_res = validate_globi_animalia(sci)
        mangal_res = validate_mangal(sci)
        pbdb_res = validate_pbdb(sci)

        report["results"][sci] = {
            "is_extinct": ext,
            "col_xr": col_res,
            "wikidata": wd_map.get(sci, {}),
            "iucn_gbif": iucn_res,
            "globi": globi_res,
            "mangal": mangal_res,
            "pbdb": pbdb_res,
        }

        print(
            f"  - {sci:22s} | COL_XR={str(col_res['matched']):5s} (ranks={len(col_res.get('normalized_ranks', []))}, syns={len(col_res.get('synonyms', []))}) "
            f"| IUCN={str(iucn_res['iucn_category']):12s} | GloBI_Anim={globi_res['animalia_interactions']:2d} (dropped_plant/non_anim={globi_res['rejected_non_animal_targets']:2d}) "
            f"| Mangal={mangal_res['interactions']:2d} | PBDB_occs={pbdb_res['occurrences_found']:2d}"
        )

    out_path = RAW_DIR / "sample_10_validation.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
    print(f"\nSaved Stage 1 validation report to {out_path}")


if __name__ == "__main__":
    main()
