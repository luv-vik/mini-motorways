import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const appUrl = process.env.SMOKE_URL ?? 'http://127.0.0.1:5173';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ['--disable-gpu', '--no-sandbox']
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const messages = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) messages.push(`${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => localStorage.setItem('artery-city-tutorial', 'complete'));
  await page.goto(appUrl, { waitUntil: 'commit', timeout: 45000 });
  await page.waitForFunction(() => globalThis.arteryCity?.multiplayer && document.querySelector('[data-multiplayer-relay]'), null, {
    timeout: 90000
  }).catch((error) => {
    throw new Error(`${error.message}\n${messages.join('\n')}`);
  });
  const result = await page.evaluate(() => {
    const game = globalThis.arteryCity;
    game.multiplayer.connect('browser-room', 'Browser Tester', '127.0.0.1:8799');
    const snapshot = game.sim.snapshot();
    snapshot.mapId = 'shared-browser-map';
    snapshot.city.mapId = 'shared-browser-map';
    snapshot.city.mapName = 'Shared Browser Map';
    snapshot.roads = [
      ...snapshot.roads,
      {
        a: { x: -3, z: -3 },
        b: { x: -2, z: -3 },
        type: 'road',
        ownerId: game.multiplayer.player.id
      }
    ];
    const applied = game.applyMultiplayerSnapshot(snapshot, 'Host');
    return {
      applied,
      relayField: document.querySelector('[data-multiplayer-relay]')?.value,
      relayState: game.multiplayer.state().relayUrl,
      mapId: game.sim.mapId,
      cityMapId: game.sim.city.mapId,
      sharedRoad: game.sim.graph.serialize().some((edge) => edge.ownerId === game.multiplayer.player.id)
    };
  });
  assert.equal(result.applied, true);
  assert.equal(result.relayField, 'ws://127.0.0.1:8799');
  assert.equal(result.relayState, 'ws://127.0.0.1:8799');
  assert.equal(result.mapId, 'shared-browser-map');
  assert.equal(result.cityMapId, 'shared-browser-map');
  assert.equal(result.sharedRoad, true);
  console.log('Multiplayer browser snapshot check passed');
} finally {
  await browser.close();
}
