import { useEffect, useState } from 'react';
import recordings from '../assets/animalSounds.json';
import type { Continent } from './atlas';

const calls = new Map(Object.entries(recordings));

// Bundle the opening three seconds with the lazy map chunk. Playback still
// requires a gesture, but no network round trip after the continent click.
const intros = import.meta.glob<string>('../assets/intros/*.mp3', {
  eager: true, query: '?inline', import: 'default',
});

export function hasCall(scientificName: string) {
  return calls.has(scientificName);
}

// The ambient beds illustrate habitats. Ancient habitats use present-day
// water sounds, and never assign a modern animal call to a fossil species.
const habitats: Record<number, string> = {
  1: 'jungle', 2: 'spring', 3: 'meadow', 4: 'sand', 5: 'ice', 6: 'wind',
  7: 'farm', 8: 'stream', 9: 'pacific', 10: 'reef', 11: 'coast', 12: 'river', 13: 'reef',
};

const soundscapes: Record<Continent['name'], { intro: string; overrides: Record<number, string> }> = {
  Africa: { intro: 'bush', overrides: { 2: 'forest', 3: 'savanna', 8: 'river', 9: 'beach' } },
  Asia: { intro: 'kashiwa', overrides: { 2: 'japan', 8: 'river' } },
  Europe: { intro: 'spring', overrides: { 2: 'pine', 9: 'beach' } },
  'North America': { intro: 'pine', overrides: { 2: 'canada', 4: 'desert' } },
  'South America': { intro: 'amazon', overrides: { 2: 'jungle', 8: 'river', 11: 'reef' } },
  Oceania: { intro: 'outback', overrides: { 2: 'australia', 11: 'reef' } },
  Antarctica: { intro: 'antarctica', overrides: { 2: 'wind' } },
};

function createPlayer() {
  const context = new AudioContext();
  const master = context.createGain();
  const ambience = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  ambience.connect(master);
  let background: { source: AudioBufferSourceNode; gain: GainNode } | undefined;

  // A later selection must never be interrupted by an earlier download.
  async function load(url: string, signal: AbortSignal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Recording unavailable');
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    if (signal.aborted) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  function fadeTo(source: AudioBufferSourceNode, fade: number, offset = 0) {
    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    source.loop = true;
    source.connect(gain).connect(ambience);
    source.start(now, offset);
    if (background) {
      const old = background;
      const level = old.gain.gain.value;
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setValueAtTime(level, now);
      old.gain.gain.linearRampToValueAtTime(0, now + fade);
      old.source.stop(now + fade);
    }
    background = { source, gain };
    return now;
  }

  async function loop(name: string, signal: AbortSignal) {
    const intro = intros[`../assets/intros/${name}.mp3`];
    const clip = intro && await load(intro, signal).catch(() => undefined);
    if (signal.aborted) return;
    const start = clip ? fadeTo(clip, 0.08) : undefined;
    const source = await load(`/atlas/audio/${name}.mp3`, signal);
    if (!source || signal.aborted) return;
    if (start === undefined) {
      fadeTo(source, 0.85);
    } else {
      // Continue from the same point, even if the intro looped on a slow link.
      fadeTo(source, 0.2, (context.currentTime - start) % source.buffer!.duration);
    }
  }

  async function call(name: string, signal: AbortSignal, finished: () => void) {
    const source = await load(`/atlas/audio/${name}.mp3`, signal);
    if (!source) return;
    const gain = context.createGain();
    source.connect(gain).connect(master);
    ambience.gain.setTargetAtTime(0.2, context.currentTime, 0.04);
    const restore = () => ambience.gain.setTargetAtTime(1, context.currentTime, 0.22);
    source.onended = () => {
      if (signal.aborted) return;
      restore();
      finished();
    };
    source.start(context.currentTime + 0.06);
    signal.addEventListener('abort', () => {
      if (context.state === 'closed') return;
      gain.gain.setTargetAtTime(0, context.currentTime, 0.01);
      source.stop(context.currentTime + 0.05);
      restore();
    }, { once: true });
  }

  return { context, master, loop, call };
}

const volumeKey = 'natdex.atlas.volume';
const muteKey = 'natdex.atlas.muted';

function saved(key: string) {
  try {
    return localStorage.getItem(key) ?? localStorage.getItem(key.replace('.atlas.', '.africa.'));
  } catch { return null; }
}

function save(key: string, value: number | boolean) {
  try { localStorage.setItem(key, String(value)); } catch { /* Private browsing */ }
}

export function useAtlasAudio(continent?: Continent, habitat?: number, scientificName?: string) {
  const [player, setPlayer] = useState<ReturnType<typeof createPlayer>>();
  const [volume, setVolume] = useState(() => Math.min(1, Math.max(0, Number(saved(volumeKey)) || 0.65)));
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(0);
  const scene = continent && soundscapes[continent.name];
  const track = (habitat && (scene?.overrides[habitat] ?? habitats[habitat])) || scene?.intro;
  const voice = scene && scientificName ? calls.get(scientificName) : undefined;

  // Create/resume audio only during a gesture. A shared link opens silently.
  function enable() {
    setFailed(false);
    try {
      const next = player ?? createPlayer();
      void next.context.resume().catch(() => setFailed(true));
      setPlayer(next);
    } catch { setFailed(true); }
  }

  function toggle() {
    if (player && !failed) {
      save(muteKey, true);
      setPlayer(undefined);
    } else {
      save(muteKey, false);
      enable();
    }
  }

  function changeVolume(value: number) {
    if (!value) {
      save(muteKey, true);
      setPlayer(undefined);
      return;
    }
    save(volumeKey, value);
    setVolume(value);
    if (!player) toggle();
  }

  useEffect(() => {
    if (!scene || failed) setPlayer(undefined);
    if (!scene) setFailed(false);
  }, [scene, failed]);

  useEffect(() => {
    if (!player) return;
    const { context } = player;
    const visibility = () => {
      const action = document.hidden ? context.suspend() : context.resume();
      void action.catch(() => setFailed(true));
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      void context.close();
    };
  }, [player]);

  useEffect(() => {
    if (player) player.master.gain.setTargetAtTime(volume, player.context.currentTime, 0.025);
  }, [player, volume]);

  useEffect(() => {
    if (!track || !player || failed) return;
    const controller = new AbortController();
    player.loop(track, controller.signal).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [player, track, failed]);

  useEffect(() => {
    setPlaying(false);
    if (!voice || !player || failed) return;
    const controller = new AbortController();
    setPlaying(true);
    player.call(voice, controller.signal, () => setPlaying(false)).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [voice, player, repeat, failed]);

  return {
    enabled: Boolean(player), failed, volume, playing, toggle, changeVolume,
    enter: () => { if (saved(muteKey) !== 'true') enable(); },
    replay: voice ? () => {
      if (!player || failed) toggle();
      setRepeat(n => n + 1);
    } : undefined,
  };
}
