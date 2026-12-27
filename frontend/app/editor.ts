export type Region = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
export type Draft = {
  series?: {
    areas?: Record<string, Region[]>;
    shared: boolean;
    items: Placement[];
  };
  title: string;
  product: string;
  background: string;
  x: number;
  y: number;
  scale: number;
  shadow: number;
  version: number;
};
export type Kind = "product" | "background";
export type Asset = {
  mode?: string | null;
  id: string;
  kind: Kind;
  title: string;
  source: "preset" | "api" | "upload";
  created: number;
};
export type Studio = {
  draft: Draft;
  assets: Asset[];
};
export const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const prefix = "/api/v1";
export const src = (key: string) =>
  prefix + "/assets/" + encodeURIComponent(key);
export class StudioError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  signal?: AbortSignal,
): Promise<T> {
  const form = body instanceof FormData;
  const timeout = AbortSignal.timeout(path === "/setup" ? 125000 : 45000);
  let res: Response;
  try {
    res = await fetch(prefix + path, {
      method,
      cache: "no-store",
      headers: {
        "X-Studio": "1",
        ...(!form && body ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    throw Error("本机服务未响应，请检查启动窗口。");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new StudioError(
      res.status,
      err?.error?.message || "操作失败，请重试",
    );
  }
  return path === "/exports" ? ((await res.blob()) as T) : await res.json();
}

export function geometry(d: Draft, a: { width: number; height: number }) {
  const ratio = (1024 * d.scale) / Math.max(a.width, a.height);
  const w = Math.max(1, Math.round(a.width * ratio)),
    h = Math.max(1, Math.round(a.height * ratio));
  return {
    w,
    h,
    x: Math.round(d.x * 1024 - w / 2),
    y: Math.round(d.y * 1024 - h / 2),
  };
}

export type Placement = Pick<
  Draft,
  "product" | "background" | "x" | "y" | "scale" | "shadow"
>;
export function placement({
  product,
  background,
  x,
  y,
  scale,
  shadow,
}: Placement): Placement {
  return { product, background, x, y, scale, shadow };
}
export function items(d: Draft): Placement[] {
  const others = new Map(
    (d.series?.items ?? []).map((item) => [item.product, item]),
  );
  others.set(d.product, placement(d));
  return Array.from(others.values(), (item) =>
    d.series?.shared === false ? item : { ...item, background: d.background },
  );
}
export function switchItem(
  d: Draft,
  id: string,
  extra: string[] = [],
): Partial<Draft> {
  let list = items(d);
  const replaceSamples =
    extra.length > 0 &&
    list.every((item) => ["berry", "citrus", "lime"].includes(item.product));
  if (replaceSamples) list = [];
  const ids = new Set(list.map((i) => i.product));
  for (const key of [...extra, id]) {
    if (ids.has(key)) continue;
    ids.add(key);
    list.push({ ...placement(d), product: key });
  }
  return {
    ...list.find((i) => i.product === id)!,
    ...(replaceSamples && d.title === "气泡水系列 · 主图"
      ? { title: "商品系列 · 主图" }
      : {}),
    series: { ...d.series, shared: d.series?.shared ?? true, items: list },
  };
}
