/** Module worker for running straight from source. The bundled build swaps in its own factory. */
export function createWorker() {
  return new Worker(new URL('./TerrainWorker.js', import.meta.url), { type: 'module', name: 'terrain' });
}
