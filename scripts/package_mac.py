"""Build the Apple Silicon app from the pinned local environment. No network."""

import os, platform, plistlib, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = root / "release"
out.mkdir(exist_ok=True)
name = "Product Canvas"
run = lambda *args: subprocess.run(list(map(str, args)), check=True)
skip = shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store", "*.env", "*.env.*")


def copy(src, dst):
    if src.is_dir():
        shutil.copytree(src, dst, ignore=skip)
    else:
        dst.parent.mkdir(exist_ok=True, parents=True)
        shutil.copy2(src, dst)


def build(tmp):
    assert platform.machine() == "arm64" and sys.version_info[:2] == (3, 12)
    app = tmp / (name + ".app")
    contents = app / "Contents"
    res = contents / "Resources"
    binary = contents / "MacOS" / "ProductCanvas"
    binary.parent.mkdir(parents=True)
    run(
        "xcrun",
        "clang",
        "-arch",
        "arm64",
        "-mmacosx-version-min=14.0",
        "-fobjc-arc",
        "-framework",
        "Cocoa",
        root / "scripts/MacLauncher.m",
        "-o",
        binary,
    )
    info = dict(
        CFBundleExecutable="ProductCanvas",
        CFBundleIdentifier="local.productcanvas.desktop",
        CFBundleName=name,
        CFBundleDisplayName=name,
        CFBundlePackageType="APPL",
        CFBundleVersion="1",
        CFBundleShortVersionString="0.1.0",
        LSMinimumSystemVersion="14.0",
        NSHighResolutionCapable=True,
        NSPrincipalClass="NSApplication",
    )
    for fn in (
        "frontend/dist",
        "backend/alembic",
        "backend/presets",
        "scripts/launch.py",
    ):
        copy(root / fn, res / fn)
    for f in (root / "backend/app").glob("*.py"):
        copy(f, res / "backend/app" / f.name)
    base = Path(sys.base_prefix)
    runtime = res / "runtime"
    # The uv standalone interpreter links Python statically.
    copy(base / "bin/python3.12", runtime / "bin/python3.12")
    for package in ("react", "react-dom", "lucide-react", "next"):
        for file in (root / "frontend/node_modules" / package).glob(
            "[Ll][Ii][Cc][Ee][Nn][Ss][Ee]*"
        ):
            copy(file, res / "Notices" / package / file.name)
    lib = runtime / "lib/python3.12"
    shutil.copytree(
        base / "lib/python3.12",
        lib,
        ignore=shutil.ignore_patterns(
            "__pycache__",
            "*.pyc",
            "site-packages",
            "ensurepip",
            "idlelib",
            "tkinter",
            "turtledemo",
            "test",
            "tests",
            "_tkinter*",
            "config-3.12-*",
        ),
    )
    for config in lib.glob("_sysconfigdata*.py"):
        config.write_text(
            config.read_text().replace(str(base.resolve()), "/opt/productcanvas/runtime")
        )
    packages = Path(sys.prefix) / "lib/python3.12/site-packages"
    required = set(
        "PIL pillow alembic annotated_doc annotated_types anyio click fastapi h11 idna mako markupsafe multipart opentelemetry opentelemetry_api packaging pydantic pydantic_core python_multipart sqlalchemy starlette typing_extensions typing_inspection uvicorn".split()
    )
    for f in packages.iterdir():
        module = f.name.split("-")[0] if f.name.endswith(".dist-info") else f.stem
        if module in required:
            copy(f, lib / "site-packages" / f.name)
    icon = tmp / "AppIcon.iconset"
    icon.mkdir()
    for size in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            px = size * scale
            target = icon / (
                "icon_%dx%d" % (size, size) + ("@2x" if scale == 2 else "") + ".png"
            )
            subprocess.run(
                [
                    "sips",
                    "-s",
                    "format",
                    "png",
                    "-z",
                    str(px),
                    str(px),
                    root / "frontend/public/mark.svg",
                    "--out",
                    target,
                ],
                check=True,
                stdout=subprocess.DEVNULL,
            )
    run("iconutil", "-c", "icns", icon, "-o", res / "AppIcon.icns")
    info["CFBundleIconFile"] = "AppIcon"
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    run("codesign", "--force", "--sign", "-", "--timestamp=none", app)
    run("codesign", "--verify", "--deep", "--strict", app)
    zip_path = tmp / "ProductCanvas-Mac-arm64.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for file in sorted(app.rglob("*")):
            if file.is_file():
                bundle.write(file, file.relative_to(tmp))
        bundle.write(root / "docs/首次使用.txt", "首次使用.txt")
    with zipfile.ZipFile(zip_path) as z:
        assert not z.testzip()
        for file in z.namelist():
            raw = z.read(file)
            if any(
                secret in raw
                for secret in [
                    b"BEGIN RSA PRIVATE KEY",
                    b"BEGIN PRIVATE KEY",
                    b"dashscope.aliyuncs.com",
                    str(Path.home()).encode() + b"/",
                    b"DASHSCOPE_API_KEY",
                ]
            ):
                raise RuntimeError("交付检查未通过，请检查 " + file)
        assert not any(
            Path(f).name.startswith(".env")
            or f.endswith(
                (
                    ".productcanvas",
                    ".sqlite",
                    "signing.pem",
                    "issue.py",
                    "activation.py",
                    "license-public.pem",
                    "generation.py",
                    "smoke.py",
                    "configure.py",
                )
            )
            for f in z.namelist()
        )
    os.replace(zip_path, out / zip_path.name)
    print(
        "已核对本地签名和压缩包，大小",
        zip_path.name,
        (out / zip_path.name).stat().st_size // 1000000,
        "MB",
    )


with tempfile.TemporaryDirectory(dir=out) as folder:
    build(Path(folder))
