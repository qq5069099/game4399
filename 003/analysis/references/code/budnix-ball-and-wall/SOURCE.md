# budnix/ball-and-wall · 参考代码来源

- 上游：<https://github.com/budnix/ball-and-wall>
- 许可证：MIT（见本目录 `LICENSE`）
- 抓取 commit：`c69db7e`
- 抓取日期：2026-11-29
- 用途：研究打砖块的球 / 挡板 / 砖块碰撞、奖励、关卡与实体结构。

## 节选文件

| 文件 | 可参考内容 |
|---|---|
| `js/app/core/math.js` | 向量 / 碰撞数学 |
| `js/app/entity/ball.js` | 球运动、反弹、速度 |
| `js/app/entity/paddle.js` | 挡板移动与反弹角 |
| `js/app/entity/block/_base.js` | 砖块基类、耐久、击碎 |
| `js/app/entity/block/block.js` | 普通砖块 |
| `js/app/entity/block/trampoline.js` | 特殊砖块 |
| `js/app/entity/bonus.js` | 掉落 / 奖励物 |
| `js/app/entities/*.js` | 实体集合管理 |

## 使用边界

- **只读思路**：理解碰撞、反弹、奖励、关卡组织；本作代码按自己的命名和架构重写。
- **不逐字复制**：不得把本目录代码粘贴进 `003/game.js`。
- **不打包**：本目录不进入 4399 投稿 zip。
- 若要直接复用少量代码，必须在文件头保留上游版权与 MIT 许可声明；当前项目未直接复用。
