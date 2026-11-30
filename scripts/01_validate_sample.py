#!/usr/bin/env python3
"""
Stage 1: 10-Species Targeted API Validation Script
Validates targeted REST / SPARQL endpoints across:
1. GBIF API (api.gbif.org/v1)
2. Wikidata SPARQL (query.wikidata.org/sparql)
3. GloBI API (api.globalbioticinteractions.org)
4. PBDB API (paleobiodb.org/data1.2)

Saves raw validation responses to raw_data/sample_10_validation.json.
"""

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAW_DIR = Path(__file__).resolve().parent.parent / "raw_data"
RAW_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENT = "NetdexBiodiversityETL/1.0 (Academic DBMS Project; mailto:netdex@example.org)"

SAMPLE_SPECIES = [
    # 7 Extant species
    {"scientific_name": "Panthera leo", "is_extinct": False},
    {"scientific_name": "Canis lupus", "is_extinct": False},
    {"scientific_name": "Aquila chrysaetos", "is_extinct": False},
    {"scientific_name": "Delphinus delphis", "is_extinct": False},
    {"scientific_name": "Apis mellifera", "is_extinct": False},
    {"scientific_name": "Caretta caretta", "is_extinct": False},
    {"scientific_name": "Ursus arctos", "is_extinct": False},
    # 3 Extinct species
    {"scientific_name": "Tyrannosaurus rex", "is_extinct": True},
    {"scientific_name": "Mammuthus primigenius", "is_extinct": True},
    {"scientific_name": "Smilodon fatalis", "is_extinct": True},
]


def fetch_json(url: str, headers: dict = None, timeout: int = 20, retries: int = 3):
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read().decode("utf-8")
                return json.loads(data), resp.status, dict(resp.headers)
        except Exception as exc:
            if attempt == retries:
                return {"error": str(exc)}, getattr(exc, "code", 0), {}
            time.sleep(1.0 * attempt)
    return {"error": "Max retries exceeded"}, 0, {}


def validate_gbif(scientific_name: str) -> dict:
    """Query GBIF species/match, vernacularNames, distributions, and species details."""
    encoded = urllib.parse.quote(scientific_name)
    match_url = f"https://api.gbif.org/v1/species/match?name={encoded}&strict=true"
    match_data, status, _ = fetch_json(match_url)

    usage_key = match_data.get("usageKey")
    result = {
        "status": status,
        "usageKey": usage_key,
        "matchType": match_data.get("matchType"),
        "scientificName": match_data.get("scientificName"),
        "canonicalName": match_data.get("canonicalName"),
        "rank": match_data.get("rank"),
        "hierarchy": {
            "KINGDOM": match_data.get("kingdom"),
            "PHYLUM": match_data.get("phylum"),
            "CLASS": match_data.get("class"),
            "ORDER": match_data.get("order"),
            "FAMILY": match_data.get("family"),
            "GENUS": match_data.get("genus"),
        },
        "vernacular_names_en": [],
        "vernacular_names_tr": [],
        "iucn_red_list_category": None,
        "habitats": [],
        "distributions": [],
    }

    if usage_key:
        # Vernacular names
        v_url = f"https://api.gbif.org/v1/species/{usage_key}/vernacularNames?limit=100"
        v_data, _, _ = fetch_json(v_url)
        for item in v_data.get("results", []):
            lang = (item.get("language") or "").lower()
            vname = item.get("vernacularName")
            if not vname:
                continue
            if lang in ("eng", "en"):
                if vname not in result["vernacular_names_en"]:
                    result["vernacular_names_en"].append(vname)
            elif lang in ("tur", "tr"):
                if vname not in result["vernacular_names_tr"]:
                    result["vernacular_names_tr"].append(vname)

        # IUCN Red List Category
        iucn_url = f"https://api.gbif.org/v1/species/{usage_key}/iucnRedListCategory"
        iucn_data, iucn_status, _ = fetch_json(iucn_url)
        if iucn_status == 200 and isinstance(iucn_data, dict):
            result["iucn_red_list_category"] = iucn_data.get("category")

        # Species profiles (habitat / extinct flag)
        p_url = f"https://api.gbif.org/v1/species/{usage_key}/speciesProfiles?limit=20"
        p_data, _, _ = fetch_json(p_url)
        for prof in p_data.get("results", []):
            hab = prof.get("habitat")
            if hab and hab not in result["habitats"]:
                result["habitats"].append(hab)

        # Distributions (Geographic regions)
        d_url = f"https://api.gbif.org/v1/species/{usage_key}/distributions?limit=30"
        d_data, _, _ = fetch_json(d_url)
        for dist in d_data.get("results", []):
            loc = dist.get("locality") or dist.get("country")
            if loc and loc not in result["distributions"]:
                result["distributions"].append(loc)

    return result


def validate_wikidata_batch(species_list: list) -> dict:
    """Batch query Wikidata SPARQL for QID, Turkish & English labels/descriptions, IUCN status, habitat."""
    values_clause = " ".join(f'"{s["scientific_name"]}"' for s in species_list)
    sparql = f"""
    SELECT ?sciName ?item ?labelEn ?labelTr ?descEn ?descTr ?iucnLabel ?habitatLabel ?timePeriodLabel WHERE {{
      VALUES ?sciName {{ {values_clause} }}
      ?item wdt:P225 ?sciName .
      OPTIONAL {{ ?item rdfs:label ?labelEn FILTER(LANG(?labelEn) = "en") }}
      OPTIONAL {{ ?item rdfs:label ?labelTr FILTER(LANG(?labelTr) = "tr") }}
      OPTIONAL {{ ?item schema:description ?descEn FILTER(LANG(?descEn) = "en") }}
      OPTIONAL {{ ?item schema:description ?descTr FILTER(LANG(?descTr) = "tr") }}
      OPTIONAL {{
        ?item wdt:P141 ?iucn .
        ?iucn rdfs:label ?iucnLabel FILTER(LANG(?iucnLabel) = "en")
      }}
      OPTIONAL {{
        ?item wdt:P2974 ?habitat .
        ?habitat rdfs:label ?habitatLabel FILTER(LANG(?habitatLabel) = "en")
      }}
      OPTIONAL {{
        ?item wdt:P2348 ?timePeriod .
        ?timePeriod rdfs:label ?timePeriodLabel FILTER(LANG(?timePeriodLabel) = "en")
      }}
    }}
    """
    url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(sparql)
    data, status, _ = fetch_json(url, headers={"Accept": "application/sparql-results+json"})

    by_species = {s["scientific_name"]: {
        "status": status,
        "qid": None,
        "label_en": None,
        "label_tr": None,
        "desc_en": None,
        "desc_tr": None,
        "iucn_status": None,
        "habitats": [],
        "time_periods": [],
    } for s in species_list}

    if status == 200 and "results" in data:
        for row in data["results"].get("bindings", []):
            sci = row.get("sciName", {}).get("value")
            if sci not in by_species:
                continue
            entry = by_species[sci]
            entry["qid"] = row.get("item", {}).get("value", "").split("/")[-1]
            if row.get("labelEn"):
                entry["label_en"] = row["labelEn"]["value"]
            if row.get("labelTr"):
                entry["label_tr"] = row["labelTr"]["value"]
            if row.get("descEn"):
                entry["desc_en"] = row["descEn"]["value"]
            if row.get("descTr"):
                entry["desc_tr"] = row["descTr"]["value"]
            if row.get("iucnLabel"):
                entry["iucn_status"] = row["iucnLabel"]["value"]
            if row.get("habitatLabel"):
                h = row["habitatLabel"]["value"]
                if h not in entry["habitats"]:
                    entry["habitats"].append(h)
            if row.get("timePeriodLabel"):
                tp = row["timePeriodLabel"]["value"]
                if tp not in entry["time_periods"]:
                    entry["time_periods"].append(tp)

    return by_species


def validate_globi(scientific_name: str) -> dict:
    """Query GloBI API for ecological interactions involving the species."""
    encoded = urllib.parse.quote(scientific_name)
    # Query interactions where species is source (eats, preysOn, etc.) or target (eatenBy, preyedUponBy, etc.)
    url = (
        f"https://api.globalbioticinteractions.org/interaction?"
        f"sourceTaxon={encoded}&"
        f"field=source_taxon_name&field=interaction_type&field=target_taxon_name&field=study_citation&"
        f"limit=50"
    )
    data, status, _ = fetch_json(url)
    interactions = []
    if status == 200 and isinstance(data, dict):
        columns = data.get("columns", [])
        rows = data.get("data", [])
        for r in rows:
            rec = dict(zip(columns, r))
            src = rec.get("source_taxon_name")
            tgt = rec.get("target_taxon_name")
            itype = rec.get("interaction_type")
            if src and tgt and itype and src != tgt:
                interactions.append({
                    "source": src,
                    "interaction_type": itype,
                    "target": tgt,
                    "citation": rec.get("study_citation"),
                })

    return {
        "status": status,
        "interaction_count": len(interactions),
        "sample_interactions": interactions[:10],
    }


def validate_pbdb(scientific_name: str) -> dict:
    """Query Paleobiology Database (PBDB) for taxon info and fossil occurrences."""
    encoded = urllib.parse.quote(scientific_name)
    taxon_url = f"https://paleobiodb.org/data1.2/taxa/list.json?name={encoded}&show=attr,app,ecospace"
    t_data, t_status, _ = fetch_json(taxon_url)

    occs_url = f"https://paleobiodb.org/data1.2/occs/list.json?base_name={encoded}&show=loc,time,env,ref&limit=20"
    o_data, o_status, _ = fetch_json(occs_url)

    taxa_records = t_data.get("records", []) if isinstance(t_data, dict) else []
    occ_records = o_data.get("records", []) if isinstance(o_data, dict) else []

    intervals = []
    regions = []
    environments = []
    references = []

    for rec in taxa_records:
        tei = rec.get("tei")  # early interval
        tli = rec.get("tli")  # late interval
        fea = rec.get("fea")  # first appearance Ma
        fla = rec.get("fla")  # last appearance Ma
        if tei:
            intervals.append({"name": tei, "early_ma": fea, "late_ma": fla})
        jev = rec.get("jev")
        if jev and jev not in environments:
            environments.append(jev)

    for occ in occ_records:
        oei = occ.get("oei")
        eag = occ.get("eag")
        lag = occ.get("lag")
        if oei and not any(i["name"] == oei for i in intervals):
            intervals.append({"name": oei, "early_ma": eag, "late_ma": lag})
        cc = occ.get("cc") or occ.get("stn")
        if cc and cc not in regions:
            regions.append(cc)
        env = occ.get("env")
        if env and env not in environments:
            environments.append(env)
        ref = occ.get("ref")
        if ref and ref not in references:
            references.append(ref)

    return {
        "taxon_status": t_status,
        "occ_status": o_status,
        "taxa_found": len(taxa_records),
        "occurrences_found": len(occ_records),
        "intervals": intervals[:5],
        "regions": regions[:10],
        "environments": environments[:5],
        "references": references[:5],
    }


def main():
    print("=== STAGE 1: 10-SPECIES API VALIDATION ===")
    wikidata_results = validate_wikidata_batch(SAMPLE_SPECIES)

    full_report = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "species_count": len(SAMPLE_SPECIES),
        "results": {},
    }

    for item in SAMPLE_SPECIES:
        sci_name = item["scientific_name"]
        is_extinct = item["is_extinct"]
        print(f"Validating: {sci_name} (extinct={is_extinct})...")

        gbif_res = validate_gbif(sci_name)
        time.sleep(0.2)
        globi_res = validate_globi(sci_name)
        time.sleep(0.2)
        pbdb_res = validate_pbdb(sci_name)
        time.sleep(0.2)

        full_report["results"][sci_name] = {
            "is_extinct": is_extinct,
            "gbif": gbif_res,
            "wikidata": wikidata_results.get(sci_name, {}),
            "globi": globi_res,
            "pbdb": pbdb_res,
        }

    out_path = RAW_DIR / "sample_10_validation.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(full_report, f, indent=2, ensure_ascii=False)

    print(f"\nSaved validation output to {out_path}")

    # Print summary metrics
    tr_count = 0
    en_count = 0
    globi_count = 0
    pbdb_extinct_count = 0
    fact_count = 0

    for sci_name, res in full_report["results"].items():
        wd = res["wikidata"]
        gb = res["gbif"]
        gl = res["globi"]
        pb = res["pbdb"]

        has_tr = bool((wd.get("label_tr") and wd.get("label_tr").lower() != sci_name.lower()) or gb.get("vernacular_names_tr"))
        has_en = bool((wd.get("label_en") and wd.get("label_en").lower() != sci_name.lower()) or gb.get("vernacular_names_en"))
        has_fact = bool(wd.get("desc_en") or wd.get("desc_tr"))
        has_globi = gl.get("interaction_count", 0) > 0

        if has_tr:
            tr_count += 1
        if has_en:
            en_count += 1
        if has_fact:
            fact_count += 1
        if has_globi:
            globi_count += 1
        if res["is_extinct"] and pb.get("occurrences_found", 0) > 0:
            pbdb_extinct_count += 1

        print(
            f"  - {sci_name:24s} | GBIF key={str(gb.get('usageKey')):10s} | "
            f"TR={str(has_tr):5s} (WD='{wd.get('label_tr')}') | "
            f"EN={str(has_en):5s} | GloBI={gl.get('interaction_count'):3d} | "
            f"PBDB occs={pb.get('occurrences_found'):2d}"
        )

    print("\n--- SUMMARY ---")
    print(f"Turkish Common Name Fill Rate: {tr_count}/10 ({tr_count*10}%)")
    print(f"English Common Name Fill Rate: {en_count}/10 ({en_count*10}%)")
    print(f"Wikidata Fact/Description Rate: {fact_count}/10 ({fact_count*10}%)")
    print(f"GloBI Ecological Interaction Rate: {globi_count}/10 ({globi_count*10}%)")
    print(f"PBDB Extinct Species Coverage: {pbdb_extinct_count}/3 ({pbdb_extinct_count/3*100:.1f}%)")


if __name__ == "__main__":
    main()
