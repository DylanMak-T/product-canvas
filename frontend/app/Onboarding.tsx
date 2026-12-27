"use client";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  FolderOpen,
  HardDrive,
  HardDriveDownload,
  X,
} from "lucide-react";
import { api } from "./editor";
import { statusText, install, download, type Setup } from "./setup";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState("");
  return (
    <button
      type="button"
      className="copyLocal"
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("已复制");
        } catch {
          setState("请手动复制");
        }
      }}
    >
      {state === "已复制" ? <Check size={15} /> : <Copy size={15} />}
      {state || label}
    </button>
  );
}

function Guide({
  info,
  change,
  close,
}: {
  info: Setup;
  change: (s: Setup) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function act(action: "later" | "choose") {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const s = await api<Setup>("/setup", { action });
      change(s);
      if (action === "later") close();
    } catch (e) {
      warn(e instanceof Error ? e.message : "读取设置失败");
    } finally {
      wait(false);
    }
  }
  function dismiss() {
    if (busy) return;
    if (info.seen) close();
    else void act("later");
  }
  return (
    <dialog
      className="setupGuide"
      ref={dialog}
      aria-labelledby="modelTitle"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="setupHead">
        <span>
          <HardDriveDownload size={16} />
          可选设置
        </span>
        <button aria-label="关闭引导" disabled={busy} onClick={dismiss}>
          <X />
        </button>
      </div>
      <h2 id="modelTitle">本地模型部署引导</h2>
      <p>
        你可以直接使用内置背景或自己的图片。模型设置可选，随时能从工作台重新打开。
      </p>
      <div className="modelSummary">
        <div>
          <Cpu />
          <strong>FLUX.2 [klein] 4B</strong>
          <span>Apple 芯片</span>
        </div>
        <p>Black Forest Labs · Apache 2.0</p>
        <div>
          <HardDrive size={16} />约 16 GB 下载量
          <span>本机可用 {info.free_gb} GB</span>
        </div>
      </div>
      <div className="folderState">
        <strong>{statusText(info)}</strong>
        {info.folder && <small>{info.folder}</small>}
        {info.missing.length > 0 && (
          <p>缺少或无法识别 {info.missing.join("、")}</p>
        )}
      </div>
      <button
        className="borderBtn wide"
        disabled={busy}
        onClick={() => act("choose")}
      >
        <FolderOpen />
        {busy
          ? "处理中…"
          : info.folder
            ? "重新选择模型目录"
            : "选择已有模型目录"}
      </button>
      <details>
        <summary>还没有模型？查看安装步骤</summary>
        <p>
          建议预留至少 25 GB
          给权重、缓存和工具。仅当你决定联网下载时再运行下列命令。下载量会随版本变化。
        </p>
        {info.free_gb < 25 && (
          <p role="alert">可用空间低于建议值，请先腾出空间。</p>
        )}
        <p>
          1. 在 Mac 的「终端」运行 uv --version。若未安装，请先按{" "}
          <a
            href="https://docs.astral.sh/uv/getting-started/installation/"
            target="_blank"
            rel="noreferrer"
          >
            uv 安装说明 <ArrowUpRight size={12} />
          </a>{" "}
          准备工具。
        </p>
        <p>2. 安装本机运行工具 MFLUX。粘贴后按回车，等安装结束。</p>
        <div className="modelCmd">
          <code>{install}</code>
          <CopyButton label="复制安装命令" text={install} />
        </div>
        <p>
          3. 阅读{" "}
          <a
            href="https://huggingface.co/black-forest-labs/FLUX.2-klein-4B"
            target="_blank"
            rel="noreferrer"
          >
            模型说明与许可 <ArrowUpRight size={12} />
          </a>
          ，确认后再执行下载。以下命令仅下载分目录版，跳过重复的单文件权重。
        </p>
        <div className="modelCmd">
          <code>{download}</code>
          <CopyButton label="复制下载命令" text={download} />
        </div>
        <p>
          4. 下载完成后点上方的选择按钮，按 ⇧⌘G 输入 ~/Models/FLUX.2-klein-4B
          并打开。若缺少文件，请检查下载是否完整。
        </p>
      </details>
      <p className="modelNote">
        本版只检查目录结构，不加载权重或运行推理。你可以在外部工具制作背景，再从「背景素材」导入成图。
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="setupActions">
        <button className="dark" disabled={busy} onClick={dismiss}>
          {info.seen ? "返回工作台" : "稍后设置"}
        </button>
      </div>
    </dialog>
  );
}

export function ModelSettings() {
  const [info, setInfo] = useState<Setup>();
  const [open, show] = useState(false);
  const [error, warn] = useState("");
  useEffect(() => {
    let live = true;
    api<Setup>("/setup")
      .then((s) => {
        if (live) {
          setInfo(s);
        }
      })
      .catch(() => {
        if (live) warn("设置读取失败，请重试");
      });
    return () => {
      live = false;
    };
  }, []);
  async function refresh() {
    warn("");
    try {
      setInfo(await api<Setup>("/setup"));
      show(true);
    } catch (e) {
      warn(e instanceof Error ? e.message : "设置读取失败");
    }
  }
  return (
    <section className="modelEntry">
      <h2>
        <Cpu />
        本地模型
      </h2>
      <p>
        {info
          ? info.folder
            ? statusText(info)
            : "无需安装模型，即可使用内置背景或导入自己的图片。"
          : "读取本机设置…"}
      </p>
      <button className="borderBtn wide" onClick={refresh}>
        本地模型部署引导
        <ArrowUpRight size={15} />
      </button>
      {error && <p role="alert">{error}</p>}
      {open &&
        info &&
        createPortal(
          <Guide info={info} change={setInfo} close={() => show(false)} />,
          document.body,
        )}
    </section>
  );
}
