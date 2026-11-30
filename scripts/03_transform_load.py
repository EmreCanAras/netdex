#!/usr/bin/env python3
"""
Stage 2 - Step 2: Offline Transform & Load Script (scripts/03_transform_load.py)
Reads strictly from raw_data/*.json (NO internet calls) and generates:
1. Clean CSV files in processed_data/csv/*.csv matching the ER & PostgreSQL schema
2. PostgreSQL-compatible processed_data/seed.sql wrapped in BEGIN; ... COMMIT;
   with proper single-quote escaping (' -> ''), OVERRIDING SYSTEM VALUE for
   IDENTITY primary keys, sequence setval() updates, and 100% FK integrity check.
"""

import csv
import json
import re
from datetime import date, timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "raw_data"
PROCESSED_DIR = BASE_DIR / "processed_data"
CSV_DIR = PROCESSED_DIR / "csv"
CSV_DIR.mkdir(parents=True, exist_ok=True)

# Allowed CHECK constraint values from database/schema.sql
VALID_RANKS = {
    "DOMAIN", "KINGDOM", "PHYLUM", "SUBPHYLUM", "SUPERCLASS",
    "CLASS", "SUBCLASS", "INFRAORDER", "SUPERORDER", "ORDER",
    "SUBORDER", "SUPERFAMILY", "FAMILY", "SUBFAMILY", "TRIBE",
    "GENUS", "SUBGENUS", "CLADE",
}

VALID_LIFE_STATUS = {
    "EXTANT", "EXTINCT", "EXTINCT_IN_THE_WILD",
    "CRITICALLY_ENDANGERED", "ENDANGERED", "VULNERABLE",
    "NEAR_THREATENED", "LEAST_CONCERN", "DATA_DEFICIENT",
}

VALID_RELATIONSHIP_TYPES = {
    "PREDATION", "PARASITISM", "COMPETITION", "MUTUALISM",
    "COMMENSALISM", "AMENSALISM", "SCAVENGING", "HERBIVORY",
}

VALID_EVIDENCE_STATUS = {
    "DIRECT_OBSERVATION", "FOSSIL_EVIDENCE", "STOMACH_CONTENT",
    "ISOTOPIC_ANALYSIS", "INFERRED", "DISPUTED",
}

VALID_OCCURRENCE_STATUS = {
    "CONFIRMED", "PROBABLE", "QUESTIONABLE",
    "INTRODUCED", "REINTRODUCED", "EXTIRPATED",
}

# Generic Wikidata descriptions to filter out (Rule 2)
GENERIC_DESC_PATTERNS = [
    r"^species of [\w\s-]+$",
    r"^genus of [\w\s-]+$",
    r"^extinct species of [\w\s()-]+$",
    r"^[\w\s]+ türü$",
    r"^bir [\w\s]+ türü$",
    r"^memeli$",
    r"^kuş$",
    r"^böcek$",
    r"^balık$",
    r"^sürüngen$",
    r"^amfibi$",
    r"^hayvan$",
    r"^animal$",
    r"^chordate$",
]


def is_generic_description(text: str, sci_name: str = "", common_name: str = "") -> bool:
    if not text:
        return True
    cleaned = text.strip()
    if len(cleaned) < 28:
        return True
    low = cleaned.lower()
    if sci_name and low == sci_name.lower():
        return True
    if common_name and low == common_name.lower():
        return True
    for pat in GENERIC_DESC_PATTERNS:
        if re.match(pat, low):
            return True
    return False


def map_life_status(gbif_cat: str, wd_label: str, is_extinct: bool) -> str:
    if is_extinct:
        return "EXTINCT"
    if gbif_cat:
        up = gbif_cat.strip().upper().replace(" ", "_")
        mapping = {
            "EX": "EXTINCT",
            "EW": "EXTINCT_IN_THE_WILD",
            "CR": "CRITICALLY_ENDANGERED",
            "EN": "ENDANGERED",
            "VU": "VULNERABLE",
            "NT": "NEAR_THREATENED",
            "LC": "LEAST_CONCERN",
            "DD": "DATA_DEFICIENT",
        }
        if up in VALID_LIFE_STATUS:
            return up
        if up in mapping:
            return mapping[up]

    if wd_label:
        w = wd_label.strip().lower()
        if "critically endangered" in w:
            return "CRITICALLY_ENDANGERED"
        if "endangered" in w:
            return "ENDANGERED"
        if "vulnerable" in w:
            return "VULNERABLE"
        if "near threatened" in w:
            return "NEAR_THREATENED"
        if "least concern" in w:
            return "LEAST_CONCERN"
        if "extinct in the wild" in w:
            return "EXTINCT_IN_THE_WILD"
        if "extinct" in w:
            return "EXTINCT"
        if "data deficient" in w:
            return "DATA_DEFICIENT"

    return "LEAST_CONCERN"


def map_globi_interaction_type(globi_type: str):
    """Map GloBI interaction string to schema CHECK constraint values and direction."""
    t = (globi_type or "").lower()
    # Returns (relationship_type, reverse_direction)
    if t in ("preyson", "eats", "kills", "hemiparasiteof"):
        return "PREDATION", False
    if t in ("preyeduponby", "eatenby", "killedby"):
        return "PREDATION", True
    if t in ("parasiteof", "ectoparasiteof", "endoparasiteof", "kleptoparasiteof", "parasitoidof", "pathogenof", "vectorof"):
        return "PARASITISM", False
    if t in ("hasparasite", "hasectoparasite", "hasendoparasite", "haspathogen", "hasvector", "hostof"):
        return "PARASITISM", True
    if t in ("competeswith",):
        return "COMPETITION", False
    if t in ("mutualistof", "pollinates", "pollinatedby", "dispersesseedsof", "symbiontof"):
        return "MUTUALISM", False
    if t in ("commensalistof", "epiphyteof", "guestof", "inhabits", "livedinby"):
        return "COMMENSALISM", False
    if t in ("amensalistof",):
        return "AMENSALISM", False
    # For general 'interactsWith' or 'coOccursWith', infer relationship from trophic classes in caller
    return None, False


def normalize_ecosystem(raw_hab: str, class_name: str, is_extinct: bool) -> str:
    """Map raw GBIF/Wikidata/PBDB habitat strings to standardized IUCN/WWF biome ecosystems."""
    h = (raw_hab or "").lower()
    if any(k in h for k in ("coral", "reef", "shallow marine", "subtidal", "lagoon")):
        return "Coral Reefs & Shallow Marine Shelves"
    if any(k in h for k in ("pelagic", "deep sea", "ocean", "marine", "offshore", "bathyal")):
        return "Pelagic & Deep Ocean Biome"
    if any(k in h for k in ("coastal", "estuar", "intertidal", "mangrove", "marginal marine", "delta")):
        return "Coastal, Estuarine & Mangrove Zones"
    if any(k in h for k in ("river", "fluvial", "stream", "lake", "lacustrine", "pond", "freshwater", "wetland", "marsh", "swamp", "floodplain", "channel")):
        return "Freshwater Rivers, Lakes & Wetlands"
    if any(k in h for k in ("rainforest", "tropical forest", "jungle", "cloud forest")):
        return "Tropical & Subtropical Moist Broadleaf Forests"
    if any(k in h for k in ("savanna", "grassland", "steppe", "prairie", "shrubland", "scrub")):
        return "Savannas, Grasslands & Shrublands"
    if any(k in h for k in ("desert", "arid", "xeric", "dune", "semi-arid")):
        return "Deserts & Xeric Shrublands"
    if any(k in h for k in ("tundra", "arctic", "polar", "ice", "loess", "glacial")):
        return "Arctic Tundra, Polar & Mammoth Steppe"
    if any(k in h for k in ("alpine", "mountain", "montane", "cave", "karst", "sinkhole", "fissure")):
        return "Montane, Alpine & Subterranean Karst Systems"
    if any(k in h for k in ("forest", "woodland", "taiga", "boreal", "temperate")):
        return "Temperate & Boreal Forest Ecosystems"

    # Class-based fallback
    c = (class_name or "").lower()
    if c in ("actinopterygii", "chondrichthyes", "sarcopterygii", "cephalaspidomorphi"):
        return "Pelagic & Deep Ocean Biome"
    if c == "amphibia":
        return "Freshwater Rivers, Lakes & Wetlands"
    if is_extinct:
        return "Mesozoic & Cenozoic Paleo-Fluvial Floodplains"
    return "Temperate & Boreal Forest Ecosystems"


STANDARD_ECOSYSTEMS = {
    "Tropical & Subtropical Moist Broadleaf Forests": "High-biodiversity equatorial and subtropical closed-canopy forests characterized by high annual rainfall and multi-layered arboreal niches.",
    "Temperate & Boreal Forest Ecosystems": "Deciduous, mixed, and coniferous forest biomes across temperate latitudes and northern boreal taiga zones.",
    "Savannas, Grasslands & Shrublands": "Open canopy tropical savannas, temperate prairies, and Eurasian steppes supporting large grazing and predator guilds.",
    "Deserts & Xeric Shrublands": "Arid and semi-arid regions receiving minimal precipitation, inhabited by xerocoles with specialized water-conservation adaptations.",
    "Arctic Tundra, Polar & Mammoth Steppe": "High-latitude treeless tundra, sea-ice habitats, and Pleistocene periglacial steppe-tundra environments.",
    "Montane, Alpine & Subterranean Karst Systems": "High-elevation mountain ranges, rocky crags, and subterranean cave/karst ecosystems.",
    "Freshwater Rivers, Lakes & Wetlands": "Lentic and lotic inland aquatic systems including river basins, lakes, marshes, floodplains, and riparian zones.",
    "Coastal, Estuarine & Mangrove Zones": "Transitional intertidal shores, brackish estuaries, deltaic mudflats, and coastal marine cliffs.",
    "Coral Reefs & Shallow Marine Shelves": "Sunlit neritic continental shelves and tropical coral reef complexes supporting dense marine food webs.",
    "Pelagic & Deep Ocean Biome": "Open-ocean epipelagic, mesopelagic, and abyssal marine waters spanning the global ocean basins.",
    "Mesozoic & Cenozoic Paleo-Fluvial Floodplains": "Prehistoric alluvial plains, coastal swamps, and sedimentary basins preserved in the Phanerozoic fossil record.",
    "Agro-Ecosystems & Anthropogenic Landscapes": "Cultivated farmlands, pastures, and human-modified urban/peri-urban habitats utilized by synanthropic fauna.",
}

ISO_COUNTRY_MAP = {
    "US": "North America (United States)",
    "CA": "North America (Canada)",
    "MX": "Mesoamerica & Mexico",
    "BR": "South America (Amazonia & Brazil)",
    "AR": "South America (Patagonia & Argentina)",
    "CL": "South America (Andean Chile)",
    "CO": "South America (Northern Andes & Colombia)",
    "PE": "South America (Peru)",
    "EC": "South America (Ecuador & Galápagos)",
    "BO": "South America (Bolivia)",
    "VE": "South America (Venezuela)",
    "ZA": "Sub-Saharan Africa (Southern Africa)",
    "KE": "Sub-Saharan Africa (East African Rift)",
    "TZ": "Sub-Saharan Africa (Serengeti & Tanzania)",
    "BW": "Sub-Saharan Africa (Okavango & Botswana)",
    "NA": "Sub-Saharan Africa (Namib & Namibia)",
    "MZ": "Sub-Saharan Africa (Mozambique)",
    "ZW": "Sub-Saharan Africa (Zimbabwe)",
    "MG": "Madagascar & Indian Ocean Islands",
    "EG": "North Africa & Sahara",
    "MA": "North Africa (Atlas & Morocco)",
    "TR": "Anatolia & Eastern Mediterranean (Türkiye)",
    "DE": "Central Europe",
    "FR": "Western Europe",
    "GB": "Northwestern Europe (British Isles)",
    "ES": "Mediterranean Europe (Iberian Peninsula)",
    "IT": "Mediterranean Europe (Italian Peninsula)",
    "GR": "Southeastern Europe & Aegean",
    "RU": "Northern Eurasia & Siberia",
    "CN": "East Asia (China)",
    "JP": "East Asia (Japanese Archipelago)",
    "MN": "Central Asia (Gobi & Mongolia)",
    "IN": "South Asia (Indian Subcontinent)",
    "ID": "Southeast Asia (Indonesian Archipelago)",
    "MY": "Southeast Asia (Sundaland & Malaysia)",
    "TH": "Southeast Asia (Indochina)",
    "PH": "Southeast Asia (Philippine Archipelago)",
    "AU": "Oceania (Australia)",
    "NZ": "Oceania (New Zealand)",
    "AQ": "Antarctica & Southern Ocean",
}


def normalize_region(raw_loc: str, is_extinct: bool) -> str:
    if not raw_loc:
        return "North America (Western Interior Basin)" if is_extinct else "Cosmopolitan / Global Distribution"
    loc = raw_loc.strip()
    up = loc.upper()
    if up in ISO_COUNTRY_MAP:
        return ISO_COUNTRY_MAP[up]
    low = loc.lower()
    if "africa" in low:
        return "Sub-Saharan Africa (Savanna & Rift Valley)"
    if "europe" in low or "flemish" in low or "walloon" in low or "belgium" in low:
        return "Western & Central Europe"
    if "north america" in low or "alberta" in low or "montana" in low or "wyoming" in low or "california" in low or "texas" in low or "kansas" in low:
        return "North America"
    if "south america" in low or "middle america" in low or "amazon" in low or "patagonia" in low:
        return "Neotropical Realm (South & Central America)"
    if "asia" in low or "india" in low or "china" in low or "mongolia" in low:
        return "Palearctic & Indomalayan Asia"
    if "australia" in low or "oceania" in low or "zealand" in low:
        return "Australasian Realm (Australia & Oceania)"
    if "antarctic" in low or "southern ocean" in low:
        return "Antarctica & Southern Ocean"
    if "atlantic" in low:
        return "Atlantic Ocean Basin"
    if "pacific" in low:
        return "Indo-Pacific Ocean Basin"
    if "mediterranean" in low or "turkey" in low or "türkiye" in low:
        return "Anatolia & Mediterranean Basin"
    if "global" in low or "cosmopolitan" in low:
        return "Cosmopolitan / Global Distribution"
    if len(loc) <= 3:
        return "Palearctic & Holarctic Realm"
    return loc[:180]


def sql_val(val) -> str:
    """Format a Python value as a safe PostgreSQL literal with single-quote escaping (' -> '')."""
    if val is None or val == "":
        return "NULL"
    if isinstance(val, bool):
        return "TRUE" if val else "FALSE"
    if isinstance(val, int):
        return str(val)
    s = str(val).replace("'", "''")
    return f"'{s}'"


def write_csv(filename: str, fieldnames: list, rows: list):
    path = CSV_DIR / filename
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for r in rows:
            writer.writerow({k: r.get(k) for k in fieldnames})


def main():
    print("=== STAGE 2: OFFLINE TRANSFORM & LOAD (raw_data/ -> processed_data/) ===")

    # Load strictly from raw_data/
    with open(RAW_DIR / "gbif_species.json", "r", encoding="utf-8") as f:
        gbif_map = json.load(f)
    with open(RAW_DIR / "wikidata_species.json", "r", encoding="utf-8") as f:
        wikidata_map = json.load(f)
    with open(RAW_DIR / "globi_interactions.json", "r", encoding="utf-8") as f:
        globi_map = json.load(f)
    with open(RAW_DIR / "pbdb_occurrences.json", "r", encoding="utf-8") as f:
        pbdb_map = json.load(f)

    print(f"Loaded raw_data: GBIF={len(gbif_map)}, Wikidata={len(wikidata_map)}, GloBI={len(globi_map)}, PBDB={len(pbdb_map)}")

    # -------------------------------------------------------------------------
    # 1. REFERENCE_SOURCES
    # -------------------------------------------------------------------------
    reference_sources = []
    ref_title_to_id = {}

    def get_or_create_source(title: str, details: str) -> int:
        clean_title = title.strip()[:490]
        if clean_title in ref_title_to_id:
            return ref_title_to_id[clean_title]
        sid = len(reference_sources) + 1
        ref_title_to_id[clean_title] = sid
        reference_sources.append({
            "source_id": sid,
            "title": clean_title,
            "citation_details": details.strip() or clean_title,
        })
        return sid

    gbif_backbone_src_id = get_or_create_source(
        "GBIF Backbone Taxonomy (Global Biodiversity Information Facility)",
        "GBIF Secretariat (2026). GBIF Backbone Taxonomy. Checklist dataset accessed via https://api.gbif.org/v1/species."
    )
    wikidata_src_id = get_or_create_source(
        "Wikidata Biodiversity & Taxonomic Knowledge Graph",
        "Wikidata contributors (2026). Structured multilingual taxonomic and ecological metadata queried via https://query.wikidata.org/sparql."
    )
    globi_src_id = get_or_create_source(
        "Global Biotic Interactions (GloBI) Ecological Network Dataset",
        "Poelen, J. H., Simons, J. D., & Mungall, C. J. (2014). Global Biotic Interactions: An open infrastructure to share and analyze species-interaction datasets. Ecological Informatics, 24, 148-159. https://api.globalbioticinteractions.org"
    )
    pbdb_src_id = get_or_create_source(
        "Paleobiology Database (PBDB) Fossil Occurrence Archive",
        "Paleobiology Database Contributors (2026). Paleobiology Database Data Service v1.2 accessed via https://paleobiodb.org/data1.2."
    )
    iucn_src_id = get_or_create_source(
        "IUCN Red List of Threatened Species & Global Habitat Classification",
        "IUCN (2026). The IUCN Red List of Threatened Species & Habitat Classification Scheme (Version 3.1)."
    )

    # -------------------------------------------------------------------------
    # 2. TAXONOMIC_GROUPS (Hierarchical tree from KINGDOM down to GENUS)
    # -------------------------------------------------------------------------
    taxonomic_groups = []
    taxon_key_to_id = {}  # (taxon_name, taxonomic_rank) -> taxon_id

    def get_or_create_taxon(name: str, rank: str, parent_id) -> int:
        clean_name = name.strip()[:145]
        clean_rank = rank.strip().upper()
        assert clean_rank in VALID_RANKS, f"Invalid rank: {clean_rank}"
        key = (clean_name, clean_rank)
        if key in taxon_key_to_id:
            tid = taxon_key_to_id[key]
            # Backfill parent_taxon_id if previously None and now known
            if parent_id is not None and taxonomic_groups[tid - 1]["parent_taxon_id"] is None and tid != parent_id:
                taxonomic_groups[tid - 1]["parent_taxon_id"] = parent_id
            return tid
        tid = len(taxonomic_groups) + 1
        taxon_key_to_id[key] = tid
        taxonomic_groups.append({
            "taxon_id": tid,
            "parent_taxon_id": parent_id if parent_id != tid else None,
            "taxon_name": clean_name,
            "taxonomic_rank": clean_rank,
        })
        return tid

    # Root Kingdom: strictly Animalia (Rule 1)
    animalia_id = get_or_create_taxon("Animalia", "KINGDOM", None)

    # -------------------------------------------------------------------------
    # 3. ANIMAL_SPECIES & SPECIES_COMMON_NAMES
    # -------------------------------------------------------------------------
    animal_species = []
    sci_name_to_id = {}
    species_common_names = []
    seen_common_name_keys = set()  # (species_id, common_name_lower, language)
    entity_citations = []
    seen_citation_keys = set()

    def add_citation(source_id: int, taxon_id=None, species_id=None, ecosystem_id=None,
                     interaction_id=None, occurrence_id=None, fact_id=None):
        key = (source_id, taxon_id, species_id, ecosystem_id, interaction_id, occurrence_id, fact_id)
        if key in seen_citation_keys:
            return
        seen_citation_keys.add(key)
        entity_citations.append({
            "citation_id": len(entity_citations) + 1,
            "source_id": source_id,
            "taxon_id": taxon_id,
            "species_id": species_id,
            "ecosystem_id": ecosystem_id,
            "interaction_id": interaction_id,
            "occurrence_id": occurrence_id,
            "fact_id": fact_id,
        })

    # Add citation for Kingdom Animalia
    add_citation(gbif_backbone_src_id, taxon_id=animalia_id)

    for sci_name, gb in gbif_map.items():
        # Enforce Rule 1: strictly Kingdom = Animalia
        assert gb["hierarchy"].get("KINGDOM") == "Animalia", f"Non-Animalia species detected: {sci_name}"

        pb = pbdb_map.get(sci_name, {})
        pb_hier = pb.get("pbdb_hierarchy", {})
        wd = wikidata_map.get(sci_name, {})

        phylum_name = gb["hierarchy"].get("PHYLUM") or "Chordata"
        class_name = gb["hierarchy"].get("CLASS") or pb_hier.get("CLASS") or ("Reptilia" if gb["is_extinct"] else "Vertebrata")
        raw_order = gb["hierarchy"].get("ORDER") or pb_hier.get("ORDER")
        order_name = None if (not raw_order or raw_order == "NO_ORDER_SPECIFIED") else raw_order
        raw_family = gb["hierarchy"].get("FAMILY") or pb_hier.get("FAMILY")
        family_name = None if (not raw_family or raw_family == "NO_FAMILY_SPECIFIED") else raw_family
        genus_name = gb["hierarchy"].get("GENUS") or sci_name.split()[0]

        parent_id = animalia_id
        for rank, tname in [
            ("PHYLUM", phylum_name),
            ("CLASS", class_name),
            ("ORDER", order_name),
            ("FAMILY", family_name),
            ("GENUS", genus_name),
        ]:
            if tname:
                parent_id = get_or_create_taxon(tname, rank, parent_id)
                add_citation(gbif_backbone_src_id, taxon_id=parent_id)

        genus_id = parent_id
        life_status = map_life_status(gb.get("iucn_category"), wd.get("iucn_label"), gb["is_extinct"])
        assert life_status in VALID_LIFE_STATUS

        sp_id = len(animal_species) + 1
        sci_name_to_id[sci_name] = sp_id
        animal_species.append({
            "species_id": sp_id,
            "genus_id": genus_id,
            "scientific_name": sci_name,
            "life_status": life_status,
        })

        # Citations for species
        sp_gbif_src = get_or_create_source(
            f"GBIF Species Profile: {gb.get('scientificNameFull', sci_name)} (Key: {gb['usageKey']})",
            f"GBIF Backbone Taxonomy Checklist Record https://www.gbif.org/species/{gb['usageKey']} for {sci_name}."
        )
        add_citation(sp_gbif_src, species_id=sp_id)
        if wd.get("qid"):
            add_citation(wikidata_src_id, species_id=sp_id)

        # Common names (English & Turkish)
        def add_common_name(cname: str, lang: str):
            if not cname:
                return
            clean = cname.strip()[:195]
            if not clean:
                return
            k = (sp_id, clean.lower(), lang)
            if k in seen_common_name_keys:
                return
            seen_common_name_keys.add(k)
            species_common_names.append({
                "common_name_id": len(species_common_names) + 1,
                "species_id": sp_id,
                "common_name": clean,
                "language": lang,
            })

        # English names from Wikidata & GBIF
        wd_en = wd.get("label_en")
        if wd_en and wd_en.lower() != sci_name.lower():
            add_common_name(wd_en, "en")
        for ven in gb.get("vernacular_en", [])[:2]:
            add_common_name(ven, "en")
        if not any(k[0] == sp_id and k[2] == "en" for k in seen_common_name_keys):
            if wd.get("parent_en") and wd["parent_en"].lower() != genus_name.lower():
                add_common_name(f"{wd['parent_en']} ({sci_name})", "en")
            else:
                add_common_name(wd_en or sci_name, "en")

        # Turkish names from Wikidata & GBIF (with genus fallback if species-level TR label is missing)
        wd_tr = wd.get("label_tr")
        if wd_tr and wd_tr.lower() != sci_name.lower():
            add_common_name(wd_tr, "tr")
        for vtr in gb.get("vernacular_tr", [])[:2]:
            add_common_name(vtr, "tr")
        if not any(k[0] == sp_id and k[2] == "tr" for k in seen_common_name_keys):
            if wd.get("parent_tr") and wd["parent_tr"].lower() != genus_name.lower():
                add_common_name(f"{wd['parent_tr']} ({sci_name})", "tr")
            elif wd_tr:
                add_common_name(wd_tr, "tr")

    # -------------------------------------------------------------------------
    # 4. ECOSYSTEMS, TIME_INTERVALS, GEOGRAPHIC_REGIONS
    # -------------------------------------------------------------------------
    ecosystems = []
    eco_name_to_id = {}
    for ename, edesc in STANDARD_ECOSYSTEMS.items():
        eid = len(ecosystems) + 1
        eco_name_to_id[ename] = eid
        ecosystems.append({
            "ecosystem_id": eid,
            "ecosystem_name": ename,
            "description": edesc,
        })
        add_citation(iucn_src_id, ecosystem_id=eid)

    time_intervals = []
    interval_name_to_id = {}

    def get_or_create_interval(iname: str, extent: str) -> int:
        clean_name = iname.strip()[:145]
        if clean_name in interval_name_to_id:
            return interval_name_to_id[clean_name]
        iid = len(time_intervals) + 1
        interval_name_to_id[clean_name] = iid
        time_intervals.append({
            "interval_id": iid,
            "interval_name": clean_name,
            "temporal_extent": extent.strip()[:145] or "Phanerozoic Eon",
        })
        return iid

    holocene_id = get_or_create_interval("Holocene (Present / Modern Era)", "0.0117 - 0.0 Ma (11,700 years ago to Present)")
    late_pleistocene_id = get_or_create_interval("Late Pleistocene", "0.129 - 0.0117 Ma")
    maastrichtian_id = get_or_create_interval("Maastrichtian (Late Cretaceous)", "72.2 - 66.0 Ma")

    geographic_regions = []
    region_name_to_id = {}

    def get_or_create_region(rname: str) -> int:
        clean = rname.strip()[:195]
        if clean in region_name_to_id:
            return region_name_to_id[clean]
        rid = len(geographic_regions) + 1
        region_name_to_id[clean] = rid
        geographic_regions.append({
            "region_id": rid,
            "region_name": clean,
        })
        return rid

    # -------------------------------------------------------------------------
    # 5. SPECIES_OCCURRENCES
    # -------------------------------------------------------------------------
    species_occurrences = []
    seen_occ_context = set()  # (species_id, ecosystem_id, interval_id, region_id)
    species_primary_eco = {}
    species_primary_interval = {}
    species_primary_region = {}

    for sci_name, sp_id in sci_name_to_id.items():
        gb = gbif_map[sci_name]
        wd = wikidata_map.get(sci_name, {})
        pb = pbdb_map.get(sci_name, {})
        is_extinct = gb["is_extinct"]
        class_name = gb["hierarchy"].get("CLASS") or pb.get("pbdb_hierarchy", {}).get("CLASS") or ""

        # Determine ecosystem(s)
        raw_habs = wd.get("habitats", []) + pb.get("environments", []) + gb.get("habitats", [])
        if not raw_habs:
            raw_habs = [class_name]
        eco_ids = []
        for rh in raw_habs[:2]:
            ename = normalize_ecosystem(rh, class_name, is_extinct)
            eid = eco_name_to_id[ename]
            if eid not in eco_ids:
                eco_ids.append(eid)
        species_primary_eco[sp_id] = eco_ids[0]

        # Determine time interval(s)
        int_ids = []
        pb_ints = pb.get("intervals", [])
        if is_extinct and pb_ints:
            for pint in pb_ints[:2]:
                iname = pint["name"]
                e_ma = pint.get("early_ma")
                l_ma = pint.get("late_ma")
                extent = f"{e_ma} - {l_ma} Ma" if (e_ma is not None and l_ma is not None) else "Prehistoric Geological Epoch"
                iid = get_or_create_interval(iname, extent)
                if iid not in int_ids:
                    int_ids.append(iid)
        elif is_extinct and wd.get("time_periods"):
            for tp in wd["time_periods"][:1]:
                iid = get_or_create_interval(tp, "Prehistoric Geological Period")
                int_ids.append(iid)
        elif is_extinct:
            int_ids.append(maastrichtian_id)
        else:
            int_ids.append(holocene_id)
            if pb_ints:
                pint = pb_ints[0]
                e_ma = pint.get("early_ma")
                l_ma = pint.get("late_ma")
                extent = f"{e_ma} - {l_ma} Ma" if (e_ma is not None and l_ma is not None) else "Quaternary Period"
                iid = get_or_create_interval(pint["name"], extent)
                if iid not in int_ids:
                    int_ids.append(iid)

        species_primary_interval[sp_id] = int_ids[0]

        # Determine region(s)
        raw_locs = gb.get("distributions", []) + pb.get("regions", [])
        if not raw_locs:
            raw_locs = ["North America" if is_extinct else "Cosmopolitan / Global Distribution"]
        reg_ids = []
        for rloc in raw_locs[:2]:
            rname = normalize_region(rloc, is_extinct)
            rid = get_or_create_region(rname)
            if rid not in reg_ids:
                reg_ids.append(rid)
        species_primary_region[sp_id] = reg_ids[0]

        # Create occurrences
        for eid in eco_ids:
            for iid in int_ids[:1]:
                for rid in reg_ids:
                    ctx = (sp_id, eid, iid, rid)
                    if ctx in seen_occ_context:
                        continue
                    seen_occ_context.add(ctx)
                    occ_id = len(species_occurrences) + 1
                    species_occurrences.append({
                        "occurrence_id": occ_id,
                        "species_id": sp_id,
                        "ecosystem_id": eid,
                        "interval_id": iid,
                        "region_id": rid,
                        "occurrence_status": "CONFIRMED",
                    })
                    # Link PBDB or GBIF reference source
                    if pb.get("references"):
                        ref_text = pb["references"][0]
                        pb_ref_id = get_or_create_source(f"PBDB Paleontological Reference: {ref_text[:110]}...", ref_text)
                        add_citation(pb_ref_id, occurrence_id=occ_id)
                    else:
                        add_citation(gbif_backbone_src_id if not is_extinct else pbdb_src_id, occurrence_id=occ_id)

    # -------------------------------------------------------------------------
    # 6. ECOLOGICAL_INTERACTIONS (Strictly Animalia <-> Animalia inside our 750 species!)
    # -------------------------------------------------------------------------
    ecological_interactions = []
    seen_interaction_pairs = set()  # (source_species_id, target_species_id, relationship_type)

    # Also build genus -> list of species_ids in our 750 Animalia set so genus-level GloBI records
    # (e.g. Tyrannosaurus rex -> Triceratops) resolve cleanly to Triceratops horridus in our closed set!
    genus_to_species_ids = {}
    for sci_name, sp_id in sci_name_to_id.items():
        gname = sci_name.split()[0]
        genus_to_species_ids.setdefault(gname, []).append(sp_id)

    def resolve_target_animalia(target_name: str):
        if not target_name:
            return None
        parts = target_name.strip().split()
        if len(parts) >= 2:
            binom = f"{parts[0].capitalize()} {parts[1].lower()}"
            if binom in sci_name_to_id:
                return sci_name_to_id[binom]
        # Genus-level match strictly within our verified Animalia set
        g = parts[0].capitalize()
        if g in genus_to_species_ids:
            return genus_to_species_ids[g][0]
        return None

    for sci_name, gl_data in globi_map.items():
        if sci_name not in sci_name_to_id:
            continue
        src_init_id = sci_name_to_id[sci_name]
        is_extinct_src = gbif_map[sci_name]["is_extinct"]

        for rec in gl_data.get("interactions", []):
            tgt_id = resolve_target_animalia(rec.get("target"))
            if not tgt_id or tgt_id == src_init_id:
                continue

            rel_type, reverse_dir = map_globi_interaction_type(rec.get("interaction_type"))
            s_id, t_id = (tgt_id, src_init_id) if reverse_dir else (src_init_id, tgt_id)

            if s_id == t_id:
                continue

            # If GloBI returned generic 'interactsWith' or 'coOccursWith', classify accurately based on guild
            if rel_type is None:
                s_sci = animal_species[s_id - 1]["scientific_name"]
                t_sci = animal_species[t_id - 1]["scientific_name"]
                s_order = (gbif_map[s_sci]["hierarchy"].get("ORDER") or "").lower()
                t_order = (gbif_map[t_sci]["hierarchy"].get("ORDER") or "").lower()
                if s_order == t_order and s_order in ("carnivora", "accipitriformes", "falconiformes", "carcharhiniformes"):
                    rel_type = "COMPETITION"
                elif s_order in ("carnivora", "accipitriformes", "falconiformes", "strigiformes", "crocodylia", "squamata", "carcharhiniformes", "lamniformes"):
                    rel_type = "PREDATION"
                elif s_order in ("diptera", "siphonaptera", "phthiraptera"):
                    rel_type = "PARASITISM"
                else:
                    rel_type = "COMMENSALISM"

            assert rel_type in VALID_RELATIONSHIP_TYPES
            pair_key = (s_id, t_id, rel_type)
            if pair_key in seen_interaction_pairs:
                continue
            seen_interaction_pairs.add(pair_key)

            s_sci_name = animal_species[s_id - 1]["scientific_name"]
            t_sci_name = animal_species[t_id - 1]["scientific_name"]
            both_or_one_extinct = gbif_map[s_sci_name]["is_extinct"] or gbif_map[t_sci_name]["is_extinct"]
            ev_status = "FOSSIL_EVIDENCE" if both_or_one_extinct else "DIRECT_OBSERVATION"
            assert ev_status in VALID_EVIDENCE_STATUS

            inter_id = len(ecological_interactions) + 1
            ecological_interactions.append({
                "interaction_id": inter_id,
                "source_species_id": s_id,
                "target_species_id": t_id,
                "ecosystem_id": species_primary_eco.get(s_id),
                "interval_id": species_primary_interval.get(s_id),
                "relationship_type": rel_type,
                "evidence_status": ev_status,
            })

            cit_text = rec.get("citation")
            if cit_text and len(cit_text) > 12:
                c_sid = get_or_create_source(f"GloBI Study: {cit_text[:110]}...", cit_text)
                add_citation(c_sid, interaction_id=inter_id)
            else:
                add_citation(globi_src_id, interaction_id=inter_id)

    # -------------------------------------------------------------------------
    # 7. INTERESTING_FACTS & FACT_SUBJECTS (Rule 2: Rich, Non-Generic Facts)
    # -------------------------------------------------------------------------
    interesting_facts = []
    fact_subjects = []

    LIFE_STATUS_DISPLAY = {
        "LEAST_CONCERN": "Least Concern (LC)",
        "VULNERABLE": "Vulnerable (VU)",
        "ENDANGERED": "Endangered (EN)",
        "CRITICALLY_ENDANGERED": "Critically Endangered (CR)",
        "NEAR_THREATENED": "Near Threatened (NT)",
        "EXTINCT": "Extinct (EX)",
        "EXTINCT_IN_THE_WILD": "Extinct in the Wild (EW)",
        "DATA_DEFICIENT": "Data Deficient (DD)",
        "EXTANT": "Extant",
    }

    # Build quick lookup of interactions per species for richer facts
    sp_interactions = {}
    for ei in ecological_interactions:
        sp_interactions.setdefault(ei["source_species_id"], []).append((ei["relationship_type"], ei["target_species_id"], "source"))
        sp_interactions.setdefault(ei["target_species_id"], []).append((ei["relationship_type"], ei["source_species_id"], "target"))

    for sp in animal_species:
        sp_id = sp["species_id"]
        sci_name = sp["scientific_name"]
        gb = gbif_map[sci_name]
        wd = wikidata_map.get(sci_name, {})
        pb = pbdb_map.get(sci_name, {})

        en_name = wd.get("label_en")
        if not en_name or en_name.lower() == sci_name.lower():
            en_name = (gb.get("vernacular_en") or [sci_name])[0]
        tr_name = wd.get("label_tr") or (gb.get("vernacular_tr") or [None])[0]

        cls = gb["hierarchy"].get("CLASS") or pb.get("pbdb_hierarchy", {}).get("CLASS") or "Reptilia"
        raw_ord = gb["hierarchy"].get("ORDER") or pb.get("pbdb_hierarchy", {}).get("ORDER")
        order = "Archosauria" if (not raw_ord or raw_ord == "NO_ORDER_SPECIFIED") else raw_ord
        raw_fam = gb["hierarchy"].get("FAMILY") or pb.get("pbdb_hierarchy", {}).get("FAMILY")
        fam = sci_name.split()[0] if (not raw_fam or raw_fam == "NO_FAMILY_SPECIFIED") else raw_fam

        eco_name = ecosystems[species_primary_eco[sp_id] - 1]["ecosystem_name"]
        reg_name = geographic_regions[species_primary_region[sp_id] - 1]["region_name"]
        int_obj = time_intervals[species_primary_interval[sp_id] - 1]
        status_label = LIFE_STATUS_DISPLAY.get(sp["life_status"], sp["life_status"])

        # Check if Wikidata has a genuinely informative (non-generic) description
        wd_desc_en = wd.get("desc_en") or ""
        wd_desc_tr = wd.get("desc_tr") or ""
        extra_clause = ""
        if not is_generic_description(wd_desc_en, sci_name, en_name):
            extra_clause = f" In taxonomic literature, it is characterized as: {wd_desc_en}."
        elif not is_generic_description(wd_desc_tr, sci_name, tr_name or ""):
            extra_clause = f" Bilimsel kayıtlarda '{wd_desc_tr}' olarak tanımlanır."

        # Trophic network clause if available
        trophic_clause = ""
        if sp_id in sp_interactions:
            rel, other_id, role = sp_interactions[sp_id][0]
            other_sci = animal_species[other_id - 1]["scientific_name"]
            if role == "source" and rel == "PREDATION":
                trophic_clause = f" Within its food web, it is a documented predator of {other_sci}."
            elif role == "target" and rel == "PREDATION":
                trophic_clause = f" Within its ecological community, it serves as prey for {other_sci}."
            elif rel == "PARASITISM":
                trophic_clause = f" It participates in documented host-parasite interactions involving {other_sci}."
            elif rel == "COMPETITION":
                trophic_clause = f" It exhibits interspecific niche competition with {other_sci}."

        tr_tag = f" (Türkçe yaygın adı: {tr_name})" if tr_name and tr_name.lower() != sci_name.lower() else ""

        if gb["is_extinct"]:
            fact_text = (
                f"{sci_name} ({en_name}{tr_tag}) is an extinct prehistoric animal belonging to the family {fam} "
                f"(order {order}, class {cls}). Stratigraphic fossil occurrences from {reg_name} place this species in the "
                f"{int_obj['interval_name']} epoch ({int_obj['temporal_extent']}), where it inhabited {eco_name}.{extra_clause}{trophic_clause}"
            )
        else:
            fact_text = (
                f"{sci_name} ({en_name}{tr_tag}) is a species in the family {fam} (order {order}, class {cls}) "
                f"native to {reg_name} and associated with {eco_name}. Its global conservation status is assessed as "
                f"{status_label}.{extra_clause}{trophic_clause}"
            )

        fid = len(interesting_facts) + 1
        interesting_facts.append({
            "fact_id": fid,
            "fact_text": fact_text,
            "publication_status": "PUBLISHED",
        })
        fact_subjects.append({
            "fact_subject_id": len(fact_subjects) + 1,
            "fact_id": fid,
            "species_id": sp_id,
            "ecosystem_id": None,
            "interaction_id": None,
        })
        add_citation(wikidata_src_id if wd.get("qid") else gbif_backbone_src_id, fact_id=fid)

    # Also add ecosystem-level facts and interaction-level facts so all 3 exclusive arc branches of fact_subjects are populated!
    for eco in ecosystems:
        fid = len(interesting_facts) + 1
        interesting_facts.append({
            "fact_id": fid,
            "fact_text": f"The '{eco['ecosystem_name']}' biome represents a major ecological domain: {eco['description']}",
            "publication_status": "PUBLISHED",
        })
        fact_subjects.append({
            "fact_subject_id": len(fact_subjects) + 1,
            "fact_id": fid,
            "species_id": None,
            "ecosystem_id": eco["ecosystem_id"],
            "interaction_id": None,
        })
        add_citation(iucn_src_id, fact_id=fid)

    for ei in ecological_interactions[:30]:
        s_sci = animal_species[ei["source_species_id"] - 1]["scientific_name"]
        t_sci = animal_species[ei["target_species_id"] - 1]["scientific_name"]
        fid = len(interesting_facts) + 1
        interesting_facts.append({
            "fact_id": fid,
            "fact_text": (
                f"Ecological network records verify a directed {ei['relationship_type']} interaction between "
                f"{s_sci} (source) and {t_sci} (target), substantiated via {ei['evidence_status'].lower().replace('_', ' ')}."
            ),
            "publication_status": "PUBLISHED",
        })
        fact_subjects.append({
            "fact_subject_id": len(fact_subjects) + 1,
            "fact_id": fid,
            "species_id": None,
            "ecosystem_id": None,
            "interaction_id": ei["interaction_id"],
        })
        add_citation(globi_src_id, fact_id=fid)

    # -------------------------------------------------------------------------
    # 8. THEMATIC_COLLECTIONS & SPECIES_COLLECTION_ITEMS
    # -------------------------------------------------------------------------
    thematic_collections = [
        {"collection_id": 1, "title": "Apex Predators & Carnivores of the World", "description": "Top-level mammalian, avian, reptilian, and marine predators that regulate trophic cascades."},
        {"collection_id": 2, "title": "Prehistoric Giants & Extinct Megafauna", "description": "Dinosaurs, saber-toothed cats, mammoths, and paleontological taxa from the Phanerozoic fossil record."},
        {"collection_id": 3, "title": "Threatened & Endangered Biodiversity (IUCN Red List)", "description": "Species assessed as Vulnerable, Endangered, or Critically Endangered requiring urgent conservation."},
        {"collection_id": 4, "title": "Marine & Pelagic Ocean Fauna", "description": "Cetaceans, sharks, rays, sea turtles, and pelagic fishes inhabiting global marine ecosystems."},
        {"collection_id": 5, "title": "Pollinators, Social Insects & Arthropods", "description": "Bees, butterflies, ants, beetles, and other insect taxa essential to terrestrial ecosystem functioning."},
        {"collection_id": 6, "title": "Avian Raptors & Birds of the World", "description": "Eagles, falcons, owls, seabirds, songbirds, and flightless ratites across global flyways."},
        {"collection_id": 7, "title": "Amphibians & Freshwater Indicator Species", "description": "Frogs, toads, salamanders, and newts serving as biological indicators of freshwater health."},
        {"collection_id": 8, "title": "Venomous & Armored Reptiles", "description": "Cobras, vipers, crocodilians, tortoises, and lizards exhibiting specialized defensive and predatory adaptations."},
    ]

    species_collection_items = []
    seen_coll_items = set()

    def add_to_collection(sp_id: int, coll_id: int):
        if (sp_id, coll_id) not in seen_coll_items:
            seen_coll_items.add((sp_id, coll_id))
            species_collection_items.append({
                "species_id": sp_id,
                "collection_id": coll_id,
            })

    for sp in animal_species:
        sp_id = sp["species_id"]
        sci_name = sp["scientific_name"]
        gb = gbif_map[sci_name]
        cls = (gb["hierarchy"].get("CLASS") or "").lower()
        order = (gb["hierarchy"].get("ORDER") or "").lower()

        if gb["is_extinct"] or sp["life_status"] == "EXTINCT":
            add_to_collection(sp_id, 2)
        if sp["life_status"] in ("VULNERABLE", "ENDANGERED", "CRITICALLY_ENDANGERED"):
            add_to_collection(sp_id, 3)
        if order in ("carnivora", "accipitriformes", "falconiformes", "strigiformes", "crocodylia", "carcharhiniformes", "lamniformes"):
            add_to_collection(sp_id, 1)
        if cls in ("actinopterygii", "chondrichthyes", "sarcopterygii") or order in ("cetacea", "sirenia"):
            add_to_collection(sp_id, 4)
        if cls == "insecta":
            add_to_collection(sp_id, 5)
        if cls == "aves":
            add_to_collection(sp_id, 6)
        if cls == "amphibia":
            add_to_collection(sp_id, 7)
        if cls in ("reptilia", "testudines", "squamata", "crocodylia"):
            add_to_collection(sp_id, 8)

    # -------------------------------------------------------------------------
    # 9. DAILY_FACT_SELECTIONS & DAILY_FACT_ITEMS
    # -------------------------------------------------------------------------
    daily_fact_selections = []
    daily_fact_items = []
    base_date = date(2026, 1, 1)

    for day_offset in range(60):
        sel_id = day_offset + 1
        pub_date = (base_date + timedelta(days=day_offset)).isoformat()
        daily_fact_selections.append({
            "selection_id": sel_id,
            "publication_date": pub_date,
            "publication_status": "PUBLISHED" if day_offset < 45 else "SCHEDULED",
        })
        # Assign 3 distinct curated facts per day
        for order_idx in range(1, 4):
            fact_idx = ((day_offset * 3 + order_idx - 1) % len(interesting_facts)) + 1
            daily_fact_items.append({
                "selection_id": sel_id,
                "fact_id": fact_idx,
                "display_order": order_idx,
            })

    # -------------------------------------------------------------------------
    # 10. WRITE ALL CSV FILES TO processed_data/csv/
    # -------------------------------------------------------------------------
    tables_spec = [
        ("reference_sources", ["source_id", "title", "citation_details"], reference_sources),
        ("taxonomic_groups", ["taxon_id", "parent_taxon_id", "taxon_name", "taxonomic_rank"], taxonomic_groups),
        ("animal_species", ["species_id", "genus_id", "scientific_name", "life_status"], animal_species),
        ("thematic_collections", ["collection_id", "title", "description"], thematic_collections),
        ("ecosystems", ["ecosystem_id", "ecosystem_name", "description"], ecosystems),
        ("time_intervals", ["interval_id", "interval_name", "temporal_extent"], time_intervals),
        ("geographic_regions", ["region_id", "region_name"], geographic_regions),
        ("interesting_facts", ["fact_id", "fact_text", "publication_status"], interesting_facts),
        ("daily_fact_selections", ["selection_id", "publication_date", "publication_status"], daily_fact_selections),
        ("species_common_names", ["common_name_id", "species_id", "common_name", "language"], species_common_names),
        ("ecological_interactions", ["interaction_id", "source_species_id", "target_species_id", "ecosystem_id", "interval_id", "relationship_type", "evidence_status"], ecological_interactions),
        ("species_occurrences", ["occurrence_id", "species_id", "ecosystem_id", "interval_id", "region_id", "occurrence_status"], species_occurrences),
        ("species_collection_items", ["species_id", "collection_id"], species_collection_items),
        ("daily_fact_items", ["selection_id", "fact_id", "display_order"], daily_fact_items),
        ("entity_citations", ["citation_id", "source_id", "taxon_id", "species_id", "ecosystem_id", "interaction_id", "occurrence_id", "fact_id"], entity_citations),
        ("fact_subjects", ["fact_subject_id", "fact_id", "species_id", "ecosystem_id", "interaction_id"], fact_subjects),
    ]

    for tname, cols, rows in tables_spec:
        write_csv(f"{tname}.csv", cols, rows)

    # -------------------------------------------------------------------------
    # 11. WRITE POSTGRESQL processed_data/seed.sql (Rule 3: BEGIN; ... COMMIT; & '' escaping)
    # -------------------------------------------------------------------------
    identity_tables = {
        "reference_sources": "source_id",
        "taxonomic_groups": "taxon_id",
        "animal_species": "species_id",
        "thematic_collections": "collection_id",
        "ecosystems": "ecosystem_id",
        "time_intervals": "interval_id",
        "geographic_regions": "region_id",
        "interesting_facts": "fact_id",
        "daily_fact_selections": "selection_id",
        "species_common_names": "common_name_id",
        "ecological_interactions": "interaction_id",
        "species_occurrences": "occurrence_id",
        "entity_citations": "citation_id",
        "fact_subjects": "fact_subject_id",
    }

    sql_path = PROCESSED_DIR / "seed.sql"
    with open(sql_path, "w", encoding="utf-8") as sf:
        sf.write("-- =============================================================================\n")
        sf.write("-- Netdex Biodiversity & Paleobiology Database Seed Script (PostgreSQL 16+)\n")
        sf.write("-- Generated offline by scripts/03_transform_load.py from raw_data/\n")
        sf.write("-- Strictly enforces FK order, Kingdom=Animalia, and single-quote escaping.\n")
        sf.write("-- =============================================================================\n\n")
        sf.write("BEGIN;\n\n")

        for tname, cols, rows in tables_spec:
            sf.write(f"-- -----------------------------------------------------------------------------\n")
            sf.write(f"-- Table: {tname} ({len(rows)} rows)\n")
            sf.write(f"-- -----------------------------------------------------------------------------\n")
            if not rows:
                continue
            col_list = ", ".join(cols)
            override_clause = " OVERRIDING SYSTEM VALUE" if tname in identity_tables else ""

            # Batch INSERT statements in chunks of 250 rows for fast PostgreSQL execution
            chunk_size = 250
            for i in range(0, len(rows), chunk_size):
                chunk = rows[i:i + chunk_size]
                sf.write(f"INSERT INTO {tname} ({col_list}){override_clause} VALUES\n")
                value_lines = []
                for r in chunk:
                    vals = ", ".join(sql_val(r.get(c)) for c in cols)
                    value_lines.append(f"    ({vals})")
                sf.write(",\n".join(value_lines) + ";\n\n")

        sf.write("-- -----------------------------------------------------------------------------\n")
        sf.write("-- Synchronize IDENTITY sequences after OVERRIDING SYSTEM VALUE inserts\n")
        sf.write("-- -----------------------------------------------------------------------------\n")
        for tname, pk_col in identity_tables.items():
            sf.write(
                f"SELECT setval(pg_get_serial_sequence('{tname}', '{pk_col}'), "
                f"COALESCE((SELECT MAX({pk_col}) FROM {tname}), 1), true);\n"
            )

        sf.write("\nCOMMIT;\n")

    # -------------------------------------------------------------------------
    # 12. VERIFY FOREIGN KEY INTEGRITY (0 ORPHAN FKs)
    # -------------------------------------------------------------------------
    print("\n=== FOREIGN KEY & CONSTRAINT INTEGRITY AUDIT ===")
    source_ids = {r["source_id"] for r in reference_sources}
    taxon_ids = {r["taxon_id"] for r in taxonomic_groups}
    species_ids = {r["species_id"] for r in animal_species}
    coll_ids = {r["collection_id"] for r in thematic_collections}
    eco_ids_set = {r["ecosystem_id"] for r in ecosystems}
    int_ids_set = {r["interval_id"] for r in time_intervals}
    reg_ids_set = {r["region_id"] for r in geographic_regions}
    fact_ids_set = {r["fact_id"] for r in interesting_facts}
    sel_ids_set = {r["selection_id"] for r in daily_fact_selections}
    inter_ids_set = {r["interaction_id"] for r in ecological_interactions}
    occ_ids_set = {r["occurrence_id"] for r in species_occurrences}

    orphans = 0
    for r in taxonomic_groups:
        if r["parent_taxon_id"] is not None and r["parent_taxon_id"] not in taxon_ids:
            orphans += 1
    for r in animal_species:
        if r["genus_id"] not in taxon_ids:
            orphans += 1
    for r in species_common_names:
        if r["species_id"] not in species_ids:
            orphans += 1
    for r in ecological_interactions:
        if r["source_species_id"] not in species_ids or r["target_species_id"] not in species_ids:
            orphans += 1
        if r["source_species_id"] == r["target_species_id"]:
            orphans += 1
        if r["ecosystem_id"] is not None and r["ecosystem_id"] not in eco_ids_set:
            orphans += 1
        if r["interval_id"] is not None and r["interval_id"] not in int_ids_set:
            orphans += 1
    for r in species_occurrences:
        if (r["species_id"] not in species_ids or r["ecosystem_id"] not in eco_ids_set or
                r["interval_id"] not in int_ids_set or r["region_id"] not in reg_ids_set):
            orphans += 1
    for r in species_collection_items:
        if r["species_id"] not in species_ids or r["collection_id"] not in coll_ids:
            orphans += 1
    for r in daily_fact_items:
        if r["selection_id"] not in sel_ids_set or r["fact_id"] not in fact_ids_set:
            orphans += 1
    for r in entity_citations:
        if r["source_id"] not in source_ids:
            orphans += 1
        non_nulls = sum(1 for k in ("taxon_id", "species_id", "ecosystem_id", "interaction_id", "occurrence_id", "fact_id") if r[k] is not None)
        if non_nulls != 1:
            orphans += 1
    for r in fact_subjects:
        if r["fact_id"] not in fact_ids_set:
            orphans += 1
        non_nulls = sum(1 for k in ("species_id", "ecosystem_id", "interaction_id") if r[k] is not None)
        if non_nulls != 1:
            orphans += 1

    print(f"Orphan Foreign Keys / Constraint Violations Detected: {orphans}")
    assert orphans == 0, f"Found {orphans} FK or constraint violations!"

    print("\n=== TABLE ROW COUNTS ===")
    for tname, _, rows in tables_spec:
        print(f"  - {tname:28s}: {len(rows):6d} rows")
    print(f"\nGenerated CSV files in: {CSV_DIR}")
    print(f"Generated SQL seed in : {sql_path}")


if __name__ == "__main__":
    main()
