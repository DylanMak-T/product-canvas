"""Inspect a user-selected folder without uploading, executing or loading weights."""

import json, os
from tempfile import NamedTemporaryFile
from pathlib import Path
import shutil
import subprocess
from typing import Literal

from pydantic import BaseModel, ConfigDict
from .settings import HOME
from .store import Problem


def save_private(path: Path, raw: bytes):
    with NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


class Choice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["later", "choose"]


class Setup(BaseModel):
    seen: bool
    folder: str
    free_gb: int
    state: Literal["empty", "missing", "incomplete", "recognized"]
    missing: list[str]


def inspect(folder: Path):
    if not folder.is_dir():
        return "missing", []
    try:
        with (folder / "model_index.json").open("rb") as f:
            manifest = json.loads(f.read(65536))
        if (
            not isinstance(manifest, dict)
            or manifest.get("_class_name") != "Flux2KleinPipeline"
        ):
            return "incomplete", ["FLUX.2 klein 的 model_index.json"]
    except (OSError, ValueError):
        return "incomplete", ["model_index.json"]
    missing = []
    for component in ["transformer", "text_encoder", "vae"]:
        root = folder / component
        if not (root / "config.json").is_file() or not any(
            p.is_file() and p.stat().st_size > 1024 for p in root.glob("*.safetensors")
        ):
            missing.append(component)
    for name in ["tokenizer/tokenizer.json", "scheduler/scheduler_config.json"]:
        if not (folder / name).is_file():
            missing.append(name)
    return ("incomplete" if missing else "recognized"), missing


def read():
    try:
        data = json.loads((HOME / "setup.json").read_text())
        if isinstance(data, dict) and isinstance(data.get("folder"), str):
            return data["folder"], True
    except (ValueError, OSError):
        pass
    return "", False


def status():
    path, seen = read()
    try:
        state, missing = inspect(Path(path)) if path else ("empty", [])
    except OSError:
        state, missing = "missing", []
    return Setup(
        seen=seen,
        folder=Path(path).name if path else "",
        free_gb=shutil.disk_usage(HOME).free // 10**9,
        state=state,
        missing=missing,
    )


def choose_folder():
    try:
        proc = subprocess.run(
            [
                "/usr/bin/osascript",
                "-e",
                'POSIX path of (choose folder with prompt "选择包含 model_index.json 的 FLUX.2 klein 模型文件夹")',
            ],
            timeout=115,
            capture_output=True,
            text=True,
        )
    except (subprocess.SubprocessError, OSError):
        raise Problem(503, "无法选择目录，请重新打开模型设置。") from None
    if proc.returncode and "-128" in proc.stderr:
        return ""
    path = Path(proc.stdout.rstrip("\n"))
    if proc.returncode or not path.is_absolute() or not path.is_dir():
        raise Problem(422, "无法读取此文件夹，请检查访问权限。")
    return str(path)


def update(body: Choice):
    old, _ = read()
    path = old
    if body.action == "choose":
        path = choose_folder()
        if not path:
            return status()
        if old and path != old and inspect(Path(path))[0] != "recognized":
            raise Problem(
                422,
                "目录结构不完整，保留原选择。请选择包含 model_index.json 和权重的完整文件夹。",
            )
    save_private(HOME / "setup.json", json.dumps({"folder": path}).encode())
    return status()
