# CLAUDE.md — 冲天小火箭 / Rocket Leap

> 给未来的 Claude（和人类开发者）看的项目说明书。
> 动手改代码前先读「布局分区」「玩法数值」「常见坑」三节。

---

## 1. 项目速览

| 项 | 值 |
|---|---|
| 游戏名 | 冲天小火箭（Rocket Leap） |
| 类型 | 纵向跳跃跑酷（踩云向上 / 单局 3 分钟） |
| 平台 | 4399 小游戏（H5），PC + 移动端横屏 |
| 技术栈 | 原生 HTML5 + Canvas 2D + WebAudio，**零第三方库、零外部素材** |
| 代码量 | `game.js` 约 2070 行，`index.html` 约 570 行（含全部 CSS 与 DOM） |
| 美术 | 100% Canvas 程序化绘制（火箭 / 云台 / 雷暴云 / 晶片 / 星空） |
| 音频 | 100% WebAudio 实时合成（BGM 音序器 + 音效） |
| 变现 | 4399 激励视频 × 1（失败后复活，每局一次） |
| 玩法循环 | 单局 3 分钟爬高 → 死亡 / 时间到结算 → 星尘 → 机库解锁火箭涂装 → 再来一局 |
| 长期目标 | 完美落点连击 + 每 250m 里程碑 + 9 个成就 + 星尘涂装 |
| 存档 | localStorage，key 前缀 `rocket_` |
| 逻辑分辨率 | 1280 × 720，`transform: scale()` 黑边适配 |

**目标**：单包 < 100KB、首屏 < 1 秒、`file://` 双击可玩、无网络依赖（除 4399 广告 SDK）。

---

## 2. 目录结构

```
002/
├── CLAUDE.md            ← 本文件
├── index.html           ← 页面骨架 + 全部 CSS + DOM
├── game.js              ← 全部游戏逻辑 / 美术 / 音频 / 广告
├── covers/              ← 4399 投稿素材（单独上传，不进游戏包）
│   ├── cover-512x384.png
│   ├── cover-320x240.png
│   └── icon-200x200.png
├── analysis/            ← 竞品资料库 / 差距 / 优化 backlog（写代码前先读）
│   ├── README.md
│   ├── competitors.md
│   ├── backlog.md
│   └── references/      ← 竞品入口 / MIT 参考代码 / 数据表（不进游戏包）
├── tools/
│   ├── cover.html       ← 封面生成器（浏览器打开，可单独下载或一键导出）
│   └── devserver.py     ← 本地开发服务器（静态文件 + POST /save，仅开发用）
└── .claude/
    └── launch.json      ← 本地预览服务器配置（python http.server :8124）
```

**没有构建步骤。** 改完 `index.html` / `game.js` 直接刷新浏览器即可。

> 竞品数据与优化项以 `analysis/backlog.md` 为准；`analysis/references/` 只用于研究，
> 不进入游戏包。改数值前先看该目录的「参考 / 推导 / 偏差」。

---

## 3. 运行与打包

### 本地运行

```bash
cd 002
python -m http.server 8124
# 浏览器打开 http://127.0.0.1:8124/
```

直接双击 `index.html`（`file://`）也能玩：游戏没有 fetch、没有外部图片、没有 ES Module。

### 打包上传 4399

**只打包 `index.html` + `game.js`**，zip 根目录必须直接是 `index.html`：

```powershell
# Windows PowerShell（在 002/ 目录下）
Compress-Archive -Path index.html,game.js -DestinationPath ../rocket-leap.zip -Force
```

`tools/`、`covers/`、`CLAUDE.md`、`.claude/` **不要**打进游戏包。
投稿封面 / 图标在 `covers/` 下，在 4399 开放平台**单独上传**。

---

## 4. 坐标系与布局分区

所有坐标固定 **1280 × 720**，页面用 `fit()` 整体缩放做黑边适配（`game.js` §14）。
**不要改用 vw/vh 或响应式断点**，否则坐标系统会失控。

### 垂直分区

| Y 范围 | 用途 | 说明 |
|---|---|---|
| `0 – 94` | 顶部 HUD | 高度 / 最佳 / 护盾 / 星尘 / 暂停 / 音效 |
| `94 – 720` | **游戏区（全屏）** | 云台、雷暴云、晶片、火箭、特效 |
| `168` 附近 | 提示条 | `#tipBar`，引导 / 事件提示，短暂出现 |
| `底边 24` | 左右方向键 | `#padL` / `#padR`，136×116，半透明 |
| `右下 22` | 冲刺按钮 | `#dashBtn`，128×128 圆形，外圈是能量环 |

> 游戏区是全屏的，HUD / 按键都贴在边缘，且默认半透明。
> **不要**在画面中央加常驻 UI —— 玩家要看清落点。
> 移动端要求横屏；竖屏时 `#rotTip` 会覆盖提示「请横屏游玩」（CSS `max-aspect-ratio: 3/4`）。

### 水平分区

- 玩家活动范围：`x ∈ [26, 1254]`，到达边界会反弹并衰减速度。
- 云台生成范围：`x ∈ [40 + w/2, 1280 - 40 - w/2]`。
- **横向可达性**：新云台相对上一座云台的 `baseX` 最多偏移 **±400px**
  （一次弹跳滞空约 0.8s，横移上限 ~640×0.8 ≈ 510px，400 留了余量）。
  改速度 / 重力 / 平台间距后，必须重新核对这个值，否则会出现「系统生成了够不到的云台」。

---

## 5. 架构（`game.js` 单文件 IIFE）

| 章节 | 内容 |
|---|---|
| §0 | 工具函数：`clamp/lerp/rand/pick/dist2/C()/store()`、**预渲染发光贴图 `glow()`** |
| §1 | 数据表：`SKINS`（6 款涂装）、物理常量 `PX_PER_M/GRAV/MOVE_SPEED/JUMP_V/SUPER_V/MAX_FALL` |
| §2 | `AudioSys` — WebAudio BGM 音序器 + 音效 |
| §3 | `Ads` — 4399 激励视频（h5api / V2 / custom / demo / none） |
| §4 | `Meta` — 存档：最高、星尘、涂装、静音、新手引导标记 |
| §5 | `FX` — 粒子 / 光环 / 飘字 |
| §6 | `G` — 游戏状态对象 |
| §7 | 世界生成：`difficultyAt / spawnPlatform / resetWorld / ensureGeneration` |
| §8 | 更新：输入 / 冲刺 / 重力 / 碰撞 / 风暴 / 拾取 / 相机 / 高度 / 死亡 |
| §9 | 渲染：天空、云台、雷暴云、晶片、护盾、火箭、粒子、标题页装饰场景 |
| §10 | DOM 引用、HUD、弹窗、机库、结算 |
| §11 | 流程：`startRun / doRevive / pauseGame / resumeGame / toMenu` |
| §12 | 输入：键盘 / 指针 / 虚拟按键 |
| §13 | 固定步长主循环 |
| §14 | 绑定 & 启动 |

### 5.1 状态机 `G.state`

```
menu ──开始──▶ play ──ESC/暂停按钮──▶ pause ──继续──▶ play
                 │
                 ├──掉出画面 / 护盾耗尽 / 3 分钟到──▶ dead ──再来一局──▶ play
                                           └──返回主菜单──▶ menu
```

- 主循环只在 `play` 下推进物理；`menu` 推进装饰场景动画；`dead` 继续消散粒子与震屏。
- `pause` 时**完全冻结**（不更新物理、粒子、震屏），并停止 BGM；恢复时重启。
- `dead` 后 `showResult()` 延迟 700ms 弹出结算，让死亡爆炸先演完。
- `showModal(which)` 负责切换标题 / 结算 / 机库 / 玩法 / 暂停，并切换 `body.in-game`
  （HUD、左右键、冲刺键的显隐由 CSS `.in-game ...` 控制）。

### 5.2 关键数值

```js
PX_PER_M   = 12          // 12 像素 = 1 米
GRAV       = 2600
JUMP_V     = 1250        // 普通云台弹跳初速
SUPER_V    = 1720        // 弹力云
MOVE_SPEED = 640
MAX_FALL   = 1900
能量        = 每枚晶片 +12，满 100（约 9 枚）；冲刺撞雷暴 +8
冲刺        = 0.82 秒，vy = -1750，期间无敌且可撞碎雷暴云
推进器      = 2% 生成；拾取后 2.0 秒内 vy = -1300（不无敌，仍会被雷暴击中）
穿屏        = 左右移出屏幕 26px 后从另一侧出现，并获得 0.2 秒无敌缓冲
吸附        = 晶片 92px / 护盾 100px 内会被拉向角色，再进入正常拾取半径
护盾        = 初始 3 点；绿盾补给回满；护盾为 0 时再被雷暴击中即死亡
完美落点    = 落点距云台中心 < max(16, 宽度×20%) → +2 能量、连击 +1、弹跳音升高
连击奖励    = 每 5 次连续完美 → +10 能量、+3 星尘
高度里程碑  = 每 250 米 → +10 能量、+5 星尘
结算星尘    = floor(高度 / 5) + 晶片×2 + 破云×2 + bonusDust（含里程碑/连击奖励）
成就奖励    = 一次性，直接加进 Meta.dust，不重复发放
涂装价格    = 0 / 80 / 200 / 400 / 700 / 1200（只改外观，不影响数值）
```

### 5.3 高度与相机

```js
heightM = floor((0 - player.y) / 12)     // 起点 y=0，向上为负
camY 初始 = -560
if (playerScreenY < 300 && player.vy < 0) camY = lerp(camY, player.y - 300, 0.22)
```

相机**只向上跟随**，不会回落；掉出画面（`player.y - camY > 800`）即死亡。
`G.sky = clamp(heightM / 900, 0, 1)` 控制天色：低空深蓝 → 高空墨蓝 → 宇宙黑。

### 5.4 世界生成

```js
difficulty = clamp(heightM / 420, 0, 1)
垂直间距   = lerp(196, 128, difficulty) * rand(0.9, 1.12)
云台宽度   = lerp(178, 104, difficulty) * rand(0.92, 1.08)
横向位置   = clamp(上一座云台.baseX + rand(-400, 400), 40 + w/2, 1240 - w/2)
```

云台类型（按 roll）：

| 类型 | 条件 | 行为 |
|---|---|---|
| `normal` | 默认 | 普通弹跳 |
| `super` | `r > 0.94` | 弹力云，`SUPER_V`，金色 |
| `move` | 高度 > 35 且 `r < 0.16` | 左右巡逻，紫色 |
| `crumble` | 高度 > 70 且 `r < 0.30` | 踩一次后碎裂（只弹一次） |
| `timed` | 高度 > 120 且 `0.30 ≤ r < 0.38` | 踩一次后 1.2 秒消失，粉色闪烁；二次落上不重置计时 |

生成物：
- 晶片：每座云台 **30%**，`+12` 能量；92px 内会被吸向角色。
- 护盾补给：护盾未满时 **5.5%**，回满 3 点；100px 内会被吸向角色。
- 推进器：**2%**，拾取后 2 秒上升，不无敌。
- 雷暴云：高度 > 22m 后，`16% + difficulty × 14%`，在云台上方 70–120px 处巡逻。

回收：`camY + 900` 以下的云台 / 晶片 / 护盾 / 雷暴全部移除；`ensureGeneration` 每帧补到
`camY - 500` 以上，`guard < 30` 防死循环。

### 5.5 胜利条件

本作没有「通关」——单局最多 3 分钟，死亡或时间到即结算；最高高度写入 `rocket_best`。
`G.runLeft` 从 180 秒开始，只在 `play` 状态递减；归零调用 `die('time')`，结算标题「时间到」，
且不提供广告复活。暂停、机库、玩法等弹窗不计时；HUD 的 `#timeBox` 显示剩余时间。

### 5.6 v1.1 内容层（长期目标）

| 系统 | 实现 | 说明 |
|---|---|---|
| 完美落点 | `land()` 里的 `perfect` 判定 | 中心落点 +2 能量，连击 +1；HUD 在连击 ≥2 时显示「完美 N」 |
| 连击奖励 | 每 5 连击 | +10 能量、+3 bonusDust；撞雷暴 / 非完美落点会断连 |
| 高度里程碑 | 每 250m `while` 触发 | +10 能量、+5 bonusDust、toast + 金色光环 + 音效 |
| 区域提示 | `ZONES` + `G.zoneBanner` | 0/300/700/1200/1800/2600m 显示「第 N 层 · 名称」，画布顶部淡入淡出 |
| 实时纪录 | `G.recordCelebrated` | 高度首次超过 `Meta.best` 时即时 toast + 音效（结算仍显示新纪录） |
| 音乐强度 | `AudioSys.intensity = 2` | 500m 之后启用更密的鼓组（音序器已有 I>=2 层） |
| 成就 | `ACHIEVEMENTS`（9 个） | 单局/累计目标，奖励一次性写入 `Meta.ach` + `Meta.dust`；标题「成就」面板展示进度 |
| 结算统计 | `G.gemsGot / G.stormsSmashed / G.bonusDust` | 破云不再混进「收集晶片」；成就奖励在结算副标题单独显示 |
| 夜空背景 | `cloudSprite()` + 月亮 + 极光 | 预渲染云朵贴图做视差；k>0.22 月亮、k>0.52 极光 |

成就列表与目标：

| id | 名称 | 目标 | 奖励 |
|---|---|---|---|
| `first` | 初次起飞 | 完成 1 局 | 20 |
| `h300` | 云端漫步 | 单局 300m | 50 |
| `h800` | 星夜旅人 | 单局 800m | 120 |
| `h1500` | 冲出宇宙 | 单局 1500m | 300 |
| `gems30` | 晶片猎人 | 单局 30 晶片 | 80 |
| `storms10` | 破云者 | 单局撞碎 10 雷暴 | 80 |
| `perfect10` | 完美主义 | 单局 10 次完美落点 | 60 |
| `skins3` | 机库收藏家 | 解锁 3 款涂装 | 100 |
| `runs10` | 坚持不懈 | 累计完成 10 局 | 60 |

> 新成就：在 `ACHIEVEMENTS` 加 `{id,name,icon,desc,target,reward,stat,unit}`，
> `evaluateAchievements()` 会自动检测；`stat` 从 `achStats()` 取字段。
> 新增单局统计时，要在 `startRun()` 重置、在 `die()` 计入星尘、在成就 `stat` 里暴露。

---

## 6. 调参指引

所有数值集中在 `game.js` §1 与 §8，**不要散落到渲染代码里**。

### 加一款涂装

1. 在 `SKINS` 加一项：`{ id, name, price, body, body2, flame, fin }`。
2. 机库会自动多一张卡（`renderHangar()` 遍历 `SKINS`）。
3. 游戏内火箭与机库预览都会自动使用新颜色，无需改绘制代码。

### 加一种云台

1. 在 `spawnPlatform()` 的类型判断里分配新 `type`。
2. 在 `land()` 里加对应的弹跳 / 碎裂逻辑。
3. 在 `drawPlatform()` 里加绘制分支（颜色 / 装饰）。
4. 如果改变弹跳高度，记得重新核对横向可达 ±400 与垂直间距。

### 加一种危险物 / 拾取物

危险物参考 `G.storms`：生成在 `spawnPlatform()`，更新在 `update()`，绘制在 `drawStorm()`。
拾取物参考 `G.gems` / `G.shields`：生成、碰撞、绘制三处都要加。

### 改初始难度

- 开局太挤：减小 `GRAV` 或增大 `JUMP_V`，或把 `difficultyAt` 的分母 420 调大。
- 高分太容易：把 `difficultyAt` 的分母调小，或把 `MAX_FALL` / 平台宽度上限压低。

> 任何物理参数改动后，必须实测：开局 → 连续 20 次弹跳不出现「无解平台」→ 冲刺穿越 →
> 故意撞雷暴 → 死亡结算 → 复活 → 返回菜单。

---

## 7. 美术系统

- **全部矢量绘制**，核心函数：`drawRocket / drawPlatform / drawStorm / drawGem / drawShieldPickup`。
- 发光不用 `shadowBlur`（手机帧率腰斩），而是预渲染径向渐变贴图：
  `glow('#ffd166')` 返回 128×128 离屏 canvas，之后 `drawImage` 缩放使用，带缓存。
- `ctx.roundRect` 在 §9 有 **polyfill**（老浏览器兜底），不要删。
- 颜色统一走 `C(hex, alpha)` 拼 `rgba()`。
- 画布按 `DPR = min(2, devicePixelRatio)` 放大，`render()` 每帧 `setTransform(DPR,...)`。
- 绘制顺序：天空 → 尾迹 → 云台 → 护盾 → 晶片 → 雷暴 → 火箭 → 粒子 → 白闪。
- 标题页有独立的装饰场景 `drawMenuScene()`（边缘云台 + 晶片 + 悬停火箭），
  它**不读取游戏世界**，只依赖 `G.camY` / `G.menuT`，所以菜单背景始终干净。

### 加装饰的注意事项

- 用 `globalCompositeOperation = 'lighter'` 做叠加发光，用完必须恢复 `'source-over'` 并把
  `globalAlpha` 置回 1。
- `ctx.save()/restore()` 必须成对。
- 不要在每帧循环里 `createRadialGradient` 太多次（当前天空 / 云台已有少量渐变，可接受）。
- 手机帧率参考：主循环 60fps，粒子上限约 100，云台可见 5–10 座。

---

## 8. 音频系统

`AudioSys` 是**前瞻调度的音序器**：

- 每 25ms 检查一次，把未来 0.16s 内的音符排进 `AudioContext` 时间轴。
- 120 BPM，16 分音符步进，64 步循环（4 小节）。
- 和弦进行：`C – G – Am – F`（见 `_playStep` 里的 `chords`）。
- 声部：Pad（三角波铺底）/ Bass（锯齿+低通）/ Arp（方波）/ Kick / Snare / Hat。
- `AudioSys.intensity = 1` 时鼓组启用；`0` 只有 pad+bass（本作目前只在开局设为 1）。
- 音效全部带节流（`_th`），避免高射速 / 高频碰撞时音频爆炸。

**浏览器自动播放限制**：`AudioContext` 必须在用户手势后创建 / 恢复。
现在在 `startRun()`、键盘 / 指针事件、首屏按钮里调用 `AudioSys.init()`；**不要**在无交互时初始化。

新增音效：在 `AudioSys` 加方法，内部用 `_t({...})`（振荡器）或 `_n({...})`（噪声），
高频音效加 `_th`。新增方法后**全局搜调用点**，确认方法名没写错（001 曾因漏方法导致开局异常）。

---

## 9. 4399 激励视频广告

`Ads` 模块（§3）自动识别运行环境：

| `Ads.sdk` | 来源 | 说明 |
|---|---|---|
| `h5api` | 4399 原创平台 h5mini-2.0 | 动态加载 `h.api.4399.com/h5mini-2.0/h5api-interface.php` |
| `v2` | 4399 开放平台 V2 | 扫描 `window.sdkInstance` 等全局对象 |
| `custom` | 外部注入 `window.NeonAds.play(cb)` | 给接入方自定义的钩子 |
| `demo` | 非 4399 域名 | **本地演示**，1.4 秒后视为看完并发奖 |
| `none` | 4399 域名但 SDK 加载失败 | 复活入口自动隐藏 |

### 唯一广告位

| 位置 | 奖励 | 限制 | 代码 |
|---|---|---|---|
| 失败结算页 `#reviveBtn` | 护盾回满、能量 +40、原地复活并继续 | 每局 1 次 | `doRevive()` |

合规要求：
- 广告必须**用户主动点击**触发；
- 广告失败 / 次数耗尽时**隐藏入口**（`Ads.canPlay` 决定 `#reviveBtn` 是否显示）；
- 不得自动弹出、不得诱导误触；
- 4399 未开通激励视频权限时，接口一律不可用，入口保持隐藏。

### 上线前置（人工）

1. 在 **open.4399.cn** 创建游戏、填素材、传包、提审。
2. 联系 4399 商务/运营开通「激励视频广告」权限。
3. 用测试包验证：进游戏 → 失败 → 看广告 → 确认复活到账。

---

## 10. 存档

`store(k, v)` 封装 localStorage，带 `try/catch`（4399 iframe / 隐私模式下不崩）。
key 前缀 `rocket_`：

| key | 用途 |
|---|---|
| `rocket_best` | 历史最高高度（米） |
| `rocket_dust` | 星尘总数 |
| `rocket_skin` | 当前装备涂装 id |
| `rocket_owned` | 已拥有涂装（对象 map） |
| `rocket_mute` | 静音状态 |
| `rocket_tut` | 新手引导是否已展示过 |
| `rocket_ach` | 已达成成就（对象 map，一次性防重） |
| `rocket_runs` | 累计完成局数（用于 `runs10` 成就） |

`Meta.load()` 兼容旧格式：`rocket_owned` 既接受对象 map，也接受数组（历史版本）。

> 4399 的 iframe 有时会限制 localStorage，所有读写都必须容错 —— 现在已如此，别改成裸调用。

---

## 11. 调试

```js
const G = RocketLeap;         // 游戏状态
G.start();                    // 从控制台开一局
G.debugWarp(600);             // 直接跳到 600m（会重建云台 / 刷新天色）
G.debugWarp(1000);            // 看宇宙段
G.player.x = 640;             // 改位置
G.energy = 100;               // 下一帧按空格即可冲刺
G.heightM; G.state; G.shieldsLeft;
G.perfect; G.combo; G.stormsSmashed; G.bonusDust;   // v1.1 单局统计
RocketMeta.dust = 1000;       // 改星尘
RocketMeta.ach; RocketMeta.runs;  // 成就 / 累计局数
RocketMeta.save();
document.getElementById('achBtn').click();  // 打开成就面板
```

> 单局统计（`perfect/combo/stormsSmashed/bonusDust/gemsGot`）每局由 `startRun()` 重置；
> 新增统计时别漏掉这里，否则成就进度会跨局串。`debugWarp()` 会重建云台并保留这些统计。

**无头回归测试**（控制台，固定步进绕过 rAF）：

```js
const G = RocketLeap;
G.start();
let n = 0;
while (G.state === 'play' && n++ < 60 * 60 * 3) G.update(1 / 60);
console.log('ended', G.state, G.heightM);
```

建议改完数值至少跑一遍：开局 → 20 次弹跳 → 撞雷暴 → 冲刺 → 死亡 → 复活 → 再来一局。
高空的视觉检查用 `G.debugWarp(620)` / `G.debugWarp(1000)`。

---

## 12. 封面与发布

### 封面

`tools/cover.html` 浏览器打开 → 分别下载：

- `covers/cover-512x384.png`
- `covers/cover-320x240.png`
- `covers/icon-200x200.png`

无头导出（可选）：`tools/devserver.py` 提供静态服务 + `POST /save`，
在页面控制台执行 `window.exportAll()` 即可把三张图直接写入 `covers/`。

### 挂进合集

编辑**仓库根目录** `index.html` 的 `GAMES` 数组：

```js
{
  id: '002',
  title: '冲天小火箭',
  en: 'ROCKET LEAP',
  desc: '纵向跳跃跑酷。踩着云朵一路向上……',
  tags: ['跑酷', '跳跃', '休闲', '单机'],
  cover: '002/covers/cover-320x240.png',
  badge: 'NEW'
}
```

### 4399 投稿

1. 打包 zip（见 §3），根目录直接是 `index.html`。
2. open.4399.cn → 创建游戏 → 分类选 **休闲 / 跑酷**。
3. 上传 zip 与封面 / 图标（封面单独上传）。
4. 申请激励视频广告权限。
5. 提审（重点：首屏速度、无外链、无诱导广告、新手引导）。
6. 过审后关注后台「启动数 / 时长 / 广告填充」。

---

## 13. 常见坑（血泪教训）

1. **云台横向必须可达**。早期版本 `spawnPlatform` 完全随机 `x ∈ [140,1140]`，相邻云台可能
   相距 700px+，玩家一次弹跳横移上限只有 ~510px —— 会出现「必死局」。
   现在按上一座云台的 `baseX ± 400` 生成；改速度 / 重力 / 间距后必须重新核对。
2. **死亡后震屏 / 粒子要衰减**。主循环在 `dead` 状态不跑物理，但 `die()` 会设置
   `shakeT=.5`；如果不在 `dead` 里衰减，结算页会永久抖动。现在在 `loop()` 的 `dead` 分支
   里衰减 `shakeT/flashT` 并更新 `FX`。
3. **`ctx.roundRect` 必须兜底**。部分老 WebView 没有这个 API，直接调用会抛异常导致整屏不渲染。
   §9 有 polyfill，不要删。
4. **HUD 显隐靠 `body.in-game`**。`showModal()` 用它切换；新增弹窗时不要只改 `display`，
   否则 HUD / 虚拟按键会盖在弹窗上。
5. **新手引导只出现一次**。`Meta.tut` 在首次冲刺 / 首次死亡 / 35 秒后写入；
   新增引导文案时沿用这个标记，别每局都弹。
6. **广告复活要防竞态**。广告是异步的；玩家可能在播放期间点「返回主菜单」。
   `doRevive()` 的回调里必须检查 `G.state === 'dead'`，否则会在菜单里把游戏拉回 play。
7. **`#modal` 用纯色叠加，不要改回 `radial-gradient`**。部分渲染环境 / 旧 WebView 下
   多层渐变与 backdrop-filter 叠加会糊成一片；标题页用 `rgba(4,10,28,.74)` 即可。
8. **`G.shields` 是「护盾补给」数组，`G.shieldsLeft` 才是护盾数量** —— 别混用。
9. **`ctx.save()/restore()` 成对**，尤其是 `globalCompositeOperation` 和 `globalAlpha`，
   忘记恢复会让整屏发白。
10. **别用 `shadowBlur`** 画游戏内发光，用 `glow()` 贴图；手机上 `shadowBlur` 会让帧率腰斩。
11. **触控统一 `pointerdown`**，不要混用 `mousedown`，否则会双触发；摇杆要处理
    `pointerup / pointercancel / pointerleave`，并额外在 `window` 上兜底，否则松手会卡住方向。
12. **4399 内嵌时不能出现外链**。标题页的「返回合集」只在非 4399 且非 iframe 时显示
    （`initBackLink`），动这段要小心。广告 SDK 的 `h.api.4399.com` 是唯一允许的外部请求。
13. **成就奖励只能发一次**。`evaluateAchievements()` 必须先查 `Meta.ach[id]`；
    每帧都会调用，绝不能在 award 前不设标记，否则星尘会每帧暴涨。
14. **破云不要混进「晶片」计数**。v1.1 起 `G.gemsGot` 只统计晶片，破云用
    `G.stormsSmashed`；结算星尘按 `破云×2` 单独计入。改结算公式时三处一起改。
15. **完美连击要断连**。非完美落点 / 撞雷暴都要 `G.combo = 0`，否则「连击」没有风险。
16. **区域提示别和 HUD / tipBar 打架**。区域横幅画在 y=100（HUD 0–94 下方），
    `#tipBar` 在 top 168；新增顶部 UI 先核对这三层的坐标。
17. **复活不能重复发星尘**。`G.paidDust` 记录已结算总额，`die()` 只发 `total - paidDust`；
    成就的 `G.achDust` 在结算副标题展示后清零，复活后的下一次结算只显示新增。
18. **`timed` 平台只在 `fadeT <= 0` 时设 1.2s**，二次落上不能重置，否则永远掉不下去。
19. **穿屏后给 0.2 秒无敌缓冲**，避免刚出现在另一侧就撞上雷暴；`G.boostT` 与 `G.dashT`
    要分别重置，复活 / 回菜单时都不能残留。
18. **`Math.random()` 不要用于会影响可复现性的逻辑**（云台 x 用了随机，但都在可达范围内）。
19. **别把 `tools/`、`covers/` 打进游戏 zip**。

---

## 14. 后续可做

- [x] 完美落点连击 + 连击奖励
- [x] 每 250 米里程碑奖励
- [x] 9 个成就 + 成就面板
- [x] 区域名称 / 进入提示
- [x] 音效随连击升高、音乐随高度加层
- [x] 更丰富的夜空：云朵贴图、月亮、极光
- [ ] 更多天空层：第 5 层之后加入流星雨 / 黑洞 / 引力场
- [ ] 每日挑战：固定随机种子 + 本地日榜
- [ ] 更多涂装 / 尾焰特效
- [ ] 移动端竖屏版（当前强制横屏提示）
- [ ] 4399 排行榜 / 数据接口接入
