# SPLAT ROOM · 斯普拉遁 3 私房助手

房主建房 → 把链接发给大家 → 每人输入昵称加入（不是游戏内 ID，下次打开会自动沿用）→ 房主控制每一局。
私房最多 10 人，每局最多 8 人对战，多出来的人观战。

## 玩法（各组互相独立，可任意组合）

| 组 | 选项 | 默认 |
| --- | --- | --- |
| 武器 | 不随机（只显示占位）/ 纯随机 / 大招统一 / 副武器统一 / 主武器统一 | 纯随机 |
| 模式 | 随机 / 固定（选四模式之一） | 随机 |
| 任务 | 无 / 所有人（每个位置一条公开任务）/ 仅卧底（卧底拿秘密任务） | 无 |
| 卧底 | 无 / 全场一个 / 两边各一 | 无 |
| 人数 | 自动（按在线人数，最多 4v4）/ 1v1 ~ 4v4 | 自动 |

- 「统一」都是指同队统一，两队之间可能相同也可能不同。
- **纯随机** 每个位置从全部 174 把武器里独立抽，可能撞车，完全看脸。
- **防扎堆**：模式按"多久没出现"加权，上一局的模式很少连着出，绝不会连续三局相同；地图近 4 局几乎不重复；
  统一玩法的大招/副武器/主武器、任务、卧底人选也会避开最近几局。
- 含"塔楼…/区域…/鱼虎…/蛤蜊…"的任务只显示当前模式那一句。

### 卧底流程

1. 房主点「开始 / 下一局」，系统随机出武器。
2. 大家进游戏看自己被分到哪队、拿哪把武器，在网页上点对应位置**对号入座**（游戏内分队是随机的，网页拿不到）。
3. 坐满后自动抽卧底（人不齐时房主可以按已入座的人提前抽）。每个入座的人都有一张一样的「身份卡」，
   **按住才显示**，旁边的人看不出谁是卧底。
4. 房主点「公布卧底」→ 所有人屏幕播放揭晓动画 → 房主点「下一局」。

## 弱网体验

- 首屏先走 HTTP 拿房间快照，WebSocket 并行连接；心跳检测假死，指数退避重连，切回前台 / 网络恢复立即重连。
- WebSocket 连不上（代理、校园网等）自动切到「弱网模式」：HTTP 轮询 + HTTP 提交操作。
- 每份状态带版本号，乱序到达的旧状态会被丢弃；入座是乐观更新，点了立刻显示，被拒再回滚。
- Service Worker 缓存页面和全部图片（首次进房后空闲时后台预热），之后换局几乎不走网络。
- 图片全部 WebP（地图 2.5MB → 380KB），中文标题字体按实际用字子集化（约 140KB）。

## 技术栈与目录

Cloudflare Workers + Durable Objects（每个房间一个 DO，WebSocket Hibernation）+ Vite + Svelte 5。

```
src/shared/   数据、随机生成规则、类型（前后端共用）
src/worker/   Worker 入口与 Room Durable Object
src/client/   前端（Svelte 组件、连接层、样式、字体）
public/img/   武器 / 地图 / 模式 / 副武器与大招图片
scripts/      数据与字体的再生成脚本（开发用）
tests/        随机规则单测（npm test）与端到端脚本（tests/e2e/flow.mjs）
```

## 开发

```bash
npm install
npm run build && npx wrangler dev     # http://127.0.0.1:8787
npm test                              # 随机规则统计测试
npm run check                         # 类型检查
node tests/e2e/flow.mjs               # 9 人模拟完整卧底流程（需先启动 wrangler dev）
```

## 部署

GitHub Pages 只能放静态页，房间功能需要后端，所以改用 Cloudflare Workers（免费额度足够）。

- 手动：`npx wrangler login` 后 `npm run deploy`。
- 自动：仓库 Settings → Secrets 添加 `CLOUDFLARE_API_TOKEN`（模板选 *Edit Cloudflare Workers*）和
  `CLOUDFLARE_ACCOUNT_ID`，之后每次推送到 `main` 由 `.github/workflows/deploy.yml` 自动发布。
- 部署后可以在仓库 Settings → Pages 里关掉旧的 GitHub Pages。

房间两天无人使用会自动清理。

## 素材

武器 / 地图 / 副武器与大招图片及数据来自 [Leanny/splat3](https://leanny.github.io/splat3/)；
模式图标沿用原项目；随机任务来自小决定「喷喷随机任务3.0」。
字体：Titan One（子集改名为 Splat Latin）、站酷庆科黄油体，均为 SIL OFL，见 `src/client/fonts/FONTS-LICENSE.md`。非任天堂官方工具。
