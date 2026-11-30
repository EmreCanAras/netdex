#!/usr/bin/env python3
"""
Stage 2 - Step 1: Raw Data Extraction Script (scripts/02_extract_raw.py)
Extracts targeted data for exactly 750 animal species (Kingdom = Animalia ONLY)
across 7 balanced groups:
- Mammalia (~130)
- Aves (~130)
- Reptilia (~110)
- Amphibia (~95)
- Actinopterygii & Chondrichthyes (Fishes, ~120)
- Insecta (~115)
- Extinct Prehistoric Animals (~50)

All raw API responses are stored in raw_data/*.json so that 03_transform_load.py
operates 100% offline from raw_data/.
"""

import concurrent.futures
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAW_DIR = Path(__file__).resolve().parent.parent / "raw_data"
RAW_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENT = "NetdexBiodiversityETL/2.0 (Academic DBMS Project; mailto:netdex@example.org)"

# Curated core species list (including predator-prey, parasite-host, competition, mutualism pairs
# strictly within Kingdom Animalia) + top up via Wikidata SPARQL if needed to hit 750 GBIF-verified Animalia species.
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
    "Gopherus agassizii", "Malacochersus tornieri", "astrochelys radiata", "Chelus fimbriata", "Pelomedusa subrufa",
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
    "Scorpaena scrofa", "Synanceia verrucosa", "Sebastes norvegicus", "Cheliedonichthys lucerna", "Cottus gobio",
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

# Curated Extinct / Prehistoric Animals (~65 candidates so at least 50+ match GBIF & PBDB cleanly)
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
    "titanoboa cerrejonensis", "Sarcosuchus imperator", "Deinosuchus riograndensis", "Phorusrhacos longissimus",
    "Argentavis magnificens", "Gastornis gigantea", "Raphus cucullatus", "Pinguinus impennis",
    "Thylacinus cynocephalus", "Ectopistes migratorius", "Hydrodamalis gigas", "Harpagornis moorei",
    "Dinornis novaezealandiae", "Aepyornis maximus",
]


def fetch_json(url: str, headers: dict = None, timeout: int = 25, retries: int = 3):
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


def extract_gbif_species(item: dict) -> dict:
    """Validate and fetch GBIF taxonomy, vernacular names, IUCN category, distributions, profiles."""
    sci_name = item["scientific_name"]
    is_extinct = item["is_extinct"]
    encoded = urllib.parse.quote(sci_name)

    match_url = f"https://api.gbif.org/v1/species/match?name={encoded}&kingdom=Animalia"
    match_data, status = fetch_json(match_url)
    if status != 200 or not isinstance(match_data, dict):
        return None

    # Enforce Rule 1: Kingdom MUST be Animalia and rank MUST be SPECIES (or SUBSPECIES normalized to species)
    kingdom = match_data.get("kingdom")
    match_type = match_data.get("matchType")
    usage_key = match_data.get("speciesKey") or match_data.get("usageKey")
    canonical = match_data.get("species") or match_data.get("canonicalName")

    if kingdom != "Animalia" or not usage_key or match_type == "NONE" or not canonical:
        return None
    # Must be a binomial scientific name (Genus species)
    parts = canonical.strip().split()
    if len(parts) < 2:
        return None
    canonical = f"{parts[0]} {parts[1]}"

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
            "GENUS": match_data.get("genus") or parts[0],
        },
        "vernacular_en": [],
        "vernacular_tr": [],
        "iucn_category": None,
        "habitats": [],
        "distributions": [],
    }

    # Vernacular names
    v_url = f"https://api.gbif.org/v1/species/{usage_key}/vernacularNames?limit=60"
    v_data, v_status = fetch_json(v_url)
    if v_status == 200 and isinstance(v_data, dict):
        for v in v_data.get("results", []):
            lang = (v.get("language") or "").lower()
            vname = (v.get("vernacularName") or "").strip()
            if not vname or len(vname) > 180:
                continue
            if lang in ("eng", "en"):
                if vname not in result["vernacular_en"]:
                    result["vernacular_en"].append(vname)
            elif lang in ("tur", "tr"):
                if vname not in result["vernacular_tr"]:
                    result["vernacular_tr"].append(vname)

    # IUCN category
    if not is_extinct:
        iucn_url = f"https://api.gbif.org/v1/species/{usage_key}/iucnRedListCategory"
        iucn_data, iucn_status = fetch_json(iucn_url)
        if iucn_status == 200 and isinstance(iucn_data, dict):
            result["iucn_category"] = iucn_data.get("category")
    else:
        result["iucn_category"] = "EXTINCT"

    # Profiles (habitat)
    p_url = f"https://api.gbif.org/v1/species/{usage_key}/speciesProfiles?limit=15"
    p_data, p_status = fetch_json(p_url)
    if p_status == 200 and isinstance(p_data, dict):
        for prof in p_data.get("results", []):
            hab = (prof.get("habitat") or "").strip()
            if hab and hab not in result["habitats"]:
                result["habitats"].append(hab)
            if prof.get("extinct") is True and is_extinct:
                result["iucn_category"] = "EXTINCT"

    # Distributions
    d_url = f"https://api.gbif.org/v1/species/{usage_key}/distributions?limit=25"
    d_data, d_status = fetch_json(d_url)
    if d_status == 200 and isinstance(d_data, dict):
        for dist in d_data.get("results", []):
            loc = (dist.get("locality") or dist.get("country") or "").strip()
            if loc and len(loc) > 2 and loc not in result["distributions"]:
                result["distributions"].append(loc)

    time.sleep(0.08)
    return result


def extract_wikidata_batches(scientific_names: list) -> dict:
    """Batch query Wikidata SPARQL in chunks of 45 species for labels, descriptions, habitats, IUCN, mass/length."""
    results = {name: {
        "qid": None,
        "label_en": None,
        "label_tr": None,
        "desc_en": None,
        "desc_tr": None,
        "iucn_label": None,
        "habitats": [],
        "endemic_to": [],
        "time_periods": [],
        "parent_tr": None,
        "parent_en": None,
    } for name in scientific_names}

    batch_size = 45
    for i in range(0, len(scientific_names), batch_size):
        batch = scientific_names[i:i + batch_size]
        values_str = " ".join(f'"{name}"' for name in batch)
        sparql = f"""
        SELECT ?sciName ?item ?labelEn ?labelTr ?descEn ?descTr ?iucnLabel ?habitatLabel ?timePeriodLabel ?parentLabelTr ?parentLabelEn WHERE {{
          VALUES ?sciName {{ {values_str} }}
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
          OPTIONAL {{
            ?item wdt:P171 ?parent .
            OPTIONAL {{ ?parent rdfs:label ?parentLabelTr FILTER(LANG(?parentLabelTr) = "tr") }}
            OPTIONAL {{ ?parent rdfs:label ?parentLabelEn FILTER(LANG(?parentLabelEn) = "en") }}
          }}
        }}
        """
        url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(sparql)
        data, status = fetch_json(url, headers={"Accept": "application/sparql-results+json"}, timeout=35)
        if status == 200 and isinstance(data, dict) and "results" in data:
            for row in data["results"].get("bindings", []):
                sci = row.get("sciName", {}).get("value")
                if sci not in results:
                    continue
                entry = results[sci]
                if not entry["qid"] and row.get("item"):
                    entry["qid"] = row["item"]["value"].split("/")[-1]
                if row.get("labelEn") and not entry["label_en"]:
                    entry["label_en"] = row["labelEn"]["value"]
                if row.get("labelTr") and not entry["label_tr"]:
                    entry["label_tr"] = row["labelTr"]["value"]
                if row.get("descEn") and not entry["desc_en"]:
                    entry["desc_en"] = row["descEn"]["value"]
                if row.get("descTr") and not entry["desc_tr"]:
                    entry["desc_tr"] = row["descTr"]["value"]
                if row.get("iucnLabel") and not entry["iucn_label"]:
                    entry["iucn_label"] = row["iucnLabel"]["value"]
                if row.get("habitatLabel"):
                    h = row["habitatLabel"]["value"]
                    if h not in entry["habitats"]:
                        entry["habitats"].append(h)
                if row.get("timePeriodLabel"):
                    tp = row["timePeriodLabel"]["value"]
                    if tp not in entry["time_periods"]:
                        entry["time_periods"].append(tp)
                if row.get("parentLabelTr") and not entry["parent_tr"]:
                    entry["parent_tr"] = row["parentLabelTr"]["value"]
                if row.get("parentLabelEn") and not entry["parent_en"]:
                    entry["parent_en"] = row["parentLabelEn"]["value"]
        print(f"  [Wikidata] Batch {i//batch_size + 1}/{(len(scientific_names)+batch_size-1)//batch_size} completed (status={status})")
        time.sleep(0.6)

    return results


def extract_globi_for_species(sci_name: str) -> dict:
    """Fetch GloBI interactions for a given species."""
    encoded = urllib.parse.quote(sci_name)
    url = (
        f"https://api.globalbioticinteractions.org/interaction?"
        f"sourceTaxon={encoded}&"
        f"field=source_taxon_name&field=interaction_type&field=target_taxon_name&field=study_citation&"
        f"limit=60"
    )
    data, status = fetch_json(url, timeout=20)
    records = []
    if status == 200 and isinstance(data, dict):
        cols = data.get("columns", [])
        for row in data.get("data", []):
            rec = dict(zip(cols, row))
            src = (rec.get("source_taxon_name") or "").strip()
            tgt = (rec.get("target_taxon_name") or "").strip()
            itype = (rec.get("interaction_type") or "").strip()
            cit = (rec.get("study_citation") or "").strip()
            if src and tgt and itype and src != tgt:
                records.append({
                    "source": src,
                    "interaction_type": itype,
                    "target": tgt,
                    "citation": cit if cit else None,
                })
    time.sleep(0.05)
    return {"scientific_name": sci_name, "status": status, "interactions": records}


def extract_pbdb_for_species(item: dict) -> dict:
    """Fetch Paleobiology Database (PBDB) taxon and fossil occurrences."""
    sci_name = item["scientific_name"]
    encoded = urllib.parse.quote(sci_name)

    taxon_url = f"https://paleobiodb.org/data1.2/taxa/list.json?name={encoded}&show=attr,app,ecospace,class"
    t_data, t_status = fetch_json(taxon_url, timeout=20)

    occs_url = f"https://paleobiodb.org/data1.2/occs/list.json?base_name={encoded}&show=loc,time,env,ref&limit=15"
    o_data, o_status = fetch_json(occs_url, timeout=20)

    t_records = t_data.get("records", []) if isinstance(t_data, dict) else []
    o_records = o_data.get("records", []) if isinstance(o_data, dict) else []

    intervals = []
    regions = []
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
        env = occ.get("env")
        if env and env not in environments:
            environments.append(env)
        ref = occ.get("ref")
        if ref and ref not in references:
            references.append(ref)

    time.sleep(0.06)
    return {
        "scientific_name": sci_name,
        "is_extinct": item["is_extinct"],
        "taxon_status": t_status,
        "occ_status": o_status,
        "pbdb_hierarchy": pbdb_hierarchy,
        "intervals": intervals[:8],
        "regions": regions[:10],
        "environments": environments[:8],
        "references": references[:8],
    }


def main():
    start_ts = time.time()
    print("=== STAGE 2: RAW EXTRACTION FOR 750 ANIMALIA SPECIES ===")

    # Combine candidate list, preserving uniqueness and extinct flags
    candidates = []
    seen_candidates = set()

    for name in CURATED_EXTINCT_SPECIES:
        norm = name.strip().capitalize()
        if norm not in seen_candidates:
            seen_candidates.add(norm)
            candidates.append({"scientific_name": norm, "is_extinct": True, "group": "EXTINCT"})

    # Group extant species by their 6 major vertebrate/invertebrate divisions for balanced quota sampling
    def classify_candidate_group(idx: int) -> str:
        # Based on order in CURATED_EXTANT_SPECIES:
        # 0..249: Mammalia (250)
        # 250..494: Aves (245)
        # 495..652: Reptilia (158)
        # 653..762: Amphibia (110)
        # 763..967: Fishes (205)
        # 968..end: Insecta (262)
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
        norm = name.strip().capitalize()
        if norm not in seen_candidates:
            seen_candidates.add(norm)
            candidates.append({"scientific_name": norm, "is_extinct": False, "group": classify_candidate_group(idx)})

    # Interleave candidates round-robin across groups so the first 750 covers all 6 extant classes + 55 extinct evenly!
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

    # Check if we already have cached gbif_species.json to reuse without re-fetching existing records
    existing_gbif = {}
    gbif_path = RAW_DIR / "gbif_species.json"
    if gbif_path.exists():
        try:
            with open(gbif_path, "r", encoding="utf-8") as f:
                existing_gbif = json.load(f)
        except Exception:
            existing_gbif = {}

    print("\n[1/4] Extracting GBIF taxonomy, vernacular names, IUCN categories & distributions across all 7 balanced groups...")
    selected_by_group = {g: [] for g in target_quotas}
    verified_gbif = {}

    for grp, quota in target_quotas.items():
        grp_candidates = by_group[grp]
        # Fetch up to quota + 15 buffer for this group
        pool = grp_candidates[:quota + 15]
        to_fetch = []
        for item in pool:
            sci = item["scientific_name"]
            if sci in existing_gbif:
                res = existing_gbif[sci]
                if len(selected_by_group[grp]) < quota and res["scientific_name"] not in verified_gbif:
                    verified_gbif[res["scientific_name"]] = res
                    selected_by_group[grp].append({"scientific_name": res["scientific_name"], "is_extinct": res["is_extinct"]})
            else:
                to_fetch.append(item)

        if len(selected_by_group[grp]) < quota and to_fetch:
            with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
                future_to_item = {executor.submit(extract_gbif_species, item): item for item in to_fetch}
                for future in concurrent.futures.as_completed(future_to_item):
                    res = future.result()
                    if res:
                        sci = res["scientific_name"]
                        if len(selected_by_group[grp]) < quota and sci not in verified_gbif:
                            verified_gbif[sci] = res
                            selected_by_group[grp].append({"scientific_name": sci, "is_extinct": res["is_extinct"]})
        print(f"  [GBIF] Group {grp:10s}: selected {len(selected_by_group[grp])}/{quota} verified Animalia species")

    final_species_items = []
    for grp in ["EXTINCT", "MAMMALIA", "AVES", "REPTILIA", "AMPHIBIA", "PISCES", "INSECTA"]:
        final_species_items.extend(selected_by_group[grp])

    final_sci_names = [x["scientific_name"] for x in final_species_items]
    final_gbif = {name: verified_gbif[name] for name in final_sci_names}
    selected_extinct = [x for x in final_species_items if x["is_extinct"]]
    selected_extant = [x for x in final_species_items if not x["is_extinct"]]

    with open(gbif_path, "w", encoding="utf-8") as f:
        json.dump(final_gbif, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(final_gbif)} GBIF-verified Animalia species to {gbif_path} (Extinct: {len(selected_extinct)}, Extant: {len(selected_extant)})")

    # 2. Extract Wikidata SPARQL in batches
    print("\n[2/4] Extracting Wikidata SPARQL batches (common names, descriptions, habitats, geological periods)...")
    wikidata_data = extract_wikidata_batches(final_sci_names)
    wikidata_path = RAW_DIR / "wikidata_species.json"
    with open(wikidata_path, "w", encoding="utf-8") as f:
        json.dump(wikidata_data, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(wikidata_data)} Wikidata records to {wikidata_path}")

    # 3. Extract GloBI interactions (reusing cached records if already fetched)
    print("\n[3/4] Extracting GloBI ecological interactions...")
    globi_path = RAW_DIR / "globi_interactions.json"
    existing_globi = {}
    if globi_path.exists():
        try:
            with open(globi_path, "r", encoding="utf-8") as f:
                existing_globi = json.load(f)
        except Exception:
            existing_globi = {}

    globi_data = {}
    globi_to_fetch = []
    for sci in final_sci_names:
        if sci in existing_globi:
            globi_data[sci] = existing_globi[sci]
        else:
            globi_to_fetch.append(sci)

    if globi_to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
            future_to_sci = {executor.submit(extract_globi_for_species, sci): sci for sci in globi_to_fetch}
            done_count = 0
            for future in concurrent.futures.as_completed(future_to_sci):
                done_count += 1
                res = future.result()
                globi_data[res["scientific_name"]] = res
                if done_count % 50 == 0 or done_count == len(globi_to_fetch):
                    print(f"  [GloBI] Fetched {done_count}/{len(globi_to_fetch)} new species")

    with open(globi_path, "w", encoding="utf-8") as f:
        json.dump(globi_data, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(globi_data)} GloBI interaction sets to {globi_path}")

    # 4. Extract PBDB data (for all extinct species + sample/fossil-bearing extant species)
    print("\n[4/4] Extracting PBDB fossil occurrences, geological time intervals & paleo-environments...")
    pbdb_path = RAW_DIR / "pbdb_occurrences.json"
    existing_pbdb = {}
    if pbdb_path.exists():
        try:
            with open(pbdb_path, "r", encoding="utf-8") as f:
                existing_pbdb = json.load(f)
        except Exception:
            existing_pbdb = {}

    pbdb_data = {}
    pbdb_targets = selected_extinct + selected_extant[:180]
    pbdb_to_fetch = []
    for item in pbdb_targets:
        sci = item["scientific_name"]
        if sci in existing_pbdb:
            pbdb_data[sci] = existing_pbdb[sci]
        else:
            pbdb_to_fetch.append(item)

    if pbdb_to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
            future_to_item = {executor.submit(extract_pbdb_for_species, item): item for item in pbdb_to_fetch}
            done_count = 0
            for future in concurrent.futures.as_completed(future_to_item):
                done_count += 1
                res = future.result()
                pbdb_data[res["scientific_name"]] = res
                if done_count % 50 == 0 or done_count == len(pbdb_to_fetch):
                    print(f"  [PBDB] Fetched {done_count}/{len(pbdb_to_fetch)} new records")

    with open(pbdb_path, "w", encoding="utf-8") as f:
        json.dump(pbdb_data, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(pbdb_data)} PBDB records to {pbdb_path}")

    elapsed = time.time() - start_ts
    print(f"\n=== RAW EXTRACTION COMPLETE in {elapsed:.1f}s ===")


if __name__ == "__main__":
    main()
