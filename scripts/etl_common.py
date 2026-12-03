#!/usr/bin/env python3
"""
Pre-ETL Foundation Module (scripts/etl_common.py)
Provides shared, deterministic data-hygiene, taxonomic reconciliation, and schema-compliance
primitives used across validation (01), extraction (02), and offline transformation (03):

1. Strict Kingdom=Animalia Gatekeeper (rejects plants, fungi, microbes, OTU codes, self-loops).
2. Canonical Taxon & Synonym Resolver (anchored on Catalogue of Life XR + Wikidata + GBIF + PBDB).
3. Acyclic Rank Re-Parenting Engine (maps lineages strictly onto the 18 PostgreSQL CHECK ranks).
4. IUCN Global Ecosystem Typology (GET v2.1) & Biogeographic Region Controlled Vocabularies,
   including a Biome-Region Compatibility Guard to prevent false Cartesian occurrences.
5. GloBI + Mangal Interaction & Evidence Mapper (strictly Animalia <-> Animalia).
6. Multilingual Vernacular Name & BibTeX/Academic Citation Sanitizers.
"""

from __future__ import annotations

import hashlib
import re
from typing import Dict, Iterable, List, Optional, Set, Tuple

# =============================================================================
# 1. POSTGRESQL SCHEMA CHECK CONSTRAINT CONSTANTS (01_schema.sql)
# =============================================================================

# Strict monotonically increasing rank depth guarantees an acyclic taxonomy DAG:
# parent_depth < child_depth for every parent_taxon_id link.
RANK_DEPTH: Dict[str, int] = {
    "DOMAIN": 1,
    "KINGDOM": 2,
    "PHYLUM": 3,
    "SUBPHYLUM": 4,
    "SUPERCLASS": 5,
    "CLASS": 6,
    "SUBCLASS": 7,
    "SUPERORDER": 8,
    "ORDER": 9,
    "SUBORDER": 10,
    "INFRAORDER": 11,
    "SUPERFAMILY": 12,
    "FAMILY": 13,
    "SUBFAMILY": 14,
    "TRIBE": 15,
    "GENUS": 16,
    "SUBGENUS": 17,
}

VALID_RANKS: Set[str] = set(RANK_DEPTH.keys()) | {"CLADE"}

VALID_LIFE_STATUS: Set[str] = {
    "EXTANT", "EXTINCT", "EXTINCT_IN_THE_WILD",
    "CRITICALLY_ENDANGERED", "ENDANGERED", "VULNERABLE",
    "NEAR_THREATENED", "LEAST_CONCERN", "DATA_DEFICIENT",
}

VALID_RELATIONSHIP_TYPES: Set[str] = {
    "PREDATION", "PARASITISM", "COMPETITION", "MUTUALISM",
    "COMMENSALISM", "AMENSALISM", "SCAVENGING", "HERBIVORY",
}

VALID_EVIDENCE_STATUS: Set[str] = {
    "DIRECT_OBSERVATION", "FOSSIL_EVIDENCE", "STOMACH_CONTENT",
    "ISOTOPIC_ANALYSIS", "INFERRED", "DISPUTED",
}

VALID_OCCURRENCE_STATUS: Set[str] = {
    "CONFIRMED", "PROBABLE", "QUESTIONABLE",
    "INTRODUCED", "REINTRODUCED", "EXTIRPATED",
}

# =============================================================================
# 2. STRICT KINGDOM = ANIMALIA GATEKEEPER & BINOMIAL SANITIZER
# =============================================================================

NON_ANIMAL_KINGDOM_TOKENS: Set[str] = {
    "plantae", "viridiplantae", "streptophyta", "tracheophyta", "magnoliopsida",
    "liliopsida", "chlorophyta", "bryophyta", "rhodophyta", "pinophyta", "poaceae",
    "fabaceae", "asteraceae", "rosaceae", "fungi", "ascomycota", "basidiomycota",
    "mycetozoa", "bacteria", "eubacteria", "proteobacteria", "cyanobacteria",
    "actinobacteria", "firmicutes", "spirochaetes", "archaea", "viruses", "viridae",
    "chromista", "ochrophyta", "oomycota", "protozoa", "amoebozoa", "apicomplexa",
    "euglenozoa", "ciliophora", "foraminifera",
}

ANIMALIA_SYNONYM_TOKENS: Set[str] = {"animalia", "metazoa"}

UNCERTAIN_NOMENCLATURE_TOKENS: Set[str] = {
    "cf.", "cf", "aff.", "aff", "sp.", "sp", "spp.", "spp", "indet.", "indet",
    "incertae", "sedis", "hybrid", "x", "?",
}

BINOMIAL_RE = re.compile(r"^([A-Z][a-z]{1,40})\s+([a-z]{2,45})(?:\s+([a-z]{2,45}))?$")


def extract_clean_binomial(raw_name: Optional[str]) -> Optional[str]:
    """
    Extract a clean 'Genus species' binomial from raw scientific name strings
    (stripping authorship, years, subgenera in parentheses, and subspecies trinomials),
    while rejecting open/uncertain fossil nomenclature (cf., aff., sp., ?, OTU codes).
    """
    if not raw_name:
        return None
    s = raw_name.strip()
    if not s or any(ch.isdigit() for ch in s.split()[0]):
        return None

    # Remove dagger symbol for extinct taxa and subgenus parentheses: "Genus (Subgenus) species"
    s = s.replace("†", "").strip()
    s = re.sub(r"\s*\([A-Z][a-z]+\)\s*", " ", s)

    tokens = s.split()
    if len(tokens) < 2:
        return None

    low_tokens = {t.lower().strip(",;()") for t in tokens[:4]}
    if low_tokens & UNCERTAIN_NOMENCLATURE_TOKENS:
        return None
    if "?" in s or "/" in s or "_" in tokens[0]:
        return None

    genus = tokens[0].strip()
    epithet = tokens[1].strip()
    if not (genus[0].isupper() and genus[1:].isalpha() and genus[1:].islower()):
        # Try normalizing case only if purely alphabetic
        if genus.isalpha() and len(genus) >= 2:
            genus = genus.capitalize()
        else:
            return None

    if not (epithet.isalpha() and epithet.islower() and len(epithet) >= 2):
        if epithet.isalpha() and len(epithet) >= 2 and epithet.lower() not in ("sp", "spp", "cf", "aff"):
            epithet = epithet.lower()
        else:
            return None

    candidate = f"{genus} {epithet}"
    return candidate if BINOMIAL_RE.match(candidate) else None


def is_animalia_taxon_path(taxon_path: Optional[str]) -> Optional[bool]:
    """
    Inspect a pipe- or semicolon-delimited taxon path (e.g. from GloBI) and return:
      - True  if explicitly in Kingdom Animalia / Metazoa with no non-animal tokens
      - False if explicitly in a non-animal group (Plantae, Fungi, Bacteria, Viruses, Protozoa...)
      - None  if path is empty/indeterminate (caller must verify against canonical Animalia catalog)
    """
    if not taxon_path:
        return None
    parts = [p.strip().lower() for p in re.split(r"[|>;,/]", taxon_path) if p.strip()]
    if not parts:
        return None
    part_set = set(parts)
    if part_set & NON_ANIMAL_KINGDOM_TOKENS:
        return False
    if part_set & ANIMALIA_SYNONYM_TOKENS:
        return True
    return None


def is_animalia_classification(classification: Iterable[Dict[str, str]]) -> bool:
    """Verify a COL / GBIF / PBDB classification list belongs strictly to Kingdom Animalia."""
    saw_animalia = False
    for node in classification:
        name = (node.get("name") or "").strip().lower()
        rank = (node.get("rank") or "").strip().lower()
        if name in NON_ANIMAL_KINGDOM_TOKENS:
            return False
        if (rank == "kingdom" and name in ANIMALIA_SYNONYM_TOKENS) or name in ANIMALIA_SYNONYM_TOKENS:
            saw_animalia = True
    return saw_animalia


# =============================================================================
# 3. ACYCLIC TAXONOMIC RANK RE-PARENTING ENGINE
# =============================================================================

def normalize_lineage_ranks(raw_lineage: List[Dict[str, str]], fallback_genus: Optional[str] = None) -> List[Tuple[str, str]]:
    """
    Convert a raw top-down taxonomic lineage [{'rank': ..., 'name': ...}, ...] from COL XR,
    PBDB, or GBIF into a strictly ordered, deduplicated list of (RANK, taxon_name) tuples:
      - Filters out unlisted intermediate ranks (infraphylum, parvphylum, megaclass, infraclass,
        parvorder, subtribe, informal, unranked clade) so children seamlessly re-parent to the
        nearest valid ancestor.
      - Enforces strictly increasing RANK_DEPTH so cycles are mathematically impossible.
      - Guarantees ('DOMAIN', 'Eukaryota') -> ('KINGDOM', 'Animalia') at the root and GENUS at leaf.
    """
    cleaned: List[Tuple[str, str]] = [("DOMAIN", "Eukaryota"), ("KINGDOM", "Animalia")]
    current_max_depth = RANK_DEPTH["KINGDOM"]

    for item in raw_lineage:
        raw_rank = (item.get("rank") or "").strip().upper()
        raw_name = (item.get("name") or "").strip()
        if not raw_name or raw_name.upper().startswith("NO_") or "INCERTAE" in raw_name.upper():
            continue
        if raw_name.lower() in ("not assigned", "unassigned", "unknown", "biota", "life"):
            continue
        # Normalize Eukaryota / Animalia variants
        if raw_name.lower() in ("eucarya", "eukarya", "eukaryota"):
            continue
        if raw_name.lower() in ANIMALIA_SYNONYM_TOKENS:
            continue
        if raw_rank not in RANK_DEPTH:
            # Unlisted intermediate rank (e.g. infraphylum, megaclass, infraclass, parvorder) -> skip cleanly
            continue

        depth = RANK_DEPTH[raw_rank]
        # Skip SPECIES or below; species live in animal_species, not taxonomic_groups
        if depth <= current_max_depth:
            continue

        # Clean alphabetic/hyphenated taxon name
        clean_name = re.sub(r"\s*\(.*?\)", "", raw_name).replace("†", "").strip()[:145]
        if not clean_name or len(clean_name) < 2:
            continue

        cleaned.append((raw_rank, clean_name))
        current_max_depth = depth

    if fallback_genus and not any(r == "GENUS" for r, _ in cleaned):
        g_clean = fallback_genus.strip().capitalize()[:145]
        if current_max_depth < RANK_DEPTH["GENUS"]:
            cleaned.append(("GENUS", g_clean))

    return cleaned


# =============================================================================
# 4. CANONICAL TAXON & SYNONYM RESOLVER
# =============================================================================

# Curated paleobiological & taxonomic synonym overrides commonly encountered across PBDB/GloBI/IUCN
KNOWN_SYNONYM_OVERRIDES: Dict[str, str] = {
    "uncia uncia": "Panthera uncia",
    "felis uncia": "Panthera uncia",
    "neovison vison": "Neogale vison",
    "mustela vison": "Neogale vison",
    "puma yagouaroundi": "Herpailurus yagouaroundi",
    "felis concolor": "Puma concolor",
    "canis dirus": "Aenocyon dirus",
    "carcharocles megalodon": "Otodus megalodon",
    "megaselachus megalodon": "Otodus megalodon",
    "carcharodon megalodon": "Otodus megalodon",
    "apatosaurus excelsus": "Brontosaurus excelsus",
    "brontosaurus ajax": "Apatosaurus ajax",
    "stegostoma fasciatum": "Stegostoma tigrinum",
    "manta birostris": "Mobula birostris",
    "manta alfredi": "Mobula alfredi",
    "cheliodonichthys lucerna": "Chelidonichthys lucerna",
    "cheliedonichthys lucerna": "Chelidonichthys lucerna",
    "rana catesbeiana": "Lithobates catesbeianus",
    "bufo marinus": "Rhinella marina",
    "hyla cinerea": "Dryophytes cinereus",
    "dendroica petechia": "Setophaga petechia",
    "strix scandiaca": "Bubo scandiacus",
    "nyctea scandiaca": "Bubo scandiacus",
    "grus canadensis": "Antigone canadensis",
    "casmerodius albus": "Ardea alba",
    "egretta alba": "Ardea alba",
    "anas clypeata": "Spatula clypeata",
    "alca impennis": "Pinguinus impennis",
    "didus ineptus": "Raphus cucullatus",
}


class CanonicalTaxonResolver:
    """
    Resolves scientific names, synonyms, trinomials, external taxon IDs (COL, GBIF, IUCN, PBDB),
    and verified Animalia genera onto canonical species in our catalog.
    """

    def __init__(self) -> None:
        self.canonical_names: Set[str] = set()
        self.synonym_to_canonical: Dict[str, str] = {}
        self.genus_to_canonicals: Dict[str, List[str]] = {}
        self.col_id_to_canonical: Dict[str, str] = {}
        self.gbif_id_to_canonical: Dict[str, str] = {}
        self.iucn_id_to_canonical: Dict[str, str] = {}

    def register_species(
        self,
        canonical_name: str,
        synonyms: Optional[Iterable[str]] = None,
        col_id: Optional[str] = None,
        gbif_id: Optional[int] = None,
        iucn_id: Optional[str] = None,
    ) -> None:
        canon = extract_clean_binomial(canonical_name) or canonical_name.strip()
        self.canonical_names.add(canon)
        self.synonym_to_canonical[canon.lower()] = canon

        genus = canon.split()[0]
        bucket = self.genus_to_canonicals.setdefault(genus.lower(), [])
        if canon not in bucket:
            bucket.append(canon)

        if col_id:
            self.col_id_to_canonical[str(col_id)] = canon
        if gbif_id:
            self.gbif_id_to_canonical[str(gbif_id)] = canon
        if iucn_id:
            self.iucn_id_to_canonical[str(iucn_id)] = canon

        if synonyms:
            for syn in synonyms:
                clean_syn = extract_clean_binomial(syn)
                if clean_syn and clean_syn.lower() not in self.synonym_to_canonical:
                    self.synonym_to_canonical[clean_syn.lower()] = canon
                elif syn and syn.strip():
                    raw_low = syn.strip().lower()
                    if raw_low not in self.synonym_to_canonical:
                        self.synonym_to_canonical[raw_low] = canon

        # Wire curated overrides if target is registered
        for k_low, target in KNOWN_SYNONYM_OVERRIDES.items():
            if target == canon:
                self.synonym_to_canonical[k_low] = canon
            elif k_low == canon.lower() and target.lower() not in self.synonym_to_canonical:
                self.synonym_to_canonical[target.lower()] = canon

    def resolve(
        self,
        raw_name: Optional[str],
        taxon_path: Optional[str] = None,
        allow_genus_fallback: bool = False,
    ) -> Optional[str]:
        """
        Resolve a raw taxon string to a canonical Animalia species name in our catalog.
        Returns None if non-Animalia or unmatched.
        """
        # First check taxon_path gatekeeper if provided
        path_check = is_animalia_taxon_path(taxon_path)
        if path_check is False:
            return None

        if not raw_name:
            return None
        low_raw = raw_name.strip().lower()
        if low_raw in NON_ANIMAL_KINGDOM_TOKENS:
            return None

        if low_raw in self.synonym_to_canonical:
            return self.synonym_to_canonical[low_raw]

        binom = extract_clean_binomial(raw_name)
        if binom:
            b_low = binom.lower()
            if b_low in self.synonym_to_canonical:
                return self.synonym_to_canonical[b_low]
            if b_low in KNOWN_SYNONYM_OVERRIDES:
                mapped = KNOWN_SYNONYM_OVERRIDES[b_low]
                if mapped.lower() in self.synonym_to_canonical:
                    return self.synonym_to_canonical[mapped.lower()]

        if allow_genus_fallback:
            tokens = raw_name.replace("†", "").strip().split()
            if len(tokens) == 1 and tokens[0].isalpha():
                g_low = tokens[0].lower()
                if g_low in self.genus_to_canonicals:
                    return self.genus_to_canonicals[g_low][0]

        return None

    def to_dict(self) -> dict:
        return {
            "canonical_count": len(self.canonical_names),
            "synonym_count": len(self.synonym_to_canonical),
            "synonym_to_canonical": dict(sorted(self.synonym_to_canonical.items())),
            "col_id_to_canonical": self.col_id_to_canonical,
            "gbif_id_to_canonical": self.gbif_id_to_canonical,
            "iucn_id_to_canonical": self.iucn_id_to_canonical,
        }


# =============================================================================
# 5. IUCN GLOBAL ECOSYSTEM TYPOLOGY (GET v2.1) & REGION CONTROLLED VOCABULARIES
# =============================================================================

# Standardized IUCN Global Ecosystem Typology (GET v2.1) Functional Biomes + Paleo-Biomes
IUCN_GET_ECOSYSTEMS: Dict[str, Dict[str, str]] = {
    "T1 Tropical & Subtropical Moist Broadleaf Forests": {
        "realm": "TERRESTRIAL",
        "climate": "TROPICAL",
        "description": "IUCN GET T1 (T1.1–T1.3): Closed-canopy lowland equatorial rainforests, seasonal moist forests, and montane cloud forests supporting dense multi-strata animal guilds.",
    },
    "T2 Temperate & Boreal Forest Ecosystems": {
        "realm": "TERRESTRIAL",
        "climate": "TEMPERATE_BOREAL",
        "description": "IUCN GET T2 (T2.1–T2.6): Northern boreal taiga, temperate deciduous broadleaf woodlands, and mixed conifer forests characterized by strong seasonal phenology.",
    },
    "T4 Savannas, Grasslands & Shrublands": {
        "realm": "TERRESTRIAL",
        "climate": "WIDESPREAD",
        "description": "IUCN GET T4 (T4.1–T4.5): Tropical trophic savannas, Eurasian steppes, and temperate prairies dominated by C3/C4 graminoids, megaherbivores, and cursorial predators.",
    },
    "T5 Deserts & Semi-Arid Xeric Shrublands": {
        "realm": "TERRESTRIAL",
        "climate": "ARID",
        "description": "IUCN GET T5 (T5.1–T5.5): Hyper-arid ergs, stony deserts, and semi-arid thorn scrublands shaped by moisture deficits and nocturnal/fossorial fauna.",
    },
    "T6 Polar, Arctic Tundra & Cryogenic Steppe": {
        "realm": "TERRESTRIAL_POLAR",
        "climate": "POLAR",
        "description": "IUCN GET T6 (T6.1–T6.5): High-latitude permafrost tundra, polar ice sheets, and Pleistocene mammoth steppe-tundra environments.",
    },
    "T3/S1 Montane, Alpine & Subterranean Karst Systems": {
        "realm": "TERRESTRIAL",
        "climate": "WIDESPREAD",
        "description": "IUCN GET T3/T6.4 & S1.1: High-elevation alpine crags, montane shrublands, and subterranean karst cave/aquifer habitats supporting troglobitic specialists.",
    },
    "T7 Intensive Land-Use & Synanthropic Landscapes": {
        "realm": "TERRESTRIAL",
        "climate": "WIDESPREAD",
        "description": "IUCN GET T7 (T7.1–T7.4): Croplands, pastures, orchards, and urban/peri-urban mosaics inhabited by adaptable synanthropic and pollinator species.",
    },
    "F1/F2 Freshwater Rivers, Lakes & Palustrine Wetlands": {
        "realm": "FRESHWATER",
        "climate": "WIDESPREAD",
        "description": "IUCN GET F1, F2 & TF1: Permanent and seasonal lotic river basins, lentic freshwater lakes, inland deltas, marshes, and flooded riparian forests.",
    },
    "MT1/FM1 Coastal, Estuarine & Mangrove Transitional Zones": {
        "realm": "COASTAL_MARINE",
        "climate": "WIDESPREAD",
        "description": "IUCN GET MT1 & FM1: Intertidal rocky and sandy shorelines, brackish river estuaries, tidal mudflats, and tropical mangrove fringes.",
    },
    "M1 Photic Coral Reefs, Kelp & Continental Shelves": {
        "realm": "MARINE",
        "climate": "WIDESPREAD",
        "description": "IUCN GET M1 (M1.1–M1.7): Sunlit neritic continental shelves, seagrass meadows, kelp forests, and biogenic tropical coral reef complexes.",
    },
    "M2/M3 Pelagic Open Ocean & Deep Abyssal Zones": {
        "realm": "MARINE",
        "climate": "WIDESPREAD",
        "description": "IUCN GET M2 & M3: Epipelagic, mesopelagic, bathypelagic, and benthic ocean-basin ecosystems spanning global marine waters.",
    },
    "Paleo-Fluvial Floodplains & Mesozoic Alluvial Basins": {
        "realm": "PALEO_TERRESTRIAL",
        "climate": "PALEO",
        "description": "Phanerozoic continental sedimentary basins, braided fluvial channels, coal swamps, and coastal floodplains preserved in terrestrial fossil formations.",
    },
    "Paleo-Marine Epicontinental Seas & Carbonate Reefs": {
        "realm": "PALEO_MARINE",
        "climate": "PALEO",
        "description": "Ancient epicontinental seaways (such as the Western Interior Seaway and Tethys Ocean), shallow carbonate platforms, and prehistoric marine shelves.",
    },
}

# Controlled Geographic Regions with Landlocked & Climate Tags for Cartesian-Trap Protection
CONTROLLED_REGIONS: Dict[str, Dict[str, object]] = {
    "North America (United States & Atlantic/Pacific Coasts)": {"landlocked": False, "tropical_only": False, "polar_ok": True},
    "North America (Canada & Boreal Shield)": {"landlocked": False, "tropical_only": False, "polar_ok": True},
    "North America (Western Interior & Laramidia Basin)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Mesoamerica, Mexico & Caribbean Basin": {"landlocked": False, "tropical_only": True, "polar_ok": False},
    "South America (Amazonia & Atlantic Brazil)": {"landlocked": False, "tropical_only": True, "polar_ok": False},
    "South America (Andean Cordillera & Pacific Coast)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "South America (Patagonia, Pampas & Southern Cone)": {"landlocked": False, "tropical_only": False, "polar_ok": True},
    "Sub-Saharan Africa (East African Rift & Serengeti)": {"landlocked": False, "tropical_only": True, "polar_ok": False},
    "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Sub-Saharan Africa (Congolian & West African Forests)": {"landlocked": False, "tropical_only": True, "polar_ok": False},
    "Madagascar & Western Indian Ocean Islands": {"landlocked": False, "tropical_only": True, "polar_ok": False},
    "North Africa, Sahara & Atlas Mountains": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Anatolia, Caucasus & Eastern Mediterranean (Türkiye)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Western & Central Europe": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Mediterranean Europe (Iberian, Italian & Balkan Peninsulas)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Northern Europe, British Isles & Fennoscandia": {"landlocked": False, "tropical_only": False, "polar_ok": True},
    "Northern Eurasia, Siberia & Beringia": {"landlocked": False, "tropical_only": False, "polar_ok": True},
    "Central Asia (Gobi Basin, Kazakh Steppe & Mongolia)": {"landlocked": True, "tropical_only": False, "polar_ok": False},
    "East Asia (China, Tibetan Plateau & Korean Peninsula)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "East Asia (Japanese Archipelago)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "South Asia (Indian Subcontinent & Himalayas)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Southeast Asia (Indochina, Sundaland & Philippines)": {"landlocked": False, "tropical_only": True, "polar_ok": False},
    "Australasia (Australia, Tasmania & New Guinea)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Oceania (New Zealand & Pacific Islands)": {"landlocked": False, "tropical_only": False, "polar_ok": False},
    "Antarctica & Circum-Antarctic Southern Ocean": {"landlocked": False, "tropical_only": False, "polar_ok": True},
    "Global Atlantic Ocean Basin": {"landlocked": False, "tropical_only": False, "polar_ok": True, "ocean_only": True},
    "Global Indo-Pacific Ocean Basin": {"landlocked": False, "tropical_only": False, "polar_ok": True, "ocean_only": True},
    "Arctic Ocean & Circumpolar Seas": {"landlocked": False, "tropical_only": False, "polar_ok": True, "ocean_only": True},
    "Cosmopolitan / Multi-Continental Distribution": {"landlocked": False, "tropical_only": False, "polar_ok": True},
}

ISO_TO_CONTROLLED_REGION: Dict[str, str] = {
    "US": "North America (United States & Atlantic/Pacific Coasts)",
    "CA": "North America (Canada & Boreal Shield)",
    "MX": "Mesoamerica, Mexico & Caribbean Basin",
    "CR": "Mesoamerica, Mexico & Caribbean Basin",
    "PA": "Mesoamerica, Mexico & Caribbean Basin",
    "CU": "Mesoamerica, Mexico & Caribbean Basin",
    "BR": "South America (Amazonia & Atlantic Brazil)",
    "CO": "South America (Andean Cordillera & Pacific Coast)",
    "PE": "South America (Andean Cordillera & Pacific Coast)",
    "EC": "South America (Andean Cordillera & Pacific Coast)",
    "BO": "South America (Andean Cordillera & Pacific Coast)",
    "VE": "South America (Amazonia & Atlantic Brazil)",
    "AR": "South America (Patagonia, Pampas & Southern Cone)",
    "CL": "South America (Patagonia, Pampas & Southern Cone)",
    "UY": "South America (Patagonia, Pampas & Southern Cone)",
    "KE": "Sub-Saharan Africa (East African Rift & Serengeti)",
    "TZ": "Sub-Saharan Africa (East African Rift & Serengeti)",
    "UG": "Sub-Saharan Africa (East African Rift & Serengeti)",
    "ET": "Sub-Saharan Africa (East African Rift & Serengeti)",
    "ZA": "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)",
    "NA": "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)",
    "BW": "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)",
    "ZW": "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)",
    "MZ": "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)",
    "CD": "Sub-Saharan Africa (Congolian & West African Forests)",
    "CG": "Sub-Saharan Africa (Congolian & West African Forests)",
    "CM": "Sub-Saharan Africa (Congolian & West African Forests)",
    "GA": "Sub-Saharan Africa (Congolian & West African Forests)",
    "NG": "Sub-Saharan Africa (Congolian & West African Forests)",
    "MG": "Madagascar & Western Indian Ocean Islands",
    "MU": "Madagascar & Western Indian Ocean Islands",
    "EG": "North Africa, Sahara & Atlas Mountains",
    "MA": "North Africa, Sahara & Atlas Mountains",
    "DZ": "North Africa, Sahara & Atlas Mountains",
    "TN": "North Africa, Sahara & Atlas Mountains",
    "TR": "Anatolia, Caucasus & Eastern Mediterranean (Türkiye)",
    "GE": "Anatolia, Caucasus & Eastern Mediterranean (Türkiye)",
    "DE": "Western & Central Europe",
    "FR": "Western & Central Europe",
    "NL": "Western & Central Europe",
    "BE": "Western & Central Europe",
    "CH": "Western & Central Europe",
    "AT": "Western & Central Europe",
    "PL": "Western & Central Europe",
    "ES": "Mediterranean Europe (Iberian, Italian & Balkan Peninsulas)",
    "PT": "Mediterranean Europe (Iberian, Italian & Balkan Peninsulas)",
    "IT": "Mediterranean Europe (Iberian, Italian & Balkan Peninsulas)",
    "GR": "Mediterranean Europe (Iberian, Italian & Balkan Peninsulas)",
    "GB": "Northern Europe, British Isles & Fennoscandia",
    "UK": "Northern Europe, British Isles & Fennoscandia",
    "IE": "Northern Europe, British Isles & Fennoscandia",
    "SE": "Northern Europe, British Isles & Fennoscandia",
    "NO": "Northern Europe, British Isles & Fennoscandia",
    "FI": "Northern Europe, British Isles & Fennoscandia",
    "IS": "Northern Europe, British Isles & Fennoscandia",
    "RU": "Northern Eurasia, Siberia & Beringia",
    "MN": "Central Asia (Gobi Basin, Kazakh Steppe & Mongolia)",
    "KZ": "Central Asia (Gobi Basin, Kazakh Steppe & Mongolia)",
    "UZ": "Central Asia (Gobi Basin, Kazakh Steppe & Mongolia)",
    "CN": "East Asia (China, Tibetan Plateau & Korean Peninsula)",
    "KR": "East Asia (China, Tibetan Plateau & Korean Peninsula)",
    "JP": "East Asia (Japanese Archipelago)",
    "IN": "South Asia (Indian Subcontinent & Himalayas)",
    "NP": "South Asia (Indian Subcontinent & Himalayas)",
    "LK": "South Asia (Indian Subcontinent & Himalayas)",
    "ID": "Southeast Asia (Indochina, Sundaland & Philippines)",
    "MY": "Southeast Asia (Indochina, Sundaland & Philippines)",
    "TH": "Southeast Asia (Indochina, Sundaland & Philippines)",
    "VN": "Southeast Asia (Indochina, Sundaland & Philippines)",
    "PH": "Southeast Asia (Indochina, Sundaland & Philippines)",
    "MM": "Southeast Asia (Indochina, Sundaland & Philippines)",
    "AU": "Australasia (Australia, Tasmania & New Guinea)",
    "PG": "Australasia (Australia, Tasmania & New Guinea)",
    "NZ": "Oceania (New Zealand & Pacific Islands)",
    "AQ": "Antarctica & Circum-Antarctic Southern Ocean",
}


def map_to_iucn_get_ecosystem(raw_hab: Optional[str], class_name: Optional[str], is_extinct: bool) -> str:
    """Crosswalk IUCN Red List habitats, COL/GBIF profiles, Wikidata, Mangal & PBDB paleoenvironments to IUCN GET v2.1."""
    h = (raw_hab or "").lower()

    if is_extinct and any(k in h for k in ("marine", "carbonate", "reef", "offshore", "shallow subtidal", "deep subtidal", "shelf", "pelagic")):
        return "Paleo-Marine Epicontinental Seas & Carbonate Reefs"
    if is_extinct and any(k in h for k in ("fluvial", "terrestrial", "floodplain", "channel", "lacustrine", "alluvial", "deltaic", "mire")):
        return "Paleo-Fluvial Floodplains & Mesozoic Alluvial Basins"

    if any(k in h for k in ("coral", "reef", "neritic", "seagrass", "kelp", "subtidal", "shallow marine", "continental shelf")):
        return "M1 Photic Coral Reefs, Kelp & Continental Shelves"
    if any(k in h for k in ("pelagic", "oceanic", "deep sea", "bathyal", "abyssal", "epipelagic", "mesopelagic", "open ocean", "marine")):
        return "M2/M3 Pelagic Open Ocean & Deep Abyssal Zones"
    if any(k in h for k in ("estuar", "mangrove", "intertidal", "coastal", "brackish", "lagoon", "salt marsh", "mudflat", "shore")):
        return "MT1/FM1 Coastal, Estuarine & Mangrove Transitional Zones"
    if any(k in h for k in ("river", "stream", "lake", "pond", "freshwater", "wetland", "marsh", "swamp", "bog", "fen", "riparian", "fluvial", "lacustrine")):
        return "F1/F2 Freshwater Rivers, Lakes & Palustrine Wetlands"
    if any(k in h for k in ("rainforest", "tropical moist", "tropical forest", "subtropical moist", "jungle", "cloud forest", "evergreen lowland")):
        return "T1 Tropical & Subtropical Moist Broadleaf Forests"
    if any(k in h for k in ("savanna", "grassland", "steppe", "prairie", "pampas", "veld", "shrubland", "chaparral", "Cerrado".lower())):
        return "T4 Savannas, Grasslands & Shrublands"
    if any(k in h for k in ("desert", "arid", "xeric", "semi-arid", "dune", "scrub")):
        return "T5 Deserts & Semi-Arid Xeric Shrublands"
    if any(k in h for k in ("tundra", "polar", "arctic", "antarctic", "sea ice", "ice sheet", "periglacial", "mammoth steppe")):
        return "T6 Polar, Arctic Tundra & Cryogenic Steppe"
    if any(k in h for k in ("cave", "subterranean", "karst", "alpine", "montane", "mountain", "cliff", "rocky peak")):
        return "T3/S1 Montane, Alpine & Subterranean Karst Systems"
    if any(k in h for k in ("urban", "agricultural", "arable", "pasture", "plantation", "garden", "anthropogenic", "synanthropic")):
        return "T7 Intensive Land-Use & Synanthropic Landscapes"
    if any(k in h for k in ("forest", "woodland", "taiga", "boreal", "temperate", "conifer", "deciduous")):
        return "T2 Temperate & Boreal Forest Ecosystems"

    c = (class_name or "").lower()
    if c in ("chondrichthyes", "cephalaspidomorphi", "myxini", "holocephali"):
        return "Paleo-Marine Epicontinental Seas & Carbonate Reefs" if is_extinct else "M2/M3 Pelagic Open Ocean & Deep Abyssal Zones"
    if c in ("actinopterygii", "teleostei", "sarcopterygii", "placodermi"):
        return "Paleo-Marine Epicontinental Seas & Carbonate Reefs" if is_extinct else "F1/F2 Freshwater Rivers, Lakes & Palustrine Wetlands"
    if c == "amphibia":
        return "F1/F2 Freshwater Rivers, Lakes & Palustrine Wetlands"
    if is_extinct:
        return "Paleo-Fluvial Floodplains & Mesozoic Alluvial Basins"
    return "T2 Temperate & Boreal Forest Ecosystems"


def map_to_controlled_region(raw_loc: Optional[str], is_extinct: bool = False) -> str:
    """Map raw ISO codes, countries, formations, and realms into CONTROLLED_REGIONS."""
    if not raw_loc:
        return "North America (Western Interior & Laramidia Basin)" if is_extinct else "Cosmopolitan / Multi-Continental Distribution"
    s = raw_loc.strip()
    up = s.upper()
    if up in ISO_TO_CONTROLLED_REGION:
        return ISO_TO_CONTROLLED_REGION[up]

    low = s.lower()
    if any(k in low for k in ("hell creek", "morrison", "judith river", "dinosaur park", "lance", "wyoming", "montana", "alberta", "south dakota", "utah", "colorado", "kansas", "niobrara")):
        return "North America (Western Interior & Laramidia Basin)"
    if any(k in low for k in ("canada", "ontario", "quebec", "british columbia", "yukon", "nunavut")):
        return "North America (Canada & Boreal Shield)"
    if any(k in low for k in ("united states", "u.s.a", "california", "florida", "texas", "north america", "nearctic")):
        return "North America (United States & Atlantic/Pacific Coasts)"
    if any(k in low for k in ("mexico", "central america", "costa rica", "panama", "caribbean", "cuba", "hispaniola", "west indies", "mesoamerica")):
        return "Mesoamerica, Mexico & Caribbean Basin"
    if any(k in low for k in ("amazon", "brazil", "orinoco", "guiana", "cerrejón", "cerrejon")):
        return "South America (Amazonia & Atlantic Brazil)"
    if any(k in low for k in ("andes", "peru", "ecuador", "galapagos", "galápagos", "colombia", "bolivia")):
        return "South America (Andean Cordillera & Pacific Coast)"
    if any(k in low for k in ("patagonia", "argentina", "chile", "pampas", "uruguay")):
        return "South America (Patagonia, Pampas & Southern Cone)"
    if "south america" in low or "neotrop" in low:
        return "South America (Amazonia & Atlantic Brazil)"
    if any(k in low for k in ("madagascar", "mauritius", "mascarene", "seychelles", "comoros")):
        return "Madagascar & Western Indian Ocean Islands"
    if any(k in low for k in ("sahara", "egypt", "morocco", "algeria", "tunisia", "kem kem", "bahariya", "north africa")):
        return "North Africa, Sahara & Atlas Mountains"
    if any(k in low for k in ("serengeti", "kenya", "tanzania", "ethiopia", "uganda", "east africa", "rift")):
        return "Sub-Saharan Africa (East African Rift & Serengeti)"
    if any(k in low for k in ("south africa", "namibia", "botswana", "kalahari", "okavango", "zimbabwe", "southern africa")):
        return "Sub-Saharan Africa (Southern Africa, Namib & Kalahari)"
    if any(k in low for k in ("congo", "cameroon", "gabon", "west africa", "nigeria")):
        return "Sub-Saharan Africa (Congolian & West African Forests)"
    if "africa" in low or "afrotrop" in low:
        return "Sub-Saharan Africa (East African Rift & Serengeti)"
    if any(k in low for k in ("turkey", "türkiye", "anatolia", "caucasus", "black sea", "levant")):
        return "Anatolia, Caucasus & Eastern Mediterranean (Türkiye)"
    if any(k in low for k in ("spain", "iberia", "portugal", "italy", "greece", "balkan", "mediterranean")):
        return "Mediterranean Europe (Iberian, Italian & Balkan Peninsulas)"
    if any(k in low for k in ("united kingdom", "britain", "england", "scotland", "ireland", "sweden", "norway", "finland", "scandinavia", "iceland")):
        return "Northern Europe, British Isles & Fennoscandia"
    if any(k in low for k in ("germany", "france", "belgium", "flemish", "walloon", "netherlands", "switzerland", "austria", "poland", "solnhofen", "messel", "europe")):
        return "Western & Central Europe"
    if any(k in low for k in ("mongolia", "gobi", "nemegt", "djadochta", "kazakhstan", "central asia")):
        return "Central Asia (Gobi Basin, Kazakh Steppe & Mongolia)"
    if any(k in low for k in ("russia", "siberia", "yakutia", "wrangel", "beringia", "northern eurasia", "palearctic", "holarctic")):
        return "Northern Eurasia, Siberia & Beringia"
    if any(k in low for k in ("japan", "ryukyu", "hokkaido", "honshu")):
        return "East Asia (Japanese Archipelago)"
    if any(k in low for k in ("china", "liaoning", "yixian", "tibet", "sichuan", "korea", "east asia")):
        return "East Asia (China, Tibetan Plateau & Korean Peninsula)"
    if any(k in low for k in ("india", "himalaya", "nepal", "sri lanka", "pakistan", "southern asia", "south asia")):
        return "South Asia (Indian Subcontinent & Himalayas)"
    if any(k in low for k in ("indonesia", "borneo", "sumatra", "java", "komodo", "malaysia", "thailand", "vietnam", "philippines", "indomalaya", "southeast asia")):
        return "Southeast Asia (Indochina, Sundaland & Philippines)"
    if "asia" in low:
        return "East Asia (China, Tibetan Plateau & Korean Peninsula)"
    if any(k in low for k in ("new zealand", "polynesia", "fiji", "hawaii", "pacific islands")):
        return "Oceania (New Zealand & Pacific Islands)"
    if any(k in low for k in ("australia", "tasmania", "queensland", "new guinea", "australasia", "oceania")):
        return "Australasia (Australia, Tasmania & New Guinea)"
    if any(k in low for k in ("antarctica", "southern ocean", "subantarctic")):
        return "Antarctica & Circum-Antarctic Southern Ocean"
    if "arctic" in low:
        return "Arctic Ocean & Circumpolar Seas"
    if "atlantic" in low:
        return "Global Atlantic Ocean Basin"
    if any(k in low for k in ("pacific", "indian ocean", "indo-pacific", "coral sea", "red sea")):
        return "Global Indo-Pacific Ocean Basin"
    return "Cosmopolitan / Multi-Continental Distribution"


def is_ecosystem_region_compatible(ecosystem_name: str, region_name: str) -> bool:
    """
    Prevent the IUCN/GBIF Cartesian-product trap:
    Blocks biologically impossible (ecosystem, region) pairs such as marine reefs in
    landlocked Mongolia, terrestrial forests in open-ocean basins, or polar ice in tropical basins.
    """
    eco_meta = IUCN_GET_ECOSYSTEMS.get(ecosystem_name, {})
    reg_meta = CONTROLLED_REGIONS.get(region_name, {})

    realm = eco_meta.get("realm", "")
    climate = eco_meta.get("climate", "")

    if reg_meta.get("landlocked") and realm in ("MARINE", "COASTAL_MARINE"):
        return False
    if reg_meta.get("ocean_only") and realm in ("TERRESTRIAL", "FRESHWATER", "PALEO_TERRESTRIAL"):
        return False
    if climate == "POLAR" and not reg_meta.get("polar_ok", True):
        return False
    if climate == "TROPICAL" and region_name in (
        "Antarctica & Circum-Antarctic Southern Ocean",
        "Arctic Ocean & Circumpolar Seas",
        "Northern Europe, British Isles & Fennoscandia",
        "Northern Eurasia, Siberia & Beringia",
    ):
        return False
    return True


def map_occurrence_status(establishment_means: Optional[str], occurrence_status: Optional[str]) -> str:
    """Map COL/GBIF/IUCN establishmentMeans & status strings to chk_species_occurrences_status."""
    em = (establishment_means or "").strip().lower()
    st = (occurrence_status or "").strip().lower()
    combined = f"{em} {st}"

    if any(k in combined for k in ("extirpat", "regionally extinct", "formerly", "absent")):
        return "EXTIRPATED"
    if "reintroduc" in combined:
        return "REINTRODUCED"
    if any(k in combined for k in ("introduc", "invasive", "alien", "naturalised", "naturalized", "non-native")):
        return "INTRODUCED"
    if any(k in combined for k in ("questionable", "doubtful", "uncertain")):
        return "QUESTIONABLE"
    if any(k in combined for k in ("probable", "vagrant", "irregular")):
        return "PROBABLE"
    return "CONFIRMED"


# =============================================================================
# 6. ECOLOGICAL INTERACTION & EVIDENCE MAPPER (ANIMALIA <-> ANIMALIA)
# =============================================================================

OBLIGATE_SCAVENGER_GENERA: Set[str] = {
    "gyps", "aegypius", "torgos", "neophron", "gypaetus", "vultur", "sarcoramphus",
    "gymnogyps", "coragyps", "cathartes", "nicrophorus", "sarcophaga", "calliphora",
    "lucilia",
}


def map_interaction_predicate(
    raw_type: Optional[str],
    source_sci: str,
    target_sci: str,
) -> Optional[Tuple[str, bool]]:
    """
    Map GloBI / Mangal predicate to (relationship_type, reverse_direction).
    Strictly rejects noisy/ambiguous co-occurrence predicates ('coOccursWith', 'adjacentTo', 'interactsWith')
    so every edge in ecological_interactions represents a genuine biotic relationship.
    """
    t = (raw_type or "").strip().lower().replace("_", "").replace(" ", "")
    if not t:
        return None

    src_genus = source_sci.split()[0].lower()
    tgt_genus = target_sci.split()[0].lower()

    if t in ("scavenges", "feedsonsaprophytically", "detritivoreof"):
        return "SCAVENGING", False
    if t in ("preyson", "predation", "kills", "eats", "feeds", "feedson"):
        if src_genus in OBLIGATE_SCAVENGER_GENERA and tgt_genus not in ("insecta",):
            return "SCAVENGING", False
        return "PREDATION", False
    if t in ("preyeduponby", "eatenby", "killedby"):
        if tgt_genus in OBLIGATE_SCAVENGER_GENERA:
            return "SCAVENGING", True
        return "PREDATION", True
    if t in (
        "parasiteof", "parasitism", "ectoparasiteof", "endoparasiteof",
        "kleptoparasiteof", "parasitoidof", "parasitoid", "pathogenof",
        "vectorof", "hemiparasiteof", "broodparasiteof", "hashost",
    ):
        return "PARASITISM", False
    if t in (
        "hasparasite", "hasectoparasite", "hasendoparasite", "hasparasitoid",
        "haspathogen", "hasvector", "hostof",
    ):
        return "PARASITISM", True
    if t in ("competeswith", "competition"):
        return "COMPETITION", False
    if t in ("mutualistof", "mutualism", "symbiontof", "symbiosis", "mutualistic"):
        return "MUTUALISM", False
    if t in ("commensalistof", "commensalism", "guestof", "inhabits", "epibiontof", "phoresy"):
        return "COMMENSALISM", False
    if t in ("livedinby", "hostedby"):
        return "COMMENSALISM", True
    if t in ("amensalistof", "amensalism"):
        return "AMENSALISM", False

    # Reject 'cooccurswith', 'interactswith', 'pollinates' (plant-target), 'herbivory' (plant-target)
    return None


def map_evidence_status(
    raw_method: Optional[str],
    citation_text: Optional[str],
    involves_extinct: bool,
) -> str:
    """Map Mangal method & citation clues to chk_ecological_interactions_evidence_status."""
    if involves_extinct:
        return "FOSSIL_EVIDENCE"

    m = f"{raw_method or ''} {citation_text or ''}".lower()
    if any(k in m for k in ("gut content", "stomach", "diet composition", "fecal", "faecal", "scat", "pellet", "regurgitat")):
        return "STOMACH_CONTENT"
    if any(k in m for k in ("isotop", "δ15n", "δ13c", "d15n", "d13c", "fatty acid")):
        return "ISOTOPIC_ANALYSIS"
    if any(k in m for k in ("fossil", "paleo", "palaeo", "bite mark", "coprolite", "pleistocene")):
        return "FOSSIL_EVIDENCE"
    if any(k in m for k in ("field observation", "direct observation", "observed", "camera trap", "visual")):
        return "DIRECT_OBSERVATION"
    if any(k in m for k in ("inferred", "model", "trait-based", "expert", "literature")):
        return "INFERRED"
    return "DIRECT_OBSERVATION"


# =============================================================================
# 7. MULTILINGUAL VERNACULAR NAME & CITATION SANITIZERS
# =============================================================================

ISO_LANG_MAP: Dict[str, str] = {
    "en": "en", "eng": "en", "en-gb": "en", "en-us": "en",
    "tr": "tr", "tur": "tr",
    "es": "es", "spa": "es",
    "fr": "fr", "fra": "fr", "fre": "fr",
    "de": "de", "deu": "de", "ger": "de",
    "pt": "pt", "por": "pt",
    "it": "it", "ita": "it",
    "ru": "ru", "rus": "ru",
    "zh": "zh", "zho": "zh", "chi": "zh", "zh-hans": "zh",
    "ja": "ja", "jpn": "ja",
    "ar": "ar", "ara": "ar",
}


def normalize_lang_code(raw_lang: Optional[str]) -> Optional[str]:
    if not raw_lang:
        return None
    low = raw_lang.strip().lower()
    if low in ISO_LANG_MAP:
        return ISO_LANG_MAP[low]
    base = low.split("-")[0]
    return ISO_LANG_MAP.get(base)


def sanitize_common_name(raw_name: Optional[str], sci_name: str) -> Optional[str]:
    """Clean vernacular name, stripping scientific-name echoes, Wikidata QIDs, and noisy punctuation."""
    if not raw_name:
        return None
    s = re.sub(r"\s+", " ", raw_name).strip()
    if not s or len(s) < 2 or len(s) > 190:
        return None
    if re.match(r"^Q\d+$", s):
        return None
    if s.lower() == sci_name.lower():
        return None
    # Strip trailing parenthetical scientific names if duplicated
    if ";" in s:
        s = s.split(";")[0].strip()
    return s[:195] if len(s) >= 2 else None


def parse_bibtex_citation(bibtex: Optional[str], doi: Optional[str] = None, fallback_author: Optional[str] = None, year: Optional[str] = None) -> Tuple[str, str]:
    """Extract clean (title, citation_details) from a Mangal BibTeX string."""
    if not bibtex:
        base = f"{(fallback_author or 'Mangal Ecological Study').title()} ({year or 'n.d.'})"
        details = f"{base}. DOI: https://doi.org/{doi}" if doi else base
        return f"Mangal Network Study: {base}"[:480], details

    title_m = re.search(r"title\s*=\s*[\{\"](.+?)[\}\"],?", bibtex, flags=re.IGNORECASE | re.DOTALL)
    author_m = re.search(r"author\s*=\s*[\{\"](.+?)[\}\"],?", bibtex, flags=re.IGNORECASE | re.DOTALL)
    year_m = re.search(r"year\s*=\s*[\{\"]?(\d{4})[\}\"]?", bibtex, flags=re.IGNORECASE)

    clean_title = re.sub(r"\s+", " ", title_m.group(1)).strip("{}") if title_m else (fallback_author or "Ecological Food Web Study")
    clean_author = re.sub(r"\s+", " ", author_m.group(1)).strip("{}") if author_m else (fallback_author or "Unknown Author")
    clean_year = year_m.group(1) if year_m else (year or "n.d.")

    short_title = f"{clean_author[:80]} ({clean_year}): {clean_title}"[:480]
    doi_str = f" https://doi.org/{doi}" if doi else ""
    details = f"{clean_author} ({clean_year}). {clean_title}.{doi_str}"
    return short_title, details


def build_unique_source_title(prefix: str, raw_citation: str) -> str:
    """
    Build a deterministic, collision-free VARCHAR(500) title for reference_sources
    even when long citation strings share identical prefixes.
    """
    cleaned = re.sub(r"\s+", " ", raw_citation).strip()
    full = f"{prefix}: {cleaned}"
    if len(full) <= 485:
        return full
    digest = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:8]
    return f"{full[:470]} [{digest}]"
