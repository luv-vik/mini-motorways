import { Random } from '../core/random.js';
import { COLOR_NAMES, DESTINATION_TYPES, LEVELS } from '../game/constants.js';
import { key } from '../core/math.js';
import { generateRealCity } from './realCityMaps.js';

function uniqueOpenCell(random, occupied, min, max, water, mountains) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const x = random.int(min, max);
    const z = random.int(min, max);
    const id = key(x, z);
    if (!occupied.has(id) && !water.has(id) && !mountains.has(id)) {
      occupied.add(id);
      return { x, z };
    }
  }
  return { x: random.int(min, max), z: random.int(min, max) };
}

function addCluster(random, target, blocked, center, radius, min, max) {
  const reach = Math.ceil(radius);
  for (let x = center.x - reach; x <= center.x + reach; x += 1) {
    for (let z = center.z - reach; z <= center.z + reach; z += 1) {
      if (x < min || x > max || z < min || z > max) continue;
      const id = key(x, z);
      const irregularRadius = radius * (0.72 + random.next() * 0.4);
      if (Math.hypot(x - center.x, z - center.z) <= irregularRadius && !blocked.has(id)) {
        target.add(id);
      }
    }
  }
}

export function generateCity(seed, week = 1, sizeOverride = null, level = 'level1', mapId = 'procedural') {
  const realCity = generateRealCity(mapId, seed, level);
  if (realCity) return realCity;
  const random = new Random(seed + week * 97);
  const levelConfig = LEVELS[level] ?? LEVELS.level1;
  const terrain = levelConfig.terrain;
  const size = sizeOverride ?? 24 + Math.min(20, week * 2);
  const min = -Math.floor(size / 2);
  const max = Math.floor(size / 2);
  const water = new Set();
  const mountains = new Set();
  const parks = new Set();

  const riverX = random.int(min + 5, max - 5);
  for (let z = min; z <= max; z += 1) {
    const meander = Math.round(Math.sin((z + seed) * 0.33) * 2);
    const start = -Math.floor((terrain.riverWidth - 1) / 2);
    for (let offset = start; offset < start + terrain.riverWidth; offset += 1) {
      water.add(key(riverX + meander + offset, z));
    }
  }

  for (let lake = 0; lake < terrain.lakeCount; lake += 1) {
    const margin = Math.min(6, Math.max(3, Math.floor(size / 3)));
    const lakeCenter = {
      x: random.int(min + margin, max - margin),
      z: random.int(min + margin, max - margin)
    };
    addCluster(random, water, new Set(), lakeCenter, terrain.lakeRadius, min, max);
  }

  for (let cluster = 0; cluster < terrain.mountainClusters + Math.floor(week / 5); cluster += 1) {
    addCluster(
      random,
      mountains,
      water,
      { x: random.int(min, max), z: random.int(min, max) },
      terrain.mountainRadius,
      min,
      max
    );
  }

  const hardObstacles = new Set([...water, ...mountains]);
  for (let cluster = 0; cluster < terrain.parkClusters; cluster += 1) {
    addCluster(
      random,
      parks,
      hardObstacles,
      { x: random.int(min, max), z: random.int(min, max) },
      terrain.parkRadius,
      min,
      max
    );
  }

  const occupied = new Set();
  const buildings = [];
  const colorCount = Math.min(COLOR_NAMES.length, 3 + Math.floor(week / 2));
  const activeColors = COLOR_NAMES.slice(0, colorCount);

  activeColors.forEach((color, colorIndex) => {
    const destination = uniqueOpenCell(random, occupied, min + 2, max - 2, water, mountains);
    buildings.push({
      id: `d-${color}-${week}`,
      kind: 'destination',
      color,
      type: DESTINATION_TYPES[(week + colorIndex) % DESTINATION_TYPES.length],
      level: 1 + Math.floor(week / 5),
      demand: 0,
      overload: 0,
      serviceRemaining: levelConfig.serviceTime,
      demandAccumulator: 0,
      failed: false,
      ...destination
    });

    const houses = 2 + Math.floor(week / 3);
    for (let i = 0; i < houses; i += 1) {
      buildings.push({
        id: `h-${color}-${week}-${i}`,
        kind: 'house',
        color,
        level: 1 + Math.floor((week + i) / 8),
        spawnTimer: random.next() * 8,
        ...uniqueOpenCell(random, occupied, min, max, water, mountains)
      });
    }
  });

  return {
    seed,
    size,
    min,
    max,
    water,
    mountains,
    parks,
    buildings,
    level,
    mapId: 'procedural',
    mapName: 'Procedural City',
    starterRoads: [],
    starterAddons: []
  };
}
