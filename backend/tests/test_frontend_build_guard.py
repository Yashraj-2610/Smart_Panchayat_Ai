"""Tests for the production build guard in web/vite.config.ts.

These tests run the real Vite CLI, so they need `web/node_modules`. They are
skipped when the dependencies are not installed.
"""
import os
import shutil
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

import pytest

WEB_DIR = Path(__file__).resolve().parents[2] / "web"
VITE_BIN = WEB_DIR / "node_modules" / "vite" / "bin" / "vite.js"
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(
    not VITE_BIN.exists() or NODE is None,
    reason="web/node_modules or node is not installed",
)

PRODUCTION_API = "https://panchayat-backend-adyy.onrender.com/api/v1"
STAGING_API = "https://panchayat-backend-staging.onrender.com/api/v1"


def _run_vite(args: list[str], api_base: str | None) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env.pop("VITE_API_BASE_URL", None)
    if api_base is not None:
        env["VITE_API_BASE_URL"] = api_base
    return subprocess.run(
        [NODE, str(VITE_BIN), *args],
        cwd=str(WEB_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=300,
        stdin=subprocess.DEVNULL,
    )


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def test_production_api_url_fails_the_build():
    result = _run_vite(["build", "--logLevel", "error"], PRODUCTION_API)
    output = result.stdout + result.stderr
    assert result.returncode != 0, output
    assert "production API" in output


def test_staging_api_url_builds():
    result = _run_vite(["build", "--logLevel", "error"], STAGING_API)
    assert result.returncode == 0, result.stdout + result.stderr


def test_dev_server_starts_without_api_base():
    """Local development must keep working with an empty VITE_API_BASE_URL."""
    port = _free_port()
    env = os.environ.copy()
    env.pop("VITE_API_BASE_URL", None)
    process = subprocess.Popen(
        [
            NODE,
            str(VITE_BIN),
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--strictPort",
        ],
        cwd=str(WEB_DIR),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        deadline = time.time() + 45
        body = None
        while time.time() < deadline and process.poll() is None:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2) as response:
                    body = response.read().decode("utf-8", "replace")
                    break
            except Exception:
                time.sleep(0.5)
        assert body is not None, "the dev server did not answer"
        assert 'id="root"' in body
    finally:
        process.terminate()
        try:
            process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            process.kill()
