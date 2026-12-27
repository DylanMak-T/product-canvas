import { expect, it } from "vitest";
import { type Check, match, groupProducts } from "./reviewModel";

const item: Check = {
  seq: 1,
  sku: "sku",
  product: "a",
  target: [800, 900],
  actual: [800, 900],
  background: "blue",
  fill: null,
  center: null,
  compared: true,
  series_issues: [],
  hints: [],
  failure: "",
  fidelity: null,
};
const fidelity = {
  regions: [{}],
  compared: 20,
  excluded: 0,
  clipped: 0,
  changed: 0,
  empty: [],
  unavailable: "",
  status: "保护区一致",
};
it("区分未设保护区、部分覆盖和像素差异", () => {
  expect(match(item, "未完整比对")).toBe(true);
  expect(match({ ...item, fidelity }, "未完整比对")).toBe(false);
  expect(
    match({ ...item, fidelity: { ...fidelity, excluded: 1 } }, "未完整比对"),
  ).toBe(true);
  expect(
    match({ ...item, fidelity: { ...fidelity, empty: [1] } }, "未完整比对"),
  ).toBe(true);
  expect(
    match({ ...item, fidelity: { ...fidelity, changed: 2 } }, "保真差异"),
  ).toBe(true);
});
it("缺项不算未完整比对或系列差异", () => {
  const missing = { ...item, failure: "不可读取" };
  expect(match(missing, "缺项")).toBe(true);
  expect(match(missing, "未完整比对")).toBe(false);
  expect(match(missing, "系列差异")).toBe(false);
});
it("系列差异按字段筛选，普通建议不会混入", () => {
  const note: Check = { ...item, hints: [{ level: "优化", text: "系列背景" }] };
  expect(match(note, "优化")).toBe(true);
  expect(match(note, "系列差异")).toBe(false);
  expect(match({ ...item, series_issues: ["背景"] }, "系列差异")).toBe(true);
});
it("同名商品按 ID 分行，横竖规格和缺项各归其位", () => {
  const rows = groupProducts([
    item,
    { ...item, product: "b", seq: 2 },
    { ...item, target: [900, 800], seq: 3, failure: "缺图" },
  ]);
  expect(rows).toHaveLength(2);
  expect(rows[0].get("900 × 800")?.failure).toBe("缺图");
  expect(rows[1].get("800 × 900")?.seq).toBe(2);
});
