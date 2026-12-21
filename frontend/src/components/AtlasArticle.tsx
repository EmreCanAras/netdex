import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, PawPrint, Volume2 } from 'lucide-react';
import { wikiApi } from '../api/client';
import type { SpeciesArticleDto, SpeciesSummary } from '../types/wiki';
import { getLanguageLabel, getLifeStatusMeta, humanizeEnum } from '../utils/taxonomyAndTime';

export function AnimalImage({ animal, original }: { animal: SpeciesSummary; original?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const thumb = animal.primaryThumbUrl;
  const src = [thumb, thumb?.replace('thumb.wikimedia.org', 'upload.wikimedia.org'), original]
    .find(url => url && !failed.includes(url));
  return src ? <img loading={original ? 'eager' : 'lazy'} alt={animal.primaryCommonName || animal.scientificName}
    src={src} onError={() => setFailed(previous => [...previous, src])} /> :
    <span className="atlas-missing" title="Image unavailable"><PawPrint size={26} /></span>;
}

interface ArticleProps {
  replay?: () => void;
  playing: boolean;
  animal: SpeciesSummary;
  position: number;
  total: number;
  move: (index: number) => void;
}

export function AtlasArticle({ animal, position, total, move, replay, playing }: ArticleProps) {
  const [article, setArticle] = useState<SpeciesArticleDto>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const status = getLifeStatusMeta(animal.lifeStatus);
  const media = article?.primaryMedia;

  useEffect(() => {
    let current = true;
    setError(false);
    wikiApi.getSpeciesArticle(animal.speciesId)
      .then(data => { if (current) setArticle(data); })
      .catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [animal.speciesId, retry]);

  return <>
    <div className="atlas-portrait">
      <div className="atlas-photo">
        <AnimalImage animal={animal} original={media?.imageUrl} />
        {replay && <button type="button" className="atlas-replay" onClick={replay} data-playing={playing}
          title="Play animal sound" aria-label="Play animal sound">
          <Volume2 size={17} />
        </button>}
      </div>
      <div>
        <i>{animal.scientificName}</i>
        <strong>{status.label}</strong>
        <Link to={`/wiki/species/${animal.speciesId}`}>Full article <ArrowUpRight size={14} /></Link>
        {total > 1 && <div className="atlas-step">
          <button aria-label="Previous animal" onClick={() => move((position + total - 1) % total)}><ChevronLeft size={16} /></button>
          <span>{position + 1} / {total}</span>
          <button aria-label="Next animal" onClick={() => move((position + 1) % total)}><ChevronRight size={16} /></button>
        </div>}
      </div>
    </div>
    {error ? <div className="atlas-message" role="alert">Couldn’t load this profile.
      <button className="wiki-btn" onClick={() => setRetry(n => n + 1)}>Try again</button>
    </div> : !article ? <p className="atlas-message" role="status">Loading profile…</p> :
      <article className="atlas-details" tabIndex={0} aria-label="Animal details">
        {media && <small><a href={media.sourceUrl || media.imageUrl} target="_blank" rel="noreferrer">
          {media.attribution || media.sourceProvider || 'Image source'} {media.licenseCode}
        </a></small>}
        {article.facts.some(f => f.publicationStatus === 'PUBLISHED') && <h3>Field notes</h3>}
        {article.facts.filter(f => f.publicationStatus === 'PUBLISHED').map(f => <p key={f.factId}>{f.factText}</p>)}
        <h3>Classification</h3>
        <dl>{article.lineage.map(t => <div key={t.taxonId}>
          <dt>{humanizeEnum(t.taxonomicRank)}</dt>
          <dd><Link to={`/wiki/taxon/${t.taxonId}`}>{t.taxonName}</Link></dd>
        </div>)}</dl>
        <h3>Habitats & distribution</h3>
        {article.occurrences.map(o => <p key={o.occurrenceId}>
          <strong>{o.regionName}</strong><br />{o.ecosystemName}
          <small>{humanizeEnum(o.occurrenceStatus)} · {o.intervalName} · {o.temporalExtent}</small>
        </p>)}
        {!!article.interactions.length && <h3>Ecological relationships</h3>}
        {article.interactions.map(edge => {
          const target = edge.sourceSpeciesId === animal.speciesId;
          const otherId = target ? edge.targetSpeciesId : edge.sourceSpeciesId;
          const name = target ? edge.targetCommonName || edge.targetScientificName : edge.sourceCommonName || edge.sourceScientificName;
          return <p key={edge.interactionId}>
            <Link to={`/wiki/species/${otherId}`}>{name}</Link> · {humanizeEnum(edge.relationshipType)}
            <small>{edge.sourceScientificName} → {edge.targetScientificName} · {humanizeEnum(edge.evidenceStatus)}</small>
            {edge.interactionFacts.join(' ')}
          </p>;
        })}
        {!!article.commonNames.length && <h3>Common names</h3>}
        <dl>{article.commonNames.map(c => <div key={c.commonNameId}>
          <dt>{getLanguageLabel(c.language)}</dt><dd>{c.commonName}</dd>
        </div>)}</dl>
        {!!article.collections.length && <h3>Collections</h3>}
        {article.collections.map(c => <p key={c.collectionId}><Link to={`/wiki/collection/${c.collectionId}`}>{c.title}</Link></p>)}
        {!!article.genusSiblings.length && <h3>Related species</h3>}
        {article.genusSiblings.map(s => <p key={s.speciesId}><Link to={`/wiki/species/${s.speciesId}`}>{s.scientificName}</Link></p>)}
        {!!article.references.length && <h3>References</h3>}
        {article.references.map(r => <p key={r.citationId}><strong>{r.title}</strong> {r.citationDetails}</p>)}
      </article>}
  </>;
}
