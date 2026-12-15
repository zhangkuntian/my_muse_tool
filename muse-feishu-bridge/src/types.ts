export type Domain = "feishu" | "lark";
export type GroupPolicy = "open" | "mention" | "off";
export type FeishuConfig = {
  appId: string;
  appSecret: string;
  domain: Domain;
  groupPolicy: GroupPolicy;
  /** "auto"（默认，读 HTTPS_PROXY/NO_PROXY）| "off" | 代理 URL */
  proxy?: string;
  language?: "zh" | "en";
  /** 是否把其他机器人发来的消息交给上层（由 bridge 按协作机器人名单过滤） */
  acceptBotMessages?: boolean;
  reactEmoji?: string;
  /** 思考表情状态落盘路径（reactions.json）：重启后仍能移除、重推不重加；不填则只记内存。 */
  reactionsPath?: string;
  /** classic 模式下长/复杂回复是否用卡片承载，默认 true；false 时改用 post 富文本。 */
  classicCardFallback?: boolean;
  /** 白名单 open_id：reactEmoji 只给名单内发送者的消息加。 */
  allowedOpenIds?: string[];
  /** 协作机器人 open_id / app_id：它们 @ 本机器人交接任务时也加思考表情。 */
  peerBotOpenIds?: string[];
  peerBotAppIds?: string[];
  /** 信任所有机器人：任何机器人 @ 本机器人时也加思考表情。 */
  trustAllBots?: boolean;
};

export type FeishuMessage = {
  messageId: string;
  chatId: string;
  chatType: "p2p" | "group";
  chatMode?: "p2p" | "group" | "topic";
  senderOpenId: string;
  msgType: string;
  content: string;
  rootId?: string;
  parentId?: string;
  threadId?: string;
  mentions?: unknown[];
  /** user（默认）/ bot：机器人发来的（仅当配置了 peerBots 才会转交上层） */
  senderType?: "user" | "bot";
  /** 机器人发送者的 App ID（若事件提供） */
  senderAppId?: string;
  /** 飞书消息创建时间（毫秒字符串） */
  createTime?: string;
};

export type FeishuAttachment = {
  kind: "image" | "file" | "audio";
  fileKey: string;
  fileName?: string;
};

export type FeishuCardAction = {
  messageId: string;
  chatId?: string;
  operatorOpenId: string;
  /** 回调事件 id（用于去重；WS 推送里有） */
  eventId?: string;
  token?: string;
  value: unknown;
  formValue?: Record<string, unknown>;
};

