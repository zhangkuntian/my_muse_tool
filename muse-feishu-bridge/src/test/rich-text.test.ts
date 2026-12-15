/** 富文本发送形态：classicCardFallback=false 时长/复杂回复走 post，不用卡片。不连网。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseMessageMode, effectiveReplyMode } from "../rich-text.js";

test("effectiveReplyMode：默认与 chooseMessageMode 一致（长回复用卡片）", () => {
  const long = "x".repeat(1500);
  assert.equal(chooseMessageMode(long), "interactive");
  assert.equal(effectiveReplyMode(long), "interactive");
  assert.equal(effectiveReplyMode(long, true), "interactive");
});

test("effectiveReplyMode：classicCardFallback=false 时长/复杂回复改走 post", () => {
  const long = "x".repeat(1500);
  assert.equal(effectiveReplyMode(long, false), "post");
  const table = "| a | b |\n|---|---|\n| 1 | 2 |";
  assert.equal(chooseMessageMode(table), "interactive");
  assert.equal(effectiveReplyMode(table, false), "post");
  const code = "说明\n\n```ts\nconst a = 1;\n```";
  assert.equal(effectiveReplyMode(code, false), "post");
});

test("effectiveReplyMode：短文本与普通多行 Markdown 不受 fallback 影响", () => {
  assert.equal(effectiveReplyMode("你好", false), "text");
  assert.equal(effectiveReplyMode("第一行\n**加粗**第二行", false), "post");
  assert.equal(effectiveReplyMode("", false), "text");
});
