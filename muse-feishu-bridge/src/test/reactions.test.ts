/** 思考表情持久化（ReactionStore）：跨重启可移除、移除后重推不重加、墓碑过期。不连网。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ReactionStore, REACTION_CLEARED_TTL_MS } from "../state.js";

async function tmpStore(now: () => number = Date.now): Promise<{ store: ReactionStore; path: string }> {
  const dir = await mkdtemp(join(tmpdir(), "mfb-reactions-"));
  const path = join(dir, "reactions.json");
  const store = new ReactionStore(path, now);
  store.loadSync();
  return { store, path };
}

test("加过表情后 shouldAdd 为 false，登记的 reaction_id 可取回", async () => {
  const { store } = await tmpStore();
  assert.equal(store.shouldAdd("om_1"), true);
  store.markAdded("om_1", "r_1");
  assert.equal(store.shouldAdd("om_1"), false);
  assert.equal(store.reactionId("om_1"), "r_1");
});

test("移除后落墓碑：重推同一条消息不会再加表情", async () => {
  const { store } = await tmpStore();
  store.markAdded("om_1", "r_1");
  store.markCleared("om_1");
  assert.equal(store.reactionId("om_1"), undefined);
  assert.equal(store.shouldAdd("om_1"), false, "墓碑未过期时不重加");
});

test("没加过表情就 markCleared 也落墓碑（回复先于表情 API 落定的竞态兜底）", async () => {
  const { store } = await tmpStore();
  store.markCleared("om_fast");
  assert.equal(store.shouldAdd("om_fast"), false);
});

test("状态跨重启保留：新进程能拿到 reaction_id 移除、墓碑仍拦重加", async () => {
  const { store, path } = await tmpStore();
  store.markAdded("om_pending", "r_pending");
  store.markAdded("om_done", "r_done");
  store.markCleared("om_done");
  await store.persist();

  const restarted = new ReactionStore(path);
  restarted.loadSync();
  assert.equal(restarted.reactionId("om_pending"), "r_pending", "重启后仍可移除未清的表情");
  assert.equal(restarted.shouldAdd("om_pending"), false);
  assert.equal(restarted.shouldAdd("om_done"), false, "重启后墓碑仍有效");
});

test("墓碑过期后允许再加（超长窗口外的同 id 不再被旧墓碑拦住）", async () => {
  let t = 1_000_000;
  const { store } = await tmpStore(() => t);
  store.markCleared("om_1");
  assert.equal(store.shouldAdd("om_1"), false);
  t += REACTION_CLEARED_TTL_MS + 1;
  assert.equal(store.shouldAdd("om_1"), true);
});

test("path 为 null 时只记内存、不落盘也不报错", async () => {
  const store = new ReactionStore(null);
  store.loadSync();
  store.markAdded("om_1", "r_1");
  await store.persist();
  assert.equal(store.reactionId("om_1"), "r_1");
});
