import React, { useMemo, useState } from 'react';
import type { SpeciesArticleDto } from '../types/wiki';
import {
  IUCN_SCALE_ORDER,
  PHANEROZOIC_PERIODS,
  abbreviateBinomial,
  computeTemporalSpan,
  getLanguageLabel,
  getLifeStatusMeta,
  humanizeEnum,
} from '../utils/taxonomyAndTime';
import { WikiLink } from './WikiLink';

export const Taxobox: React.FC<{
  article: SpeciesArticleDto;
  sectionMenu?: React.ReactNode;
}> = ({ article, sectionMenu }) => {
  const [showAllLangs, setShowAllLangs] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const statusMeta = getLifeStatusMeta(article.lifeStatus);
  const primaryMedia = article.primaryMedia;

  const temporalSpan = useMemo(
    () => computeTemporalSpan(article.occurrences.map((o) => o.temporalExtent)),
    [article.occurrences]
  );

  // Map Ma span (650..0 Ma) onto our 12-column Phanerozoic strip proportionally by period index!
  const markerPosition = useMemo(() => {
    if (!temporalSpan) return null;
    const mapMaToPct = (ma: number) => {
      const clamped = Math.min(Math.max(ma, 0), 650);
      for (let i = 0; i < PHANEROZOIC_PERIODS.length; i++) {
        const p = PHANEROZOIC_PERIODS[i];
        if (clamped <= p.startMa && clamped >= p.endMa) {
          const fracWithin = (p.startMa - clamped) / Math.max(0.0001, p.startMa - p.endMa);
          return ((i + fracWithin) / PHANEROZOIC_PERIODS.length) * 100;
        }
      }
      return 100;
    };
    const left = mapMaToPct(temporalSpan.oldestMa);
    const right = mapMaToPct(temporalSpan.youngestMa);
    return {
      left: `${Math.min(left, 98.5)}%`,
      width: `${Math.max(2.2, right - left)}%`,
    };
  }, [temporalSpan]);

  // Group common names by language
  const groupedLangs = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const cn of article.commonNames) {
      const list = map.get(cn.language) || [];
      list.push(cn.commonName);
      map.set(cn.language, list);
    }
    return Array.from(map.entries());
  }, [article.commonNames]);

  const predatorCount = article.interactions.filter(
    (i) => i.direction === 'OUTGOING' && (i.relationshipType === 'PREDATION' || i.relationshipType === 'SCAVENGING')
  ).length;
  const preyOfCount = article.interactions.filter(
    (i) => i.direction === 'INCOMING' && (i.relationshipType === 'PREDATION' || i.relationshipType === 'SCAVENGING')
  ).length;
  const distinctRegions = new Set(article.occurrences.map((o) => o.regionId)).size;
  const distinctEcosystems = new Set(article.occurrences.map((o) => o.ecosystemId)).size;

  const hasMedia = Boolean(primaryMedia && !imgFailed);

  return (
    <aside className="wiki-taxobox" aria-label="Scientific classification infobox">
      {/* Header */}
      <div className={`wiki-taxobox-header ${statusMeta.isExtinct ? 'extinct' : ''}`}>
        <div className="wiki-taxobox-dexno">
          <svg className="dex-pentagon" viewBox="0 0 24 24" aria-hidden="true">
            <polygon points="12,2 22,9 18,21 6,21 2,9" fill="#0d2238" stroke="#ffffff" strokeWidth="1.8" />
            <polygon points="12,4 12,19 7,18 4.5,10" fill="#e53935" />
            <polygon points="12,4 19.5,10 17,18 12,19" fill="#1e88e5" />
            <circle cx="12" cy="12" r="2.8" fill="#ffffff" />
          </svg>
          <span>No.{String(article.speciesId).padStart(3, '0')}</span>
        </div>
        <div>
          {statusMeta.isExtinct && <span title="Extinct">† </span>}
          {article.primaryCommonName || <i style={{ fontWeight: 700 }}>{article.scientificName}</i>}
        </div>
        {article.primaryCommonName && (
          <div className="wiki-taxobox-sub">
            <i>{article.scientificName}</i>
          </div>
        )}
        {temporalSpan && (
          <div className="wiki-taxobox-sub" style={{ marginTop: 4 }}>
            Temporal range:{' '}
            {article.occurrences[0] ? (
              <WikiLink entityType="interval" id={article.occurrences[0].intervalId}>
                {temporalSpan.label}
              </WikiLink>
            ) : (
              temporalSpan.label
            )}
          </div>
        )}
      </div>

      {/* Specimen Media Plate */}
      {hasMedia && primaryMedia && (
        <div className="wiki-taxobox-media">
          <a
            href={primaryMedia.sourceUrl || primaryMedia.imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="View full-resolution specimen image & license"
          >
            <img
              src={primaryMedia.thumbUrl || primaryMedia.imageUrl}
              alt={
                article.primaryCommonName
                  ? `${article.primaryCommonName} (${article.scientificName})`
                  : article.scientificName
              }
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          </a>
          {primaryMedia.caption && (
            <div className="wiki-taxobox-media-caption">
              {primaryMedia.caption.length > 120
                ? primaryMedia.caption.slice(0, 117) + '…'
                : primaryMedia.caption}
            </div>
          )}
          {(primaryMedia.attribution || primaryMedia.licenseCode) && (
            <div className="wiki-taxobox-media-credit">
              {primaryMedia.attribution && <span>{primaryMedia.attribution}</span>}
              {primaryMedia.attribution && primaryMedia.licenseCode && ' • '}
              {primaryMedia.licenseCode && <span>{primaryMedia.licenseCode}</span>}
            </div>
          )}
        </div>
      )}

      {/* Optional Inline Section Menu */}
      {sectionMenu}

      {/* Authentic Wikipedia Phanerozoic Period Strip */}
      {temporalSpan && markerPosition && (
        <div title={`Temporal range: ${temporalSpan.label}`}>
          <div className="geo-strip">
            {PHANEROZOIC_PERIODS.map((p) => (
              <div
                key={p.symbol}
                className="geo-strip-cell"
                style={{ background: p.color }}
                title={`${p.name} (${p.startMa}–${p.endMa} Ma)`}
              >
                {p.symbol}
              </div>
            ))}
          </div>
          <div className="geo-marker-track">
            <div
              className="geo-marker-bar"
              style={{ left: markerPosition.left, width: markerPosition.width }}
            />
          </div>
        </div>
      )}

      {/* Conservation Status */}
      <div className={`wiki-taxobox-section-bar ${statusMeta.isExtinct ? 'extinct' : ''}`}>
        Conservation status
      </div>
      <div style={{ textAlign: 'center', padding: '6px 8px' }}>
        {IUCN_SCALE_ORDER.some((s) => s.key === article.lifeStatus) ? (
          <>
            <div className="iucn-scale">
              {IUCN_SCALE_ORDER.map((item) => {
                const isActive = item.key === article.lifeStatus;
                return (
                  <div
                    key={item.key}
                    className={`iucn-pill ${isActive ? 'active' : ''}`}
                    title={item.title}
                    style={isActive ? { background: item.bg, color: item.fg } : undefined}
                  >
                    {item.code}
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: 4 }}>{statusMeta.label}</div>
            <div style={{ fontSize: '0.72rem', color: '#54595d' }}>
              {statusMeta.isExtinct ? 'Paleobiology / Fossil Record' : 'IUCN Red List Framework'}
            </div>
          </>
        ) : (
          <div style={{ padding: '4px 0' }}>
            <span className="status-badge" style={{ background: statusMeta.bg, color: statusMeta.fg }}>
              {statusMeta.label}
            </span>
          </div>
        )}
      </div>

      {/* Scientific Classification */}
      <div className={`wiki-taxobox-section-bar ${statusMeta.isExtinct ? 'extinct' : ''}`}>
        Scientific classification
      </div>
      <table className="wiki-taxobox-table">
        <tbody>
          {article.lineage.map((node) => {
            const isItalic = node.taxonomicRank === 'GENUS' || node.taxonomicRank === 'SUBGENUS';
            return (
              <tr key={node.taxonId}>
                <td>{humanizeEnum(node.taxonomicRank)}:</td>
                <td>
                  <WikiLink entityType="taxon" id={node.taxonId} italic={isItalic}>
                    {node.taxonName}
                  </WikiLink>
                </td>
              </tr>
            );
          })}
          <tr>
            <td>Species:</td>
            <td>
              <strong>
                <i>
                  {statusMeta.isExtinct ? '†' : ''}
                  {abbreviateBinomial(article.scientificName)}
                </i>
              </strong>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Binomial Name */}
      <div className={`wiki-taxobox-section-bar ${statusMeta.isExtinct ? 'extinct' : ''}`}>
        Binomial name
      </div>
      <div style={{ textAlign: 'center', padding: '7px 6px' }}>
        <strong style={{ fontSize: '0.94rem' }}>
          <i>
            {statusMeta.isExtinct ? '†' : ''}
            {article.scientificName}
          </i>
        </strong>
      </div>

      {/* Ecological Profile Summary */}
      <div className={`wiki-taxobox-section-bar ${statusMeta.isExtinct ? 'extinct' : ''}`}>
        Ecological &amp; spatial index
      </div>
      <table className="wiki-taxobox-table">
        <tbody>
          <tr>
            <td>Biomes (GET):</td>
            <td>{distinctEcosystems} documented</td>
          </tr>
          <tr>
            <td>Regions:</td>
            <td>{distinctRegions} biogeographic zones</td>
          </tr>
          <tr>
            <td>Trophic links:</td>
            <td>
              {article.interactions.length} total ({predatorCount} prey/food, {preyOfCount} predators)
            </td>
          </tr>
        </tbody>
      </table>

      {/* Multilingual Vernacular Names */}
      {groupedLangs.length > 0 && (
        <>
          <div
            className={`wiki-taxobox-section-bar ${statusMeta.isExtinct ? 'extinct' : ''}`}
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>In {groupedLangs.length} languages</span>
            <button
              type="button"
              className="wiki-edit-section-link"
              onClick={() => setShowAllLangs((v) => !v)}
            >
              [{showAllLangs ? 'hide' : 'show'}]
            </button>
          </div>
          {showAllLangs && (
            <table className="wiki-taxobox-table">
              <tbody>
                {groupedLangs.map(([lang, names]) => (
                  <tr key={lang}>
                    <td>{getLanguageLabel(lang).split(' ')[0]}:</td>
                    <td>{names.slice(0, 3).join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </aside>
  );
};
