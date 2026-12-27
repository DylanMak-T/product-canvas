"use client";
import { useEffect, useRef, useState } from "react";
import {
  ShieldCheck,
  X,
  Plus,
  Minus,
  Trash2,
  Undo2,
  ScanSearch,
} from "lucide-react";
import { Asset, Region, clamp, src } from "./editor";

type Props = {
  asset: Asset;
  regions: Region[];
  close: () => void;
  apply: (boxes: Region[], review: boolean) => void;
};
type Drag = {
  id: number;
  x: number;
  y: number;
  prior: Region[];
  mode: "draw" | "move" | "resize";
  index: number;
};

const cssBox = (r: Region) => ({
  left: r.left * 100 + "%",
  top: r.top * 100 + "%",
  width: (r.right - r.left) * 100 + "%",
  height: (r.bottom - r.top) * 100 + "%",
});
function updateBox(r: Region, dx: number, dy: number, resize: boolean) {
  if (resize)
    return {
      ...r,
      right: clamp(r.right + dx, r.left + 0.001, 1),
      bottom: clamp(r.bottom + dy, r.top + 0.001, 1),
    };
  const x = clamp(dx, -r.left, 1 - r.right),
    y = clamp(dy, -r.top, 1 - r.bottom);
  return {
    left: clamp(r.left + x),
    right: clamp(r.right + x),
    top: clamp(r.top + y),
    bottom: clamp(r.bottom + y),
  };
}
export default function Protection({ asset, regions, close, apply }: Props) {
  const modal = useRef<HTMLDialogElement>(null),
    surface = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [boxes, setBoxes] = useState(regions),
    [selected, select] = useState(regions.length - 1);
  const [past, history] = useState<Region[][]>([]);
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState(0),
    [failed, fail] = useState(false);
  useEffect(() => {
    modal.current?.showModal();
  }, []);
  function remember(prior: Region[]) {
    history((old) => [...old.slice(-39), prior]);
  }
  function edit(next: Region[], index: number) {
    remember(boxes);
    setBoxes(next);
    select(index);
  }
  function remove(index: number) {
    edit(
      boxes.filter((_, i) => i !== index),
      Math.min(index, boxes.length - 2),
    );
  }
  function point(e: React.PointerEvent) {
    const rect = surface.current!.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width),
      y: clamp((e.clientY - rect.top) / rect.height),
    };
  }
  function begin(e: React.PointerEvent<HTMLDivElement>) {
    if (!ratio || e.button !== 0 || drag.current) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
    const index = el ? Number(el.dataset.index) : boxes.length;
    if (!el && index >= 32) return;
    const mode = el
      ? (e.target as HTMLElement).hasAttribute("data-handle")
        ? "resize"
        : "move"
      : "draw";
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, prior: boxes, mode, index, ...point(e) };
    select(index);
  }
  function move(e: React.PointerEvent<HTMLDivElement>, end = false) {
    const a = drag.current;
    if (!a || a.id !== e.pointerId) return;
    const { x, y } = point(e),
      next = a.prior.slice();
    if (a.mode === "draw") {
      const box = {
        left: Math.min(a.x, x),
        right: Math.max(a.x, x),
        top: Math.min(a.y, y),
        bottom: Math.max(a.y, y),
      };
      if (box.right - box.left >= 0.001 && box.bottom - box.top >= 0.001)
        next.push(box);
    } else
      next[a.index] = updateBox(
        next[a.index],
        x - a.x,
        y - a.y,
        a.mode === "resize",
      );
    setBoxes(next);
    if (end) {
      if (JSON.stringify(a.prior) !== JSON.stringify(next)) remember(a.prior);
      select(Math.min(a.index, next.length - 1));
      drag.current = null;
    }
  }
  const ready = ratio > 0 && !failed;
  return (
    <dialog
      className="protect"
      ref={modal}
      onCancel={close}
      aria-labelledby="guardTitle"
    >
      <div className="proofHead">
        <ShieldCheck size={22} />
        <h2 id="guardTitle">商品保护区</h2>
        <span className="cuttext">{asset.title}</span>
        <div className="grow" />
        <button onClick={close} aria-label="关闭保护区">
          <X />
        </button>
      </div>
      <div className="guardContent">
        <div className="guardStage">
          <div className="guardBar">
            <span>商品原图</span>
            <div className="grow" />
            <button
              title="缩小"
              disabled={zoom === 1}
              onClick={() => setZoom(zoom - 1)}
            >
              <Minus size={16} />
            </button>
            <button onClick={() => setZoom(1)} title="适应窗口">
              {zoom === 1 ? "适应" : zoom + "×"}
            </button>
            <button
              title="放大"
              disabled={zoom === 4}
              onClick={() => setZoom(zoom + 1)}
            >
              <Plus size={16} />
            </button>
          </div>
          <div className="guardScroller">
            {failed ? (
              <p role="alert">无法读取原件，请重新导入商品。</p>
            ) : (
              <div
                className="guardZoom"
                style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}
              >
                <div
                  ref={surface}
                  className="guardSurface"
                  style={{
                    width: ratio
                      ? "min(100cqw, " + ratio * 100 + "cqh)"
                      : "1px",
                    aspectRatio: ratio || 1,
                  }}
                  onPointerDown={begin}
                  onPointerMove={move}
                  onPointerUp={(e) => move(e, true)}
                  onLostPointerCapture={() => {
                    if (drag.current) {
                      setBoxes(drag.current.prior);
                      select(drag.current.prior.length - 1);
                      drag.current = null;
                    }
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    draggable={false}
                    src={src(asset.id) + "/original"}
                    alt={asset.title + "原图"}
                    onLoad={(e) =>
                      setRatio(
                        e.currentTarget.naturalWidth /
                          e.currentTarget.naturalHeight,
                      )
                    }
                    onError={() => fail(true)}
                  />
                  {boxes.map((r, i) => (
                    <span
                      key={i}
                      className={
                        "guardRect" + (selected === i ? " active" : "")
                      }
                      style={cssBox(r)}
                      data-index={i}
                    >
                      <b>{i + 1}</b>
                      <i data-handle="true" />
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="guardPanel">
          <h3>在原图上拖动框选</h3>
          <p>
            框住商标、包装文字等不透明区域。拖动框可移动，拖右下角调整大小。
          </p>
          <div className="guardBar">
            <strong>保护区 · {boxes.length}</strong>
            <div className="grow" />
            <button
              disabled={!past.length}
              title="撤销上次修改"
              onClick={() => {
                const prev = past.at(-1)!;
                setBoxes(prev);
                select(prev.length - 1);
                history(past.slice(0, -1));
              }}
            >
              <Undo2 size={15} />
              撤销
            </button>
          </div>
          <div className="guardRows">
            {boxes.map((r, i) => (
              <div className="guardRow" key={i} data-picked={i === selected}>
                <button
                  aria-pressed={i === selected}
                  onClick={() => select(i)}
                  onKeyDown={(e) => {
                    if (
                      ![
                        "ArrowUp",
                        "ArrowDown",
                        "ArrowLeft",
                        "ArrowRight",
                      ].includes(e.key)
                    )
                      return;
                    e.preventDefault();
                    const step = e.shiftKey ? 0.02 : 0.003;
                    const dx =
                        e.key === "ArrowLeft"
                          ? -step
                          : e.key === "ArrowRight"
                            ? step
                            : 0,
                      dy =
                        e.key === "ArrowUp"
                          ? -step
                          : e.key === "ArrowDown"
                            ? step
                            : 0;
                    edit(
                      boxes.map((b, n) =>
                        n === i ? updateBox(b, dx, dy, e.altKey) : b,
                      ),
                      i,
                    );
                  }}
                >
                  <b>{i + 1}</b>保护区 {i + 1}
                </button>
                <button
                  aria-label={"移除保护区 " + (i + 1)}
                  onClick={() => remove(i)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          <button
            className="borderBtn wide"
            disabled={!ready || boxes.length >= 32}
            onClick={() =>
              edit(
                [...boxes, { left: 0.25, top: 0.4, right: 0.75, bottom: 0.6 }],
                boxes.length,
              )
            }
          >
            <Plus size={15} />
            {boxes.length === 32 ? "已达 32 个框" : "添加居中框"}
          </button>
          <p>
            仅对本款生效。重叠像素只算一次，透明和半透明像素单独列出。选框不会出现在成品里。
          </p>
        </div>
      </div>
      <div className="proofFoot">
        <small>随草稿保存 · 仅在本机比对</small>
        <div className="grow" />
        <button onClick={close}>取消</button>
        <button
          disabled={!ready || (!boxes.length && !regions.length)}
          onClick={() => apply(boxes, false)}
        >
          {!boxes.length && regions.length ? "移除全部框" : "应用"}
        </button>
        <button
          className="dark"
          disabled={!ready || !boxes.length}
          onClick={() => apply(boxes, true)}
        >
          <ScanSearch />
          应用并质检
        </button>
      </div>
    </dialog>
  );
}
