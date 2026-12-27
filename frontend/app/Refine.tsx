"use client";
import { useEffect, useRef, useState } from "react";
import { Eraser, Paintbrush, Undo2, X } from "lucide-react";
import { api, Asset, src } from "./editor";
type Point = [number, number];
type Stroke = { restore: boolean; radius: number; points: Point[] };

export default function Refine({
  item,
  close,
  commit,
}: {
  item: Asset;
  close: () => void;
  commit: (a: Asset) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [pair, setPair] = useState<HTMLImageElement[]>(),
    [strokes, setStrokes] = useState<Stroke[]>([]);
  const [size, setSize] = useState(22),
    [restore, setRestore] = useState(false),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const drawing = useRef(false);
  useEffect(() => {
    modal.current?.showModal();
    let active = true;
    Promise.all(
      ["", "/original"].map(async (part) => {
        const img = new Image();
        img.src = src(item.id) + part;
        await img.decode();
        return img;
      }),
    )
      .then((images) => {
        if (active) setPair(images);
      })
      .catch(() => setMsg("原始图片读取失败"));
    return () => {
      active = false;
    };
  }, [item.id]);
  useEffect(() => {
    if (!pair || !canvas.current) return;
    const [saved, original] = pair,
      c = canvas.current,
      ctx = c.getContext("2d")!;
    const ratio = 1024 / Math.max(saved.width, saved.height);
    c.width = Math.max(1, Math.round(saved.width * ratio));
    c.height = Math.max(1, Math.round(saved.height * ratio));
    ctx.drawImage(saved, 0, 0, c.width, c.height);
    for (const s of strokes) {
      ctx.save();
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = 2048 * s.radius;
      if (s.restore) {
        const pattern = ctx.createPattern(original, "no-repeat")!;
        pattern.setTransform(
          new DOMMatrix().scale(
            c.width / original.width,
            c.height / original.height,
          ),
        );
        ctx.strokeStyle = pattern;
      } else ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      for (const [x, y] of s.points) ctx.lineTo(x * c.width, y * c.height);
      if (s.points.length === 1)
        ctx.lineTo(s.points[0][0] * c.width + 0.01, s.points[0][1] * c.height);
      ctx.stroke();
      ctx.restore();
    }
  }, [pair, strokes]);
  function point(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    const clip = (x: number) => Math.min(1, Math.max(0, x));
    return [
      clip((e.clientX - r.left) / r.width),
      clip((e.clientY - r.top) / r.height),
    ];
  }
  async function apply() {
    setBusy(true);
    try {
      commit(await api<Asset>("/assets/" + item.id + "/refine", { strokes }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "保存未完成");
      setBusy(false);
    }
  }
  return (
    <dialog
      className="batchDialog"
      ref={modal}
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
    >
      <div className="modal">
        <h2>
          手动修边
          <span className="grow" />
          <button onClick={close} disabled={busy} aria-label="关闭">
            <X />
          </button>
        </h2>
        <div className="checker">
          <canvas
            ref={canvas}
            aria-label="修边画布"
            onPointerDown={(e) => {
              if (!pair || busy || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drawing.current = true;
              const p = point(e);
              setStrokes((old) => [
                ...old,
                { restore, radius: size / 1024, points: [p] },
              ]);
            }}
            onPointerMove={(e) => {
              if (!drawing.current || busy) return;
              const p = point(e);
              setStrokes((old) => {
                const s = old.at(-1);
                return !s
                  ? old
                  : [...old.slice(0, -1), { ...s, points: [...s.points, p] }];
              });
            }}
            onLostPointerCapture={() => {
              drawing.current = false;
            }}
          />
        </div>
        <div className="brush">
          <button aria-pressed={!restore} onClick={() => setRestore(false)}>
            <Eraser />
            擦除
          </button>
          <button aria-pressed={restore} onClick={() => setRestore(true)}>
            <Paintbrush />
            恢复
          </button>
          <input
            type="range"
            aria-label="笔刷大小"
            min="2"
            max="88"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          />
          <button
            title="撤销上笔"
            disabled={!strokes.length || busy}
            onClick={() => setStrokes((old) => old.slice(0, -1))}
          >
            <Undo2 />
          </button>
        </div>
        <p>
          拖动擦除多余背景，用恢复笔刷找回原图细节。应用后会另存副本，保留原件。
        </p>
        {msg && <p role="alert">{msg}</p>}
        <div className="actions">
          <button disabled={busy} onClick={close}>
            取消
          </button>
          <button
            className="dark"
            disabled={!pair || !strokes.length || busy}
            onClick={apply}
          >
            {busy ? "处理中…" : "应用修边"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
