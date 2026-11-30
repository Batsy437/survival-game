// Emberfall Vale — world generation and terrain.
// One clear job: build the vale (tiles, pond, resources) and answer
// spatial questions: what tile is here, what blocks movement, what can
// be gathered or built on.
'use strict';

// Tile kinds.
const TILE_GRASS = 0;
const TILE_FOREST = 1;
const TILE_ROCKGROUND = 2;
const TILE_SAND = 3;
const TILE_WATER = 4;

function createWorld(seed) {
  const rng = mulberry32(seed);
  const noise = makeNoise(seed);
  const tiles = new Uint8Array(WORLD_TILES * WORLD_TILES);
  const decor = new Uint8Array(WORLD_TILES * WORLD_TILES);
  const resources = [];
  const structures = [];
  const particles = [];

  // A pond sits in the north-west quarter; the vale is ringed by forest.
  const pondCx = WORLD_TILES * 0.26;
  const pondCy = WORLD_TILES * 0.24;
  const pondRx = WORLD_TILES * 0.13;
  const pondRy = WORLD_TILES * 0.10;

  for (let ty = 0; ty < WORLD_TILES; ty++) {
    for (let tx = 0; tx < WORLD_TILES; tx++) {
      const i = ty * WORLD_TILES + tx;
      const nx = tx / WORLD_TILES;
      const ny = ty / WORLD_TILES;
      const moisture = noise.fbm(nx * 6, ny * 6, 3);
      const rough = noise.fbm(nx * 11 + 40, ny * 11 + 40, 2);
      const pondD = ((tx - pondCx) / pondRx) ** 2 + ((ty - pondCy) / pondRy) ** 2;
      let tile = TILE_GRASS;
      if (pondD < 1) {
        tile = TILE_WATER;
      } else if (pondD < 1.35) {
        tile = TILE_SAND;
      } else if (rough > 0.62) {
        tile = TILE_ROCKGROUND;
      } else if (moisture > 0.58) {
        tile = TILE_FOREST;
      }
      tiles[i] = tile;
      // Decoration: flowers on grass, tufts in forest, pebbles on rock.
      const roll = rng();
      if (tile === TILE_GRASS && roll < 0.07) decor[i] = 1; // flower
      else if (tile === TILE_GRASS && roll < 0.22) decor[i] = 2; // grass tuft
      else if (tile === TILE_FOREST && roll < 0.3) decor[i] = 2;
      else if (tile === TILE_ROCKGROUND && roll < 0.12) decor[i] = 3; // pebble
      else decor[i] = 0;
    }
  }

  function tileAtPixel(px, py) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return TILE_WATER;
    return tiles[ty * WORLD_TILES + tx];
  }

  function isWaterPixel(px, py) {
    return tileAtPixel(px, py) === TILE_WATER;
  }

  function scatterResource(kind, count, placeOk) {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 40) {
      guard++;
      const x = 80 + rng() * (WORLD_PX - 160);
      const y = 80 + rng() * (WORLD_PX - 160);
      if (isWaterPixel(x, y)) continue;
      if (placeOk && !placeOk(x, y)) continue;
      // Keep nodes from stacking on each other.
      let crowded = false;
      for (const other of resources) {
        if (distance(x, y, other.x, other.y) < 46) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
      resources.push({
        kind,
        x,
        y,
        hp: RESOURCE_HITS[kind],
        maxHp: RESOURCE_HITS[kind],
        size: 14 + rng() * 10,
        phase: rng() * Math.PI * 2,
        regrowIn: 0,
      });
      placed++;
    }
  }

  // Trees cluster where the ground is forest floor; rocks on stony ground.
  scatterResource('tree', 90, (x, y) => tileAtPixel(x, y) !== TILE_ROCKGROUND);
  scatterResource('tree', 40, (x, y) => tileAtPixel(x, y) === TILE_FOREST);
  scatterResource('rock', 42, (x, y) => tileAtPixel(x, y) !== TILE_WATER);
  scatterResource('berry', 34, (x, y) => tileAtPixel(x, y) !== TILE_ROCKGROUND);
  scatterResource('grass', 60, () => true);

  function structureAtPixel(px, py, radius) {
    for (const s of structures) {
      if (distance(px, py, s.x, s.y) < radius + s.radius) return s;
    }
    return null;
  }

  // Walls and shelters block movement; campfires and torches do not.
  function isBlockedPixel(px, py, radius) {
    if (isWaterPixel(px, py)) return true;
    for (const s of structures) {
      if (!s.blocks) continue;
      if (distance(px, py, s.x, s.y) < radius + s.radius) return true;
    }
    for (const r of resources) {
      if (r.kind === 'tree' || r.kind === 'rock') {
        if (distance(px, py, r.x, r.y) < radius + r.size * 0.55) return true;
      }
    }
    return false;
  }

  function addStructure(kind, x, y) {
    const defs = {
      campfire: { radius: 26, blocks: false, hp: 60, lit: true },
      wall: { radius: 24, blocks: true, hp: 80, lit: false },
      shelter: { radius: 40, blocks: true, hp: 120, lit: false },
      torch: { radius: 10, blocks: false, hp: 30, lit: true },
    };
    const def = defs[kind];
    const structure = {
      kind,
      x,
      y,
      radius: def.radius,
      blocks: def.blocks,
      hp: def.hp,
      maxHp: def.hp,
      lit: def.lit,
      flame: Math.random() * Math.PI * 2,
    };
    structures.push(structure);
    return structure;
  }

  function removeStructure(structure) {
    const i = structures.indexOf(structure);
    if (i >= 0) structures.splice(i, 1);
  }

  // The clearing near the middle of the map: a good place to start.
  function findClearing() {
    let best = { x: WORLD_PX / 2, y: WORLD_PX / 2, score: -1 };
    for (let tries = 0; tries < 400; tries++) {
      const x = WORLD_PX * 0.3 + rng() * WORLD_PX * 0.4;
      const y = WORLD_PX * 0.3 + rng() * WORLD_PX * 0.4;
      if (isWaterPixel(x, y)) continue;
      let score = 0;
      for (const r of resources) {
        const d = distance(x, y, r.x, r.y);
        if (d < 260) score += r.kind === 'tree' ? 2 : 1;
        if (d < 60) score -= 10;
      }
      if (score > best.score) best = { x, y, score };
    }
    return best;
  }

  const spawn = findClearing();

  return {
    seed,
    tiles,
    decor,
    resources,
    structures,
    particles,
    spawn,
    tileAtPixel,
    isWaterPixel,
    isBlockedPixel,
    structureAtPixel,
    addStructure,
    removeStructure,
  };
}

// Find the nearest gatherable resource to a point, within a range.
function nearestResource(world, x, y, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const r of world.resources) {
    if (r.hp <= 0) continue;
    const d = distance(x, y, r.x, r.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

// Regrow gathered nodes over time so the vale stays alive. Berry bushes
// and grass return in a minute, trees in three; rocks never come back
// (regrowIn -1 means "never", set when the node is gathered).
function updateWorldRegrowth(world, dt) {
  for (const r of world.resources) {
    if (r.hp > 0) continue;
    if (r.regrowIn < 0) continue;
    r.regrowIn -= dt;
    if (r.regrowIn <= 0) {
      r.hp = r.maxHp;
      r.regrowIn = 0;
    }
  }
}
