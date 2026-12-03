import type { EntityType } from '../types/wiki';

export interface StatusMeta {
  code: string;
  label: string;
  bg: string;
  fg: string;
  border: string;
  isExtinct: boolean;
}

export const IUCN_SCALE_ORDER = [
  { key: 'EXTINCT', code: 'EX', title: 'Extinct', bg: '#000000', fg: '#ffffff' },
  { key: 'EXTINCT_IN_THE_WILD', code: 'EW', title: 'Extinct in the Wild', bg: '#542344', fg: '#ffffff' },
  { key: 'CRITICALLY_ENDANGERED', code: 'CR', title: 'Critically Endangered', bg: '#cc3333', fg: '#ffffff' },
  { key: 'ENDANGERED', code: 'EN', title: 'Endangered', bg: '#cc6633', fg: '#ffffff' },
  { key: 'VULNERABLE', code: 'VU', title: 'Vulnerable', bg: '#cc9900', fg: '#ffffff' },
  { key: 'NEAR_THREATENED', code: 'NT', title: 'Near Threatened', bg: '#006666', fg: '#ffffff' },
  { key: 'LEAST_CONCERN', code: 'LC', title: 'Least Concern', bg: '#006666', fg: '#ffffff' },
];

export function getLifeStatusMeta(status: string | null | undefined): StatusMeta {
  switch (status) {
    case 'EXTINCT':
      return { code: '† EX', label: 'Extinct (Fossil / Prehistoric)', bg: '#222222', fg: '#f5d0a9', border: '#000000', isExtinct: true };
    case 'EXTINCT_IN_THE_WILD':
      return { code: 'EW', label: 'Extinct in the Wild', bg: '#542344', fg: '#ffffff', border: '#3d1931', isExtinct: false };
    case 'CRITICALLY_ENDANGERED':
      return { code: 'CR', label: 'Critically Endangered', bg: '#cc3333', fg: '#ffffff', border: '#991f1f', isExtinct: false };
    case 'ENDANGERED':
      return { code: 'EN', label: 'Endangered', bg: '#d9652b', fg: '#ffffff', border: '#a84819', isExtinct: false };
    case 'VULNERABLE':
      return { code: 'VU', label: 'Vulnerable', bg: '#c99700', fg: '#ffffff', border: '#997300', isExtinct: false };
    case 'NEAR_THREATENED':
      return { code: 'NT', label: 'Near Threatened', bg: '#3c7a57', fg: '#ffffff', border: '#2b593f', isExtinct: false };
    case 'LEAST_CONCERN':
      return { code: 'LC', label: 'Least Concern', bg: '#006666', fg: '#ffffff', border: '#004d4d', isExtinct: false };
    case 'DATA_DEFICIENT':
      return { code: 'DD', label: 'Data Deficient', bg: '#72777d', fg: '#ffffff', border: '#54595d', isExtinct: false };
    case 'EXTANT':
    default:
      return { code: 'EXT', label: status ? humanizeEnum(status) : 'Extant', bg: '#3366cc', fg: '#ffffff', border: '#2a4b8d', isExtinct: false };
  }
}

export function humanizeEnum(raw: string): string {
  return raw
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function abbreviateBinomial(scientificName: string): string {
  const parts = scientificName.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}. ${parts.slice(1).join(' ')}`;
  }
  return scientificName;
}

export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  tr: 'Türkçe (Turkish)',
  de: 'Deutsch (German)',
  fr: 'Français (French)',
  es: 'Español (Spanish)',
  it: 'Italiano (Italian)',
  pt: 'Português (Portuguese)',
  ru: 'Русский (Russian)',
  zh: '中文 (Chinese)',
  ja: '日本語 (Japanese)',
  ar: 'العربية (Arabic)',
  nl: 'Nederlands (Dutch)',
  pl: 'Polski (Polish)',
  sv: 'Svenska (Swedish)',
};

export function getLanguageLabel(code: string): string {
  const lower = code.toLowerCase();
  return LANGUAGE_NAMES[lower] || code.toUpperCase();
}

export function getRelationshipStyle(type: string): {
  color: string;
  bg: string;
  verbOut: string;
  verbIn: string;
} {
  switch (type) {
    case 'PREDATION':
      return { color: '#b32424', bg: '#fee7e6', verbOut: 'Preys upon', verbIn: 'Preyed upon by' };
    case 'SCAVENGING':
      return { color: '#ac6600', bg: '#fef6e7', verbOut: 'Scavenges', verbIn: 'Scavenged by' };
    case 'PARASITISM':
      return { color: '#6b3fa0', bg: '#f3ecfa', verbOut: 'Parasitizes', verbIn: 'Host to parasite' };
    case 'COMPETITION':
      return { color: '#c75b12', bg: '#fff0e5', verbOut: 'Competes with', verbIn: 'Competes with' };
    case 'MUTUALISM':
      return { color: '#14866d', bg: '#d5fdf4', verbOut: 'Mutualistic partner with', verbIn: 'Mutualistic partner with' };
    case 'COMMENSALISM':
      return { color: '#2a4b8d', bg: '#eaf3ff', verbOut: 'Commensal with', verbIn: 'Hosts commensal' };
    case 'HERBIVORY':
      return { color: '#2e7d32', bg: '#e8f5e9', verbOut: 'Grazes / feeds on', verbIn: 'Consumed by' };
    default:
      return { color: '#54595d', bg: '#eaecf0', verbOut: humanizeEnum(type), verbIn: humanizeEnum(type) };
  }
}

// Authentic Wikipedia Phanerozoic Geological Period Strip (538.8 Ma -> 0 Ma)
export interface GeoPeriodCell {
  symbol: string;
  name: string;
  startMa: number;
  endMa: number;
  color: string;
}

export const PHANEROZOIC_PERIODS: GeoPeriodCell[] = [
  { symbol: 'PreꞒ', name: 'Precambrian', startMa: 650, endMa: 538.8, color: '#f74370' },
  { symbol: 'Ꞓ', name: 'Cambrian', startMa: 538.8, endMa: 485.4, color: '#7fa056' },
  { symbol: 'O', name: 'Ordovician', startMa: 485.4, endMa: 443.8, color: '#009270' },
  { symbol: 'S', name: 'Silurian', startMa: 443.8, endMa: 419.2, color: '#b3e1b6' },
  { symbol: 'D', name: 'Devonian', startMa: 419.2, endMa: 358.9, color: '#cb8c37' },
  { symbol: 'C', name: 'Carboniferous', startMa: 358.9, endMa: 298.9, color: '#67a599' },
  { symbol: 'P', name: 'Permian', startMa: 298.9, endMa: 251.9, color: '#f04028' },
  { symbol: 'T', name: 'Triassic', startMa: 251.9, endMa: 201.4, color: '#812b92' },
  { symbol: 'J', name: 'Jurassic', startMa: 201.4, endMa: 145.0, color: '#34b2c9' },
  { symbol: 'K', name: 'Cretaceous', startMa: 145.0, endMa: 66.0, color: '#7fc64e' },
  { symbol: 'Pg', name: 'Paleogene', startMa: 66.0, endMa: 23.03, color: '#fd9a52' },
  { symbol: 'N', name: 'Neogene & Quaternary', startMa: 23.03, endMa: 0.0, color: '#ffe619' },
];

export function parseTemporalExtentMa(extent: string): { startMa: number; endMa: number } | null {
  const m = extent.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*Ma/i);
  if (m) {
    const a = parseFloat(m[1]);
    const b = parseFloat(m[2]);
    return { startMa: Math.max(a, b), endMa: Math.min(a, b) };
  }
  const single = extent.match(/(\d+(?:\.\d+)?)\s*Ma/i);
  if (single) {
    const v = parseFloat(single[1]);
    return { startMa: v, endMa: v };
  }
  return null;
}

export function computeTemporalSpan(extents: string[]): {
  oldestMa: number;
  youngestMa: number;
  label: string;
} | null {
  let oldest = -1;
  let youngest = Number.POSITIVE_INFINITY;
  for (const ext of extents) {
    const parsed = parseTemporalExtentMa(ext);
    if (parsed) {
      if (parsed.startMa > oldest) oldest = parsed.startMa;
      if (parsed.endMa < youngest) youngest = parsed.endMa;
    }
  }
  if (oldest < 0) return null;
  const fmt = (n: number) => (n === 0 ? '0' : n < 1 ? n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : n.toFixed(1).replace(/\.0$/, ''));
  const label =
    oldest <= 0.02 && youngest === 0
      ? 'Holocene – Present (0.0117–0 Ma)'
      : `${fmt(oldest)}–${fmt(youngest)} Ma`;
  return { oldestMa: oldest, youngestMa: youngest, label };
}

export function entityWikiPath(entityType: EntityType, id: number): string {
  return `/wiki/${entityType}/${id}`;
}
