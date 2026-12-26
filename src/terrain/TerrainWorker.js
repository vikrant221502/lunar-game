import { ChunkGenerator } from './ChunkGenerator.js';

/**
 * Worker entry. Buffers arrive with the job, are filled, and are transferred straight back, so
 * streaming terrain recycles a fixed set of ArrayBuffers instead of producing garbage.
 */
let generator = null;

self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    generator = new ChunkGenerator(data.sunTan);
    self.postMessage({ type: 'ready' });
    return;
  }
  const { slot, ticket, level, ix, iz, heights, shade } = data;
  const bounds = generator.generate(level, ix, iz, heights, shade);
  self.postMessage(
    { type: 'chunk', slot, ticket, min: bounds[0], max: bounds[1], heights, shade },
    [heights.buffer, shade.buffer],
  );
};
