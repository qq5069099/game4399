# 音画同步规则（从最佳竞品提炼 + 本作落地）

> 来源：GD Creator School《Making Sync》、Ludo Guide《Syncing to Music》、
> Play Geometry Dash《How to Sync》、TecnoCampus Stereo Madness 论文。
> 这些是公开的关卡设计经验；本作只采用规则，不复制关卡或代码。

## 1. 规则

1. **音乐先定，谱面后做**：先定 BPM、段落、drop，再排障碍。
2. **网格**：障碍只在 1/4、1/8、1/16 拍上；不能出现「半像素随意摆」。
3. **重音对齐（玩家动作优先）**：
   - **起跳点 → 军鼓/底鼓**（玩家按键的那一下在强拍）；
   - 障碍/交互整体后移 0.5 拍，落在反拍，由 impact bell 发声；
   - 双刺/三刺 → 更重的 impact；
   - 起跳前半拍 → pre 和弦根音 tom。
4. **段落密度**：前奏稀 → 主歌中 → 蓄力收 → 副歌爆 → 间奏喘 → 尾声收。
5. **机制切换放在段落交界**：飞船门/模式门放在副歌第一拍，而不是随便一拍。
6. **drop = 释放**：低通打开 + 四拍底鼓 + crash + lead + 画面闪白/大环。
7. **音频是主时钟**：视觉脉冲以 AudioContext 时间为准；不要在 70ms 内让游戏先跑。
8. **不要过度同步**：不是每个装饰都要闪；只保留能帮助读谱的重音。
9. **可练习**：练习模式/检查点让「差一点」可重复。
10. **处理延迟**：浏览器/蓝牙耳机有延迟；用视觉预判和固定 offset 兜底。

## 2. 本作的落地

| 规则 | 实现 |
|---|---|
| 音乐先定 | `LEVELS[].sections`：intro/verse/build/drop/break/finale |
| 网格 | 所有障碍用 `Composer` 的「拍」API 摆放；一半拍用 0.5 |
| 重音对齐 | `Composer.hz=0.5`：障碍/弹板/圆环/芯片后移半拍；强拍留给按键。`buildLevel` 编译 accents |
| 障碍即旋律 | impact 在当前和弦取音级，bell/lead 弹出；玩家越障顺序形成旋律线 |
| 按键踩点 | 四分音符 ±0.11 拍内起跳 → 更亮 SFX + 金环 +「踩点」 |
| 段落密度 | 6 关的手排谱面；drop 段配飞船/密集障碍，build 段留白 |
| 机制交界 | L4 飞船 24/64、L5 48、L6 28/104，全部 = drop 第一拍 |
| drop 释放 | `_sectionStart`：crash + sub + 低通 15000；画面闪白 + 双大环 + 镜头回弹 |
| 音频主时钟 | `AudioSys.beatNow()` 驱动 `G.visBeat`、背景脉冲、段落/标签 |
| 起步对齐 | `audioPending`：第一帧才 `startMusic`；`startDelay` 等第一个 16 分音符排上时间轴 |
| 玩家输入 | 每个障碍组 `beat-0.5` 有 `pre` tom；八分音符 ±0.11 拍内按下 → 更亮 SFX +「踩点」 |
| 页面生命周期 | `visibilitychange/pagehide/beforeunload` → 停音乐 + suspend；菜单音乐也不许后台响 |
| 练习 | 3.6s 自动检查点；死亡回检查点；练习不写成绩 |
| 延迟 | 音乐 25ms lookahead；音效与音乐同源；视觉留 0.07s 起步缓冲 |

## 3. 可测的验收

- 每个障碍组的第一个拍点在 `L.accents` 里都有 impact/pre。
- L1 有 47 个 accent；6 关 3 芯片全可达。
- `NeonBeat.testAll()` 6/6；`fastForward` 6/6 一次过。
- 实机听感：底鼓/军鼓 > pad/arp；drop 能明显听出「开闸」；飞船门落在副歌第一拍。
