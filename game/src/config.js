// Emberfall Vale — configuration and tuning.
// One clear job: every number the game balances on lives here.
'use strict';

const TILE = 48;
const WORLD_TILES = 80;
const WORLD_PX = WORLD_TILES * TILE;
const VIEW_W = 1280;
const VIEW_H = 800;

// A full in-game day lasts this many real seconds.
const DAY_LENGTH = 240;
// Fraction of the day: 0.00 dawn, 0.25 noon, 0.50 dusk, 0.55..0.95 night.
const NIGHT_START = 0.55;
const NIGHT_END = 0.95;

const PLAYER_RADIUS = 16;
const PLAYER_SPEED = 215;
const SPRINT_MULT = 1.45;
const GATHER_RANGE = 125;
const ATTACK_RANGE = 100;
const INTERACT_RANGE = 130;

// Hunger drains 100 points over this many seconds while walking.
// A day lasts 240 s, so 330 s means a wanderer must eat about once a day.
const HUNGER_DRAIN_SECONDS = 330;
const STARVE_DAMAGE_PER_SECOND = 2;
const HEALTH_REGEN_PER_SECOND = 0.6;

const WOLF_HP = 60;
const WOLF_SPEED = 185;
const WOLF_DAMAGE = 8;
const WOLF_BITE_COOLDOWN = 1.2;
const WOLF_ATTACK_RANGE = 36;
const HATCHET_DAMAGE = 30;

const CAMPFIRE_LIGHT_RADIUS = 250;
const CAMPFIRE_SAFE_RADIUS = 165;
const TORCH_LIGHT_RADIUS = 130;
const PLAYER_LIGHT_RADIUS = 150;

// What each resource node yields when fully gathered.
const RESOURCE_YIELD = {
  tree: { wood: 3 },
  rock: { stone: 4 },
  berry: { berry: 3 },
  grass: { fiber: 2 },
};
// How many gather hits a node takes.
const RESOURCE_HITS = { tree: 3, rock: 4, berry: 2, grass: 1 };
// Seconds of holding to land one gather hit.
const GATHER_HIT_SECONDS = 0.45;

// Crafting recipes: what each build costs.
const RECIPES = {
  campfire: { wood: 5, stone: 3, label: '营火', key: 'F' },
  wall: { wood: 4, label: '木墙', key: 'G' },
  shelter: { wood: 8, fiber: 4, label: '庇护所', key: 'H' },
  torch: { wood: 2, fiber: 1, label: '火把', key: 'T' },
};
const COOK_COST = { meat: 1 };

const ITEM_NAMES = {
  wood: '木材',
  stone: '石头',
  berry: '浆果',
  fiber: '纤维',
  meat: '生肉',
  cooked: '烤肉',
};
const ITEM_COLORS = {
  wood: '#b07a3e',
  stone: '#9aa0a8',
  berry: '#d84a6b',
  fiber: '#c9b458',
  meat: '#e07856',
  cooked: '#f0a832',
};

// Palette for the vale, shared by world and HUD so they look like one game.
const PALETTE = {
  grass: '#5d8a48',
  grassDark: '#527c40',
  grassLight: '#6b9a52',
  forest: '#476b38',
  sand: '#c2a878',
  water: '#3f6f8f',
  waterDeep: '#335e7d',
  rockGround: '#7d7a72',
  trunk: '#6b4a2b',
  leaf: '#3f7031',
  leafDark: '#33592a',
  leafLight: '#548c3d',
  hudPanel: 'rgba(20, 26, 18, 0.78)',
  hudBorder: '#8a6f4d',
  hudText: '#f2e8d0',
  hudDim: '#c9bd9f',
  health: '#d84a4a',
  hunger: '#e8a13c',
  night: '#0a1226',
};
