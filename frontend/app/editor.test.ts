import { expect, it } from "vitest";
import { clamp, geometry, items, switchItem, placement } from "./editor";
const draft = {
  title: "作品",
  product: "a",
  background: "b",
  x: 0.5,
  y: 0.5,
  scale: 0.5,
  shadow: 40,
  version: 1,
};
it("portrait object stays proportional", () =>
  expect(geometry(draft, { width: 100, height: 200 })).toEqual({
    x: 384,
    y: 256,
    w: 256,
    h: 512,
  }));
it("clamps movement", () => expect([clamp(-1), clamp(2)]).toEqual([0, 1]));
it("保留旧图作为普通本机背景", () =>
  expect(placement({ ...draft, background: "historical" }).background).toBe(
    "historical",
  ));

it("preserves a protected product and its background when switching between SKUs", () => {
  const areas = { a: [{ left: 0.1, top: 0.2, right: 0.8, bottom: 0.6 }] };
  const group = {
    ...draft,
    series: { areas, shared: false, items: [placement(draft)] },
  };
  const second = {
    ...group,
    ...switchItem(group, "other"),
    background: "otherScene",
    x: 0.2,
  };
  const first = { ...second, ...switchItem(second, "a") };
  expect(first.background).toBe("b");
  expect(first.x).toBe(0.5);
  expect(first.series?.areas).toEqual(areas);
  expect(items(first).map((i) => i.background)).toEqual(["b", "otherScene"]);
});

it("keeps a shared scene and independent product positions", () => {
  const second = {
    ...draft,
    ...switchItem(draft, "other"),
    background: "new",
    x: 0.25,
  };
  expect(items(second).map((i) => [i.background, i.x])).toEqual([
    ["new", 0.5],
    ["new", 0.25],
  ]);
});

it("does not include example products in the first real import", () => {
  const sample = { ...draft, product: "berry" };
  const picked = { ...sample, ...switchItem(sample, "one", ["one", "two"]) };
  expect(items(picked).map((i) => i.product)).toEqual(["one", "two"]);
});

it("resets the sample title without copying file names or replacing custom titles", () => {
  const sample = { ...draft, product: "berry", title: "气泡水系列 · 主图" };
  expect(switchItem(sample, "one", ["one"]).title).toBe("商品系列 · 主图");
  const named = { ...sample, title: "春季系列" };
  expect({ ...named, ...switchItem(named, "one", ["one"]) }.title).toBe(named.title);
});
