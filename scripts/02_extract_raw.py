#!/usr/bin/env python3
"""
Stage 2 - Step 1: Multi-Source Animalia-Only Raw Data Extraction (scripts/02_extract_raw.py)
Extracts and reconciles data strictly within Kingdom Animalia (~750 species across 7 balanced groups)
using the recommended 6-source biodiversity, paleobiology & ecological network stack:

1. Catalogue of Life Extended Release (COL XR via ChecklistBank API) -> raw_data/col_species.json
2. GBIF Backbone & Distributions                                     -> raw_data/gbif_species.json
3. IUCN Red List Assessments (IUCN v4 API if IUCN_API_TOKEN set + GBIF IUCN Checklist 53131)
                                                                     -> raw_data/iucn_assessments.json
4. Wikidata SPARQL (multilingual names + cross-DB IDs)               -> raw_data/wikidata_species.json
5. Canonical Taxon & Synonym Crosswalk                               -> raw_data/synonym_crosswalk.json
6. Paleobiology Database (PBDB v1.2 deep-time lineages & fossils)    -> raw_data/pbdb_occurrences.json
7. GloBI (server- & path-filtered to Kingdom Animalia)               -> raw_data/globi_interactions.json
8. Mangal v2 (food-web graphs, stomach/field methods & BibTeX refs)  -> raw_data/mangal_interactions.json

All raw responses are persisted under raw_data/*.json so 03_transform_load.py runs 100% offline.
"""

from __future__ import annotations

import concurrent.futures
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from etl_common import (
    CanonicalTaxonResolver,
    extract_clean_binomial,
    is_animalia_classification,
    is_animalia_taxon_path,
    normalize_lang_code,
)

RAW_DIR = Path(__file__).resolve().parent.parent / "raw_data"
RAW_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENT = "NetdexBiodiversityETL/3.0 (Academic DBMS Project; mailto:netdex@example.org)"

CURATED_EXTANT_SPECIES = [
    # --- MAMMALIA (Mammals) ---
    "Panthera leo", "Panthera tigris", "Panthera onca", "Panthera pardus", "Panthera uncia",
    "Acinonyx jubatus", "Puma concolor", "Lynx lynx", "Lynx rufus", "Lynx pardinus",
    "Caracal caracal", "Leptailurus serval", "Felis catus", "Felis silvestris", "Felis margarita",
    "Prionailurus bengalensis", "Prionailurus viverrinus", "Neofelis nebulosa", "Leopardus pardalis", "Herpailurus yagouaroundi",
    "Canis lupus", "Canis latrans", "Canis aureus", "Canis simensis", "Lycaon pictus",
    "Cuon alpinus", "Vulpes vulpes", "Vulpes lagopus", "Vulpes zerda", "Nyctereutes procyonoides",
    "Chrysocyon brachyurus", "Octocyon megalotis", "Urocyon cinereoargenteus", "Ursus arctos", "Ursus maritimus",
    "Ursus americanus", "Ursus thibetanus", "Tremarctos ornatus", "Melursus ursinus", "Helarctos malayanus",
    "Ailuropoda melanoleuca", "Ailurus fulgens", "Crocuta crocuta", "Hyaena hyaena", "Proteles cristata",
    "Suricata suricatta", "Mungos mungo", "Herpestes ichneumon", "Genetta genetta", "Paradoxurus hermaphroditus",
    "Arctictis binturong", "Mustela erminea", "Mustela nivalis", "Mustela putorius", "Neovison vison",
    "Martes martes", "Martes foina", "Martes zibellina", "Gulo gulo", "Meles meles",
    "Mellivora capensis", "Taxidea taxus", "Lutra lutra", "Lontra canadensis", "Pteronura brasiliensis",
    "Enhydra lutris", "Procyon lotor", "Nasua nasua", "Potos flavus", "Mephitis mephitis",
    "Odobenus rosmarus", "Zalophus californianus", "Eumetopias jubatus", "Arctocephalus pusillus", "Phoca vitulina",
    "Halichoerus grypus", "Mirounga leonina", "Mirounga angustirostris", "Hydrurga leptonyx", "Leptonychotes weddellii",
    "Loxodonta africana", "Loxodonta cyclotis", "Elephas maximus", "Ceratotherium simum", "Diceros bicornis",
    "Rhinoceros unicornis", "Tapirus terrestris", "Tapirus indicus", "Equus quagga", "Equus grevyi",
    "Equus caballus", "Equus asinus", "Equus hemionus", "Hippopotamus amphibius", "Choeropsis liberiensis",
    "Sus scrofa", "Phacochoerus africanus", "Potamochoerus larvatus", "Babyrousa babyrussa", "Pecari tajacu",
    "Camelus dromedarius", "Camelus bactrianus", "Lama glama", "Vicugna pacos", "Vicugna vicugna",
    "Giraffa camelopardalis", "Okapia johnstoni", "Cervus elaphus", "Cervus canadensis", "Dama dama",
    "Capreolus capreolus", "Alces alces", "Rangifer tarandus", "Odocoileus virginianus", "Odocoileus hemionus",
    "Muntiacus muntjak", "Moschus moschiferus", "Syncerus caffer", "Bos taurus", "Bos grunniens",
    "Bos gaurus", "Bison bison", "Bison bonasus", "Bubalus bubalis", "Taurotragus oryx",
    "Tragelaphus strepsiceros", "Connochaetes taurinus", "Alcelaphus buselaphus", "Damaliscus lunatus", "Hippotragus niger",
    "Oryx gazella", "Addax nasomaculatus", "Kobus ellipsiprymnus", "Aepyceros melampus", "Antidorcas marsupialis",
    "Gazella dorcas", "Nanger granti", "Saiga tatarica", "Rupicapra rupicapra", "Oreamnos americanus",
    "Ovibos moschatus", "Capra aegagrus", "Capra ibex", "Ovis aries", "Ovis canadensis",
    "Antilocapra americana", "Balaenoptera musculus", "Balaenoptera physalus", "Balaenoptera acutorostrata", "Megaptera novaeangliae",
    "Balaena mysticetus", "Eschrichtius robustus", "Physeter macrocephalus", "Monodon monoceros", "Delphinapterus leucas",
    "Orcinus orca", "Globicephala melas", "Tursiops truncatus", "Delphinus delphis", "Stenella coeruleoalba",
    "Phocoena phocoena", "Inia geoffrensis", "Trichechus manatus", "Dugong dugon", "Homo sapiens",
    "Pan troglodytes", "Pan paniscus", "Gorilla gorilla", "Pongo pygmaeus", "Pongo abelii",
    "Hylobates lar", "Symphalangus syndactylus", "Papio anubis", "Papio hamadryas", "Mandrillus sphinx",
    "Theropithecus gelada", "Macaca mulatta", "Macaca fuscata", "Macaca sylvanus", "Nasalis larvatus",
    "Colobus guereza", "Alouatta seniculus", "Ateles geoffroyi", "Cebus capucinus", "Saimiri sciureus",
    "Callithrix jacchus", "Leontopithecus rosalia", "Lemur catta", "Varecia variegata", "Indri indri",
    "Daubentonia madagascariensis", "Nycticebus coucang", "Galago senegalensis", "Carlito syrichta", "Castor fiber",
    "Castor canadensis", "Sciurus vulgaris", "Sciurus carolinensis", "Marmota marmota", "Marmota monax",
    "Cynomys ludovicianus", "Tamias striatus", "Pteromys volans", "Hydrochoerus hydrochaeris", "Cavia porcellus",
    "Chinchilla lanigera", "Dolichotis patagonum", "Dasyprocta punctata", "Hystrix cristata", "Erethizon dorsatum",
    "Mus musculus", "Rattus norvegicus", "Rattus rattus", "Cricetus cricetus", "Mesocricetus auratus",
    "Lemmus lemmus", "Ondatra zibethicus", "Arvicola amphibius", "Myocastor coypus", "Jaculus jaculus",
    "Heterocephalus glaber", "Lepus europaeus", "Lepus timidus", "Lepus americanus", "Lepus californicus",
    "Oryctolagus cuniculus", "Sylvilagus floridanus", "Ochotona princeps", "Erinaceus europaeus", "Sorex araneus",
    "Talpa europaea", "Condylura cristata", "Pteropus vampyrus", "Rousettus aegyptiacus", "Desmodus rotundus",
    "Myotis myotis", "Pipistrellus pipistrellus", "Tadarida brasiliensis", "Orycteropus afer", "Procavia capensis",
    "Manis javanica", "Smutsia temminckii", "Bradypus tridactylus", "Choloepus didactylus", "Myrmecophaga tridactyla",
    "Tamandua tetradactyla", "Dasypus novemcinctus", "Priodontes maximus", "Tolypeutes matacus", "Ornithorhynchus anatinus",
    "Tachyglossus aculeatus", "Macropus giganteus", "Osphranter rufus", "Phascolarctos cinereus", "Vombatus ursinus",
    "Sarcophilus harrisii", "Dasyurus maculatus", "Trichosurus vulpecula", "Petaurus breviceps", "Didelphis virginiana",

    # --- AVES (Birds) ---
    "Aquila chrysaetos", "Aquila heliaca", "Aquila nipalensis", "Haliaeetus leucocephalus", "Haliaeetus albicilla",
    "Haliaeetus pelagicus", "Harpia harpyja", "Pithecophaga jefferyi", "Stephanoaetus coronatus", "Polemaetus bellicosus",
    "Accipiter gentilis", "Accipiter nisus", "Accipiter cooperii", "Buteo buteo", "Buteo jamaicensis",
    "Buteo lagopus", "Circus aeruginosus", "Circus cyaneus", "Milvus milvus", "Milvus migrans",
    "Elanus caeruleus", "Pernis apivorus", "Gypaetus barbatus", "Gyps fulvus", "Gyps africanus",
    "Aegypius monachus", "Neophron percnopterus", "Torgos tracheliotos", "Pandion haliaetus", "Sagittarius serpentarius",
    "Vultur gryphus", "Sarcoramphus papa", "Gymnogyps californianus", "Coragyps atratus", "Cathartes aura",
    "Falco peregrinus", "Falco tinnunculus", "Falco rusticolus", "Falco cherrug", "Falco columbarius",
    "Falco subbuteo", "Falco sparverius", "Caracara plancus", "Bubo bubo", "Bubo scandiacus",
    "Bubo virginianus", "Strix aluco", "Strix varia", "Strix nebulosa", "Asio otus",
    "Asio flammeus", "Athene noctua", "Athene cunicularia", "Glaucidium passerinum", "Tyto alba",
    "Struthio camelus", "Rhea americana", "Casuarius casuarius", "Dromaius novaehollandiae", "Apteryx mantelli",
    "Aptenodytes forsteri", "Aptenodytes patagonicus", "Pygoscelis adeliae", "Pygoscelis papua", "Pygoscelis antarcticus",
    "Spheniscus demersus", "Spheniscus humboldti", "Spheniscus magellanicus", "Spheniscus mendiculus", "Eudyptula minor",
    "Eudyptes chrysolophus", "Gavia immer", "Podiceps cristatus", "Tachybaptus ruficollis", "Diomedea exulans",
    "Phoebastria immutabilis", "Macronectes giganteus", "Fulmarus glacialis", "Puffinus puffinus", "Pelecanus onocrotalus",
    "Pelecanus crispus", "Pelecanus occidentalis", "Morus bassanus", "Sula nebouxii", "Phalacrocorax carbo",
    "Anhinga anhinga", "Fregata magnificens", "Ardea cinerea", "Ardea herodias", "Ardea alba",
    "Egretta garzetta", "Bubulcus ibis", "Nycticorax nycticorax", "Botaurus stellaris", "Balaeniceps rex",
    "Ciconia ciconia", "Ciconia nigra", "Leptoptilos crumenifer", "Ephippiorhynchus senegalensis", "Mycteria americana",
    "Threskiornis aethiopicus", "Eudocimus ruber", "Platalea leucorodia", "Phoenicopterus roseus", "Phoenicopterus ruber",
    "Cygnus olor", "Cygnus cygnus", "Cygnus atratus", "Anser anser", "Anser albifrons",
    "Branta canadensis", "Branta bernicla", "Tadorna tadorna", "Anas platyrhynchos", "Anas crecca",
    "Anas acuta", "Spatula clypeata", "Aix sponsa", "Aix galericulata", "Aythya ferina",
    "Aythya fuligula", "Somateria mollissima", "Bucephala clangula", "Mergus merganser", "Gallus gallus",
    "Phasianus colchicus", "Pavo cristatus", "Coturnix coturnix", "Alectoris chukar", "Perdix perdix",
    "Meleagris gallopavo", "Tetrao urogallus", "Lyrurus tetrix", "Lagopus muta", "Numida meleagris",
    "Grus grus", "Grus japonensis", "Antigone canadensis", "Balearica regulorum", "Fulica atra",
    "Gallinula chloropus", "Rallus aquaticus", "Porphyrio porphyrio", "Otis tarda", "Chlamydotis undulata",
    "Haematopus ostralegus", "Recurvirostra avosetta", "Himantopus himantopus", "Vanellus vanellus", "Pluvialis apricaria",
    "Charadrius hiaticula", "Scolopax rusticola", "Gallinago gallinago", "Numenius arquata", "Limosa limosa",
    "Tringa totanus", "Actitis hypoleucos", "Calidris alpina", "Philomachus pugnax", "Larus argentatus",
    "Larus marinus", "Larus canus", "Chroicocephalus ridibundus", "Rissa tridactyla", "Sterna hirundo",
    "Sternula albifrons", "Uria aalge", "Alca torda", "Fratercula arctica", "Columba livia",
    "Columba palumbus", "Streptopelia decaocto", "Streptopelia turtur", "Goura victoria", "Ara ararauna",
    "Ara macao", "Anodorhynchus hyacinthinus", "Psittacus erithacus", "Melopsittacus undulatus", "Nymphicus hollandicus",
    "Cacatua galerita", "Strigops habroptila", "Nestor notabilis", "Cuculus canorus", "Geococcyx californianus",
    "Caprimulgus europaeus", "Apus apus", "Archilochus colubris", "Mellisuga helenae", "Pharomachrus mocinno",
    "Alcedo atthis", "Megaceryle alcyon", "Dacelo novaeguineae", "Merops apiaster", "Coracias garrulus",
    "Upupa epops", "Buceros bicornis", "Bucorvus leadbeateri", "Ramphastos toco", "Picus viridis",
    "Dendrocopos major", "Dryocopus martius", "Alauda arvensis", "Hirundo rustica", "Delichon urbicum",
    "Motacilla alba", "Erithacus rubecula", "Luscinia megarhynchos", "Turdus merula", "Turdus migratorius",
    "Turdus philomelos", "Sylvia atricapilla", "Phylloscopus collybita", "Regulus regulus", "Troglodytes troglodytes",
    "Cinclus cinclus", "Parus major", "Cyanistes caeruleus", "Sitta europaea", "Certhia familiaris",
    "Lanius collurio", "Lanius excubitor", "Oriolus oriolus", "Garrulus glandarius", "Pica pica",
    "Corvus monedula", "Corvus frugilegus", "Corvus corone", "Corvus corax", "Corvus brachyrhynchos",
    "Sturnus vulgaris", "Buphagus erythrorhynchus", "Passer domesticus", "Passer montanus", "Fringilla coelebs",
    "Carduelis carduelis", "Chloris chloris", "Pyrrhula pyrrhula", "Loxia curvirostra", "Serinus canaria",
    "Emberiza citrinella", "Cardinalis cardinalis", "Cyanocitta cristata", "Taeniopygia guttata", "Paradisaea apoda",

    # --- REPTILIA (Reptiles) ---
    "Caretta caretta", "Chelonia mydas", "Dermochelys coriacea", "Eretmochelys imbricata", "Lepidochelys kempii",
    "Lepidochelys olivacea", "Natator depressus", "Chelydra serpentina", "Macrochelys temminckii", "Chrysemys picta",
    "Trachemys scripta", "Emys orbicularis", "Terrapene carolina", "Testudo graeca", "Testudo hermanni",
    "Testudo horsfieldii", "Centrochelys sulcata", "Stigmochelys pardalis", "Aldabrachelys gigantea", "Chelonoidis niger",
    "Gopherus agassizii", "Malacochersus tornieri", "Astrochelys radiata", "Chelus fimbriata", "Pelomedusa subrufa",
    "Apalone spinifera", "Trionyx triunguis", "Carettochelys insculpta", "Crocodylus niloticus", "Crocodylus porosus",
    "Crocodylus acutus", "Crocodylus rhombifer", "Crocodylus siamensis", "Crocodylus johnstoni", "Crocodylus palustris",
    "Mecistops cataphractus", "Osteolaemus tetraspis", "Alligator mississippiensis", "Alligator sinensis", "Caiman crocodilus",
    "Caiman yacare", "Melanosuchus niger", "Paleosuchus palpebrosus", "Gavialis gangeticus", "Tomistoma schlegelii",
    "Sphenodon punctatus", "Varanus komodoensis", "Varanus salvator", "Varanus niloticus", "Varanus giganteus",
    "Varanus griseus", "Varanus exanthematicus", "Heloderma suspectum", "Heloderma horridum", "Iguana iguana",
    "Amblyrhynchus cristatus", "Conolophus subcristatus", "Cyclura cornuta", "Basiliscus plumifrons", "Basiliscus basiliscus",
    "Anolis carolinensis", "Anolis sagrei", "Pogona vitticeps", "Chlamydosaurus kingii", "Moloch horridus",
    "Hydrosaurus amboinensis", "Draco volans", "Agama agama", "Uromastyx aegyptia", "Chamaeleo chamaeleon",
    "Chamaeleo calyptratus", "Furcifer pardalis", "Trioceros jacksonii", "Brookesia micra", "Gekko gecko",
    "Eublepharis macularius", "Correlophus ciliatus", "Phelsuma madagascariensis", "Hemidactylus frenatus", "Tarentola mauritanica",
    "Lacerta agilis", "Lacerta viridis", "Timon lepidus", "Podarcis muralis", "Zootoca vivipara",
    "Tupinambis teguixin", "Salvator merianae", "Tiliqua scincoides", "Corucia zebrata", "Scincus scincus",
    "Anguis fragilis", "Pseudopus apodus", "Amphisbaena alba", "Python bivittatus", "Python reticulatus",
    "Python regius", "Python sebae", "Morelia viridis", "Morelia spilota", "Eunectes murinus",
    "Eunectes notaeus", "Boa constrictor", "Corallus caninus", "Epicrates cenchria", "Charina bottae",
    "Ophiophagus hannah", "Naja naja", "Naja kaouthia", "Naja haje", "Naja nigricollis",
    "Naja mossambica", "Dendroaspis polylepis", "Dendroaspis angusticeps", "Bungarus fasciatus", "Bungarus caeruleus",
    "Oxyuranus microlepidotus", "Oxyuranus scutellatus", "Pseudonaja textilis", "Notechis scutatus", "Acanthophis antarcticus",
    "Micrurus fulvius", "Hydrophis platurus", "Laticauda colubrina", "Vipera berus", "Vipera aspis",
    "Vipera ammodytes", "Daboia russelii", "Bitis arietans", "Bitis gabonica", "Bitis nasicornis",
    "Echis carinatus", "Cerastes cerastes", "Crotalus atrox", "Crotalus adamanteus", "Crotalus horridus",
    "Crotalus viridis", "Crotalus cerastes", "Sistrurus miliarius", "Agkistrodon contortrix", "Agkistrodon piscivorus",
    "Bothrops asper", "Bothrops atrox", "Bothriechis schlegelii", "Lachesis muta", "Trimeresurus albolabris",
    "Natrix natrix", "Natrix tessellata", "Thamnophis sirtalis", "Pantherophis guttatus", "Pantherophis obsoletus",
    "Lampropeltis getula", "Lampropeltis triangulum", "Coluber constrictor", "Dispholidus typus", "Ahaetulla nasuta",
    "Chrysopelea ornata", "Dasypeltis scabra", "Heterodon platirhinos",

    # --- AMPHIBIA (Amphibians) ---
    "Salamandra salamandra", "Salamandra atra", "Triturus cristatus", "Lissotriton vulgaris", "Ichthyosaura alpestris",
    "Pleurodeles waltl", "Calotriton asper", "Notophthalmus viridescens", "Taricha granulosa", "Cynops pyrrhogaster",
    "Ambystoma mexicanum", "Ambystoma tigrinum", "Ambystoma maculatum", "Ambystoma opacum", "Dicamptodon tenebrosus",
    "Andrias japonicus", "Andrias davidianus", "Cryptobranchus alleganiensis", "Proteus anguinus", "Necturus maculosus",
    "Siren lacertina", "Amphiuma means", "Plethodon cinereus", "Ensatina eschscholtzii", "Aneides lugubris",
    "Eurycea bislineata", "Gyrinophilus porphyriticus", "Desmognathus fuscus", "Bolitoglossa mexicana", "Hynobius leechii",
    "Rana temporaria", "Rana arvalis", "Rana dalmatina", "Lithobates catesbeianus", "Lithobates clamitans",
    "Lithobates pipiens", "Lithobates sylvaticus", "Pelophylax esculentus", "Pelophylax ridibundus", "Pelophylax lessonae",
    "Pyxicephalus adspersus", "Conraua goliath", "Ceratophrys cornuta", "Ceratophrys cranwelli", "Lepidobatrachus laevis",
    "Bufo bufo", "Bufotes viridis", "Epidalea calamita", "Anaxyrus americanus", "Anaxyrus boreas",
    "Rhinella marina", "Incilius valliceps", "Atelopus zeteki", "Melanophryniscus stelzneri", "Hyla arborea",
    "Dryophytes cinereus", "Dryophytes versicolor", "Pseudacris crucifer", "Agalychnis callidryas", "Phyllomedusa bicolor",
    "Litoria caerulea", "Litoria infrafrenata", "Osteopilus septentrionalis", "Trachycephalus resinifictrix", "Dendrobates tinctorius",
    "Dendrobates auratus", "Dendrobates leucomelas", "Oophaga pumilio", "Phyllobates terribilis", "Phyllobates bicolor",
    "Ranitomeya imitator", "Epipedobates tricolor", "Mantella aurantiaca", "Mantella baroni", "Bombina bombina",
    "Bombina variegata", "Bombina orientalis", "Alytes obstetricans", "Alytes cisternasii", "Discoglossus pictus",
    "Xenopus laevis", "Xenopus tropicalis", "Pipa pipa", "Pelobates fuscus", "Scaphiopus holbrookii",
    "Spea multiplicata", "Megophrys nasuta", "Leptobrachium hasseltii", "Rhacophorus nigropalmatus", "Polypedates leucomystax",
    "Chiromantis xerampelina", "Boophis madagascariensis", "Dyscophus antongilii", "Kaloula pulchra", "Gastrophryne carolinensis",
    "Breviceps macrops", "Breviceps adspersus", "Rhinoderma darwinii", "Rheobatrachus silus", "Ascaphus truei",
    "Leiopelma hochstetteri", "Hyperolius marmoratus", "Kassina senegalensis", "Leptodactylus pentadactylus", "Eleutherodactylus coqui",
    "Nasikabatrachus sahyadrensis", "Ichthyophis glutinosus", "Typhlonectes natans", "Siphonops annulatus", "Gymnopis multiplicata",

    # --- FISHES (Actinopterygii, Chondrichthyes, Sarcopterygii) ---
    "Carcharodon carcharias", "Galeocerdo cuvier", "Carcharhinus leucas", "Carcharhinus limbatus", "Carcharhinus melanopterus",
    "Carcharhinus longimanus", "Prionace glauca", "Negaprion brevirostris", "Sphyrna mokarran", "Sphyrna lewini",
    "Sphyrna zygaena", "Isurus oxyrinchus", "Lamna nasus", "Cetorhinus maximus", "Alopias vulpinus",
    "Carcharias taurus", "Rhincodon typus", "Ginglymostoma cirratum", "Stegostoma tigrinum", "Chiloscyllium punctatum",
    "Scyliorhinus canicula", "Triakis semifasciata", "Galeorhinus galeus", "Mustelus canis", "Squalus acanthias",
    "Somniosus microcephalus", "Isistius brasiliensis", "Pristiophorus cirratus", "Squatina squatina", "Heterodontus francisci",
    "Mobula birostris", "Mobula alfredi", "Aetobatus narinari", "Myliobatis aquila", "Pteroplatytrygon violacea",
    "Dasyatis pastinaca", "Bathytoshia centroura", "Taeniura lymma", "Potamotrygon motoro", "Pristis pristis",
    "Pristis pectinata", "Raja clavata", "Dipturus batis", "Torpedo marmorata", "Chimaera monstrosa",
    "Latimeria chalumnae", "Neoceratodus forsteri", "Protopterus annectens", "Lepidosiren paradoxa", "Acipenser sturio",
    "Acipenser gueldenstaedtii", "Huso huso", "Polyodon spathula", "Lepisosteus osseus", "Atractosteus spatula",
    "Amia calva", "Arapaima gigas", "Osteoglossum bicirrhosum", "Pantodon buchholzi", "Gnathonemus petersii",
    "Anguilla anguilla", "Anguilla rostrata", "Anguilla japonica", "Conger conger", "Muraena helena",
    "Gymnothorax javanicus", "Clupea harengus", "Sardina pilchardus", "Engraulis encrasicolus", "Alosa sapidissima",
    "Cyprinus carpio", "Carassius auratus", "Carassius carassius", "Danio rerio", "Abramis brama",
    "Rutilus rutilus", "Tinca tinca", "Barbus barbus", "Ctenopharyngodon idella", "Hypophthalmichthys molitrix",
    "Electrophorus electricus", "Pygocentrus nattereri", "Serrasalmus rhombeus", "Colossoma macropomum", "Paracheirodon innesi",
    "Astyanax mexicanus", "Hydrocynus vittatus", "Silurus glanis", "Ictalurus punctatus", "Ameiurus nebulosus",
    "Clarias gariepinus", "Pangasianodon hypophthalmus", "Hypostomus plecostomus", "Corydoras aeneus", "Malapterurus electricus",
    "Esox lucius", "Esox masquinongy", "Salmo salar", "Salmo trutta", "Oncorhynchus mykiss",
    "Oncorhynchus nerka", "Oncorhynchus tshawytscha", "Oncorhynchus kisutch", "Oncorhynchus keta", "Salvelinus fontinalis",
    "Salvelinus alpinus", "Coregonus lavaretus", "Thymallus thymallus", "Osmerus eperlanus", "Gadus morhua",
    "Melanogrammus aeglefinus", "Pollachius virens", "Merluccius merluccius", "Lota lota", "Lophius piscatorius",
    "Antennarius striatus", "Exocoetus volitans", "Belone belone", "Poecilia reticulata", "Gambusia affinis",
    "Xiphophorus hellerii", "Fundulus heteroclitus", "Gasterosteus aculeatus", "Hippocampus hippocampus", "Hippocampus guttulatus",
    "Hippocampus kuda", "Syngnathus acus", "Phyllopteryx taeniolatus", "Pterois volitans", "Pterois miles",
    "Scorpaena scrofa", "Synanceia verrucosa", "Sebastes norvegicus", "Chelidonichthys lucerna", "Cottus gobio",
    "Cyclopterus lumpus", "Dicentrarchus labrax", "Morone saxatilis", "Epinephelus marginatus", "Epinephelus itajara",
    "Micropterus salmoides", "Micropterus dolomieu", "Lepomis macrochirus", "Pomoxis nigromaculatus", "Perca fluviatilis",
    "Perca flavescens", "Sander lucioperca", "Sander vitreus", "Pomatomus saltatrix", "Echeneis naucrates",
    "Coryphaena hippurus", "Caranx ignobilis", "Seriola dumerili", "Trachurus trachurus", "Lutjanus campechanus",
    "Sparus aurata", "Dentex dentex", "Mullus surmuletus", "Toxotes jaculatrix", "Chaetodon auriga",
    "Pomacanthus imperator", "Oreochromis niloticus", "Pterophyllum scalare", "Symphysodon aequifasciatus", "Astronotus ocellatus",
    "Amphiprion ocellaris", "Amphiprion percula", "Chromis viridis", "Labrus bergylta", "Cheilinus undulatus",
    "Thalassoma bifasciatum", "Sparisoma cretense", "Ammodytes tobianus", "Gobius niger", "Periophthalmus barbarus",
    "Acanthurus triostegus", "Paracanthurus hepatus", "Zebrasoma flavescens", "Sphyraena barracuda", "Sphyraena sphyraena",
    "Xiphias gladius", "Istiophorus platypterus", "Makaira nigricans", "Scomber scombrus", "Thunnus thynnus",
    "Thunnus albacares", "Thunnus obesus", "Katsuwonus pelamis", "Anabas testudineus", "Betta splendens",
    "Osphronemus goramy", "Channa argus", "Channa micropeltes", "Scophthalmus maximus", "Pleuronectes platessa",
    "Solea solea", "Hippoglossus hippoglossus", "Balistes capriscus", "Rhinecanthus aculeatus", "Ostracion cubicus",
    "Tetraodon lineatus", "Takifugu rubripes", "Diodon holocanthus", "Mola mola", "Regalecus glesne",

    # --- INSECTA (Insects) ---
    "Apis mellifera", "Apis cerana", "Apis dorsata", "Apis florea", "Bombus terrestris",
    "Bombus lapidarius", "Bombus pascuorum", "Bombus impatiens", "Xylocopa violacea", "Xylocopa virginica",
    "Megachile rotundata", "Osmia bicornis", "Anthophora plumipes", "Vespa crabro", "Vespa mandarinia",
    "Vespa velutina", "Vespa orientalis", "Vespula vulgaris", "Vespula germanica", "Dolichovespula media",
    "Polistes dominula", "Polistes fuscatus", "Sceliphron destillatorius", "Sphecius speciosus", "Pepsis grossa",
    "Ampulex compressa", "Formica rufa", "Formica polyctena", "Lasius niger", "Lasius flavus",
    "Camponotus pennsylvanicus", "Camponotus ligniperda", "Atta cephalotes", "Atta sexdens", "Acromyrmex octospinosus",
    "Oecophylla smaragdina", "Solenopsis invicta", "Solenopsis geminata", "Monomorium pharaonis", "Linepithema humile",
    "Myrmecia gulosa", "Paraponera clavata", "Eciton burchellii", "Dorylus nigricans", "Pogonomyrmex barbatus",
    "Mutilla europaea", "Chrysis ignita", "Trichogramma evanescens", "Cotesia glomerata", "Aphidius colemani",
    "Encarsia formosa", "Ichneumon extensorius", "Rhyssa persuasoria", "Danaus plexippus", "Danaus chrysippus",
    "Papilio machaon", "Papilio glaucus", "Papilio demoleus", "Iphiclides podalirius", "Parnassius apollo",
    "Ornithoptera alexandrae", "Trogonoptera brookiana", "Pieris brassicae", "Pieris rapae", "Anthocharis cardamines",
    "Gonepteryx rhamni", "Colias croceus", "Vanessa atalanta", "Vanessa cardui", "Aglais io",
    "Aglais urticae", "Nymphalis antiopa", "Polygonia c-album", "Argynnis paphia", "Charaxes jasius",
    "Morpho menelaus", "Morpho peleides", "Caligo memnon", "Heliconius melpomene", "Heliconius erato",
    "Lycaena phlaeas", "Polyommatus icarus", "Celastrina argiolus", "Bombyx mori", "Actias luna",
    "Saturnia pyri", "Saturnia pavonia", "Attacus atlas", "Antheraea polyphemus", "Acherontia atropos",
    "Sphinx ligustri", "Manduca sexta", "Manduca quinquemaculata", "Macroglossum stellatarum", "Deilephila elpenor",
    "Hyles euphorbiae", "Arctia caja", "Lymantria dispar", "Thaumetopoea pityocampa", "Cydia pomonella",
    "Galleria mellonella", "Plodia interpunctella", "Helicoverpa armigera", "Spodoptera frugiperda", "Agrotis ipsilon",
    "Tineola bisselliella", "Coccinella septempunctata", "Harmonia axyridis", "Adalia bipunctata", "Hippodamia convergens",
    "Lucanus cervus", "Dorcus parallelipipedus", "Oryctes nasicornis", "Dynastes hercules", "Dynastes tityus",
    "Chalcosoma atlas", "Megasoma elephas", "Goliathus goliatus", "Cetonia aurata", "Scarabaeus sacer",
    "Melolontha melolontha", "Popillia japonica", "Geotrupes stercorarius", "Onthophagus taurus", "Carabus auratus",
    "Carabus violaceus", "Calosoma sycophanta", "Cicindela campestris", "Brachinus crepitans", "Dytiscus marginalis",
    "Hydrophilus piceus", "Gyrinus natator", "Lampyris noctiluca", "Photinus pyralis", "Cantharis rustica",
    "Lytta vesicatoria", "Tenebrio molitor", "Zophobas morio", "Tribolium castaneum", "Cerambyx cerdo",
    "Rosalia alpina", "Anoplophora glabripennis", "Monochamus galloprovincialis", "Leptinotarsa decemlineata", "Chrysolina americana",
    "Curculio nucum", "Sitophilus granarius", "Rhynchophorus ferrugineus", "Anthonomus grandis", "Dendroctonus ponderosae",
    "Ips typographus", "Agrilus planipennis", "Nicrophorus vespilloides", "Musca domestica", "Drosophila melanogaster",
    "Calliphora vicina", "Lucilia sericata", "Sarcophaga carnaria", "Cochliomyia hominivorax", "Dermatobia hominis",
    "Oestrus ovis", "Gasterophilus intestinalis", "Glossina morsitans", "Glossina palpalis", "Tabanus bovinus",
    "Chrysops caecutiens", "Stomoxys calcitrans", "Aedes aegypti", "Aedes albopictus", "Anopheles gambiae",
    "Anopheles maculipennis", "Culex pipiens", "Culex quinquefasciatus", "Chironomus plumosus", "Tipula paludosa",
    "Episyrphus balteatus", "Eristalis tenax", "Asilus crabroniformis", "Bombylius major", "Ceratitis capitata",
    "Bactrocera oleae", "Anax imperator", "Aeshna cyanea", "Libellula depressa", "Libellula quadrimaculata",
    "Sympetrum striolatum", "Orthetrum cancellatum", "Calopteryx virgo", "Calopteryx splendens", "Ischnura elegans",
    "Coenagrion puella", "Mantis religiosa", "Hierodula membranacea", "Tenodera sinensis", "Hymenopus coronatus",
    "Phyllocrania paradoxa", "Empusa pennata", "Locusta migratoria", "Schistocerca gregaria", "Schistocerca americana",
    "Chorthippus parallelus", "Tettigonia viridissima", "Gryllus campestris", "Gryllus bimaculatus", "Acheta domesticus",
    "Gryllotalpa gryllotalpa", "Carausius morosus", "Extatosoma tiaratum", "Phyllium philippinicum", "Periplaneta americana",
    "Blattella germanica", "Blatta orientalis", "Gromphadorhina portentosa", "Blaberus giganteus", "Reticulitermes flavipes",
    "Macrotermes bellicosus", "Coptotermes formosanus", "Forficula auricularia", "Cicada orni", "Magicicada septendecim",
    "Philaenus spumarius", "Cercopis vulnerata", "Aphis fabae", "Myzus persicae", "Acyrthosiphon pisum",
    "Dactylopius coccus", "Planococcus citri", "Bemisia tabaci", "Cimex lectularius", "Rhodnius prolixus",
    "Triatoma infestans", "Pentatoma rufipes", "Palomena prasina", "Halyomorpha halys", "Pyrrhocoris apterus",
    "Gerris lacustris", "Notonecta glauca", "Nepa cinerea", "Ranatra linearis", "Lethocerus indicus",
    "Chrysoperla carnea", "Myrmeleon formicarius", "Panorpa communis", "Ephemera danica", "Perla marginata",
    "Hydropsyche pellucidula", "Ctenocephalides felis", "Ctenocephalides canis", "Pulex irritans", "Xenopsylla cheopis",
    "Pediculus humanus", "Lepisma saccharinum",
]

CURATED_EXTINCT_SPECIES = [
    "Tyrannosaurus rex", "Mammuthus primigenius", "Smilodon fatalis", "Smilodon populator",
    "Triceratops horridus", "Triceratops prorsus", "Velociraptor mongoliensis", "Stegosaurus stenops",
    "Brachiosaurus altithorax", "Allosaurus fragilis", "Spinosaurus aegyptiacus", "Ankylosaurus magniventris",
    "Parasaurolophus walkeri", "Carnotaurus sastrei", "Giganotosaurus carolinii", "Deinonychus antirrhopus",
    "Archaeopteryx lithographica", "Pteranodon longiceps", "Quetzalcoatlus northropi", "Mosasaurus hoffmannii",
    "Plesiosaurus dolichodeirus", "Ichthyosaurus communis", "Otodus megalodon", "Dunkleosteus terrelli",
    "Tiktaalik roseae", "Dimetrodon limbatus", "Edaphosaurus pogonias", "Coelophysis bauri",
    "Plateosaurus engelhardti", "Diplodocus carnegii", "Apatosaurus ajax", "Camarasaurus supremus",
    "Iguanodon bernissartensis", "Edmontosaurus regalis", "Edmontosaurus annectens", "Maiasaura peeblesorum",
    "Corythosaurus casuarius", "Pachycephalosaurus wyomingensis", "Protoceratops andrewsi", "Styracosaurus albertensis",
    "Centrosaurus apertus", "Psittacosaurus mongoliensis", "Therizinosaurus cheloniformis", "Oviraptor philoceratops",
    "Gallimimus bullatus", "Compsognathus longipes", "Microraptor gui", "Ceratosaurus nasicornis",
    "Dilophosaurus wetherilli", "Albertosaurus sarcophagus", "Tarbosaurus bataar", "Daspletosaurus torosus",
    "Utahraptor ostrommaysi", "Baryonyx walkeri", "Suchomimus tenerensis", "Acrocanthosaurus atokensis",
    "Carcharodontosaurus saharicus", "Mammuthus columbi", "Mammut americanum", "Coelodonta antiquitatis",
    "Megaloceros giganteus", "Ursus spelaeus", "Panthera spelaea", "Panthera atrox",
    "Aenocyon dirus", "Arctodus simus", "Megatherium americanum", "Mylodon darwinii",
    "Doedicurus clavicaudatus", "Glyptodon clavipes", "Macrauchenia patachonica", "Toxodon platensis",
    "Thylacosmilus atrox", "Diprotodon optatum", "Thylacoleo carnifex", "Procoptodon goliah",
    "Basilosaurus cetoides", "Pakicetus inachus", "Ambulocetus natans", "Livyatan melvillei",
    "Titanoboa cerrejonensis", "Sarcosuchus imperator", "Deinosuchus riograndensis", "Phorusrhacos longissimus",
    "Argentavis magnificens", "Gastornis gigantea", "Raphus cucullatus", "Pinguinus impennis",
    "Thylacinus cynocephalus", "Ectopistes migratorius", "Hydrodamalis gigas", "Harpagornis moorei",
    "Dinornis novaezealandiae", "Aepyornis maximus",
]


def fetch_json(url: str, headers: dict | None = None, timeout: int = 25, retries: int = 3):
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
            time.sleep(0.7 * attempt)
    return {"error": "Max retries exceeded"}, 0


def load_json_cache(path: Path) -> dict:
    if path.exists():
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, dict) else {}
        except Exception:
            return {}
    return {}


def discover_col_xr_dataset_key() -> str:
    data, status = fetch_json("https://api.checklistbank.org/dataset?q=Extended%20Release&limit=8")
    if status == 200 and isinstance(data, dict):
        for item in data.get("result", []):
            alias = item.get("alias") or ""
            if "COL" in alias and "XR" in alias and item.get("key"):
                return str(item["key"])
    return "3LR"


def extract_gbif_species(item: dict) -> dict | None:
    sci_name = item["scientific_name"]
    is_extinct = item["is_extinct"]
    encoded = urllib.parse.quote(sci_name)

    match_data, status = fetch_json(f"https://api.gbif.org/v1/species/match?name={encoded}&kingdom=Animalia")
    if status != 200 or not isinstance(match_data, dict):
        return None

    kingdom = match_data.get("kingdom")
    match_type = match_data.get("matchType")
    usage_key = match_data.get("speciesKey") or match_data.get("usageKey")
    canonical = extract_clean_binomial(match_data.get("species") or match_data.get("canonicalName"))

    if kingdom != "Animalia" or not usage_key or match_type == "NONE" or not canonical:
        return None

    result = {
        "queried_name": sci_name,
        "scientific_name": canonical,
        "is_extinct": is_extinct,
        "usageKey": usage_key,
        "scientificNameFull": match_data.get("scientificName") or canonical,
        "hierarchy": {
            "KINGDOM": "Animalia",
            "PHYLUM": match_data.get("phylum") or "Chordata",
            "CLASS": match_data.get("class"),
            "ORDER": match_data.get("order"),
            "FAMILY": match_data.get("family"),
            "GENUS": match_data.get("genus") or canonical.split()[0],
        },
        "vernacular_en": [],
        "vernacular_tr": [],
        "iucn_category": "EXTINCT" if is_extinct else None,
        "habitats": [],
        "distributions": [],
        "distribution_records": [],
    }

    v_data, v_status = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/vernacularNames?limit=60")
    if v_status == 200 and isinstance(v_data, dict):
        for v in v_data.get("results", []):
            lang = normalize_lang_code(v.get("language"))
            vname = (v.get("vernacularName") or "").strip()
            if not vname or len(vname) > 180:
                continue
            if lang == "en" and vname not in result["vernacular_en"]:
                result["vernacular_en"].append(vname)
            elif lang == "tr" and vname not in result["vernacular_tr"]:
                result["vernacular_tr"].append(vname)

    if not is_extinct:
        iucn_data, iucn_status = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/iucnRedListCategory")
        if iucn_status == 200 and isinstance(iucn_data, dict):
            result["iucn_category"] = iucn_data.get("category")

    p_data, p_status = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/speciesProfiles?limit=15")
    if p_status == 200 and isinstance(p_data, dict):
        for prof in p_data.get("results", []):
            hab = (prof.get("habitat") or "").strip()
            if hab and hab not in result["habitats"]:
                result["habitats"].append(hab)
            if prof.get("extinct") is True and is_extinct:
                result["iucn_category"] = "EXTINCT"

    d_data, d_status = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/distributions?limit=25")
    if d_status == 200 and isinstance(d_data, dict):
        for dist in d_data.get("results", []):
            loc = (dist.get("locality") or dist.get("country") or "").strip()
            if loc and len(loc) > 1:
                if loc not in result["distributions"]:
                    result["distributions"].append(loc)
                result["distribution_records"].append({
                    "area": loc,
                    "status": dist.get("status"),
                    "establishmentMeans": dist.get("establishmentMeans"),
                })

    time.sleep(0.05)
    return result


def extract_col_xr_for_species(sci_name: str, dataset_key: str) -> dict:
    """Fetch Catalogue of Life Extended Release (COL XR) lineage, synonyms, vernaculars, distributions & refs."""
    encoded = urllib.parse.quote(sci_name)
    search_url = (
        f"https://api.checklistbank.org/dataset/{dataset_key}/nameusage/search"
        f"?q={encoded}&content=SCIENTIFIC_NAME&type=EXACT&limit=6"
    )
    data, status = fetch_json(search_url)
    results = data.get("result", []) if isinstance(data, dict) else []

    chosen = None
    for cand in results:
        cls = cand.get("classification") or []
        if not is_animalia_classification(cls):
            continue
        st = (cand.get("usage", {}).get("status") or "").lower()
        if st == "accepted":
            chosen = cand
            break
        if "accepted" in st and not chosen:
            chosen = cand
        elif not chosen:
            chosen = cand

    if not chosen:
        return {"scientific_name": sci_name, "matched": False, "status": status}

    usage = chosen.get("usage") or {}
    uid = usage.get("id")
    classification = [
        {"rank": c.get("rank"), "name": c.get("name")}
        for c in (chosen.get("classification") or [])
        if c.get("rank") and c.get("name")
    ]

    # If search matched a synonym in COL XR, resolve its accepted parent usage if available
    if "synonym" in (usage.get("status") or "").lower() and usage.get("accepted", {}).get("id"):
        uid = usage["accepted"]["id"]

    vernaculars: dict[str, list[str]] = {}
    synonyms: list[str] = []
    distributions: list[dict] = []
    references: list[str] = []

    if uid:
        info, info_st = fetch_json(f"https://api.checklistbank.org/dataset/{dataset_key}/taxon/{uid}/info")
        if info_st == 200 and isinstance(info, dict):
            if info.get("classification"):
                classification = [
                    {"rank": c.get("rank"), "name": c.get("name")}
                    for c in info["classification"]
                    if c.get("rank") and c.get("name")
                ]

            for v in info.get("vernacularNames") or []:
                lang = normalize_lang_code(v.get("language"))
                vname = (v.get("name") or "").strip()
                if lang and vname and len(vname) <= 185:
                    bucket = vernaculars.setdefault(lang, [])
                    if vname not in bucket and len(bucket) < 5:
                        bucket.append(vname)

            syn_obj = info.get("synonyms") or {}
            if isinstance(syn_obj, dict):
                for key in ("homotypic", "heterotypic"):
                    for s_item in syn_obj.get(key) or []:
                        if isinstance(s_item, dict):
                            raw_sname = (s_item.get("name") or {}).get("scientificName")
                            b = extract_clean_binomial(raw_sname)
                            if b and b != sci_name and b not in synonyms:
                                synonyms.append(b)
                for grp in syn_obj.get("heterotypicGroups") or []:
                    if isinstance(grp, list):
                        for s_item in grp:
                            if isinstance(s_item, dict):
                                raw_sname = (s_item.get("name") or {}).get("scientificName")
                                b = extract_clean_binomial(raw_sname)
                                if b and b != sci_name and b not in synonyms:
                                    synonyms.append(b)

            for d in info.get("distributions") or []:
                area_obj = d.get("area") or {}
                area_name = (area_obj.get("name") or area_obj.get("id") or "").strip()
                if area_name and len(area_name) > 1:
                    distributions.append({
                        "area": area_name,
                        "gazetteer": area_obj.get("gazetteer"),
                        "status": d.get("status"),
                        "establishmentMeans": d.get("establishmentMeans"),
                    })

            refs_map = info.get("references") or {}
            if isinstance(refs_map, dict):
                for r_obj in list(refs_map.values())[:5]:
                    if isinstance(r_obj, dict) and r_obj.get("citation"):
                        cit = r_obj["citation"].strip()
                        if len(cit) > 15 and cit not in references:
                            references.append(cit)

    time.sleep(0.04)
    return {
        "scientific_name": sci_name,
        "matched": True,
        "col_id": uid,
        "usage_status": usage.get("status"),
        "extinct": usage.get("extinct"),
        "classification": classification,
        "synonyms": synonyms[:25],
        "vernaculars": vernaculars,
        "distributions": distributions[:20],
        "references": references[:4],
    }


def extract_iucn_for_species(sci_name: str, gbif_rec: dict) -> dict:
    """
    Extract IUCN Red List category, taxon ID, assessment citation/DOI, and establishment records.
    Uses IUCN v4 API directly if IUCN_API_TOKEN is set; falls back to GBIF IUCN Red List Checklist.
    """
    is_extinct = gbif_rec.get("is_extinct", False)
    usage_key = gbif_rec.get("usageKey")
    token = os.environ.get("IUCN_API_TOKEN", "").strip()

    out = {
        "scientific_name": sci_name,
        "category": "EXTINCT" if is_extinct else gbif_rec.get("iucn_category"),
        "code": "EX" if is_extinct else None,
        "iucn_taxon_id": None,
        "citation": None,
        "habitats": [],
        "distributions": [],
    }

    if is_extinct:
        return out

    if token:
        parts = sci_name.split()
        v4_url = (
            f"https://api.iucnredlist.org/api/v4/taxa/scientific_name"
            f"?genus_name={urllib.parse.quote(parts[0])}&species_name={urllib.parse.quote(parts[1])}"
        )
        v4_data, v4_st = fetch_json(v4_url, headers={"Authorization": f"Bearer {token}"})
        if v4_st == 200 and isinstance(v4_data, dict):
            taxon_obj = v4_data.get("taxon") or {}
            out["iucn_taxon_id"] = str(taxon_obj.get("sis_id") or "") or None
            assessments = v4_data.get("assessments") or []
            if assessments:
                latest = assessments[0]
                out["code"] = latest.get("red_list_category_code")
                out["category"] = latest.get("red_list_category_code") or out["category"]

    if usage_key:
        iucn_data, iucn_st = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/iucnRedListCategory")
        if iucn_st == 200 and isinstance(iucn_data, dict):
            out["category"] = iucn_data.get("category") or out["category"]
            out["code"] = iucn_data.get("code") or out["code"]
            out["iucn_taxon_id"] = out["iucn_taxon_id"] or iucn_data.get("iucnTaxonID")
            iucn_ukey = iucn_data.get("usageKey")
            if iucn_ukey:
                d_data, d_st = fetch_json(f"https://api.gbif.org/v1/species/{iucn_ukey}/distributions?limit=15")
                if d_st == 200 and isinstance(d_data, dict):
                    for d in d_data.get("results", []):
                        if d.get("source") and not out["citation"]:
                            out["citation"] = d["source"]
                        loc = d.get("locality") or d.get("country")
                        if loc and loc.lower() != "global":
                            out["distributions"].append({
                                "area": loc,
                                "status": d.get("status"),
                                "establishmentMeans": d.get("establishmentMeans"),
                            })

        # Also pull establishmentMeans (INTRODUCED/REINTRODUCED/NATIVE) from GBIF distributions if not cached yet
        d2_data, d2_st = fetch_json(f"https://api.gbif.org/v1/species/{usage_key}/distributions?limit=25")
        if d2_st == 200 and isinstance(d2_data, dict):
            for d in d2_data.get("results", []):
                loc = (d.get("locality") or d.get("country") or "").strip()
                if loc and loc.lower() != "global":
                    out["distributions"].append({
                        "area": loc,
                        "status": d.get("status"),
                        "establishmentMeans": d.get("establishmentMeans"),
                    })

    time.sleep(0.04)
    return out


def extract_wikidata_batches(scientific_names: list[str]) -> dict:
    """Batch query Wikidata SPARQL for multilingual names (en, tr, es, fr, de), cross-DB IDs, habitats & periods."""
    results = {
        name: {
            "qid": None,
            "crosswalk_ids": {},
            "label_en": None,
            "label_tr": None,
            "label_es": None,
            "label_fr": None,
            "label_de": None,
            "desc_en": None,
            "desc_tr": None,
            "iucn_label": None,
            "habitats": [],
            "time_periods": [],
            "parent_tr": None,
            "parent_en": None,
        }
        for name in scientific_names
    }

    batch_size = 40
    total_batches = (len(scientific_names) + batch_size - 1) // batch_size
    for i in range(0, len(scientific_names), batch_size):
        batch = scientific_names[i : i + batch_size]
        values_str = " ".join(f'"{name}"' for name in batch)
        sparql = f"""
        SELECT ?sciName ?item ?colId ?gbifId ?iucnId ?pbdbId
               ?labelEn ?labelTr ?labelEs ?labelFr ?labelDe
               ?descEn ?descTr ?iucnLabel ?habitatLabel ?timePeriodLabel
               ?parentLabelTr ?parentLabelEn
        WHERE {{
          VALUES ?sciName {{ {values_str} }}
          ?item wdt:P225 ?sciName .
          OPTIONAL {{ ?item wdt:P10585 ?colId }}
          OPTIONAL {{ ?item wdt:P846 ?gbifId }}
          OPTIONAL {{ ?item wdt:P627 ?iucnId }}
          OPTIONAL {{ ?item wdt:P842 ?pbdbId }}
          OPTIONAL {{ ?item rdfs:label ?labelEn FILTER(LANG(?labelEn) = "en") }}
          OPTIONAL {{ ?item rdfs:label ?labelTr FILTER(LANG(?labelTr) = "tr") }}
          OPTIONAL {{ ?item rdfs:label ?labelEs FILTER(LANG(?labelEs) = "es") }}
          OPTIONAL {{ ?item rdfs:label ?labelFr FILTER(LANG(?labelFr) = "fr") }}
          OPTIONAL {{ ?item rdfs:label ?labelDe FILTER(LANG(?labelDe) = "de") }}
          OPTIONAL {{ ?item schema:description ?descEn FILTER(LANG(?descEn) = "en") }}
          OPTIONAL {{ ?item schema:description ?descTr FILTER(LANG(?descTr) = "tr") }}
          OPTIONAL {{ ?item wdt:P141 ?iucn . ?iucn rdfs:label ?iucnLabel FILTER(LANG(?iucnLabel) = "en") }}
          OPTIONAL {{ ?item wdt:P2974 ?habitat . ?habitat rdfs:label ?habitatLabel FILTER(LANG(?habitatLabel) = "en") }}
          OPTIONAL {{ ?item wdt:P2348 ?timePeriod . ?timePeriod rdfs:label ?timePeriodLabel FILTER(LANG(?timePeriodLabel) = "en") }}
          OPTIONAL {{
            ?item wdt:P171 ?parent .
            OPTIONAL {{ ?parent rdfs:label ?parentLabelTr FILTER(LANG(?parentLabelTr) = "tr") }}
            OPTIONAL {{ ?parent rdfs:label ?parentLabelEn FILTER(LANG(?parentLabelEn) = "en") }}
          }}
        }}
        """
        url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(sparql)
        data, status = fetch_json(url, headers={"Accept": "application/sparql-results+json"}, timeout=40)
        if status == 200 and isinstance(data, dict) and "results" in data:
            for row in data["results"].get("bindings", []):
                sci = row.get("sciName", {}).get("value")
                if sci not in results:
                    continue
                entry = results[sci]
                if not entry["qid"] and row.get("item"):
                    entry["qid"] = row["item"]["value"].split("/")[-1]
                for key, prop in (("col", "colId"), ("gbif", "gbifId"), ("iucn", "iucnId"), ("pbdb", "pbdbId")):
                    if row.get(prop) and key not in entry["crosswalk_ids"]:
                        entry["crosswalk_ids"][key] = row[prop]["value"]
                for field, var in (
                    ("label_en", "labelEn"), ("label_tr", "labelTr"), ("label_es", "labelEs"),
                    ("label_fr", "labelFr"), ("label_de", "labelDe"), ("desc_en", "descEn"),
                    ("desc_tr", "descTr"), ("iucn_label", "iucnLabel"),
                    ("parent_tr", "parentLabelTr"), ("parent_en", "parentLabelEn"),
                ):
                    if row.get(var) and not entry[field]:
                        entry[field] = row[var]["value"]
                if row.get("habitatLabel"):
                    h = row["habitatLabel"]["value"]
                    if h not in entry["habitats"]:
                        entry["habitats"].append(h)
                if row.get("timePeriodLabel"):
                    tp = row["timePeriodLabel"]["value"]
                    if tp not in entry["time_periods"]:
                        entry["time_periods"].append(tp)
        print(f"  [Wikidata] Batch {i // batch_size + 1}/{total_batches} completed (status={status})")
        time.sleep(0.55)

    return results


def extract_pbdb_for_species(item: dict) -> dict:
    """Fetch PBDB full parent lineage (rel=all_parents) and fossil occurrences/intervals/formations/refs."""
    sci_name = item["scientific_name"]
    encoded = urllib.parse.quote(sci_name)

    parents_url = f"https://paleobiodb.org/data1.2/taxa/list.json?name={encoded}&rel=all_parents&show=attr"
    p_data, p_status = fetch_json(parents_url, timeout=20)

    taxon_url = f"https://paleobiodb.org/data1.2/taxa/list.json?name={encoded}&show=attr,app,ecospace,class"
    t_data, t_status = fetch_json(taxon_url, timeout=20)

    occs_url = f"https://paleobiodb.org/data1.2/occs/list.json?base_name={encoded}&show=loc,time,env,strat,ref&limit=18"
    o_data, o_status = fetch_json(occs_url, timeout=20)

    p_records = p_data.get("records", []) if isinstance(p_data, dict) else []
    t_records = t_data.get("records", []) if isinstance(t_data, dict) else []
    o_records = o_data.get("records", []) if isinstance(o_data, dict) else []

    parent_lineage = [
        {"rank": r.get("rnk", ""), "name": r.get("nam", "")}
        for r in p_records
        if r.get("nam")
    ]

    intervals = []
    regions = []
    formations = []
    environments = []
    references = []
    pbdb_hierarchy = {}

    for rec in t_records:
        if rec.get("cll"):
            pbdb_hierarchy["CLASS"] = rec.get("cll")
        if rec.get("odl"):
            pbdb_hierarchy["ORDER"] = rec.get("odl")
        if rec.get("fml"):
            pbdb_hierarchy["FAMILY"] = rec.get("fml")
        tei = rec.get("tei")
        fea = rec.get("fea")
        fla = rec.get("fla")
        if tei:
            intervals.append({"name": tei, "early_ma": fea, "late_ma": fla})
        jev = rec.get("jev")
        if jev and jev not in environments:
            environments.append(jev)

    for occ in o_records:
        oei = occ.get("oei")
        eag = occ.get("eag")
        lag = occ.get("lag")
        if oei and not any(i["name"] == oei for i in intervals):
            intervals.append({"name": oei, "early_ma": eag, "late_ma": lag})
        loc = occ.get("stn") or occ.get("cc")
        if loc and loc not in regions:
            regions.append(loc)
        sfm = occ.get("sfm")
        if sfm and sfm not in formations:
            formations.append(sfm)
        env = occ.get("env")
        if env and env not in environments:
            environments.append(env)
        ref = occ.get("ref")
        if ref and ref not in references:
            references.append(ref)

    time.sleep(0.05)
    return {
        "scientific_name": sci_name,
        "is_extinct": item["is_extinct"],
        "taxon_status": t_status,
        "occ_status": o_status,
        "parent_status": p_status,
        "parent_lineage": parent_lineage,
        "pbdb_hierarchy": pbdb_hierarchy,
        "intervals": intervals[:8],
        "regions": regions[:10],
        "formations": formations[:6],
        "environments": environments[:8],
        "references": references[:8],
    }


def extract_globi_animalia_for_species(sci_name: str) -> dict:
    """
    Fetch GloBI interactions and filter via is_animalia_taxon_path() so plants, fungi,
    bacteria, and protozoa are rejected upfront without triggering GloBI server join timeouts.
    """
    encoded = urllib.parse.quote(sci_name)
    url = (
        f"https://api.globalbioticinteractions.org/interaction?"
        f"sourceTaxon={encoded}&"
        f"field=source_taxon_name&field=source_taxon_path&field=interaction_type&"
        f"field=target_taxon_name&field=target_taxon_path&field=study_citation&"
        f"limit=80"
    )
    data, status = fetch_json(url, timeout=22)
    records = []
    dropped_non_animal = 0
    if status == 200 and isinstance(data, dict):
        cols = data.get("columns", [])
        for row in data.get("data", []):
            rec = dict(zip(cols, row))
            src = (rec.get("source_taxon_name") or "").strip()
            tgt = (rec.get("target_taxon_name") or "").strip()
            src_path = rec.get("source_taxon_path")
            tgt_path = rec.get("target_taxon_path")
            itype = (rec.get("interaction_type") or "").strip()
            cit = (rec.get("study_citation") or "").strip()

            if is_animalia_taxon_path(src_path) is False or is_animalia_taxon_path(tgt_path) is False:
                dropped_non_animal += 1
                continue
            if not src or not tgt or not itype or src.lower() == tgt.lower():
                continue
            records.append({
                "source": src,
                "source_taxon_path": src_path,
                "interaction_type": itype,
                "target": tgt,
                "target_taxon_path": tgt_path,
                "citation": cit if cit else None,
            })
    time.sleep(0.04)
    return {
        "scientific_name": sci_name,
        "status": status,
        "dropped_non_animal": dropped_non_animal,
        "interactions": records,
    }


def extract_mangal_animalia_networks(resolver: CanonicalTaxonResolver) -> dict:
    """
    Bulk-download Mangal's taxonomy & reference catalogs, match canonical + synonym Animalia species
    locally in O(1), then pull directed Animalia <-> Animalia edges with methods, network environments,
    and BibTeX citations.
    """
    print("  [Mangal] Fetching Mangal taxonomy catalog (~7,333 rows in paginated chunks of 500)...")
    mangal_taxa_by_id: dict[int, dict] = {}
    matched_mangal_tid_to_canon: dict[int, str] = {}

    for page in range(20):
        rows, st = fetch_json(f"https://mangal.io/api/v2/taxonomy?count=500&page={page}", timeout=25)
        if st not in (200, 206) or not isinstance(rows, list) or not rows:
            break
        for t in rows:
            tid = t.get("id")
            if not tid:
                continue
            mangal_taxa_by_id[tid] = t
            tname = t.get("name")
            # Match by COL ID, GBIF ID, or canonical/synonym name
            canon = None
            if t.get("gbif") and str(t["gbif"]) in resolver.gbif_id_to_canonical:
                canon = resolver.gbif_id_to_canonical[str(t["gbif"])]
            elif tname:
                canon = resolver.resolve(tname, allow_genus_fallback=False)
            if canon:
                matched_mangal_tid_to_canon[tid] = canon
        if len(rows) < 500:
            break

    print(f"  [Mangal] Indexed {len(mangal_taxa_by_id)} Mangal taxa; matched {len(matched_mangal_tid_to_canon)} to our Animalia catalog.")

    # Fetch all 175 Mangal references in 1 call
    mangal_refs: dict[int, dict] = {}
    ref_rows, ref_st = fetch_json("https://mangal.io/api/v2/reference?count=500&page=0", timeout=20)
    if ref_st in (200, 206) and isinstance(ref_rows, list):
        for r in ref_rows:
            if r.get("id"):
                mangal_refs[r["id"]] = r

    # Fetch nodes for matched Animalia taxa
    nodes_by_tid: dict[int, list[dict]] = {}
    network_ids_needed: set[int] = set()

    def fetch_nodes_for_tid(tid: int):
        nd, st = fetch_json(f"https://mangal.io/api/v2/node?taxonomy_id={tid}&count=100", timeout=20)
        return tid, (nd if st in (200, 206) and isinstance(nd, list) else [])

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for tid, nd_list in ex.map(fetch_nodes_for_tid, sorted(matched_mangal_tid_to_canon.keys())):
            if nd_list:
                nodes_by_tid[tid] = nd_list
                for n in nd_list:
                    if n.get("network_id"):
                        network_ids_needed.add(n["network_id"])

    print(f"  [Mangal] Found {sum(len(v) for v in nodes_by_tid.values())} nodes across {len(network_ids_needed)} ecological networks.")

    # For each needed network, fetch network metadata, dataset metadata, all nodes, and all interactions!
    # Fetching per-network is dramatically cleaner and faster than per-node queries.
    networks_meta: dict[int, dict] = {}
    datasets_meta: dict[int, dict] = {}
    edges_out: list[dict] = []

    def process_network(net_id: int) -> list[dict]:
        net_obj, n_st = fetch_json(f"https://mangal.io/api/v2/network/{net_id}", timeout=20)
        if n_st not in (200, 206) or not isinstance(net_obj, dict):
            return []
        ds_id = net_obj.get("dataset_id")
        ds_obj = {}
        if ds_id:
            if ds_id in datasets_meta:
                ds_obj = datasets_meta[ds_id]
            else:
                d_res, d_st = fetch_json(f"https://mangal.io/api/v2/dataset/{ds_id}", timeout=20)
                if d_st in (200, 206) and isinstance(d_res, dict):
                    ds_obj = d_res
                    datasets_meta[ds_id] = ds_obj

        net_nodes, nn_st = fetch_json(f"https://mangal.io/api/v2/node?network_id={net_id}&count=500", timeout=25)
        net_inters, ni_st = fetch_json(f"https://mangal.io/api/v2/interaction?network_id={net_id}&count=1000", timeout=25)
        if nn_st not in (200, 206) or ni_st not in (200, 206) or not isinstance(net_nodes, list) or not isinstance(net_inters, list):
            return []

        node_to_canon: dict[int, str] = {}
        for nd in net_nodes:
            nid = nd.get("id")
            ntid = nd.get("taxonomy_id")
            if not nid:
                continue
            if ntid and ntid in matched_mangal_tid_to_canon:
                node_to_canon[nid] = matched_mangal_tid_to_canon[ntid]
            else:
                tax_emb = nd.get("taxonomy") or {}
                tname = tax_emb.get("name") or nd.get("original_name")
                c = resolver.resolve(tname, allow_genus_fallback=True)
                if c:
                    node_to_canon[nid] = c

        ref_id = ds_obj.get("ref_id")
        ref_obj = mangal_refs.get(ref_id) if ref_id else None

        found_edges = []
        for inter in net_inters:
            n_from = inter.get("node_from")
            n_to = inter.get("node_to")
            if n_from in node_to_canon and n_to in node_to_canon:
                src_c = node_to_canon[n_from]
                tgt_c = node_to_canon[n_to]
                if src_c != tgt_c:
                    found_edges.append({
                        "network_id": net_id,
                        "network_description": net_obj.get("description") or ds_obj.get("description"),
                        "source_canonical": src_c,
                        "target_canonical": tgt_c,
                        "type": inter.get("type"),
                        "method": inter.get("method"),
                        "direction": inter.get("direction"),
                        "reference": {
                            "ref_id": ref_id,
                            "doi": ref_obj.get("doi") if ref_obj else None,
                            "first_author": ref_obj.get("first_author") if ref_obj else None,
                            "year": ref_obj.get("year") if ref_obj else None,
                            "bibtex": ref_obj.get("bibtex") if ref_obj else None,
                        } if ref_obj else None,
                    })
        networks_meta[net_id] = {
            "id": net_id,
            "name": net_obj.get("name"),
            "description": net_obj.get("description"),
        }
        return found_edges

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for net_edges in ex.map(process_network, sorted(network_ids_needed)):
            edges_out.extend(net_edges)

    print(f"  [Mangal] Extracted {len(edges_out)} verified Animalia <-> Animalia edges across Mangal networks.")
    return {
        "matched_taxa_count": len(matched_mangal_tid_to_canon),
        "networks_scanned": len(network_ids_needed),
        "edges_count": len(edges_out),
        "edges": edges_out,
    }


def main():
    start_ts = time.time()
    print("=== STAGE 2: MULTI-SOURCE ANIMALIA-ONLY EXTRACTION (750 SPECIES) ===")

    candidates = []
    seen_candidates = set()

    for name in CURATED_EXTINCT_SPECIES:
        norm = extract_clean_binomial(name)
        if norm and norm not in seen_candidates:
            seen_candidates.add(norm)
            candidates.append({"scientific_name": norm, "is_extinct": True, "group": "EXTINCT"})

    def classify_candidate_group(idx: int) -> str:
        if idx < 250:
            return "MAMMALIA"
        if idx < 495:
            return "AVES"
        if idx < 653:
            return "REPTILIA"
        if idx < 763:
            return "AMPHIBIA"
        if idx < 968:
            return "PISCES"
        return "INSECTA"

    for idx, name in enumerate(CURATED_EXTANT_SPECIES):
        norm = extract_clean_binomial(name)
        if norm and norm not in seen_candidates:
            seen_candidates.add(norm)
            candidates.append({"scientific_name": norm, "is_extinct": False, "group": classify_candidate_group(idx)})

    by_group = {"EXTINCT": [], "MAMMALIA": [], "AVES": [], "REPTILIA": [], "AMPHIBIA": [], "PISCES": [], "INSECTA": []}
    for c in candidates:
        by_group[c["group"]].append(c)

    target_quotas = {
        "EXTINCT": 55,
        "MAMMALIA": 130,
        "AVES": 125,
        "REPTILIA": 110,
        "AMPHIBIA": 95,
        "PISCES": 120,
        "INSECTA": 115,
    }

    # 1. GBIF Animalia baseline verification (reuses cached gbif_species.json when valid)
    gbif_path = RAW_DIR / "gbif_species.json"
    existing_gbif = load_json_cache(gbif_path)

    print("\n[1/7] Verifying 750 Animalia species via GBIF Backbone...")
    selected_by_group = {g: [] for g in target_quotas}
    verified_gbif = {}

    for grp, quota in target_quotas.items():
        pool = by_group[grp][: quota + 15]
        to_fetch = []
        for item in pool:
            sci = item["scientific_name"]
            if sci in existing_gbif and existing_gbif[sci].get("hierarchy", {}).get("KINGDOM") == "Animalia":
                res = existing_gbif[sci]
                if len(selected_by_group[grp]) < quota and res["scientific_name"] not in verified_gbif:
                    verified_gbif[res["scientific_name"]] = res
                    selected_by_group[grp].append({"scientific_name": res["scientific_name"], "is_extinct": res["is_extinct"]})
            else:
                to_fetch.append(item)

        if len(selected_by_group[grp]) < quota and to_fetch:
            with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
                futures = {executor.submit(extract_gbif_species, item): item for item in to_fetch}
                for fut in concurrent.futures.as_completed(futures):
                    res = fut.result()
                    if res:
                        sci = res["scientific_name"]
                        if len(selected_by_group[grp]) < quota and sci not in verified_gbif:
                            verified_gbif[sci] = res
                            selected_by_group[grp].append({"scientific_name": sci, "is_extinct": res["is_extinct"]})
        print(f"  [GBIF] Group {grp:10s}: {len(selected_by_group[grp])}/{quota} verified Animalia species")

    final_species_items = []
    for grp in ("EXTINCT", "MAMMALIA", "AVES", "REPTILIA", "AMPHIBIA", "PISCES", "INSECTA"):
        final_species_items.extend(selected_by_group[grp])

    final_sci_names = [x["scientific_name"] for x in final_species_items]
    final_gbif = {name: verified_gbif[name] for name in final_sci_names}
    selected_extinct = [x for x in final_species_items if x["is_extinct"]]
    selected_extant = [x for x in final_species_items if not x["is_extinct"]]

    with open(gbif_path, "w", encoding="utf-8") as f:
        json.dump(final_gbif, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(final_gbif)} GBIF Animalia species to {gbif_path}")

    # 2. Catalogue of Life Extended Release (COL XR)
    col_path = RAW_DIR / "col_species.json"
    existing_col = load_json_cache(col_path)
    col_dataset_key = discover_col_xr_dataset_key()
    print(f"\n[2/7] Extracting Catalogue of Life XR (dataset={col_dataset_key}) taxonomy, synonyms & multilingual vernaculars...")

    col_data = {}
    col_to_fetch = []
    for sci in final_sci_names:
        if sci in existing_col and "matched" in existing_col[sci]:
            col_data[sci] = existing_col[sci]
        else:
            col_to_fetch.append(sci)

    if col_to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as executor:
            futures = {executor.submit(extract_col_xr_for_species, sci, col_dataset_key): sci for sci in col_to_fetch}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                done += 1
                res = fut.result()
                col_data[res["scientific_name"]] = res
                if done % 100 == 0 or done == len(col_to_fetch):
                    print(f"  [COL XR] Fetched {done}/{len(col_to_fetch)} species")

    col_ordered = {sci: col_data[sci] for sci in final_sci_names}
    with open(col_path, "w", encoding="utf-8") as f:
        json.dump(col_ordered, f, indent=2, ensure_ascii=False)
    col_matched = sum(1 for v in col_ordered.values() if v.get("matched"))
    print(f"Saved {len(col_ordered)} COL XR records ({col_matched} matched) to {col_path}")

    # 3. IUCN Red List Assessments & Establishment Statuses
    iucn_path = RAW_DIR / "iucn_assessments.json"
    existing_iucn = load_json_cache(iucn_path)
    print("\n[3/7] Extracting IUCN Red List categories, assessment DOIs & regional establishment statuses...")

    iucn_data = {}
    iucn_to_fetch = []
    for sci in final_sci_names:
        if sci in existing_iucn and "category" in existing_iucn[sci]:
            iucn_data[sci] = existing_iucn[sci]
        else:
            iucn_to_fetch.append(sci)

    if iucn_to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as executor:
            futures = {executor.submit(extract_iucn_for_species, sci, final_gbif[sci]): sci for sci in iucn_to_fetch}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                done += 1
                res = fut.result()
                iucn_data[res["scientific_name"]] = res
                if done % 150 == 0 or done == len(iucn_to_fetch):
                    print(f"  [IUCN] Fetched {done}/{len(iucn_to_fetch)} assessments")

    iucn_ordered = {sci: iucn_data[sci] for sci in final_sci_names}
    with open(iucn_path, "w", encoding="utf-8") as f:
        json.dump(iucn_ordered, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(iucn_ordered)} IUCN assessment records to {iucn_path}")

    # 4. Wikidata SPARQL (multilingual names + cross-DB IDs)
    wikidata_path = RAW_DIR / "wikidata_species.json"
    existing_wd = load_json_cache(wikidata_path)
    needs_wd_refresh = any(
        sci not in existing_wd or "crosswalk_ids" not in existing_wd[sci]
        for sci in final_sci_names
    )
    print("\n[4/7] Extracting Wikidata SPARQL batches (multilingual labels + COL/GBIF/IUCN/PBDB crosswalk IDs)...")
    if needs_wd_refresh:
        wikidata_data = extract_wikidata_batches(final_sci_names)
        with open(wikidata_path, "w", encoding="utf-8") as f:
            json.dump(wikidata_data, f, indent=2, ensure_ascii=False)
    else:
        wikidata_data = {sci: existing_wd[sci] for sci in final_sci_names}
        print("  [Wikidata] Reused complete cached Wikidata records with crosswalk IDs.")
    print(f"Saved {len(wikidata_data)} Wikidata records to {wikidata_path}")

    # 5. Build & persist Canonical Taxon & Synonym Crosswalk BEFORE interaction & fossil extraction
    print("\n[5/7] Building Canonical Animalia Taxon & Synonym Crosswalk...")
    resolver = CanonicalTaxonResolver()
    for sci in final_sci_names:
        col_rec = col_ordered.get(sci, {})
        gb_rec = final_gbif[sci]
        iucn_rec = iucn_ordered.get(sci, {})
        wd_rec = wikidata_data.get(sci, {})
        wd_ids = wd_rec.get("crosswalk_ids") or {}

        syns = list(col_rec.get("synonyms") or [])
        if gb_rec.get("queried_name") and gb_rec["queried_name"] != sci:
            syns.append(gb_rec["queried_name"])

        resolver.register_species(
            canonical_name=sci,
            synonyms=syns,
            col_id=col_rec.get("col_id") or wd_ids.get("col"),
            gbif_id=gb_rec.get("usageKey") or wd_ids.get("gbif"),
            iucn_id=iucn_rec.get("iucn_taxon_id") or wd_ids.get("iucn"),
        )

    crosswalk_path = RAW_DIR / "synonym_crosswalk.json"
    with open(crosswalk_path, "w", encoding="utf-8") as f:
        json.dump(resolver.to_dict(), f, indent=2, ensure_ascii=False)
    print(f"Saved canonical crosswalk ({len(resolver.canonical_names)} species, {len(resolver.synonym_to_canonical)} total name mappings) to {crosswalk_path}")

    # 6. Paleobiology Database (PBDB v1.2 with rel=all_parents)
    pbdb_path = RAW_DIR / "pbdb_occurrences.json"
    existing_pbdb = load_json_cache(pbdb_path)
    print("\n[6/7] Extracting PBDB deep-time lineages, fossil occurrences, formations & geological intervals...")

    pbdb_targets = selected_extinct + selected_extant[:180]
    pbdb_data = {}
    pbdb_to_fetch = []
    for item in pbdb_targets:
        sci = item["scientific_name"]
        if sci in existing_pbdb and "parent_lineage" in existing_pbdb[sci]:
            pbdb_data[sci] = existing_pbdb[sci]
        else:
            pbdb_to_fetch.append(item)

    if pbdb_to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
            futures = {executor.submit(extract_pbdb_for_species, item): item for item in pbdb_to_fetch}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                done += 1
                res = fut.result()
                pbdb_data[res["scientific_name"]] = res
                if done % 60 == 0 or done == len(pbdb_to_fetch):
                    print(f"  [PBDB] Fetched {done}/{len(pbdb_to_fetch)} records")

    with open(pbdb_path, "w", encoding="utf-8") as f:
        json.dump(pbdb_data, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(pbdb_data)} PBDB paleobiological records to {pbdb_path}")

    # 7. GloBI (Animalia-only server & path filter) + Mangal v2 Ecological Networks
    globi_path = RAW_DIR / "globi_interactions.json"
    existing_globi = load_json_cache(globi_path)
    print("\n[7/7] Extracting GloBI (targetTaxon=Animalia) & Mangal v2 food-web interactions...")

    globi_data = {}
    globi_to_fetch = []
    for sci in final_sci_names:
        cached = existing_globi.get(sci)
        if cached and cached.get("status") == 200:
            globi_data[sci] = cached
        else:
            globi_to_fetch.append(sci)

    if globi_to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
            futures = {executor.submit(extract_globi_animalia_for_species, sci): sci for sci in globi_to_fetch}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                done += 1
                res = fut.result()
                globi_data[res["scientific_name"]] = res
                if done % 125 == 0 or done == len(globi_to_fetch):
                    print(f"  [GloBI] Fetched {done}/{len(globi_to_fetch)} Animalia-filtered interaction sets")

    globi_ordered = {sci: globi_data[sci] for sci in final_sci_names}
    with open(globi_path, "w", encoding="utf-8") as f:
        json.dump(globi_ordered, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(globi_ordered)} GloBI Animalia interaction sets to {globi_path}")

    mangal_path = RAW_DIR / "mangal_interactions.json"
    existing_mangal = load_json_cache(mangal_path)
    if existing_mangal and "edges" in existing_mangal:
        mangal_data = existing_mangal
        print(f"  [Mangal] Reused cached Mangal interaction dataset ({mangal_data.get('edges_count', 0)} edges).")
    else:
        mangal_data = extract_mangal_animalia_networks(resolver)
        with open(mangal_path, "w", encoding="utf-8") as f:
            json.dump(mangal_data, f, indent=2, ensure_ascii=False)
        print(f"Saved Mangal ecological network dataset to {mangal_path}")

    elapsed = time.time() - start_ts
    print(f"\n=== MULTI-SOURCE EXTRACTION COMPLETE in {elapsed:.1f}s ===")


if __name__ == "__main__":
    main()
