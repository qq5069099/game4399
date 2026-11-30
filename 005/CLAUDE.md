# CLAUDE.md — 音浪方块 / BEAT CUBE

> 给未来的 Claude（和人类开发者）看的项目说明书。
> 动手改代码前先读「布局分区」「物理与关卡格式」「常见坑」三节，能省掉大部分返工。

---

## 1. 项目速览

| 项 | 值 |
|---|---|
| 游戏名 | 音浪方块（BEAT CUBE） |
| 类型 | 单键节奏跑酷（Geometry Dash-like rhythm runner） |
| 平台 | 4399 小游戏（H5），PC + 移动端横屏 |
| 技术栈 | 原生 HTML5 + Canvas 2D + WebAudio，**零第三方库、零外部素材** |
| 代码量 | `game.js` 约 3610 行，`index.html` 约 540 行（含全部 CSS / DOM） |
| 美术 | 100% Canvas 程序化绘制（方块 / 飞船 / 尖刺 / 方块 / 锯片 / 传送门 / 背景） |
| 音频 | 100% WebAudio 实时合成（6 套和声进行 + **歌曲分段鼓组** + 侧链/压缩 + 音效） |
| 变现 | 4399 激励视频 × 1（标题页「看广告 +40 碎片」，每日 3 次） |
| 玩法循环 | 6 条主线（方块 + 飞船）→ 通关解锁 → 无尽音浪 / 每日节拍 → 碎片皮肤 / 成就 |
| 长期目标 | 18 枚芯片、10 个成就、6 款皮肤、无尽里程碑、每日三档奖励 |
| 存档 | localStorage，key `beat_save_v1` |
| 逻辑分辨率 | 1280 × 720，`transform: scale()` 黑边适配 |

**目标**：单包 < 150KB、首屏 < 1 秒、`file://` 双击可玩、无网络依赖（除 4399 广告 SDK）。

---

## 2. 目录结构

```
005/
├── CLAUDE.md            ← 本文件
├── README.md            ← 面向玩家 / 运营的上线说明
├── index.html           ← 页面骨架 + 全部 CSS + DOM
├── game.js              ← 全部逻辑 / 美术 / 音频 / 广告
├── covers/              ← 4399 投稿素材（单独上传，不进游戏包）
│   ├── cover-512x384.png
│   ├── cover-320x240.png
│   └── icon-200x200.png
├── analysis/            ← 竞品资料库 + backlog（不进游戏包，见 §8）
│   ├── README.md
│   ├── competitors.md
│   ├── backlog.md
│   └── references/
├── tools/
│   ├── cover.html       ← 封面生成器（浏览器打开可下载，也支持无头导出）
│   └── devserver.py     ← 本地开发服务器（静态文件 + POST /save，仅开发用）
└── .claude/
    └── launch.json      ← 本地预览服务器配置（python http.server :8128）
```

**没有构建步骤。** 改完 `index.html` / `game.js` 直接刷新浏览器即可。

---

## 3. 运行与打包

### 本地运行

```bash
cd 005
python -m http.server 8128
# 浏览器打开 http://127.0.0.1:8128/
```

直接双击 `index.html`（`file://`）也能玩：没有 fetch、没有外部图片、没有 ES Module。
（`tools/cover.html` 的 `?save=1` 会用到 fetch，仅开发用，不属于游戏包。）

### 打包上传 4399

**只打包 `index.html` + `game.js`**，zip 根目录必须直接是 `index.html`：

```powershell
# Windows PowerShell（在 005/ 目录下）
Compress-Archive -Path index.html,game.js -DestinationPath ../beat-cube.zip -Force
```

`tools/`、`covers/`、`CLAUDE.md`、`.claude/`、`analysis/`、参考视频 **不要**打进游戏包。
成品未压缩约 164KB、zip 约 45KB（无外部素材）。投稿封面 / 图标在 `covers/` 下，
在 4399 开放平台**单独上传**。

### 封面无头导出（已实测）

```powershell
# 先启动 tools/devserver.py（端口 8134），再执行：
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new `
  --disable-gpu --window-size=900,700 --virtual-time-budget=3000 --dump-dom `
  "http://127.0.0.1:8134/tools/cover.html?w=512&h=384&save=1&name=cover-512x384.png"
# 320x240 / 200x200 同理，改 w / h / name
```

> 不要用 `--screenshot` 截封面：Chrome 无头窗口有最小宽度（500）和窗口边框，
> 直接截图会被裁切；用 canvas.toBlob + POST /save 才能拿到精确尺寸。
> 已用 PNG IHDR 校验过 512×384、320×240、200×200。

---

## 4. 坐标系与布局分区（改 UI 必读）

所有坐标固定 **1280 × 720**，页面用 `fitStage()` 整体缩放做黑边适配。
**不要改用 vw/vh 或响应式断点**，否则 1280 坐标系会失控。

### 垂直分区

| Y 范围 | 用途 | 说明 |
|---|---|---|
| `0 – 72` | 顶部 HUD | 尝试次数 / 最佳 / 进度条 / 芯片 / 暂停 |
| `72 – 600` | **游戏区（arena）** | 天空 / 障碍 / 玩家；**除了关卡横幅和提示，不要放常驻 UI** |
| `600 – 720` | 地面 | 地面亮线、网格、贴地障碍的底边 |
| `132 – 230` | 关卡横幅 | `#levelBanner`，开场 2.4 秒后自动隐藏 |
| `244` | 新手提示 | `#hintBar`，首次跳跃后隐藏；**不要放回底部**，会挡车道 |
| `300` | 玩家固定 x | `PLAYER_X = 300`（屏幕坐标） |
| `96 – 600` | 飞船走廊 | 天花板 `CEIL=96`，地面 `GROUND=600` |

> ⚠️ 修改 HUD 高度 / 车道 / 提示位置后，用 `preview_eval` 看一遍实际截图，
> 不要只靠坐标推算。底部之前放过提示条，会压住尖刺的视觉判断，已改到 244。

### 水平分区

- 玩家屏幕 x 固定 300；世界坐标 `camX = runner.x - 300`。
- 障碍在 `drawWorld` 里**先 `ctx.translate(-camX, 0)`** 再画；不要在 Art 函数里手动减 camX。
- 关卡长度 = `endBeat * pxPerBeat`；`pxPerBeat = 400 * 60 / bpm`。

---

## 5. 架构（`game.js` 单文件 IIFE）

| 章节 | 内容 |
|---|---|
| §0 | 工具（clamp/rand/C/store/glow/$/todayStr） |
| §1 | 数据：皮肤、色板、6 条关卡、成就 |
| §2 | `AudioSys` — WebAudio 音序器 + 音效 |
| §3 | `Ads` — 4399 激励视频（h5api / V2 / custom / demo / none） |
| §4 | `Meta` — 存档 / 碎片 / 成就 / 无尽 / 每日 |
| §5 | `Composer` + `buildLevel()` — 拍点编译成对象 |
| §6 | `makeRunner()` / `stepRunner()` — 方块 + 飞船物理（game 与自动测试共用） |
| §7 | `FX` — 粒子 / 圆环 / 飘字 / 震屏 / 闪白 |
| §8 | `Art` + `Backdrop` — 玩家 / 障碍 / 传送门 / 背景 |
| §9 | DOM 引用 + `G` 状态 |
| §10 | 更新（输入 / 事件 / 检查点 / 无尽生成 / 音乐强度） |
| §11 | 渲染（背景 / 世界 / 菜单场景 / 特效） |
| §12 | UI（标题 / 关卡 / 皮肤 / 成就 / 广告 / HUD / 结算 / 暂停） |
| §13 | 输入（pointer / 键盘 / 失焦暂停） |
| §14 | `fitStage()` + 固定步长主循环 + `boot()` |
| §15 | 调试 API / 自动通关测试 |

### 状态机 `G.state`

```
menu ──开始闯关──▶ playing ──死亡──▶ dead ──0.7s / 点击──▶ playing
  ▲                  │                    │
  │                  ├──通关──▶ result ───┘
  │                  └──ESC──▶ paused ──继续──▶ playing
  └──────────────────── 返回主菜单 / 关卡选择 ────────────┘
```

- `playing` 才推进物理；`dead` 只推进特效 / 震屏 / 倒计时；`paused` / `result` 冻结。
- 主循环固定步长 `1/60`，累加器 `guard < 8` 防雪崩。
- **秒重来**：普通关卡死亡 0.7 秒后自动重开；点击 / R 可立即跳过。
  无尽 / 每日死亡 1.15 秒后进入结算，点击立即查看。这是本作的 QoL 主入口
  （技能 §5.6）：减少重复点击、规则可解释、不消耗资源。
- **长按连跳**：按住空格 / 屏幕自动连续起跳，减少高频点击。
- 练习模式：暂停菜单开启；每 3.6 秒在安全地面生成检查点，死亡从检查点继续。
  练习通关只解锁下一关，**不记录最佳 %、不发碎片、不登记芯片**。

---

## 6. 物理参数与手感（改数值必读）

```js
const SIZE = 44;          // 方块 / 障碍基准格
const LEVEL_SPEED = 400;  // 主线滚动速度 px/s（约 9.1 格/秒）
const GRAV = 2900;
const JUMP_V = 870;       // 跳高 = 870²/(2*2900) ≈ 130.5px（约 2.95 格）
                          // 滞空 = 2*870/2900 ≈ 0.60s；水平距离 ≈ 240px（约 5.45 格）
const ORB_V = 830;        // 空中圆环，重置垂直速度
const PAD_V = 1420;       // 弹板，跳高 ≈ 347px
const SHIP_G = 1400, SHIP_T = 2800, SHIP_MAX = 620;

// 飞船：按住 -2800/s，松开 +1400/s，垂直速度钳制 ±620
// 传送门：进入飞船时把玩家放到走廊中线；出口保持当前高度
// 碰撞：方块若 prevBottom <= top + 12 且正在下落 → 站上去；否则死亡
// 尖刺：命中盒 28×36（视觉 44×44）；锯片：r*0.72
// 飞船：地面 / 天花板可贴边滑动；墙 / 方块碰到即死
```

**为什么是 96px 起跳点？**（自动测试的甜点值，人类可更宽）
- 太晚（<80px）：方块前缘进入尖刺命中盒时还没跳够高度，撞第一根。
- 太早（>118px）：双刺的第二根会在下落段扫到。
- 两格高方块（88px）入口更高，测试机器人提前到 150px 起跳。
- **改 GRAV / JUMP_V / SPEED 后必须重跑 `NeonBeat.testAll()`**，并重新量双刺距离。

---

## 7. 关卡格式（加关卡 / 改谱面）

`LEVELS` 每一项：

```js
{
  id, name, en, bpm, beats, diff,
  pal,          // PALETTES[i]
  music,        // CHORDS[i]
  // 歌曲分段：intro 前奏 / verse 主歌 / build 蓄力 / drop 副歌 / break 间奏 / finale 尾声
  // 音频、谱面密度、视觉、飞船门全部按它对齐
  sections: [[fromBeat, toBeat, 'intro'|'verse'|'build'|'drop'|'break'|'finale'], ...],
  build(o) { ... }                    // 用 Composer 的拍点 DSL
}
```

`buildLevel()` 会做两件同步关键事：

1. 把 `sections` 存进关卡；
2. 把每个障碍组编译成 `accents`（步骤 = `beat*4`）：
   组的第一拍打 `impact/impact2/impact3`，起跳前半拍打 `pre`；
   芯片/圆环/弹板/传送门也各有一个音乐重音。
   音频调度器在**同一个 16 分音符位置**播放这些重音，所以谱面和鼓点是同一张时间表。

`Composer` 的辅助方法（全部按 **拍** 定位，不是秒）。**所有障碍 / 弹板 / 圆环 / 芯片
都会自动 +0.5 拍（`Composer.hz = 0.5`）；飞船门、船体墙、终点不加。**
原因：玩家必须在障碍前约半拍起跳；把强拍留给按键，障碍放到反拍，
玩家每一次跳都踩在鼓/军鼓上，而不是踩在弱拍。

| 方法 | 作用 |
|---|---|
| `o.intro(n)` | 可读性占位（不生成对象） |
| `o.spike(beat)` / `o.spikes(beat, n, gap=0.5)` | 地面尖刺 |
| `o.block(beat, wBlocks=1, hBlocks=1)` | 方块 / 高台（1 格=44px） |
| `o.saw(beat, lift=0)` | 地面锯片 |
| `o.pad(beat)` | 青色弹板 |
| `o.orb(beat, height)` | 空中圆环（height 是距地面高度） |
| `o.coin(beat, height)` | 音浪芯片（每关必须正好 3 个，bit 自动 0/1/2） |
| `o.ship(startBeat, beats, [coinBeats])` | 飞船隧道：入口门 → 1 拍缓冲 → 波浪走廊 → 1 拍缓冲 → 出口门 |
| `o.finish(beat)` | 终点线 |

### 关卡数据（当前版本）

| # | 名称 | BPM | 拍数 | 时长 | 尖刺 | 方块 | 锯片 | 弹板 | 圆环 | 芯片 | 飞船 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 霓虹序曲 | 120 | 112 | 56.0s | 28 | 3 | 2 | 1 | 0 | 3 | — |
| 2 | 低音脉冲 | 124 | 128 | 61.9s | 34 | 4 | 3 | 1 | 2 | 3 | — |
| 3 | 磁带风暴 | 128 | 136 | 63.8s | 38 | 5 | 2 | 1 | 3 | 3 | — |
| 4 | 飞船电台 | 120 | 128 | 64.0s | 19 | 2 | 2 | 1 | 0 | 3 | 24–42、64–84（副歌第一拍进门） |
| 5 | 失真边界 | 132 | 144 | 65.5s | 35 | 4 | 2 | 1 | 3 | 3 | 48–64（副歌第一拍进门） |
| 6 | 全频共振 | 140 | 160 | 68.6s | 35 | 4 | 1 | 1 | 3 | 3 | 28–46、104–120（副歌第一拍进门） |

- 时长全部落在 Geometry Dash 的 **Long（60–119s）** 区间；第 1 关 56s 属于 Medium/Long 边界。
- **3 分钟检查**：6 关单关 56.0–68.6 秒，单关即一局，低于 3 分钟；
  无尽 / 每日是独立模式，不套用主线限时。
- 难度靠密度和机制递进，不靠突然变速；主线固定 400px/s，音乐 BPM 与拍点绑定。
- **飞船门 = 副歌第一拍**（L4 24/64、L5 48、L6 28/104）；这是本作最重要的音画同步点。
- 歌曲分段表见 `analysis/references/data/levels.md`。

### 分段的密度规则

| 段落 | 音乐 | 谱面 |
|---|---|---|
| intro | pad + 轻 kick/hat，低通 2800 | 无或极稀 |
| verse | kick 0/2、snare 1/3、8 分 hat | 中密度 |
| build | 军鼓滚奏 + riser + 低通扫频；最后 2 拍抽 kick | 留白/少量 |
| drop | 四拍底鼓、2/4 军鼓、16 分 hat、bass/lead、crash | 最密 / 飞船 |
| break | 半速、低通 3600 | 喘息 |
| finale | drop 加强 + 收束 crash | 密集后终点 |

### 加一关的步骤

1. 在 `LEVELS` 末尾追加一项（`build` 用上面的 DSL）。
2. 在 `PALETTES` / `CHORDS` 里挑一组，或新增一组。
3. 确保 `o.coin()` 正好 3 次；`o.finish()` 是最后一拍。
4. `NeonBeat.testLevel(新索引)` 看 `ok:true`；再跑 `NeonBeat.testAll()` 防回归。
5. 关卡选择 / 成就「全频通关」的 target 是 6；加关卡后同步改成就与 UI 文案。

---

## 8. 参考数据与版权合规

### 8.1 参考对象（最佳竞品为准）

**最佳竞品是 Geometry Dash 本体，不是 4399 的换皮克隆。**
4399 侧的最佳参考是《节奏大师》《滚动的天空》《跳舞的线》；
《几何冲冲冲》《几何短跑血战》《几何霓虹冲刺》只作为市场证据。

| 对象 | 可公开核对的数据/规则 | 来源 |
|---|---|---|
| **Geometry Dash**（最佳竞品） | 音乐优先；障碍踩鼓点/旋律句；传送门/模式切换放在段落交界；drop 释放；练习模式；极速重开 | [GD Creator School](https://www.gdcreatorschool.com/docs/guides/gameplay-1/making-sync/)、[Ludo Guide](https://www.ludo.guide/guide/geometry-dash/the-ultimate-rhythm-platformer-guide/advanced-level-editor-techniques/syncing-to-music-manual-automatic)、[Play GD](https://playgeometrydash.com/how-to-sync-your-gameplay-to-the-music-like-a-pro/) |
| GD Stereo Madness 案例 | 音乐分段 → 机制递进（方块/平台 vs 飞船休息段）、160 BPM、「音乐代理物」装饰踩点 | [TecnoCampus 论文](https://repositori.tecnocampus.cat/bitstream/handle/20.500.12367/1982/TFG_SalvadorBecerra_Memoria.pdf) |
| GD 关卡长度分级 | Tiny 0–9s / Short 10–29s / Medium 30–59s / Long 60–119s / XL 120s+ | [Level Editor wiki](https://geometrydash.fandom.com/wiki/Level_Editor) |
| GD 1x 速度 | 约 10.38 格/秒（每格 30 单位） | [GD Forum: Speed and Maths](https://gdforum.freeforums.net/thread/55538/easy-speed-maths-numbers-speeds) |
| GD 方块跳跃 | 跳高约 2 格、1x 水平距离约 3.6 格 | [Fandom 讨论](https://geometry-dash.fandom.com/f/p/2846072015683784356) |
| 4399 节奏榜 | 节奏大师（约 1400 万+ 下载）、滚动的天空、跳舞的线等 | [4399 节奏榜](https://a.4399.cn/mobile/tag-id-203-t-hot.html)、[233 音乐小游戏榜](https://www.233leyuan.com/a/14909544859) |
| 4399《几何冲冲冲》 | H5 闯关，单空格，29.85MB，2024-05-14；**市场证据，不是最佳设计** | [4399 页面](https://www.4399.com/flash/240415.htm) |
| 4399《几何短跑血战》 | 节奏跑酷，点击跳跃，关卡选择 | [4399 页面](http://www.4399.com/flash/245381_4.htm) |
| 4399《几何霓虹冲刺》 | 霓虹几何跳跃/飞行，躲障碍 | [4399 H5 页面](http://h.4399.com/zzy/186050.htm) |

> 详细拆解、6 条设计规则与复盘见 `analysis/competitors.md`；
> 10 条同步规则见 `analysis/references/data/sync-rules.md`。

### 8.2 本作的推导值 / 偏差

| 项 | 本作 | 与参考的差异及原因 |
|---|---|---|
| 一格 | 44px | 自定视觉格；GD 30 单位≈30px |
| 速度 | 400px/s ≈ 9.1 格/s | 接近 GD 1x（10.38 格/s），略慢便于手机阅读 |
| 跳高 | ≈130px = 2.95 格 | 高于 GD 的 ~2 格：4399 用户偏休闲，提高容错 |
| 滞空 | 0.60s | GD 约 0.35–0.5s；本作更长，双刺/三刺更好读 |
| 水平跳距 | ≈240px = 5.45 格 | 高于 GD 1x 的 ~3.6 格；为了 44px 格下仍能跨过 3 连刺 |
| 关卡时长 | 56–68.6s | 全部在 Long 区间；适合 4399 一局 1 分钟的节奏 |
| 关卡数 | 6 | 4399 同类多为单关卡/短关；本作做 6 条音轨 + 无尽/每日 |
| 随机性 | 主线零随机 | 保留“死了只怪自己”的公平感；无尽随机、每日按日期固定种子 |
| 歌曲结构 | 每关 6–10 个 section | 对齐 GD 的「音乐优先」；drop 对应飞船门/密集段（详见 §7） |
| 音画起步 | 第一帧才 `startMusic`，0.07s 起步缓冲 | 修复「游戏先跑、音乐后到」的 70ms 偏差 |
| 混音 | 鼓/贝斯为主，pad/arp 低通 + 侧链 | 修复「BGM 抢过游戏节奏」；详见 §9 |

### 8.3 原创 / 未使用

- **玩法**参考了单键节奏跑酷的通用规则（自动前进、点击跳跃、障碍、即时重开），
  这是类型机制，不是受保护表达。
- **没有**使用 Geometry Dash 或任何 4399 竞品的美术、贴图、音频、字体、UI、
  角色名、Logo、商标、关卡原图或提取的关卡数据、代码。
- 所有关卡布局、颜色、名称、音乐和声进行、角色造型均为本作原创。
- 无受保护 IP、无名人肖像、无真实品牌、无文物形象。
- 无任何外部素材文件；封面也是 Canvas 代码绘制。

---

## 9. 音频系统（歌曲分段驱动）

### 9.1 时间表

- `AudioSys` 是**前瞻调度音序器**：每 25ms 排未来 0.16s 的 16 分音符；`_step` 从关卡起点绝对递增。
- 6 套和声进行（`CHORDS`）：Am–F–C–G / Dm–B♭–F–C / Em–C–G–D / Am–Em–F–G / Cm–A♭–E♭–B♭ / Am–F–G–E。
- 每关的 `sections` 决定当前段落的鼓组与音色；`buildLevel` 编译的 `accents` 决定每个障碍的 impact。
- **音频是主时钟**：`AudioSys.beatNow()` 驱动 `G.visBeat`、背景脉冲、sectionTag、drop 闪光；
  物理仍用固定步长（`G.beat`），但视觉不再自己累计拍点。

### 9.2 各段落的鼓组

| 段落 | Kick | Snare | Hat | Bass | 其它 |
|---|---|---|---|---|---|
| intro | 0/2 拍轻踩 | — | 4 分 | 小节头 | pad 低通 2800 |
| verse | 0/2 拍 | 1/3 拍 | 8 分 | 0/6/10 步 | arp 8 分 |
| build | 0/2 拍（最后 2 拍抽掉） | 后半段 8 分→16 分滚奏 | 8 分 | 0/8 步 | riser + 低通扫频 |
| drop | 四拍全踩 | 2/4 拍 | 16 分 | 8 分 | lead hook 0/3/6/10 步 |
| break | 0 拍 | 2 拍 | 4 分 | 小节头 | 低通 3600 |
| finale | 四拍全踩 | 2/4 拍 + 加花 | 16 分 | 8 分 | lead + 收束 crash |

- 段落切换时 `_sectionStart`：drop/finale 打 crash + sub + 低通 15000；build 起 riser + 扫频；
  break/intro 收低通。**飞船门就放在 drop 第一拍**。
- 混音：pad/arp → `padGain` → 低通 → `mus`；鼓/贝斯直达 `mus` → 压缩器 → master。
  Pad 0.016–0.019、arp 0.007–0.017、lead 0.030、bass 0.075、kick 0.30、snare 0.13；
  每次 kick 对 `padGain` 做 0.34→1.0 侧链。Lead 走 0.75 拍延迟回声。
  **鼓是骨架，旋律要能听见，pad/arp 只是氛围**。
- **玩家按键也在音乐里**：障碍/交互都整体后移 0.5 拍（见 §7），所以玩家在障碍前 0.5 拍的
  起跳点正好落在强拍。这个起点有 `pre` 重音（和弦根音的 tom + 高频 click）；
  玩家在**四分音符** ±0.11 拍（120BPM 约 ±55ms）内按下时，`pressJump` 置 `G.jumpSynced`，
  `ev.jump` 播放更亮的双音、金色环 +「踩点」。这是「游戏跟音乐配起来」的输入层。
- **每次越障都在弹旋律**：障碍组的反拍拍点由 `_accent` 在当前和弦里取一个音级，
  用 bell/lead 音色弹出来（impact/impact2/impact3 不同音级与音量）。玩家的障碍顺序
  本身形成一条旋律线，不是只有鼓点。
- **节奏关系**：强拍 = 按键（pre tom + 主 kick/snare），反拍 = 障碍（impact bell）。
  一强一弱的两拍动作，比“障碍和鼓点都在同一拍”更接近音游的按键感。
- 无尽：`setScene('endless')`，45 秒后 intensity 2；每 20 秒 BPM +4（120→160），
  滚动速度同步 `190*bpm/60`，音乐与画面一起加速；不套用主线的 section 表。

### 9.3 起步与重开同步

- `startLevel` 只设 `G.audioPending`；**第一帧真正 update 时才 `startMusic`**，
  然后 `G.startDelay=0.07` 等第一个 16 分音符排上时间轴才开跑。
  这样标签页被挂起时不会出现「音乐先跑了 10 拍、玩家还在起点」。
- 暂停/检查点/重试：把目标 step 放进 `audioPending`，第一帧 `startMusic(step)`；
  `beatNow()` 从 `step/4` 起算，视觉和谱面仍同拍。
- `AudioContext` **必须在用户手势后**初始化（`ensureAudio()`）；不要 boot 时 init。
- 页面隐藏 / 切后台 / 关闭：`visibilitychange` + `pagehide` + `beforeunload` + `freeze`
  统一走 `stopAudioForPage()`：暂停游戏、`stopMusic()`、`ctx.suspend()`；`pageshow` /
  `visibilitychange` 可见时恢复。**菜单音乐也不允许在后台继续响**。
- 所有音效有节流；新增音效在 `AudioSys` 加方法（`_t` 振荡器 / `_n` 噪声），全局搜调用点。

---

## 10. 元系统

### 芯片 / 碎片

- 每关 3 枚芯片（共 18）；首次拾取 +10 碎片，芯片位持久化（`Meta.coins[i]` 的 0–2 位）。
- 首次通关：`30 + 关卡序号*10` 碎片；练习通关不发。
- 技能/标题页广告：+40 碎片，每日 3 次；广告不可用或次数用尽时按钮隐藏。
- 皮肤：6 款，价格 0/60/120/200/320/480；只改外观。
- 成就：10 个，一次性领取；见 `ACHS`。

### 无尽音浪

- 入口标题页；随机种子；每 20 秒 BPM 提升，密度逐渐提高。
- 距离 = `runner.x / 20`（米）；里程碑 300/600/1000/1600/2400 米，碎片 20/30/50/80/120，**永久只发一次**。
- 无尽没有检查点；死亡结算。

### 每日节拍

- 同一天用日期字符串 hash 做种子（`hashStr(todayStr())`），谱面顺序固定。
- 当日最佳 + 三档奖励 400/800/1200 米 → 20/30/50 碎片；每档每天只领一次。
- 本地时区跨天自动重置 `Meta.daily`；历史最佳保留在 `bestDaily` 供成就使用。

---

## 11. 存档

`localStorage` key **`beat_save_v1`**，一个 JSON blob，`store()` 用 try/catch 兜底
（4399 iframe 可能限制 localStorage）。

| 字段 | 用途 |
|---|---|
| `shards` | 声波碎片 |
| `skin` / `owned` | 当前皮肤 / 已解锁 |
| `bestPct[6]` | 各关最佳 %（练习不计） |
| `coins[6]` | 各关芯片位掩码（0–7） |
| `clears[6]` / `practiceClear[6]` | 正常通关 / 练习通关 |
| `attempts` / `jumps` / `deaths` / `closeCalls` / `noDeathClears` | 统计 |
| `bestEndless` / `endlessMs` | 无尽最佳 / 已领里程碑 |
| `daily` / `bestDaily` / `dailyDays` | 当日进度 / 历史每日最佳 |
| `ach` | 已领取成就 |
| `adDay` / `adCount` | 每日广告次数 |
| `tut` / `shipTut` | 新手提示 / 飞船提示 |

---

## 12. 调试 / 自动测试

`window.NeonBeat` 暴露：

```js
NeonBeat.startLevel(0)              // 直接开第 1 关
NeonBeat.startEndless(false)        // 无尽；true = 每日
NeonBeat.G                          // 状态对象
NeonBeat.Meta                       // 存档对象
NeonBeat.testAll()                  // 6 关 120Hz 自动通关模拟，返回 JSON
NeonBeat.testLevel(3)               // 单关模拟
NeonBeat.autoplay(true, 0)          // 让机器人在实时游戏里玩（截图/演示用）
NeonBeat.fastForward(60)            // 快进 60 秒（实时 60Hz，包含特效/UI）
NeonBeat.pose(3, 35, 'ship')        // 静态摆拍：第 4 关飞船段
NeonBeat.warp(20, 'cube')           // 跳拍（调试）
NeonBeat.unlockAll() / addShards(n) // 调试
```

**自动测试结果（本版本）**：

```
6 关全部 ok:true，100%，每关 3/3 芯片；
120Hz 模拟与 60Hz 实时快进都是一次通过；
障碍/弹板/圆环/芯片 +0.5 拍后：6 关全部 ok:true、100%、3/3 芯片；
L1 编译出 47 个 accent（每个障碍组都有），6 关 section 表完整；
飞船门 24/64/48/28/104 全部落在 drop 第一拍；
音频第一帧才 startMusic，startDelay=0.07，视觉用 AudioSys.beatNow()；
实机 L4 build 段：gameBeat 20.10 vs audioBeat 20.12（差 0.02 拍）；
pagehide 测试：音乐 timer=false、AudioContext=suspended。
```

修改以下内容后必须重跑 `testAll()`：
- `GRAV / JUMP_V / LEVEL_SPEED / SIZE`
- `Composer` 的 `spike / block / saw / ship` 尺寸
- `stepRunner` 的碰撞容差
- 任何关卡的 `build()` / `sections` / 飞船门位置
- `buildLevel` 的 accent 编译规则（障碍组、pre、芯片/传送门）

---

## 13. 常见坑（血泪教训）

1. **世界坐标必须平移**。障碍对象是 `runner.x` 世界坐标；`drawWorld` 里必须
   `ctx.save(); ctx.translate(-camX,0); ... ctx.restore()`。第一版忘了平移，
   碰撞正常但画面上看不到前面的障碍——**所有视觉验证都要看实际截图**。
2. **自动测试的起跳点**：96px 是双刺的甜点；两格高方块要 150px。改物理后重跑。
3. **两格高方块**在 96px 起跳时只有约 4px 余量，容易被判定撞侧面；
   机器人已按高度分流，人类玩家应提前跳。设计新关时优先用 1 格高方块。
4. **练习模式不能写记录**：`die()` / `completeLevel()` 里所有 `bestPct` / 芯片 / 通关奖励
   都必须 `!G.practice` 保护；否则练习通关会显示 100% 假成绩。
5. **提示条不要放底部**：会压住地面车道；现在固定在 `top:244px`。
6. **`#rotTip` 必须在 `#stage` 外面**：stage 被 `scale()` 后，里面的 16px 字会缩成 5px。
7. **暂停 / 结算要冻结世界动画**：`Art.saw / coin / portal / finish` 用 `G.runTime`，
   不要用 `performance.now()`；`render()` 里 `animT = isMenu ? t : G.runTime`。
8. **`AudioContext` 不能在 boot 时创建**，必须等用户手势（`ensureAudio()`）。
9. **别用 `shadowBlur`**；游戏内统一 `glow()` 预渲染贴图（封面生成器是离线的，可以用）。
10. **移动端统一 `pointerdown`**，不要混 `mousedown`，否则双触发。
11. **4399 内嵌隐藏「返回合集」**：`initBackLink()` 检查域名和 iframe。
12. **广告只能用户主动点**；不可用 / 次数用尽必须隐藏按钮，不能点了没反应。
13. **每日种子**：`hashStr(todayStr())`；不要用 `Math.random()` 做每日，否则每天不一样。
14. **全频通关成就的 target 是 6**：加关卡要同步改 `ACHS` 的 target、关卡选择文案、结果页。
15. **飞船门是整列传送门**：入口门后留 1 拍缓冲再开始墙；出口门前留 1 拍缓冲，
    否则切回方块时会卡进墙里。
16. **测试要先清存档**：`localStorage.removeItem('beat_save_v1')` 再验证首局引导 / 锁定关卡。
17. **飞船门必须 = drop 第一拍**（L4 24/64、L5 48、L6 28/104）。移动船门就要同步改
    `sections` 的 drop 起点，否则「方块→飞船」不在爆点上，视频里最重要的感觉就丢了。
18. **音频先于玩家起步是 bug**：`startLevel` 不要直接 `startMusic`；用 `audioPending` +
    `startDelay`，第一帧才排音频、等第一个 16 分音符再开跑。否则差 0.14 拍。
19. **不要让 pad/arp 盖过鼓**：pad 0.013–0.014、arp 0.006–0.014；kick 0.30、snare 0.13。
    一旦把 pad 拉回 0.04+，又会变成「背景音乐抢游戏节奏」。
20. **`_step` 是绝对 16 分音符，不要 `% 256`**：section/accents 都按绝对 step 查表；
    加了取模会让副歌/尾声错位。
21. **`accents` 是编译产物**：不要手写或手改步骤；改障碍后由 `buildLevel` 重新编译，
    否则鼓点和障碍会对不上。
22. **关页面还在响**：菜单音乐也必须受 `visibilitychange/pagehide/beforeunload` 控制；
    `ensureMenuMusic()` 里要判 `document.hidden`。用户反馈过一次「网页关了音乐还在」，
    原因是后台预览标签的菜单音乐仍在跑。
23. **玩家按键的踩点窗口**是 ±0.11 拍（四分音符网格）。改 BPM / 判定时同步改
    `pressJump()` 的 `dist` 阈值；否则「踩点」反馈会变得很难触发或到处都是。
24. **`Composer.hz = 0.5` 是踩点感的核心**：障碍/弹板/圆环/芯片整体后移半拍，
    强拍留给按键；飞船门/船墙/终点不后移。改关卡时不要手动再加/减 0.5，
    否则又回到“按键踩弱拍”。`testAll` 的 3/3 芯片是这项改动的回归门槛。

---

## 14. 后续可做

- [ ] 更多曲风 / 关卡（7–10 关），第 6 关之后的无尽曲线更细
- [ ] 音频 offset 校准（蓝牙耳机/4399 iframe 延迟）：设置项 + 视觉预判
- [ ] 把无尽模式也改成 song section 驱动（当前是 verse/drop 两档）
- [ ] 排行榜接入 4399 开放平台数据接口（无尽 / 每日）
- [ ] 关卡编辑器式「自制谱面」分享（纯本地 JSON 导入导出）
- [ ] 每日挑战的固定 3 次生命 / 排行榜
- [ ] 方块拖尾 / 粒子皮肤（不影响数值）
- [ ] 移动端竖屏适配（当前强制横屏提示）

---

## 15. 素材 / 授权

- 本作 **没有任何外部素材文件**：美术、音频、封面全部由代码实时生成。
- 参考的玩法规则与公开数值已列在 §8，未复制任何竞品的表达。
- 4399 广告 SDK 由平台注入；非 4399 域名自动降级为本地演示模式，不产生网络请求。
