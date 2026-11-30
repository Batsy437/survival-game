[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/Batsy437/survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/Batsy437/survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

# 余烬谷 · Emberfall Vale

一款 2D 俯视角生存游戏：在昼夜交替的山谷里活下去。白天采集木材、石头、浆果和纤维，点起营火、造起木墙和庇护所；夜里狼群出没，只能待在火光里；饥饿一直在下降，吃东西才能活下去。雨天和晨雾会改变山谷的光线和能见度。

## 玩法

- **移动**：WASD / 方向键，Shift 疾跑（饿得更快）
- **采集**：靠近树、岩石、浆果丛或草丛，按住鼠标左键
- **攻击**：点击靠近的狼或野兔，挥动短斧
- **制作**：F 营火（木材 5 · 石头 3）、G 木墙（木材 4）、H 庇护所（木材 8 · 纤维 4）、T 火把（木材 2 · 纤维 1），点击地面放置
- **烤肉**：靠近营火按 K，把生肉烤成熟肉
- **进食**：按 2 吃浆果（+12 饥饿）、按 3 吃烤肉（+40 饥饿、+6 生命），或按 E 吃当前选中的食物
- **物品栏**：按 1–6 切换；P 暂停，M 静音，R 在死亡后重开

## 生存要点

- 营火的光能把狼挡在外面，庇护所附近回血更快、饿得更慢
- 狼会在夜里从山谷边缘出现，天亮退去；被墙挡住的狼会啃墙
- 浆果丛和草丛会慢慢重新长出来；野兔可以抓来当肉吃
- 饥饿见底时会持续掉血，记得按时进食

## 截图

`screenshots/` 里的 4 张图都是游戏自己渲染的实拍，用 `?shot=` 参数摆拍：

1. `1-day-gather.jpg` — 白天采集（封面）
2. `2-night-wolves.jpg` — 夜里狼群围着营火
3. `3-building.jpg` — 建造庇护所与木墙
4. `4-dusk-craft.jpg` — 黄昏雾中打开制作面板

## 运行

```sh
node serve.ts   # 打开 http://localhost:8080
```

游戏是纯静态文件（`game/`），离线可玩，零网络请求；音效全部由 WebAudio 合成，没有音频文件。

## 结构

- `game/src/config.js` — 数值与配方
- `game/src/random.js` — 种子随机数与噪声
- `game/src/world.js` — 地形生成与空间查询
- `game/src/entities.js` — 玩家、狼、野兔的移动与 AI
- `game/src/input.js` — 键盘与鼠标
- `game/src/audio.js` — WebAudio 合成音效
- `game/src/render.js` — 画面、昼夜光照与天气
- `game/src/ui.js` — HUD、制作面板与各类界面
- `game/src/main.js` — 游戏状态、主循环与规则
- `main.ts` — 参赛程序：把 `game/` 与 `screenshots/` 复制到输出目录并写 `dossier.json`
