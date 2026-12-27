import { expect, it } from "vitest";
import { beginEditing, editHistory, sameDraft } from "./history";
import { items, placement, type Draft } from "./editor";

const draft: Draft = {
  title: "夏季系列",
  version: 3,
  product: "a",
  background: "blue",
  x: 0.5,
  y: 0.5,
  shadow: 20,
  scale: 0.6,
};
const pair = {
  ...draft,
  series: {
    shared: false,
    items: [
      placement(draft),
      { ...placement(draft), product: "b", background: "cream" },
    ],
  },
};
const start = beginEditing(pair);
const move = { type: "edit", patch: { x: 0.2 }, continuous: true } as const;

it("groups dragging into one undo and separates subsequent gestures", () => {
  const first = editHistory(start, move);
  const last = editHistory(first, { ...move, patch: { x: 0.4 } });
  expect(last.past).toHaveLength(1);
  const next = editHistory(editHistory(last, { type: "boundary" }), move);
  expect(editHistory(next, { type: "undo" }).draft.x).toBe(0.4);
});
it("does not discard redo on focus, no-op edits or product navigation", () => {
  const undone = editHistory(editHistory(start, move), { type: "undo" });
  const focused = editHistory(undone, { type: "boundary" });
  const unchanged = editHistory(focused, { ...move, patch: { x: 0.5 } });
  const other = editHistory(unchanged, { type: "browse", id: "b" });
  expect(other.draft.background).toBe("cream");
  expect(other.past).toHaveLength(0);
  expect(editHistory(other, { type: "redo" }).draft.x).toBe(0.2);
});
it("undo and redo after a save retain the server version", () => {
  const moved = editHistory(start, move);
  const saved = editHistory(moved, {
    type: "saved",
    draft: { ...moved.draft, version: 4 },
  });
  const back = editHistory(saved, { type: "undo" });
  expect(back.draft.version).toBe(4);
  expect(sameDraft(back.draft, pair)).toBe(true);
  expect(editHistory(back, { type: "redo" }).draft).toEqual(saved.draft);
});
it("restores the pending local edit on undo after loading another window's revision", () => {
  const local = editHistory(start, move);
  const latest = { ...pair, version: 8, title: "另一窗口" };
  const resolved = editHistory(local, { type: "load", draft: latest });
  expect(resolved.draft).toEqual(latest);
  expect(editHistory(resolved, { type: "undo" }).draft).toEqual({
    ...local.draft,
    version: 8,
  });
});
it("undo of merging backgrounds recovers individual scenes", () => {
  const merged = editHistory(start, {
    type: "edit",
    continuous: false,
    patch: { series: { ...pair.series, shared: true } },
  });
  expect(items(merged.draft).map((p) => p.background)).toEqual([
    "blue",
    "blue",
  ]);
  const back = editHistory(merged, { type: "undo" });
  expect(items(back.draft).map((p) => p.background)).toEqual(["blue", "cream"]);
});
it("a new edit invalidates redo, and history stays bounded", () => {
  let state = start;
  for (let i = 0; i < 55; i++)
    state = editHistory(state, {
      type: "edit",
      patch: { shadow: i },
      continuous: false,
    });
  expect(state.past.length).toBe(40);
  const branched = editHistory(editHistory(state, { type: "undo" }), move);
  expect(branched.future.length).toBe(0);
});
