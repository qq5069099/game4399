# 星核防线 · 竞品资料库

> 最后更新：2026-11-29
> 本目录只做研究，**不进入 4399 投稿 zip**。代码参考后必须自己重写，禁止逐字复制。

## 目录

| 路径 | 内容 |
|---|---|
| [`games.md`](games.md) | 竞品入口、平台、版本 / 抓取日期、观察结论 |
| [`data/benchmark.json`](data/benchmark.json) | 竞品数值 + 本作数值的结构化对照（可继续扩充） |
| [`code/oldj-html5-tower-defense/`](code/oldj-html5-tower-defense/) | MIT 许可的 HTML5 塔防参考实现（节选） |

## 使用规则

1. **数据**：可以按竞品数值做全面对齐；每条数字标明 `official / third_party / derived`。
2. **代码**：可以阅读逻辑、公式、状态机、寻路 / 索敌思路；**按本作风格重写**，
   在 `analysis/backlog.md` 记录参考了哪个文件的哪个思路。
3. **不抄**：不逐字复制代码；不把竞品美术 / 音频 / 文案 / 关卡 / 名称带进游戏。
4. **许可**：每个代码目录保留上游 `LICENSE` 与 `SOURCE.md`；GPL / AGPL 只研究思路，
   不并入闭源游戏包；没有许可证的代码不保存副本。
5. **可追溯**：新数据 / 新代码先补 `SOURCE.md` 或 `games.md`，再写进 `competitors.md`。

## 当前参考代码

| 仓库 | 许可证 | 抓取 commit | 用途 |
|---|---|---|---|
| [oldj/html5-tower-defense](https://github.com/oldj/html5-tower-defense) | MIT | `e3e009c` | 塔 / 敌人配置、波次数据、路径网格、索敌与移动逻辑 |
