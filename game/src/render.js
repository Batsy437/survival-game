// Emberfall Vale — canvas rendering.
// One clear job: draw the world, creatures, particles, placement ghost,
// day/night lighting and weather. The HUD lives in ui.js.
'use strict';

const lightCanvas = document.createElement('canvas');
lightCanvas.width = VIEW_W;
lightCanvas.height = VIEW_H;
const lightCtx = lightCanvas.getContext('2d');

function daylightLevel(timeOfDay) {
  // 1 in full day, 0 in deep night, smooth ramps at dawn and dusk.
  if (timeOfDay < 0.45) return 1;
  if (timeOfDay < NIGHT_START) return 1 - (timeOfDay - 0.45) / 0.1;
  if (timeOfDay < NIGHT_END) return 0;
  return (timeOfDay - NIGHT_END) / 0.05;
}

function isNight(timeOfDay) {
  return timeOfDay >= NIGHT_START && timeOfDay < NIGHT_END;
}

function tileColor(tile, tx, ty, seed) {
  const jitter = hash2(tx, ty, seed) * 14 - 7;
  switch (tile) {
    case TILE_FOREST:
      return shade(PALETTE.forest, jitter);
    case TILE_ROCKGROUND:
      return shade(PALETTE.rockGround, jitter);
    case TILE_SAND:
      return shade(PALETTE.sand, jitter);
    case TILE_WATER:
      return PALETTE.water;
    default:
      return hash2(tx, ty, seed + 7) > 0.5
        ? shade(PALETTE.grass, jitter)
        : shade(PALETTE.grassLight, jitter);
  }
}

// Shift a hex color's brightness by an amount.
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amount, 0, 255);
  const g = clamp(((n >> 8) & 255) + amount, 0, 255);
  const b = clamp((n & 255) + amount, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function drawScene(ctx, state) {
  const { world, camera, time } = state;
  ctx.fillStyle = '#24361f';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const startTx = Math.max(0, Math.floor(camera.x / TILE));
  const endTx = Math.min(WORLD_TILES - 1, Math.floor((camera.x + VIEW_W) / TILE));
  const startTy = Math.max(0, Math.floor(camera.y / TILE));
  const endTy = Math.min(WORLD_TILES - 1, Math.floor((camera.y + VIEW_H) / TILE));

  // Ground tiles.
  for (let ty = startTy; ty <= endTy; ty++) {
    for (let tx = startTx; tx <= endTx; tx++) {
      const tile = world.tiles[ty * WORLD_TILES + tx];
      const sx = tx * TILE - camera.x;
      const sy = ty * TILE - camera.y;
      ctx.fillStyle = tileColor(tile, tx, ty, world.seed);
      ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
      if (tile === TILE_WATER) {
        // Animated ripple lines.
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const wobble = Math.sin(state.elapsed * 1.4 + tx * 1.3 + ty * 0.7) * 4;
        ctx.moveTo(sx + 8, sy + 20 + wobble);
        ctx.lineTo(sx + 30, sy + 20 + wobble);
        ctx.moveTo(sx + 18, sy + 34 - wobble);
        ctx.lineTo(sx + 40, sy + 34 - wobble);
        ctx.stroke();
      } else {
        drawDecor(ctx, world, tx, ty, sx, sy);
      }
    }
  }

  // World edge: dark pine border so the vale feels enclosed.
  drawWorldBorder(ctx, state);

  // Resources, sorted with structures and creatures by y for depth.
  // Anything fully outside the camera view is skipped: the vale holds
  // hundreds of nodes and drawing them all every frame is wasted work.
  const viewLeft = camera.x - 60;
  const viewRight = camera.x + VIEW_W + 60;
  const viewTop = camera.y - 60;
  const viewBottom = camera.y + VIEW_H + 60;
  const onScreen = (x, y) => x > viewLeft && x < viewRight && y > viewTop && y < viewBottom;
  const drawables = [];
  for (const r of world.resources) {
    if (r.hp > 0 && onScreen(r.x, r.y)) drawables.push({ y: r.y, draw: () => drawResource(ctx, state, r) });
  }
  for (const s of world.structures) {
    if (onScreen(s.x, s.y)) drawables.push({ y: s.y, draw: () => drawStructure(ctx, state, s) });
  }
  for (const rabbit of state.rabbits) {
    if (!rabbit.dead && onScreen(rabbit.x, rabbit.y)) drawables.push({ y: rabbit.y, draw: () => drawRabbit(ctx, state, rabbit) });
  }
  for (const wolf of state.wolves) {
    if (!wolf.dead && onScreen(wolf.x, wolf.y)) drawables.push({ y: wolf.y, draw: () => drawWolf(ctx, state, wolf) });
  }
  drawables.push({ y: state.player.y, draw: () => drawPlayer(ctx, state) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  drawParticles(ctx, state);
  drawPlacementGhost(ctx, state);
  drawLighting(ctx, state);
  drawWeather(ctx, state);

  // Dusk tint: a warm wash as the sun goes down.
  if (time >= 0.45 && time < 0.62) {
    const warmth = Math.sin(((time - 0.45) / 0.17) * Math.PI) * 0.12;
    ctx.fillStyle = `rgba(255, 120, 40, ${warmth.toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawDecor(ctx, world, tx, ty, sx, sy) {
  const kind = world.decor[ty * WORLD_TILES + tx];
  const jx = hash2(tx, ty, 31) * 28 + 8;
  const jy = hash2(tx, ty, 57) * 28 + 8;
  if (kind === 1) {
    // Wildflower: stem and a bright head.
    ctx.strokeStyle = '#3c6b2f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx + jx, sy + jy + 8);
    ctx.lineTo(sx + jx, sy + jy);
    ctx.stroke();
    ctx.fillStyle = hash2(tx, ty, 91) > 0.5 ? '#e86a8a' : '#f2d06b';
    ctx.beginPath();
    ctx.arc(sx + jx, sy + jy - 2, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 2) {
    // Grass tuft.
    ctx.strokeStyle = '#4a7a38';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) {
      ctx.moveTo(sx + jx + i * 4, sy + jy + 8);
      ctx.lineTo(sx + jx + i * 5, sy + jy - 2 - Math.abs(i));
    }
    ctx.stroke();
  } else if (kind === 3) {
    ctx.fillStyle = '#8d8880';
    ctx.beginPath();
    ctx.ellipse(sx + jx, sy + jy, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWorldBorder(ctx, state) {
  const { camera } = state;
  ctx.fillStyle = '#2c4a26';
  // Only the visible strips of the border are drawn.
  if (camera.x < 60) ctx.fillRect(-camera.x, -camera.y, 60, WORLD_PX);
  if (camera.y < 60) ctx.fillRect(-camera.x, -camera.y, WORLD_PX, 60);
  if (camera.x + VIEW_W > WORLD_PX - 60) {
    ctx.fillRect(WORLD_PX - 60 - camera.x, -camera.y, 60, WORLD_PX);
  }
  if (camera.y + VIEW_H > WORLD_PX - 60) {
    ctx.fillRect(-camera.x, WORLD_PX - 60 - camera.y, WORLD_PX, 60);
  }
}

function drawResource(ctx, state, r) {
  const sx = r.x - state.camera.x;
  const sy = r.y - state.camera.y;
  const shake = r.hp < r.maxHp ? Math.sin(state.elapsed * 30 + r.phase) * (r.maxHp - r.hp) : 0;
  if (r.kind === 'tree') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 14, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.trunk;
    ctx.fillRect(sx - 5 + shake, sy - 6, 10, 20);
    ctx.fillStyle = PALETTE.leafDark;
    ctx.beginPath();
    ctx.arc(sx + shake, sy - 14, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.leaf;
    ctx.beginPath();
    ctx.arc(sx - 6 + shake, sy - 22, 15, 0, Math.PI * 2);
    ctx.arc(sx + 8 + shake, sy - 24, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.leafLight;
    ctx.beginPath();
    ctx.arc(sx - 2 + shake, sy - 30, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (r.kind === 'rock') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 10, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8f8b84';
    ctx.beginPath();
    ctx.moveTo(sx - 18 + shake, sy + 10);
    ctx.lineTo(sx - 10 + shake, sy - 14);
    ctx.lineTo(sx + 6 + shake, sy - 18);
    ctx.lineTo(sx + 18 + shake, sy + 2);
    ctx.lineTo(sx + 12 + shake, sy + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a8a49c';
    ctx.beginPath();
    ctx.moveTo(sx - 10 + shake, sy - 14);
    ctx.lineTo(sx + 6 + shake, sy - 18);
    ctx.lineTo(sx + 2 + shake, sy - 4);
    ctx.closePath();
    ctx.fill();
  } else if (r.kind === 'berry') {
    ctx.fillStyle = '#2f5c28';
    ctx.beginPath();
    ctx.arc(sx - 8, sy, 13, 0, Math.PI * 2);
    ctx.arc(sx + 8, sy - 2, 13, 0, Math.PI * 2);
    ctx.arc(sx, sy - 10, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d84a6b';
    const berries = [[-10, -4], [4, -12], [10, 0], [-2, 2], [8, -6]];
    for (const [bx, by] of berries) {
      ctx.beginPath();
      ctx.arc(sx + bx + shake, sy + by, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (r.kind === 'grass') {
    ctx.strokeStyle = '#c9b458';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      const sway = Math.sin(state.elapsed * 2 + r.phase + i) * 2;
      ctx.moveTo(sx + i * 5, sy + 8);
      ctx.quadraticCurveTo(sx + i * 5 + sway, sy - 4, sx + i * 6 + sway * 2, sy - 12);
    }
    ctx.stroke();
  }
  // Remaining-hits pips above a damaged node.
  if (r.hp < r.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(sx - 16, sy - 52, 32, 6);
    ctx.fillStyle = '#e8c96a';
    ctx.fillRect(sx - 15, sy - 51, 30 * (r.hp / r.maxHp), 4);
  }
}

function drawStructure(ctx, state, s) {
  const sx = s.x - state.camera.x;
  const sy = s.y - state.camera.y;
  if (s.kind === 'campfire') {
    ctx.fillStyle = '#8d8880';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * 22, sy + Math.sin(a) * 14, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#6b4a2b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 6);
    ctx.lineTo(sx + 12, sy - 4);
    ctx.moveTo(sx + 12, sy + 6);
    ctx.lineTo(sx - 12, sy - 4);
    ctx.stroke();
    drawFlame(ctx, sx, sy - 8, 16 + Math.sin(state.elapsed * 9 + s.flame) * 3, state.elapsed + s.flame);
  } else if (s.kind === 'wall') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(sx - 24, sy + 16, 48, 6);
    ctx.fillStyle = '#9a6b3a';
    ctx.fillRect(sx - 24, sy - 18, 48, 36);
    ctx.fillStyle = '#7d5527';
    ctx.fillRect(sx - 24, sy - 18, 48, 5);
    ctx.fillRect(sx - 24, sy + 13, 48, 5);
    ctx.strokeStyle = '#5d3f1c';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(sx + i * 16, sy - 18);
      ctx.lineTo(sx + i * 16, sy + 18);
      ctx.stroke();
    }
    if (s.hp < s.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(sx - 20, sy - 28, 40, 5);
      ctx.fillStyle = '#d84a4a';
      ctx.fillRect(sx - 19, sy - 27, 38 * (s.hp / s.maxHp), 3);
    }
  } else if (s.kind === 'shelter') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 16, 40, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b98d54';
    ctx.beginPath();
    ctx.moveTo(sx - 38, sy + 14);
    ctx.lineTo(sx, sy - 34);
    ctx.lineTo(sx + 38, sy + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a6a3e';
    ctx.beginPath();
    ctx.moveTo(sx - 38, sy + 14);
    ctx.lineTo(sx, sy - 34);
    ctx.lineTo(sx, sy + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d3f1c';
    ctx.fillRect(sx - 2, sy - 34, 4, 50);
  } else if (s.kind === 'torch') {
    ctx.fillStyle = '#6b4a2b';
    ctx.fillRect(sx - 3, sy - 6, 6, 24);
    drawFlame(ctx, sx, sy - 10, 9 + Math.sin(state.elapsed * 11 + s.flame) * 2, state.elapsed + s.flame);
  }
}

function drawFlame(ctx, x, y, size, t) {
  const flicker = Math.sin(t * 7) * 0.15 + Math.sin(t * 13) * 0.1;
  ctx.fillStyle = '#e86a1e';
  ctx.beginPath();
  ctx.moveTo(x, y - size * (1 + flicker));
  ctx.quadraticCurveTo(x + size * 0.7, y - size * 0.2, x + size * 0.4, y + size * 0.4);
  ctx.quadraticCurveTo(x, y + size * 0.6, x - size * 0.4, y + size * 0.4);
  ctx.quadraticCurveTo(x - size * 0.7, y - size * 0.2, x, y - size * (1 + flicker));
  ctx.fill();
  ctx.fillStyle = '#f7c948';
  ctx.beginPath();
  ctx.moveTo(x, y - size * 0.55);
  ctx.quadraticCurveTo(x + size * 0.35, y, x, y + size * 0.3);
  ctx.quadraticCurveTo(x - size * 0.35, y, x, y - size * 0.55);
  ctx.fill();
}

function drawPlayer(ctx, state) {
  const p = state.player;
  const sx = p.x - state.camera.x;
  const sy = p.y - state.camera.y;
  const bob = p.moving ? Math.sin(p.steps * 0.09) * 2 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 15, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = p.hurtCooldown > 0 && Math.floor(state.elapsed * 12) % 2 === 0 ? '#c96a5a' : '#4a6b8a';
  ctx.beginPath();
  ctx.moveTo(sx - 12, sy + 14);
  ctx.quadraticCurveTo(sx - 14, sy - 6 + bob, sx, sy - 10 + bob);
  ctx.quadraticCurveTo(sx + 14, sy - 6 + bob, sx + 12, sy + 14);
  ctx.closePath();
  ctx.fill();
  // Hooded head.
  ctx.fillStyle = '#e8c39a';
  ctx.beginPath();
  ctx.arc(sx, sy - 14 + bob, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a5a74';
  ctx.beginPath();
  ctx.arc(sx, sy - 16 + bob, 10, Math.PI, 0);
  ctx.fill();
  // Hatchet in hand, swinging when attacking.
  const armAngle = p.swing > 0 ? -1.2 + (0.35 - p.swing) * 6 : 0.5;
  const hx = sx + Math.cos(armAngle) * 16;
  const hy = sy + bob + Math.sin(armAngle) * 12;
  ctx.strokeStyle = '#6b4a2b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx + 6, sy + 2 + bob);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = '#b9c0c8';
  ctx.beginPath();
  ctx.arc(hx, hy, 5, 0, Math.PI * 2);
  ctx.fill();
  // Swing arc.
  if (p.swing > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, 34, -1.4, 0.6);
    ctx.stroke();
  }
}

function drawWolf(ctx, state, wolf) {
  const sx = wolf.x - state.camera.x;
  const sy = wolf.y - state.camera.y;
  const run = Math.sin(state.elapsed * 10 + wolf.phase) * 3;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 12, 18, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  const facing = wolf.x < state.player.x ? 1 : -1;
  ctx.fillStyle = wolf.flash > 0 ? '#d8d8d8' : '#6e6e78';
  // Body and tail.
  ctx.beginPath();
  ctx.ellipse(sx, sy, 20, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(sx - facing * 18, sy - 4);
  ctx.quadraticCurveTo(sx - facing * 32, sy - 10 + run, sx - facing * 30, sy + 2);
  ctx.quadraticCurveTo(sx - facing * 22, sy + 2, sx - facing * 18, sy + 4);
  ctx.fill();
  // Head, ears, snout.
  ctx.beginPath();
  ctx.arc(sx + facing * 18, sy - 6, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(sx + facing * 12, sy - 14);
  ctx.lineTo(sx + facing * 15, sy - 22);
  ctx.lineTo(sx + facing * 19, sy - 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#565660';
  ctx.beginPath();
  ctx.ellipse(sx + facing * 26, sy - 3, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Glowing eyes at night.
  ctx.fillStyle = isNight(state.time) ? '#ff5a3c' : '#2a1c10';
  ctx.beginPath();
  ctx.arc(sx + facing * 20, sy - 8, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#565660';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx - 10, sy + 8);
  ctx.lineTo(sx - 10 + run, sy + 14);
  ctx.moveTo(sx + 10, sy + 8);
  ctx.lineTo(sx + 10 - run, sy + 14);
  ctx.stroke();
  if (wolf.hp < wolf.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(sx - 18, sy - 32, 36, 5);
    ctx.fillStyle = '#d84a4a';
    ctx.fillRect(sx - 17, sy - 31, 34 * (wolf.hp / wolf.maxHp), 3);
  }
}

function drawRabbit(ctx, state, rabbit) {
  const sx = rabbit.x - state.camera.x;
  const sy = rabbit.y - state.camera.y;
  const hop = rabbit.fleeing ? Math.abs(Math.sin(state.elapsed * 12 + rabbit.phase)) * -4 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 8, 9, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d8cbb2';
  ctx.beginPath();
  ctx.ellipse(sx, sy + hop, 11, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sx - 4, sy - 12 + hop, 2.5, 7, -0.2, 0, Math.PI * 2);
  ctx.ellipse(sx + 3, sy - 12 + hop, 2.5, 7, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1c10';
  ctx.beginPath();
  ctx.arc(sx + 8, sy - 2 + hop, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - state.camera.x - p.size / 2, p.y - state.camera.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawPlacementGhost(ctx, state) {
  if (!state.placing) return;
  const wx = state.camera.x + Input.mouse.x;
  const wy = state.camera.y + Input.mouse.y;
  const ok = canPlaceAt(state, wx, wy);
  const sx = Input.mouse.x;
  const sy = Input.mouse.y;
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = ok ? '#7dd87d' : '#e05a5a';
  if (state.placing === 'wall') {
    ctx.fillRect(sx - 24, sy - 18, 48, 36);
  } else if (state.placing === 'shelter') {
    ctx.beginPath();
    ctx.moveTo(sx - 38, sy + 14);
    ctx.lineTo(sx, sy - 34);
    ctx.lineTo(sx + 38, sy + 14);
    ctx.closePath();
    ctx.fill();
  } else if (state.placing === 'campfire') {
    ctx.beginPath();
    ctx.arc(sx, sy, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (state.placing === 'torch') {
    ctx.fillRect(sx - 3, sy - 6, 6, 24);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ok ? '#7dd87d' : '#e05a5a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, 30, 0, Math.PI * 2);
  ctx.stroke();
}

function drawLighting(ctx, state) {
  const day = daylightLevel(state.time);
  let darkness = (1 - day) * 0.85;
  if (state.weather === 'rain') darkness = Math.min(0.9, darkness + 0.08);
  if (state.weather === 'fog') darkness = Math.min(0.9, darkness + 0.05);
  if (darkness <= 0.02) return;
  lightCtx.clearRect(0, 0, VIEW_W, VIEW_H);
  lightCtx.globalCompositeOperation = 'source-over';
  lightCtx.fillStyle = `rgba(8, 14, 34, ${darkness.toFixed(3)})`;
  lightCtx.fillRect(0, 0, VIEW_W, VIEW_H);
  lightCtx.globalCompositeOperation = 'destination-out';
  const lights = collectLights(state);
  for (const light of lights) {
    const gradient = lightCtx.createRadialGradient(
      light.x, light.y, 10, light.x, light.y, light.radius
    );
    gradient.addColorStop(0, 'rgba(0,0,0,0.95)');
    gradient.addColorStop(0.6, 'rgba(0,0,0,0.55)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    lightCtx.fillStyle = gradient;
    lightCtx.beginPath();
    lightCtx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
    lightCtx.fill();
  }
  ctx.drawImage(lightCanvas, 0, 0);
}

function collectLights(state) {
  const lights = [];
  const p = state.player;
  lights.push({
    x: p.x - state.camera.x,
    y: p.y - state.camera.y,
    radius: PLAYER_LIGHT_RADIUS,
  });
  for (const s of state.world.structures) {
    if (!s.lit) continue;
    const radius = s.kind === 'campfire'
      ? CAMPFIRE_LIGHT_RADIUS * (state.weather === 'rain' ? 0.85 : 1)
      : TORCH_LIGHT_RADIUS;
    lights.push({ x: s.x - state.camera.x, y: s.y - state.camera.y, radius });
  }
  return lights;
}

function drawWeather(ctx, state) {
  if (state.weather === 'rain') {
    ctx.strokeStyle = 'rgba(180, 200, 230, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const drop of state.rainDrops) {
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 3, drop.y + 14);
    }
    ctx.stroke();
  } else if (state.weather === 'fog') {
    for (const puff of state.fogPuffs) {
      const gradient = ctx.createRadialGradient(puff.x, puff.y, 10, puff.x, puff.y, puff.radius);
      gradient.addColorStop(0, 'rgba(210, 215, 220, 0.10)');
      gradient.addColorStop(1, 'rgba(210, 215, 220, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
