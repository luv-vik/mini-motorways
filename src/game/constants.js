export const COLORS = {
  red: '#dc4f56',
  blue: '#3b83c0',
  yellow: '#e5b945',
  green: '#54a56e',
  purple: '#8e64b8',
  orange: '#df7e3d',
  pink: '#d86ba6',
  white: '#f2f1e8',
  black: '#28313d'
};

export const COLOR_NAMES = Object.keys(COLORS);

export const MODES = {
  classic: {
    label: 'Classic',
    failState: true,
    resources: { roads: 80, bridges: 1, tunnels: 1, lights: 1, roundabouts: 1, motorways: 1 }
  },
  endless: {
    label: 'Endless',
    failState: false,
    resources: { roads: 110, bridges: 2, tunnels: 2, lights: 2, roundabouts: 1, motorways: 1 }
  },
  sandbox: {
    label: 'Sandbox',
    failState: false,
    resources: { roads: 9999, bridges: 999, tunnels: 999, lights: 999, roundabouts: 999, motorways: 999 }
  },
  hardcore: {
    label: 'Hardcore',
    failState: true,
    resources: { roads: 55, bridges: 0, tunnels: 0, lights: 0, roundabouts: 0, motorways: 0 },
    demandScale: 1.35
  },
  daily: {
    label: 'Daily',
    failState: true,
    dailySeed: true,
    resources: { roads: 75, bridges: 1, tunnels: 1, lights: 1, roundabouts: 1, motorways: 1 }
  },
  weekly: {
    label: 'Weekly',
    failState: true,
    weeklySeed: true,
    resources: { roads: 85, bridges: 1, tunnels: 1, lights: 2, roundabouts: 1, motorways: 1 }
  }
};

export const LEVELS = {
  level1: {
    label: 'Level 1',
    title: 'City Starter',
    description: 'Lighter barriers, slower demand, and generous infrastructure.',
    demandScale: 0.82,
    weekDuration: 170,
    serviceTime: 120,
    congestionLimit: 7,
    roundaboutCapacity: 3,
    rerouteWait: 3.5,
    resourceBonus: { roads: 40, bridges: 2, tunnels: 2, lights: 1, roundabouts: 1, motorways: 0 },
    terrain: {
      riverWidth: 1,
      lakeCount: 1,
      lakeRadius: 2.2,
      mountainClusters: 2,
      mountainRadius: 1.35,
      parkClusters: 3,
      parkRadius: 1.25,
      expansionWater: 0.04,
      expansionMountain: 0.08,
      expansionPark: 0.17
    }
  },
  level2: {
    label: 'Level 2',
    title: 'Network Planner',
    description: 'Balanced terrain, traffic pressure, and infrastructure supply.',
    demandScale: 1,
    weekDuration: 150,
    serviceTime: 120,
    congestionLimit: 6,
    roundaboutCapacity: 2,
    rerouteWait: 2,
    resourceBonus: { roads: 24, bridges: 1, tunnels: 1, lights: 1, roundabouts: 1, motorways: 0 },
    terrain: {
      riverWidth: 2,
      lakeCount: 1,
      lakeRadius: 3,
      mountainClusters: 4,
      mountainRadius: 1.7,
      parkClusters: 4,
      parkRadius: 1.45,
      expansionWater: 0.055,
      expansionMountain: 0.12,
      expansionPark: 0.23
    }
  },
  level3: {
    label: 'Level 3',
    title: 'Metro Expert',
    description: 'Dense obstacles, rapid demand, tighter junctions, and scarce upgrades.',
    demandScale: 1.28,
    weekDuration: 125,
    serviceTime: 120,
    congestionLimit: 5,
    roundaboutCapacity: 1,
    rerouteWait: 1.3,
    resourceBonus: { roads: 16, bridges: 1, tunnels: 1, lights: 0, roundabouts: 0, motorways: 0 },
    terrain: {
      riverWidth: 3,
      lakeCount: 2,
      lakeRadius: 3.35,
      mountainClusters: 6,
      mountainRadius: 2.05,
      parkClusters: 5,
      parkRadius: 1.7,
      expansionWater: 0.075,
      expansionMountain: 0.17,
      expansionPark: 0.29
    }
  }
};

export const UI_3D_ENABLED = false;
export const DESTINATION_TYPES = ['store', 'mall', 'office', 'school', 'stadium', 'factory', 'airport'];
