// starmap.js — builds the seeded star map Voidrunner explores.
//
// One home star, fourteen named worlds and sites spread across a fixed
// world. The further a world sits from the home star, the rarer and richer
// its finds: the map itself rewards flying further out.

import { makeRng } from './rng.js';

export const WORLD = { width: 2200, height: 1500 };
export const HOME = { x: 260, y: 750, radius: 46 };

const PLANET_NAMES = [
  'Thale', 'Mire', 'Kestrel', 'Vireo', 'Osra', 'Nadir',
  'Pell', 'Sable', 'Iona', 'Rook', 'Zephyr', 'Halcyon',
  'Umbra', 'Tessell',
];

// Kinds a world can be, with the palette its surface is drawn from.
export const KINDS = {
  rocky: { label: 'Rocky world', body: '#c98a5a', dark: '#7a4a28', light: '#e8b98a' },
  ice: { label: 'Ice world', body: '#a8d8e8', dark: '#5a8aa0', light: '#e8f6ff' },
  gas: { label: 'Gas giant', body: '#d8a860', dark: '#8a5f28', light: '#f0cf90' },
  ocean: { label: 'Ocean world', body: '#4a90c8', dark: '#24507a', light: '#8ac0e8' },
  anomaly: { label: 'Anomaly', body: '#b06ae8', dark: '#5a2a8a', light: '#d8a8ff' },
  station: { label: 'Derelict station', body: '#9aa4ae', dark: '#4a545e', light: '#d8dee4' },
};

// What a scan can find, grouped by how far out the world sits.
const FINDS = {
  common: [
    { name: 'Iron deposits', data: 5, credits: 40 },
    { name: 'Water ice', data: 4, credits: 30 },
    { name: 'Silicate beds', data: 5, credits: 35 },
  ],
  uncommon: [
    { name: 'Helium-3 rich', data: 9, credits: 80 },
    { name: 'Rare earth veins', data: 10, credits: 95 },
    { name: 'Microbial mats', data: 8, credits: 70 },
  ],
  rare: [
    { name: 'Xenocrystal vein', data: 16, credits: 160 },
    { name: 'Ancient ruins', data: 18, credits: 190 },
    { name: 'Quantum ore', data: 15, credits: 150 },
  ],
};

/** Rarity band from distance to the home star. */
export function rarityFor(distance) {
  if (distance < 480) return 'common';
  if (distance < 800) return 'uncommon';
  return 'rare';
}

export function distanceToHome(planet) {
  return Math.hypot(planet.x - HOME.x, planet.y - HOME.y);
}

/** Fuel a route roughly costs: a per-distance burn plus a manoeuvre reserve. */
export function routeFuelCost(fromX, fromY, toX, toY) {
  return Math.ceil(Math.hypot(toX - fromX, toY - fromY) * 0.028 + 4);
}

/** Build the whole map from one seed. Deterministic: same seed, same map. */
export function buildStarMap(seed) {
  const rng = makeRng(seed);
  const planets = [];
  const placed = [{ x: HOME.x, y: HOME.y, radius: HOME.radius + 90 }];

  // Each rarity band deals its finds in a shuffled cycle, so no two nearby
  // worlds report the same find until the band runs out: a log full of
  // identical finds would read as one find, not a survey. The shuffle runs
  // on its own derived stream so it never moves a planet: placement draws
  // only from the map's own generator.
  const poolRng = makeRng(seed ^ 0x9e3779b9);
  const findPools = {};
  for (const band of Object.keys(FINDS)) {
    const pool = [...FINDS[band]];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(poolRng.next() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    findPools[band] = { pool, index: 0 };
  }
  const nextFind = (rarity) => {
    const deck = findPools[rarity];
    const find = deck.pool[deck.index % deck.pool.length];
    deck.index++;
    return find;
  };

  for (let i = 0; i < PLANET_NAMES.length; i++) {
    const name = PLANET_NAMES[i];
    let x = 0;
    let y = 0;
    let tries = 0;
    // Keep worlds apart so every one reads as its own place.
    do {
      const angle = rng.range(-Math.PI, Math.PI);
      const dist = rng.range(300, 1020);
      x = HOME.x + Math.cos(angle) * dist;
      y = HOME.y + Math.sin(angle) * dist * 0.78;
      x = Math.max(120, Math.min(WORLD.width - 120, x));
      y = Math.max(120, Math.min(WORLD.height - 120, y));
      tries++;
    } while (
      tries < 60 &&
      placed.some((p) => Math.hypot(p.x - x, p.y - y) < p.radius + 150)
    );

    const kindKeys = Object.keys(KINDS).filter((k) => k !== 'station');
    let kind = rng.pick(kindKeys);
    const distHome = Math.hypot(x - HOME.x, y - HOME.y);
    // The far edge of the map holds the strange stuff.
    if (distHome > 850 && rng.chance(0.55)) kind = 'anomaly';
    if (i === PLANET_NAMES.length - 1) kind = 'station';

    const rarity = rarityFor(distHome);
    const find = nextFind(rarity);
    const radius = kind === 'gas' ? rng.range(34, 46)
      : kind === 'station' ? rng.range(14, 18)
      : rng.range(18, 30);

    planets.push({
      id: i,
      name,
      x,
      y,
      radius,
      kind,
      rarity,
      find,
      scanned: false,
      // A few seeded stars and dust motes each world carries for its look.
      seed: rng.int(1, 99999),
    });
    placed.push({ x, y, radius: radius + 40 });
  }

  // The far edge of the map must hold at least one anomaly: the rare finds
  // are the reason to fly further out, so guarantee one exists.
  if (!planets.some((p) => p.kind === 'anomaly')) {
    const farthest = planets
      .filter((p) => p.kind !== 'station')
      .reduce((a, b) => (distanceToHome(a) > distanceToHome(b) ? a : b));
    farthest.kind = 'anomaly';
    // Deal the find from the shuffled rare deck, so no two worlds ever
    // report the same rare find. The deck keeps dealing in order, so the
    // guaranteed anomaly never repeats a rare find already dealt out.
    // Deal until the card is one no other world holds: the deck cycles
    // after three cards, so a plain extra deal could repeat a card
    // already out, as it did on one swept seed before this guard.
    let dealt = nextFind('rare');
    for (let guard = 0; guard < FINDS.rare.length; guard++) {
      if (!planets.some((p) => p !== farthest && p.find === dealt)) break;
      dealt = nextFind('rare');
    }
    farthest.find = dealt;
  }

  return { seed, home: HOME, planets };
}

/** The world a ship is nearest to, when it is close enough to scan. */
export function nearestScannable(map, x, y) {
  let best = null;
  let bestDist = 150;
  for (const planet of map.planets) {
    const d = Math.hypot(planet.x - x, planet.y - y) - planet.radius;
    if (d < bestDist) {
      bestDist = d;
      best = planet;
    }
  }
  return best;
}
