# 暴走弹球 · 竞品资料库

> 最后更新：2026-11-29
> 本目录只做研究，**不进入 4399 投稿 zip**。代码参考后必须自己重写，禁止逐字复制。

## 目录

| 路径 | 内容 |
|---|---|
| [`games.md`](games.md) | 竞品入口、平台、版本 / 抓取日期、观察结论 |
| [`data/benchmark.json`](data/benchmark.json) | Breakout / Arkanoid / 中文竞品 + 本作的数值对照 |
| [`code/budnix-ball-and-wall/`](code/budnix-ball-and-wall/) | MIT 许可的 Arkanoid 风格参考实现（节选） |

## 使用规则

1. **数据**：可以按竞品数值做全面对齐；每条数字标明 `official / third_party / derived`。
2. **代码**：可以阅读球 / 挡板 / 砖块碰撞、奖励、关卡结构；**按本作风格重写**。
3. **不抄**：不逐字复制代码；不把竞品美术 / 音频 / 文案 / 关卡 / 名称带进游戏。
4. **许可**：保留上游 `LICENSE` 与 `SOURCE.md`；GPL / AGPL 只研究思路，不并入闭源游戏包。
5. **可追溯**：新数据 / 新代码先补 `SOURCE.md` 或 `games.md`，再写进 `competitors.md`。

## 当前参考代码

| 仓库 | 许可证 | 抓取 commit | 用途 |
|---|---|---|---|
| [budnix/ball-and-wall](https://github.com/budnix/ball-and-wall) | MIT | `c69db7e` | 球 / 挡板 / 砖块 / 奖励 / 弹跳与关卡结构 |
