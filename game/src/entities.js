// Emberfall Vale — creatures: the player, wolves and rabbits.
// One clear job: create creatures and move them (player control, wolf
// hunting, rabbit fleeing). Gathering, crafting and combat rules live in
// main.js, which calls these updates.
'use strict';

function createPlayer(x, y) {
  return {
    x,
    y,
    radius: PLAYER_RADIUS,
    hp: 100,
    maxHp: 100,
    hunger: 100,
    maxHunger: 100,
    faceX: 0,
    faceY: 1,
    moving: false,
    sprinting: false,
    swing: 0, // seconds left of the hatchet swing animation
    swingAngle: 0,
    attackCooldown: 0,
    hurtCooldown: 0,
    gatherTarget: null,
    gatherProgress: 0,
    inventory: { wood: 0, stone: 0, berry: 0, fiber: 0, meat: 0, cooked: 0 },
    selectedSlot: 0,
    steps: 0,
  };
}

function createWolf(x, y, day) {
  return {
    kind: 'wolf',
    x,
    y,
    radius: 18,
    hp: WOLF_HP,
    maxHp: WOLF_HP,
    speed: WOLF_SPEED + Math.min(25, day * 4),
    biteCooldown: 0,
    stuckTime: 0,
    targetWall: null,
    growlCooldown: 2 + Math.random() * 4,
    phase: Math.random() * Math.PI * 2,
    dead: false,
    flash: 0,
  };
}

function createRabbit(x, y) {
  return {
    kind: 'rabbit',
    x,
    y,
    radius: 10,
    hp: 10,
    speed: 150,
    wanderAngle: Math.random() * Math.PI * 2,
    wanderTimer: 1 + Math.random() * 2,
    fleeing: false,
    phase: Math.random() * Math.PI * 2,
    dead: false,
  };
}

// Move a circle through the world, sliding along blockers.
function moveWithCollision(world, body, dx, dy) {
  const nx = body.x + dx;
  if (!world.isBlockedPixel(nx, body.y, body.radius)) body.x = nx;
  const ny = body.y + dy;
  if (!world.isBlockedPixel(body.x, ny, body.radius)) body.y = ny;
  body.x = clamp(body.x, 30, WORLD_PX - 30);
  body.y = clamp(body.y, 30, WORLD_PX - 30);
}

function updatePlayerMovement(world, player, dt) {
  const vec = Input.moveVector();
  player.moving = vec.x !== 0 || vec.y !== 0;
  player.sprinting = Input.down('Shift') && player.moving && player.hunger > 5;
  const speed = PLAYER_SPEED * (player.sprinting ? SPRINT_MULT : 1);
  if (player.moving) {
    player.faceX = vec.x;
    player.faceY = vec.y;
    moveWithCollision(world, player, vec.x * speed * dt, vec.y * speed * dt);
    player.steps += speed * dt;
  }
  if (player.swing > 0) player.swing -= dt;
  if (player.attackCooldown > 0) player.attackCooldown -= dt;
  if (player.hurtCooldown > 0) player.hurtCooldown -= dt;
}

// A wolf chases the player, keeps out of campfire light, and bites close up.
// Returns 'bite' on the frame it lands a bite.
function updateWolf(world, wolf, player, dt, fireLights) {
  if (wolf.dead) return null;
  if (wolf.flash > 0) wolf.flash -= dt;
  if (wolf.biteCooldown > 0) wolf.biteCooldown -= dt;
  if (wolf.growlCooldown > 0) {
    wolf.growlCooldown -= dt;
    if (wolf.growlCooldown <= 0) {
      wolf.growlCooldown = 6 + Math.random() * 8;
      Sfx.growl();
    }
  }

  const d = distance(wolf.x, wolf.y, player.x, player.y);
  // Campfire light holds wolves at bay: they circle just outside it.
  let heldBack = false;
  for (const light of fireLights) {
    const dl = distance(wolf.x, wolf.y, light.x, light.y);
    if (dl < CAMPFIRE_SAFE_RADIUS && d > 60) {
      heldBack = true;
      const awayX = (wolf.x - light.x) / (dl || 1);
      const awayY = (wolf.y - light.y) / (dl || 1);
      moveWithCollision(world, wolf, awayX * wolf.speed * 0.7 * dt, awayY * wolf.speed * 0.7 * dt);
      break;
    }
  }

  let result = null;
  if (!heldBack) {
    if (d > WOLF_ATTACK_RANGE) {
      // Chase, but steer around walls: if blocked, push along the wall.
      const beforeX = wolf.x;
      const beforeY = wolf.y;
      const dirX = (player.x - wolf.x) / (d || 1);
      const dirY = (player.y - wolf.y) / (d || 1);
      moveWithCollision(world, wolf, dirX * wolf.speed * dt, dirY * wolf.speed * dt);
      const moved = distance(beforeX, beforeY, wolf.x, wolf.y);
      if (moved < wolf.speed * dt * 0.25 && d < 220) {
        // Stuck on a wall between wolf and player: gnaw at it.
        wolf.stuckTime += dt;
        const wall = world.structureAtPixel(
          wolf.x + dirX * 30,
          wolf.y + dirY * 30,
          26
        );
        if (wall && wall.kind === 'wall' && wolf.stuckTime > 0.8) {
          wolf.stuckTime = 0;
          wall.hp -= 12;
          Sfx.thock();
          if (wall.hp <= 0) world.removeStructure(wall);
        }
      } else {
        wolf.stuckTime = 0;
      }
    } else if (wolf.biteCooldown <= 0) {
      wolf.biteCooldown = WOLF_BITE_COOLDOWN;
      result = 'bite';
    }
  }
  return result;
}

function updateRabbit(world, rabbit, player, dt, wolves) {
  if (rabbit.dead) return;
  rabbit.wanderTimer -= dt;
  const d = distance(rabbit.x, rabbit.y, player.x, player.y);
  rabbit.fleeing = d < 130;
  let angle;
  if (rabbit.fleeing) {
    angle = Math.atan2(rabbit.y - player.y, rabbit.x - player.x);
  } else {
    // Rabbits also bolt from wolves that wander close.
    let nearWolf = null;
    let nearD = 150;
    for (const wolf of wolves || []) {
      if (wolf.dead) continue;
      const wd = distance(rabbit.x, rabbit.y, wolf.x, wolf.y);
      if (wd < nearD) {
        nearD = wd;
        nearWolf = wolf;
      }
    }
    if (nearWolf) {
      angle = Math.atan2(rabbit.y - nearWolf.y, rabbit.x - nearWolf.x);
      rabbit.fleeing = true;
    } else {
      if (rabbit.wanderTimer <= 0) {
        rabbit.wanderTimer = 1 + Math.random() * 3;
        rabbit.wanderAngle = Math.random() * Math.PI * 2;
      }
      angle = rabbit.wanderAngle;
    }
  }
  const speed = rabbit.fleeing ? rabbit.speed * 1.5 : rabbit.speed * 0.4;
  moveWithCollision(
    world,
    rabbit,
    Math.cos(angle) * speed * dt,
    Math.sin(angle) * speed * dt
  );
}
