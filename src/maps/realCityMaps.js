import snapshots from './osmSnapshots.json' with { type: 'json' };
import { LEVELS } from '../game/constants.js';
import {
  hydrateOpenStreetMapCity,
  OSM_CITY_CONFIGS
} from './osmMapLoader.js';

export const CITY_MAPS = {
  procedural: {
    label: 'Procedural City',
    location: 'Generated',
    description: 'A fresh city with no roads already built.',
    source: 'generated'
  },
  ...Object.fromEntries(Object.entries(OSM_CITY_CONFIGS).map(([mapId, config]) => [
    mapId,
    {
      label: config.label,
      location: config.location,
      description: 'Real OpenStreetMap streets with connected alternate routes and mapped traffic controls.',
      source: 'OpenStreetMap'
    }
  ]))
};

export function generateRealCity(mapId, seed, level = 'level1') {
  const snapshot = snapshots[mapId];
  if (!snapshot) return null;
  const levelConfig = LEVELS[level] ?? LEVELS.level1;
  const city = hydrateOpenStreetMapCity(snapshot);
  city.level = level;
  city.seed = city.seed ?? seed;
  city.buildings = city.buildings.map((building) => (
    building.kind === 'destination'
      ? { ...building, serviceRemaining: levelConfig.serviceTime }
      : { ...building }
  ));
  return city;
}
