"""Production factory for one read-only Expo export and the existing same-origin API."""

import json
import os
import re
from hashlib import sha256
from pathlib import Path

from fastapi import HTTPException, Response

from app.config import Settings
from app.main import create_app

CSP = (
    "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; "
    "form-action 'self'; worker-src 'self'; manifest-src 'self'; "
    "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client; "
    "frame-src https://accounts.google.com/gsi/; "
    "connect-src 'self' https://accounts.google.com/gsi/; "
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; "
    "img-src 'self' data:; font-src 'self'"
)
TYPES = {
    ".js": "text/javascript",
    ".html": "text/html",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ttf": "font/ttf",
}
PUBLIC = re.compile(
    r"/(?:index\.html|app\.webmanifest|vault-crypto\.js|doable-(180|192|512)\.png|"
    r"_expo/static/js/web/[^/]+\.js|assets/.+\.(?:png|webp|gif|ttf))"
)


def load_shell(root: Path) -> dict[str, bytes]:
    """Reject a mixed export before serving requests. Never map request input to disk."""
    root = root.resolve(strict=True)
    worker = (root / "sw.js").read_bytes()
    line, source = worker.decode().split("\n", 1)
    version, manifest = line.removesuffix(";").split(", FILES=", 1)
    if version != 'const VERSION="' + sha256((manifest + source).encode()).hexdigest() + '"':
        raise ValueError("Shell version mismatch")
    files = {"/sw.js": worker}
    for key, digest in json.loads(manifest).items():
        if not PUBLIC.fullmatch(key) or "\\" in key or ":" in key:
            raise ValueError("Unexpected shell path")
        file = (root / key[1:]).resolve(strict=True)
        if not file.is_relative_to(root) or ".." in key.split("/"):
            raise ValueError("Invalid asset location")
        data = file.read_bytes()
        if sha256(data).hexdigest() != digest:
            raise ValueError("Shell asset mismatch")
        files[key] = data
    if not {"/index.html", "/app.webmanifest", "/vault-crypto.js"} <= files.keys():
        raise ValueError("Incomplete application shell")
    # Use the same explicit navigation allowlist as the exported service worker.
    routes = json.loads(source.split("const routes = new Set(", 1)[1].split(");", 1)[0])
    for route in routes:
        if not re.fullmatch(r"/[a-z/-]*", route) or route.split("/")[1] in {"api", "admin"}:
            raise ValueError("Reserved navigation path")
        files[route] = files["/index.html"]
    return files


def create_release(settings: Settings | None = None, root: Path | None = None):
    api = create_app(settings)
    if api.state.settings.env != "production":
        raise RuntimeError("Production settings required")
    files = load_shell(root or Path(os.environ["DOABLE_WEB_ROOT"]))

    @api.api_route("/{asset_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def public_file(asset_path: str):
        data = files.get("/" + asset_path)
        if data is None:
            raise HTTPException(404)
        return Response(data, media_type=TYPES.get(Path(asset_path).suffix, "text/html"))

    @api.middleware("http")
    async def shell_headers(request, call_next):
        response = await call_next(request)
        if request.scope.get("endpoint") is public_file and response.status_code == 200:
            response.headers["Content-Security-Policy"] = CSP
            response.headers["Cache-Control"] = "no-cache, must-revalidate"
            response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
            response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response

    return api
