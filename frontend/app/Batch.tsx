"use client";
import { useState, useEffect, useRef } from "react";
import {
  Check,
  Boxes,
  ScanSearch,
  LoaderCircle,
  RefreshCcw,
  X,
  ListChecks,
} from "lucide-react";
import Review from "./Review";
import { api, src, prefix, Asset, Draft, items } from "./editor";
const preset = [
  ["1:1", 1024, 1024],
  ["3:4", 1080, 1440],
  ["4:5", 1080, 1350],
  ["9:16", 1080, 1920],
  ["16:9", 1920, 1080],
] as const;
type Order = {
  id: string;
  title: string;
  version: number;
  created: number;
  total: number;
  done: number;
  failed: number;
  issues: { seq: number; message: string }[];
};
export type TaskMode = "start" | "list" | null;
type Props = {
  mode: TaskMode;
  setMode: (m: TaskMode) => void;
  d: Draft;
  assets: Asset[];
  persist: () => Promise<number>;
  busy: boolean;
  notify: (msg: string) => void;
  edit: (id: string) => void;
};
const pending = (b: Order) => b.done + b.failed < b.total;
const error = (e: unknown) => (e instanceof Error ? e.message : "本地操作失败");
export default function Batch({
  mode,
  setMode,
  d,
  assets,
  persist,
  busy,
  notify,
  edit,
}: Props) {
  const [review, inspect] = useState<string>();
  const [jobs, setJobs] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [readError, setReadError] = useState("");
  const [revision, refreshNow] = useState(0);
  const [selected, select] = useState<string[]>([]),
    [ratios, setRatios] = useState<ReadonlyArray<number>>([0, 1, 2, 3, 4]);
  const [custom, customize] = useState(false),
    [width, setWidth] = useState("1200"),
    [height, setHeight] = useState("1500");
  const [sending, setSending] = useState(false),
    [warning, warn] = useState("");
  const dlg = useRef<HTMLDialogElement>(null),
    token = useRef("");
  const active = jobs.filter(pending);
  const running = active.length > 0;
  const series = items(d);
  const pool = new Map(assets.map((a) => [a.id, a]));
  const sizes: [number, number][] = ratios.map((i) => [
    preset[i][1],
    preset[i][2],
  ]);
  const duplicate = sizes.some(([w, h]) => w === +width && h === +height);
  if (custom) sizes.push([+width, +height]);
  const invalid =
    custom &&
    (![+width, +height].every(
      (n) => Number.isInteger(n) && n >= 64 && n <= 4096,
    ) ||
      duplicate);
  const count = selected.length * sizes.length;
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let inFlight = false;
    let failures = 0;
    const refresh = async () => {
      if (inFlight || controller.signal.aborted) return;
      clearTimeout(timer);
      if (document.hidden) return;
      inFlight = true;
      try {
        const list = await api<Order[]>(
          "/batches",
          undefined,
          "GET",
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setJobs(list);
          setLoaded(true);
          setReadError("");
          failures = 0;
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setReadError(error(e));
          failures++;
        }
      } finally {
        inFlight = false;
        if (
          !controller.signal.aborted &&
          !document.hidden &&
          (running || mode === "list")
        )
          timer = window.setTimeout(
            refresh,
            failures
              ? Math.min(30000, 2000 * 2 ** failures)
              : running
                ? 1600
                : 8000,
          );
      }
    };
    if (!sending) void refresh();
    const resume = () => {
      if (!sending) void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [running, mode, revision, sending]);
  useEffect(() => {
    if (mode) dlg.current?.showModal();
    else dlg.current?.close();
  }, [mode]);
  function open(view: Exclude<TaskMode, null>) {
    select(series.map((p) => p.product));
    warn("");
    token.current = crypto.randomUUID();
    setMode(view);
  }
  async function send() {
    if (!count || invalid || sending) return;
    warn("");
    setSending(true);
    try {
      const version = await persist();
      const row = await api<Order>("/batches", {
        version,
        confirmed: true,
        products: selected,
        sizes,
        token: token.current,
      });
      setJobs((old) => [row, ...old.filter((r) => r.id !== row.id)]);
      setMode("list");
    } catch (e) {
      warn(error(e));
    } finally {
      setSending(false);
    }
  }
  async function retry(id: string, seq?: number) {
    setSending(true);
    warn("");
    try {
      const row = await api<Order>("/batches/" + id + "/retry", { seq });
      setJobs((old) => old.map((r) => (r.id === id ? row : r)));
    } catch (e) {
      warn(error(e));
    } finally {
      setSending(false);
    }
  }
  function download(ready: number, missing: number[]) {
    if (!review || !ready) return;
    const link = document.createElement("a");
    link.href =
      prefix +
      "/batches/" +
      review +
      "/archive?expected=" +
      ready +
      (missing.length ? "&partial=true&missing=" + missing.join(",") : "");
    link.download = "商品图-" + review.slice(0, 8) + ".zip";
    link.target = "_blank";
    link.rel = "noopener";
    link.click();
    inspect(undefined);
    setMode("list");
  }
  const current = active.at(-1);
  return (
    <>
      <button
        className="queueBtn"
        disabled={busy}
        title="批量导出任务"
        onClick={() => open("list")}
        aria-label="任务"
      >
        {current ? (
          <>
            <LoaderCircle className="spin" />
            {current.done + current.failed}/{current.total}
          </>
        ) : (
          <>
            <ListChecks />
            <span>任务</span>
          </>
        )}
      </button>
      <button
        disabled={busy}
        className="batchBtn"
        onClick={() => open("start")}
      >
        <Boxes />
        批量<span>导出</span>
      </button>
      {review && (
        <Review
          source={review}
          close={() => {
            inspect(undefined);
            setMode("list");
          }}
          edit={(id) => {
            inspect(undefined);
            edit(id);
          }}
          deliver={download}
        />
      )}
      <dialog
        ref={dlg}
        aria-label={mode === "start" ? "批量导出" : "任务"}
        className={mode === "start" ? "batchDialog" : "batchDialog taskDrawer"}
        onClick={(e) => {
          if (!sending && e.target === e.currentTarget) setMode(null);
        }}
        onCancel={(e) => {
          if (sending) e.preventDefault();
          else setMode(null);
        }}
      >
        <div className="modal">
          <h2>
            {mode === "start" ? (
              "批量导出"
            ) : (
              <>
                <ListChecks />
                批量导出任务
              </>
            )}
            <span className="grow" />
            <button
              aria-label="关闭"
              disabled={sending}
              onClick={() => setMode(null)}
            >
              <X />
            </button>
          </h2>
          {mode === "start" && (
            <>
              <div className="subhead">
                本系列 · 已选 {selected.length} / {series.length} 款
                <button
                  onClick={() =>
                    select(
                      selected.length === series.length
                        ? []
                        : series.map((p) => p.product),
                    )
                  }
                >
                  {selected.length === series.length ? "取消全选" : "全选商品"}
                </button>
              </div>
              <div className="skuGrid">
                {series.map(({ product, background }) => {
                  const on = selected.includes(product);
                  return (
                    <button
                      key={product}
                      aria-pressed={on}
                      onClick={() =>
                        select(
                          on
                            ? selected.filter((s) => s !== product)
                            : [...selected, product],
                        )
                      }
                    >
                      <span
                        className="sample"
                        style={{
                          backgroundImage: "url(" + src(background) + ")",
                        }}
                      >
                        <span
                          style={{
                            backgroundImage: "url(" + src(product) + ")",
                          }}
                        />
                      </span>
                      <span className="cuttext">
                        {pool.get(product)?.title}
                      </span>
                      {on && <Check size={15} />}
                    </button>
                  );
                })}
              </div>
              <div className="subhead">
                输出规格{" "}
                <button
                  onClick={() =>
                    setRatios(ratios.length === 5 ? [] : [0, 1, 2, 3, 4])
                  }
                >
                  {ratios.length === 5 ? "取消预设" : "选全部预设"}
                </button>
              </div>
              <div className="ratios">
                {preset.map(([title, w, h], i) => (
                  <button
                    key={title}
                    aria-pressed={ratios.includes(i)}
                    onClick={() =>
                      setRatios(
                        ratios.includes(i)
                          ? ratios.filter((j) => j !== i)
                          : [...ratios, i],
                      )
                    }
                  >
                    <i
                      style={{
                        width: (22 * w) / Math.max(w, h),
                        height: (22 * h) / Math.max(w, h),
                      }}
                    />
                    {title}
                    <small>
                      {w}×{h}
                    </small>
                  </button>
                ))}
              </div>
              <div className="customSize">
                <label>
                  <input
                    type="checkbox"
                    checked={custom}
                    onChange={(e) => customize(e.target.checked)}
                  />
                  自定义尺寸
                </label>
                <input
                  type="number"
                  aria-label="宽度"
                  value={width}
                  onFocus={() => customize(true)}
                  onChange={(e) => setWidth(e.target.value)}
                />{" "}
                ×
                <input
                  type="number"
                  aria-label="高度"
                  value={height}
                  onFocus={() => customize(true)}
                  onChange={(e) => setHeight(e.target.value)}
                />{" "}
                px
              </div>
              {invalid && (
                <p role="alert">
                  {duplicate
                    ? "已选择相同尺寸，请勿重复添加。"
                    : "每边请输入 64 至 4096 的整数。"}
                </p>
              )}
              <p>
                按短边等比适配商品，背景居中裁切。提交后仍可继续编辑，已排队的图片保持当前构图。合成完成后，在任务中预览、质检并下载。
              </p>
              <div className="summary">
                <div>
                  <strong>
                    {selected.length} 款 × {sizes.length} 种 = {count} 张
                  </strong>
                  <small>本机合成 · PNG + 交付清单</small>
                </div>
                <button
                  className="dark"
                  disabled={!count || invalid || sending}
                  onClick={send}
                >
                  {sending ? "提交中…" : "确认批量导出"}
                </button>
              </div>
            </>
          )}
          {mode === "list" && (
            <>
              {readError && (
                <div role="alert">
                  {readError}
                  <button onClick={() => refreshNow((n) => n + 1)}>
                    刷新导出任务
                  </button>
                </div>
              )}
              {!loaded && !readError && <p role="status">正在读取导出任务…</p>}
              {loaded && !readError && !jobs.length && (
                <p>暂无导出任务。选择商品和尺寸，即可在本机批量出图。</p>
              )}
              {jobs.map((b) => (
                <div key={b.id} className="jobrow">
                  <div className="subhead">
                    <strong className="cuttext">
                      {b.title} · v{b.version}
                    </strong>
                    <small>
                      {new Date(b.created * 1000).toLocaleString("zh-CN")}
                    </small>
                  </div>
                  <progress max={b.total} value={b.done + b.failed} />
                  <div className="result">
                    <span>
                      {pending(b)
                        ? "排队 / 合成中"
                        : b.failed
                          ? b.done
                            ? "部分未完成"
                            : "全部失败"
                          : "已完成"}{" "}
                      · {b.done}/{b.total}
                    </span>
                    {!pending(b) && b.failed > 0 && (
                      <button onClick={() => retry(b.id)} disabled={sending}>
                        <RefreshCcw size={14} />
                        重试 {b.failed} 项
                      </button>
                    )}
                    {!pending(b) && (
                      <button
                        onClick={() => {
                          setMode(null);
                          inspect(b.id);
                        }}
                        className="dark"
                      >
                        <ScanSearch size={15} />
                        质检与交付
                      </button>
                    )}
                  </div>
                  {b.failed > 0 && (
                    <details className="issues" open={b.failed <= 3}>
                      <summary>失败明细 · {b.failed} 项</summary>
                      {b.issues.map(({ seq, message }) => (
                        <div className="issue" key={seq}>
                          <span>{message}</span>
                          {!pending(b) && (
                            <button
                              disabled={sending}
                              onClick={() => retry(b.id, seq)}
                            >
                              重试此张
                            </button>
                          )}
                        </div>
                      ))}
                    </details>
                  )}
                </div>
              ))}
              <div className="actions">
                <button onClick={() => open("start")}>新建批次</button>
                <button className="dark" onClick={() => setMode(null)}>
                  继续编辑
                </button>
              </div>
            </>
          )}
          {warning && <p role="alert">{warning}</p>}
        </div>
      </dialog>
    </>
  );
}
