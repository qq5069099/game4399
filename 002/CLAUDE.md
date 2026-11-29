# CLAUDE.md — 冲天小火箭 / Rocket Leap

> 纵向跳跃跑酷。改代码前先读「坐标与布局」「数值手感」和「常见坑」。

---

## 1. 项目速览

| 项 | 值 |
|---|---|
| 游戏名 | 冲天小火箭（Rocket Leap） |
| 类型 | 纵向跳跃跑酷（Doodle Jump 式） |
| 平台 | 4399 小游戏（H5），PC + 移动端横屏 |
| 技术栈 | 原生 HTML5 + Canvas 2D + WebAudio，**零第三方库** |
| 文件 | `index.html`（骨架 + 全部 CSS + DOM）、`game.js`（全部逻辑） |
| 美术 | 100% Canvas 程序化绘制（无图片资源） |
| 音频 | 100% WebAudio 实时合成 |
| 变现 | 4399 激励视频（失败复活） |
| 元系统 | 星尘货币 + 机库 6 种涂装（纯外观） |

---

## 2. 目录结构

```
002/
├── CLAUDE.md            ← 本文件
├── index.html           ← 页面骨架 + 全部 CSS + DOM（HUD / 摇杆 / 弹窗）
├── game.js              ← 全部游戏逻辑
├── covers/              ← 投稿封面（已导出）
└── tools/cover.html     ← 封面生成器（开发用，不进游戏包）
```

`index.html` 只引用 `<script src="game.js">`，**所有 UI 元素 id 都在 HTML 里**，
`game.js` 靠 `$('id')` 取用。改 UI 结构必须同步改 `DOM` 对象。

---

## 3. 坐标系与布局

- 逻辑分辨率固定 **1280×720**，`#stage` 用 `transform: scale()` 等比缩放（`fit()`）。
- **世界坐标 y 向下为正**，玩家向上飞时 y 变负，高度 = `(0 - player.y) / 12` 米。
- `G.camY` 是相机：屏幕坐标 = `世界坐标 - camY`。相机只跟着玩家**向上**移动，
  所以掉下去时画面不动、玩家往下出屏幕即判定死亡。
- DOM 层：顶部 `#hud`（0–94）、左下 `#padL/#padR`、右下 `#dashBtn`、
  中上 `#tipBar`（top 168）。**游戏区 94–600 不要放常驻 UI**。

---

## 4. 架构（game.js 单文件 IIFE）

| 章节 | 内容 |
|---|---|
| §0 | 工具函数 + `glow()` 发光贴图缓存 |
| §1 | 数据：`SKINS`、物理常量（`PX_PER_M/GRAV/MOVE_SPEED/JUMP_V`） |
| §2 | `AudioSys` — WebAudio 合成器（前瞻调度音序器 C-G-Am-F） |
| §3 | `Ads` — 4399 激励视频兼容层（h5api / V2 / custom / demo / none） |
| §4 | `Meta` — 存档：最高高度、星尘、涂装所有权 |
| §5 | `FX` — 粒子 / 光环 / 飘字 / 震屏 |
| §6 | `G` — 全局状态 |
| §7 | 世界生成 `spawnPlatform / ensureGeneration` |
| §8 | `update()` — 物理、碰撞、拾取、相机、死亡 |
| §9 | `render()` — 天空 / 云 / 雷暴 / 拾取物 / 火箭 |
| §10 | HUD 与弹窗（标题 / 结算 / 机库 / 玩法 / 暂停） |
| §11 | 流程：`startRun / doRevive / pause / toMenu` |
| §12 | 输入：键盘、屏幕左右摇杆、冲刺按钮 |
| §13 | 主循环（固定步长 1/60，累加器 + `guard<8`） |
| §14 | 绑定与启动 |

### 状态机

```
menu ──开始──▶ play ──ESC/暂停键──▶ pause ──▶ play
                 │
                 ├── 掉出屏幕 / 护盾耗尽被击中 ──▶ dead ──看广告复活──▶ play
                 └── 结算页 ──▶ menu
```

---

## 5. 数值手感（重要，改这里就能调难度）

```js
PX_PER_M   = 12     // 12 像素 = 1 米
GRAV       = 2600
MOVE_SPEED = 640    // 水平速度
JUMP_V     = 1250   // 普通云弹跳速度 → 跳跃高度 = v²/2g ≈ 300px
SUPER_V    = 1720   // 弹力云（黄色）≈ 569px
MAX_FALL   = 1900
```

- **平台间距**：`lerp(196, 128, diff) * rand(0.9,1.12)`，`diff = clamp(高度米/420, 0, 1)`。
  间距必须小于普通弹跳高度（300px），否则会出现跳不上去的死局。
- **平台宽度**：`lerp(178, 104, diff)`，随高度变窄。
- **平台类型**：普通 / `move`（35m 后，左右巡逻）/ `crumble`（70m 后，踩上去会碎）/ `super`（弹力云）。
- **雷暴云**：22m 后出现，`0.16 + diff*0.14` 概率，左右巡逻。撞击扣 1 盾。

> 改 `JUMP_V / GRAV` 后，**必须重新核对平台间距上限**，否则新手会卡死。

---

## 6. 玩法系统

### 能量与冲刺
收集晶片 +12 能量，撞碎雷暴 +8。满 100 后按空格 / 点右下按钮：
`dashT = 0.82s` 内 `vy = -1750` 且无敌，可撞碎雷暴。**冲刺期间不消耗能量**（起手清零）。

### 护盾
初始 3 点。被雷暴击中 -1 并进入 1.5s 无敌；**护盾为 0 时再被击中直接结束**。
绿色护盾补给可回满。

### 星尘 / 机库
结算：`floor(高度/5) + 晶片数*2`。机库 6 种涂装（0/80/200/400/700/1200），
**只改外观不改数值**，避免变成付费变强。

### 广告
只有失败结算页的「看广告复活」一个入口（每局 1 次）。效果：护盾回满、清空附近雷暴、
给一个保底平台、2.2s 无敌。SDK 不可用 / 次数用尽时按钮隐藏（合规）。

---

## 7. 存档

`localStorage`，前缀 `rocket_`，全部走 `store()`（try/catch 兜底）：

| key | 用途 |
|---|---|
| `rocket_best` | 最高高度（米） |
| `rocket_dust` | 星尘余额 |
| `rocket_skin` | 当前涂装 id |
| `rocket_owned` | 已解锁涂装对象 |

---

## 8. 调试

```js
RocketLeap.state          // menu | play | pause | dead
RocketLeap.heightM        // 当前高度（米）
RocketLeap.shieldsLeft    // 剩余护盾
RocketLeap.energy = 100   // 直接满能量
RocketLeap.player.y = RocketLeap.camY + 1200   // 强制坠落，测结算
RocketMeta.dust = 9999    // 调试机库
```

无头回归（绕过 rAF 节流）：

```js
const G = RocketLeap; let n = 0;
while (G.state === 'play' && n++ < 60*30) G.update(1/60);
```

---

## 9. 发布

```powershell
# 在 002/ 目录下
Compress-Archive -Path index.html,game.js -DestinationPath ../rocket-leap.zip -Force
```

- 分类：**动作 / 跑酷**；标签：跑酷、跳跃、休闲、单机
- 封面：`covers/` 下三张（512×384 / 320×240 / 200×200）
- 4399 后台仍需**人工开通激励视频权限**，否则复活按钮不会出现

---

## 10. 常见坑

1. **`#modal` 的 radial-gradient 在部分渲染环境不合成** —— 现在用的是**纯色**
   `rgba(4,10,28,.88)`。别改回渐变，否则标题页会糊成一片。
2. **平台间距 > 跳跃高度 = 死局**。改物理参数后务必用上面的一行回归跑一遍。
3. **`G.shields` 是「护盾补给」数组，`G.shieldsLeft` 才是护盾数量** —— 别混用。
4. **相机只向上跟**。写成双向跟随会让"掉下去"永远不触发死亡。
5. **`ctx.save()/restore()` 必须成对**，尤其是 `globalCompositeOperation` 和 `globalAlpha`。
6. **别用 `shadowBlur`**，用 `glow()` 预渲染贴图。
7. **触控统一 `pointerdown`**；摇杆要处理 `pointerleave/pointercancel`，否则松手会卡住方向。
8. **`AudioContext` 必须在用户手势后初始化**（已在 `startBtn` / `pointerdown` 里做了）。
9. **结算弹窗打开时 `state='dead'`**，主循环不再 update，画面冻结是正常的。
10. **复活后要补一个保底平台**，否则可能直接掉下去二次死亡。
