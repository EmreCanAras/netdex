import outlines from '../assets/continents.json';
import type { HabitatAtlasDto } from '../types/wiki';

export interface Continent {
  name: keyof typeof outlines;
  regions: number[];
  label: [number, number];
  // Longitude, latitude, width and height in degrees for the initial camera.
  camera: [number, number, number, number];
}

export const continents: Continent[] = [
  { name: 'North America', regions: [2, 5, 8, 21], label: [-104, 48], camera: [-103, 44, 122, 86] },
  { name: 'South America', regions: [9, 12, 15], label: [-59, -12], camera: [-59, -22, 63, 84] },
  { name: 'Europe', regions: [3, 10, 16], label: [14, 52], camera: [16, 54, 75, 49] },
  { name: 'Africa', regions: [6, 11, 20, 24, 26], label: [19, 6], camera: [17, 1, 92, 90] },
  { name: 'Asia', regions: [4, 7, 13, 22, 23, 27], label: [95, 44], camera: [95, 34, 151, 105] },
  { name: 'Oceania', regions: [14, 18], label: [136, -24], camera: [144, -24, 86, 64] },
  { name: 'Antarctica', regions: [17], label: [10, -76], camera: [0, -76, 360, 35] },
];

// Approximate extents for the geographic_regions in 02_seed.sql. Coordinates
// use longitude/latitude. Marine records extend beyond the coastline.
const areas: Record<number, string> = {
  2: '-121,53 -109,55 -97,49 -97,38 -103,29 -112,34 -116,43',
  3: '-6,49 1,51 8,56 26,55 24,48 15,45 8,44 0,43',
  4: '50,48 63,54 95,51 119,49 114,41 95,38 78,42 61,39',
  5: '-118,32 -106,32 -96,26 -86,24 -73,27 -60,19 -64,11 -76,7 -84,6 -100,15',
  6: '29,13 40,14 50,8 44,0 41,-13 35,-17 28,-10 31,-3 28,3',
  7: '66,25 74,36 94,29 91,19 82,7 79,5 72,17',
  8: '-126,49 -97,49 -83,46 -68,48 -66,40 -79,33 -78,25 -94,28 -106,31 -118,32',
  9: '-77,3 -67,7 -51,4 -43,-3 -34,-7 -40,-20 -49,-26 -56,-16 -65,-12 -73,-12',
  10: '-10,44 4,43 14,46 28,44 27,34 10,36 -7,35',
  11: '12,-17 23,-15 33,-17 36,-24 29,-34 19,-36 13,-27',
  12: '-80,9 -71,11 -73,0 -71,-9 -64,-18 -66,-30 -73,-42 -77,-32 -73,-19 -83,-5',
  13: '94,23 105,22 109,15 124,20 128,6 121,-9 105,-9 96,2 100,10',
  14: '110,-10 132,-12 133,-1 152,0 156,-14 155,-40 146,-45 131,-38 110,-36',
  15: '-72,-32 -60,-29 -52,-33 -61,-43 -66,-55 -76,-56',
  16: '-25,67 5,72 32,72 32,60 17,55 3,55 1,50 -11,50',
  17: '-180,-68 -125,-71 -65,-61 0,-69 60,-64 145,-65 180,-71 180,-90 -180,-90',
  18: '162,-33 179,-32 180,-41 168,-49 164,-46',
  20: '-11,32 -5,36 2,37 11,37 10,34 3,34 -5,31',
  21: '-140,60 -124,65 -98,62 -76,65 -57,55 -66,45 -96,49 -125,49',
  22: '78,37 94,41 116,41 133,45 129,33 116,21 103,24 96,29 80,30',
  23: '26,42 37,42 44,45 50,41 44,37 33,35 26,37',
  24: '43,-11 51,-10 52,-19 48,-26 42,-27 42,-19',
  26: '-16,11 1,10 10,5 23,6 30,2 26,-7 14,-7 7,2 -6,4',
  27: '128,34 137,36 141,46 146,45 141,34 129,30',
};

// Illustrative corridors for rivers, coasts and mountain systems within each
// recorded region. Other habitats use the region outline clipped to land.
const corridors: Record<number, Record<number, string>> = {
  1: { 7: '74,16 76,12 77,9' },
  4: { 3: '0,43 2,44 3,45', 7: '70,28 72,27 72,25', 8: '-115,36 -112,34 -108,32' },
  7: { 3: '0,49 6,51 11,52', 5: '-103,21 -99,19 -96,18' },
  12: { 2: '-111,51 -109,47 -106,44 -105,40 -103,36', 4: '98,44 103,43 109,44', 5: '-104,29 -102,26 -100,25' },
  13: { 2: '-106,49 -101,44 -98,38 -96,33', 3: '-3,51 3,49 9,50' },
  8: {
    2: '-110,49 -106,46 -103,43 -101,39 -96,37', 3: '6,52 8,48 12,48 19,47 22,45 29,45',
    5: '-104,22 -99,19 -92,18 -89,15 -84,10', 6: '32,10 31,5 33,0 30,-4 31,-9 35,-13',
    7: '77,30 81,26 88,25 91,22', 8: '-94,47 -91,43 -90,38 -91,33 -89,29',
    9: '-75,-5 -71,-4 -66,-3 -60,-3 -55,-2 -49,0', 10: '-8,40 0,41 10,45 19,43 26,44',
    11: '18,-18 23,-20 27,-18 34,-18', 12: '-76,-4 -74,-10 -69,-15 -68,-21',
    13: '100,21 102,18 106,14 105,10', 14: '147,-27 144,-32 141,-34 139,-35',
    15: '-59,-31 -59,-34 -56,-35', 16: '6,60 13,58 20,63 26,64',
    18: '176,-37 175,-39 171,-43', 20: '31,31 31,27 33,24 31,18',
    21: '-121,62 -114,60 -109,57 -99,53 -92,50', 22: '95,33 102,29 110,30 121,31',
    23: '30,40 34,41 38,39 41,38', 24: '47,-14 46,-19 44,-21', 26: '25,0 20,2 17,-1 15,-4 12,-6',
    27: '139,37 140,36 138,35',
  },
  9: {
    3: '-2,48 3,51 8,54 15,54', 5: '-96,21 -91,19 -87,21 -81,23 -74,20 -68,18',
    6: '49,9 45,2 40,-4 39,-10', 8: '-70,44 -75,38 -81,31 -82,26 -89,29 -96,28',
    9: '-51,1 -44,-2 -36,-7 -39,-16 -42,-23', 12: '-80,0 -77,-12 -70,-20 -72,-33',
    13: '104,11 108,14 109,5 117,6', 16: '-6,55 -3,58 6,59 13,65',
    18: '173,-35 178,-38 173,-42 168,-46', 21: '-64,54 -60,50 -65,45',
    23: '26,40 27,37 32,36 36,36', 24: '48,-13 50,-16 48,-22 45,-25',
  },
  11: {
    3: '-15,47 -12,51 -9,55', 5: '-85,18 -77,16 -69,16', 6: '53,8 49,0 44,-8',
    7: '70,16 75,6 84,5 89,14', 8: '-63,42 -70,34 -75,26', 9: '-31,-5 -33,-15 -39,-25',
    12: '-85,-4 -81,-15 -76,-30', 13: '111,16 114,10 121,5', 14: '157,-16 159,-26 154,-36',
    18: '162,-34 164,-40 160,-46', 21: '-54,56 -50,51 -54,46',
    22: '126,34 125,28 120,22', 23: '26,35 30,34 35,34',
  },
  6: {
    2: '-115,49 -111,44 -107,39', 3: '5,45 9,47 14,47 17,46', 5: '-106,26 -101,20 -95,17',
    6: '38,12 36,6 37,0 35,-6', 7: '74,34 81,30 89,28 95,29', 8: '-84,34 -79,39 -74,44',
    10: '-2,43 2,42 10,44 14,41', 11: '27,-30 29,-28 31,-25', 15: '-70,-34 -71,-42 -72,-49',
  },
  5: {17: '-160,-71 -110,-72 -66,-65 -10,-72 60,-66 120,-67 170,-74'},
};

const grasslands: Record<number, string> = {
  3: '10,52 18,50 23,51 24,47 17,46 13,49',
  4: '55,53 68,50 80,51 97,48 108,50 117,47 112,43 93,46 71,47 59,49',
  5: '-109,30 -103,32 -100,27 -101,22 -105,23',
  6: '29,7 35,6 37,2 41,3 39,-3 36,-4 40,-9 34,-14 30,-10 33,-5 31,-3 34,1 29,3',
  7: '70,25 76,26 77,22 81,21 79,14 75,16 75,21',
  8: '-107,49 -96,49 -94,43 -98,39 -96,31 -102,31 -103,39 -106,43',
  9: '-57,-9 -50,-5 -43,-10 -46,-16 -50,-21 -56,-18 -52,-13',
  14: '116,-21 123,-14 132,-12 137,-16 144,-13 148,-21 138,-23 133,-18 124,-19',
  16: '-7,58 -3,58 -2,55 1,52 -5,52',
  22: '101,43 109,43 117,47 121,45 115,41 105,40',
  24: '44,-16 48,-13 47,-18 46,-24 43,-23 45,-20',
};

export function extent(ecosystem: number, region: number) {
  const line = corridors[ecosystem]?.[region];
  const points = line || (ecosystem === 3 && grasslands[region]) || areas[region];
  if (line || region === 17) return { points, line: !!line };
  // Round off the corners of broad, illustrative regional boundaries.
  const vertices = points.split(' ').map(pair => pair.split(',').map(Number));
  const path = vertices.map(([x, y], i) => {
    const [u, v] = vertices[(i + 1) % vertices.length];
    return `Q${x},${y} ${(x + u) / 2},${(y + v) / 2}`;
  });
  const [x, y] = vertices[0], [u, v] = vertices[vertices.length - 1];
  return { points, line: false, path: `M${(x + u) / 2},${(y + v) / 2}${path.join('')}Z` };
}

const descriptions: Record<number, [string, string]> = {
  1: ['Tropical forests', 'Dense rainforest canopies and misty mountain forests.'],
  2: ['Temperate & boreal forests', 'Seasonal woodlands, mixed forests and northern taiga.'],
  3: ['Savannas & grasslands', 'Open plains, grassy steppes and scattered shrubs.'],
  4: ['Deserts & dry shrublands', 'Dunes, rocky deserts and thorn scrub shaped by scarce rain.'],
  5: ['Polar ice & tundra', 'Ice sheets, frozen ground and windswept tundra.'],
  6: ['Mountains & caves', 'Alpine ridges, high slopes and underground limestone caves.'],
  7: ['Farms & settlements', 'Fields, orchards and the green edges of towns.'],
  8: ['Rivers, lakes & wetlands', 'Freshwater channels, marshes and flooded forests.'],
  9: ['Coasts & mangroves', 'Tidal shores and estuaries where rivers meet the sea.'],
  10: ['Reefs & shelves', 'Sunlit coral, kelp forests and seagrass beds.'],
  11: ['Open ocean & deep sea', 'Offshore waters from the surface to the abyss.'],
  12: ['Ancient floodplains', 'Fossil beds left by prehistoric rivers and swamps.'],
  13: ['Prehistoric seas', 'Ancient inland seas, shallow shelves and carbonate reefs.'],
};

export function habitatsFor(atlas: HabitatAtlasDto, continent: Continent) {
  const habitats = atlas.ecosystems.flatMap(eco => {
    const id = eco.ecosystemId;
    const regions = atlas.matrix.filter(cell => cell.ecosystemId === id &&
      cell.speciesCount > 0 && continent.regions.includes(cell.regionId));
    if (!regions.length) return [];
    const [name, summary] = descriptions[id] ?? [eco.ecosystemName, eco.description];
    return [{ id, name, summary, regions, image: descriptions[id] ? '/atlas/' + id + '.jpg' : '/atlas/earth.jpg' }];
  });
  const featured: Partial<Record<Continent['name'], number>> = {
    Africa: 3, Antarctica: 5, 'South America': 8, Asia: 6, Oceania: 9,
  };
  const first = featured[continent.name];
  return habitats.sort((a, b) => Number(b.id === first) - Number(a.id === first));
}

export type Habitat = ReturnType<typeof habitatsFor>[number];
