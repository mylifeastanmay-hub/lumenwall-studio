"""
LumenWall Studio — Native Windows 10 & 11 (24H2/25H2) GPU Wallpaper Engine v2.0.

Fuses a true frameless, zero-titlebar, zero-taskbar, click-through GPU canvas
directly behind Windows desktop icons (SHELLDLL_DefView):
- Windows 11 24H2/25H2 (Build >= 26100): WS_CHILD of Progman inserted immediately
  behind SHELLDLL_DefView (in front of child WorkerW).
- Windows 10 / Windows 11 23H2: WS_CHILD of the top-level sibling WorkerW.

Primary renderer: PyQt6 native GPU QOpenGLWidget running the exact same 6
mathematically seamless periodic GLSL glassmorphism shaders + OpenCV local
video loop playback (with smooth QPainter 2D fallback).
Optional fallback: --backend edge (borderless kiosk Edge) when PyQt6 is absent.
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import html
import importlib.util
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable, Optional

VERSION = "2.0.0"
DEFAULT_BRIDGE_HOST = "127.0.0.1"
DEFAULT_BRIDGE_PORT = 47890
DEFAULT_WALLPAPER_URL = "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism"
MAX_BODY_BYTES = 65_536
MAX_VIDEO_UPLOAD_BYTES = 80 * 1024 * 1024  # 80 MB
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
SHADER_ORDER = [
    "obsidian-prism",
    "aurora-veil",
    "frosted-caustics",
    "iridescent-silk",
    "solar-amber",
    "deep-ocean-bokeh",
]
ALLOWED_LOOP_PERIODS = frozenset({6, 8, 12})
RUN_KEY_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_VALUE_NAME = "LumenWallEngine"

# Win32 constants
SPAWN_WORKERW_MSG = 0x052C
SMTO_NORMAL = 0x0000
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_FRAMECHANGED = 0x0020
SWP_SHOWWINDOW = 0x0040
GWL_STYLE = -16
GWL_EXSTYLE = -20
WS_CHILD = 0x40000000
WS_VISIBLE = 0x10000000
WS_CLIPSIBLINGS = 0x04000000
WS_POPUP = 0x80000000
WS_CAPTION = 0x00C00000
WS_THICKFRAME = 0x00040000
WS_BORDER = 0x00800000
WS_MINIMIZEBOX = 0x00020000
WS_MAXIMIZEBOX = 0x00010000
WS_SYSMENU = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_NOACTIVATE = 0x08000000
SM_XVIRTUALSCREEN = 76
SM_YVIRTUALSCREEN = 77
SM_CXVIRTUALSCREEN = 78
SM_CYVIRTUALSCREEN = 79
RDW_INVALIDATE = 0x0001
RDW_ERASE = 0x0004
RDW_ALLCHILDREN = 0x0080
RDW_UPDATENOW = 0x0100


class SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [
        ("ACLineStatus", wintypes.BYTE),
        ("BatteryFlag", wintypes.BYTE),
        ("BatteryLifePercent", wintypes.BYTE),
        ("SystemStatusFlag", wintypes.BYTE),
        ("BatteryLifeTime", wintypes.DWORD),
        ("BatteryFullLifeTime", wintypes.DWORD),
    ]


class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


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


def detect_video_extension(data: bytes, _content_type: str = "") -> Optional[str]:
    """Validate uploaded video magic bytes strictly to prevent arbitrary file writes."""
    if len(data) < 16:
        return None
    # WebM / Matroska EBML header
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return ".webm"
    # ISO BMFF (MP4 / MOV / M4V) contains 'ftyp' at bytes 4..8
    if data[4:8] == b"ftyp":
        return ".mp4"
    return None


def _clamp_float(value: Any, low: float, high: float, default: float) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return default
    if num != num or num in (float("inf"), float("-inf")):
        return default
    return max(low, min(high, num))


def default_preset() -> dict[str, Any]:
    return {
        "shaderId": "obsidian-prism",
        "frostBlur": 0.28,
        "chromaticDispersion": 0.45,
        "refractionSpeed": 1.0,
        "loopPeriod": 8,
        "hueShift": 0,
        "mouseParallax": 0.55,
        "scrimOpacity": 0.22,
    }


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


def parse_preset_from_url(raw_url: str) -> dict[str, Any]:
    """Extract and sanitize studio shader uniforms from a LumenWall player URL."""
    validated = validate_url(raw_url)
    parsed = urllib.parse.urlparse(validated)
    qs = urllib.parse.parse_qs(parsed.query)

    def _first(key: str, default: Any) -> Any:
        vals = qs.get(key)
        return vals[0] if vals else default

    shader = _first("shader", "obsidian-prism")
    if shader not in ALLOWED_SHADERS:
        shader = "obsidian-prism"

    return validate_preset(
        {
            "shaderId": shader,
            "frostBlur": _first("frost", 0.28),
            "chromaticDispersion": _first("disp", 0.45),
            "refractionSpeed": _first("speed", 1.0),
            "loopPeriod": _first("period", 8),
            "hueShift": _first("hue", 0),
            "mouseParallax": _first("parallax", 0.55),
            "scrimOpacity": _first("scrim", 0.22),
        }
    )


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


def has_native_pyqt6() -> bool:
    try:
        if importlib.util.find_spec("PyQt6") is None:
            return False
        return bool(
            importlib.util.find_spec("PyQt6.QtWidgets")
            and importlib.util.find_spec("PyQt6.QtOpenGLWidgets")
        )
    except (ImportError, ModuleNotFoundError):
        return False


def default_video_storage_dir() -> Path:
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        return Path(local_app) / "LumenWall" / "videos"
    return Path(tempfile.gettempdir()) / "LumenWall" / "videos"


# ---------------------------------------------------------------------------
# Player HTML Generation (Fallback Edge Backend, XSS-Safe)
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
      margin: 0; padding: 0; width: 100%; height: 100%;
      overflow: hidden; background: #07090F;
    }}
    video, iframe {{
      position: fixed; inset: 0; width: 100vw; height: 100vh;
      border: 0; object-fit: cover; display: block;
    }}
    .scrim {{ position: fixed; inset: 0; pointer-events: none; }}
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
    low_battery_threshold: int = 20,
) -> tuple[bool, Optional[str]]:
    """
    Evaluate Win32 SYSTEM_POWER_STATUS fields:
    - ac_line_status: 0 = offline (battery), 1 = AC online, 255 = unknown
    - battery_flag: 128 = no system battery, 255 = unknown
    """
    if not pause_on_battery:
        return False, None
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
    if not pause_on_fullscreen or is_desktop_shell or is_own_window:
        return False, None
    if is_rect_fullscreen(rect, screen_w, screen_h):
        return True, "fullscreen_app"
    return False, None


# ---------------------------------------------------------------------------
# Dual-Generation Win32 Desktop Host Resolution (Win10/23H2 & Win11 24H2/25H2)
# ---------------------------------------------------------------------------

def resolve_desktop_host(
    progman_hwnd: int,
    progman_defview_hwnd: int,
    progman_workerw_hwnd: int,
    top_workerw_sibling_hwnd: int,
) -> Optional[dict[str, Any]]:
    """
    Pure policy selecting the correct Win32 parent & Z-order insertion handle.

    - Windows 11 24H2/25H2 (Build >= 26100): Raised desktop places BOTH
      SHELLDLL_DefView and WorkerW as direct children of Progman. Parent onto
      Progman and insert immediately AFTER (behind) SHELLDLL_DefView.
    - Windows 10 / Windows 11 23H2: Classic desktop places a sibling WorkerW
      behind the top-level window owning SHELLDLL_DefView.
    """
    if progman_hwnd and progman_defview_hwnd and progman_workerw_hwnd:
        return {
            "mode": "progman_behind_defview",
            "parent_hwnd": int(progman_hwnd),
            "insert_after": int(progman_defview_hwnd),
        }
    if progman_hwnd and progman_defview_hwnd:
        return {
            "mode": "progman_behind_defview",
            "parent_hwnd": int(progman_hwnd),
            "insert_after": int(progman_defview_hwnd),
        }
    if top_workerw_sibling_hwnd:
        return {
            "mode": "workerw_sibling",
            "parent_hwnd": int(top_workerw_sibling_hwnd),
            "insert_after": 0,
        }
    if progman_hwnd:
        return {
            "mode": "progman_root",
            "parent_hwnd": int(progman_hwnd),
            "insert_after": 0,
        }
    return None


def enable_per_monitor_dpi() -> None:
    if sys.platform != "win32":
        return
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass


def get_virtual_screen_bounds() -> tuple[int, int, int, int]:
    if sys.platform != "win32":
        return (0, 0, 1920, 1080)
    u32 = ctypes.windll.user32
    vx = int(u32.GetSystemMetrics(SM_XVIRTUALSCREEN))
    vy = int(u32.GetSystemMetrics(SM_YVIRTUALSCREEN))
    vw = int(u32.GetSystemMetrics(SM_CXVIRTUALSCREEN))
    vh = int(u32.GetSystemMetrics(SM_CYVIRTUALSCREEN))
    if vw <= 0 or vh <= 0:
        return (0, 0, int(u32.GetSystemMetrics(0)), int(u32.GetSystemMetrics(1)))
    return (vx, vy, vw, vh)


def _locate_desktop_host() -> Optional[dict[str, Any]]:
    if sys.platform != "win32":
        return None
    u32 = ctypes.windll.user32
    progman = int(u32.FindWindowW("Progman", None))
    if not progman:
        return None

    # Ask Progman to initialize raised desktop / WorkerW separation
    result = wintypes.DWORD(0)
    u32.SendMessageTimeoutW(
        progman, SPAWN_WORKERW_MSG, 0xD, 0x1, SMTO_NORMAL, 1000, ctypes.byref(result)
    )
    u32.SendMessageTimeoutW(
        progman, SPAWN_WORKERW_MSG, 0, 0, SMTO_NORMAL, 1000, ctypes.byref(result)
    )

    progman_defview = int(u32.FindWindowExW(progman, 0, "SHELLDLL_DefView", None))
    progman_workerw = int(u32.FindWindowExW(progman, 0, "WorkerW", None))

    top_workerw_box: dict[str, int] = {"hwnd": 0}
    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def enum_cb(hwnd: int, _lparam: int) -> bool:
        defview = u32.FindWindowExW(hwnd, 0, "SHELLDLL_DefView", None)
        if defview:
            sibling = u32.FindWindowExW(0, hwnd, "WorkerW", None)
            if sibling:
                top_workerw_box["hwnd"] = int(sibling)
                return False
        return True

    u32.EnumWindows(WNDENUMPROC(enum_cb), 0)
    return resolve_desktop_host(
        progman_hwnd=progman,
        progman_defview_hwnd=progman_defview,
        progman_workerw_hwnd=progman_workerw,
        top_workerw_sibling_hwnd=top_workerw_box["hwnd"],
    )


def attach_window_to_desktop(child_hwnd: int) -> Optional[dict[str, Any]]:
    """
    Strip window chrome, remove taskbar/Alt+Tab presence, enable click-through,
    and fuse child_hwnd directly behind desktop icons (SHELLDLL_DefView).
    """
    if sys.platform != "win32":
        return None
    host = _locate_desktop_host()
    if not host:
        return None

    u32 = ctypes.windll.user32
    # Explicit 64-bit-safe prototypes prevent ctypes signed-32-bit OverflowError
    u32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
    u32.GetWindowLongW.restype = ctypes.c_uint32
    u32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_uint32]
    u32.SetWindowLongW.restype = ctypes.c_uint32
    u32.SetParent.argtypes = [wintypes.HWND, wintypes.HWND]
    u32.SetParent.restype = wintypes.HWND
    u32.SetWindowPos.argtypes = [
        wintypes.HWND,
        wintypes.HWND,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_uint,
    ]
    u32.SetWindowPos.restype = wintypes.BOOL

    parent = int(host["parent_hwnd"])
    insert_after = int(host["insert_after"])
    _vx, _vy, vw, vh = get_virtual_screen_bounds()

    # Configure strict WS_CHILD styles (no titlebar, no border, no popup)
    style = int(u32.GetWindowLongW(child_hwnd, GWL_STYLE)) & 0xFFFFFFFF
    style &= ~(
        WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_BORDER | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU
    )
    style |= WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS
    u32.SetWindowLongW(child_hwnd, GWL_STYLE, ctypes.c_uint32(style & 0xFFFFFFFF))

    # Remove taskbar entry (WS_EX_APPWINDOW) & enable tool/click-through/no-activate
    ex_style = int(u32.GetWindowLongW(child_hwnd, GWL_EXSTYLE)) & 0xFFFFFFFF
    ex_style &= ~WS_EX_APPWINDOW
    ex_style |= WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT
    u32.SetWindowLongW(child_hwnd, GWL_EXSTYLE, ctypes.c_uint32(ex_style & 0xFFFFFFFF))

    u32.SetParent(child_hwnd, parent)
    u32.SetWindowPos(
        child_hwnd,
        insert_after,
        0,
        0,
        vw,
        vh,
        SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
    )
    return {
        "mode": host["mode"],
        "parent_hwnd": parent,
        "insert_after": insert_after,
        "width": vw,
        "height": vh,
    }


def repaint_desktop_shell() -> None:
    if sys.platform != "win32":
        return
    u32 = ctypes.windll.user32
    progman = int(u32.FindWindowW("Progman", None))
    if progman:
        u32.RedrawWindow(
            progman,
            None,
            None,
            RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN | RDW_UPDATENOW,
        )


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

    exe_path = Path(sys.executable)
    pythonw = exe_path.with_name("pythonw.exe")
    runner = str(pythonw if pythonw.is_file() else exe_path)
    cmd = build_startup_command(runner, Path(__file__), url=url, video=video, port=port)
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
# Win32 Sensors (Power, Foreground Fullscreen, Passive Cursor)
# ---------------------------------------------------------------------------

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
    u32 = ctypes.windll.user32
    hwnd = u32.GetForegroundWindow()
    screen_w = int(u32.GetSystemMetrics(0))
    screen_h = int(u32.GetSystemMetrics(1))
    if not hwnd:
        return (0, 0, 0, 0), screen_w, screen_h, True, False
    if own_hwnd and hwnd == own_hwnd:
        return (0, 0, 0, 0), screen_w, screen_h, False, True

    class_buf = ctypes.create_unicode_buffer(256)
    u32.GetClassNameW(hwnd, class_buf, 256)
    class_name = class_buf.value
    is_shell = class_name in {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"}

    rect = wintypes.RECT()
    if not u32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return (0, 0, 0, 0), screen_w, screen_h, is_shell, False
    return (rect.left, rect.top, rect.right, rect.bottom), screen_w, screen_h, is_shell, False


def _get_normalized_cursor() -> tuple[float, float]:
    if sys.platform != "win32":
        return (0.0, 0.0)
    pt = POINT()
    u32 = ctypes.windll.user32
    if not u32.GetCursorPos(ctypes.byref(pt)):
        return (0.0, 0.0)
    vx, vy, vw, vh = get_virtual_screen_bounds()
    nx = ((pt.x - vx) / max(vw, 1)) * 2.0 - 1.0
    ny = -(((pt.y - vy) / max(vh, 1)) * 2.0 - 1.0)
    return (max(-1.0, min(1.0, nx)), max(-1.0, min(1.0, ny)))


def find_edge_executable() -> Optional[str]:
    for path in (
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ):
        if os.path.isfile(path):
            return path
    return None


def _find_window_for_pid(target_pid: int) -> Optional[int]:
    if sys.platform != "win32":
        return None
    u32 = ctypes.windll.user32
    found: dict[str, Optional[int]] = {"hwnd": None}
    WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def enum_cb(hwnd: int, _lparam: int) -> bool:
        if not u32.IsWindowVisible(hwnd):
            return True
        pid = wintypes.DWORD(0)
        u32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value == target_pid:
            found["hwnd"] = int(hwnd)
            return False
        return True

    u32.EnumWindows(WNDENUMPROC(enum_cb), 0)
    return found["hwnd"]


# ---------------------------------------------------------------------------
# Engine Controller (Thread-Safe Hot-Swap State)
# ---------------------------------------------------------------------------

class LumenWallEngine:
    """Manages active wallpaper playback state, pause policy, and desktop embedding."""

    def __init__(
        self,
        pause_on_battery: bool = True,
        pause_on_fullscreen: bool = True,
        enable_desktop_attach: bool = True,
        allowed_video_dirs: Optional[list[Path]] = None,
        backend: str = "auto",
    ) -> None:
        self.pause_on_battery = pause_on_battery
        self.pause_on_fullscreen = pause_on_fullscreen
        self.enable_desktop_attach = enable_desktop_attach
        self.allowed_video_dirs = allowed_video_dirs
        if backend == "auto":
            self.backend = "native-opengl" if has_native_pyqt6() else "edge"
        else:
            self.backend = backend

        self._lock = threading.Lock()
        self.active_url: Optional[str] = None
        self.active_video: Optional[str] = None
        self.active_preset: dict[str, Any] = default_preset()
        self.generation: int = 0
        self.paused = False
        self.pause_reason: Optional[str] = None
        self.manual_pause = False
        self.battery_mode = False
        self.attached = False
        self.attach_mode: Optional[str] = None
        self.stopped = False
        self._process: Optional[subprocess.Popen[bytes]] = None
        self._child_hwnd: Optional[int] = None
        self._stop_event = threading.Event()
        self._monitor_thread: Optional[threading.Thread] = None

    def mark_attached(self, info: Optional[dict[str, Any]], hwnd: Optional[int] = None) -> None:
        with self._lock:
            self.attached = bool(info)
            self.attach_mode = info.get("mode") if info else None
            self._child_hwnd = hwnd

    def snapshot_for_renderer(self) -> dict[str, Any]:
        with self._lock:
            return {
                "generation": self.generation,
                "active_video": self.active_video,
                "preset": dict(self.active_preset),
                "paused": self.paused,
                "stopped": self.stopped,
            }

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            if self.backend == "native-opengl":
                running = not self.stopped and (self.attached or not self.enable_desktop_attach)
                attached = self.attached
            else:
                running = self._process is not None and self._process.poll() is None
                attached = self.attached and running
            return {
                "ok": True,
                "version": VERSION,
                "backend": self.backend,
                "attached": attached,
                "attach_mode": self.attach_mode if attached else None,
                "running": running,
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

        validated_url: Optional[str] = None
        validated_video: Optional[Path] = None

        if url:
            validated_url = validate_url(url)
            url_preset = parse_preset_from_url(validated_url)
            if preset:
                merged = dict(url_preset)
                merged.update(preset)
                validated_preset = validate_preset(merged)
            else:
                validated_preset = url_preset
        else:
            if (
                self.backend == "native-opengl"
                and self.enable_desktop_attach
                and importlib.util.find_spec("cv2") is None
            ):
                raise ValueError(
                    "OpenCV (opencv-python) is required for native video wallpaper playback. "
                    "Run: pip install opencv-python"
                )
            validated_video = validate_video_path(
                video_path or "", allowed_dirs=self.allowed_video_dirs, must_exist=True
            )
            validated_preset = validate_preset(preset or self.active_preset)

        with self._lock:
            self.active_url = validated_url
            self.active_video = str(validated_video) if validated_video else None
            self.active_preset = validated_preset
            self.generation += 1
            self.manual_pause = False
            self.paused = False
            self.pause_reason = None
            self.stopped = False

        if self.backend == "edge" and self.enable_desktop_attach and sys.platform == "win32":
            self._launch_edge_fallback(validated_url, validated_video, validated_preset)

        return self.get_status()

    def _launch_edge_fallback(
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
        _vx, _vy, vw, vh = get_virtual_screen_bounds()
        args = [
            edge,
            f"--app={target}",
            "--kiosk",
            f"--user-data-dir={profile_dir}",
            "--no-first-run",
            "--disable-features=TranslateUI",
            "--autoplay-policy=no-user-gesture-required",
            "--window-position=0,0",
            f"--window-size={vw},{vh}",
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
            info = attach_window_to_desktop(hwnd)
            self.mark_attached(info, hwnd=hwnd)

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
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()
        with self._lock:
            if self.backend == "edge":
                self.attached = False
                self.attach_mode = None
                self._child_hwnd = None

    def stop(self) -> dict[str, Any]:
        self._stop_event.set()
        self._terminate_process()
        with self._lock:
            self.stopped = True
            self.paused = True
            self.pause_reason = "stopped"
            self.attached = False
            self._child_hwnd = None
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
                    if self.stopped:
                        self.paused = True
                        self.pause_reason = "stopped"
                    elif self.manual_pause:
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


# ---------------------------------------------------------------------------
# Native GPU GLSL 330 Core Shaders (Matching Web Studio 1:1)
# ---------------------------------------------------------------------------

NATIVE_VERTEX_SHADER = """#version 330 core
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
}
"""

NATIVE_FRAGMENT_SHADER = """#version 330 core
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uPhase;
uniform float uFrost;
uniform float uDispersion;
uniform float uHueShift;
uniform vec2 uMouse;
uniform float uParallax;
uniform float uScrim;
uniform int uShaderIndex;

const float TAU = 6.28318530718;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
}

vec3 hueRotate(vec3 col, float angle) {
    const vec3 k = vec3(0.57735, 0.57735, 0.57735);
    float cosA = cos(angle);
    return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
}

float periodicWave(vec2 p, float theta) {
    vec2 q = vec2(cos(theta), sin(theta));
    float v = 0.0;
    v += sin(p.x * 2.1 + q.x * 1.9 + cos(p.y * 1.7 + q.y * 1.4)) * 0.45;
    v += cos(p.y * 2.6 - q.y * 2.1 + sin(p.x * 2.2 - q.x * 1.6)) * 0.35;
    v += sin((p.x + p.y) * 1.8 + cos(2.0 * theta) * 1.1) * 0.20;
    return v;
}

vec3 shaderObsidianPrism(vec2 p, float theta) {
    vec2 orb = vec2(cos(theta), sin(theta));
    vec2 q = p * 1.25;
    float w1 = periodicWave(q * rot2(0.35) + orb * 0.25, theta);
    float w2 = periodicWave(q * 1.65 * rot2(-0.55) - orb * 0.22, theta);
    float facet = abs(sin((q.x * 1.8 + q.y * 1.1 + w1 * 0.65) * 1.9 + orb.x * 0.8));
    float ridge = pow(clamp(1.0 - facet, 0.0, 1.0), 3.4);
    vec3 base = vec3(0.025, 0.035, 0.068);
    vec3 cyan = vec3(0.22, 0.74, 0.97);
    vec3 violet = vec3(0.55, 0.36, 0.96);
    vec3 indigo = vec3(0.09, 0.14, 0.30);
    vec3 col = mix(base, indigo, smoothstep(-0.8, 0.9, w1));
    float prismBand = smoothstep(0.15, 0.85, 0.5 + 0.5 * w2);
    col += mix(violet, cyan, prismBand) * (0.28 + 0.92 * ridge);
    float glow = exp(-2.8 * length(p - vec2(0.35 * cos(theta), 0.24 * sin(2.0 * theta))));
    float glow2 = exp(-2.4 * length(p + vec2(0.42 * sin(theta), 0.28 * cos(theta))));
    col += cyan * glow * 0.42 + violet * glow2 * 0.46;
    return col;
}

vec3 shaderAuroraVeil(vec2 p, float theta) {
    vec2 o = vec2(cos(theta), sin(theta));
    vec3 col = vec3(0.024, 0.032, 0.062);
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float freq = 1.6 + fi * 0.45;
        float waveY = sin(p.x * freq + o.x * (1.2 + fi * 0.2) + fi * 1.4) * 0.24
                    + cos(p.x * (freq * 0.65) - o.y * 1.3 + fi * 0.8) * 0.16;
        float dist = abs(p.y - (waveY + (fi - 1.5) * 0.17));
        float curtain = exp(-dist * (5.2 - fi * 0.4));
        vec3 tint = (i % 2 == 0) ? vec3(0.13, 0.83, 0.93) : vec3(0.65, 0.54, 0.98);
        if (i == 3) tint = vec3(0.22, 0.74, 0.97);
        col += tint * curtain * (0.36 - fi * 0.04);
    }
    float shimmer = 0.5 + 0.5 * sin(p.x * 6.0 + p.y * 3.0 + o.x * 2.0);
    col += vec3(0.14, 0.42, 0.68) * shimmer * 0.08;
    return col;
}

vec3 shaderFrostedCaustics(vec2 p, float theta) {
    vec2 z = p * 2.4;
    float c = 0.0;
    for (int i = 0; i < 4; i++) {
        float fi = float(i) + 1.0;
        vec2 trig = vec2(cos(theta + fi * 1.5708), sin(theta + fi * 1.5708));
        z += vec2(sin(z.y * 1.35 + trig.x * 1.45), cos(z.x * 1.35 + trig.y * 1.45)) * (0.48 / fi);
        c += 0.18 / (length(sin(z * 1.15)) + 0.22);
    }
    float energy = clamp(c * 0.36, 0.0, 1.3);
    vec3 deep = vec3(0.02, 0.05, 0.10);
    vec3 aqua = vec3(0.18, 0.83, 0.75);
    vec3 sky = vec3(0.22, 0.74, 0.97);
    vec3 col = mix(deep, mix(sky, aqua, smoothstep(0.3, 1.0, energy)), smoothstep(0.18, 1.15, energy));
    col += vec3(0.70, 0.92, 1.0) * pow(clamp(energy - 0.55, 0.0, 1.0), 2.6) * 0.72;
    return col;
}

vec3 shaderIridescentSilk(vec2 p, float theta) {
    vec2 o = vec2(cos(theta), sin(theta));
    vec2 q = p * 1.45;
    q += 0.22 * vec2(sin(q.y * 2.5 + o.x * 1.6), cos(q.x * 2.3 + o.y * 1.6));
    q += 0.14 * vec2(cos(q.y * 3.8 - o.y * 1.9), sin(q.x * 3.2 - o.x * 1.9));
    float film = length(q) * 2.6 + periodicWave(q, theta) * 1.4;
    vec3 spectral = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + film * 0.22 + o.x * 0.08));
    float satin = 0.45 + 0.55 * sin(q.x * 4.5 - q.y * 3.5 + o.y * 2.1);
    vec3 base = vec3(0.04, 0.03, 0.075);
    vec3 col = mix(base, spectral * vec3(0.86, 0.82, 1.0), 0.38 + 0.36 * satin);
    col += pow(max(satin, 0.0), 4.0) * vec3(0.75, 0.52, 0.98) * 0.38;
    return col;
}

vec3 shaderSolarAmber(vec2 p, float theta) {
    vec2 o = vec2(cos(theta), sin(theta));
    vec3 col = vec3(0.055, 0.03, 0.025);
    float d1 = length(p - vec2(0.32 * o.x, 0.18 * o.y));
    float d2 = length(p + vec2(0.42 * sin(theta), 0.26 * cos(theta)));
    float lens = exp(-2.2 * d1 * d1);
    float rim = exp(-2.6 * d2 * d2);
    float w = periodicWave(p * 1.55 + o * 0.3, theta);
    float fold = pow(clamp(0.5 + 0.5 * sin(p.x * 3.2 + p.y * 2.1 + w * 2.1), 0.0, 1.0), 2.5);
    vec3 amber = vec3(0.96, 0.62, 0.07);
    vec3 rose = vec3(0.95, 0.25, 0.37);
    vec3 copper = vec3(0.55, 0.18, 0.08);
    col += copper * smoothstep(-0.7, 0.9, w) * 0.55;
    col += mix(rose, amber, smoothstep(0.1, 0.9, fold)) * (lens * 0.72 + fold * 0.28);
    col += rose * rim * 0.34;
    return col;
}

vec3 shaderDeepOceanBokeh(vec2 p, float theta) {
    vec3 col = vec3(0.018, 0.028, 0.064);
    for (int i = 0; i < 9; i++) {
        float fi = float(i);
        float ang = fi * 0.6981317;
        float mult = mod(fi, 2.0) == 0.0 ? 1.0 : 2.0;
        vec2 center = vec2(
            cos(theta * mult + ang) * (0.34 + 0.28 * sin(fi * 2.3)),
            sin(theta + ang * 1.3) * (0.28 + 0.22 * cos(fi * 1.7))
        );
        float radius = 0.14 + 0.09 * sin(fi * 1.9);
        float d = length(p - center);
        float disc = smoothstep(radius + 0.16, radius * 0.25, d);
        float ring = exp(-pow((d - radius * 0.72) * 8.0, 2.0));
        vec3 tint = mod(fi, 3.0) < 1.0
            ? vec3(0.055, 0.65, 0.91)
            : (mod(fi, 3.0) < 2.0 ? vec3(0.39, 0.40, 0.95) : vec3(0.18, 0.83, 0.75));
        col += tint * (disc * 0.20 + ring * 0.16);
    }
    return col;
}

vec3 evalShader(vec2 p, float theta, int idx) {
    if (idx == 1) return shaderAuroraVeil(p, theta);
    if (idx == 2) return shaderFrostedCaustics(p, theta);
    if (idx == 3) return shaderIridescentSilk(p, theta);
    if (idx == 4) return shaderSolarAmber(p, theta);
    if (idx == 5) return shaderDeepOceanBokeh(p, theta);
    return shaderObsidianPrism(p, theta);
}

void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.0;
    p -= uMouse * uParallax * 0.22;

    float theta = uPhase * TAU;
    vec2 dir = length(p) > 0.001 ? normalize(p) : vec2(1.0, 0.0);
    float disp = uDispersion * 0.048;

    float r = evalShader(p + dir * disp, theta, uShaderIndex).r;
    float g = evalShader(p, theta, uShaderIndex).g;
    float b = evalShader(p - dir * disp, theta, uShaderIndex).b;
    vec3 col = vec3(r, g, b);

    if (uFrost > 0.05) {
        float blurOff = uFrost * 0.075;
        vec3 blurred = col * 0.36;
        blurred += evalShader(p + vec2(blurOff, blurOff), theta, uShaderIndex) * 0.16;
        blurred += evalShader(p + vec2(-blurOff, blurOff), theta, uShaderIndex) * 0.16;
        blurred += evalShader(p + vec2(blurOff, -blurOff), theta, uShaderIndex) * 0.16;
        blurred += evalShader(p + vec2(-blurOff, -blurOff), theta, uShaderIndex) * 0.16;
        col = mix(col, blurred, uFrost * 0.82);
    }

    if (abs(uHueShift) > 0.001) {
        col = max(vec3(0.0), hueRotate(col, uHueShift));
    }

    float vignette = 1.0 - smoothstep(0.68, 1.95, length(p * 0.72));
    col *= mix(0.76, 1.06, vignette);

    float specDiagonal = exp(-pow((p.x * 0.55 + p.y * 0.85 - 0.15 * sin(theta)) * 2.2, 2.0));
    col += vec3(0.78, 0.90, 1.0) * specDiagonal * (0.04 + (1.0 - uFrost) * 0.03);

    float grain = (hash21(gl_FragCoord.xy + vec2(cos(theta), sin(theta)) * 17.0) - 0.5) * 0.014;
    col += grain;

    col = col / (1.0 + col * 0.35);
    vec3 scrimColor = vec3(0.027, 0.035, 0.059);
    col = mix(col, scrimColor, clamp(uScrim, 0.0, 0.85));

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
"""


def run_native_qt_loop(engine: LumenWallEngine) -> int:
    """Launch the frameless native GPU QOpenGLWidget fused behind Windows desktop icons."""
    from PyQt6.QtCore import Qt, QTimer, QPointF
    from PyQt6.QtGui import (
        QColor,
        QImage,
        QPainter,
        QRadialGradient,
        QSurfaceFormat,
        QVector2D,
    )
    from PyQt6.QtOpenGL import (
        QOpenGLBuffer,
        QOpenGLShader,
        QOpenGLShaderProgram,
        QOpenGLVertexArrayObject,
    )
    from PyQt6.QtOpenGLWidgets import QOpenGLWidget
    from PyQt6.QtWidgets import QApplication, QWidget

    enable_per_monitor_dpi()
    _vx, _vy, vw, vh = get_virtual_screen_bounds()

    fmt = QSurfaceFormat()
    fmt.setVersion(3, 3)
    fmt.setProfile(QSurfaceFormat.OpenGLContextProfile.CoreProfile)
    fmt.setSwapInterval(1)
    QSurfaceFormat.setDefaultFormat(fmt)

    app = QApplication(sys.argv[:1])
    app.setQuitOnLastWindowClosed(False)

    try:
        import cv2  # type: ignore
    except Exception:
        cv2 = None

    class NativeWallpaperWidget(QOpenGLWidget):
        def __init__(self) -> None:
            super().__init__()
            self.setWindowFlags(
                Qt.WindowType.FramelessWindowHint
                | Qt.WindowType.Tool
                | Qt.WindowType.WindowDoesNotAcceptFocus
            )
            self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
            self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
            self.setGeometry(0, 0, vw, vh)

            self._program: Optional[QOpenGLShaderProgram] = None
            self._vao: Optional[QOpenGLVertexArrayObject] = None
            self._vbo: Optional[QOpenGLBuffer] = None
            self._gl_ready = False
            self._phase = 0.0
            self._last_tick = time.monotonic()
            self._smooth_mx = 0.0
            self._smooth_my = 0.0
            self._last_gen = -1
            self._current_video_path: Optional[str] = None
            self._cap: Any = None
            self._video_fps = 30.0
            self._video_accum = 0.0
            self._last_video_image: Optional[QImage] = None

            self._timer = QTimer(self)
            self._timer.timeout.connect(self._on_tick)
            self._timer.start(16)  # ~60fps

        def initializeGL(self) -> None:
            try:
                import struct

                prog = QOpenGLShaderProgram(self)
                if not prog.addShaderFromSourceCode(QOpenGLShader.ShaderTypeBit.Vertex, NATIVE_VERTEX_SHADER):
                    return
                if not prog.addShaderFromSourceCode(QOpenGLShader.ShaderTypeBit.Fragment, NATIVE_FRAGMENT_SHADER):
                    return
                if not prog.link():
                    return

                vao = QOpenGLVertexArrayObject(self)
                vao.create()
                vao.bind()

                vbo = QOpenGLBuffer(QOpenGLBuffer.Type.VertexBuffer)
                vbo.create()
                vbo.bind()
                quad = struct.pack("8f", -1.0, -1.0, 1.0, -1.0, -1.0, 1.0, 1.0, 1.0)
                vbo.allocate(quad, len(quad))
                prog.bind()
                prog.enableAttributeArray(0)
                prog.setAttributeBuffer(0, 0x1406, 0, 2, 0)  # GL_FLOAT = 0x1406
                prog.release()
                vbo.release()
                vao.release()

                self._program = prog
                self._vao = vao
                self._vbo = vbo
                self._gl_ready = True
            except Exception:
                self._gl_ready = False

        def _release_video(self) -> None:
            old_path = self._current_video_path
            if self._cap is not None:
                try:
                    self._cap.release()
                except Exception:
                    pass
                self._cap = None
            self._current_video_path = None
            self._last_video_image = None
            # Retire superseded uploaded video files once the decoder releases them
            if old_path:
                try:
                    p = Path(old_path).resolve(strict=False)
                    storage = default_video_storage_dir().resolve(strict=False)
                    if p.parent == storage and p.name.startswith("active_") and p.is_file():
                        p.unlink(missing_ok=True)
                except Exception:
                    pass

        def _ensure_video(self, video_path: Optional[str]) -> None:
            if video_path == self._current_video_path:
                return
            self._release_video()
            if not video_path or cv2 is None:
                return
            try:
                cap = cv2.VideoCapture(video_path)
                if cap.isOpened():
                    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
                    self._video_fps = max(10.0, min(60.0, fps))
                    self._cap = cap
                    self._current_video_path = video_path
                    self._read_next_video_frame()
                else:
                    cap.release()
            except Exception:
                self._cap = None

        def _read_next_video_frame(self) -> None:
            if self._cap is None or cv2 is None:
                return
            ok, frame = self._cap.read()
            if not ok:
                self._cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, frame = self._cap.read()
            if not ok or frame is None:
                return
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            h, w, ch = rgb.shape
            img = QImage(rgb.data, w, h, ch * w, QImage.Format.Format_RGB888).copy()
            self._last_video_image = img

        def _on_tick(self) -> None:
            now = time.monotonic()
            dt = max(0.0, min(0.1, now - self._last_tick))
            self._last_tick = now

            snap = engine.snapshot_for_renderer()
            if snap["stopped"]:
                self._timer.stop()
                self._release_video()
                self.close()
                repaint_desktop_shell()
                app.quit()
                return

            if snap["generation"] != self._last_gen:
                self._last_gen = snap["generation"]
                self._ensure_video(snap["active_video"])
                self.update()

            if snap["paused"]:
                return  # drop GPU usage to ~0% while paused

            preset = snap["preset"]
            period = max(4.0, float(preset.get("loopPeriod", 8)))
            speed = float(preset.get("refractionSpeed", 1.0))
            self._phase = (self._phase + (dt * speed) / period) % 1.0

            mx, my = _get_normalized_cursor()
            self._smooth_mx += (mx - self._smooth_mx) * 0.08
            self._smooth_my += (my - self._smooth_my) * 0.08

            if self._cap is not None:
                self._video_accum += dt
                frame_interval = 1.0 / max(10.0, self._video_fps)
                if self._video_accum >= frame_interval:
                    self._video_accum %= frame_interval
                    self._read_next_video_frame()

            self.update()

        def paintGL(self) -> None:
            snap = engine.snapshot_for_renderer()
            preset = snap["preset"]

            # Local video mode renders decoded aspect-cover frame + legibility scrim
            if self._last_video_image is not None and snap["active_video"]:
                painter = QPainter(self)
                painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
                scaled = self._last_video_image.scaled(
                    self.size(),
                    Qt.AspectRatioMode.KeepAspectRatioByExpanding,
                    Qt.TransformationMode.SmoothTransformation,
                )
                ox = (self.width() - scaled.width()) // 2
                oy = (self.height() - scaled.height()) // 2
                painter.drawImage(ox, oy, scaled)
                scrim = float(preset.get("scrimOpacity", 0.0))
                if scrim > 0:
                    painter.fillRect(self.rect(), QColor(7, 9, 15, int(scrim * 255)))
                painter.end()
                return

            # Native GPU GLSL 330 core shader path (uses opengl32.glDrawArrays to avoid PyQt6 functions() crash)
            if self._gl_ready and self._program is not None and self._vao is not None:
                dpr = self.devicePixelRatioF()
                w = max(1.0, self.width() * dpr)
                h = max(1.0, self.height() * dpr)
                shader_id = str(preset.get("shaderId", "obsidian-prism"))
                shader_idx = SHADER_ORDER.index(shader_id) if shader_id in SHADER_ORDER else 0

                gl32 = ctypes.windll.opengl32
                gl32.glDrawArrays.argtypes = [ctypes.c_uint, ctypes.c_int, ctypes.c_int]

                self._program.bind()
                self._program.setUniformValue("uResolution", QVector2D(float(w), float(h)))
                self._program.setUniformValue("uPhase", float(self._phase))
                self._program.setUniformValue("uFrost", float(preset.get("frostBlur", 0.28)))
                self._program.setUniformValue("uDispersion", float(preset.get("chromaticDispersion", 0.45)))
                self._program.setUniformValue("uHueShift", math.radians(float(preset.get("hueShift", 0.0))))
                self._program.setUniformValue("uMouse", QVector2D(float(self._smooth_mx), float(self._smooth_my)))
                self._program.setUniformValue("uParallax", float(preset.get("mouseParallax", 0.55)))
                self._program.setUniformValue("uScrim", float(preset.get("scrimOpacity", 0.22)))
                self._program.setUniformValue("uShaderIndex", int(shader_idx))

                self._vao.bind()
                gl32.glDrawArrays(0x0005, 0, 4)  # GL_TRIANGLE_STRIP = 0x0005
                self._vao.release()
                self._program.release()
                return

            # Smooth QPainter 2D fallback (zero black screen even on legacy drivers)
            painter = QPainter(self)
            painter.fillRect(self.rect(), QColor("#07090F"))
            theta = self._phase * math.tau
            palettes = {
                "obsidian-prism": ("#38BDF8", "#8B5CF6"),
                "aurora-veil": ("#22D3EE", "#A78BFA"),
                "frosted-caustics": ("#38BDF8", "#2DD4BF"),
                "iridescent-silk": ("#C084FC", "#F472B6"),
                "solar-amber": ("#F59E0B", "#F43F5E"),
                "deep-ocean-bokeh": ("#0EA5E9", "#6366F1"),
            }
            c1, c2 = palettes.get(str(preset.get("shaderId")), ("#38BDF8", "#8B5CF6"))
            painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_Plus)
            for idx, hex_col in enumerate((c1, c2)):
                cx = self.width() * (0.35 + 0.30 * idx + 0.14 * math.cos(theta + idx * math.pi))
                cy = self.height() * (0.45 + 0.14 * math.sin(theta + idx * 1.5))
                rad = max(self.width(), self.height()) * 0.55
                grad = QRadialGradient(QPointF(cx, cy), rad)
                col = QColor(hex_col)
                col.setAlpha(115)
                grad.setColorAt(0.0, col)
                col.setAlpha(0)
                grad.setColorAt(1.0, col)
                painter.fillRect(self.rect(), grad)
            painter.end()

        def closeEvent(self, event: Any) -> None:
            self._release_video()
            super().closeEvent(event)

    def _paint_raster_surface(
        painter: Any,
        rect: Any,
        width: int,
        height: int,
        phase: float,
        preset: dict[str, Any],
        video_image: Any,
        has_video: bool,
    ) -> None:
        if video_image is not None and has_video:
            painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
            scaled = video_image.scaled(
                rect.size(),
                Qt.AspectRatioMode.KeepAspectRatioByExpanding,
                Qt.TransformationMode.SmoothTransformation,
            )
            ox = (width - scaled.width()) // 2
            oy = (height - scaled.height()) // 2
            painter.drawImage(ox, oy, scaled)
            scrim = float(preset.get("scrimOpacity", 0.0))
            if scrim > 0:
                painter.fillRect(rect, QColor(7, 9, 15, int(scrim * 255)))
            return

        painter.fillRect(rect, QColor("#07090F"))
        theta = phase * math.tau
        palettes = {
            "obsidian-prism": ("#38BDF8", "#8B5CF6"),
            "aurora-veil": ("#22D3EE", "#A78BFA"),
            "frosted-caustics": ("#38BDF8", "#2DD4BF"),
            "iridescent-silk": ("#C084FC", "#F472B6"),
            "solar-amber": ("#F59E0B", "#F43F5E"),
            "deep-ocean-bokeh": ("#0EA5E9", "#6366F1"),
        }
        c1, c2 = palettes.get(str(preset.get("shaderId")), ("#38BDF8", "#8B5CF6"))
        painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_Plus)
        for idx, hex_col in enumerate((c1, c2)):
            cx = width * (0.35 + 0.30 * idx + 0.14 * math.cos(theta + idx * math.pi))
            cy = height * (0.45 + 0.14 * math.sin(theta + idx * 1.5))
            rad = max(width, height) * 0.55
            grad = QRadialGradient(QPointF(cx, cy), rad)
            col = QColor(hex_col)
            col.setAlpha(115)
            grad.setColorAt(0.0, col)
            col.setAlpha(0)
            grad.setColorAt(1.0, col)
            painter.fillRect(rect, grad)

    class NativeRasterWallpaperWidget(QWidget):
        """Pure non-OpenGL raster fallback when QOpenGLWidget cannot initialize a GL context."""

        def __init__(self) -> None:
            super().__init__()
            self.setWindowFlags(
                Qt.WindowType.FramelessWindowHint
                | Qt.WindowType.Tool
                | Qt.WindowType.WindowDoesNotAcceptFocus
            )
            self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
            self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
            self.setGeometry(0, 0, vw, vh)
            self._phase = 0.0
            self._last_tick = time.monotonic()
            self._last_gen = -1
            self._current_video_path: Optional[str] = None
            self._cap: Any = None
            self._video_fps = 30.0
            self._video_accum = 0.0
            self._last_video_image: Optional[QImage] = None
            self._timer = QTimer(self)
            self._timer.timeout.connect(self._on_tick)
            self._timer.start(33)

        def _release_video(self) -> None:
            old_path = self._current_video_path
            if self._cap is not None:
                try:
                    self._cap.release()
                except Exception:
                    pass
                self._cap = None
            self._current_video_path = None
            self._last_video_image = None
            if old_path:
                try:
                    p = Path(old_path).resolve(strict=False)
                    storage = default_video_storage_dir().resolve(strict=False)
                    if p.parent == storage and p.name.startswith("active_") and p.is_file():
                        p.unlink(missing_ok=True)
                except Exception:
                    pass

        def _ensure_video(self, video_path: Optional[str]) -> None:
            if video_path == self._current_video_path:
                return
            self._release_video()
            if not video_path or cv2 is None:
                return
            try:
                cap = cv2.VideoCapture(video_path)
                if cap.isOpened():
                    self._video_fps = max(10.0, min(60.0, float(cap.get(cv2.CAP_PROP_FPS) or 30.0)))
                    self._cap = cap
                    self._current_video_path = video_path
                    self._read_next_video_frame()
                else:
                    cap.release()
            except Exception:
                self._cap = None

        def _read_next_video_frame(self) -> None:
            if self._cap is None or cv2 is None:
                return
            ok, frame = self._cap.read()
            if not ok:
                self._cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, frame = self._cap.read()
            if not ok or frame is None:
                return
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            h, w, ch = rgb.shape
            self._last_video_image = QImage(rgb.data, w, h, ch * w, QImage.Format.Format_RGB888).copy()

        def _on_tick(self) -> None:
            now = time.monotonic()
            dt = max(0.0, min(0.1, now - self._last_tick))
            self._last_tick = now
            snap = engine.snapshot_for_renderer()
            if snap["stopped"]:
                self._timer.stop()
                self._release_video()
                self.close()
                repaint_desktop_shell()
                app.quit()
                return
            if snap["generation"] != self._last_gen:
                self._last_gen = snap["generation"]
                self._ensure_video(snap["active_video"])
                self.update()
            if snap["paused"]:
                return
            preset = snap["preset"]
            period = max(4.0, float(preset.get("loopPeriod", 8)))
            speed = float(preset.get("refractionSpeed", 1.0))
            self._phase = (self._phase + (dt * speed) / period) % 1.0
            if self._cap is not None:
                self._video_accum += dt
                interval = 1.0 / max(10.0, self._video_fps)
                if self._video_accum >= interval:
                    self._video_accum %= interval
                    self._read_next_video_frame()
            self.update()

        def paintEvent(self, _event: Any) -> None:
            snap = engine.snapshot_for_renderer()
            painter = QPainter(self)
            _paint_raster_surface(
                painter,
                self.rect(),
                self.width(),
                self.height(),
                self._phase,
                snap["preset"],
                self._last_video_image,
                bool(snap["active_video"]),
            )
            painter.end()

        def closeEvent(self, event: Any) -> None:
            self._release_video()
            super().closeEvent(event)

    widget: Any = NativeWallpaperWidget()
    widget.show()
    # If QOpenGLWidget failed to acquire a valid GL context, swap to pure raster QWidget fallback
    if widget.context() is None or not widget.isValid():
        widget._timer.stop()
        widget.close()
        widget = NativeRasterWallpaperWidget()
        widget.show()
    hwnd = int(widget.winId())
    if engine.enable_desktop_attach and sys.platform == "win32":
        info = attach_window_to_desktop(hwnd)
        engine.mark_attached(info, hwnd=hwnd)
    else:
        engine.mark_attached(None, hwnd=hwnd)

    exit_code = app.exec()
    repaint_desktop_shell()
    return int(exit_code)


# ---------------------------------------------------------------------------
# HTTP Companion Bridge (127.0.0.1:47890)
# ---------------------------------------------------------------------------

def make_bridge_handler(
    engine: LumenWallEngine,
    on_shutdown: Optional[Callable[[], None]] = None,
) -> type[BaseHTTPRequestHandler]:
    class BridgeHandler(BaseHTTPRequestHandler):
        def log_message(self, _fmt: str, *_args: Any) -> None:
            return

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
                        "backend": status["backend"],
                        "attached": status["attached"],
                        "attach_mode": status["attach_mode"],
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
            if self.path == "/api/upload-video":
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    self._send_json(400, {"ok": False, "error": "Invalid Content-Length header."})
                    return
                if length <= 0 or length > MAX_VIDEO_UPLOAD_BYTES:
                    self._send_json(413, {"ok": False, "error": "Video exceeds 80 MB limit."})
                    return
                data = self.rfile.read(length)
                ext = detect_video_extension(data, self.headers.get("Content-Type", ""))
                if not ext:
                    self._send_json(400, {"ok": False, "error": "Only valid WebM/MP4 video payloads are accepted."})
                    return
                target_dir = (
                    engine.allowed_video_dirs[0]
                    if engine.allowed_video_dirs
                    else default_video_storage_dir()
                )
                target_dir.mkdir(parents=True, exist_ok=True)
                dest = target_dir / f"active_{uuid.uuid4().hex[:12]}{ext}"
                dest.write_bytes(data)
                try:
                    status = engine.apply(video_path=str(dest))
                    self._send_json(200, status)
                except Exception as exc:
                    self._send_json(500, {"ok": False, "error": str(exc)})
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
    parser = argparse.ArgumentParser(description="LumenWall Native Windows GPU Wallpaper Engine v2.0")
    parser.add_argument("--video", type=str, default=None, help="Path to local loopable video file")
    parser.add_argument("--url", type=str, default=None, help="Live LumenWall Studio wallpaper URL")
    parser.add_argument("--bridge", action="store_true", help="Run local HTTP companion bridge")
    parser.add_argument("--port", type=int, default=DEFAULT_BRIDGE_PORT, help="Bridge port (default 47890)")
    parser.add_argument("--backend", choices=["auto", "native-opengl", "edge"], default="auto")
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
        backend=args.backend,
    )

    if args.video or args.url:
        engine.apply(url=args.url, video_path=args.video)

    if engine.backend == "native-opengl" and sys.platform == "win32":
        srv: Optional[ThreadingHTTPServer] = None
        if args.bridge:
            engine.start_monitor()
            srv = create_bridge_server(engine, host=DEFAULT_BRIDGE_HOST, port=args.port)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            print(f"LumenWall v{VERSION} native GPU engine + bridge listening on http://{DEFAULT_BRIDGE_HOST}:{args.port}")
        try:
            return run_native_qt_loop(engine)
        finally:
            engine.stop()
            if srv is not None:
                srv.shutdown()
                srv.server_close()

    if args.bridge:
        engine.start_monitor()
        srv = create_bridge_server(engine, host=DEFAULT_BRIDGE_HOST, port=args.port)
        print(f"LumenWall v{VERSION} bridge ({engine.backend}) listening on http://{DEFAULT_BRIDGE_HOST}:{args.port}")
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
