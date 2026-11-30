# CLAUDE.md — 星核防线 / Neon Core

> 给未来的 Claude（和人类开发者）看的项目说明书。
> 动手改代码前请完整读一遍「布局分区」和「常见坑」两节，能省掉 90% 的返工。

---

## 1. 项目速览

| 项 | 值 |
|---|---|
| 游戏名 | 星核防线（Neon Core） |
| 类型 | 科幻肉鸽塔防（Roguelike Tower Defense） |
| 平台 | 4399 小游戏（H5），PC + 移动端横屏 |
| 技术栈 | 原生 HTML5 + Canvas 2D + WebAudio，**零第三方库、零外部素材** |
| 代码量 | `game.js` 约 3600 行，`index.html` 约 640 行（含全部 CSS 与 UI 结构） |
| 美术 | 怪物 = Kenney CC0 贴图（`assets/enemies.png`，带走路动画）；塔/星核/特效 = Canvas 代码绘制 |
| 音频 | 100% 由 WebAudio 实时合成（`AudioSys`），BGM 是程序化音序器 |
| 变现 | 4399 激励视频广告（2 个入口：金币 / 复活） |
| 玩法循环 | 5 波主线（单局 3 分钟限时）→ 通关抉择 → 无尽模式；局外碎片强化永久成长 |

**设计目标**：总包体控制在 ~300KB、首屏 < 1 秒、无网络依赖（除 4399 广告 SDK）、可反复游玩。

---

## 2. 目录结构

仓库根目录是一个**多游戏合集门户**（GitHub Pages 线上地址
<https://qq5069099.github.io/game4399/>）：`/index.html` 读取其中的 `GAMES` 数组渲染游戏卡片，
每款游戏一个子目录，**统一用三位编号**（`001/`、`002/`、`003/`…），避免字典序把 `10` 排到 `2` 前面。
**新增游戏只需**：建下一个三位编号目录 → 在根 `index.html` 的
`GAMES` 里追加一条 → 把封面放到 `N/covers/`。

```
repo/
├── index.html          合集门户（GAMES 数组，加游戏只改这里）
├── neon-core.zip       4399 投稿包（只含 001/ 的游戏文件，约 133KB）
└── 001/
├── CLAUDE.md            ← 本文件
├── README.md            ← 面向玩家/运营的上线说明
├── index.html           ← 页面骨架 + 全部 CSS + DOM 结构（HUD / 建造栏 / 弹窗）
├── game.js              ← 全部游戏逻辑、美术、音频、广告接入
├── assets/              ← 怪物图集（Kenney CC0）+ 授权原文
├── analysis/            ← 竞品资料库 / 差距 / 优化 backlog（写代码前先读）
│   ├── README.md
│   ├── competitors.md
│   ├── backlog.md
│   └── references/      ← 竞品游戏入口 / 公开代码 / 数据表（不进游戏包）
├── tools/
│   └── cover.html       ← 封面图生成器（浏览器打开，一键导出 4399 素材 PNG）
└── .claude/
    └── launch.json      ← 本地预览服务器配置（python http.server :8123）
```

**没有构建步骤。** 改完 `index.html` / `game.js` 直接刷新浏览器即可。

---

## 3. 运行与打包

### 本地运行

必须用 HTTP 服务器打开（直接 `file://` 也能跑，但用服务器更贴近真实环境）：

```bash
cd 001
python -m http.server 8123
# 浏览器打开 http://127.0.0.1:8123/
```

### 打包上传 4399

**只打包 `index.html` + `game.js` 两个文件**，zip 内不要多套一层文件夹
（解压后应直接看到 `index.html`）。`tools/` 是开发用的封面生成器，**不要**打进游戏包。

```bash
# Windows PowerShell（在 001/ 目录下）
Compress-Archive -Path index.html,game.js -DestinationPath ../neon-core.zip -Force
```

成品包约 133KB（含 `assets/enemies.png`）。仓库根目录已有的 `neon-core.zip` 就是这个产物。
投稿素材（封面/图标）在 `001/covers/` 下，是**单独上传**的，不进游戏包。

---

## 4. 坐标系与布局分区（改 UI 必读）

游戏内**所有坐标固定为 1280 × 720**，页面用 `transform: scale()` 整体缩放做黑边适配
（`fitStage()`，见 `game.js` §14）。**不要改用 vw/vh 或响应式断点**，会让坐标系统失控。

### 垂直分区（关键）

| Y 范围 | 用途 | 说明 |
|---|---|---|
| `0 – 74` | 顶部 HUD | 星核血条 / 金币 / 波次 / 敌人 / 音量 / 倍速 / 暂停 / 音效 / 帮助 |
| `80 – 592` | **战场（arena）** | 路径、塔位、敌人、特效。**任何新 UI 都不得长期遮挡此区域** |
| `592 – 612` | 过渡带 | 战场底边与底栏之间的空隙 |
| `612 – 712` | 底部 UI | **常驻**建造栏（`#buildbar`，x 224–1264，右侧带「一键上阵」按钮）+ 下一波按钮（x 16–212） |
| `578 – 614` | 广告位 | `#adBtn`（x 16–212），叠在战场左下角，仅在建造阶段显示 |

> ⚠️ **建造栏永远不隐藏**（用户明确要求）。选中塔时改用浮动面板 `#upPanel`
> （宽 472，跟随塔定位，会自动上下翻转并做边界钳制，见 `positionTowerPanel()`），
> 绝对不要把建造栏再做成滑入滑出。

### 水平分区

- 路径横向范围：`xL = 200`，`xR = 1080`
- 星核位置：`xL - 52` 或 `xR + 52`（取决于方向），y = 最后一条车道
- 塔位列：`x ∈ [262, 1024]`，步长 108，奇偶行错开 54

### 四车道

`yLanes = [165, 277, 389, 501]`（生成时每行 ±6 随机抖动）。
塔位行：`[103, 221, 333, 445, 565]`（即上下各外扩 64、三条车道间隙）。

> ⚠️ **改布局时先算清楚**：底部塔位行 `y = 565`，半径 21，下沿 `586`，必须小于建造栏顶边 `612`。
> 改车道/塔位参数后请用控制台核对，不要靠肉眼。

---

## 5. 架构

### 5.1 模块划分（`game.js` 单文件 IIFE）

| 章节 | 内容 |
|---|---|
| §0 | 工具函数（`clamp/rand/lerp/dist/C()/fmt()`）、`glow()` 发光贴图缓存 |
| §1 | **数据表**：`TOWERS` / `ENEMIES` / `WAVES` / `CARDS` |
| §2 | `AudioSys` — WebAudio 合成器 + 音效 |
| §3.5 | `Ads` — 4399 激励视频（两代 SDK 兼容） |
| §3 | `FX` — 粒子 / 光环 / 电弧 / 飘字 / 震屏 |
| §4 | 地图生成 `buildMap()`、路径采样 `samplePath()` |
| §5 | `Art` — 塔 / 敌人 / 星核的程序化绘制 |
| §6 | 实体类：`Enemy` / `Bullet` / `Tower` |
| §7–8 | DOM 引用、`G` 游戏状态对象 |
| §9 | 战斗逻辑（`hitEnemy` / `killEnemy` / 波次 / `update`） |
| §10 | 渲染 `render()` |
| §11 | HUD / 建造栏 / 三选一 / 结算 |
| §12–16 | 流程、输入、缩放、主循环、启动 |

### 5.2 状态机 `G.mode`

```
menu ──开始──▶ build ──空格/按钮──▶ wave ──清完──▶ build
                 │                    │              │
                 │                    └──血=0──▶ over ──复活──▶ wave/build
                 └─────────每 2 波────▶ card ──选卡──▶ build
ESC: build/wave ──▶ paused ──▶ 回到原状态

wave ──清完第 5 波──▶ clear（通关抉择）
   ├──「进入无尽模式」→ build（endless = true，波次上限变 ∞）
   └──「结束本局」    → over（走 victory 结算）

build / wave ──3 分钟倒计时归零──▶ over（gameOver('timeout')，不提供复活）
```

- `G.update(dt)` 只在 `build` / `wave` 下推进。
- 主循环对 `wave` 状态按 `G.speed`（1/2/3 倍）重复调用 `update`，dt 恒为 `1/60`
  （见 `loop()` 中的固定步长累加器，`guard < 12` 防止卡顿雪崩）。
- `over` / `paused` / `clear` 时**冻结 `G.time`**，背景动画停止 —— 这是特意做的，避免结算页晃眼。
- **无事可做就自动推进**：建造阶段每帧调用 `checkAutoWave()`，只要满足下面任一条件就开始
  1.2 秒倒计时并自动 `startWave()`：
  ① **塔位已经全满**（`!hasEmptySpot()`，让玩家干等没有意义）；
  ② **钱不够建塔也不够升级**（`!canAffordAnything()`）。
  倒计时用 `performance.now()` 墙钟计，掉帧/后台节流也不会变慢。
  按钮和空格键**始终可用**，玩家可以随时提前开波（用户要求两者并存）。

### 5.3 关键公式

```js
// 敌人血量成长
hpMul      = Math.pow(1.15, Math.min(wave, WAVES.length) - 1)
             * Math.pow(1.085, Math.max(0, wave - WAVES.length))
// 伤害结算（先扣护盾，再扣血；护甲按穿透比例减免）
dmg        = Math.max(1, amount - armor * (1 - pierce))
// 暴击
if (Math.random() < mods.crit) dmg *= 3
// 塔等级成长
dmg   = base.dmg  * Math.pow(1.62, level - 1) * (1 + mods.dmg)
rate  = base.rate * (1 + mods.rate)
range = base.range * (1 + 0.12 * (level - 1)) * (1 + mods.range)
// 升级费用 / 出售
upgradeCost = round(cost * 0.80 * level * (1 - mods.cost))
sellValue   = round(invested * 0.70)
// 经济
kill 收益 = round(reward * (1 + mods.gold))
清波奖励 = round((36 + wave * 11) * (1 + mods.gold)) + mods.waveGold
提前召唤奖励 = round((8 + wave * 2) * (1 + mods.gold))   // 仅手动点按钮 / 空格；自动开波没有
完美防守奖励 = round((20 + wave * 4) * (1 + mods.gold))   // 本波星核没有掉血
```

### 5.4 胜利条件与 3 分钟限时

`waveCleared()` 中 `if (wave >= maxWave) showClearPanel()`。
`G.maxWave = WAVES.length`（= 5）。**改波数只需要改 `WAVES` 数组长度**，其余自动跟随。

`G.runLeft` 初始 180 秒，只在 `build` / `wave` 状态递减；归零调用 `gameOver('timeout')`，
结算标题「时间耗尽」，且不提供广告复活。新手引导、暂停、选卡、菜单都不扣时。
HUD 的 `#timeBox` 显示剩余时间，最后 30 秒变红。

---

---

## 5.5 元系统（v1.1 新增）

### 无尽模式

- `getWaveGroups(w)`：`w <= 5` 直接返回 `WAVES[w-1]`，否则按公式生成。
  无尽波包含 5 组（蜂群/爬行体/装甲兵/护盾者/自爆虫），每 2 波加一个 Boss。
- `hpMultiplier(w)`：前 5 波 `1.15^(w-1)`，之后每波再 ×`1.085`，
  避免短局结束后无尽血量瞬间失控。
- 第 5 波清完**不直接结算**，而是进入 `clear` 态让玩家选择进无尽或结束（`showClearPanel()`）。
- 无尽中 HUD 显示 `波次 N / ∞`（`DOM.waveMax`），并隐藏 3 分钟倒计时。
- 实测基准：自动铺塔约 130–160 秒清完 5 波（剩余 ~20–50 秒）；无尽从第 6 波按公式生成。

### 局外成长（星核碎片）

| 项 | 位置 | 说明 |
|---|---|---|
| 货币 | `Meta.shards` | localStorage `neoncore_shards` |
| 等级 | `Meta.lv` | localStorage `neoncore_metaLv`，5 条线各 0–5 级 |
| 获取 | `Meta.rewardFor(wave, kills)` | `8 + wave*3 + kills*0.35`，一局结束只发一次（`grantShards()` 有幂等保护） |
| 消耗 | `Meta.costOf(id)` | `round(base * (lv+1) * 0.8)` |
| 应用 | `Meta.applyTo(G)` | 在 `newRun()` 里、`mods = resetMods()` **之后**调用 |

五条强化线：开局金币 / 星核上限 / 全塔伤害 / 全塔攻速 / 建造费用。
商店 UI 由 `renderShop()` 用 `META_UPGRADES` 动态生成，入口是标题页的「强化核心」。

> 想加一条强化线：往 `META_UPGRADES` 加一项（含 `eff(v)` 显示格式化），
> 再在 `Meta.applyTo()` 里落实对应效果即可，UI 自动生成。

### 新手引导

`Tutorial`（只在首次游玩出现，靠 `neoncore_tut` 标记）：沿路径 12% / 29% / 46% 处各挑一个
塔位（避开 `y < 190 || y > 470`，防止提示出屏），分 6 步引导「点塔位 → 选塔种」，
**建 3 座塔**——只建 1 座是挡不住第一波的（这是实测过的劝退点）。
走完 3 座塔后 1.5 秒自动开第一波；第一波清完后补一节课，教升级 / 出售 / 目标优先。
整套引导由通用浮层 `Coach` 承载，可随时跳过；标题页「重看引导」会清
`neoncore_tut` / `neoncore_tutUp` 与 `neoncore_hint_*`，下次开局重看。
三选一、强化核心、广告、一键上阵、无尽、复活等一次性提示由 `hintOnce()` 触发。

### 卡牌扩充

新增 4 张：`超载核心`（伤害+40%/攻速-15%）、`连锁爆炸`（击杀爆炸，走 `mods.boom`）、
`回收协议`（`mods.refund` 出售全额返还）、`贪婪之眼`（金币+45%/上限-8）。
`mods.boom` 的连锁深度上限是 3（`depth < 3`），防止大规模递归。

---

## 6. 调参指引

所有数值集中在 `game.js` §1，**不要散落到逻辑里**。

### 加一种新塔

1. 在 `TOWERS` 加一项（含 `dmg/rate/range/cost/color/kind`）。
2. 在 `Art.tower()` 加对应的 `if (type === 'xxx')` 分支画炮塔。
3. 在 `Tower.fire()` 加对应的 `kind` 分支（或复用 `bullet/missile/frost/chain/rail`）。
4. 建造栏会自动多一张卡（`TOWER_IDS` 自动包含），但缩略图尺寸固定 44×44，
   注意塔的绘制比例（`thumb()` 里 `scale 0.92`）。

### 加一种新敌人

1. 在 `ENEMIES` 加一项（`hp/speed/reward/armor/r/color/shape`）。
2. **走贴图**：在 `MonsterArt.FRAMES` 加图集矩形，在 `MonsterArt.SPEC` 里指明用哪几帧、fps、缩放、yOff。
   长条形素材（如 Boss 熔岩蛇）加 `rotate: true` 让它沿路径方向旋转。
3. **走程序化兜底**（或没有合适素材时）：在 `Art.enemy()` 里按 `type` 加绘制分支。
4. 在 `WAVES` 里编排出场。

### 一键上阵规则（`autoDeploy()`）

- **位置**：建造栏最右侧 `#autoDeployBtn`，与 5 张塔卡同一行，不遮挡战场。
- **塔种顺序**：`AUTO_DEPLOY_PLAN` 轮换（脉冲 → 冰霜 → 脉冲 → 电弧 → 脉冲 → 导弹 →
  脉冲 → 磁轨 → 冰霜 → 电弧），保证单体 / 减速 / 连锁 / 范围都有。
- **选位**：每个空位先算「路径覆盖分」（沿路径每 18px 采样，半径 165 内的采样点数），
  再减去「150px 内已有塔数量 × 5」，优先覆盖高、不扎堆的位置。
- **花钱**：从当前计划位开始找第一个买得起的塔种；买不起就顺延；金币低于最便宜塔或空位用尽即停。
- **开波**：建造阶段点击成功后**立即 `G.startWave(true)`**（自动开波，不拿手动提前召唤奖励）；
  波次进行中只建塔、不开新波。这样玩家点完不用再点一次「开始下一波」。
- **兜底**：建造阶段建不起新塔、但场上已有塔时，按钮小字变成「无金币 · 直接开波」，
  点击直接开波；场上没有塔时仍禁用，避免空手开波。
- **限制**：新手引导未完成时禁用；`menu / paused / card / over` 不可用；手动建造完全保留。
- **状态**：按钮小字显示「空位 N / 金币不足 / 塔位已满 / 先完成引导」。改塔价或 `TOWER_IDS` 后，
  这段逻辑自动跟随。

### 目标优先级（`Tower.targetMode`）

- 四档：`first` 最前（默认，推进最远）/ `last` 最后 / `strong` 当前血量+护盾最高 /
  `close` 离塔最近。
- 选中塔的浮动面板里有「目标优先：最前 · 点击切换」一行；每次点击循环一档，只改该塔。
- 索敌仍在 `Tower.update()` 里完成；新增模式只改比较函数，不要改 `fire()` 弹道。

### 下一波预览与无伤波次

- `nextWaveHint()` 用短名合并下一波：`下 蜂18 爬6`；`syncWaveSub()` / `checkAutoWave()` 共用。
- 无伤：`startWave()` 记录 `G.waveHpStart`；`waveCleared()` 时若 `hp >= waveHpStart`，
  发「完美防守」金币并累加 `G.perfectWaves`；结算页第 2 格显示完美波数。
- 广告复活 / 纳米修复回血不会把已掉血的波次算成无伤，因为判定基于本波开始时的 HP。

### 加一张肉鸽卡

1. 在 `CARDS` 加一项，`apply(g)` 里改 `g.mods.*` 或调用 `g.addGold/healNow`。
2. 在 `cardIcon(id)` 加一个 SVG 图标分支。
3. 一次性卡（用完不再出现）要把 id 加进 `chooseCard()` 里的 `takenUnique` 白名单。

> `mods` 的字段含义见 `resetMods()`：`dmg/rate/gold/slow/slowDur/range/crit/splash/cost/pierce/regen/waveGold/stasis`。

---

## 7. 美术系统

### 怪物贴图（外部素材，CC0）

- `assets/enemies.png`：Kenney **"More Enemies and Animations"**，1024×512 图集。
- 授权：CC0（可商用、署名非必需），原文见 `assets/LICENSE-kenney.txt`。
- 图集坐标来自随包的 `enemies.xml`（Starling 格式），已内联到 `MonsterArt.FRAMES`。
- `MonsterArt.SPEC` 定义每种敌人用哪几帧、播放速度、缩放、y 偏移、是否随路径旋转：

| 敌人 | 素材帧 | 说明 |
|---|---|---|
| crawler | `spider_walk1/2` | 蜘蛛，2 帧走路 |
| swarm | `bee_fly` / `bee` | 蜜蜂，24fps 高速振翅 |
| brute | `snail` / `snail_walk` | 蜗牛（壳=护甲），慢速蠕动 |
| warden | `ghost` / `ghost_normal` | 幽灵，悬浮 |
| bomber | `ladyBug_walk` / `ladyBug_fly` | 瓢虫 |
| boss | `snakeLava` / `snakeLava_ani` | 熔岩蛇，`rotate: true` 沿路径方向旋转 |

- **不染色**：保留素材原色，主题色只通过背后的光环（`glow(col)`）和血条表达。
- **朝向**：图集原画朝左；`MonsterArt.draw()` 只在向右移动（`cos(angle) > 0.01`）时水平翻转。
  改这句会把蜘蛛 / 蜜蜂的左右朝向整体弄反，改完必须看一眼。
- 加载失败时 `MonsterArt.ready` 保持 false，`Art.enemy` 自动回退到下面的程序化绘制。
- 想换素材：把新图集放进 `assets/`，改 `MonsterArt.FRAMES` 的矩形和 `SPEC` 即可。

### 程序化绘制（塔 / 星核 / 特效 / 兜底怪物）

- **全部矢量绘制**。核心是 `Art.tower() / Art.enemy() / Art.core()`。
- 发光不用 `shadowBlur`（性能差 10 倍以上），而是预渲染径向渐变贴图：
  `glow('#2ef2ff')` → 返回 128×128 的离屏 canvas，之后 `drawImage` 缩放使用，结果有缓存。
- `ctx.roundRect` 在 §7 有 polyfill（老浏览器兜底）。
- 颜色统一走 `C(hex, alpha)` 拼 `rgba()`，避免手写字符串。
- 加新装饰时优先用 `globalCompositeOperation = 'lighter'` 做叠加发光，
  用完记得恢复 `'source-over'` 并把 `globalAlpha` 置回 1。

---

## 8. 音频系统

`AudioSys` 是一个**前瞻调度的音序器**（lookahead scheduler）：

- 每 25ms 检查一次，把未来 0.16s 内的音符排进 `AudioContext` 时间轴。
- 112 BPM，16 分音符步进，64 步循环（4 小节）。
- 和弦进行：`Am – F – C – G`（见 `_chords`）。
- 声部：Pad（三角波铺底）/ Bass（锯齿+低通）/ Arp（方波+延迟）/ Kick / Snare / Hat。
- `AudioSys.setIntensity(n)`：`0` 建造（只有 pad+bass）、`1` 战斗、`2` Boss（更密的鼓）。
- 所有音效都有节流（`_throttle`），避免高射速时音频爆炸。

**浏览器自动播放限制**：`AudioContext` 必须在用户手势后创建/恢复。
现在是在 `startGame()` 和 `unlockAudio()` 里做的，**不要在没有用户交互时调用 `init()`**。

新增音效：在 `AudioSys` 里加方法，内部用 `_t({...})`（振荡器）或 `_n({...})`（噪声），
高频音效记得加 `_throttle`。

---

## 9. 4399 激励视频广告（变现核心）

### 9.1 现状

`Ads` 模块（`game.js` §3.5）自动识别运行环境，支持三代来源：

| `Ads.sdk` | 来源 | 说明 |
|---|---|---|
| `h5api` | 4399 原创平台 h5mini-2.0 | 动态加载 `h.api.4399.com/h5mini-2.0/h5api-interface.php` |
| `v2` | 4399 开放平台 V2 SDK | 扫描 `window.sdkInstance` 等全局对象 |
| `custom` | 外部注入 `window.NeonAds.play(cb)` | 给接入方自定义的钩子 |
| `demo` | 非 4399 域名 | **本地演示**，1.5 秒后视为看完并发奖 |
| `none` | 4399 域名但 SDK 加载失败 | 所有广告入口自动隐藏 |

### 9.2 两个广告位

| 位置 | 奖励 | 限制 | 代码 |
|---|---|---|---|
| 建造阶段左下 `#adBtn` | +200 金币 | 每局 3 次 | `DOM.adBtn` 的 click 处理器 |
| 失败结算页 `#reviveBtn` | 星核恢复 50% 并继续当前波 | 每局 1 次 | `DOM.reviveBtn` 的 click 处理器 |

### 9.3 旧版 API（h5api）

```js
window.h5api.canPlayAd(function (data) {
  // data.canPlayAd: boolean, data.remain: 今日剩余次数
});
window.h5api.playAd(function (obj) {
  // obj.code: 10000 = 开始播放，10001 = 播放结束（此时发奖），10010 = 异常
});
```
> 广告按日计次（实测约 10 次/天）。**次数用尽必须隐藏入口**，不能直接发奖 —— 这是审核红线。

### 9.4 新版 API（开放平台 V2）

```js
const ad = sdkInstance.createRewardedVideoAd({
  adPlatform: '4399',
  adPosition: 'neoncore_reward',
  onComplete: r => { if (r.data.isCompleted) grantReward(); },  // 只有这里发奖
  onError: e => {},
  onClose: r => {}
});
ad.load(res => { if (res.code === 0) ad.show({}, r2 => {}); });
```
- `createRewardedVideoAd` 在低版本基础库上返回 `undefined`，必须判空（已处理）。
- 实例是**全局单例**，`Ads._ad` 缓存复用，不要每次重建。

### 9.5 上线前置条件（人工操作，代码无法代替）

1. 在 **4399 开放平台 open.4399.cn** 创建游戏、填素材、传包、提审。
2. **联系 4399 商务/运营开通「激励视频广告」权限** —— 未开通时接口一律返回不可用。
3. 开通后先用测试包验证：进入游戏 → 看广告按钮 → 触发一次完整播放 → 确认奖励到账。

### 9.6 合规注意

- 不得在游戏内出现 QQ 群、邮箱、外链、二维码。
- 广告必须是**用户主动点击**触发，不得自动弹出、不得诱导误触。
- 广告失败/次数用尽时入口要隐藏，不能「点了没反应」。

---

## 10. 存档

使用 `localStorage`，key 前缀 `neoncore_`，封装在 `store(k, v)` 里（`try/catch` 兜底，隐私模式下不崩）。

| key | 用途 |
|---|---|
| `neoncore_bestWave` | 历史最高波次 |
| `neoncore_bestKill` | 历史累计击杀（单局最高） |
| `neoncore_shards` / `neoncore_metaLv` | 星核碎片 / 永久强化等级 |
| `neoncore_tut` | 新手引导是否已看过 |

> 4399 的 iframe 有时会限制 localStorage，所有读写都必须容错 —— 现在已如此，别改成裸调用。

---

## 11. 调试

游戏状态对象暴露在 `window.NeonCore`：

```js
NeonCore.gold = 99999          // 改金币
NeonCore.hp = 9999             // 改血量
NeonCore.wave = 19; NeonCore.startWave()   // 直接跳到最后一波
NeonCore.mods.dmg = 5          // 全局伤害 ×6
NeonCore.enemies.length        // 当前敌人数
NeonCore.mode                  // 当前状态机
```

**无头回归测试**（在控制台跑，用固定步进绕过 rAF 节流）：

```js
const G = NeonCore; let n = 0;
while (G.mode === 'wave' && n++ < 60*60*3) G.update(1/60);
```

改完数值后建议至少跑一遍：w1 → w5（Boss）→ w10 → w20（胜利），确认无异常。

---

## 12. 发布流程（4399）

1. `tools/cover.html` 打开 → 分别下载 512×384 封面、320×240 小封面、200×200 图标。
2. 打包 zip（见 §3），**确保 zip 根目录直接是 `index.html`**。
3. 登录 open.4399.cn → 创建游戏 → 分类选 **策略/塔防** → 上传 zip 与素材。
4. 申请开通激励视频广告权限。
5. 提交审核（重点：首屏速度、无外部链接、无诱导广告、新手引导）。
6. 审核通过后关注后台的「启动数 / 时长 / 广告填充」数据。

---

## 13. 常见坑（血泪教训）

1. **不要在战场区域加常驻 UI**。建造栏曾经做在 `bottom:-190px` + 全宽，结果遮住了最下面一条车道和整排塔位 —— 现在已重排，别退回去。
2. **`G.time` 的冻结是有意的**。结算/暂停时如果让背景继续动，用户会觉得晃眼（已被反馈过）。
3. **`AudioSys` 的方法名拼写**。曾经漏了 `setIntensity` 导致开局直接抛异常中断 `startWave`，表现是「敌人不刷、波次不结束」。新增音频方法后务必全局搜一遍调用点。
4. **`this.xxx is not a function`**。`G` 上的方法必须用 `G.foo = function(){}` 赋值；普通的 `function foo(){}` 是 IIFE 内的局部函数，`this.foo()` 调不到。`victory()` / `gameOver()` 就是局部函数，**必须直接调用，不能写 `this.victory()`**。
5. **`ctx.save()` / `restore()` 要成对**，尤其是 `globalCompositeOperation` 和 `globalAlpha`，忘记恢复会让整屏发白。
6. **塔位与路径的距离过滤**（`distToPath < 54` 丢弃）—— 新增地图时如果不做过滤，塔会盖在路径上。
7. **别用 `shadowBlur`**，改用 `glow()` 贴图。手机上 `shadowBlur` 会让帧率直接腰斩。
8. **移动端**：所有交互走 `pointerdown`（已如此），不要混用 `mousedown`，否则会双触发。
9. **游戏页的「返回合集」链接**只在非 4399 域名且非 iframe 时显示（`initBackLink`）。
   4399 审核禁止游戏内出现外部链接，动这段要小心。
10. **建造栏是常驻的**（用户明确要求过「不要隐藏」）。选中塔只能用浮动面板 `#upPanel`，
   不要再给 `#buildbar` 加 `show/hide` 逻辑。
11. **自动开波不能替代手动按钮**。用户要求两者并存：钱花完自动来，按钮和空格随时可点。
12. **建造交互必须支持两种顺序**（用户明确要求，不要写死）：
    先点塔位→再点塔种，或先点塔种（`G.armedType` 待放置）→再点塔位。
    点空白处取消待放置；点已有塔只弹升级面板、不误建。快捷键 1–5 也走同一套 `tryBuild()`。
13. **一键上阵 = 建塔 + 建造阶段立即开波**。`autoDeploy()` 成功后若 `G.mode === 'build'`，
    直接 `G.startWave(true)`（自动开波，不拿手动召唤奖励）；波次进行中只建塔、不开新波。
    新手引导期间必须禁用，否则会打乱引导点位；按钮不可用时要在小字里说明原因。
14. **怪物朝向**：图集原画朝左；`ctx.scale(Math.cos(angle) > 0.01 ? -1 : 1, 1)` 是正确写法。
    写成 `>= 0 ? 1 : -1` 会让蜘蛛 / 蜜蜂整体反向（已被用户反馈过）。

---

## 14. 后续可做

- [x] 无尽模式（5 波主线之后按公式无限生成）
- [x] 局外成长：星核碎片 + 5 条永久强化线
- [x] 资源花完自动开波（保留手动按钮）
- [x] 新手引导
- [x] 怪物造型重做（每种独立生物/机械体 + 肢体动画）
- [ ] 三选一卡池按流派分组（减速流 / 暴击流 / 经济流），提高构筑深度
- [ ] 更多地图模板（当前只有蛇形一种，靠左右镜像 + 抖动变化）
- [ ] 移动端竖屏适配版（当前强制横屏提示）
- [ ] 排行榜接入 4399 开放平台数据接口
