import os
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
ROOT = BASE.parent
USER = str(os.getuid())
HOME = Path(os.environ.get("CANVAS_HOME", ROOT / "data" / USER))
HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
PORT = int(os.getenv("CANVAS_PORT", "13870"))
