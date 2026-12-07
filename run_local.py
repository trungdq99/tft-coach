"""Local development server launcher for TFT Coach Web App (127.0.0.1:8765)."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import uvicorn


def main() -> None:
    web_root = Path(__file__).resolve().parent
    if str(web_root) not in sys.path:
        sys.path.insert(0, str(web_root))
    os.environ["PYTHONPATH"] = f"{web_root}{os.pathsep}{os.environ.get('PYTHONPATH', '')}".rstrip(os.pathsep)

    host = os.environ.get("TFT_WEB_HOST", "127.0.0.1")
    port = int(os.environ.get("TFT_WEB_PORT", "8765"))
    reload_flag = os.environ.get("TFT_WEB_RELOAD", "").lower() in ("1", "true", "yes")

    if reload_flag:
        uvicorn.run(
            "api.index:app",
            host=host,
            port=port,
            reload=True,
            reload_dirs=[str(web_root)],
            app_dir=str(web_root),
            log_level="info",
        )
    else:
        from api.index import app

        uvicorn.run(
            app,
            host=host,
            port=port,
            log_level="info",
        )


if __name__ == "__main__":
    main()
