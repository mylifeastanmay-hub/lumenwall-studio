"""
LumenWall Studio — Native Windows WorkerW Desktop Engine & Local Companion Bridge.

Embeds a fullscreen Microsoft Edge (--app) HTML5 video or live LumenWall WebGL2 URL
behind Windows desktop icons using Progman -> 0x052C -> WorkerW -> SetParent.

Includes:
- Battery auto-pause via Win32 GetSystemPowerStatus
- Fullscreen game/app auto-pause via Win32 GetForegroundWindow + GetWindowRect
- HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run startup persistence
- CORS-enabled local HTTP bridge (default 127.0.0.1:47890) with strict input validation
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import html
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable, Optional

VERSION = "1.0.0"
DEFAULT_BRIDGE_HOST = "127.0.0.1"
DEFAULT_BRIDGE_PORT = 47890
DEFAULT_WALLPAPER_URL = "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism"
MAX_BODY_BYTES = 65_536
MAX_URL_LENGTH = 2048

ALLOWED_VIDEO_EXTENSIONS = frozenset({".mp4", ".webm", ".mkv", ".mov", ".m4v"})
ALLOWED_SHADERS = frozenset(
    {
        "obsidian-prism",
        "aurora-veil",
        "frosted-caustics",
        "iridescent-silk",
        "solar-amber",
        "deep-ocean-bokeh",
    }
)
ALLOWED_LOOP_PERIODS = frozenset({6, 8, 12})
RUN_KEY_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_VALUE_NAME = "LumenWallEngine"

# Win32 constants
SPAWN_WORKERW_MSG = 0x052C
SMTO_NORMAL = 0x0000
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
GWL_STYLE = -16
WS_CAPTION = 0x00C00000
WS_THICKFRAME = 0x00040000
WS_MINIMIZEBOX = 0x00020000
WS_MAXIMIZEBOX = 0x00010000
WS_SYSMENU = 0x00080000


class SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [
        ("ACLineStatus", wintypes.BYTE),
        ("BatteryFlag", wintypes.BYTE),
        ("BatteryLifePercent", wintypes.BYTE),
        ("SystemStatusFlag", wintypes.BYTE),
        ("BatteryLifeTime", wintypes.DWORD),
        ("BatteryFullLifeTime", wintypes.DWORD),
    ]


# ---------------------------------------------------------------------------
# Strict Input Validation & Security Helpers
# ---------------------------------------------------------------------------

def validate_url(raw_url: str) -> str:
    """Validate an http/https wallpaper URL and reject unsafe schemes or control chars."""
    if not isinstance(raw_url, str):
        raise ValueError("URL must be a string.")
    cleaned = raw_url.strip()
    if not cleaned:
        raise ValueError("URL cannot be empty.")
    if len(cleaned) > MAX_URL_LENGTH:
        raise ValueError("URL exceeds maximum allowed length.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError("URL contains invalid control characters.")

    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValueError("Only http and https URLs are permitted.")
    if not parsed.netloc or not parsed.hostname:
        raise ValueError("URL must include a valid hostname.")
    return cleaned


def validate_video_path(
    raw_path: str,
    allowed_dirs: Optional[list[Path]] = None,
    must_exist: bool = False,
) -> Path:
    """Validate a local video path, rejecting null bytes, traversal segments, and unsafe extensions."""
    if not isinstance(raw_path, str):
        raise ValueError("Video path must be a string.")
    cleaned = raw_path.strip()
    if not cleaned:
        raise ValueError("Video path cannot be empty.")
    if "\x00" in cleaned:
        raise ValueError("Video path contains null byte.")
    if "://" in cleaned:
        raise ValueError("Video path must be a local filesystem path, not a URL.")

    raw_obj = Path(cleaned)
    if ".." in raw_obj.parts:
        raise ValueError("Path traversal segments ('..') are not allowed.")

    resolved = raw_obj.resolve(strict=False)
    if resolved.suffix.lower() not in ALLOWED_VIDEO_EXTENSIONS:
        raise ValueError(
            f"Unsupported video extension '{resolved.suffix}'. Allowed: {sorted(ALLOWED_VIDEO_EXTENSIONS)}"
        )

    if allowed_dirs:
        safe_roots = [d.resolve(strict=False) for d in allowed_dirs]
        inside = False
        for root in safe_roots:
            try:
                resolved.relative_to(root)
                inside = True
                break
            except ValueError:
                continue
        if not inside:
            raise ValueError("Video path escapes allowed directory bounds.")

    if must_exist and not resolved.is_file():
        raise ValueError(f"Video file does not exist: {resolved}")
    return resolved


def _clamp_float(value: Any, low: float, high: float, default: float) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return default
    if num != num or num in (float("inf"), float("-inf")):
        return default
    return max(low, min(high, num))


def validate_preset(raw_preset: Any) -> dict[str, Any]:
    """Sanitize studio shader preset payload sent from the web studio."""
    if not isinstance(raw_preset, dict):
        return {}
    shader_id = raw_preset.get("shaderId", "obsidian-prism")
    if not isinstance(shader_id, str) or shader_id not in ALLOWED_SHADERS:
        raise ValueError(f"Invalid shaderId: {shader_id!r}")

    period_raw = raw_preset.get("loopPeriod", 8)
    try:
        period = int(period_raw)
    except (TypeError, ValueError):
        period = 8
    if period not in ALLOWED_LOOP_PERIODS:
        period = 8

    return {
        "shaderId": shader_id,
        "frostBlur": round(_clamp_float(raw_preset.get("frostBlur"), 0.0, 1.0, 0.28), 3),
        "chromaticDispersion": round(
            _clamp_float(raw_preset.get("chromaticDispersion"), 0.0, 1.0, 0.45), 3
        ),
        "refractionSpeed": round(
            _clamp_float(raw_preset.get("refractionSpeed"), 0.25, 2.0, 1.0), 3
        ),
        "loopPeriod": period,
        "hueShift": int(round(_clamp_float(raw_preset.get("hueShift"), -180.0, 180.0, 0.0))),
        "mouseParallax": round(
            _clamp_float(raw_preset.get("mouseParallax"), 0.0, 1.0, 0.55), 3
        ),
        "scrimOpacity": round(
            _clamp_float(raw_preset.get("scrimOpacity"), 0.0, 0.85, 0.22), 3
        ),
    }


def is_allowed_cors_origin(origin: Optional[str]) -> bool:
    """Restrict cross-origin bridge calls to local dev origins and LumenWall Vercel deployments."""
    if not origin:
        return False
    try:
        parsed = urllib.parse.urlparse(origin)
    except Exception:
        return False
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"}:
        return False
    return (
        host in {"localhost", "127.0.0.1"}
        or host == "lumenwall-studio.vercel.app"
        or host.endswith(".vercel.app")
    )


# ---------------------------------------------------------------------------
# Player HTML Generation (XSS-Safe)
# ---------------------------------------------------------------------------

def generate_player_html(
    video_path: Optional[Path] = None,
    source_url: Optional[str] = None,
    title: str = "LumenWall Desktop Player",
    scrim_opacity: float = 0.0,
) -> str:
    """Generate a minimal fullscreen HTML5 video or URL player with strict escaping."""
    if bool(video_path) == bool(source_url):
        raise ValueError("Provide exactly one of video_path or source_url.")

    safe_title = html.escape(str(title), quote=True)
    safe_scrim = _clamp_float(scrim_opacity, 0.0, 0.85, 0.0)

    if video_path is not None:
        safe_uri = html.escape(video_path.resolve(strict=False).as_uri(), quote=True)
        body_markup = (
            f'<video id="lw-video" autoplay loop muted playsinline src="{safe_uri}"></video>'
            f'<div class="scrim" style="background: rgba(7,9,15,{safe_scrim:.2f});"></div>'
        )
    else:
        validated = validate_url(source_url or "")
        safe_url = html.escape(validated, quote=True)
        body_markup = (
            f'<iframe id="lw-frame" src="{safe_url}" allow="autoplay" '
            f'sandbox="allow-scripts allow-same-origin"></iframe>'
            f'<div class="scrim" style="background: rgba(7,9,15,{safe_scrim:.2f});"></div>'
        )

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{safe_title}</title>
  <style>
    html, body {{
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #07090F;
    }}
    video, iframe {{
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      border: 0;
      object-fit: cover;
      display: block;
    }}
    .scrim {{
      position: fixed;
      inset: 0;
      pointer-events: none;
    }}
  </style>
</head>
<body>
  {body_markup}
</body>
</html>
"""


def write_player_html(html_text: str, output_dir: Optional[Path] = None) -> Path:
    base_dir = output_dir or Path(tempfile.gettempdir()) / "LumenWall"
    base_dir.mkdir(parents=True, exist_ok=True)
    player_file = base_dir / "player.html"
    player_file.write_text(html_text, encoding="utf-8")
    return player_file


# ---------------------------------------------------------------------------
# Power & Fullscreen Pause Policies (Pure & Testable)
# ---------------------------------------------------------------------------

def should_pause_for_power(
    ac_line_status: int,
    battery_flag: int,
    battery_percent: int,
    pause_on_battery: bool = True,
    low_battery_threshold: int = 100,
) -> tuple[bool, Optional[str]]:
    """
    Evaluate Win32 SYSTEM_POWER_STATUS fields:
    - ac_line_status: 0 = offline (battery), 1 = AC online, 255 = unknown
    - battery_flag: 128 = no system battery, 255 = unknown
    """
    if not pause_on_battery:
        return False, None
    # Desktop PCs with no system battery should never be paused as "on battery".
    if battery_flag == 128:
        return False, None
    if ac_line_status == 0:
        if battery_percent <= low_battery_threshold or battery_percent == 255:
            return True, "battery_power"
    return False, None


def is_rect_fullscreen(
    rect: tuple[int, int, int, int],
    screen_w: int,
    screen_h: int,
    tolerance: int = 4,
) -> bool:
    """Return True if a window rect covers the entire primary monitor bounds."""
    left, top, right, bottom = rect
    if screen_w <= 0 or screen_h <= 0:
        return False
    return (
        left <= tolerance
        and top <= tolerance
        and right >= screen_w - tolerance
        and bottom >= screen_h - tolerance
    )


def should_pause_for_foreground(
    rect: tuple[int, int, int, int],
    screen_w: int,
    screen_h: int,
    is_desktop_shell: bool = False,
    is_own_window: bool = False,
    pause_on_fullscreen: bool = True,
) -> tuple[bool, Optional[str]]:
    """Determine whether a foreground window warrants auto-pausing the wallpaper."""
    if not pause_on_fullscreen or is_desktop_shell or is_own_window:
        return False, None
    if is_rect_fullscreen(rect, screen_w, screen_h):
        return True, "fullscreen_app"
    return False, None


# ---------------------------------------------------------------------------
# Startup Persistence Helpers
# ---------------------------------------------------------------------------

def build_startup_command(
    python_exe: str,
    script_path: Path,
    url: Optional[str] = None,
    video: Optional[Path] = None,
    port: int = DEFAULT_BRIDGE_PORT,
) -> str:
    parts = [f'"{python_exe}"', f'"{script_path.resolve(strict=False)}"', "--bridge", "--port", str(int(port))]
    if url:
        safe_url = validate_url(url)
        parts.extend(["--url", f'"{safe_url}"'])
    elif video:
        parts.extend(["--video", f'"{video.resolve(strict=False)}"'])
    return " ".join(parts)


def install_startup(url: Optional[str] = None, video: Optional[Path] = None, port: int = DEFAULT_BRIDGE_PORT) -> str:
    if sys.platform != "win32":
        raise RuntimeError("Startup registry persistence is Windows-only.")
    import winreg

    cmd = build_startup_command(sys.executable, Path(__file__), url=url, video=video, port=port)
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
        winreg.SetValueEx(key, RUN_VALUE_NAME, 0, winreg.REG_SZ, cmd)
    return cmd


def uninstall_startup() -> bool:
    if sys.platform != "win32":
        raise RuntimeError("Startup registry persistence is Windows-only.")
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, RUN_VALUE_NAME)
        return True
    except FileNotFoundError:
        return False


# ---------------------------------------------------------------------------
# Win32 WorkerW Embedding
# ---------------------------------------------------------------------------

def find_edge_executable() -> Optional[str]:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


def _get_win32_power_status() -> tuple[int, int, int]:
    if sys.platform != "win32":
        return 1, 128, 100
    status = SYSTEM_POWER_STATUS()
    if ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(status)):
        return int(status.ACLineStatus), int(status.BatteryFlag), int(status.BatteryLifePercent)
    return 255, 255, 255


def _get_foreground_state(own_hwnd: Optional[int]) -> tuple[tuple[int, int, int, int], int, int, bool, bool]:
    if sys.platform != "win32":
        return (0, 0, 0, 0), 1920, 1080, True, False
    user32 = ctypes.windll.user32
    hwnd = user32.GetForegroundWindow()
    screen_w = int(user32.GetSystemMetrics(0))
    screen_h = int(user32.GetSystemMetrics(1))
    if not hwnd:
        return (0, 0, 0, 0), screen_w, screen_h, True, False

    if own_hwnd and hwnd == own_hwnd:
        return (0, 0, 0, 0), screen_w, screen_h, False, True

    class_buf = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, class_buf, 256)
    class_name = class_buf.value
    is_shell = class_name in {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"}

    rect = wintypes.RECT()
    if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return (0, 0, 0, 0), screen_w, screen_h, is_shell, False
    return (rect.left, rect.top, rect.right, rect.bottom), screen_w, screen_h, is_shell, False


def _locate_workerw_hwnd() -> Optional[int]:
    """
    Send 0x052C to Progman to split WorkerW behind SHELLDLL_DefView icons,
    then enumerate top-level windows to locate the sibling WorkerW handle.
    """
    if sys.platform != "win32":
        return None
    user32 = ctypes.windll.user32
    progman = user32.FindWindowW("Progman", None)
    if not progman:
        return None

    result = wintypes.DWORD(0)
    user32.SendMessageTimeoutW(
        progman, SPAWN_WORKERW_MSG, 0xD, 0x1, SMTO_NORMAL, 1000, ctypes.byref(result)
    )

    workerw_box: dict[str, Optional[int]] = {"hwnd": None}

    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def enum_cb(hwnd: int, _lparam: int) -> bool:
        defview = user32.FindWindowExW(hwnd, 0, "SHELLDLL_DefView", None)
        if defview:
            sibling = user32.FindWindowExW(0, hwnd, "WorkerW", None)
            if sibling:
                workerw_box["hwnd"] = int(sibling)
                return False
        return True

    user32.EnumWindows(WNDENUMPROC(enum_cb), 0)
    return workerw_box["hwnd"] or int(progman)


def _find_window_for_pid(target_pid: int) -> Optional[int]:
    if sys.platform != "win32":
        return None
    user32 = ctypes.windll.user32
    found: dict[str, Optional[int]] = {"hwnd": None}
    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def enum_cb(hwnd: int, _lparam: int) -> bool:
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = wintypes.DWORD(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value == target_pid:
            found["hwnd"] = int(hwnd)
            return False
        return True

    user32.EnumWindows(WNDENUMPROC(enum_cb), 0)
    return found["hwnd"]


def attach_window_to_workerw(child_hwnd: int) -> bool:
    """Strip window chrome and reparent child_hwnd onto the desktop WorkerW surface."""
    if sys.platform != "win32":
        return False
    workerw = _locate_workerw_hwnd()
    if not workerw:
        return False

    user32 = ctypes.windll.user32
    style = user32.GetWindowLongW(child_hwnd, GWL_STYLE)
    style &= ~(WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU)
    user32.SetWindowLongW(child_hwnd, GWL_STYLE, style)
    user32.SetParent(child_hwnd, workerw)

    screen_w = int(user32.GetSystemMetrics(0))
    screen_h = int(user32.GetSystemMetrics(1))
    user32.SetWindowPos(child_hwnd, 0, 0, 0, screen_w, screen_h, SWP_NOZORDER | SWP_NOACTIVATE)
    return True


# ---------------------------------------------------------------------------
# Engine Controller & HTTP Companion Bridge
# ---------------------------------------------------------------------------

class LumenWallEngine:
    """Manages active wallpaper playback state, pause policy, and desktop embedding."""

    def __init__(
        self,
        pause_on_battery: bool = True,
        pause_on_fullscreen: bool = True,
        enable_desktop_attach: bool = True,
        allowed_video_dirs: Optional[list[Path]] = None,
    ) -> None:
        self.pause_on_battery = pause_on_battery
        self.pause_on_fullscreen = pause_on_fullscreen
        self.enable_desktop_attach = enable_desktop_attach
        self.allowed_video_dirs = allowed_video_dirs
        self._lock = threading.Lock()
        self.active_url: Optional[str] = None
        self.active_video: Optional[str] = None
        self.active_preset: dict[str, Any] = {}
        self.paused = False
        self.pause_reason: Optional[str] = None
        self.manual_pause = False
        self.battery_mode = False
        self._process: Optional[subprocess.Popen[bytes]] = None
        self._child_hwnd: Optional[int] = None
        self._stop_event = threading.Event()
        self._monitor_thread: Optional[threading.Thread] = None

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "ok": True,
                "version": VERSION,
                "running": self._process is not None and self._process.poll() is None,
                "paused": self.paused,
                "pause_reason": self.pause_reason,
                "manual_pause": self.manual_pause,
                "battery_mode": self.battery_mode,
                "active_url": self.active_url,
                "active_video": self.active_video,
                "preset": dict(self.active_preset),
                "platform": sys.platform,
            }

    def apply(
        self,
        url: Optional[str] = None,
        video_path: Optional[str] = None,
        preset: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        if bool(url) == bool(video_path):
            raise ValueError("Provide exactly one of 'url' or 'video'.")

        validated_preset = validate_preset(preset or {})
        validated_url: Optional[str] = None
        validated_video: Optional[Path] = None

        if url:
            validated_url = validate_url(url)
        else:
            validated_video = validate_video_path(
                video_path or "", allowed_dirs=self.allowed_video_dirs, must_exist=True
            )

        with self._lock:
            self.active_url = validated_url
            self.active_video = str(validated_video) if validated_video else None
            self.active_preset = validated_preset
            self.manual_pause = False
            self.paused = False
            self.pause_reason = None

        if self.enable_desktop_attach and sys.platform == "win32":
            self._launch_edge_app(validated_url, validated_video, validated_preset)

        return self.get_status()

    def _launch_edge_app(
        self,
        url: Optional[str],
        video_path: Optional[Path],
        preset: dict[str, Any],
    ) -> None:
        self._terminate_process()
        edge = find_edge_executable()
        if not edge:
            raise RuntimeError("Microsoft Edge executable not found.")

        if video_path is not None:
            scrim = float(preset.get("scrimOpacity", 0.0))
            player_html = generate_player_html(video_path=video_path, scrim_opacity=scrim)
            target = write_player_html(player_html).as_uri()
        else:
            target = url or DEFAULT_WALLPAPER_URL

        profile_dir = Path(tempfile.gettempdir()) / "LumenWall" / "edge-profile"
        profile_dir.mkdir(parents=True, exist_ok=True)
        args = [
            edge,
            f"--app={target}",
            f"--user-data-dir={profile_dir}",
            "--no-first-run",
            "--disable-features=TranslateUI",
            "--autoplay-policy=no-user-gesture-required",
            "--window-position=0,0",
            "--window-size=1920,1080",
        ]
        proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self._process = proc

        hwnd = None
        for _ in range(30):
            if proc.poll() is not None:
                break
            hwnd = _find_window_for_pid(proc.pid)
            if hwnd:
                break
            time.sleep(0.15)
        if hwnd:
            self._child_hwnd = hwnd
            attach_window_to_workerw(hwnd)

    def pause(self, reason: str = "manual") -> dict[str, Any]:
        with self._lock:
            self.paused = True
            self.pause_reason = reason
            if reason == "manual":
                self.manual_pause = True
        return self.get_status()

    def resume(self) -> dict[str, Any]:
        with self._lock:
            self.manual_pause = False
            self.paused = False
            self.pause_reason = None
        return self.get_status()

    def _terminate_process(self) -> None:
        proc = self._process
        self._process = None
        self._child_hwnd = None
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

    def stop(self) -> dict[str, Any]:
        self._stop_event.set()
        self._terminate_process()
        with self._lock:
            self.paused = True
            self.pause_reason = "stopped"
        return self.get_status()

    def start_monitor(self, poll_interval: float = 2.0) -> None:
        if self._monitor_thread and self._monitor_thread.is_alive():
            return
        self._stop_event.clear()

        def _loop() -> None:
            while not self._stop_event.is_set():
                ac, bflag, bpct = _get_win32_power_status()
                bat_pause, bat_reason = should_pause_for_power(
                    ac, bflag, bpct, pause_on_battery=self.pause_on_battery
                )
                rect, sw, sh, is_shell, is_own = _get_foreground_state(self._child_hwnd)
                fs_pause, fs_reason = should_pause_for_foreground(
                    rect, sw, sh, is_shell, is_own, pause_on_fullscreen=self.pause_on_fullscreen
                )
                with self._lock:
                    self.battery_mode = bat_pause
                    if self.manual_pause:
                        self.paused = True
                        self.pause_reason = "manual"
                    elif bat_pause:
                        self.paused = True
                        self.pause_reason = bat_reason
                    elif fs_pause:
                        self.paused = True
                        self.pause_reason = fs_reason
                    else:
                        self.paused = False
                        self.pause_reason = None
                self._stop_event.wait(poll_interval)

        self._monitor_thread = threading.Thread(target=_loop, daemon=True)
        self._monitor_thread.start()


def make_bridge_handler(
    engine: LumenWallEngine,
    on_shutdown: Optional[Callable[[], None]] = None,
) -> type[BaseHTTPRequestHandler]:
    class BridgeHandler(BaseHTTPRequestHandler):
        def log_message(self, _fmt: str, *_args: Any) -> None:
            return  # keep console clean

        def _send_cors(self) -> None:
            origin = self.headers.get("Origin")
            if is_allowed_cors_origin(origin):
                self.send_header("Access-Control-Allow-Origin", origin or "")
                self.send_header("Vary", "Origin")
            elif self.path == "/api/health":
                self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

        def _send_json(self, status_code: int, payload: dict[str, Any]) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self._send_cors()
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._send_cors()
            self.end_headers()

        def do_GET(self) -> None:
            if self.path == "/api/health":
                status = engine.get_status()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "service": "lumenwall-bridge",
                        "version": VERSION,
                        "paused": status["paused"],
                        "pause_reason": status["pause_reason"],
                        "battery_mode": status["battery_mode"],
                        "active_url": status["active_url"],
                    },
                )
                return
            if self.path == "/api/status":
                self._send_json(200, engine.get_status())
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

        def do_POST(self) -> None:
            if self.path == "/api/pause":
                self._send_json(200, engine.pause("manual"))
                return
            if self.path == "/api/resume":
                self._send_json(200, engine.resume())
                return
            if self.path == "/api/stop":
                status = engine.stop()
                self._send_json(200, status)
                if on_shutdown is not None:
                    threading.Thread(target=on_shutdown, daemon=True).start()
                return
            if self.path == "/api/apply":
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    self._send_json(400, {"ok": False, "error": "Invalid Content-Length header."})
                    return
                if length < 0 or length > MAX_BODY_BYTES:
                    self._send_json(413, {"ok": False, "error": "Payload exceeds size limit."})
                    return

                raw = self.rfile.read(length) if length > 0 else b"{}"
                try:
                    data = json.loads(raw.decode("utf-8"))
                except (UnicodeDecodeError, json.JSONDecodeError):
                    self._send_json(400, {"ok": False, "error": "Malformed JSON payload."})
                    return
                if not isinstance(data, dict):
                    self._send_json(400, {"ok": False, "error": "JSON body must be an object."})
                    return

                try:
                    status = engine.apply(
                        url=data.get("url"),
                        video_path=data.get("video"),
                        preset=data.get("preset"),
                    )
                    self._send_json(200, status)
                except ValueError as exc:
                    self._send_json(400, {"ok": False, "error": str(exc)})
                except Exception as exc:
                    self._send_json(500, {"ok": False, "error": str(exc)})
                return

            self._send_json(404, {"ok": False, "error": "Not found"})

    return BridgeHandler


def create_bridge_server(
    engine: LumenWallEngine,
    host: str = DEFAULT_BRIDGE_HOST,
    port: int = DEFAULT_BRIDGE_PORT,
) -> ThreadingHTTPServer:
    server_box: dict[str, ThreadingHTTPServer] = {}

    def _shutdown() -> None:
        srv = server_box.get("srv")
        if srv is not None:
            srv.shutdown()

    handler = make_bridge_handler(engine, on_shutdown=_shutdown)
    srv = ThreadingHTTPServer((host, port), handler)
    server_box["srv"] = srv
    return srv


def send_stop_signal(port: int = DEFAULT_BRIDGE_PORT) -> bool:
    req = urllib.request.Request(
        f"http://{DEFAULT_BRIDGE_HOST}:{int(port)}/api/stop",
        method="POST",
        data=b"{}",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            return resp.status == 200
    except Exception:
        return False


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="LumenWall Native Windows WorkerW Desktop Engine")
    parser.add_argument("--video", type=str, default=None, help="Path to local loopable video file")
    parser.add_argument("--url", type=str, default=None, help="Live LumenWall Studio wallpaper URL")
    parser.add_argument("--bridge", action="store_true", help="Run local HTTP companion bridge")
    parser.add_argument("--port", type=int, default=DEFAULT_BRIDGE_PORT, help="Bridge port (default 47890)")
    parser.add_argument("--install-startup", action="store_true", help="Register HKCU Run startup entry")
    parser.add_argument("--uninstall-startup", action="store_true", help="Remove HKCU Run startup entry")
    parser.add_argument("--stop", action="store_true", help="Stop a running LumenWall bridge instance")
    parser.add_argument("--no-battery-pause", action="store_true", help="Disable auto-pause on battery")
    parser.add_argument("--no-fullscreen-pause", action="store_true", help="Disable auto-pause on fullscreen apps")
    args = parser.parse_args(argv)

    if args.stop:
        ok = send_stop_signal(args.port)
        print("Stopped LumenWall bridge." if ok else "No running LumenWall bridge found.")
        return 0 if ok else 1

    if args.uninstall_startup:
        removed = uninstall_startup()
        print("Removed LumenWall startup entry." if removed else "No startup entry found.")
        return 0

    if args.install_startup:
        video_obj = validate_video_path(args.video, must_exist=False) if args.video else None
        cmd = install_startup(url=args.url, video=video_obj, port=args.port)
        print(f"Registered startup command: {cmd}")
        return 0

    engine = LumenWallEngine(
        pause_on_battery=not args.no_battery_pause,
        pause_on_fullscreen=not args.no_fullscreen_pause,
    )

    if args.video or args.url:
        engine.apply(url=args.url, video_path=args.video)

    if args.bridge:
        engine.start_monitor()
        srv = create_bridge_server(engine, host=DEFAULT_BRIDGE_HOST, port=args.port)
        print(f"LumenWall bridge listening on http://{DEFAULT_BRIDGE_HOST}:{args.port}")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            engine.stop()
            srv.server_close()
        return 0

    if not args.video and not args.url:
        parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
