"use client";
import { useState, useEffect, useRef } from "react";
import {
  ArrowDownToLine,
  Columns3,
  ClipboardList,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  LoaderCircle,
  ScanSearch,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api, Draft, prefix, src } from "./editor";

import {
  type Check,
  percent,
  dimension,
  filters,
  match,
  groupProducts,
} from "./reviewModel";
import { SeriesView, DeliveryView } from "./ReviewViews";
type Report = {
  title: string;
  version: number;
  checks: Check[];
  preview: string | null;
  overlay: string | null;
  thresholds: {
    min_short: number;
    min_fill: number;
    max_fill: number;
    margin: number;
    upscale: number;
    center_delta: number;
    fill_delta: number;
  };
};
type Props = {
  source: Draft | string;
  protect?: () => void;
  close: () => void;
  edit: (product: string) => void;
  deliver: (ready: number, missing: number[]) => void;
};
function Preview({ url, label }: { url: string; label: string }) {
  const [zoom, setZoom] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className={"proofImage" + (zoom ? " enlarged" : "")}>
      {error ? (
        <span role="alert">图片读取失败，请返回重新检查</span>
      ) : (
        <>
          {/* Local authenticated image with native pixel inspection. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt={label} src={url} onError={() => setError(true)} />
          <button
            onClick={() => setZoom(!zoom)}
            aria-label={zoom ? "适应窗口" : "查看原始像素"}
          >
            {zoom ? <ZoomOut /> : <ZoomIn />}
            {zoom ? "适应" : "1:1"}
          </button>
        </>
      )}
    </div>
  );
}
export default function Review({
  source,
  close,
  edit,
  deliver,
  protect,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("全部");
  const [mode, setMode] = useState<"逐张检查" | "系列对比" | "交付清单">(
    "逐张检查",
  );
  const [confirmed, confirm] = useState(false);
  const [product, setProduct] = useState("");
  const [size, setSize] = useState("");
  const [seriesSize, resize] = useState("");
  const [seq, pick] = useState(0);
  const [view, setView] = useState<"result" | "original" | "diff">("result");
  const original = view === "original";
  const diff = view === "diff";
  const batch = typeof source === "string";
  const path = batch ? "/batches/" + source : "";
  useEffect(() => {
    dialog.current?.showModal();
    let live = true;
    api<Report>(
      path + "/review",
      typeof source === "string" ? undefined : source,
    )
      .then((r) => {
        if (live) setReport(r);
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : "质检暂时不可用");
      });
    return () => {
      live = false;
    };
  }, [source, path]);
  const checks = report?.checks ?? [];
  const sizes = [...new Set(checks.map(dimension))];
  const scoped = checks.filter(
    (i) =>
      (!product || i.product === product) && (!size || dimension(i) === size),
  );
  const rows = scoped.filter((i) => match(i, filter));
  const item = rows.find((i) => i.seq === seq) ?? rows[0];
  const f = item?.fidelity;
  const canView = !!f && !f.unavailable && (batch || !!report?.overlay);
  const index = rows.indexOf(item);
  const missing = checks.filter((i) => i.failure).map((i) => i.seq);
  const failed = missing.length,
    ready = checks.length - failed;
  const flagged = checks.filter((i) => i.hints.length).length;
  const url = (i: Check) =>
    report?.preview ?? prefix + path + "/images/" + i.seq;
  const limit = report?.thresholds;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [item?.seq, mode]);
  function changeMode(next: typeof mode) {
    if (mode === "逐张检查" && next === "系列对比" && item)
      resize(dimension(item));
    if (next !== "交付清单") confirm(false);
    setMode(next);
  }
  function reset() {
    setFilter("全部");
    setProduct("");
    setSize("");
    setView("result");
  }
  function open(i: Check) {
    reset();
    select(i);
    dialog.current
      ?.querySelector<HTMLButtonElement>(".reviewNav button")
      ?.focus();
    changeMode("逐张检查");
  }
  function select(i: Check) {
    pick(i.seq);
    setView("result");
  }
  return (
    <dialog
      className="proof"
      aria-labelledby="proofTitle"
      ref={dialog}
      onCancel={close}
      onKeyDown={(e) => {
        if (
          mode !== "逐张检查" ||
          !item ||
          e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLInputElement ||
          (e.target instanceof Element && e.target.closest(".enlarged"))
        )
          return;
        if (e.key === "ArrowRight" && index + 1 < rows.length)
          select(rows[index + 1]);
        if (e.key === "ArrowLeft" && index > 0) select(rows[index - 1]);
      }}
    >
      <div className="proofHead">
        <ScanSearch size={21} />
        <h2 id="proofTitle">质检与交付</h2>
        <span className="cuttext">
          {report?.title}
          {batch && report ? " · v" + report.version : ""}
        </span>
        <div className="grow" />
        <button aria-label="关闭质检" onClick={close}>
          <X />
        </button>
      </div>
      {error ? (
        <div className="proofWait" role="alert">
          <FileWarning />
          {error}
          <button className="dark" onClick={close}>
            返回
          </button>
        </div>
      ) : !report || !limit ? (
        <div className="proofWait" role="status">
          <LoaderCircle className="spin" />
          正在本机核对商品和尺寸…
        </div>
      ) : (
        <>
          {batch && (
            <div className="reviewNav">
              {(["逐张检查", "系列对比", "交付清单"] as const).map(
                (label, k) => {
                  const Icon = [ScanSearch, Columns3, ClipboardList][k];
                  return (
                    <button
                      key={label}
                      aria-pressed={mode === label}
                      onClick={() => changeMode(label)}
                    >
                      <Icon size={16} />
                      {label}
                    </button>
                  );
                },
              )}
            </div>
          )}
          <div className="proofScroll" key={mode}>
            {mode === "系列对比" ? (
              <SeriesView
                checks={checks}
                sizes={sizes}
                open={open}
                size={seriesSize || sizes[0]}
                resize={resize}
                url={url}
              />
            ) : mode === "交付清单" ? (
              <DeliveryView
                checks={checks}
                sizes={sizes}
                open={open}
                confirm={confirm}
                confirmed={confirmed}
              />
            ) : (
              <>
                {batch && (
                  <>
                    <div className="reviewFilters">
                      <select
                        aria-label="筛选款号"
                        value={product}
                        onChange={(e) => {
                          setProduct(e.target.value);
                          setView("result");
                          pick(0);
                        }}
                      >
                        <option value="">全部款号</option>
                        {groupProducts(checks).map((row) => {
                          const i = row.values().next().value!;
                          return (
                            <option key={i.product} value={i.product}>
                              {i.sku}
                            </option>
                          );
                        })}
                      </select>
                      <select
                        aria-label="筛选尺寸"
                        value={size}
                        onChange={(e) => {
                          setSize(e.target.value);
                          setView("result");
                          pick(0);
                        }}
                      >
                        <option value="">全部尺寸</option>
                        {sizes.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                      <button
                        disabled={!product && !size && filter === "全部"}
                        onClick={reset}
                      >
                        重置
                      </button>
                    </div>
                    <div className="proofTabs">
                      {filters.map((f) => {
                        const count = scoped.filter((i) => match(i, f)).length;
                        return (
                          <button
                            key={f}
                            disabled={!count}
                            aria-pressed={filter === f}
                            onClick={() => {
                              setFilter(f);
                              pick(0);
                              setView("result");
                            }}
                          >
                            {f}{" "}
                            {f === "系列差异" &&
                            scoped.some((i) => !i.series_issues)
                              ? "—"
                              : count}
                          </button>
                        );
                      })}
                    </div>
                    {!item && (
                      <div className="proofWait">
                        当前条件下没有匹配的图片
                        <button className="dark" onClick={reset}>
                          清除筛选
                        </button>
                      </div>
                    )}
                  </>
                )}
                {item && (
                  <div className="proofBody">
                    <div className="proofScene">
                      <div className="proofSwitch">
                        <button
                          aria-pressed={view === "result"}
                          onClick={() => setView("result")}
                        >
                          成品
                        </button>
                        <button
                          aria-pressed={original}
                          onClick={() => setView("original")}
                        >
                          商品原图
                        </button>
                        {canView && (
                          <button
                            aria-pressed={diff}
                            onClick={() => setView("diff")}
                          >
                            差异图
                          </button>
                        )}
                        <span className="grow" />
                        {batch && (
                          <>
                            <button
                              aria-label="上一张"
                              disabled={!index}
                              onClick={() => select(rows[index - 1])}
                            >
                              <ChevronLeft />
                            </button>
                            {index + 1} / {rows.length}
                            <button
                              aria-label="下一张"
                              disabled={index + 1 === rows.length}
                              onClick={() => select(rows[index + 1])}
                            >
                              <ChevronRight />
                            </button>
                          </>
                        )}
                      </div>
                      {!original && item.failure ? (
                        <div className="proofImage">
                          <FileWarning />
                          本项暂无成品
                        </div>
                      ) : (
                        <Preview
                          key={item.seq + view}
                          url={
                            original
                              ? src(item.product) + "/original"
                              : diff
                                ? (report.overlay ?? url(item) + "?diff=true")
                                : url(item)
                          }
                          label={
                            original
                              ? "商品原图"
                              : diff
                                ? "保护区差异图"
                                : item.sku + "成品"
                          }
                        />
                      )}
                      {diff && (
                        <div className="diffKey">
                          <i />
                          保护区边界
                          <i />
                          差异像素 · 可用 1:1 查看
                        </div>
                      )}
                      {batch && (
                        <div className="proofStrip" ref={strip}>
                          {rows.map((i) => (
                            <button
                              key={i.seq}
                              title={i.sku + " · " + i.target.join(" × ")}
                              onClick={() => select(i)}
                              aria-pressed={i.seq === item.seq}
                              aria-label={i.sku + " " + i.target.join("×")}
                            >
                              {i.failure ? (
                                <FileWarning />
                              ) : (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  loading="lazy"
                                  src={url(i) + "?thumb=true"}
                                  alt=""
                                />
                              )}
                              {(i.failure || i.hints.length > 0) && (
                                <i
                                  data-level={
                                    i.failure ? "严重" : i.hints[0].level
                                  }
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="proofInfo">
                      <h3>{item.sku}</h3>
                      <dl>
                        <div>
                          <dt>目标规格</dt>
                          <dd>{item.target.join(" × ")} px</dd>
                        </div>
                        <div>
                          <dt>成品实测</dt>
                          <dd>
                            {!item.failure && item.actual
                              ? item.actual.join(" × ") + " px"
                              : "无可用文件"}
                          </dd>
                        </div>
                        <div>
                          <dt>主体占比</dt>
                          <dd>
                            {item.fill === null ? "未测量" : percent(item.fill)}
                          </dd>
                        </div>
                        <div>
                          <dt>系列比较</dt>
                          <dd>
                            {item.series_issues?.length
                              ? item.series_issues.join("、") + "差异"
                              : item.compared
                                ? "同规格已比较"
                                : "不适用"}
                          </dd>
                        </div>
                      </dl>
                      {!item.failure && (
                        <div className="guardStatus">
                          <div>
                            <strong>
                              商品保真
                              {f ? " · " + f.regions.length + " 个框" : ""}
                            </strong>
                            {protect && (
                              <button onClick={protect}>
                                {f ? "修改保护区" : "设置保护区"}
                              </button>
                            )}
                          </div>
                          {!f ? (
                            <span>未设置保护区，未做像素比对。</span>
                          ) : (
                            <>
                              <div
                                className={
                                  f.changed || f.clipped || f.unavailable
                                    ? "guardWarn"
                                    : ""
                                }
                              >
                                {f.status}
                                {canView && (
                                  <button
                                    onClick={() =>
                                      setView(diff ? "result" : "diff")
                                    }
                                  >
                                    {diff ? "查看成品" : "查看差异"}
                                  </button>
                                )}
                              </div>
                              {!f.unavailable && (
                                <span>
                                  已比 {f.compared.toLocaleString()} px
                                  {f.compared > 0
                                    ? " · 差异 " +
                                      f.changed.toLocaleString() +
                                      " px"
                                    : ""}
                                  {f.excluded > 0 && (
                                    <>
                                      <br />
                                      跳过透明及半透明{" "}
                                      {f.excluded.toLocaleString()} px
                                    </>
                                  )}
                                  {f.clipped > 0 && (
                                    <>
                                      <br />
                                      越界 {f.clipped.toLocaleString()} px
                                    </>
                                  )}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {item.failure ? (
                        <div className="proofHint">
                          <b data-level="严重">缺项</b>
                          {item.failure}，可从任务列表重试。
                        </div>
                      ) : item.hints.length ? (
                        item.hints.map((h) => (
                          <div key={h.text} className="proofHint">
                            <b data-level={h.level}>{h.level}</b>
                            {h.text}
                          </div>
                        ))
                      ) : (
                        <div className="proofOK">
                          <CheckCircle2 size={16} />
                          未触发本地规则
                        </div>
                      )}
                      <p>
                        AI
                        质检未启用。请对照原图核对包装文字、颜色、边缘和光影。
                      </p>
                      <details>
                        <summary>查看本地规则 · 体验值</summary>
                        <p>
                          占比按主体长边与画布短边计算，建议{" "}
                          {percent(limit.min_fill)} 至 {percent(limit.max_fill)}
                          。边距小于 {percent(limit.margin)}、短边低于{" "}
                          {limit.min_short} px 或素材放大超过 {limit.upscale}{" "}
                          倍时提示。只比较相同规格的背景和构图，中心偏差超过{" "}
                          {percent(limit.center_delta)} 或占比相差超过{" "}
                          {percent(limit.fill_delta)}{" "}
                          时提示。你可以保留当前效果。
                        </p>
                      </details>
                      <button
                        className="proofEdit"
                        onClick={() => edit(item.product)}
                      >
                        {batch ? "回到画布调整此款" : "返回画布调整"}
                      </button>
                      {batch && (
                        <small>
                          调整当前草稿后请重新提交。此批成品保持原样。
                        </small>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="proofFoot">
            <div>
              <strong>
                {batch
                  ? "可交付 " + ready + " / " + checks.length + " 张"
                  : "单张 PNG"}
                {failed
                  ? " · 缺 " + failed + " 张"
                  : flagged
                    ? " · " + flagged + " 张有提示"
                    : ""}
              </strong>
              <small>
                {batch
                  ? mode === "交付清单"
                    ? "包含全部可用成品、交付清单和质检报告"
                    : "筛选仅用于预览，交付按整批计算"
                  : "ZIP 包含成品和带质检结果的清单"}
              </small>
            </div>
            <div className="grow" />
            <button onClick={close}>{batch ? "返回任务" : "取消"}</button>
            {batch && mode !== "交付清单" ? (
              <button className="dark" onClick={() => changeMode("交付清单")}>
                <ClipboardList />
                核对交付
              </button>
            ) : (
              <button
                disabled={!ready || (!!failed && !confirmed)}
                className="dark"
                onClick={() => deliver(ready, missing)}
              >
                <ArrowDownToLine />
                {batch
                  ? failed
                    ? "仅下载已有 " + ready + " 张"
                    : "下载 ZIP"
                  : "确认导出"}
              </button>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
