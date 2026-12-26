import { savedSettings } from '../ui/Settings.js';

/** Rendering presets. Shading is identical in all of them; only sampling density changes. */
const PRESETS = {
  balanced: { maxPixelRatio: 1.25, minScale: 0.6, shadowSize: 1024, msaa: 2, anisotropy: 4, pomSteps: 14, split: 0.7, chunkCapacity: 256 },
  high: { maxPixelRatio: 1.5, minScale: 0.65, shadowSize: 1536, msaa: 4, anisotropy: 8, pomSteps: 20, split: 0.85, chunkCapacity: 256 },
  ultra: { maxPixelRatio: 2, minScale: 0.75, shadowSize: 2048, msaa: 4, anisotropy: 16, pomSteps: 32, split: 0.85, chunkCapacity: 256 },
};

/** Pick a preset from what the browser reveals. `?quality=` overrides it for testing. */
export function detectQuality() {
  const params = new URLSearchParams(location.search);
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  const touch = matchMedia('(pointer: coarse)').matches;
  const wanted = params.get('quality') ?? savedSettings().quality;
  // `high` is opt-in until it has been proven on real hardware.
  const name = PRESETS[wanted] ? wanted : 'balanced';
  return {
    name,
    touch,
    ...PRESETS[name],
    workers: Math.max(1, Math.min(3, cores - 1)),
    forceLdr: params.has('ldr'),
  };
}
