// Emberfall Vale — game state, loop, and rules.
// One clear job: own the state, run the frame loop, and tie the other
// modules together: time, hunger, gathering, combat, crafting, spawns.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') || '', 10);
const GAME_SEED = Number.isFinite(seedParam) ? seedParam : 20261201;

function newState(seed) {
  const world = createWorld(seed);
  const state = {
    world,
    player: createPlayer(world.spawn.x, world.spawn.y),
    wolves: [],
    rabbits: [],
    time: 0.08, // just after dawn
    day: 1,
    weather: 'clear',
    weatherTimer: 0,
    camera: { x: 0, y: 0 },
    mode: shotParam ? 'playing' : 'title',
    placing: null,
    toasts: [],
    particles: [],
    rainDrops: [],
    fogPuffs: [],
    elapsed: 0,
    nightAnnounced: false,
    dawnAnnounced: false,
    stats: { gathered: 0, crafted: 0, kills: 0, nights: 0 },
    titleButton: null,
    shotReady: false,
  };
  for (let i = 0; i < 6; i++) {
    state.rabbits.push(createRabbit(
      clamp(world.spawn.x + (Math.random() - 0.5) * 700, 60, WORLD_PX - 60),
      clamp(world.spawn.y + (Math.random() - 0.5) * 700, 60, WORLD_PX - 60)
    ));
  }
  for (let i = 0; i < 90; i++) {
    state.rainDrops.push({
      x: Math.random() * VIEW_W,
      y: Math.random() * VIEW_H,
      speed: 700 + Math.random() * 300,
    });
  }
  for (let i = 0; i < 10; i++) {
    state.fogPuffs.push({
      x: Math.random() * VIEW_W,
      y: Math.random() * VIEW_H,
      radius: 180 + Math.random() * 220,
      drift: 8 + Math.random() * 14,
    });
  }
  rollWeather(state, true);
  return state;
}

let state = newState(GAME_SEED);

function rollWeather(s, first) {
  const roll = Math.random();
  s.weather = roll < 0.6 ? 'clear' : roll < 0.85 ? 'rain' : 'fog';
  s.weatherTimer = first ? 9999 : 60 + Math.random() * 90;
}

// --- placement ---

function canPlaceAt(s, wx, wy) {
  if (s.world.isWaterPixel(wx, wy)) return false;
  if (distance(wx, wy, s.player.x, s.player.y) < 70) return false;
  if (distance(wx, wy, s.player.x, s.player.y) > 260) return false;
  if (s.world.structureAtPixel(wx, wy, 30)) return false;
  const near = nearestResource(s.world, wx, wy, 40);
  if (near) return false;
  return true;
}

function placeStructure(s, kind, wx, wy) {
  if (!canAfford(s, RECIPES[kind])) return false;
  for (const [item, cost] of Object.entries(RECIPES[kind])) {
    if (item === 'label' || item === 'key') continue;
    s.player.inventory[item] -= cost;
  }
  s.world.addStructure(kind, wx, wy);
  s.stats.crafted += 1;
  Sfx.craft();
  addToast(s, `建好了${RECIPES[kind].label}`);
  burstParticles(s, wx, wy, '#c9a86a', 14);
  return true;
}

// --- particles ---

function burstParticles(s, x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 120;
    s.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      life: 0.5 + Math.random() * 0.4,
      maxLife: 0.9,
      color,
      size: 3 + Math.random() * 4,
    });
  }
}

function updateParticles(s, dt) {
  for (const p of s.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 160 * dt;
    p.life -= dt;
  }
  s.particles = s.particles.filter((p) => p.life > 0);
}

// --- gathering, combat, eating ---

function gatherHit(s, resource) {
  resource.hp -= 1;
  Sfx.thock();
  burstParticles(s, resource.x, resource.y, '#d8c9a0', 6);
  if (resource.hp <= 0) {
    const yieldMap = RESOURCE_YIELD[resource.kind];
    for (const [item, n] of Object.entries(yieldMap)) {
      s.player.inventory[item] = (s.player.inventory[item] || 0) + n;
      addToast(s, `+${n} ${ITEM_NAMES[item]}`);
    }
    Sfx.pickup();
    s.stats.gathered += 1;
    burstParticles(s, resource.x, resource.y, ITEM_COLORS[Object.keys(yieldMap)[0]], 12);
    if (resource.kind === 'berry' || resource.kind === 'grass') {
      resource.regrowIn = 60;
    } else if (resource.kind === 'tree') {
      // The vale slowly heals: a felled tree grows back after three minutes.
      resource.regrowIn = 180;
    } else {
      resource.regrowIn = -1; // rocks never come back
    }
  }
}

function tryGather(s, dt) {
  const p = s.player;
  const target = nearestResource(s.world, p.x, p.y, GATHER_RANGE);
  p.gatherTarget = target;
  if (!target) {
    p.gatherProgress = 0;
    return;
  }
  if (!Input.mouse.down) {
    p.gatherProgress = 0;
    return;
  }
  p.gatherProgress += dt;
  if (p.gatherProgress >= GATHER_HIT_SECONDS) {
    p.gatherProgress = 0;
    gatherHit(s, target);
  }
}

function tryAttack(s) {
  const p = s.player;
  if (p.attackCooldown > 0 || !Input.mouse.down) return;
  // Wolves first, then rabbits, then nothing.
  let target = null;
  let bestD = ATTACK_RANGE;
  for (const wolf of s.wolves) {
    if (wolf.dead) continue;
    const d = distance(p.x, p.y, wolf.x, wolf.y);
    if (d < bestD) {
      bestD = d;
      target = wolf;
    }
  }
  let rabbit = null;
  if (!target) {
    let rabbitD = 70;
    for (const r of s.rabbits) {
      if (r.dead) continue;
      const d = distance(p.x, p.y, r.x, r.y);
      if (d < rabbitD) {
        rabbitD = d;
        rabbit = r;
      }
    }
  }
  p.attackCooldown = 0.38;
  p.swing = 0.35;
  Sfx.swing();
  if (target) {
    target.hp -= HATCHET_DAMAGE;
    target.flash = 0.18;
    const away = Math.atan2(target.y - p.y, target.x - p.x);
    moveWithCollision(s.world, target, Math.cos(away) * 26, Math.sin(away) * 26);
    Sfx.thock();
    burstParticles(s, target.x, target.y, '#c05a5a', 10);
    if (target.hp <= 0) {
      target.dead = true;
      s.stats.kills += 1;
      p.inventory.meat = (p.inventory.meat || 0) + 2;
      Sfx.wolfDie();
      addToast(s, '击退了狼，+2 生肉');
      burstParticles(s, target.x, target.y, '#8a8a96', 18);
    }
  } else if (rabbit) {
    rabbit.dead = true;
    p.inventory.meat = (p.inventory.meat || 0) + 1;
    Sfx.pickup();
    addToast(s, '抓到一只野兔，+1 生肉');
    burstParticles(s, rabbit.x, rabbit.y, '#d8cbb2', 10);
  }
}

// --- day / night / spawns ---

function spawnNightWolves(s) {
  const count = Math.min(2 + s.day, 5);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.8;
    const dist = 420 + Math.random() * 160;
    const x = clamp(s.player.x + Math.cos(angle) * dist, 60, WORLD_PX - 60);
    const y = clamp(s.player.y + Math.sin(angle) * dist, 60, WORLD_PX - 60);
    s.wolves.push(createWolf(x, y, s.day));
  }
  Sfx.howl();
  addToast(s, `夜里来了 ${count} 只狼，小心！`);
}

function updateDayNight(s, dt) {
  const before = s.time;
  s.time += dt / DAY_LENGTH;
  if (s.time >= 1) {
    s.time -= 1;
    s.day += 1;
    s.nightAnnounced = false;
    s.dawnAnnounced = false;
    rollWeather(s, false);
    // A new rabbit hops in each morning.
    s.rabbits.push(createRabbit(
      clamp(s.player.x + (Math.random() - 0.5) * 600, 60, WORLD_PX - 60),
      clamp(s.player.y + (Math.random() - 0.5) * 600, 60, WORLD_PX - 60)
    ));
  }
  if (!s.nightAnnounced && before < NIGHT_START && s.time >= NIGHT_START) {
    s.nightAnnounced = true;
    s.stats.nights += 1;
    Sfx.nightfall();
    spawnNightWolves(s);
  }
  if (!s.dawnAnnounced && before < 0.05 && s.time >= 0.05) {
    s.dawnAnnounced = true;
    Sfx.chime();
    addToast(s, `第 ${s.day} 天天亮了，狼群退去了`);
    for (const wolf of s.wolves) wolf.dead = true;
    s.wolves = s.wolves.filter((w) => !w.dead);
  }
}

// --- per-frame update ---

function update(s, dt) {
  s.elapsed += dt;
  updateDayNight(s, dt);
  updateWorldRegrowth(s.world, dt);
  updateParticles(s, dt);

  for (const toast of s.toasts) toast.life -= dt;
  s.toasts = s.toasts.filter((t) => t.life > 0);

  if (s.weather === 'rain') {
    for (const drop of s.rainDrops) {
      drop.y += drop.speed * dt;
      drop.x -= drop.speed * 0.12 * dt;
      if (drop.y > VIEW_H) {
        drop.y = -20;
        drop.x = Math.random() * (VIEW_W + 100);
      }
    }
  }
  if (s.weather === 'fog') {
    for (const puff of s.fogPuffs) {
      puff.x += puff.drift * dt;
      if (puff.x - puff.radius > VIEW_W) puff.x = -puff.radius;
    }
  }

  const p = s.player;
  updatePlayerMovement(s.world, p, dt);

  // Hunger drains; sprinting drains faster; shelter halves the drain.
  const sheltered = nearShelter(s, 110);
  let drain = dt * (100 / HUNGER_DRAIN_SECONDS);
  if (p.sprinting) drain *= 1.8;
  if (sheltered) drain *= 0.5;
  if (s.weather === 'rain') drain *= 1.1;
  p.hunger = clamp(p.hunger - drain, 0, p.maxHunger);
  if (p.hunger <= 0) {
    p.hp -= STARVE_DAMAGE_PER_SECOND * dt;
  } else if (p.hunger > 60 && p.hp > 0) {
    // A fed, living wanderer slowly recovers.
    p.hp = clamp(p.hp + HEALTH_REGEN_PER_SECOND * dt, 0, p.maxHp);
  }
  if (sheltered && isNight(s.time) && p.hp > 0) {
    p.hp = clamp(p.hp + 0.8 * dt, 0, p.maxHp);
  }

  // Fire crackle when close to a lit campfire.
  const fire = nearCampfire(s, 260);
  Sfx.crackleTick(dt, !!fire);

  // Crafting hotkeys.
  if (Input.wasPressed('f')) beginPlacing(s, 'campfire');
  if (Input.wasPressed('g')) beginPlacing(s, 'wall');
  if (Input.wasPressed('h')) beginPlacing(s, 'shelter');
  if (Input.wasPressed('t')) beginPlacing(s, 'torch');
  if (Input.wasPressed('k')) cookMeat(s);
  if (Input.wasPressed('e')) eatSelected(s);
  for (let i = 0; i < 6; i++) {
    if (Input.wasPressed(String(i + 1))) p.selectedSlot = i;
  }
  if (Input.mouse.rightDown) s.placing = null;

  // Mouse: HUD first, then placement, then gather/attack.
  if (Input.wasClicked()) {
    if (!hudClick(s, Input.mouse.x, Input.mouse.y)) {
      if (s.placing) {
        const wx = s.camera.x + Input.mouse.x;
        const wy = s.camera.y + Input.mouse.y;
        if (canPlaceAt(s, wx, wy)) {
          placeStructure(s, s.placing, wx, wy);
          s.placing = null;
        } else {
          Sfx.denied();
          addToast(s, '这里放不下，换个空旷干燥的地方');
        }
      }
    }
  }
  if (!s.placing) {
    tryAttack(s);
    tryGather(s, dt);
  } else {
    p.gatherTarget = null;
    p.gatherProgress = 0;
  }

  // Wolves.
  const fireLights = s.world.structures
    .filter((st) => st.lit)
    .map((st) => ({ x: st.x, y: st.y }));
  for (const wolf of s.wolves) {
    const result = updateWolf(s.world, wolf, p, dt, fireLights);
    if (result === 'bite' && p.hurtCooldown <= 0) {
      p.hp -= WOLF_DAMAGE;
      p.hurtCooldown = 0.6;
      Sfx.wolfBite();
      Sfx.hurt();
      addToast(s, `狼咬了你，生命 -${WOLF_DAMAGE}`);
      burstParticles(s, p.x, p.y, '#c05a5a', 8);
    }
  }
  s.wolves = s.wolves.filter((w) => !w.dead);
  for (const rabbit of s.rabbits) updateRabbit(s.world, rabbit, p, dt, s.wolves);
  s.rabbits = s.rabbits.filter((r) => !r.dead);

  if (p.hp <= 0) {
    p.hp = 0;
    s.mode = 'dead';
    Sfx.nightfall();
  }

  // Camera follows the player, clamped to the world.
  s.camera.x = clamp(p.x - VIEW_W / 2, 0, WORLD_PX - VIEW_W);
  s.camera.y = clamp(p.y - VIEW_H / 2, 0, WORLD_PX - VIEW_H);
}

function startGame(s) {
  s.mode = 'playing';
  Sfx.ensure();
  addToast(s, '在余烬谷活下去！');
}

// --- staged screenshots (?shot=1..4) ---

function applyShot(s, shot) {
  const p = s.player;
  const world = s.world;
  function placeBuilt(kind, dx, dy) {
    return world.addStructure(kind, p.x + dx, p.y + dy);
  }
  function stock(inv) {
    for (const [item, n] of Object.entries(inv)) p.inventory[item] = n;
  }
  if (shot === '1') {
    // Cover: bright morning, gathering in the forest, fire already lit.
    s.time = 0.18;
    s.weather = 'clear';
    p.x = world.spawn.x;
    p.y = world.spawn.y;
    stock({ wood: 6, stone: 4, berry: 5, fiber: 3, meat: 0, cooked: 0 });
    placeBuilt('campfire', 130, 60);
    // Make sure a tree, a rock and a berry bush stand close by.
    world.resources.push(
      { kind: 'tree', x: p.x - 90, y: p.y - 40, hp: 3, maxHp: 3, size: 20, phase: 0, regrowIn: 0 },
      { kind: 'rock', x: p.x + 110, y: p.y - 90, hp: 4, maxHp: 4, size: 18, phase: 0, regrowIn: 0 },
      { kind: 'berry', x: p.x - 60, y: p.y + 100, hp: 2, maxHp: 2, size: 16, phase: 0, regrowIn: 0 }
    );
    p.gatherTarget = world.resources[world.resources.length - 3];
    addToast(s, '+3 木材');
    addToast(s, '按住鼠标左键采集');
  } else if (shot === '2') {
    // Night: wolves circling the campfire light.
    s.time = 0.72;
    s.weather = 'clear';
    p.x = world.spawn.x;
    p.y = world.spawn.y;
    p.hp = 82;
    p.hunger = 64;
    stock({ wood: 12, stone: 8, berry: 6, fiber: 5, meat: 2, cooked: 1 });
    const fire = placeBuilt('campfire', 40, 30);
    placeBuilt('torch', -90, -40);
    placeBuilt('torch', 150, -70);
    placeBuilt('shelter', -140, 90);
    placeBuilt('wall', 190, 60);
    placeBuilt('wall', 190, 110);
    const angles = [0.4, 2.2, 4.4];
    angles.forEach((a, i) => {
      const wolf = createWolf(
        fire.x + Math.cos(a) * (CAMPFIRE_SAFE_RADIUS + 30 + i * 12),
        fire.y + Math.sin(a) * (CAMPFIRE_SAFE_RADIUS + 30 + i * 12),
        2
      );
      s.wolves.push(wolf);
    });
    addToast(s, '夜里来了 3 只狼，小心！');
    addToast(s, '待在营火的光里');
  } else if (shot === '3') {
    // Afternoon: a half-built camp — shelter, walls, fire — placing a wall.
    s.time = 0.3;
    s.weather = 'clear';
    p.x = world.spawn.x;
    p.y = world.spawn.y;
    stock({ wood: 24, stone: 10, berry: 8, fiber: 8, meat: 1, cooked: 2 });
    placeBuilt('campfire', 60, 80);
    placeBuilt('shelter', -120, -60);
    placeBuilt('wall', -60, 140);
    placeBuilt('wall', -10, 140);
    placeBuilt('wall', 40, 140);
    placeBuilt('torch', 120, -40);
    s.placing = 'wall';
    addToast(s, '建好了木墙');
  } else if (shot === '4') {
    // Dusk, fog rolling in: crafting panel open, a wolf at the edge of sight.
    s.time = 0.5;
    s.weather = 'fog';
    p.x = world.spawn.x;
    p.y = world.spawn.y;
    p.hp = 71;
    p.hunger = 45;
    stock({ wood: 15, stone: 9, berry: 10, fiber: 6, meat: 3, cooked: 2 });
    const fire = placeBuilt('campfire', 80, 40);
    placeBuilt('shelter', -130, 70);
    placeBuilt('torch', -60, -80);
    const wolf = createWolf(fire.x + 330, fire.y - 120, 2);
    s.wolves.push(wolf);
    addToast(s, '天快黑了，先烤点肉');
    addToast(s, '远处有狼的眼睛…');
  }
  s.camera.x = clamp(p.x - VIEW_W / 2, 0, WORLD_PX - VIEW_W);
  s.camera.y = clamp(p.y - VIEW_H / 2, 0, WORLD_PX - VIEW_H);
  Sfx.ensure();
}

// --- loop ---

let lastTime = 0;
let framesDrawn = 0;

function frame(timestamp) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0.016);
  lastTime = timestamp;

  if (state.mode === 'playing') {
    update(state, dt);
  } else if (state.mode === 'title') {
    // Gentle camera drift over the vale behind the title.
    state.elapsed += dt;
    state.camera.x = clamp(
      state.world.spawn.x - VIEW_W / 2 + Math.sin(state.elapsed * 0.05) * 120,
      0,
      WORLD_PX - VIEW_W
    );
    state.camera.y = clamp(
      state.world.spawn.y - VIEW_H / 2 + Math.cos(state.elapsed * 0.04) * 80,
      0,
      WORLD_PX - VIEW_H
    );
    if (Input.wasClicked()) {
      hudClick(state, Input.mouse.x, Input.mouse.y);
    }
    if (Input.wasPressed('Enter') || Input.wasPressed(' ')) startGame(state);
  }

  drawScene(ctx, state);
  if (state.mode === 'playing' || state.mode === 'paused') {
    drawHUD(ctx, state);
    if (state.mode === 'paused') drawPaused(ctx);
  } else if (state.mode === 'title') {
    drawTitle(ctx, state);
  } else if (state.mode === 'dead') {
    drawHUD(ctx, state);
    drawDead(ctx, state);
  }

  framesDrawn += 1;
  if (shotParam && framesDrawn > 45 && !state.shotReady) {
    state.shotReady = true;
    window.__shotReady = true;
  }
  Input.endFrame();
}

// Global keys that work in any mode.
window.addEventListener('keydown', (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === 'p' && (state.mode === 'playing' || state.mode === 'paused')) {
    state.mode = state.mode === 'playing' ? 'paused' : 'playing';
  }
  if (key === 'r' && state.mode === 'dead') {
    state = newState(GAME_SEED + state.day);
    window.__game.state = state;
    applyShotIfNeeded();
  }
  if (key === 'm') {
    Sfx.enabled = !Sfx.enabled;
  }
});

function applyShotIfNeeded() {
  if (shotParam) applyShot(state, shotParam);
}

Input.attach(canvas);
applyShotIfNeeded();
requestAnimationFrame(frame);

// Test and automation hooks (used by the headless checks, not by play).
window.__game = {
  get state() {
    return state;
  },
  set state(next) {
    state = next;
  },
  start() {
    startGame(state);
  },
  give(item, n) {
    state.player.inventory[item] = (state.player.inventory[item] || 0) + n;
  },
  setTime(t) {
    state.time = t;
  },
  setWeather(w) {
    state.weather = w;
  },
  spawnWolf() {
    const wolf = createWolf(state.player.x + 200, state.player.y, state.day);
    state.wolves.push(wolf);
    return wolf;
  },
  teleport(x, y) {
    state.player.x = x;
    state.player.y = y;
  },
  hurt(n) {
    state.player.hp = clamp(state.player.hp - n, 0, state.player.maxHp);
  },
  eat(item) {
    if (item === 'berry' && state.player.inventory.berry > 0) {
      state.player.inventory.berry -= 1;
      state.player.hunger = clamp(state.player.hunger + 12, 0, state.player.maxHunger);
      return true;
    }
    if (item === 'cooked' && state.player.inventory.cooked > 0) {
      state.player.inventory.cooked -= 1;
      state.player.hunger = clamp(state.player.hunger + 40, 0, state.player.maxHunger);
      return true;
    }
    return false;
  },
  get framesDrawn() {
    return framesDrawn;
  },
};
window.__ready = true;
