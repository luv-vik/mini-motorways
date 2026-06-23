const CITY_MISSION_PLACES = [
  'Manhattan', 'London', 'New Delhi', 'Tokyo', 'Paris', 'Berlin', 'Amsterdam', 'Singapore',
  'Dubai', 'Sydney', 'Toronto', 'San Francisco', 'Seoul', 'Hong Kong', 'Barcelona', 'Rome',
  'Istanbul', 'Cairo', 'Nairobi', 'Cape Town', 'Sao Paulo', 'Buenos Aires', 'Mexico City',
  'Vancouver', 'Chicago', 'Los Angeles', 'Mumbai', 'Bengaluru', 'Bangkok', 'Jakarta',
  'Kuala Lumpur', 'Melbourne', 'Auckland', 'Oslo', 'Stockholm', 'Copenhagen', 'Helsinki',
  'Zurich', 'Vienna', 'Prague', 'Warsaw', 'Lisbon'
];

const CITY_MISSION_PATTERNS = [
  { title: 'Airport Link', text: 'Complete {target} trips near the {city} airport belt', metric: 'trips', reward: 'roads' },
  { title: 'River Bypass', text: 'Build {target} road tiles across {city} barrier districts', metric: 'roads', reward: 'bridges' },
  { title: 'Market Pulse', text: 'Keep congestion below {target}% while serving {city} markets', metric: 'congestion', reward: 'lights' },
  { title: 'School Run', text: 'Complete {target} safe commutes through {city} school zones', metric: 'trips', reward: 'roads' },
  { title: 'Factory Shift', text: 'Move {target} vehicles through {city} industrial corridors', metric: 'vehicles', reward: 'roundabouts' },
  { title: 'Harbor Grid', text: 'Build {target} new tiles around {city} waterfront freight lanes', metric: 'roads', reward: 'bridges' },
  { title: 'Downtown Relief', text: 'Hold average commute under {target}s in {city} center', metric: 'avgTravel', reward: 'lights' },
  { title: 'Outer Ring', text: 'Reach week {target} while expanding {city} orbital roads', metric: 'week', reward: 'motorways' },
  { title: 'Stadium Surge', text: 'Complete {target} color-matched trips after a {city} event', metric: 'trips', reward: 'roundabouts' },
  { title: 'Station Feeder', text: 'Place {target} road tiles feeding {city} transit hubs', metric: 'roads', reward: 'roads' },
  { title: 'Canal Stitch', text: 'Use bridges to keep {city} canal traffic below {target}% congestion', metric: 'congestion', reward: 'bridges' },
  { title: 'Night Logistics', text: 'Complete {target} late-shift deliveries in {city}', metric: 'trips', reward: 'roads' },
  { title: 'Campus Loop', text: 'Keep commute under {target}s around {city} campus districts', metric: 'avgTravel', reward: 'lights' },
  { title: 'Hill Tunnel', text: 'Build {target} tiles through constrained {city} terrain', metric: 'roads', reward: 'tunnels' },
  { title: 'Festival Flow', text: 'Serve {target} trips before {city} demand peaks', metric: 'trips', reward: 'roundabouts' },
  { title: 'Warehouse Spine', text: 'Support {target} active vehicles across {city} warehouse rows', metric: 'vehicles', reward: 'roads' },
  { title: 'Old Town Calm', text: 'Keep {city} historic lanes below {target}% congestion', metric: 'congestion', reward: 'lights' },
  { title: 'Metro Connector', text: 'Reach week {target} with a resilient {city} connector grid', metric: 'week', reward: 'motorways' },
  { title: 'Retail Circuit', text: 'Complete {target} destination visits in {city} retail clusters', metric: 'trips', reward: 'roads' },
  { title: 'Bridge Cadence', text: 'Add {target} tiles while preserving {city} diagonal crossings', metric: 'roads', reward: 'bridges' },
  { title: 'Green Corridor', text: 'Hold average commute under {target}s near {city} parks', metric: 'avgTravel', reward: 'roundabouts' },
  { title: 'Rush Filter', text: 'Keep congestion under {target}% during {city} rush pressure', metric: 'congestion', reward: 'lights' },
  { title: 'Depot Chain', text: 'Complete {target} warehouse-to-destination routes in {city}', metric: 'trips', reward: 'roads' },
  { title: 'Skyway Trial', text: 'Survive to week {target} with {city} overbridge routing', metric: 'week', reward: 'motorways' }
];

function targetFor(metric, cityIndex, patternIndex) {
  const offset = (cityIndex * 7 + patternIndex * 3) % 18;
  if (metric === 'trips') return 24 + offset * 2;
  if (metric === 'roads') return 36 + offset * 3;
  if (metric === 'vehicles') return 6 + (offset % 10);
  if (metric === 'avgTravel') return 22 + (offset % 9);
  if (metric === 'week') return 3 + (offset % 6);
  return 18 + (offset % 16);
}

function rewardFor(key, cityIndex, patternIndex) {
  const amount = key === 'roads'
    ? 12 + ((cityIndex + patternIndex) % 4) * 4
    : 1 + ((cityIndex + patternIndex) % 3 === 0 ? 1 : 0);
  return { key, amount };
}

export function buildMissionCatalog() {
  const missions = [];
  CITY_MISSION_PLACES.forEach((city, cityIndex) => {
    CITY_MISSION_PATTERNS.forEach((pattern, patternIndex) => {
      const target = targetFor(pattern.metric, cityIndex, patternIndex);
      missions.push({
        id: `city-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${patternIndex + 1}`,
        city,
        title: `${city} ${pattern.title}`,
        text: pattern.text.replace('{city}', city).replace('{target}', String(target)),
        metric: pattern.metric,
        target,
        reward: rewardFor(pattern.reward, cityIndex, patternIndex)
      });
    });
  });
  return missions;
}

export const CITY_MISSION_CATALOG = buildMissionCatalog();
