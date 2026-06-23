import { LEVELS } from '../game/constants.js';
import { key } from '../core/math.js';

export const OSM_CITY_CONFIGS = {
  manhattan: {
    label: 'Midtown Manhattan',
    location: 'New York, USA',
    bbox: [40.752, -74.001, 40.764, -73.982]
  },
  london: {
    label: 'Central London',
    location: 'London, UK',
    bbox: [51.503, -0.133, 51.516, -0.108]
  },
  'new-delhi': {
    label: 'Central New Delhi',
    location: 'Delhi, India',
    bbox: [28.61, 77.2, 28.621, 77.218]
  }
};

const VALID_MAP_IDS = new Set(Object.keys(OSM_CITY_CONFIGS));

function validateMapId(mapId) {
  const normalized = String(mapId ?? '').trim().toLowerCase();
  if (!VALID_MAP_IDS.has(normalized)) {
    throw new Error(`Invalid map ID: ${mapId}. Must be one of: ${Array.from(VALID_MAP_IDS).join(', ')}`);
  }
  return normalized;
}

const HIGHWAY_PATTERN =
  'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street';
const COLORS = ['red', 'blue', 'yellow'];
const DESTINATION_TYPES = ['office', 'store', 'school'];
const memoryCache = new Map();
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

export async function fetchOpenStreetMapCity(mapId, level = 'level1', signal) {
  const normalizedMapId = validateMapId(mapId);
  const config = OSM_CITY_CONFIGS[normalizedMapId];
  if (!config) throw new Error(`Unknown OpenStreetMap city: ${normalizedMapId}`);
  const cacheKey = `${mapId}:${level}`;
  if (memoryCache.has(cacheKey)) return structuredClone(memoryCache.get(cacheKey));
  const [south, west, north, east] = config.bbox;
  const query = [
    '[out:json][timeout:25];',
    '(',
    `way["highway"~"^(${HIGHWAY_PATTERN})$"](${south},${west},${north},${east});`,
    ');',
    'out body;',
    '>;',
    'out body qt;'
  ].join('');
  const headers = typeof process !== 'undefined' && process.versions?.node
    ? { 'User-Agent': 'ArteryCity/0.1 local-development' }
    : {};
  let data = null;
  let lastStatus = 0;
  for (const baseUrl of OVERPASS_ENDPOINTS) {
    const endpoint = `${baseUrl}?data=${encodeURIComponent(query)}`;
    try {
      const timeoutSignal = AbortSignal.timeout(45000);
      const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      const response = await fetch(endpoint, { signal: requestSignal, headers });
      lastStatus = response.status;
      if (!response.ok) continue;
      data = await response.json();
      break;
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  if (!data) throw new Error(`OpenStreetMap request failed (${lastStatus})`);
  const city = normalizeOpenStreetMapData(data, mapId, level);
  memoryCache.set(cacheKey, city);
  return structuredClone(city);
}

export function normalizeOpenStreetMapData(data, mapId, level = 'level1') {
  const config = OSM_CITY_CONFIGS[mapId];
  const levelConfig = LEVELS[level] ?? LEVELS.level1;
  if (!config) throw new Error(`Unknown OpenStreetMap city: ${mapId}`);
  const nodes = new Map(
    data.elements
      .filter((element) => element.type === 'node')
      .map((node) => [node.id, node])
  );
  const ways = data.elements.filter((element) => (
    element.type === 'way'
    && element.tags?.highway
    && new RegExp(`^(${HIGHWAY_PATTERN})$`).test(element.tags.highway)
  ));
  const projected = projectNodes(nodes, config.bbox);
  const rawEdges = [];
  const signalNodeIds = new Set();
  for (const way of ways) {
    for (let index = 1; index < way.nodes.length; index += 1) {
      const a = projected.get(way.nodes[index - 1]);
      const b = projected.get(way.nodes[index]);
      if (!a || !b || Math.hypot(a.x - b.x, a.z - b.z) < 0.035) continue;
      rawEdges.push({
        a,
        b,
        type: roadType(way.tags),
        osmWayId: way.id,
        name: way.tags.name ?? ''
      });
    }
  }
  for (const [id, node] of nodes) {
    if (node.tags?.highway === 'traffic_signals') signalNodeIds.add(id);
  }

  const component = largestConnectedComponent(rawEdges);
  const edgeKeys = new Set();
  const starterRoads = [];
  for (const edge of rawEdges) {
    if (!component.has(edge.a.osmId) || !component.has(edge.b.osmId)) continue;
    const edgeId = [edge.a.osmId, edge.b.osmId].sort((a, b) => a - b).join('|');
    if (edgeKeys.has(edgeId)) continue;
    edgeKeys.add(edgeId);
    starterRoads.push(edge);
  }
  if (starterRoads.length < 20) throw new Error('OpenStreetMap returned too few connected roads');

  const graphNodes = new Map();
  const degree = new Map();
  for (const edge of starterRoads) {
    graphNodes.set(edge.a.osmId, edge.a);
    graphNodes.set(edge.b.osmId, edge.b);
    degree.set(edge.a.osmId, (degree.get(edge.a.osmId) ?? 0) + 1);
    degree.set(edge.b.osmId, (degree.get(edge.b.osmId) ?? 0) + 1);
  }
  const buildingNodes = chooseSpreadNodes([...graphNodes.values()], degree, 9);
  const buildings = createBuildings(buildingNodes, mapId, levelConfig);
  const starterAddons = [...signalNodeIds]
    .filter((id) => graphNodes.has(id) && (degree.get(id) ?? 0) >= 3)
    .slice(0, 18)
    .map((id) => [key(graphNodes.get(id).x, graphNodes.get(id).z), 'light']);

  return {
    seed: hashText(`${mapId}:${data.osm3s?.timestamp_osm_base ?? ''}`),
    size: 24,
    min: -12,
    max: 12,
    level,
    mapId,
    mapName: config.label,
    water: new Set(),
    mountains: new Set(),
    parks: new Set(),
    buildings,
    starterRoads,
    starterAddons,
    mapSource: {
      provider: 'OpenStreetMap',
      attribution: 'Map data © OpenStreetMap contributors',
      url: 'https://www.openstreetmap.org/copyright',
      fetchedAt: data.osm3s?.timestamp_osm_base ?? new Date().toISOString(),
      bbox: config.bbox
    }
  };
}

function projectNodes(nodes, bbox) {
  const [south, west, north, east] = bbox;
  const centerLat = (south + north) / 2;
  const centerLon = (west + east) / 2;
  const lonScale = Math.cos(centerLat * Math.PI / 180);
  const halfWidth = Math.max(0.00001, ((east - west) * lonScale) / 2);
  const halfHeight = Math.max(0.00001, (north - south) / 2);
  const scale = 10.8 / Math.max(halfWidth, halfHeight);
  return new Map([...nodes].map(([id, node]) => [
    id,
    {
      x: roundCoordinate((node.lon - centerLon) * lonScale * scale),
      z: roundCoordinate(-(node.lat - centerLat) * scale),
      osmId: id
    }
  ]));
}

function roadType(tags) {
  if (tags.bridge && tags.bridge !== 'no') return 'bridge';
  if (tags.tunnel && tags.tunnel !== 'no') return 'tunnel';
  if (/motorway|trunk|primary|secondary|tertiary/.test(tags.highway)) return 'arterial';
  return 'road';
}

function largestConnectedComponent(edges) {
  const adjacency = new Map();
  for (const edge of edges) {
    if (!adjacency.has(edge.a.osmId)) adjacency.set(edge.a.osmId, new Set());
    if (!adjacency.has(edge.b.osmId)) adjacency.set(edge.b.osmId, new Set());
    adjacency.get(edge.a.osmId).add(edge.b.osmId);
    adjacency.get(edge.b.osmId).add(edge.a.osmId);
  }
  let largest = new Set();
  const visited = new Set();
  for (const start of adjacency.keys()) {
    if (visited.has(start)) continue;
    const component = new Set();
    const queue = [start];
    visited.add(start);
    while (queue.length) {
      const current = queue.pop();
      component.add(current);
      for (const neighbor of adjacency.get(current) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
    if (component.size > largest.size) largest = component;
  }
  return largest;
}

function chooseSpreadNodes(nodes, degree, count) {
  const candidates = nodes.filter((node) => (
    (degree.get(node.osmId) ?? 0) >= 2
    && Math.abs(node.x) < 10.2
    && Math.abs(node.z) < 10.2
  ));
  if (!candidates.length) return nodes.slice(0, count);
  const selected = [
    candidates.reduce((best, node) => (
      Math.hypot(node.x, node.z) < Math.hypot(best.x, best.z) ? node : best
    ))
  ];
  while (selected.length < Math.min(count, candidates.length)) {
    let next = null;
    let bestDistance = -1;
    for (const candidate of candidates) {
      if (selected.includes(candidate)) continue;
      const nearest = Math.min(...selected.map((item) => (
        Math.hypot(candidate.x - item.x, candidate.z - item.z)
      )));
      if (nearest > bestDistance) {
        bestDistance = nearest;
        next = candidate;
      }
    }
    if (!next) break;
    selected.push(next);
  }
  return selected;
}

function createBuildings(nodes, mapId, levelConfig) {
  const buildings = [];
  for (let colorIndex = 0; colorIndex < COLORS.length; colorIndex += 1) {
    const color = COLORS[colorIndex];
    const destinationNode = nodes[colorIndex] ?? nodes[0];
    buildings.push({
      id: `d-osm-${mapId}-${color}`,
      kind: 'destination',
      color,
      type: DESTINATION_TYPES[colorIndex],
      level: 1,
      demand: 0,
      overload: 0,
      serviceRemaining: levelConfig.serviceTime,
      demandAccumulator: 0,
      failed: false,
      x: destinationNode.x,
      z: destinationNode.z,
      osmNodeId: destinationNode.osmId
    });
    for (let houseIndex = 0; houseIndex < 2; houseIndex += 1) {
      const node = nodes[3 + colorIndex * 2 + houseIndex] ?? nodes.at(-1);
      buildings.push({
        id: `h-osm-${mapId}-${color}-${houseIndex}`,
        kind: 'house',
        color,
        level: 1,
        spawnTimer: 2 + colorIndex * 2 + houseIndex,
        x: node.x,
        z: node.z,
        osmNodeId: node.osmId
      });
    }
  }
  return buildings;
}

function roundCoordinate(value) {
  return Math.round(value * 1000) / 1000;
}

function hashText(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function serializeOpenStreetMapCity(city) {
  return {
    ...city,
    water: [...city.water],
    mountains: [...city.mountains],
    parks: [...city.parks]
  };
}

export function hydrateOpenStreetMapCity(city) {
  return {
    ...structuredClone(city),
    water: new Set(city.water ?? []),
    mountains: new Set(city.mountains ?? []),
    parks: new Set(city.parks ?? [])
  };
}
