import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Globe2, Layers, PawPrint, Volume2, VolumeX } from 'lucide-react';
import { wikiApi } from '../api/client';
import { AtlasMap } from '../components/AtlasMap';
import { AtlasArticle, AnimalImage } from '../components/AtlasArticle';
import { WikiLayout } from '../components/WikiLayout';
import type { HabitatAtlasDto, SpeciesSummary } from '../types/wiki';
import { continents, habitatsFor, type Habitat } from '../utils/atlas';
import { getLifeStatusMeta } from '../utils/taxonomyAndTime';
import { hasCall, useAtlasAudio } from '../utils/atlasAudio';
import '../styles/atlas.css';

async function loadAnimals(habitat: Habitat) {
  const lists = await Promise.all(habitat.regions.map(async ({ regionId, speciesCount }) => {
    const pages = [];
    for (let offset = 0; offset < speciesCount; offset += 200) {
      pages.push(wikiApi.listSpecies({ regionId, ecosystemId: habitat.id, limit: 200, offset }));
    }
    return (await Promise.all(pages)).flat();
  }));
  const unique = new Map(lists.flat(2).map(item => [item.speciesId, item]));
  return Array.from(unique.values()).sort((a, b) =>
    Number(hasCall(b.scientificName)) - Number(hasCall(a.scientificName)) ||
    Number(Boolean(b.primaryThumbUrl)) - Number(Boolean(a.primaryThumbUrl)) ||
    (a.primaryCommonName || a.scientificName).localeCompare(b.primaryCommonName || b.scientificName));
}

export function AtlasPage() {
  const [params, navigate] = useSearchParams();
  const continent = continents.find(c => c.name === params.get('continent'));
  const [atlas, setAtlas] = useState<HabitatAtlasDto>();
  const [animals, setAnimals] = useState<SpeciesSummary[]>();
  const [preview, setPreview] = useState<Habitat>();
  const lastAnimal = useRef<number | undefined>(undefined);
  const [atlasError, setAtlasError] = useState(false);
  const [animalsError, setAnimalsError] = useState(false);
  const [retry, setRetry] = useState(0);
  const habitats = useMemo(() => atlas && continent ? habitatsFor(atlas, continent) : [], [atlas, continent]);
  const selected = habitats.find(h => h.id === Number(params.get('habitat')));
  const highlighted = selected || habitats.find(h => h === preview) || habitats[0];
  const animal = selected && animals?.find(s => s.speciesId === Number(params.get('animal')));
  const sound = useAtlasAudio(continent, selected?.id, animal?.scientificName);
  const callCount = animals?.filter(s => hasCall(s.scientificName)).length;
  const soundLabel = sound.failed ? 'Retry audio' : sound.enabled ? 'Mute sound' : 'Enable sound';
  const location = { continent: continent?.name || '' };

  useEffect(() => {
    if (atlas) return;
    let current = true;
    setAtlasError(false);
    wikiApi.getHabitatAtlas().then(result => { if (current) setAtlas(result); })
      .catch(() => { if (current) setAtlasError(true); });
    return () => { current = false; };
  }, [atlas, retry]);

  useEffect(() => {
    let current = true;
    setAnimals(undefined);
    setAnimalsError(false);
    if (selected) {
      setPreview(selected);
      lastAnimal.current = undefined;
      loadAnimals(selected).then(result => { if (current) setAnimals(result); })
        .catch(() => { if (current) setAnimalsError(true); });
    }
    return () => { current = false; };
  }, [selected, retry]);

  useEffect(() => {
    if (animal) lastAnimal.current = animal.speciesId;
    else if (selected && lastAnimal.current) {
      document.getElementById(`atlas-animal-${lastAnimal.current}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [animal, selected]);

  function showAnimal(speciesId: number, replace = false) {
    if (selected) navigate({ ...location, habitat: String(selected.id), animal: String(speciesId) }, { replace });
  }

  const error = atlasError || (selected && animalsError);
  return (
    <WikiLayout lockViewport atlas>
      <div className="atlas">
        <AtlasMap continent={continent} habitat={highlighted} select={next => {
          if (next) sound.enter();
          setPreview(undefined);
          navigate(next ? { continent: next.name } : {});
        }}>
          {continent && <div className="atlas-audio" role="group" aria-label="Wildlife audio">
            <button type="button" title={soundLabel} aria-label={soundLabel} onClick={sound.toggle}>
              {sound.enabled && !sound.failed ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            {sound.failed ? <small role="status">Audio unavailable</small> :
              <input type="range" aria-label="Sound volume" min="0" max="100"
                value={sound.enabled ? Math.round(sound.volume * 100) : 0}
                onChange={event => sound.changeVolume(Number(event.target.value) / 100)} />}
          </div>}
        </AtlasMap>
        {continent && <aside className="atlas-panel" aria-label="Wildlife explorer">
          <header className="atlas-panel-header">
            {selected ? <button className="atlas-return" onClick={() =>
              navigate(animal ? { ...location, habitat: String(selected.id) } : location)}>
              <ArrowLeft size={16} /> {animal ? selected.name : continent.name}
            </button> : <span><Globe2 size={15} /> Continent</span>}
            <h2 aria-live="polite">{animal ? animal.primaryCommonName || animal.scientificName : selected?.name || continent.name}</h2>
          </header>
          {error ? <div className="atlas-message" role="alert">
            Couldn’t load {atlasError ? 'habitats' : 'animals'}.
            <button className="wiki-btn" onClick={() => setRetry(n => n + 1)}>Try again</button>
          </div> : !atlas || (selected && !animals) ?
            <p className="atlas-message" role="status">Loading {selected ? 'animals' : 'habitats'}…</p> :
            !selected ? <>
              <div className="atlas-count"><Layers /> {habitats.length} habitats</div>
              <div className="atlas-list" key={continent.name}>
                {habitats.map(h => (
                  <button key={h.id} className={highlighted === h ? 'is-active' : ''}
                    onMouseMove={() => setPreview(h)} onFocus={() => setPreview(h)}
                    onClick={() => navigate({ ...location, habitat: String(h.id) })}>
                    <img src={h.image} alt="" />
                    <span><strong>{h.name}</strong><small>{h.summary}</small></span>
                    <ChevronRight />
                  </button>
                ))}
                {!habitats.length && <p className="atlas-message">No habitat records for this continent yet.</p>}
              </div>
            </> : animal && animals ? <AtlasArticle key={animal.speciesId} animal={animal}
              replay={sound.replay} playing={sound.playing}
              position={animals.indexOf(animal)} total={animals.length}
              move={index => showAnimal(animals[index].speciesId, true)} /> : <>
              <div className="atlas-count">
                <PawPrint /> {animals?.length} {animals?.length === 1 ? 'animal' : 'animals'}
                {!!callCount && <span><Volume2 /> {callCount} with audio</span>}
              </div>
              <div className="atlas-list" key={selected.id}>
                {animals?.map(s => (
                  <button key={s.speciesId} id={`atlas-animal-${s.speciesId}`} onClick={() => showAnimal(s.speciesId)}>
                    <AnimalImage animal={s} />
                    <span><strong>{s.primaryCommonName || s.scientificName}
                      {hasCall(s.scientificName) && <Volume2 className="atlas-call-icon" size={16}
                        aria-label="Animal sound available" role="img" />}
                    </strong>
                      {s.primaryCommonName && <i>{s.scientificName}</i>}
                      <small>{s.snippet || getLifeStatusMeta(s.lifeStatus).label}</small>
                    </span>
                    <ChevronRight />
                  </button>
                ))}
                {!animals?.length && <p className="atlas-message">No animals recorded here yet.</p>}
              </div>
            </>}
        </aside>}
      </div>
    </WikiLayout>
  );
}
