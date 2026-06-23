import { readFile, writeFile } from 'node:fs/promises';
import {
  fetchOpenStreetMapCity,
  OSM_CITY_CONFIGS,
  serializeOpenStreetMapCity
} from '../src/maps/osmMapLoader.js';

const outputUrl = new URL('../src/maps/osmSnapshots.json', import.meta.url);
let snapshots = {};
try {
  snapshots = JSON.parse(await readFile(outputUrl, 'utf8'));
} catch {
  snapshots = {};
}
const requestedMapIds = process.argv.slice(2);
const mapIds = requestedMapIds.length ? requestedMapIds : Object.keys(OSM_CITY_CONFIGS);
for (const mapId of mapIds) {
  if (!OSM_CITY_CONFIGS[mapId]) throw new Error(`Unknown map id: ${mapId}`);
  process.stdout.write(`Fetching ${mapId} from OpenStreetMap...\n`);
  snapshots[mapId] = serializeOpenStreetMapCity(
    await fetchOpenStreetMapCity(mapId, 'level1')
  );
  await writeFile(outputUrl, `${JSON.stringify(snapshots)}\n`, 'utf8');
  await new Promise((resolve) => setTimeout(resolve, 1800));
}
process.stdout.write('Updated src/maps/osmSnapshots.json\n');
