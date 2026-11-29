# omackenzie/Doodle-Jump-in-JS · 参考代码来源

- 上游：<https://github.com/omackenzie/Doodle-Jump-in-JS>
- 许可证：MIT（见本目录 `LICENSE`）
- 抓取 commit：`14efde3`
- 抓取日期：2026-11-29
- 用途：研究平台生成、平台类型、道具 / 怪物生成、角色跳跃与碰撞。

## 节选文件

| 文件 | 可参考内容 |
|---|---|
| `src/block.js` | 平台对象与类型 |
| `src/blockSpawner.js` | 平台 / 道具 / 怪物生成节奏 |
| `src/blockType.js` | 平台类型枚举 |
| `src/player.js` | 左右移动、跳跃、碰撞、边界 |
| `src/powerups.js` | 道具类型 |
| `src/monsters.js` | 危险物类型 |
| `src/main.js` | 主循环与状态 |

## 使用边界

- **只读思路**：理解平台间距、生成概率、碰撞判定；本作代码按自己的命名和架构重写。
- **不逐字复制**：不得把本目录代码粘贴进 `002/game.js`。
- **不打包**：本目录不进入 4399 投稿 zip。
- 若要直接复用少量代码，必须在文件头保留上游版权与 MIT 许可声明；当前项目未直接复用。
