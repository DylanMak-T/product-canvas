export type Check = {
  fidelity: null | {
    status: string;
    regions: unknown[];
    compared: number;
    changed: number;
    clipped: number;
    excluded: number;
    unavailable: string;
    empty: number[];
  };
  seq: number;
  sku: string;
  product: string;
  background: string;
  target: [number, number];
  actual: [number, number] | null;
  fill: number | null;
  hints: { level: "严重" | "一般" | "优化"; text: string }[];
  failure: string;
  center: [number, number] | null;
  series_issues: ("背景" | "中心" | "占比")[];
  compared: boolean;
};
export const percent = (n: number) => Math.round(n * 1000) / 10 + "%";
export const dimension = (i: Check) => i.target.join(" × ");
export const filters = [
  "全部",
  "有提示",
  "严重",
  "一般",
  "优化",
  "系列差异",
  "保真差异",
  "未完整比对",
  "缺项",
];

export function match(item: Check, filter: string) {
  if (filter === "全部") return true;
  if (item.failure) return filter === "缺项";
  const f = item.fidelity;
  if (filter === "未完整比对")
    return (
      !f ||
      !!(
        f.unavailable ||
        !f.compared ||
        f.empty.length ||
        f.excluded ||
        f.clipped
      )
    );
  if (filter === "保真差异") return !!f?.changed;
  if (filter === "系列差异") return !!item.series_issues?.length;
  if (filter === "有提示") return !!item.hints.length;
  return item.hints.some((h) => h.level === filter);
}

export function groupProducts(checks: Check[]) {
  const groups = new Map<string, Map<string, Check>>();
  for (const i of checks) {
    if (!groups.has(i.product)) groups.set(i.product, new Map());
    groups.get(i.product)?.set(dimension(i), i);
  }
  return Array.from(groups.values());
}
