# oldj/html5-tower-defense · 参考代码来源

- 上游：<https://github.com/oldj/html5-tower-defense>
- 许可证：MIT（见本目录 `License.md`）
- 抓取 commit：`e3e009c`
- 抓取日期：2026-11-29
- 用途：研究塔防的塔 / 敌人配置、波次数据、路径与网格、索敌和移动逻辑。

## 节选文件

| 文件 | 可参考内容 |
|---|---|
| `src/js/td-cfg-buildings.js` | 塔的属性、升级规则、价格结构 |
| `src/js/td-cfg-monsters.js` | 敌人属性、护甲 / 速度 / 奖励 |
| `src/js/td-data-stage-1.js` | 波次编排与关卡数据格式 |
| `src/js/td-obj-map.js` | 网格 / 路径 / 塔位组织 |
| `src/js/td-obj-building.js` | 建塔、升级、出售、攻击流程 |
| `src/js/td-obj-monster.js` | 怪物移动、受伤、死亡 |
| `src/js/td-walk.js` | 路径行走与转向 |

## 使用边界

- **只读思路**：理解公式、状态机、数据结构；本作代码按自己的命名和架构重写。
- **不逐字复制**：不得把本目录代码粘贴进 `001/game.js`。
- **不打包**：本目录不进入 4399 投稿 zip。
- 若要直接复用少量代码，必须在文件头保留上游版权与 MIT 许可声明；当前项目未直接复用。
