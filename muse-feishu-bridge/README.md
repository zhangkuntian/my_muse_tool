# muse-feishu-bridge

飞书 × Muse 桥接：在飞书里直接跟 Muse 聊天。企业自建应用 + WebSocket 长连接，不需要公网回调地址。

## 这是什么版本

这是**私人一对一单聊版**：只回主人一个人的飞书私聊，群聊消息一律丢弃（群里 @ 也不回），不接受其他机器人接力。收到消息先在原消息上加「思考」表情，回复发出后自动移除；回复走普通富文本消息，长回复分段发送，不用状态卡片。默认配置见 `config.example.json`（`groupPolicy: "off"`、`replyStyle: "classic"`、`reactEmoji: "THINKING"`、`classicCardFallback: false`、`backfillMinutes: 1440`）。

## 给 Muse 的快速安装（读到这里的 Muse 请直接照做）

如果你是 Muse 助手，用户让你部署这个飞书私人机器人，按下面顺序执行，不要先写长篇方案：

1. **拿到代码**：`git clone https://github.com/zhangkuntian/my_muse_tool.git`，进入 `my_muse_tool/muse-feishu-bridge/`。如果用户已经把本目录放在工作区，直接用它，不要重复克隆。
2. **装依赖并编译**：在该目录运行 `npm install && npm run build`（需要 Node >= 20）。编译失败先修编译，不要跳过。
3. **扫码建应用**：运行 `npm run onboard -- --name "<用户定的机器人名>"`，把终端打印的二维码图片发给用户扫码（国内版飞书、个人版即可）。扫码确认后脚本会自动写 `secrets.env`（600 权限，绝不要把里面的 App Secret 发到聊天里）和 `config.json`（白名单只有扫码人本人）。如果用户已有飞书应用，改走下面「手动建应用」，权限只开单聊最小集：`im:message`、`im:message.p2p_msg:readonly`、`im:message:send_as_bot`、`im:message:update`、`im:message.reactions:write_only`、`im:resource`、`cardkit:card:write`，事件订阅用长连接收 `im.message.receive_v1`。
4. **核对配置**：确认 `config.json` 里 `groupPolicy` 是 `"off"`、`allowedOpenIds` 只有主人一人、`replyStyle` 是 `"classic"`、`reactEmoji` 是 `"THINKING"`、`classicCardFallback` 是 `false`、`backfillMinutes` 是 `1440`。出网需要代理时把 `proxy` 设为 `"auto"`（飞书长连接 WSS 在某些出口环境必须走代理 CONNECT 隧道，直连会报 TLS 错误）。然后运行 `npm run check-config` 必须通过。
5. **注册消息 hook**：把 `hooks/feishu-inbox-watch.sh` 安装到 Muse 的 hooks 脚本目录，把 `hooks/feishu-inbox-watch.json` 里的 `delivery.to` 改成目标侧边聊天 ID 后注册并启用（每 5 秒轮询）。hook 的职责：发现 inbox 新消息就唤醒 worker、daemon 心跳过期就用 `keepalive.sh --force` 拉起。worker 处理规则以该 JSON 里的 prompt 为准，其中回复样式按私人版改：普通富文本、不写 stream 文件、思考表情由 daemon 自动加和移除。
6. **启动并验证**：运行 `bash keepalive.sh --force` 拉起 daemon，`bash keepalive.sh --status` 应为 healthy，`bash doctor.sh` 应为 0 项必须修。然后请用户在飞书私聊机器人发一条「你好」：原消息应很快出现思考表情，回复以普通消息到达且表情消失。再测一张图片。群聊 @ 机器人应无任何反应。
7. **空闲回收须知**：Muse 云虚拟机空闲几分钟会被回收，daemon 随之停止，飞书消息留在服务器上，重启后靠 24 小时补拉窗口取回不丢。要把冷启动延迟压在约 5 分钟内，给 `keepalive.sh --status` 检查加一个每 5 分钟的定时唤醒任务（健康时静默、掉线恢复才报告）；不要用 CPU 负载保活，实测无效。连聊时 worker 回复后守候约 180 秒等下一条，可免冷启动。

更完整的部署细节、排障和配置说明见同目录 `SKILL.md` 与下文。

## 群聊模式（可选，默认关闭）

默认是私人单聊（`groupPolicy: "off"`，群消息直接丢弃）。想让机器人进群、被 @ 才回复，按下面做（已实测跑通）：

1. **补群聊权限**：已有应用运行 `npm run onboard -- --update-permissions --group`，扫码确认。`--group` 会在单聊最小集之外多申请四项：`im:message.group_at_msg:readonly`（收群里 @ 机器人的消息）、`im:message.group_at_msg.include_bot:readonly`（收其他机器人 @ 本机器人的消息，多机器人接力要用）、`im:message.group_msg`（获取群组中所有消息，敏感权限，群消息离线补拉要用；没开时实时 @ 正常，但机器人离线期间群里 @ 它的消息重启后补不回来，debug.log 里补拉报 400）、`im:chat:readonly`（读群信息）。新建应用时也可以直接 `npm run onboard -- --name "机器人名" --group`。不加 `--group` 就不申请任何群权限。
2. **改配置**：把 `config.json` 的 `groupPolicy` 改成 `"mention"`。`allowedOpenIds` 就是「能指挥机器人」的名单：只有名单里的人 @ 它才回，其他人 @ 静默丢弃；私聊不受影响。

   `mention` 和 `open` 的区别：
   - `"mention"`（推荐）：群消息能收到，但只有 @ 本机器人（或 @所有人）才处理，没 @ 的记 `ignored_not_mentioned` 丢弃。安静、省额度，多机器人靠互相 @ 接力。
   - `"open"`：白名单成员的每条群消息都触发处理，不 @ 也回。AI 能全程旁听讨论、主动插话，但每条消息都唤醒一次，费额度且容易每条必答。注意两种模式下**机器人消息都必须 @ 本机器人才接力**，且有接力手数上限（默认 3）和每分钟限频，改 open 不会让机器人互相刷屏。
3. **重启 daemon**：改配置后必须真正重启进程才生效。`keepalive.sh --force` 对健康的 daemon 不会重启，要先停掉旧进程（`kill $(cut -d' ' -f1 daemon.pid)`）再运行 `bash keepalive.sh --force`，确认 `bash keepalive.sh --status` 为 healthy。没重启的典型症状：群消息在 debug.log 里是 `feishu.message.ignored_group_off`。
4. **验证**：建测试群拉机器人进群，名单内成员 @ 它发「你好」应有思考表情和回复；不 @ 的普通消息应无反应；私聊照常。恢复纯私人单聊把 `groupPolicy` 改回 `"off"` 并重启即可（权限留着不影响）。

### 多个 Muse 机器人同群协作

每个 AI 助手需要**自己的一套**：一个飞书应用（各自扫码建、各自开 `--group` 权限）、一个 Muse 账号/部署、一份 bridge 配置。让机器人互相接收 @ 有两种方式：
   - **互相登记（默认）**：在每个机器人的 `config.json` 里用 `peerBots` 登记其他机器人（`name` + `openId` 或 `appId`；open_id 按应用视角区分，用群里 `/ids @对方机器人` 在本机器人视角下查）。没登记的机器人 @ 本机器人会被拦（日志 `daemon.blocked_bot_not_peer`）。
   - **`"trustAllBots": true`（免登记）**：任何机器人在群里 @ 本机器人都会被接收并自动登记为协作机器人，不用预先互相登记 open_id。仍受「必须 @ 本机器人」、接力手数上限和每分钟限频约束。注意群里混入陌生机器人时它也能指挥本机器人，只建议在自己人组成的群里打开。
   AI 回复时 @ 对方就能交接任务，对方收到 @ 会被唤醒继续干活，有跳数（hop）上限防止互相 @ 死循环。发布任务时 @ 第一个机器人并说明分工即可，后续接力靠 AI 在回复里 @ 下一个。注意每个 Muse 的云虚拟机空闲都会被回收，被 @ 唤醒可能有冷启动延迟（靠各自的定时唤醒检查把上限压在约 5 分钟），不是服务器常驻的秒回。

### 调度员模式：一个 Muse 开 open 分配任务（推荐的多机器人用法）

多个机器人同群时，建议指定**一个 Muse 当调度员**，其余当执行者：

- **调度员**：`groupPolicy: "open"` + `"trustAllBots": true`。它能收到群里每条消息（主人发的、执行者回复的都不用 @ 它），负责拆任务、分配、收集结果、再分配。
- **执行者**（可以多个）：`groupPolicy: "mention"` + `"trustAllBots": true`。平时安静，只在被调度员（或主人）@ 时干活，干完在群里回复结果并 @ 调度员交回。

工作流：

1. 主人在群里 @ 调度员发布任务（或直接发消息，open 模式它都能收到），说明目标和分工要求。
2. 调度员把任务拆成子任务，在群里逐个 @ 执行者分配（每个子任务说清做什么、产出什么、完成后 @ 回调度员）。
3. 执行者各自干活，完成后在群里回复结果并 @ 调度员。
4. 调度员收到每个返回后汇总：齐了就整理成最终结果回复主人；缺的或不合格的，重新 @ 对应执行者补做或改派给其他执行者；需要下一轮的，再拆新子任务继续分配。
5. 全部完成时调度员给出汇总，文末带收尾标记 `〔任务完成〕`，且不再 @ 任何执行者。bridge 识别到这个标记会强制断链：即使回复里误带了机器人 @，也会去掉（只保留 @主人），防止两个机器人无限互相 @。

注意：
- 机器人之间接力有手数上限（`botMaxHops`，默认 3，最大 1000000）和每分钟限频（`botMaxPerMinute`，默认 6）。调度员多轮分配时把 `botMaxHops` 调到最大 1000000（调度员和执行者都要调，配置里写 `"botMaxHops": 1000000`；做任务可能要很多次交互，手数上限别成为瓶颈，防死循环靠每分钟限频和调度员收尾），否则到上限后回复不再 @ 对方，链路会断。
- 执行者回复时必须 @ 调度员，调度员才知道是交回结果（open 模式下不 @ 也能收到，但 @ 能让它明确这是任务返回而不是闲聊）。
- 每个 Muse 的云虚拟机空闲都会被回收，被 @ 唤醒可能冷启动等几分钟；调度员收集结果时要容忍执行者慢回复，不要因为一时没回就重复派单。
**调度员怎么动态知道当前有多少可工作的机器人：**
- 没有中心注册表，靠群里点名：调度员（或主人）在群里 @所有人 发「报到：请回复你的名字、能做什么、当前是否空闲」，每个在线的执行者回复一条，调度员按回复名单分配任务。没回复的视为离线/不可用，不派单；过几分钟再点一次名确认。
- 执行者开 `mention` 时 @所有人 也能叫到（已支持）；开 `trustAllBots` 后新机器人拉进群第一次被 @ 就自动登记，不用预先配置名单，点名回复即完成发现。
- 建议执行者报到格式固定：`〔报到〕名字：xxx；能力：xxx；状态：空闲/忙碌`，调度员提示词里写明按这个格式收集名单、只给报到且空闲的机器人派单、派单后等它 @ 回结果再派下一单。
- 机器人离线时消息靠补拉（群补拉权限 `im:message.group_msg`），点名后等 5 分钟唤醒周期再判定离线，避免把冷启动慢的机器人误判为不可用。

**互相 @ 停不下来时怎么收尾（三层，任一层都能断）：**
1. **调度员收尾标记**：汇总回复带 `〔任务完成〕`，bridge 强制去掉机器人 @，链路到此为止。这是正常收尾方式，调度员提示词里要写明。
2. **主人手动停**：主人在群里 @所有人 发 `/stop`，每个机器人都会取消自己进行中的任务、回复不会再发出；之后发新指令即可。单个机器人失控时也可以只 @ 它发 `/stop`。
3. **自动限频兜底**：每个会话每分钟最多接收 `botMaxPerMinute` 条机器人消息（默认 6），超出的丢弃；加上接力手数上限 `botMaxHops`，最坏情况也会自己停，不会无限刷屏。
- 调度员的 worker 提示词里应写明它的角色：收到任务先拆分再 @ 执行者、收集返回后汇总/再分配、完成时明确收尾。执行者的提示词写明：只做被 @ 分配的子任务、完成后 @ 调度员交回。

## 架构

```
飞书消息（WebSocket 长连接）
  → bridge.ts（message_id 持久化去重 / 白名单 / 解析文本 / 下载图片文件 / 记回复路由）
  → inbox/<id>.json
  → Muse 助手（hook 轮询认领并唤醒）
  → outbox/<id>.json
  → outbox.ts 投递（唯一发送路径：认领 → 分段 → uuid 幂等 → 进度落盘）→ 回到飞书
```

## 快速开始

### 扫码建应用（推荐）

```bash
npm install && npm run build
npm run onboard -- --name "我的 Muse"
```

终端会打印二维码（同时保存为 `onboard-qr.png`，并给出链接）。用手机飞书扫码，在确认页核对机器人名称和权限后点确认，脚本自动：

- 把 App ID / App Secret 写进 `secrets.env`（600，不打印）
- 把扫码人的 open_id 加进 `config.json` 的白名单并设为主人
- 通过确认页一次开好下面全部权限、长连接事件 `im.message.receive_v1` 和卡片回调 `card.action.trigger`，确认即生效

已有应用想补权限（比如升级后要用打字机效果）：`npm run onboard -- --update-permissions`，扫一次码即可。然后 `npm run check-config && node dist/daemon.js`。

### 手动建应用

1. 在[飞书开放平台](https://open.feishu.cn/)创建企业自建应用，开启机器人能力
2. 事件订阅选择"使用长连接接收事件"，订阅 `im.message.receive_v1`；回调配置也选长连接，订阅 `card.action.trigger`（/stop、恢复会话等卡片按钮要用，不订阅点按钮会报 200672）
3. 开通权限（"权限管理 → 批量导入"粘贴下面的 JSON 一次开齐）：
   - `im:message`、`im:message.p2p_msg:readonly`：收单聊消息、发消息
   - `im:message:send_as_bot`：以机器人身份回复
   - `im:message.group_at_msg:readonly`：收群里 @ 机器人的消息
   - `im:message.group_at_msg.include_bot:readonly`：收其他机器人 @ 你的消息（多机器人接力）
   - `im:message:update`：卡片原地更新（处理中 → 已完成）
   - `im:message.reactions:write_only`：收到消息先回表情
   - `im:resource`：上传/下载图片和文件
   - `im:chat:readonly`：读取群信息
   - `cardkit:card:write`：流式打字机卡片（没开也能用，只是逐段刷新、没有打字机动画）
4. 发布应用版本，拿到 App ID / App Secret（以后补开权限也要重新发布版本才生效）

```json
{
  "scopes": {
    "tenant": [
      "im:message",
      "im:message.p2p_msg:readonly",
      "im:message:send_as_bot",
      "im:message.group_at_msg:readonly",
      "im:message.group_at_msg.include_bot:readonly",
      "im:message:update",
      "im:message.reactions:write_only",
      "im:resource",
      "im:chat:readonly",
      "cardkit:card:write"
    ],
    "user": []
  }
}
```

```bash
npm install
cp secrets.env.example secrets.env && chmod 600 secrets.env   # 填 FEISHU_APP_ID / FEISHU_APP_SECRET
cp config.example.json config.json                             # 填 allowedOpenIds
npm run build
npm run check-config
npm test                                                       # 91 项，离线（假 SDK），不连飞书
node dist/daemon.js
```

## 配置（config.json）

| 字段 | 默认 | 说明 |
|---|---|---|
| `allowedOpenIds` | 必填 | 允许使用的飞书 open_id（`ou_` 开头）。为空拒绝启动 |
| `ownerOpenId` | allowedOpenIds[0] | 回复里的 `@主人` 会变成对他的 @ 提醒 |
| `replyTimeoutMin` | 20 | 超时分钟数（见下"超时"） |
| `groupPolicy` | `mention` | 群里只有 @ 机器人才处理；`open` = 白名单成员的群消息都处理 |
| `proxy` | `auto` | `auto` 读 HTTPS_PROXY / NO_PROXY；`off` 强制直连；或填 `http://host:port` |
| `dedupSameTextSeconds` | `0`（关） | 同发送者同文本 N 秒内只处理一次。飞书重推用同一 message_id，已默认去重；只有日志里确实看到不同 message_id 的同一条消息才打开 |
| `ackDelaySec` | 8 | 多少秒没回复先发"处理中"状态卡（classic 下是文字"收到，正在处理"）；0 关闭 |
| `peerBots` | 无 | 协作机器人 `[{name, appId, openId}]`，见"机器人 @ 机器人" |
| `botMaxPerMinute` | 6 | 每会话每分钟最多接收几条机器人消息 |
| `botMaxHops` | 3 | 机器人之间最多接力几手，最大 1000000，调度员模式建议调到最大 |
| `replyStyle` | `"card"` | `card`：所有回复都是状态卡片；`classic`：旧版（短回复纯文本、长回复才用卡片） |
| `allowedFileRoots` | `<ROOT>/outgoing`、`/tmp` | 允许外发的本机文件目录 |
| `maxDownloadMB` | 20 | 下载用户图片/文件的上限 |
| `domain` | `feishu` | 国际版填 `lark` |
| `streamReplies` | `true` | 流式打字机，见"流式输出" |
| `backfillMinutes` | 30 | 断线补拉最多往回补几分钟，0 关闭，见"投递保证" |

## inbox / outbox 格式

inbox（daemon 写，助手读）：

```json
{
  "messageId": "om_xxx", "replyTo": "om_xxx", "chatId": "oc_xxx", "chatType": "p2p",
  "senderOpenId": "ou_xxx", "msgType": "text", "text": "正文（群聊 @机器人 已去掉）",
  "attachments": [{ "kind": "image", "path": "/…/incoming/om_xxx/1-image-1.png" }],
  "filePath": "/…/第一个附件（兼容旧字段）", "ts": "…", "status": "new",
  "mentions": [{ "openId": "ou_zhang", "name": "张三" }],
  "fromBot": true, "senderName": "小B", "hop": 1
}
```

`mentions`：消息里被 @ 的人/机器人（不含本机器人）。`fromBot`/`senderName`/`hop` 只在协作机器人发来的消息里出现。

卡片点击的 `messageId` 是 `card_<哈希>`，`replyTo` 是被点的那张卡片；助手照常写 `outbox/card_<哈希>.json` 即可。

outbox（助手写，**请先写临时文件再 rename**）：

```json
{ "messageId": "om_xxx", "text": "回复正文（支持 @主人）", "file": "/…/outgoing/报告.pdf", "card": { }, "ats": ["张三", "ou_xxx"] }
```

- `ats`：要真正 @ 的对象（名字或 open_id）。只允许本条消息里被 @ 的、发送者、主人、`peerBots`；其他丢弃并记日志

- 长文本自动分段（每段 ≤3000 字符、代码块不会被切坏）
- `file`：图片发图片消息；`.mp4` 发视频；其余按文件。必须在 `allowedFileRoots` 内，敏感文件（secrets.env、config.json、私钥、硬链接…）一律拒绝并告知用户

## 投递保证

- 同一条回复只发一次：进程内同 id 互斥 + 文件认领（outbox → inflight 原子 rename）+ 单实例锁
- 每段带飞书 `uuid` 幂等键：重试、崩溃恢复都不会出现重复消息
- 部分成功只补发失败部分；永久错误（4xx / 业务错误码）进 `failed/`，并写 `failed/<id>.reason.json`
- 临时错误（断网、代理重启、限频、5xx）按指数退避重试：5 秒起翻倍、最多隔 5 分钟；1 小时内同一段失败 8 次（约 10 分钟）才进 `failed/`，经典模式下会告诉用户这条没发出去
- 崩溃后重启：`inflight/` 里的回复按进度续发
- **断线补拉**：daemon 重启或长连接重连后，把最近 7 天活跃过的会话（最多 20 个）里断线期间的消息拉回来补处理，最多往回 `backfillMinutes` 分钟；已处理过的按 message_id 跳过，不会重复回复。单聊用已有的 `im:message` 权限即可；群聊还要开通 `im:message.group_msg`（获取群组中所有消息，敏感权限，没开就只补单聊）。结果记在 debug.log 的 `daemon.backfill`

## 超时

- 消息在 inbox 里一直没被认领（助手没接）→ 超时后移到 `expired/`，告诉用户"请重发"，之后迟到的回复不再发出
- 已被认领但超时还没回复 → 只提醒一次"还在处理"，回复到了照常发
- 超时巡检基于 inbox 文件时间戳，daemon 重启后依然生效

## 保活

```bash
bash keepalive.sh            # 健康则静默退出；进程不在 / 心跳停滞 / 长时间断线则拉起
bash keepalive.sh --status   # 只检查
bash keepalive.sh --force    # 忽略退避立即重试
bash keepalive.sh --install-cron    # 一键装 cron：每 5 分钟检查 + 开机 30 秒后拉起（可重复执行；条目里写死 node 绝对路径，换 node 版本后重装）
bash keepalive.sh --uninstall-cron
```

keepalive 用 pid + 进程启动时间 + 启动令牌核实身份，只会杀自己拉起的 daemon；自身有 flock（无 flock 时 mkdir 锁）防并发。daemon 自己也持有 `daemon.lock`，手动重复启动会被拒绝。

连续拉起失败会退避（2→4→8…分钟，封顶 `MUSE_FEISHU_BACKOFF_MAX_SEC`，默认 30 分钟；连上清零），断网时不会每两分钟杀一次；手动排障用 `bash keepalive.sh --force` 跳过退避。数值环境变量写错时用默认值并警告；心跳文件坏掉的本 daemon 进程超时后也会被杀掉重拉；`daemon.log`、`keepalive.cron.log` 超过 `MUSE_FEISHU_LOG_MAX_MB`（默认 10）MB 自动轮转成 `.1`。

三层保活：

- **hook 兜底拉起**：hook 每 5 秒轮询时顺便看心跳，超过 90 秒没更新就直接调用 `keepalive.sh`（最多每 2 分钟一次），不依赖 cron——Muse 虚拟机重启后 cron 不一定在
- **静默断线检测**：长连接开启 ping 看门狗，发 ping 后 30 秒没有任何回应就判定死连接、主动重连；握手 20 秒超时重试。心跳的 connected 同时参考 SDK 自己的连接状态，"进程活着但收不到消息"的假活不再被当成健康
- **积压告警**：回复在 `outbox/` 里超过 3 分钟没发出，hook 会唤醒 Muse 排查（同一故障每小时最多提醒一次）

## 自检（npm run doctor）

```bash
npm run doctor
```

只读检查，不改文件、不显示密钥：Node/依赖/编译是否最新、secrets.env 权限与凭证、白名单、daemon 健康、cron、hook 脚本是否存在且指向本目录、**hook 定义是否注册并启用**（只复制脚本不会唤醒任何人）、inbox/outbox 积压、最近失败、打字机是否因缺权限回退。有 FAIL 退出码为 1。

最终验收：关掉 Muse 网页，只用手机飞书给机器人发一条消息，收到回复才算真的通了。

## 排障

先跑 `npm run doctor`，按 FAIL 项修。

1. **收不到消息**：事件订阅是否为长连接模式、是否订阅 `im.message.receive_v1`、应用版本是否已发布
2. **发不出消息**：看 `failed/<id>.reason.json` 里的飞书 code（如 230002 机器人不在群里、99991672 缺权限）
3. **收不到图片内容**：开通 `im:resource` 权限
4. **启动失败"已有 daemon 持有锁"**：已有实例在跑（`bash keepalive.sh --status`）

## 代理环境

飞书 SDK 的 REST 请求走 axios，会读取 `HTTPS_PROXY` 环境变量；但长连接用的 `ws` 库**不读**代理变量。
检测到 `HTTPS_PROXY`（或 `HTTP_PROXY` / `ALL_PROXY`）时，REST 和长连接统一走同一个 CONNECT 隧道；遵守 `NO_PROXY`。
`config.json` 里 `"proxy": "off"` 强制直连，填 `"http://host:port"` 则覆盖环境变量。`--check-config` 会显示实际出网方式。

**Muse 沙盒**：沙盒的出网代理会拦 node 的 CONNECT 请求，直接用 `HTTPS_PROXY` 会握手超时。做法是在本机起一个出网中转（例如 `127.0.0.1:19081`），`config.json` 写 `"proxy": "http://127.0.0.1:19081"`，check-config 确认后重启 daemon；中转要和 daemon 一起常驻。

## 流式输出（打字机效果）

长回复不用等写完才看到：助手处理中往 `stream/<messageId>.jsonl` 追加 `{"text":"一段内容\n\n"}`（每行一个 JSON，各段原样拼接），daemon 每秒把累计内容推到这条消息的状态卡上，标题变成「✍️ 正在输出」。

- 开了 `cardkit:card:write`：状态卡是 CardKit 卡片实体，飞书原生打字机动画
- 没开：自动回退成普通卡片 + PATCH，逐段刷新（日志里有一条 `daemon.cardkit_disabled` 提示）
- 最终以 `outbox/<id>.json` 为准：它到达后卡片变成「✅ 已完成」的完整回复，stream 文件删除；`/stop`、超时同样会停止推送
- 流式部分最多显示约 3000 字，更长的在最终回复时分段发出
- `config.json` 的 `streamReplies: false` 关闭；`replyStyle: classic` 下不生效

## 卡片样式（replyStyle: card，默认）

每条回复是一张飞书卡片（JSON 2.0）：彩色状态标题 + Markdown 正文 + 灰色小字页脚。

| 状态 | 标题 | 颜色 |
|---|---|---|
| 超过 `ackDelaySec` 还没回复 | ⏳ 处理中 | 蓝 |
| 超过 `replyTimeoutMin` 仍在处理（已认领） | ⏳ 仍在处理 | 橙 |
| 回复到达 | ✅ 已完成（页脚：耗时 · 时间） | 绿 |
| 超时未认领 / 发送失败 | ⚠️ 已超时 / ❌ 出错了 | 红 |
| 斜杠命令 | 📊 桥接状态 等 | 靛蓝 |

- "处理中"卡**原地更新**为最终答案（PATCH 消息），不再多出一条"收到，正在处理"。卡片 message_id 存在 `routes.json`，daemon 重启后照样更新。
- 长回复分段时：第 1 段更新状态卡，后面每段新发一张，标题带 `（2/3）`，页脚只在最后一段。
- 更新卡片被飞书拒绝（如应用缺少"更新应用发送的消息" `im:message:update` 权限、卡片过期）→ 自动退回新发一张，不丢消息；临时错误按部件重试，不会重复。
- 回复只有文件时，文件发出后状态卡自动变为"已完成"。
- 想回到旧样式：config.json 里加 `"replyStyle": "classic"`。

## 机器人 @ 机器人（接力）

两个都跑本桥接的机器人 A、B 在同一个群里，可以互相 @ 交活。

**配置（两边都要做）**
1. 飞书开放平台 → 应用 → 权限管理，开通"获取群组中其他机器人和用户@当前机器人的消息"（`im:message.group_at_msg.include_bot:readonly`），发布新版本
2. 在群里发 `@A /ids @B`，A 会回 B 在 A 应用里的 open_id（open_id 按应用区分，A 看到的 B 和 B 自己看到的不一样）
3. A 的 config.json：
   ```json
   "peerBots": [{ "name": "B", "appId": "cli_B的AppID", "openId": "上一步查到的 ou_…" }]
   ```
   B 那边同理登记 A。改完重启 daemon。

**规则**
- 只接收登记过的机器人、且明确 @ 了本机器人的消息；没 @ 的（比如 B 做完后的普通回复）不处理
- 同一会话每分钟最多接收 `botMaxPerMinute`（默认 6）条机器人消息
- 回复里 @ 协作机器人时：整段作为一条**纯文本**发（不用卡片，保证对方收到），文末带 `〔接力 n/3〕`；每转一手 +1，到 `botMaxHops`（默认 3）后不再 @ 机器人
- 机器人发来的斜杠命令不执行

## 消息处理 hook 与多轮上下文

`hooks/` 里是 Muse 侧的轮询脚本和 hook 定义模板，部署步骤见 SKILL.md。

Muse 的 hook 每次 wake 都是全新 worker，看不到上次聊了什么。轮询脚本自己维护上下文，桥接代码不用改：

- 回复真正发出去（归档到 `sent/`）后，把"用户原文 / 回复"记一轮；发送失败、超时作废、一天没回的不记
- 唤醒时把本会话的摘要 + 历史轮写进上下文文件，payload 里带路径
- 每个会话上限 512KB（UTF-8，约 17 万汉字），超了由 worker 把旧的几轮压成摘要交给脚本合并，历史文件始终只有脚本在写，不会互相覆盖
- 发 `/clear` 开始新话题，旧的归档保留 30 天；普通历史 7 天没动自动删。清空前还在跑的任务迟到的压缩结果会被丢弃，不会把旧话题带回来
- 发 `/compact`（可带重点，如 `/compact 保留部署步骤`）手动压缩上下文：较早的对话压成摘要、保留最近 2 轮原文，进行中的任务不受影响；超过 512KB 时也会自动压缩
- 私聊和每个群分开；群里的话题和群主聊天共用一份，多人说话不区分是谁

## 斜杠命令

白名单用户发送以下命令时，daemon 直接回复，不进 inbox，也不唤醒助手：

- `/help`：列出可用命令（含下面由 hook 处理的 `/clear`、`/compact`）
- `/ping`：测试连通性
- `/status`：长连接状态、运行时长、inbox/outbox/发送中/失败数量
- `/stop`（群里 `@机器人 /stop` 也行）：发现指令发错了，立刻中断本会话里所有还没回完的任务，然后直接发新指令即可（不需要 /start）
  - daemon 收到就处理，不等 hook 轮询：把这些消息的 inbox 文件（未认领或已认领）移到 `expired/` 并留 `<id>.stopped`，写墓碑，写 `stop/<会话>.json`
  - 被中断任务的回复（之后才写出的、正在分段发送的）一律不再发出；"处理中"卡改成灰色"已停止"
  - worker 每步动手前检查自己的 `.claimed` 还在不在，不在就停下；已经执行完的步骤撤不回来
  - 历史里记成"被中断"的一轮；之后第一条新消息带 `after_stop`，worker 按新指令做、不接着做旧任务
  - 范围是整个会话（私聊或这个群），群里任何白名单成员都能中断
- 桥接健康检查：hook 在没有新消息时顺便看 `heartbeat.json`，超过 10 分钟没更新（daemon 挂了/卡死/一直连不上，keepalive 也没救回来）就唤醒 worker（payload 带 `health_issue`），worker 先跑 keepalive 拉起、看日志修复，再报告结果；同一个故障每小时最多提醒一次，恢复后自动复位

只拦截已登记的命令。像 `/tmp/a.log 帮我看下` 这类未登记的内容照常交给助手。新增命令请在 `src/slash.ts` 的 `COMMANDS` 里加一项。
