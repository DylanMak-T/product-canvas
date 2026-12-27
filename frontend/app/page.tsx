"use client";
import { useState, useEffect, useRef, useReducer } from "react";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  CloudOff,
  Focus,
  Grid3X3,
  ImagePlus,
  Images,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  Maximize,
  Minus,
  Move,
  ScanSearch,
  ShieldCheck,
  Pencil,
  Plus,
  Redo2,
  RefreshCcw,
  RotateCcw,
  Save,
  ScanLine,
  SlidersHorizontal,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import Review from "./Review";
import Board from "./Board";
import Batch, { type TaskMode } from "./Batch";
import { ModelSettings } from "./Onboarding";
import Protection from "./Protection";
import Refine from "./Refine";
import { items, switchItem, placement } from "./editor";
import { Eraser, Link2, Unlink2 } from "lucide-react";
import {
  api,
  Asset,
  clamp,
  Draft,
  Kind,
  src,
  Studio,
  StudioError,
} from "./editor";

import { beginEditing, editHistory, sameDraft } from "./history";

const label = { preset: "内置", upload: "本地", api: "历史素材" };
const errorText = (e: unknown) => (e instanceof Error ? e.message : "请重试");
function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="#1430e0" />
        <path fill="white" d="M7 26 16 13 21 20 24 16 30 26Z" />
        <circle cx="24" cy="11" r="3.5" fill="#ffb659" />
      </svg>
      Product <b>Canvas</b>
    </span>
  );
}
function Thumb({ a }: { a: Asset }) {
  return (
    <span
      className={"thumb " + a.kind}
      style={{ backgroundImage: 'url("' + src(a.id) + '")' }}
    />
  );
}
function Slider({
  name,
  value,
  min,
  max,
  unit,
  onStart,
  onStep,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onStart: () => void;
  onStep: (n: number) => void;
}) {
  return (
    <label className="slider">
      <span>{name}</span>
      <input
        aria-label={name}
        type="range"
        min={min}
        max={max}
        value={value}
        onPointerDown={onStart}
        onKeyDown={(e) => {
          if (!e.repeat && /^(Arrow|Page|End|Home)/.test(e.key)) onStart();
        }}
        style={{
          background:
            "linear-gradient(90deg,#1430e0 " +
            (100 * (value - min)) / (max - min) +
            "%,#dee4ee 0)",
        }}
        onChange={(e) => onStep(+e.target.value)}
      />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}
function Working({ initial }: { initial: Studio }) {
  const [studio, setStudio] = useState(initial);
  const [{ draft: d, past, future }, dispatch] = useReducer(
    editHistory,
    initial.draft,
    beginEditing,
  );
  const [emptyAxis, setEmptyAxis] = useState<"x" | "y" | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, notify] = useState(""),
    [busy, setBusy] = useState(false),
    [zoom, setZoom] = useState(100),
    [grid, setGrid] = useState(false);
  const [protecting, setProtecting] = useState(false);
  const [refining, setRefining] = useState(false);
  const [failures, setFailures] = useState<string[]>([]);
  const [selected, select] = useState(false),
    [dialog, show] = useState<
      "export" | "product" | "merge" | "conflict" | null
    >(null);

  const file = useRef<HTMLInputElement>(null),
    role = useRef<Kind>("product"),
    title = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"assets" | "edit">("assets");
  const modal = useRef<HTMLDialogElement>(null);
  const series = items(d);
  const areas = d.series?.areas ?? {};
  const regions = areas[d.product] ?? [];
  const grouped = d.series?.shared ?? true;
  const index = new Map(studio.assets.map((a) => [a.id, a]));
  const changed = !sameDraft(d, studio.draft);
  const [taskMode, setTaskMode] = useState<TaskMode>(null);
  const product = studio.assets.find((a) => a.id === d.product)!;
  const bg = studio.assets.find((a) => a.id === d.background)!;
  const currentIndex = series.findIndex((p) => p.product === d.product);
  const affected = series.filter((p) => p.background !== d.background).length;
  const matching = studio.assets.filter(
    (a) =>
      a.kind === "product" &&
      a.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = strip.current;
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !active) return;
    const x =
      active.getBoundingClientRect().left - row.getBoundingClientRect().left;
    if (x < 2 || x + active.offsetWidth > row.clientWidth - 2)
      row.scrollLeft += x - (row.clientWidth - active.offsetWidth) / 2;
  }, [d.product, tab]);
  function change(patch: Partial<Draft>, record = true) {
    if (busy) return;
    if (!Object.keys(patch).length) dispatch({ type: "boundary" });
    else dispatch({ type: "edit", patch, continuous: !record });
  }
  function browse(id: string) {
    if (busy) return;
    if (series.some((p) => p.product === id)) dispatch({ type: "browse", id });
    else change(switchItem(d, id));
    select(true);
  }
  function shareBackground(shared: boolean) {
    change({ series: { areas, shared, items: series } });
    show(null);
  }
  const running = useRef(false);
  async function act(fn: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    notify("");
    try {
      await fn();
    } catch (e) {
      notify(errorText(e));
    } finally {
      setBusy(false);
      running.current = false;
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 5200);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (dialog && dialog !== "export") modal.current?.showModal();
    else modal.current?.close();
  }, [dialog]);
  useEffect(() => {
    if (!changed) return;
    function leave(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [changed]);
  function history(back: boolean) {
    if (!busy) dispatch({ type: back ? "undo" : "redo" });
  }
  async function save() {
    if (!d.title.trim()) throw Error("请先填写作品名称");
    if (conflict) throw Error("另一窗口已保存，请先查看最新版本");
    if (!changed && d.version) return d.version;
    setSaving(true);
    try {
      const fresh = await api<Draft>(
        "/studio",
        { ...d, version: studio.draft.version },
        "PUT",
      );
      dispatch({ type: "saved", draft: fresh });
      setStudio((prev) => ({ ...prev, draft: fresh }));
      return fresh.version;
    } catch (err) {
      if (err instanceof StudioError && err.status === 409) setConflict(true);
      throw err;
    } finally {
      setSaving(false);
    }
  }
  function loadLatest() {
    show(null);
    void act(async () => {
      const latest = await api<Studio>("/studio");
      dispatch({ type: "load", draft: latest.draft });
      setStudio(latest);
      setConflict(false);
      notify("已载入最新版本，可撤销找回刚才的编辑");
    });
  }
  const manualSave = () => {
    if (conflict) return show("conflict");
    void act(async () => {
      const version = await save();
      notify("已保存到本机 · v" + version);
    });
  };
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (dialog || busy || document.querySelector("dialog[open]")) {
        if (e.key.toLowerCase() === "s") e.preventDefault();
        return;
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        manualSave();
      }
      if (
        e.key.toLowerCase() === "z" &&
        !(e.target as HTMLElement)?.matches(
          "textarea, input:not([type=range]), [contenteditable=true]",
        )
      ) {
        e.preventDefault();
        history(!e.shiftKey);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function pick(kind: Kind) {
    if (!file.current || busy) return;
    role.current = kind;
    file.current.multiple = kind === "product";
    file.current.accept = "image/jpeg,image/png,image/webp";
    file.current.value = "";
    file.current.click();
  }
  function chooseAsset(a: Asset) {
    if (a.kind === "product") {
      browse(a.id);
    } else {
      change({ background: a.id });
      select(false);
    }
    show(null);
  }
  function upload(files: FileList, kind: Kind) {
    const list = Array.from(files);
    if (!list.length) return;
    show(null);
    void act(async () => {
      const added: Asset[] = [],
        errors: string[] = [];
      setFailures([]);
      for (const [i, f] of list.entries()) {
        if (list.length > 1)
          notify("正在导入 " + (i + 1) + " / " + list.length);
        try {
          if (f.size > 20 * 1024 * 1024) throw Error("超过 20 MB");
          const data = new FormData();
          data.append("file", f);
          added.push(await api<Asset>("/assets?kind=" + kind, data));
        } catch (e) {
          errors.push(f.name + " · " + errorText(e));
        }
      }
      setFailures(errors);
      if (!added.length) {
        notify("没有成功导入的文件");
        return;
      }
      setStudio((prev) => ({ ...prev, assets: [...added, ...prev.assets] }));
      if (kind === "product") {
        change(
          switchItem(
            d,
            added[0].id,
            added.map((a) => a.id),
          ),
        );
        select(true);
        notify(
          "已导入 " +
            added.length +
            " 款商品" +
            (errors.length ? "，另有 " + errors.length + " 项失败" : ""),
        );
      } else {
        chooseAsset(added[0]);
        notify("已换用本地背景");
      }
    });
  }
  function commitEdit(a: Asset) {
    setStudio((prev) => ({ ...prev, assets: [a, ...prev.assets] }));
    change({
      product: a.id,
      series: {
        areas: regions.length ? { ...areas, [a.id]: regions } : areas,
        shared: grouped,
        items: series.map((p) =>
          p.product === d.product ? { ...p, product: a.id } : p,
        ),
      },
    });
    setRefining(false);
    notify("已另存修边副本");
  }
  function removeFromSeries() {
    const rest = series.filter((p) => p.product !== d.product);
    if (!rest.length) return;
    change({ ...rest[0], series: { areas, shared: grouped, items: rest } });
    notify("仅从系列移出，仍可在商品图层中找到原图");
  }
  async function exportFile() {
    const version = changed || !d.version ? await save() : d.version;
    const blob = await api<Blob>("/exports", { version, confirmed: true });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download =
      d.title.replace(/[\\/:*?"<>|]/g, "_") + "-" + Date.now() + ".zip";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    notify("已提交下载 · PNG 和交付清单");
  }
  function confirm() {
    show(null);
    if (dialog === "export") void act(exportFile);
  }
  const status = saving
    ? "保存中…"
    : conflict
      ? "版本冲突"
      : changed
        ? "未保存"
        : d.version
          ? "本机已保存"
          : "示例作品";
  return (
    <>
      <header>
        <Logo />
        <div className="spine" />
        <div className="name">
          <input
            ref={title}
            aria-label="作品名称"
            value={d.title}
            disabled={busy}
            maxLength={50}
            onFocus={() => change({})}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onChange={(e) => change({ title: e.target.value }, false)}
          />
          <button
            aria-label="重命名"
            onClick={() => {
              title.current?.focus();
              title.current?.select();
            }}
          >
            <Pencil size={14} />
          </button>
        </div>
        <span
          className={
            "status" + (conflict ? " conflict" : changed ? " dirty" : "")
          }
          role="status"
        >
          {status}
          {d.version > 0 && <b>v{d.version}</b>}
        </span>
        <div className="grow" />
        <Batch
          mode={taskMode}
          setMode={setTaskMode}
          d={d}
          assets={studio.assets}
          edit={(id) => {
            if (!series.some((item) => item.product === id)) {
              notify("这款已移出当前系列，可在商品图层中重新选择。");
              return;
            }
            browse(id);
            setTab("edit");
          }}
          busy={busy}
          persist={() =>
            changed || !d.version ? save() : Promise.resolve(d.version)
          }
          notify={notify}
        />
        <button
          disabled={busy}
          title={conflict ? "查看两个窗口的保存冲突" : "保存到本机 ⌘S"}
          className="save"
          aria-label={conflict ? "处理版本冲突" : "保存到本机"}
          onClick={manualSave}
        >
          <Save /> {conflict ? "查看冲突" : "保存"}
        </button>
        <button
          disabled={busy}
          className="dark export"
          onClick={() => show("export")}
        >
          <ArrowDownToLine /> 导出<span>作品</span>
        </button>
      </header>
      <input
        hidden
        type="file"
        ref={file}
        onChange={(e) => {
          if (e.target.files) upload(e.target.files, role.current);
        }}
      />
      <main>
        <aside className={"left " + (tab === "assets" ? "active" : "")}>
          <section>
            <h2>
              <Layers3 />
              画布图层
              <span className="grow" />
              <small>02</small>
            </h2>
            <button
              className={"layer " + (selected ? "on" : "")}
              onClick={() => {
                select(true);
                setSearch("");
                show("product");
              }}
            >
              <Thumb a={product} />
              <span className="meta">
                <strong>{product.title}</strong>
                <small>
                  {product.mode || "商品"} · {label[product.source]}
                </small>
              </span>
              <ChevronDown />
            </button>
            <button
              className="layer"
              onClick={() => {
                select(false);
                document
                  .getElementById("backgrounds")
                  ?.scrollIntoView({ block: "nearest" });
              }}
            >
              <Thumb a={bg} />
              <span className="meta">
                <strong>{bg.title}</strong>
                <small>背景 · {label[bg.source]}</small>
              </span>
              <LockKeyhole size={15} />
            </button>
            <button
              className="borderBtn wide"
              disabled={busy}
              onClick={() => pick("product")}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files.length)
                  upload(e.dataTransfer.files, "product");
              }}
            >
              <Upload />
              导入商品<small>支持多选</small>
            </button>
            <div className="seriesHead">
              <span>系列商品 · {series.length} 款</span>
              <div className="guardActions">
                <button
                  onClick={() => setProtecting(true)}
                  disabled={busy}
                  title="在商品原图上框选保护区"
                >
                  <ShieldCheck size={14} />
                  保护区{regions.length ? " " + regions.length : ""}
                </button>
                <button onClick={() => setRefining(true)} disabled={busy}>
                  <Eraser size={14} />
                  修边
                </button>
              </div>
            </div>
            <div className="strip" ref={strip}>
              {series.map((p) => (
                <button
                  key={p.product}
                  disabled={busy}
                  aria-pressed={d.product === p.product}
                  title={index.get(p.product)?.title}
                  aria-label={index.get(p.product)?.title}
                  onClick={() => {
                    browse(p.product);
                  }}
                >
                  <Thumb a={index.get(p.product)!} />
                </button>
              ))}
              <button
                aria-label="添加商品"
                className="plusSku"
                onClick={() => pick("product")}
                disabled={busy}
              >
                <Plus />
              </button>
            </div>
            <div className="seriesHead compact">
              <small>PNG / JPG / WebP · ≤20 MB</small>
              {series.length > 1 && (
                <button disabled={busy} onClick={removeFromSeries}>
                  移出本款
                </button>
              )}
            </div>
            {failures.length > 0 && (
              <details className="failed" open>
                <summary>未导入 · {failures.length} 项</summary>
                {failures.map((msg, i) => (
                  <p key={i}>{msg}</p>
                ))}
              </details>
            )}
          </section>
          <section id="backgrounds">
            <h2>
              <Images />
              背景素材
            </h2>
            <div className="scope" role="group" aria-label="更换背景的范围">
              <button
                disabled={busy}
                aria-pressed={grouped}
                onClick={() => {
                  if (!grouped) {
                    if (affected) show("merge");
                    else shareBackground(true);
                  }
                }}
              >
                <Link2 size={15} />
                系列共用 · {series.length} 款
              </button>
              <button
                disabled={busy}
                aria-pressed={!grouped}
                onClick={() => {
                  if (grouped) shareBackground(false);
                }}
              >
                <Unlink2 size={14} />
                仅本款
              </button>
            </div>
            <div className="tiles">
              {studio.assets
                .filter((a) => a.kind === "background")
                .map((a) => (
                  <button
                    key={a.id}
                    title={a.title}
                    disabled={busy}
                    aria-pressed={d.background === a.id}
                    className={
                      "tile " + (d.background === a.id ? "chosen" : "")
                    }
                    onClick={() => chooseAsset(a)}
                  >
                    <Thumb a={a} />
                    {d.background === a.id && (
                      <i>
                        <Check size={12} strokeWidth={3} />
                      </i>
                    )}
                    <span>{a.title}</span>
                  </button>
                ))}
            </div>
            <button
              className="borderBtn wide dashed"
              onClick={() => pick("background")}
              disabled={busy}
            >
              <ImagePlus />
              导入本地背景
            </button>
          </section>
        </aside>
        <article>
          <div className="stagebar">
            <span className="dims">
              <ScanLine />
              1024 × 1024 <em>1:1</em>
            </span>
            <span className="grow" />
            <button
              className="inspectBtn"
              onClick={() => show("export")}
              disabled={busy}
              aria-label="商品图质检"
              title="质检与交付"
            >
              <ScanSearch size={16} />
              质检
            </button>
            <button
              disabled={!past.length || busy}
              onClick={() => history(true)}
              title="撤销 ⌘Z"
              aria-label="撤销"
            >
              <Undo2 />
            </button>
            <button
              disabled={!future.length || busy}
              onClick={() => history(false)}
              title="重做 ⇧⌘Z"
              aria-label="重做"
            >
              <Redo2 />
            </button>
            <div className="separator" />
            <button
              title="参考线"
              aria-label="参考线"
              aria-pressed={grid}
              onClick={() => setGrid(!grid)}
            >
              <Grid3X3 />
            </button>
          </div>
          <div className="surface">
            <div className="frame">
              <Board
                d={d}
                locked={busy}
                zoom={zoom}
                grid={grid}
                change={change}
                selected={selected}
                select={select}
                onError={notify}
              />
            </div>
          </div>
          <div className="bottom">
            <div className="float">
              <button
                aria-label="上一款"
                title="上一款"
                disabled={busy || !currentIndex}
                onClick={() => browse(series[currentIndex - 1].product)}
              >
                <ChevronLeft size={16} />
              </button>
              <div className="activeSku" aria-live="polite">
                <strong title={product.title}>{product.title}</strong>
                <span>
                  {currentIndex + 1} / {series.length}
                </span>
              </div>
              <button
                aria-label="下一款"
                title="下一款"
                disabled={busy || currentIndex === series.length - 1}
                onClick={() => browse(series[currentIndex + 1].product)}
              >
                <ChevronRight size={16} />
              </button>
              <div className="separator" />
              <button
                aria-label="缩小画布"
                disabled={zoom <= 40}
                onClick={() => setZoom(clamp(zoom - 10, 40, 180))}
              >
                <Minus />
              </button>
              <button
                aria-label="恢复视图"
                title="恢复视图"
                className="zoom"
                onClick={() => setZoom(100)}
              >
                {zoom}%
              </button>
              <button
                aria-label="放大画布"
                disabled={zoom >= 180}
                onClick={() => setZoom(clamp(zoom + 10, 40, 180))}
              >
                <Plus />
              </button>
              <div className="separator" />
              <button
                aria-label="适应画布"
                title="适应画布"
                onClick={() => {
                  setZoom(100);
                  select(false);
                }}
              >
                <Maximize size={16} />
              </button>
            </div>
          </div>
        </article>
        <nav>
          <button
            aria-pressed={tab === "assets"}
            onClick={() => setTab("assets")}
          >
            <Layers3 />
            图层与素材
          </button>
          <button aria-pressed={tab === "edit"} onClick={() => setTab("edit")}>
            <SlidersHorizontal />
            调整与设置
          </button>
        </nav>
        <aside className={"right " + (tab === "edit" ? "active" : "")}>
          <section>
            <h2>
              <SlidersHorizontal />
              商品调整
              <span className="grow" />
              <button
                className="reset"
                onClick={() => {
                  change({ x: 0.5, y: 0.519, scale: 0.6, shadow: 63 });
                  select(true);
                }}
              >
                <RotateCcw size={14} />
                重置
              </button>
            </h2>
            <div className="coords" role="group" aria-label="商品中心位置">
              {(["x", "y"] as const).map((axis) => (
                <label key={axis}>
                  {axis.toUpperCase()}
                  <input
                    type="number"
                    aria-label={axis === "x" ? "水平中心位置" : "垂直中心位置"}
                    min={0}
                    max={1024}
                    inputMode="numeric"
                    disabled={busy}
                    value={emptyAxis === axis ? "" : Math.round(d[axis] * 1024)}
                    onBlur={() => setEmptyAxis(null)}
                    onFocus={(e) => {
                      change({});
                      e.currentTarget.select();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    onChange={(e) => {
                      const value = e.target.valueAsNumber;
                      setEmptyAxis(Number.isFinite(value) ? null : axis);
                      if (Number.isFinite(value)) {
                        change(
                          { [axis]: clamp(Math.round(value) / 1024) },
                          false,
                        );
                        select(true);
                      }
                    }}
                  />
                  px
                </label>
              ))}
            </div>
            <Slider
              name="缩放"
              value={Math.round(d.scale * 100)}
              min={10}
              max={120}
              unit="%"
              onStart={() => {
                change({});
                select(true);
              }}
              onStep={(v) => change({ scale: v / 100 }, false)}
            />
            <Slider
              name="投影"
              value={d.shadow}
              min={0}
              max={100}
              unit="%"
              onStart={() => change({})}
              onStep={(shadow) => change({ shadow }, false)}
            />
            <div className="pair">
              <button
                className="borderBtn"
                onClick={() => {
                  select(true);
                  change({ x: 0.5, y: 0.5 });
                }}
              >
                <Focus />
                居中
              </button>
              <button
                className="borderBtn"
                onClick={() => {
                  select(!selected);
                  document.querySelector<HTMLElement>(".board")?.focus();
                }}
                aria-pressed={selected}
              >
                <Move />
                {selected ? "隐藏选框" : "自由移动"}
              </button>
            </div>
          </section>
          <ModelSettings />
          <div className="asidefoot">
            <span />
            本机工作区 <span className="grow" />
            Product Canvas
          </div>
        </aside>
      </main>
      {protecting && (
        <Protection
          asset={product}
          regions={regions}
          close={() => setProtecting(false)}
          apply={(boxes, review) => {
            const next = { ...areas };
            if (boxes.length) next[d.product] = boxes;
            else delete next[d.product];
            change({ series: { areas: next, shared: grouped, items: series } });
            setProtecting(false);
            if (review) show("export");
            else notify("已更新本款保护区 · 按 ⌘S 保存草稿");
          }}
        />
      )}
      {dialog === "export" && (
        <Review
          source={d}
          protect={() => {
            show(null);
            setProtecting(true);
          }}
          close={() => show(null)}
          edit={() => {
            show(null);
            select(true);
            setTab("edit");
          }}
          deliver={confirm}
        />
      )}
      {refining && (
        <Refine
          item={product}
          close={() => setRefining(false)}
          commit={commitEdit}
        />
      )}
      {notice && (
        <div role="status" className="notice">
          {notice}
          <button aria-label="关闭提示" onClick={() => notify("")}>
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        ref={modal}
        onCancel={() => show(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) show(null);
        }}
      >
        <div className="modal editorModal">
          <h2>
            {dialog === "merge"
              ? "恢复系列共用背景？"
              : dialog === "conflict"
                ? "另一窗口已保存新版本"
                : "选择商品"}
            <span className="grow" />
            <button aria-label="关闭" onClick={() => show(null)}>
              <X />
            </button>
          </h2>
          {dialog === "merge" && (
            <>
              <p>
                将「{bg.title}」应用到系列全部 {series.length} 款，替换其中{" "}
                {affected} 款的背景。位置和缩放不变，可撤销。
              </p>
              <div className="actions">
                <button onClick={() => show(null)}>保留独立背景</button>
                <button className="dark" onClick={() => shareBackground(true)}>
                  应用到全部 {series.length} 款
                </button>
              </div>
            </>
          )}
          {dialog === "conflict" && (
            <>
              <p>
                本次编辑尚未保存。载入最新版本后，可用「撤销」找回当前编辑。直接刷新会丢失未保存的内容。
              </p>
              <div className="actions">
                <button onClick={() => show(null)}>留在当前画布</button>
                <button className="dark" onClick={loadLatest}>
                  载入最新版本
                </button>
              </div>
            </>
          )}
          {dialog === "product" && (
            <>
              <label className="findProduct">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="搜索商品"
                  placeholder="按商品名称搜索"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <div className="choices">
                {!matching.length && (
                  <p>没有匹配的商品，请换个名称或清空搜索。</p>
                )}
                {matching.map((a) => (
                  <button
                    key={a.id}
                    className="layer"
                    onClick={() => chooseAsset(a)}
                  >
                    <Thumb a={a} />
                    <span className="meta">
                      <strong>{a.title}</strong>
                      <small>
                        {label[a.source]}商品 {a.mode} ·{" "}
                        {series.some((p) => p.product === a.id)
                          ? "系列中"
                          : "选择并加入系列"}
                      </small>
                    </span>
                    {a.id === d.product && <Check />}
                  </button>
                ))}
              </div>
              <button
                className="borderBtn wide"
                onClick={() => pick("product")}
              >
                <Upload />
                导入透明图或白底图
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
export default function Page() {
  const [data, setData] = useState<Studio>(),
    [err, setErr] = useState("");
  useEffect(() => {
    async function boot() {
      const ticket = location.hash.slice(1);
      if (ticket) {
        history.replaceState(null, "", location.pathname);
        await api("/session", { ticket });
      }
      const result = await api<Studio>("/studio");
      if (
        !result.draft.version &&
        result.draft.product === "berry" &&
        ["citrus", "lime"].every((id) =>
          result.assets.some((a) => a.id === id),
        )
      ) {
        result.draft.series = {
          shared: true,
          items: ["berry", "citrus", "lime"].map((product) => ({
            ...placement(result.draft),
            product,
          })),
        };
      }
      setData(result);
    }
    boot().catch((e) => setErr(errorText(e)));
  }, []);
  if (!data)
    return (
      <div className="splash">
        <Logo />
        {err ? (
          <>
            <p>{err}</p>
            <button className="dark" onClick={() => location.reload()}>
              <RefreshCcw />
              重新连接
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
    );
  return <Working initial={data} />;
}
