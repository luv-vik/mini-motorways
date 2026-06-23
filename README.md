# Artery City

Artery City is an original browser traffic-management strategy game built with
Three.js, modern JavaScript, Vite, CSS, Web Audio, IndexedDB, and OpenStreetMap
street data. Build and tune a road network, serve color-matched destinations,
manage congestion, choose weekly rewards, and keep the city alive as demand
scales.

The project is inspired by the traffic-management genre, but uses original
code, UI, branding, geometry, gameplay tuning, and bundled map processing.

## Features

- Three.js voxel city with shadows, fog, water, parks, mountains, roads,
  bridges, tunnels, overbridges, buildings, parking lots, and instanced cars
- Procedural city generation plus real OpenStreetMap maps for Midtown
  Manhattan, Central London, and Central New Delhi
- Real maps preserve shared OSM intersections, diagonal roads, alternate
  routes, bridge/tunnel tags, and traffic-signal nodes
- Live OSM refresh through Overpass API with bundled snapshots as the offline
  fallback
- Color-matched houses and destinations with demand pins and service timers
- Cars keep the same object from outbound trip to parking, departure, return,
  and pooling
- Continuous parking ingress/egress animation with distinct destination bays
- Normal roads, high-capacity roads, diagonal roads, bridges, tunnels,
  roundabouts, traffic lights, and elevated overbridges
- Diagonal player road connections from buildings, sources, destinations,
  roundabouts, bridges, overbridges, and OSM/procedural road nodes
- Traffic-aware A* routing, dynamic rerouting, braking, following gaps,
  red-light stopping, junction reservations, and roundabout reservations
- Weekly rewards, mission-gated district expansion, multiple modes, and three
  gameplay difficulty levels
- Icon-first mission cards with mission descriptions and progress text
- Collapsible operational HUD panels with persisted collapsed state
- Responsive desktop and mobile controls
- Local saves, browser-local player profiles, daily/weekly challenge scores,
  replay, tutorial, and Web Audio mixer

## City Maps

Use Settings to choose:

- **Procedural City:** generated terrain with no starter roads
- **Midtown Manhattan:** real OSM street topology
- **Central London:** real OSM street topology
- **Central New Delhi:** real OSM street topology

Real-city maps load instantly from `src/maps/osmSnapshots.json`. The game then
tries to refresh the selected map from public Overpass API endpoints. If the
network is unavailable or throttled, the bundled snapshot remains playable.

Refresh bundled OSM snapshots:

```bash
npm run maps:refresh
node scripts/fetch-osm-maps.mjs manhattan
node scripts/fetch-osm-maps.mjs london
node scripts/fetch-osm-maps.mjs new-delhi
```

Map data is from OpenStreetMap contributors under the Open Database License:
https://www.openstreetmap.org/copyright

## Gameplay Loop

1. Houses spawn vehicles.
2. Vehicles travel to matching-color destinations.
3. Arrivals reduce demand and score trips.
4. Cars visibly park, wait, and leave for their origin house.
5. Demand grows, congestion develops, and destinations can fail.
6. The player builds alternate routes and traffic controls.
7. Weekly rewards and missions unlock city growth.

Failure-enabled modes end when a destination with pending demand times out.
Endless and Sandbox keep pressure visible without forced failure.

## Modes and Levels

Modes:

- Classic
- Endless
- Sandbox
- Hardcore
- Daily
- Weekly

Levels:

- Level 1 - City Starter
- Level 2 - Network Planner
- Level 3 - Metro Expert

Levels control terrain, demand, week duration, service time, congestion
tolerance, reroute timing, roundabout capacity, and starting bonuses.

## Controls

Mouse:

| Action | Control |
| --- | --- |
| Draw road/high-capacity road | Left-drag between connectable points |
| Draw diagonal road | Drag directly between non-orthogonal nodes |
| Place overbridge | Select Overbridge and drag between existing road nodes |
| Reconnect overbridge | Drag either amber endpoint ring |
| Remove item | Right-click road, overbridge, light, or roundabout |
| Pan | Middle-drag or Shift-drag |
| Orbit | Alt-drag |
| Zoom | Mouse wheel |
| Mini-map focus | Click mini-map |

Keyboard:

| Key | Action |
| --- | --- |
| `R` | Road |
| `A` | High-capacity road |
| `B` or `M` | Overbridge |
| `L` | Traffic light |
| `O` | Roundabout |
| `X` | Delete |
| `Space` | Pause |
| `1`, `2`, `3` | Slow, normal, fast |
| `Q`, `E` | Rotate view |

Mobile:

- Use the bottom dock to open one panel at a time.
- Select a tool, then drag directly on the map.
- Tap Delete and tap an item to remove it.

## HUD

- Live stats: population, active cars, congestion, commute, trips, week
- Icon construction tools and resources
- Icon mission cards with descriptions and progress
- Destination pressure warnings
- Camera, speed, mini-map, settings, profile, challenge, replay, and tutorial
  panels
- Operational panels can be collapsed and expanded; preferences persist in
  `localStorage`

## Save, Replay, Profiles, and Challenges

- City saves are stored in IndexedDB under `artery-city`.
- Player profiles and challenge scores are browser-local under
  `artery-city-players`.
- Passwords are salted and hashed with Web Crypto before storage.
- Replay records infrastructure edits, rewards, and expansions.
- Daily and Weekly modes produce deterministic local challenge identities.

## Development

Install and run:

```bash
npm install
npm run dev
```

The dev server binds to `0.0.0.0`, so it is available from another machine on
the same network.

Local machine:

```text
http://127.0.0.1:5173
```

Another machine on the same network:

```text
http://YOUR_LAN_IP:5173
```

On Windows, allow Node/Vite through the firewall when prompted. To find your
LAN IP, run `ipconfig` and use the IPv4 address for your active adapter.

Production preview also binds to the LAN:

```bash
npm run build
npm run preview
```

## Multiplayer Co-Build

Artery City includes a lightweight LAN co-build relay. Start the relay on the
host machine:

```bash
npm run multiplayer
```

Keep the game server running with `npm run dev` or `npm run preview`, then open
the game from each machine on the same network. In the `Co-build` panel:

1. Set `Relay` to the host machine relay URL, for example
   `ws://YOUR_LAN_IP:8787`.
2. Enter the same `Room` name on every player machine.
3. Enter each player's `Name`.
4. Press `Connect`.

If both players opened the game through the host machine URL, the default relay
usually works automatically. If a player opened a local copy, preview on another
host, or a static build, type the host relay URL manually. Windows Firewall must
allow Node on port `8787` for other machines to connect.

Each player also gets a local friend code in the same panel. Add a friend by
code, give them a display name, and use `Invite` to switch to a shared invite
room for that friend. Friends are stored locally in the browser.

Shared build actions:

- Road, bridge, tunnel, and overbridge placement.
- Road deletion.
- Traffic light and roundabout placement/removal.
- Player presence and color legend.
- Local friend list, friend codes, and invite rooms.

Roads and upgrades built by connected players receive colored ownership
accents. The legend shows which player color belongs to each collaborator.

## Verification

```bash
npm run build
npm run smoke
npm audit --audit-level=high
```

The smoke suite covers construction, deletion, diagonal roads, diagonal
bridges, overbridges, parking continuity, OSM map source persistence,
alternate routes, traffic controls, roundabouts, lane following, save/load,
replay, profiles, audio, multiplayer ownership markings, desktop/mobile UI,
mission icons, collapsible panels, and responsive layout.

## Project Structure

```text
src/
  audio/       Web Audio mixer
  core/        math and deterministic random helpers
  game/        controller, constants, and Three.js renderer
  maps/        procedural maps, OSM importer, and OSM snapshots
  player/      local profile and challenge persistence
  save/        IndexedDB save slots
  simulation/  demand, vehicles, roads, resources, missions, progression
  traffic/     road graph and A* pathfinding
  ui/          HUD, drawers, tutorial, account, replay, mini-map
docs/          architecture, algorithms, technical audit, implementation notes
scripts/       smoke suite and OSM refresh tooling
```

## Technical Documentation

- [Project Overview](docs/00_Project_Overview.md)
- [Traffic Simulation Module](docs/02_Traffic_Simulation_Module.md)
- [Implementation Status](docs/11_Implementation_Status.md)
- [Technical Audit](docs/12_Technical_Audit.md)
- [Gameplay and Simulation Logic](docs/13_Gameplay_And_Simulation_Logic.md)
- [OpenStreetMap Pipeline](docs/14_OpenStreetMap_Pipeline.md)

## Current Limitations

- OSM one-way tags, lane counts, and turn restrictions are not yet enforced.
- Real maps import road topology, not real building/business demand data.
- Public Overpass services can throttle live refresh requests.
- Browser-local profiles and leaderboards are not remote or cross-device.
- The current main-thread simulation is not yet verified for 10,000 vehicles or
  100,000 road segments.
