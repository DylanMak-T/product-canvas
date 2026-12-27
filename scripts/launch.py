from pathlib import Path
import os, sys, subprocess, socket, threading, time, secrets, signal
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
os.umask(0o077)
sock = socket.socket()
try:
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("127.0.0.1", int(os.getenv("CANVAS_PORT", "13870"))))
except OSError:
    raise SystemExit("请回到原工作台，或在原启动窗口按 Control+C 后重新启动。")
port = sock.getsockname()[1]
os.environ["CANVAS_PORT"] = str(port)
from app import main

server = uvicorn.Server(uvicorn.Config(main.app, access_log=False, log_level="warning"))
reopen = threading.Event()
reopen.set()
if sys.platform == "darwin" and sys.flags.isolated:
    signal.signal(signal.SIGWINCH, lambda *_: reopen.set())


def show():
    while not server.started:
        time.sleep(0.1)
    print("Product Canvas 已启动。保留此窗口，按 Control+C 停止。", flush=True)
    while reopen.wait():
        reopen.clear()
        ticket = secrets.token_urlsafe(32)
        main.TICKET = ticket
        subprocess.run(
            ["/usr/bin/open", f"http://127.0.0.1:{port}/#" + ticket],
            check=False,
            stderr=subprocess.DEVNULL,
        )


threading.Thread(target=show, daemon=True).start()
server.run(sockets=[sock])
