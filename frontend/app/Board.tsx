"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clamp, Draft, geometry, src } from "./editor";
type Drag = {
  start: Draft;
  x: number;
  y: number;
  corner: boolean;
  distance: number;
};
type Props = {
  d: Draft;
  change: (v: Partial<Draft>, record?: boolean) => void;
  zoom: number;
  grid: boolean;
  locked: boolean;
  selected: boolean;
  select: (v: boolean) => void;
  onError: (s: string) => void;
};
function load(key: string) {
  const img = new Image();
  img.src = src(key);
  return img.decode().then(() => img);
}
export default function Board({
  d,
  change,
  zoom,
  grid,
  locked,
  selected,
  select,
  onError,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pair, setPair] = useState<{
    item: HTMLImageElement;
    bg: HTMLImageElement;
    key: string;
  }>();
  const [failed, setFailed] = useState("");
  const [attempt, retry] = useState(0);
  const drag = useRef<Drag | null>(null);
  const key = d.product + "/" + d.background;
  useEffect(() => {
    let active = true;
    Promise.all([load(d.product), load(d.background)])
      .then(([item, bg]) => {
        if (active) setPair({ item, bg, key });
      })
      .catch(() => {
        if (active) {
          setFailed(key);
          onError("素材读取失败，请重新导入或切换背景");
        }
      });
    return () => {
      active = false;
    };
  }, [d.product, d.background, key, onError, attempt]);
  const draw = useCallback(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !pair || pair.key !== key) return;
    const { bg, item } = pair;
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.imageSmoothingQuality = "high";
    const side = Math.min(bg.width, bg.height);
    ctx.drawImage(
      bg,
      (bg.width - side) / 2,
      (bg.height - side) / 2,
      side,
      side,
      0,
      0,
      1024,
      1024,
    );
    const { x, y, w, h } = geometry(d, item);
    if (d.shadow) {
      ctx.save();
      ctx.filter = "blur(" + Math.max(2, w * 0.054) + "px)";
      ctx.fillStyle = "rgba(14,23,40," + (d.shadow * 2.2) / 255 + ")";
      ctx.beginPath();
      ctx.ellipse(
        x + 0.51 * w,
        y + h - w * 0.0165,
        w * 0.59,
        w * 0.0515,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
    ctx.drawImage(item, x, y, w, h);
  }, [d, pair, key]);
  useEffect(() => draw(), [draw]);
  const box = pair?.key === key && geometry(d, pair.item);
  return (
    <div
      className="board"
      style={{ width: zoom + "%" }}
      tabIndex={0}
      aria-label="画布，拖动商品或使用方向键微调"
      onKeyDown={(e) => {
        if (locked || !box || e.ctrlKey || e.metaKey) return;
        const step = (e.shiftKey ? 10 : 1) / 1024;
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          select(true);
          if (!e.repeat) change({});
          change(
            {
              x: clamp(
                d.x +
                  step *
                    (Number(e.key === "ArrowRight") -
                      Number(e.key === "ArrowLeft")),
              ),
              y: clamp(
                d.y +
                  step *
                    (Number(e.key === "ArrowDown") -
                      Number(e.key === "ArrowUp")),
              ),
            },
            false,
          );
        }
      }}
      onPointerDown={(e) => {
        if (locked || !box || e.button !== 0) return;
        const r = e.currentTarget.getBoundingClientRect(),
          x = (e.clientX - r.left) / r.width,
          y = (e.clientY - r.top) / r.height;
        const corner = (e.target as HTMLElement).dataset.handle !== undefined;
        if (
          !corner &&
          (x * 1024 < box.x ||
            x * 1024 > box.x + box.w ||
            y * 1024 < box.y ||
            y * 1024 > box.y + box.h)
        ) {
          select(false);
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        select(true);
        drag.current = {
          start: d,
          x,
          y,
          corner,
          distance: Math.max(0.001, Math.hypot(x - d.x, y - d.y)),
        };
        change({}, true);
      }}
      onPointerMove={(e) => {
        const v = drag.current;
        if (!v || locked) return;
        const r = e.currentTarget.getBoundingClientRect(),
          x = (e.clientX - r.left) / r.width,
          y = (e.clientY - r.top) / r.height;
        const a = v.start;
        change(
          v.corner
            ? {
                scale: clamp(
                  (a.scale * Math.hypot(x - a.x, y - a.y)) / v.distance,
                  0.1,
                  1.2,
                ),
              }
            : { x: clamp(a.x + x - v.x), y: clamp(a.y + y - v.y) },
          false,
        );
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    >
      <canvas
        ref={canvas}
        width={1024}
        height={1024}
        style={{ opacity: pair?.key === key ? 1 : 0 }}
      />
      {!box && (
        <div className="boardState" role="status">
          {failed === key ? (
            <>
              <span>无法读取这款商品或背景</span>
              <button
                className="borderBtn"
                onClick={() => {
                  setFailed("");
                  retry((n) => n + 1);
                }}
              >
                重新读取
              </button>
            </>
          ) : (
            "正在载入素材…"
          )}
        </div>
      )}
      {grid && <div className="guides" />}
      {pair?.key === key && box && selected && (
        <div
          className="outlineBox"
          style={{
            left: box.x / 10.24 + "%",
            top: box.y / 10.24 + "%",
            width: box.w / 10.24 + "%",
            height: box.h / 10.24 + "%",
          }}
        >
          {[0, 1, 2, 3].map((i) => (
            <b key={i} data-handle="1" />
          ))}
        </div>
      )}
    </div>
  );
}
