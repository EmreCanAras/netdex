// Georeferenced coordinates (0..1000 x 0..500 Equirectangular World Canvas) for all 28 Netdex geographic_regions

export interface RegionCoord {
  x: number;
  y: number;
  shortLabel: string;
  realm: 'Nearctic' | 'Neotropical' | 'Palearctic' | 'Afrotropical' | 'Indomalayan' | 'Australasian' | 'Antarctic' | 'Marine' | 'Cosmopolitan';
}

export const REGION_COORDS_BY_ID: Record<number, RegionCoord> = {
  1: { x: 500, y: 245, shortLabel: 'Cosmopolitan', realm: 'Cosmopolitan' },
  2: { x: 205, y: 155, shortLabel: 'W. Interior N. America / Laramidia', realm: 'Nearctic' },
  3: { x: 505, y: 122, shortLabel: 'Western & Central Europe', realm: 'Palearctic' },
  4: { x: 705, y: 140, shortLabel: 'Central Asia & Gobi Basin', realm: 'Palearctic' },
  5: { x: 242, y: 222, shortLabel: 'Mesoamerica & Caribbean', realm: 'Neotropical' },
  6: { x: 575, y: 278, shortLabel: 'East African Rift & Serengeti', realm: 'Afrotropical' },
  7: { x: 695, y: 208, shortLabel: 'South Asia & Himalayas', realm: 'Indomalayan' },
  8: { x: 255, y: 165, shortLabel: 'North America (US & Coasts)', realm: 'Nearctic' },
  9: { x: 332, y: 295, shortLabel: 'Amazonia & Atlantic Brazil', realm: 'Neotropical' },
  10: { x: 512, y: 156, shortLabel: 'Mediterranean Europe', realm: 'Palearctic' },
  11: { x: 548, y: 348, shortLabel: 'Southern Africa (Namib & Kalahari)', realm: 'Afrotropical' },
  12: { x: 292, y: 325, shortLabel: 'Andean Cordillera & Pacific', realm: 'Neotropical' },
  13: { x: 775, y: 248, shortLabel: 'Southeast Asia & Sundaland', realm: 'Indomalayan' },
  14: { x: 838, y: 348, shortLabel: 'Australasia & New Guinea', realm: 'Australasian' },
  15: { x: 312, y: 392, shortLabel: 'Patagonia & Pampas', realm: 'Neotropical' },
  16: { x: 505, y: 88, shortLabel: 'N. Europe, UK & Fennoscandia', realm: 'Palearctic' },
  17: { x: 520, y: 468, shortLabel: 'Antarctica & Southern Ocean', realm: 'Antarctic' },
  18: { x: 928, y: 372, shortLabel: 'New Zealand & Oceania', realm: 'Australasian' },
  19: { x: 395, y: 220, shortLabel: 'Global Atlantic Basin', realm: 'Marine' },
  20: { x: 495, y: 198, shortLabel: 'North Africa & Sahara', realm: 'Palearctic' },
  21: { x: 230, y: 102, shortLabel: 'Canada & Boreal Shield', realm: 'Nearctic' },
  22: { x: 785, y: 175, shortLabel: 'East Asia & Tibetan Plateau', realm: 'Palearctic' },
  23: { x: 572, y: 160, shortLabel: 'Anatolia & Caucasus (Türkiye)', realm: 'Palearctic' },
  24: { x: 618, y: 332, shortLabel: 'Madagascar & W. Indian Ocean', realm: 'Afrotropical' },
  25: { x: 715, y: 315, shortLabel: 'Global Indo-Pacific Basin', realm: 'Marine' },
  26: { x: 518, y: 265, shortLabel: 'Congolian & W. African Forests', realm: 'Afrotropical' },
  27: { x: 855, y: 168, shortLabel: 'Japanese Archipelago', realm: 'Palearctic' },
  28: { x: 530, y: 38, shortLabel: 'Arctic Ocean & Circumpolar', realm: 'Marine' },
};

export function resolveRegionCoord(regionId: number, regionName: string): RegionCoord {
  if (REGION_COORDS_BY_ID[regionId]) {
    return REGION_COORDS_BY_ID[regionId];
  }
  // Deterministic fallback for newly created regions
  const hash = Array.from(regionName).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
  return {
    x: 150 + Math.abs(hash % 700),
    y: 90 + Math.abs((hash >> 4) % 320),
    shortLabel: regionName.slice(0, 26),
    realm: 'Cosmopolitan',
  };
}

// Clean stylized world continents SVG silhouettes on 1000 x 500 equirectangular projection
export const WORLD_LANDMASS_PATHS: { name: string; d: string }[] = [
  {
    name: 'North America',
    d: 'M 75,72 L 155,58 L 248,62 L 315,82 L 325,112 L 288,152 L 265,188 L 242,212 L 258,236 L 235,244 L 205,212 L 178,175 L 155,142 L 118,118 L 78,104 Z',
  },
  {
    name: 'Greenland',
    d: 'M 338,36 L 408,32 L 424,62 L 385,88 L 348,76 Z',
  },
  {
    name: 'South America',
    d: 'M 262,242 L 318,248 L 368,282 L 362,334 L 332,388 L 308,432 L 288,425 L 285,362 L 268,308 L 255,268 Z',
  },
  {
    name: 'Europe',
    d: 'M 455,148 L 452,118 L 478,92 L 502,65 L 548,62 L 588,82 L 598,128 L 568,152 L 538,162 L 505,158 L 472,158 Z',
  },
  {
    name: 'Africa',
    d: 'M 452,175 L 515,172 L 568,185 L 605,232 L 608,275 L 582,332 L 552,378 L 522,375 L 508,325 L 492,278 L 452,258 L 438,215 Z',
  },
  {
    name: 'Madagascar',
    d: 'M 612,315 L 626,312 L 624,352 L 608,350 Z',
  },
  {
    name: 'Asia',
    d: 'M 588,78 L 685,62 L 815,68 L 905,92 L 878,138 L 842,178 L 818,225 L 778,262 L 752,242 L 718,248 L 692,225 L 655,205 L 615,212 L 588,182 L 572,152 Z',
  },
  {
    name: 'Japan & Maritime SE Asia',
    d: 'M 852,152 L 866,158 L 858,184 L 844,178 Z M 765,264 L 828,268 L 845,292 L 775,294 Z',
  },
  {
    name: 'Australasia',
    d: 'M 782,318 L 855,312 L 888,348 L 875,388 L 815,385 L 778,358 Z M 918,372 L 938,365 L 932,395 L 912,392 Z',
  },
  {
    name: 'Antarctica',
    d: 'M 140,468 L 360,456 L 620,454 L 865,464 L 880,488 L 125,488 Z',
  },
];
