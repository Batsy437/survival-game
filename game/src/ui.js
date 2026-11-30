// Emberfall Vale — heads-up display and screens.
// One clear job: draw the HUD (health, hunger, clock, hotbar, crafting),
// the title / pause / death screens, and answer HUD clicks.
'use strict';

const HOTBAR_DEFS = [
  { key: '1', kind: 'tool', label: '短斧', hint: '左键采集/攻击' },
  { key: '2', item: 'berry', label: '浆果', hint: '吃 +12 饥饿' },
  { key: '3', item: 'cooked', label: '烤肉', hint: '吃 +40 饥饿' },
  { key: '4', item: 'wood', label: '木材', hint: '建造材料' },
  { key: '5', item: 'stone', label: '石头', hint: '建造材料' },
  { key: '6', item: 'fiber', label: '纤维', hint: '建造材料' },
];
const HOTBAR_SLOT = 56;
const HOTBAR_GAP = 6;

function layoutHotbar() {
  const total = HOTBAR_DEFS.length * HOTBAR_SLOT + (HOTBAR_DEFS.length - 1) * HOTBAR_GAP;
  const x0 = (VIEW_W - total) / 2;
  const y = VIEW_H - HOTBAR_SLOT - 14;
  return HOTBAR_DEFS.map((def, i) => ({
    def,
    x: x0 + i * (HOTBAR_SLOT + HOTBAR_GAP),
    y,
    w: HOTBAR_SLOT,
    h: HOTBAR_SLOT,
  }));
}

function canAfford(state, recipe) {
  const inv = state.player.inventory;
  for (const [item, cost] of Object.entries(recipe)) {
    if (item === 'label' || item === 'key') continue;
    if ((inv[item] || 0) < cost) return false;
  }
  return true;
}

function layoutCraftButtons(state) {
  const panelW = 216;
  const x = VIEW_W - panelW - 14;
  let y = VIEW_H - 14 - 5 * 38;
  const buttons = [];
  for (const [kind, recipe] of Object.entries(RECIPES)) {
    const costText = Object.entries(recipe)
      .filter(([k]) => k !== 'label' && k !== 'key')
      .map(([item, n]) => `${ITEM_NAMES[item]} ${n}`)
      .join(' · ');
    buttons.push({
      kind,
      label: recipe.label,
      key: recipe.key,
      costText,
      affordable: canAfford(state, recipe),
      x,
      y,
      w: panelW,
      h: 32,
    });
    y += 38;
  }
  // Cooking needs raw meat and a campfire nearby.
  const nearFire = nearCampfire(state, 150);
  buttons.push({
    kind: 'cook',
    label: '烤肉',
    key: 'K',
    costText: nearFire ? '生肉 1 → 烤肉 1' : '需靠近营火',
    affordable: nearFire && (state.player.inventory.meat || 0) >= 1,
    x,
    y,
    w: panelW,
    h: 32,
  });
  return buttons;
}

function nearCampfire(state, range) {
  for (const s of state.world.structures) {
    if (s.kind === 'campfire' && distance(state.player.x, state.player.y, s.x, s.y) < range) {
      return s;
    }
  }
  return null;
}

function nearShelter(state, range) {
  for (const s of state.world.structures) {
    if (s.kind === 'shelter' && distance(state.player.x, state.player.y, s.x, s.y) < range) {
      return s;
    }
  }
  return null;
}

function formatClock(timeOfDay) {
  const hours = Math.floor((6 + timeOfDay * 24) % 24);
  const minutes = Math.floor((((6 + timeOfDay * 24) % 24) - hours) * 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function weatherLabel(weather) {
  if (weather === 'rain') return '雨';
  if (weather === 'fog') return '雾';
  return '晴';
}

function objectiveText(state) {
  const p = state.player;
  const hasFire = state.world.structures.some((s) => s.kind === 'campfire');
  if (p.hunger < 30) return '饥饿难耐！按 2 吃浆果，按 3 吃烤肉';
  if (isNight(state.time)) {
    return hasFire
      ? '夜里狼群出没，待在营火的光里'
      : '夜里狼群出没，快点起营火（F）！';
  }
  if (!hasFire) return '收集木材和石头，按 F 点起营火';
  if (p.inventory.wood < 4) return '多砍些木材，造木墙和庇护所过夜';
  return '白天收集，夜里守火，别让饥饿见底';
}

function addToast(state, text) {
  state.toasts.push({ text, life: 3.2 });
  if (state.toasts.length > 4) state.toasts.shift();
}

function drawPanel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function drawBar(ctx, x, y, w, h, fraction, color, label, text) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(fraction, 0, 1)), h - 2, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(text, x + w - 8, y + h / 2 + 0.5);
  ctx.textAlign = 'left';
}

function drawHUD(ctx, state) {
  const p = state.player;
  // Top-left: day, clock, weather, vitals.
  drawPanel(ctx, 12, 12, 264, 108);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 17px sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`第 ${state.day} 天`, 24, 36);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(`${formatClock(state.time)}  ·  ${weatherLabel(state.weather)}`, 110, 36);
  drawBar(ctx, 24, 48, 240, 20, p.hp / p.maxHp, PALETTE.health, '生命', `${Math.ceil(p.hp)}`);
  drawBar(ctx, 24, 76, 240, 20, p.hunger / p.maxHunger, PALETTE.hunger, '饥饿', `${Math.ceil(p.hunger)}`);

  // Top-right: objective and night threat count.
  const objective = objectiveText(state);
  ctx.font = '14px sans-serif';
  const objW = ctx.measureText(objective).width + 28;
  drawPanel(ctx, VIEW_W - objW - 12, 12, objW, 34);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(objective, VIEW_W - objW + 2, 35);
  if (isNight(state.time) && state.wolves.some((w) => !w.dead)) {
    const alive = state.wolves.filter((w) => !w.dead).length;
    ctx.fillStyle = '#ff8a7a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`狼群 ${alive} 只在附近`, VIEW_W - 150, 66);
  }

  // Toasts under the top bar.
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  state.toasts.forEach((toast, i) => {
    ctx.globalAlpha = clamp(toast.life, 0, 1);
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(toast.text, VIEW_W / 2, 138 + i * 22);
  });
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';

  // Hotbar.
  for (const slot of layoutHotbar()) {
    const selected = state.player.selectedSlot === HOTBAR_DEFS.indexOf(slot.def);
    ctx.fillStyle = selected ? 'rgba(232, 201, 106, 0.35)' : PALETTE.hudPanel;
    ctx.strokeStyle = selected ? '#e8c96a' : PALETTE.hudBorder;
    ctx.lineWidth = selected ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(slot.x, slot.y, slot.w, slot.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '11px sans-serif';
    ctx.fillText(slot.def.key, slot.x + 6, slot.y + 14);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(slot.def.label, slot.x + slot.w / 2, slot.y + 32);
    if (slot.def.item) {
      const count = state.player.inventory[slot.def.item] || 0;
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = count > 0 ? '#ffffff' : '#8a7f68';
      ctx.fillText(String(count), slot.x + slot.w / 2, slot.y + 48);
    } else {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillText('短斧', slot.x + slot.w / 2, slot.y + 48);
    }
    ctx.textAlign = 'left';
  }

  // Crafting panel (bottom-right).
  const buttons = layoutCraftButtons(state);
  drawPanel(ctx, VIEW_W - 244, VIEW_H - 14 - 5 * 38 - 30, 230, 5 * 38 + 30);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('制作', VIEW_W - 232, VIEW_H - 14 - 5 * 38 - 8);
  for (const b of buttons) {
    ctx.fillStyle = b.affordable ? 'rgba(122, 158, 82, 0.55)' : 'rgba(90, 90, 90, 0.45)';
    ctx.strokeStyle = b.affordable ? '#8ab06a' : '#6a6a6a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b.affordable ? '#ffffff' : '#b0a894';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`${b.label} [${b.key}]`, b.x + 10, b.y + 20);
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(b.costText, b.x + b.w - 10, b.y + 20);
    ctx.textAlign = 'left';
  }

  // Context prompt: what the mouse is over, and placement hint.
  if (state.placing) {
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`点击放置${RECIPES[state.placing].label}，右键取消`, VIEW_W / 2, VIEW_H - 84);
    ctx.textAlign = 'left';
  } else if (state.player.gatherTarget) {
    ctx.fillStyle = '#e8c96a';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('按住鼠标左键采集中…', VIEW_W / 2, VIEW_H - 84);
    ctx.textAlign = 'left';
  }

  // Controls hint, bottom-left.
  ctx.fillStyle = 'rgba(242, 232, 208, 0.75)';
  ctx.font = '12px sans-serif';
  ctx.fillText('WASD 移动 · Shift 疾跑 · 左键采集/攻击 · E 进食 · P 暂停', 14, VIEW_H - 16);
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(8, 14, 10, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2e8d0';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('余烬谷', VIEW_W / 2, 250);
  ctx.font = '28px sans-serif';
  ctx.fillStyle = '#e8c96a';
  ctx.fillText('EMBERFALL VALE', VIEW_W / 2, 292);
  ctx.font = '17px sans-serif';
  ctx.fillStyle = '#d8ccb0';
  ctx.fillText('在昼夜交替的山谷里活下去：采集、制作、点火、抵御狼群。', VIEW_W / 2, 340);
  ctx.fillText('白天收集木材石头浆果，夜里守在营火旁，别让饥饿见底。', VIEW_W / 2, 368);
  // Start button.
  const bx = VIEW_W / 2 - 110;
  const by = 410;
  ctx.fillStyle = '#7a9e52';
  ctx.strokeStyle = '#e8c96a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(bx, by, 220, 56, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('开始生存', VIEW_W / 2, by + 37);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#c9bd9f';
  ctx.fillText('WASD 移动 · 鼠标采集与攻击 · F 营火 · G 木墙 · H 庇护所 · T 火把 · K 烤肉 · E 进食', VIEW_W / 2, 510);
  ctx.fillText('按 1–6 切换物品栏，Shift 疾跑，P 暂停', VIEW_W / 2, 536);
  ctx.textAlign = 'left';
  state.titleButton = { x: bx, y: by, w: 220, h: 56 };
}

function drawDead(ctx, state) {
  ctx.fillStyle = 'rgba(20, 4, 4, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff9a8a';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('你在余烬谷倒下了', VIEW_W / 2, 300);
  ctx.fillStyle = '#f2e8d0';
  ctx.font = '18px sans-serif';
  const s = state.stats;
  ctx.fillText(
    `存活 ${state.day} 天 · 采集 ${s.gathered} 次 · 制作 ${s.crafted} 件 · 击退 ${s.kills} 只狼`,
    VIEW_W / 2,
    350
  );
  ctx.fillText('按 R 重新开始', VIEW_W / 2, 400);
  ctx.textAlign = 'left';
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8, 14, 10, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2e8d0';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('已暂停', VIEW_W / 2, 380);
  ctx.font = '17px sans-serif';
  ctx.fillText('按 P 继续', VIEW_W / 2, 420);
  ctx.textAlign = 'left';
}

// Handle a click in screen coordinates. Returns true when the HUD ate it.
function hudClick(state, sx, sy) {
  if (state.mode === 'title') {
    const b = state.titleButton;
    if (b && sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
      startGame(state);
      return true;
    }
    return false;
  }
  if (state.mode === 'dead') return false;
  // Hotbar slots.
  for (const slot of layoutHotbar()) {
    if (sx >= slot.x && sx <= slot.x + slot.w && sy >= slot.y && sy <= slot.y + slot.h) {
      state.player.selectedSlot = HOTBAR_DEFS.indexOf(slot.def);
      Sfx.uiClick();
      if (slot.def.item === 'berry' || slot.def.item === 'cooked') {
        eatSelected(state);
      }
      return true;
    }
  }
  // Crafting buttons.
  for (const b of layoutCraftButtons(state)) {
    if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
      Sfx.uiClick();
      if (b.kind === 'cook') {
        cookMeat(state);
      } else {
        beginPlacing(state, b.kind);
      }
      return true;
    }
  }
  return false;
}

function eatSelected(state) {
  const p = state.player;
  const slot = HOTBAR_DEFS[p.selectedSlot];
  if (!slot || !slot.item) return;
  if (slot.item === 'berry' && p.inventory.berry > 0) {
    p.inventory.berry -= 1;
    p.hunger = clamp(p.hunger + 12, 0, p.maxHunger);
    Sfx.eat();
    addToast(state, '吃了浆果，饥饿 +12');
  } else if (slot.item === 'cooked' && p.inventory.cooked > 0) {
    p.inventory.cooked -= 1;
    p.hunger = clamp(p.hunger + 40, 0, p.maxHunger);
    p.hp = clamp(p.hp + 6, 0, p.maxHp);
    Sfx.eat();
    addToast(state, '吃了烤肉，饥饿 +40，生命 +6');
  } else {
    Sfx.denied();
    addToast(state, '没有可吃的东西');
  }
}

function cookMeat(state) {
  const p = state.player;
  if (!nearCampfire(state, 150)) {
    Sfx.denied();
    addToast(state, '要靠近营火才能烤肉');
    return;
  }
  if ((p.inventory.meat || 0) < 1) {
    Sfx.denied();
    addToast(state, '没有生肉可烤');
    return;
  }
  p.inventory.meat -= 1;
  p.inventory.cooked += 1;
  Sfx.craft();
  state.stats.crafted += 1;
  addToast(state, '烤好了 1 份烤肉');
}

function beginPlacing(state, kind) {
  if (!canAfford(state, RECIPES[kind])) {
    Sfx.denied();
    const missing = Object.entries(RECIPES[kind])
      .filter(([k]) => k !== 'label' && k !== 'key')
      .filter(([item, n]) => (state.player.inventory[item] || 0) < n)
      .map(([item]) => ITEM_NAMES[item])
      .join('、');
    addToast(state, `材料不足，还缺${missing}`);
    return;
  }
  state.placing = kind;
}
