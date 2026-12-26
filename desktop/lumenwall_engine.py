"""
LumenWall Studio — True Dual-Layer Windows 10 & 11 (24H2/25H2) Wallpaper Engine v3.0.

Solves BOTH Windows 11 24H2/25H2 desktop problems:
1. Layer 1 (Real OS Wallpaper Replacement):
   Backs up the user's original HKCU\\Control Panel\\Desktop\\WallPaper ONCE into
   %LOCALAPPDATA%\\LumenWall\\original_wallpaper.json, renders a crisp native-resolution
   keyframe PNG (from the active GLSL glassmorphism shader or local video's first frame),
   and applies it via SystemParametersInfoW(SPI_SETDESKWALLPAPER, ...).
   Windows Settings -> Personalization -> Background and lock/fallback surfaces literally
   change to LumenWall — and can be restored in 1 click anytime.

2. Layer 2 (Win11 24H2/25H2 WS_EX_NOREDIRECTIONBITMAP-Compliant Live Motion Canvas):
   On Windows 11 24H2/25H2 (Build >= 26100), Progman is created with
   WS_EX_NOREDIRECTIONBITMAP (0x200000). DWM does not visibly composite a non-layered
   WS_CHILD OpenGL swapchain under it. v3.0 attaches a pure WS_EX_LAYERED QWidget
   with SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA) sandwiched between
   SHELLDLL_DefView (icons on top) and WorkerW (pushed strictly behind), driven by an
   offscreen GPU GLSL 330 core FBO renderer (QOffscreenSurface + QOpenGLFramebufferObject)
   or OpenCV (cv2.VideoCapture) local HD video loop decoder, plus a 3s Z-order watchdog.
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
import struct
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

VERSION = "4.0.0"
DEFAULT_BRIDGE_HOST = "127.0.0.1"
DEFAULT_BRIDGE_PORT = 47890
DEFAULT_WALLPAPER_URL = "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism"
MAX_BODY_BYTES = 65_536
MAX_VIDEO_UPLOAD_BYTES = 80 * 1024 * 1024  # 80 MB
MAX_URL_LENGTH = 2048
BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
SW_HIDE = 0
SW_SHOWNA = 8
CREATE_NO_WINDOW = 0x08000000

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
DESKTOP_KEY_PATH = r"Control Panel\Desktop"

# Win32 constants
SPAWN_WORKERW_MSG = 0x052C
SMTO_NORMAL = 0x0000
SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002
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
WS_EX_LAYERED = 0x00080000
WS_EX_NOACTIVATE = 0x08000000
LWA_ALPHA = 0x00000002
SPI_SETDESKWALLPAPER = 0x0014
SPIF_UPDATEINIFILE = 0x0001
SPIF_SENDCHANGE = 0x0002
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
# Storage Paths
# ---------------------------------------------------------------------------

def default_storage_dir() -> Path:
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "LumenWall"
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        return Path(local_app) / "LumenWall"
    return Path(tempfile.gettempdir()) / "LumenWall"


def default_macos_launch_agent_path() -> Path:
    return Path.home() / "Library" / "LaunchAgents" / "com.lumenwall.app.plist"


def build_macos_launch_agent_plist(exe_path: Path, port: int = DEFAULT_BRIDGE_PORT) -> dict[str, Any]:
    return {
        "Label": "com.lumenwall.app",
        "ProgramArguments": [str(Path(exe_path).expanduser()), "--background", "--port", str(int(port))],
        "RunAtLoad": True,
        "KeepAlive": False,
    }


def default_video_storage_dir() -> Path:
    return default_storage_dir() / "videos"


def default_os_wallpaper_path() -> Path:
    return default_storage_dir() / "os_wallpaper.png"


def default_backup_manifest_path() -> Path:
    return default_storage_dir() / "original_wallpaper.json"


def default_state_path() -> Path:
    return default_storage_dir() / "state.json"


def set_low_process_priority() -> bool:
    """Lower process scheduling priority so LumenWall never competes with user apps."""
    if sys.platform == "darwin":
        try:
            os.nice(5)
            return True
        except Exception:
            return False
    if sys.platform != "win32":
        return False
    try:
        k32 = ctypes.windll.kernel32
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        k32.SetPriorityClass.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        k32.SetPriorityClass.restype = wintypes.BOOL
        return bool(k32.SetPriorityClass(k32.GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS))
    except Exception:
        return False


def save_kept_state(state: dict[str, Any], state_path: Optional[Path] = None) -> Path:
    dest = state_path or default_state_path()
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "kept": bool(state.get("kept", True)),
        "url": state.get("url"),
        "video": state.get("video"),
        "preset": state.get("preset") or default_preset(),
        "saved_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    dest.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return dest


def load_kept_state(state_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    src = state_path or default_state_path()
    if not src.is_file():
        return None
    try:
        data = json.loads(src.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not data.get("kept"):
            return None
        return data
    except Exception:
        return None


def clear_kept_state(state_path: Optional[Path] = None) -> bool:
    src = state_path or default_state_path()
    try:
        if src.is_file():
            src.unlink(missing_ok=True)
            return True
    except Exception:
        pass
    return False


# ---------------------------------------------------------------------------
# Strict Input Validation & Security Helpers
# ---------------------------------------------------------------------------

def validate_url(raw_url: str) -> str:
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
        if not any(_is_relative_to(resolved, root) for root in safe_roots):
            raise ValueError("Video path escapes allowed directory bounds.")
    if must_exist and not resolved.is_file():
        raise ValueError(f"Video file does not exist: {resolved}")
    return resolved


def _is_relative_to(path: Path, root: Path) -> bool:
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def detect_video_extension(data: bytes, _content_type: str = "") -> Optional[str]:
    """Validate uploaded video magic bytes strictly (EBML WebM or ISO BMFF MP4)."""
    if len(data) < 16:
        return None
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return ".webm"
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
        or (host.startswith("lumenwall-studio-") and host.endswith(".vercel.app"))
    )


def has_native_pyqt6() -> bool:
    try:
        if importlib.util.find_spec("PyQt6") is None:
            return False
        return bool(
            importlib.util.find_spec("PyQt6.QtWidgets")
            and importlib.util.find_spec("PyQt6.QtGui")
        )
    except (ImportError, ModuleNotFoundError):
        return False


# ---------------------------------------------------------------------------
# Layer 1: Real Windows OS Wallpaper Backup, Keyframe Render, Set & Restore
# ---------------------------------------------------------------------------

def get_current_os_wallpaper() -> Optional[str]:
    if sys.platform == "darwin":
        try:
            proc = subprocess.run(
                ["osascript", "-e", 'tell application "System Events" to get picture of desktop 1'],
                capture_output=True,
                text=True,
                timeout=8,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                return proc.stdout.strip()
        except Exception:
            pass
        return None
    if sys.platform != "win32":
        return None
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, DESKTOP_KEY_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, "WallPaper")
            return str(val) if val else None
    except FileNotFoundError:
        return None


def _is_owned_generated_wallpaper(candidate: str, lw_wall: Path) -> bool:
    try:
        cand = Path(candidate).resolve(strict=False)
        lw_res = lw_wall.resolve(strict=False)
        if cand == lw_res:
            return True
        if (
            cand.parent == lw_res.parent
            and cand.name.startswith("os_wallpaper")
            and cand.suffix.lower() == ".png"
        ):
            return True
    except Exception:
        pass
    return False


def backup_original_wallpaper(
    current_path: Optional[str] = None,
    manifest_path: Optional[Path] = None,
    lumenwall_wallpaper_path: Optional[Path] = None,
) -> Optional[str]:
    """
    Persist the user's original OS wallpaper ONCE so LumenWall never overwrites
    the backup with its own generated os_wallpaper*.png or clobbers other manifest fields.
    """
    manifest = manifest_path or default_backup_manifest_path()
    lw_wall = (lumenwall_wallpaper_path or default_os_wallpaper_path()).resolve(strict=False)

    data: dict[str, Any] = {}
    if manifest.is_file():
        try:
            loaded = json.loads(manifest.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = loaded
        except Exception:
            data = {}
    saved = data.get("original_wallpaper")
    if isinstance(saved, str) and saved and not _is_owned_generated_wallpaper(saved, lw_wall):
        return saved

    detected = current_path if current_path is not None else get_current_os_wallpaper()
    if not detected or _is_owned_generated_wallpaper(detected, lw_wall):
        return None

    data["original_wallpaper"] = str(detected)
    data.setdefault("backed_up_at", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return str(detected)


def _open_video_capture(video_path: str) -> Any:
    import cv2  # type: ignore

    cap = cv2.VideoCapture(video_path, cv2.CAP_FFMPEG)
    if cap.isOpened():
        return cap
    cap.release()
    return cv2.VideoCapture(video_path)


def _is_cv2_ready() -> bool:
    try:
        import cv2  # type: ignore  # noqa: F401

        return True
    except Exception:
        return False


def render_keyframe_png(
    preset: dict[str, Any],
    video_path: Optional[Path] = None,
    output_path: Optional[Path] = None,
    width: int = 1600,
    height: int = 900,
) -> Path:
    """
    Render a crisp native-resolution glassmorphism PNG keyframe (from a video's
    first frame via OpenCV or directly from the shader palette via NumPy/PIL/CV2)
    so Windows' own static OS wallpaper matches LumenWall immediately.
    """
    dest = output_path or default_os_wallpaper_path()
    dest.parent.mkdir(parents=True, exist_ok=True)
    w = max(64, int(width))
    h = max(64, int(height))

    # 1. Local video first-frame extraction
    if video_path is not None:
        try:
            import cv2  # type: ignore

            cap = _open_video_capture(str(video_path))
            try:
                if cap.isOpened():
                    ok, frame = cap.read()
                    if ok and frame is not None:
                        fh, fw = frame.shape[:2]
                        scale = max(w / max(fw, 1), h / max(fh, 1))
                        nw, nh = max(w, int(round(fw * scale))), max(h, int(round(fh * scale)))
                        resized = cv2.resize(frame, (nw, nh), interpolation=cv2.INTER_AREA)
                        ox = (nw - w) // 2
                        oy = (nh - h) // 2
                        cropped = resized[oy : oy + h, ox : ox + w]
                        scrim = float(preset.get("scrimOpacity", 0.0))
                        if scrim > 0:
                            overlay = cropped.copy()
                            overlay[:, :] = (15, 9, 7)  # BGR for #07090F
                            cropped = cv2.addWeighted(overlay, scrim, cropped, 1.0 - scrim, 0)
                        if cv2.imwrite(str(dest), cropped):
                            return dest
            finally:
                cap.release()
        except Exception:
            pass

    # 2. Procedural glassmorphism shader keyframe via PIL/NumPy (fast, headless-safe)
    from PIL import Image  # type: ignore

    shader_id = str(preset.get("shaderId", "obsidian-prism"))
    palettes = {
        "obsidian-prism": ((7, 10, 18), (56, 189, 248), (139, 92, 246), (30, 58, 138)),
        "aurora-veil": ((6, 8, 16), (34, 211, 238), (167, 139, 250), (45, 212, 191)),
        "frosted-caustics": ((5, 13, 26), (56, 189, 248), (45, 212, 191), (2, 132, 199)),
        "iridescent-silk": ((10, 8, 19), (192, 132, 252), (56, 189, 248), (244, 114, 182)),
        "solar-amber": ((14, 8, 7), (245, 158, 11), (244, 63, 94), (140, 46, 20)),
        "deep-ocean-bokeh": ((5, 7, 16), (14, 165, 233), (99, 102, 241), (20, 184, 166)),
    }
    base, c1, c2, c3 = palettes.get(shader_id, palettes["obsidian-prism"])
    scrim = _clamp_float(preset.get("scrimOpacity", 0.22), 0.0, 0.85, 0.22)
    hue_deg = float(preset.get("hueShift", 0.0))

    try:
        import numpy as np  # type: ignore

        xs = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
        ys = np.linspace(-1.0, 1.0, h, dtype=np.float32)[:, None]
        aspect = w / max(h, 1)
        px = xs * aspect
        py = ys

        # Glass prism diagonal rib & layered aurora lobes
        wave = np.sin(px * 2.1 + np.cos(py * 1.9) * 1.2) * 0.5 + 0.5
        ridge = np.power(np.clip(1.0 - np.abs(np.sin((px * 1.6 + py * 0.9 + wave * 0.7) * 2.4)), 0.0, 1.0), 3.0)
        g1 = np.exp(-1.9 * ((px + 0.45) ** 2 + (py + 0.15) ** 2))
        g2 = np.exp(-1.7 * ((px - 0.52) ** 2 + (py - 0.20) ** 2))
        g3 = np.exp(-2.4 * ((px - 0.05) ** 2 + (py + 0.35) ** 2))

        rgb = np.zeros((h, w, 3), dtype=np.float32)
        for ch in range(3):
            col = (
                base[ch]
                + c1[ch] * (0.68 * g1 + 0.36 * ridge * wave)
                + c2[ch] * (0.72 * g2 + 0.34 * ridge * (1.0 - wave))
                + c3[ch] * (0.48 * g3)
            ) / 255.0
            # Soft tone compression & scrim
            col = col / (1.0 + col * 0.32)
            scrim_ch = (7, 9, 15)[ch] / 255.0
            col = col * (1.0 - scrim) + scrim_ch * scrim
            rgb[:, :, ch] = np.clip(col, 0.0, 1.0)

        if abs(hue_deg) > 1.0:
            ang = math.radians(hue_deg)
            ca, sa = math.cos(ang), math.sin(ang)
            k = 1.0 / math.sqrt(3.0)
            m = np.array(
                [
                    [ca + (1 - ca) / 3, (1 - ca) / 3 - sa * k, (1 - ca) / 3 + sa * k],
                    [(1 - ca) / 3 + sa * k, ca + (1 - ca) / 3, (1 - ca) / 3 - sa * k],
                    [(1 - ca) / 3 - sa * k, (1 - ca) / 3 + sa * k, ca + (1 - ca) / 3],
                ],
                dtype=np.float32,
            )
            rgb = np.clip(rgb @ m.T, 0.0, 1.0)

        arr = (rgb * 255.0).astype(np.uint8)
        Image.fromarray(arr, mode="RGB").save(str(dest), format="PNG")
    except Exception:
        img = Image.new("RGB", (w, h), base)
        img.save(str(dest), format="PNG")
    return dest


def set_os_static_wallpaper(image_path: Path) -> bool:
    """
    Replace the actual OS wallpaper (Windows SPI_SETDESKWALLPAPER or macOS System Events).
    """
    target = str(image_path.resolve(strict=False))
    if not Path(target).is_file():
        return False
    if sys.platform == "darwin":
        try:
            proc = subprocess.run(
                [
                    "osascript",
                    "-e",
                    "on run argv",
                    "-e",
                    'tell application "System Events" to tell every desktop to set picture to POSIX file (item 1 of argv)',
                    "-e",
                    "end run",
                    "--",
                    target,
                ],
                capture_output=True,
                text=True,
                timeout=10,
            )
            return proc.returncode == 0
        except Exception:
            return False
    if sys.platform != "win32":
        return False
    u32 = ctypes.windll.user32
    u32.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, wintypes.LPWSTR, wintypes.UINT]
    u32.SystemParametersInfoW.restype = wintypes.BOOL
    ok = bool(
        u32.SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            target,
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
    )
    return ok


def restore_original_wallpaper(manifest_path: Optional[Path] = None) -> tuple[bool, Optional[str]]:
    manifest = manifest_path or default_backup_manifest_path()
    if not manifest.is_file():
        return False, None
    try:
        data = json.loads(manifest.read_text(encoding="utf-8"))
        original = data.get("original_wallpaper")
    except Exception:
        return False, None
    if not isinstance(original, str) or not original or not Path(original).is_file():
        return False, None
    ok = set_os_static_wallpaper(Path(original))
    return ok, original


# ---------------------------------------------------------------------------
# Layer 1B: Windows Lock Screen Sync (Visible on Power-On Before Password)
# ---------------------------------------------------------------------------

def get_current_lockscreen_image() -> Optional[str]:
    if sys.platform != "win32":
        return None
    ps_script = (
        "[Windows.System.UserProfile.LockScreen, Windows.System.UserProfile, ContentType=WindowsRuntime] | Out-Null; "
        "$p = [Windows.System.UserProfile.LockScreen]::OriginalImageFile.LocalPath; "
        "if ($p) { Write-Output $p }"
    )
    try:
        proc = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script],
            capture_output=True,
            text=True,
            timeout=8,
            creationflags=CREATE_NO_WINDOW,
        )
        if proc.returncode == 0:
            val = proc.stdout.strip().splitlines()
            if val and val[-1].strip():
                return val[-1].strip()
    except Exception:
        pass
    return None


def backup_original_lockscreen(
    current_path: Optional[str] = None,
    manifest_path: Optional[Path] = None,
    lumenwall_wallpaper_path: Optional[Path] = None,
) -> Optional[str]:
    """Persist the user's original Windows Lock Screen image ONCE inside original_wallpaper.json."""
    manifest = manifest_path or default_backup_manifest_path()
    lw_wall = (lumenwall_wallpaper_path or default_os_wallpaper_path()).resolve(strict=False)

    data: dict[str, Any] = {}
    if manifest.is_file():
        try:
            loaded = json.loads(manifest.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = loaded
        except Exception:
            data = {}
    saved = data.get("original_lockscreen")
    if isinstance(saved, str) and saved and not _is_owned_generated_wallpaper(saved, lw_wall):
        return saved

    detected = current_path if current_path is not None else get_current_lockscreen_image()
    if not detected or _is_owned_generated_wallpaper(detected, lw_wall):
        return None

    data["original_lockscreen"] = str(detected)
    data.setdefault("backed_up_at", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return str(detected)


def set_os_lockscreen_wallpaper(image_path: Path) -> bool:
    """Set the Windows Lock Screen image via non-admin WinRT API (visible immediately at boot)."""
    if sys.platform != "win32":
        return False
    target = str(image_path.resolve(strict=False))
    if not Path(target).is_file():
        return False
    ps_script = (
        "Add-Type -AssemblyName System.Runtime.WindowsRuntime; "
        "$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | "
        "Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and "
        "$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]; "
        "$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | "
        "Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and "
        "$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]; "
        "function AwaitOp($op, $t) { $m = $asTaskGeneric.MakeGenericMethod($t); "
        "$task = $m.Invoke($null, @($op)); $task.Wait(8000) | Out-Null; $task.Result }; "
        "function AwaitAct($act) { $task = $asTaskAction.Invoke($null, @($act)); $task.Wait(8000) | Out-Null }; "
        "[Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime] | Out-Null; "
        "[Windows.System.UserProfile.LockScreen, Windows.System.UserProfile, ContentType=WindowsRuntime] | Out-Null; "
        "$file = AwaitOp ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:LUMENWALL_LOCK_IMG)) ([Windows.Storage.StorageFile]); "
        "AwaitAct ([Windows.System.UserProfile.LockScreen]::SetImageFileAsync($file))"
    )
    env = os.environ.copy()
    env["LUMENWALL_LOCK_IMG"] = target
    try:
        proc = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script],
            env=env,
            capture_output=True,
            text=True,
            timeout=12,
            creationflags=CREATE_NO_WINDOW,
        )
        return proc.returncode == 0
    except Exception:
        return False


def restore_original_lockscreen(manifest_path: Optional[Path] = None) -> tuple[bool, Optional[str]]:
    manifest = manifest_path or default_backup_manifest_path()
    if not manifest.is_file():
        return False, None
    try:
        data = json.loads(manifest.read_text(encoding="utf-8"))
        original = data.get("original_lockscreen")
    except Exception:
        return False, None
    if not isinstance(original, str) or not original or not Path(original).is_file():
        return False, None
    ok = set_os_lockscreen_wallpaper(Path(original))
    return ok, original


# ---------------------------------------------------------------------------
# Player HTML Generation (Fallback Edge Backend, XSS-Safe)
# ---------------------------------------------------------------------------

def generate_player_html(
    video_path: Optional[Path] = None,
    source_url: Optional[str] = None,
    title: str = "LumenWall Desktop Player",
    scrim_opacity: float = 0.0,
) -> str:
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
    html, body {{ margin:0; padding:0; width:100%; height:100%; overflow:hidden; background:#07090F; }}
    video, iframe {{ position:fixed; inset:0; width:100vw; height:100vh; border:0; object-fit:cover; display:block; }}
    .scrim {{ position:fixed; inset:0; pointer-events:none; }}
  </style>
</head>
<body>
  {body_markup}
</body>
</html>
"""


def write_player_html(html_text: str, output_dir: Optional[Path] = None) -> Path:
    base_dir = output_dir or default_storage_dir()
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
    battery_saver: bool = False,
) -> tuple[bool, Optional[str]]:
    if not pause_on_battery or battery_flag == 128:
        return False, None
    if battery_saver:
        return True, "battery_saver"
    if ac_line_status == 0 and (battery_percent <= low_battery_threshold or battery_percent == 255):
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
    is_maximized: bool = False,
) -> tuple[bool, Optional[str]]:
    if not pause_on_fullscreen or is_desktop_shell or is_own_window:
        return False, None
    if is_maximized:
        return True, "window_covered"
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
    if progman_hwnd and progman_defview_hwnd:
        return {
            "mode": "progman_behind_defview",
            "parent_hwnd": int(progman_hwnd),
            "insert_after": int(progman_defview_hwnd),
            "workerw_hwnd": int(progman_workerw_hwnd) if progman_workerw_hwnd else 0,
        }
    if top_workerw_sibling_hwnd:
        return {
            "mode": "workerw_sibling",
            "parent_hwnd": int(top_workerw_sibling_hwnd),
            "insert_after": 0,
            "workerw_hwnd": int(top_workerw_sibling_hwnd),
        }
    if progman_hwnd:
        return {
            "mode": "progman_root",
            "parent_hwnd": int(progman_hwnd),
            "insert_after": 0,
            "workerw_hwnd": 0,
        }
    return None


def enable_per_monitor_dpi() -> None:
    if sys.platform != "win32":
        return
    try:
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


def _configure_u32_prototypes() -> Any:
    u32 = ctypes.windll.user32
    u32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
    u32.GetWindowLongW.restype = ctypes.c_uint32
    u32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_uint32]
    u32.SetWindowLongW.restype = ctypes.c_uint32
    u32.SetParent.argtypes = [wintypes.HWND, wintypes.HWND]
    u32.SetParent.restype = wintypes.HWND
    u32.SetLayeredWindowAttributes.argtypes = [wintypes.HWND, wintypes.COLORREF, wintypes.BYTE, wintypes.DWORD]
    u32.SetLayeredWindowAttributes.restype = wintypes.BOOL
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
    return u32


def _locate_desktop_host() -> Optional[dict[str, Any]]:
    if sys.platform != "win32":
        return None
    u32 = ctypes.windll.user32
    progman = int(u32.FindWindowW("Progman", None))
    if not progman:
        return None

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


def enforce_desktop_zorder(child_hwnd: int, host: dict[str, Any]) -> None:
    if sys.platform != "win32":
        return
    u32 = _configure_u32_prototypes()
    insert_after = int(host.get("insert_after", 0))
    workerw = int(host.get("workerw_hwnd", 0))
    _vx, _vy, vw, vh = get_virtual_screen_bounds()
    u32.SetWindowPos(
        child_hwnd,
        insert_after,
        0,
        0,
        vw,
        vh,
        SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
    )
    if host.get("mode") == "progman_behind_defview" and workerw:
        # Push static WorkerW strictly BEHIND our live layered wallpaper canvas
        u32.SetWindowPos(
            workerw,
            child_hwnd,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        )


def attach_window_to_desktop(child_hwnd: int) -> Optional[dict[str, Any]]:
    """
    Attach child_hwnd using WS_EX_LAYERED + SetLayeredWindowAttributes(255, LWA_ALPHA)
    so Windows 11 24H2/25H2 DWM visibly composites it under WS_EX_NOREDIRECTIONBITMAP Progman.
    """
    if sys.platform != "win32":
        return None
    host = _locate_desktop_host()
    if not host:
        return None

    u32 = _configure_u32_prototypes()
    parent = int(host["parent_hwnd"])
    _vx, _vy, vw, vh = get_virtual_screen_bounds()

    style = int(u32.GetWindowLongW(child_hwnd, GWL_STYLE)) & 0xFFFFFFFF
    style &= ~(
        WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_BORDER | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU
    )
    style |= WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS
    u32.SetWindowLongW(child_hwnd, GWL_STYLE, ctypes.c_uint32(style & 0xFFFFFFFF))

    ex_style = int(u32.GetWindowLongW(child_hwnd, GWL_EXSTYLE)) & 0xFFFFFFFF
    ex_style &= ~WS_EX_APPWINDOW
    ex_style |= WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT
    u32.SetWindowLongW(child_hwnd, GWL_EXSTYLE, ctypes.c_uint32(ex_style & 0xFFFFFFFF))
    u32.SetLayeredWindowAttributes(child_hwnd, 0, 255, LWA_ALPHA)

    u32.SetParent(child_hwnd, parent)
    enforce_desktop_zorder(child_hwnd, host)
    return {
        "mode": host["mode"],
        "parent_hwnd": parent,
        "insert_after": int(host["insert_after"]),
        "workerw_hwnd": int(host.get("workerw_hwnd", 0)),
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


def install_startup(
    url: Optional[str] = None,
    video: Optional[Path] = None,
    port: int = DEFAULT_BRIDGE_PORT,
    exe_override: Optional[Path] = None,
) -> str:
    if sys.platform == "darwin":
        import plistlib

        exe_target = Path(exe_override) if exe_override is not None else Path(sys.executable)
        plist_path = default_macos_launch_agent_path()
        plist_path.parent.mkdir(parents=True, exist_ok=True)
        payload = build_macos_launch_agent_plist(exe_target, port=port)
        with plist_path.open("wb") as fh:
            plistlib.dump(payload, fh)
        return str(plist_path)
    if sys.platform != "win32":
        raise RuntimeError("Startup persistence is Windows/macOS-only.")
    import winreg

    if exe_override is not None:
        exe_resolved = str(Path(exe_override).resolve(strict=False))
        cmd = f'"{exe_resolved}" --background --port {int(port)}'
    elif getattr(sys, "frozen", False):
        exe_resolved = str(Path(sys.executable).resolve(strict=False))
        cmd = f'"{exe_resolved}" --background --port {int(port)}'
    else:
        exe_path = Path(sys.executable)
        pythonw = exe_path.with_name("pythonw.exe")
        runner = str(pythonw if pythonw.is_file() else exe_path)
        cmd = build_startup_command(runner, Path(__file__), url=url, video=video, port=port)
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
        winreg.SetValueEx(key, RUN_VALUE_NAME, 0, winreg.REG_SZ, cmd)
    return cmd


def uninstall_startup() -> bool:
    if sys.platform == "darwin":
        plist_path = default_macos_launch_agent_path()
        try:
            if plist_path.is_file():
                plist_path.unlink(missing_ok=True)
                return True
        except Exception:
            pass
        return False
    if sys.platform != "win32":
        raise RuntimeError("Startup persistence is Windows/macOS-only.")
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY_PATH, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, RUN_VALUE_NAME)
        return True
    except FileNotFoundError:
        return False


def attach_window_to_desktop_macos(widget: Any) -> Optional[dict[str, Any]]:
    """Place a Qt QWidget's NSWindow at kCGDesktopWindowLevel behind Finder icons on macOS."""
    if sys.platform != "darwin":
        return None
    try:
        import ctypes as _ct
        import objc  # type: ignore
        import AppKit  # type: ignore
        import Quartz  # type: ignore
        from PyQt6.QtGui import QGuiApplication

        screen = QGuiApplication.primaryScreen()
        if screen is not None:
            geom = screen.geometry()
            widget.setGeometry(geom)
            vw, vh = geom.width(), geom.height()
        else:
            vw, vh = 1920, 1080

        view_ptr = int(widget.winId())
        ns_view = objc.objc_object(c_void_p=_ct.c_void_p(view_ptr))
        ns_win = ns_view.window()
        if ns_win is None:
            return None
        level = Quartz.CGWindowLevelForKey(Quartz.kCGDesktopWindowLevelKey)
        ns_win.setLevel_(level)
        ns_win.setIgnoresMouseEvents_(True)
        ns_win.setHasShadow_(False)
        ns_win.setCanHide_(False)
        behavior = (
            AppKit.NSWindowCollectionBehaviorCanJoinAllSpaces
            | AppKit.NSWindowCollectionBehaviorStationary
            | AppKit.NSWindowCollectionBehaviorIgnoresCycle
        )
        ns_win.setCollectionBehavior_(behavior)
        ns_win.orderBack_(None)
        return {
            "mode": "macos_desktop_level",
            "parent_hwnd": 0,
            "insert_after": 0,
            "workerw_hwnd": 0,
            "width": int(vw),
            "height": int(vh),
        }
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Win32 Sensors
# ---------------------------------------------------------------------------

def _get_win32_power_status() -> tuple[int, int, int, bool]:
    if sys.platform != "win32":
        return 1, 128, 100, False
    status = SYSTEM_POWER_STATUS()
    if ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(status)):
        return (
            int(status.ACLineStatus),
            int(status.BatteryFlag),
            int(status.BatteryLifePercent),
            bool(status.SystemStatusFlag == 1),
        )
    return 255, 255, 255, False


def _get_foreground_state(own_hwnd: Optional[int]) -> tuple[tuple[int, int, int, int], int, int, bool, bool, bool]:
    if sys.platform != "win32":
        return (0, 0, 0, 0), 1920, 1080, True, False, False
    u32 = ctypes.windll.user32
    hwnd = u32.GetForegroundWindow()
    screen_w = int(u32.GetSystemMetrics(0))
    screen_h = int(u32.GetSystemMetrics(1))
    if not hwnd:
        return (0, 0, 0, 0), screen_w, screen_h, True, False, False
    if own_hwnd and hwnd == own_hwnd:
        return (0, 0, 0, 0), screen_w, screen_h, False, True, False
    class_buf = ctypes.create_unicode_buffer(256)
    u32.GetClassNameW(hwnd, class_buf, 256)
    is_shell = class_buf.value in {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "NotifyIconOverflowWindow",
        "Windows.UI.Core.CoreWindow",
    }
    is_max = bool(u32.IsZoomed(hwnd)) if not is_shell else False
    rect = wintypes.RECT()
    if not u32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return (0, 0, 0, 0), screen_w, screen_h, is_shell, False, is_max
    return (rect.left, rect.top, rect.right, rect.bottom), screen_w, screen_h, is_shell, False, is_max


def _get_normalized_cursor() -> tuple[float, float]:
    if sys.platform != "win32":
        return (0.0, 0.0)
    pt = POINT()
    if not ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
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
# Engine Controller (Dual-Layer OS Wallpaper + Live Canvas Hot-Swap)
# ---------------------------------------------------------------------------

class LumenWallEngine:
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
            self.backend = "native-layered-gpu" if has_native_pyqt6() else "edge"
        else:
            self.backend = backend

        self._lock = threading.Lock()
        self._op_lock = threading.RLock()
        self.active_url: Optional[str] = None
        self.active_video: Optional[str] = None
        self.active_preset: dict[str, Any] = default_preset()
        self.generation: int = 0
        self.paused = False
        self.pause_reason: Optional[str] = None
        self.manual_pause = False
        self.battery_mode = False
        self.on_battery = False
        self.attached = False
        self.attach_mode: Optional[str] = None
        self.os_wallpaper_synced = False
        self.os_wallpaper_path: Optional[str] = None
        self.lockscreen_synced = False
        self.kept = False
        self.deleted = False
        self.inactive = False
        self.port = DEFAULT_BRIDGE_PORT
        self.stopped = False
        self._process: Optional[subprocess.Popen[bytes]] = None
        self._child_hwnd: Optional[int] = None
        self._host_info: Optional[dict[str, Any]] = None
        self._stop_event = threading.Event()
        self._monitor_thread: Optional[threading.Thread] = None

    def mark_attached(self, info: Optional[dict[str, Any]], hwnd: Optional[int] = None) -> None:
        with self._lock:
            self.attached = bool(info)
            self.attach_mode = info.get("mode") if info else None
            self._host_info = dict(info) if info else None
            self._child_hwnd = hwnd

    def snapshot_for_renderer(self) -> dict[str, Any]:
        with self._lock:
            return {
                "generation": self.generation,
                "active_video": self.active_video,
                "cv2_ready": _is_cv2_ready(),
                "preset": dict(self.active_preset),
                "paused": self.paused,
                "on_battery": self.on_battery,
                "deleted": self.deleted,
                "inactive": self.inactive,
                "stopped": self.stopped,
                "host_info": dict(self._host_info) if self._host_info else None,
            }

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            if self.backend.startswith("native"):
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
                "os_wallpaper_synced": self.os_wallpaper_synced,
                "os_wallpaper_path": self.os_wallpaper_path,
                "lockscreen_synced": self.lockscreen_synced,
                "kept": self.kept,
                "deleted": self.deleted,
                "running": running,
                "paused": self.paused,
                "pause_reason": self.pause_reason,
                "manual_pause": self.manual_pause,
                "battery_mode": self.battery_mode,
                "on_battery": self.on_battery,
                "active_url": self.active_url,
                "active_video": self.active_video,
                "cv2_ready": _is_cv2_ready(),
                "preset": dict(self.active_preset),
                "platform": sys.platform,
            }

    def _sync_os_wallpaper(self, preset: dict[str, Any], video_path: Optional[Path]) -> None:
        if not self.enable_desktop_attach or sys.platform not in {"win32", "darwin"}:
            return
        prev_wp = self.os_wallpaper_path
        try:
            backup_original_wallpaper()
            if sys.platform == "win32":
                backup_original_lockscreen()
            _vx, _vy, vw, vh = get_virtual_screen_bounds()
            # Use a fresh rotating filename so OS Desktop & Lock Screen reload immediately without file-lock collisions
            out_png = default_storage_dir() / f"os_wallpaper_{uuid.uuid4().hex[:8]}.png"
            render_keyframe_png(preset, video_path=video_path, output_path=out_png, width=vw, height=vh)
            ok = set_os_static_wallpaper(out_png)
            # macOS uses the desktop wallpaper on its Lock Screen automatically
            ls_ok = set_os_lockscreen_wallpaper(out_png) if (ok and sys.platform == "win32") else ok
            with self._lock:
                self.os_wallpaper_synced = ok
                self.os_wallpaper_path = str(out_png) if ok else None
                self.lockscreen_synced = ls_ok
            # Clean up previous rotating PNG safely (ignore if Explorer/LockScreen still holds a handle)
            if ok and prev_wp:
                try:
                    prev_p = Path(prev_wp).resolve(strict=False)
                    if (
                        prev_p != out_png.resolve(strict=False)
                        and prev_p.parent == default_storage_dir().resolve(strict=False)
                        and prev_p.name.startswith("os_wallpaper")
                        and prev_p.suffix.lower() == ".png"
                    ):
                        prev_p.unlink(missing_ok=True)
                except Exception:
                    pass
        except Exception:
            with self._lock:
                self.os_wallpaper_synced = False
                self.lockscreen_synced = False

    def apply(
        self,
        url: Optional[str] = None,
        video_path: Optional[str] = None,
        preset: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        with self._op_lock:
            return self._apply_locked(url=url, video_path=video_path, preset=preset)

    def _apply_locked(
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
            validated_video = validate_video_path(
                video_path or "", allowed_dirs=self.allowed_video_dirs, must_exist=True
            )
            if self.backend.startswith("native") and self.enable_desktop_attach:
                try:
                    import cv2  # type: ignore  # noqa: F401
                except Exception as exc:
                    raise ValueError(f"Video decoder (OpenCV/NumPy) unavailable: {exc}") from exc
                cap = _open_video_capture(str(validated_video))
                try:
                    ok, frame = cap.read() if cap.isOpened() else (False, None)
                    if not ok or frame is None:
                        raise ValueError(
                            f"Could not decode video '{validated_video.name}'. Use standard H.264 MP4 or VP8/VP9 WebM."
                        )
                finally:
                    cap.release()
            validated_preset = validate_preset(preset or self.active_preset)

        with self._lock:
            self.active_url = validated_url
            self.active_video = str(validated_video) if validated_video else None
            self.active_preset = validated_preset
            self.generation += 1
            self.manual_pause = False
            self.paused = False
            self.pause_reason = None
            self.deleted = False
            self.inactive = False
            self.stopped = False

        # Layer 1: Literally replace Windows' own static OS wallpaper & Lock Screen!
        self._sync_os_wallpaper(validated_preset, validated_video)

        if self.backend == "edge" and self.enable_desktop_attach and sys.platform == "win32":
            self._launch_edge_fallback(validated_url, validated_video, validated_preset)

        return self.get_status()

    def set_inactive(self) -> None:
        with self._lock:
            self.inactive = True
            self.paused = True
            self.pause_reason = "idle"

    def keep(
        self,
        url: Optional[str] = None,
        video_path: Optional[str] = None,
        preset: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Apply wallpaper, persist state.json, sync Desktop + Lock Screen, and enable auto-start on boot."""
        with self._op_lock:
            if url or video_path:
                self._apply_locked(url=url, video_path=video_path, preset=preset)
            else:
                with self._lock:
                    cur_url = self.active_url
                    cur_vid = self.active_video
                    cur_preset = dict(preset or self.active_preset)
                if cur_vid and Path(cur_vid).is_file():
                    self._apply_locked(video_path=cur_vid, preset=cur_preset)
                else:
                    self._apply_locked(url=cur_url or DEFAULT_WALLPAPER_URL, preset=cur_preset)

            with self._lock:
                self.kept = True
                self.deleted = False
                self.inactive = False
                self.paused = False
                self.manual_pause = False
                self.pause_reason = None
                state_data = {
                    "kept": True,
                    "url": self.active_url,
                    "video": self.active_video,
                    "preset": dict(self.active_preset),
                }

            if self.enable_desktop_attach:
                save_kept_state(state_data)
                # Prune superseded kept_*/active_* videos so disk usage stays bounded to 1 active file
                try:
                    vid_dir = default_video_storage_dir().resolve(strict=False)
                    keep_resolved = (
                        Path(state_data["video"]).resolve(strict=False)
                        if state_data.get("video")
                        else None
                    )
                    if vid_dir.is_dir():
                        for item in vid_dir.iterdir():
                            if not item.is_file():
                                continue
                            if not (item.name.startswith("kept_") or item.name.startswith("active_")):
                                continue
                            if keep_resolved is not None and item.resolve(strict=False) == keep_resolved:
                                continue
                            try:
                                item.unlink(missing_ok=True)
                            except Exception:
                                pass
                except Exception:
                    pass
                if sys.platform in {"win32", "darwin"}:
                    try:
                        install_startup(url=state_data["url"], port=self.port)
                    except Exception:
                        pass
            return self.get_status()

    def delete_wallpaper(self) -> dict[str, Any]:
        """Delete active wallpaper, restore original Desktop & Lock Screen, remove startup & free disk/CPU."""
        with self._op_lock:
            self._terminate_process()
            with self._lock:
                self.kept = False
                self.deleted = True
                self.inactive = False
                self.paused = True
                self.manual_pause = True
                self.pause_reason = "deleted"
                self.active_video = None
                self.generation += 1

            ok_wp = False
            ok_ls = False
            restored_wp: Optional[str] = None
            restored_ls: Optional[str] = None
            if self.enable_desktop_attach and sys.platform in {"win32", "darwin"}:
                ok_wp, restored_wp = restore_original_wallpaper()
                if sys.platform == "win32":
                    ok_ls, restored_ls = restore_original_lockscreen()
                else:
                    ok_ls, restored_ls = ok_wp, restored_wp
                try:
                    uninstall_startup()
                except Exception:
                    pass
                clear_kept_state()
                if ok_wp and ok_ls:
                    try:
                        store_dir = default_storage_dir()
                        if store_dir.is_dir():
                            for item in store_dir.glob("os_wallpaper*.png"):
                                try:
                                    item.unlink(missing_ok=True)
                                except Exception:
                                    pass
                    except Exception:
                        pass
                try:
                    vid_dir = default_video_storage_dir()
                    if vid_dir.is_dir():
                        for item in vid_dir.iterdir():
                            if item.is_file():
                                item.unlink(missing_ok=True)
                except Exception:
                    pass
                with self._lock:
                    self.os_wallpaper_synced = not ok_wp and self.os_wallpaper_synced
                    self.os_wallpaper_path = restored_wp if ok_wp else self.os_wallpaper_path
                    self.lockscreen_synced = not ok_ls and self.lockscreen_synced

            status = self.get_status()
            status["restored_wallpaper"] = restored_wp if ok_wp else None
            status["restored_lockscreen"] = restored_ls if ok_ls else None
            status["wallpaper_restored"] = ok_wp
            status["lockscreen_restored"] = ok_ls
            return status

    def restore_wallpaper(self) -> dict[str, Any]:
        if self.enable_desktop_attach and sys.platform in {"win32", "darwin"}:
            ok, orig = restore_original_wallpaper()
            if sys.platform == "win32":
                _ls_ok, orig_ls = restore_original_lockscreen()
            else:
                orig_ls = orig
            with self._lock:
                self.os_wallpaper_synced = False
                self.os_wallpaper_path = orig if ok else None
                self.lockscreen_synced = False
            return {"ok": ok, "restored_wallpaper": orig, "restored_lockscreen": orig_ls}
        return {"ok": False, "restored_wallpaper": None, "restored_lockscreen": None}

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
            player_html = generate_player_html(
                video_path=video_path, scrim_opacity=float(preset.get("scrimOpacity", 0.0))
            )
            target = write_player_html(player_html).as_uri()
        else:
            target = url or DEFAULT_WALLPAPER_URL
        profile_dir = default_storage_dir() / "edge-profile"
        profile_dir.mkdir(parents=True, exist_ok=True)
        _vx, _vy, vw, vh = get_virtual_screen_bounds()
        proc = subprocess.Popen(
            [
                edge,
                f"--app={target}",
                "--kiosk",
                f"--user-data-dir={profile_dir}",
                "--no-first-run",
                "--autoplay-policy=no-user-gesture-required",
                "--window-position=0,0",
                f"--window-size={vw},{vh}",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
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
            self.mark_attached(attach_window_to_desktop(hwnd), hwnd=hwnd)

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
                ac, bflag, bpct, bsaver = _get_win32_power_status()
                bat_pause, bat_reason = should_pause_for_power(
                    ac,
                    bflag,
                    bpct,
                    pause_on_battery=self.pause_on_battery,
                    battery_saver=bsaver,
                )
                rect, sw, sh, is_shell, is_own, is_max = _get_foreground_state(self._child_hwnd)
                fs_pause, fs_reason = should_pause_for_foreground(
                    rect,
                    sw,
                    sh,
                    is_shell,
                    is_own,
                    pause_on_fullscreen=self.pause_on_fullscreen,
                    is_maximized=is_max,
                )
                with self._lock:
                    self.battery_mode = bat_pause
                    self.on_battery = (ac == 0 and bflag != 128)
                    if self.stopped:
                        self.paused = True
                        self.pause_reason = "stopped"
                    elif self.deleted:
                        self.paused = True
                        self.pause_reason = "deleted"
                    elif self.inactive:
                        self.paused = True
                        self.pause_reason = "idle"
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
# Native GPU GLSL 330 Core Shaders (Offscreen FBO -> WS_EX_LAYERED QWidget)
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
    float c = cos(a); float s = sin(a);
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
    vec3 col = mix(vec3(0.025, 0.035, 0.068), vec3(0.09, 0.14, 0.30), smoothstep(-0.8, 0.9, w1));
    float prismBand = smoothstep(0.15, 0.85, 0.5 + 0.5 * w2);
    col += mix(vec3(0.55, 0.36, 0.96), vec3(0.22, 0.74, 0.97), prismBand) * (0.28 + 0.92 * ridge);
    float glow = exp(-2.8 * length(p - vec2(0.35 * cos(theta), 0.24 * sin(2.0 * theta))));
    float glow2 = exp(-2.4 * length(p + vec2(0.42 * sin(theta), 0.28 * cos(theta))));
    col += vec3(0.22, 0.74, 0.97) * glow * 0.42 + vec3(0.55, 0.36, 0.96) * glow2 * 0.46;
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
        float curtain = exp(-abs(p.y - (waveY + (fi - 1.5) * 0.17)) * (5.2 - fi * 0.4));
        vec3 tint = (i % 2 == 0) ? vec3(0.13, 0.83, 0.93) : vec3(0.65, 0.54, 0.98);
        if (i == 3) tint = vec3(0.22, 0.74, 0.97);
        col += tint * curtain * (0.36 - fi * 0.04);
    }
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
    vec3 col = mix(vec3(0.02, 0.05, 0.10), mix(vec3(0.22, 0.74, 0.97), vec3(0.18, 0.83, 0.75), smoothstep(0.3, 1.0, energy)), smoothstep(0.18, 1.15, energy));
    col += vec3(0.70, 0.92, 1.0) * pow(clamp(energy - 0.55, 0.0, 1.0), 2.6) * 0.72;
    return col;
}
vec3 shaderIridescentSilk(vec2 p, float theta) {
    vec2 o = vec2(cos(theta), sin(theta));
    vec2 q = p * 1.45;
    q += 0.22 * vec2(sin(q.y * 2.5 + o.x * 1.6), cos(q.x * 2.3 + o.y * 1.6));
    float film = length(q) * 2.6 + periodicWave(q, theta) * 1.4;
    vec3 spectral = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + film * 0.22 + o.x * 0.08));
    float satin = 0.45 + 0.55 * sin(q.x * 4.5 - q.y * 3.5 + o.y * 2.1);
    return mix(vec3(0.04, 0.03, 0.075), spectral * vec3(0.86, 0.82, 1.0), 0.38 + 0.36 * satin);
}
vec3 shaderSolarAmber(vec2 p, float theta) {
    vec2 o = vec2(cos(theta), sin(theta));
    vec3 col = vec3(0.055, 0.03, 0.025);
    float lens = exp(-2.2 * dot(p - vec2(0.32 * o.x, 0.18 * o.y), p - vec2(0.32 * o.x, 0.18 * o.y)));
    float rim = exp(-2.6 * dot(p + vec2(0.42 * sin(theta), 0.26 * cos(theta)), p + vec2(0.42 * sin(theta), 0.26 * cos(theta))));
    float w = periodicWave(p * 1.55 + o * 0.3, theta);
    float fold = pow(clamp(0.5 + 0.5 * sin(p.x * 3.2 + p.y * 2.1 + w * 2.1), 0.0, 1.0), 2.5);
    col += vec3(0.55, 0.18, 0.08) * smoothstep(-0.7, 0.9, w) * 0.55;
    col += mix(vec3(0.95, 0.25, 0.37), vec3(0.96, 0.62, 0.07), smoothstep(0.1, 0.9, fold)) * (lens * 0.72 + fold * 0.28);
    col += vec3(0.95, 0.25, 0.37) * rim * 0.34;
    return col;
}
vec3 shaderDeepOceanBokeh(vec2 p, float theta) {
    vec3 col = vec3(0.018, 0.028, 0.064);
    for (int i = 0; i < 9; i++) {
        float fi = float(i);
        float ang = fi * 0.6981317;
        float mult = mod(fi, 2.0) == 0.0 ? 1.0 : 2.0;
        vec2 c = vec2(cos(theta * mult + ang) * (0.34 + 0.28 * sin(fi * 2.3)), sin(theta + ang * 1.3) * (0.28 + 0.22 * cos(fi * 1.7)));
        float rad = 0.14 + 0.09 * sin(fi * 1.9);
        float d = length(p - c);
        vec3 tint = mod(fi, 3.0) < 1.0 ? vec3(0.055, 0.65, 0.91) : (mod(fi, 3.0) < 2.0 ? vec3(0.39, 0.40, 0.95) : vec3(0.18, 0.83, 0.75));
        col += tint * (smoothstep(rad + 0.16, rad * 0.25, d) * 0.20 + exp(-pow((d - rad * 0.72) * 8.0, 2.0)) * 0.16);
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
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) * 2.0 - uMouse * uParallax * 0.22;
    float theta = uPhase * TAU;
    vec2 dir = length(p) > 0.001 ? normalize(p) : vec2(1.0, 0.0);
    float disp = uDispersion * 0.048;
    vec3 col = vec3(
        evalShader(p + dir * disp, theta, uShaderIndex).r,
        evalShader(p, theta, uShaderIndex).g,
        evalShader(p - dir * disp, theta, uShaderIndex).b
    );
    if (uFrost > 0.05) {
        float b = uFrost * 0.075;
        vec3 bl = col * 0.36
            + evalShader(p + vec2(b, b), theta, uShaderIndex) * 0.16
            + evalShader(p + vec2(-b, b), theta, uShaderIndex) * 0.16
            + evalShader(p + vec2(b, -b), theta, uShaderIndex) * 0.16
            + evalShader(p + vec2(-b, -b), theta, uShaderIndex) * 0.16;
        col = mix(col, bl, uFrost * 0.82);
    }
    if (abs(uHueShift) > 0.001) col = max(vec3(0.0), hueRotate(col, uHueShift));
    float vig = 1.0 - smoothstep(0.68, 1.95, length(p * 0.72));
    col *= mix(0.76, 1.06, vig);
    col += (hash21(gl_FragCoord.xy + vec2(cos(theta), sin(theta)) * 17.0) - 0.5) * 0.014;
    col = col / (1.0 + col * 0.35);
    col = mix(col, vec3(0.027, 0.035, 0.059), clamp(uScrim, 0.0, 0.85));
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
"""


class _BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD),
        ("biWidth", ctypes.c_long),
        ("biHeight", ctypes.c_long),
        ("biPlanes", wintypes.WORD),
        ("biBitCount", wintypes.WORD),
        ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD),
        ("biXPelsPerMeter", ctypes.c_long),
        ("biYPelsPerMeter", ctypes.c_long),
        ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


class _WNDCLASSW(ctypes.Structure):
    _fields_ = [
        ("style", wintypes.UINT),
        ("lpfnWndProc", ctypes.c_void_p),
        ("cbClsExtra", ctypes.c_int),
        ("cbWndExtra", ctypes.c_int),
        ("hInstance", wintypes.HINSTANCE),
        ("hIcon", wintypes.HANDLE),
        ("hCursor", wintypes.HANDLE),
        ("hbrBackground", wintypes.HBRUSH),
        ("lpszMenuName", wintypes.LPCWSTR),
        ("lpszClassName", wintypes.LPCWSTR),
    ]


def _win32_create_layered_canvas(parent_hwnd: int, width: int, height: int) -> int:
    """
    Create a native Win32 WS_CHILD window directly inside Progman with
    WS_EX_LAYERED + SetLayeredWindowAttributes(255, LWA_ALPHA).
    Empirically verified on Windows 11 25H2 (Build 26200) where Progman uses
    WS_EX_NOREDIRECTIONBITMAP: DWM composites GDI BitBlt/StretchDIBits frames
    painted directly into this child's DC strictly behind SHELLDLL_DefView icons.
    """
    u32 = _configure_u32_prototypes()
    k32 = ctypes.windll.kernel32
    k32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
    k32.GetModuleHandleW.restype = wintypes.HMODULE
    u32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    u32.DefWindowProcW.restype = ctypes.c_ssize_t
    u32.RegisterClassW.argtypes = [ctypes.POINTER(_WNDCLASSW)]
    u32.RegisterClassW.restype = wintypes.ATOM
    u32.CreateWindowExW.argtypes = [
        wintypes.DWORD,
        wintypes.LPCWSTR,
        wintypes.LPCWSTR,
        wintypes.DWORD,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.HWND,
        wintypes.HMENU,
        wintypes.HINSTANCE,
        wintypes.LPVOID,
    ]
    u32.CreateWindowExW.restype = wintypes.HWND

    class_name = "LumenWallLiveCanvasV3"
    hinst = k32.GetModuleHandleW(None)
    wc = _WNDCLASSW()
    wc.lpfnWndProc = ctypes.cast(u32.DefWindowProcW, ctypes.c_void_p).value
    wc.hInstance = hinst
    wc.hbrBackground = None
    wc.lpszClassName = class_name
    # Safe to ignore ERROR_CLASS_ALREADY_EXISTS on re-attach
    u32.RegisterClassW(ctypes.byref(wc))

    ex_style = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
    style = WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS
    hwnd = u32.CreateWindowExW(
        ex_style,
        class_name,
        "LumenWallLiveCanvas",
        style,
        0,
        0,
        int(width),
        int(height),
        wintypes.HWND(parent_hwnd),
        None,
        hinst,
        None,
    )
    if not hwnd:
        return 0
    u32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)
    return int(hwnd)


def _win32_blit_bgra_to_hwnd(
    hwnd: int,
    buf_bytes: bytes,
    src_w: int,
    src_h: int,
    dst_w: int,
    dst_h: int,
    crop_cover: bool = False,
) -> bool:
    """Blit top-down 32-bit BGRA buffer directly to hwnd's GDI DC (DWM-visible on Win11 25H2)."""
    if not hwnd or src_w <= 0 or src_h <= 0 or dst_w <= 0 or dst_h <= 0:
        return False
    u32 = ctypes.windll.user32
    gdi = ctypes.windll.gdi32
    u32.GetDC.argtypes = [wintypes.HWND]
    u32.GetDC.restype = wintypes.HDC
    u32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
    u32.ReleaseDC.restype = ctypes.c_int
    gdi.SetStretchBltMode.argtypes = [wintypes.HDC, ctypes.c_int]
    gdi.SetStretchBltMode.restype = ctypes.c_int
    gdi.StretchDIBits.argtypes = [
        wintypes.HDC,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_void_p,
        ctypes.POINTER(_BITMAPINFOHEADER),
        wintypes.UINT,
        wintypes.DWORD,
    ]
    gdi.StretchDIBits.restype = ctypes.c_int

    hdc = u32.GetDC(wintypes.HWND(hwnd))
    if not hdc:
        return False
    try:
        sx, sy, sw, sh = 0, 0, src_w, src_h
        if crop_cover:
            src_aspect = src_w / max(src_h, 1)
            dst_aspect = dst_w / max(dst_h, 1)
            if src_aspect > dst_aspect:
                sw = max(1, int(round(src_h * dst_aspect)))
                sx = (src_w - sw) // 2
            elif src_aspect < dst_aspect:
                sh = max(1, int(round(src_w / max(dst_aspect, 1e-4))))
                sy = (src_h - sh) // 2
        bmi = _BITMAPINFOHEADER()
        bmi.biSize = ctypes.sizeof(_BITMAPINFOHEADER)
        bmi.biWidth = src_w
        bmi.biHeight = -src_h  # top-down DIB matching QImage / OpenCV row order
        bmi.biPlanes = 1
        bmi.biBitCount = 32
        bmi.biCompression = 0  # BI_RGB
        gdi.SetStretchBltMode(hdc, 3)  # COLORONCOLOR
        gdi.StretchDIBits(
            hdc,
            0,
            0,
            dst_w,
            dst_h,
            sx,
            sy,
            sw,
            sh,
            buf_bytes,
            ctypes.byref(bmi),
            0,  # DIB_RGB_COLORS
            0x00CC0020,  # SRCCOPY
        )
        return True
    finally:
        u32.ReleaseDC(wintypes.HWND(hwnd), hdc)


def create_layered_wallpaper_widget(engine: LumenWallEngine) -> tuple[Any, Callable[[], None]]:
    """
    Create the pure WS_EX_LAYERED native Win32 canvas (DWM-safe under Win11 25H2
    WS_EX_NOREDIRECTIONBITMAP Progman via LWA_ALPHA + GDI StretchDIBits) driven by
    an offscreen GPU GLSL 330 core FBO renderer + OpenCV local HD video loop decoder.
    """
    from PyQt6.QtCore import Qt, QTimer, QPointF
    from PyQt6.QtGui import (
        QColor,
        QImage,
        QOffscreenSurface,
        QOpenGLContext,
        QPainter,
        QRadialGradient,
        QSurfaceFormat,
        QVector2D,
    )
    from PyQt6.QtOpenGL import (
        QOpenGLBuffer,
        QOpenGLFramebufferObject,
        QOpenGLShader,
        QOpenGLShaderProgram,
        QOpenGLVertexArrayObject,
    )
    from PyQt6.QtWidgets import QWidget

    enable_per_monitor_dpi()
    _vx, _vy, vw, vh = get_virtual_screen_bounds()

    try:
        import cv2  # type: ignore
    except Exception:
        cv2 = None

    try:
        import numpy as np  # type: ignore
    except Exception:
        np = None

    class OffscreenShaderRenderer:
        """Renders GLSL 330 core glassmorphism shaders offscreen to QImage (100% WS_EX_LAYERED compatible)."""

        def __init__(self, fbo_w: int = 800, fbo_h: int = 450) -> None:
            self.w = fbo_w
            self.h = fbo_h
            self.ready = False
            self.surface: Any = None
            self.ctx: Any = None
            self.fbo: Any = None
            self.prog: Any = None
            self.vao: Any = None
            self.vbo: Any = None
            try:
                fmt = QSurfaceFormat()
                fmt.setVersion(3, 3)
                fmt.setProfile(QSurfaceFormat.OpenGLContextProfile.CoreProfile)
                surf = QOffscreenSurface()
                surf.setFormat(fmt)
                surf.create()
                ctx = QOpenGLContext()
                ctx.setFormat(fmt)
                if not ctx.create() or not ctx.makeCurrent(surf):
                    return
                fbo = QOpenGLFramebufferObject(self.w, self.h)
                prog = QOpenGLShaderProgram()
                if (
                    not prog.addShaderFromSourceCode(QOpenGLShader.ShaderTypeBit.Vertex, NATIVE_VERTEX_SHADER)
                    or not prog.addShaderFromSourceCode(QOpenGLShader.ShaderTypeBit.Fragment, NATIVE_FRAGMENT_SHADER)
                    or not prog.link()
                ):
                    ctx.doneCurrent()
                    return
                vao = QOpenGLVertexArrayObject()
                vao.create()
                vao.bind()
                vbo = QOpenGLBuffer(QOpenGLBuffer.Type.VertexBuffer)
                vbo.create()
                vbo.bind()
                quad = struct.pack("8f", -1.0, -1.0, 1.0, -1.0, -1.0, 1.0, 1.0, 1.0)
                vbo.allocate(quad, len(quad))
                prog.bind()
                prog.enableAttributeArray(0)
                prog.setAttributeBuffer(0, 0x1406, 0, 2, 0)
                prog.release()
                vbo.release()
                vao.release()
                ctx.doneCurrent()

                self.surface, self.ctx, self.fbo = surf, ctx, fbo
                self.prog, self.vao, self.vbo = prog, vao, vbo
                self.ready = True
            except Exception:
                self.ready = False

        def render_frame(self, preset: dict[str, Any], phase: float, mx: float, my: float) -> Optional[QImage]:
            if not self.ready:
                return None
            try:
                if not self.ctx.makeCurrent(self.surface):
                    return None
                gl32 = ctypes.windll.opengl32
                gl32.glViewport.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int]
                gl32.glDrawArrays.argtypes = [ctypes.c_uint, ctypes.c_int, ctypes.c_int]

                self.fbo.bind()
                gl32.glViewport(0, 0, self.w, self.h)
                shader_id = str(preset.get("shaderId", "obsidian-prism"))
                idx = SHADER_ORDER.index(shader_id) if shader_id in SHADER_ORDER else 0
                self.prog.bind()
                self.prog.setUniformValue("uResolution", QVector2D(float(self.w), float(self.h)))
                self.prog.setUniformValue("uPhase", float(phase))
                self.prog.setUniformValue("uFrost", float(preset.get("frostBlur", 0.28)))
                self.prog.setUniformValue("uDispersion", float(preset.get("chromaticDispersion", 0.45)))
                self.prog.setUniformValue("uHueShift", math.radians(float(preset.get("hueShift", 0.0))))
                self.prog.setUniformValue("uMouse", QVector2D(float(mx), float(my)))
                self.prog.setUniformValue("uParallax", float(preset.get("mouseParallax", 0.55)))
                self.prog.setUniformValue("uScrim", float(preset.get("scrimOpacity", 0.22)))
                self.prog.setUniformValue("uShaderIndex", int(idx))
                self.vao.bind()
                gl32.glDrawArrays(0x0005, 0, 4)
                self.vao.release()
                self.prog.release()
                img = self.fbo.toImage()
                self.fbo.release()
                self.ctx.doneCurrent()
                return img
            except Exception:
                return None

        def dispose(self) -> None:
            self.ready = False
            try:
                if self.ctx and self.surface and self.ctx.makeCurrent(self.surface):
                    if self.fbo:
                        self.fbo.release()
                    self.ctx.doneCurrent()
            except Exception:
                pass
            self.fbo = None
            self.prog = None
            self.vao = None
            self.vbo = None
            self.ctx = None
            self.surface = None

    class NativeLayeredWallpaperWidget(QWidget):
        def __init__(self) -> None:
            super().__init__()
            # Hidden controller QWidget — actual desktop surface is a pure Win32
            # WS_EX_LAYERED + LWA_ALPHA + GDI StretchDIBits child of Progman.
            self.setWindowFlags(Qt.WindowType.Tool | Qt.WindowType.FramelessWindowHint)
            self.setGeometry(0, 0, vw, vh)

            # Ultra-low-load Eco FBO: 640x360 frosted glassmorphism upscales crisply while slashing GPU/RAM ~75%
            fbo_w = 640
            fbo_h = max(360, int(round(fbo_w * vh / max(vw, 1))))
            self._gpu = OffscreenShaderRenderer(fbo_w, fbo_h)
            self._current_image: Optional[QImage] = None
            self._current_bgra: Optional[tuple[bytes, int, int, bool]] = None
            self._phase = 0.0
            self._last_tick = time.monotonic()
            self._render_accum = 0.0
            self._watchdog_accum = 0.0
            self._smooth_mx = 0.0
            self._smooth_my = 0.0
            self._last_gen = -1
            self._canvas_hidden = False
            self._current_video_path: Optional[str] = None
            self._cap: Any = None
            self._video_fps = 24.0
            self._video_accum = 0.0
            self._hwnd: Optional[int] = None
            self._host_info: Optional[dict[str, Any]] = None
            self._use_native_canvas = False

            self._timer = QTimer(self)
            self._timer.timeout.connect(self._on_tick)
            self._timer.start(42)  # Eco ~24fps AC / throttled to ~15fps battery

        def _release_video(self) -> None:
            old_path = self._current_video_path
            if self._cap is not None:
                try:
                    self._cap.release()
                except Exception:
                    pass
                self._cap = None
            self._current_video_path = None
            if old_path:
                try:
                    p = Path(old_path).resolve(strict=False)
                    storage = default_video_storage_dir().resolve(strict=False)
                    # Only clean up disposable active_* files; never delete durable kept_* videos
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
                cap = _open_video_capture(video_path)
                if cap.isOpened():
                    self._video_fps = max(10.0, min(60.0, float(cap.get(cv2.CAP_PROP_FPS) or 30.0)))
                    self._cap = cap
                    self._current_video_path = video_path
                    self._video_accum = 0.0
                    self._read_next_video_frame(
                        scrim_opacity=float(engine.active_preset.get("scrimOpacity", 0.0)),
                        skip_frames=0,
                    )
                else:
                    cap.release()
            except Exception:
                self._cap = None

        def _read_next_video_frame(self, scrim_opacity: float = 0.0, skip_frames: int = 0) -> None:
            if self._cap is None or cv2 is None:
                return
            for _ in range(max(0, min(skip_frames, 8))):
                if not self._cap.grab():
                    self._cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    break
            ok, frame = self._cap.read()
            if not ok:
                self._cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, frame = self._cap.read()
            if not ok or frame is None:
                return
            fh, fw = frame.shape[:2]
            if fw > 1280 or fh > 720:
                scale = min(1280.0 / max(fw, 1), 720.0 / max(fh, 1))
                nw = max(64, int(round(fw * scale)))
                nh = max(64, int(round(fh * scale)))
                frame = cv2.resize(frame, (nw, nh), interpolation=cv2.INTER_LINEAR)
            scrim = _clamp_float(scrim_opacity, 0.0, 0.85, 0.0)
            if scrim > 0.005:
                if np is not None:
                    scrim_bgr = np.array([15, 9, 7], dtype=np.float32)
                    frame = (frame.astype(np.float32) * (1.0 - scrim) + scrim_bgr * scrim).astype(np.uint8)
                else:
                    overlay = frame.copy()
                    overlay[:, :] = (15, 9, 7)
                    frame = cv2.addWeighted(overlay, scrim, frame, 1.0 - scrim, 0)
            bgra = cv2.cvtColor(frame, cv2.COLOR_BGR2BGRA)
            h, w, _ch = bgra.shape
            raw = bgra.tobytes()
            self._current_bgra = (raw, w, h, True)
            self._current_image = None

        def _render_fallback_bgra(self, preset: dict[str, Any]) -> tuple[bytes, int, int, bool]:
            fb_w, fb_h = 640, 360
            img = QImage(fb_w, fb_h, QImage.Format.Format_ARGB32)
            img.fill(QColor("#07090F"))
            painter = QPainter(img)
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
                cx = fb_w * (0.35 + 0.30 * idx + 0.14 * math.cos(theta + idx * math.pi))
                cy = fb_h * (0.45 + 0.14 * math.sin(theta + idx * 1.5))
                rad = max(fb_w, fb_h) * 0.55
                grad = QRadialGradient(QPointF(cx, cy), rad)
                col = QColor(hex_col)
                col.setAlpha(140)
                grad.setColorAt(0.0, col)
                col.setAlpha(0)
                grad.setColorAt(1.0, col)
                painter.fillRect(img.rect(), grad)
            painter.end()
            ptr = img.constBits()
            ptr.setsize(img.sizeInBytes())
            return (bytes(ptr), img.width(), img.height(), False)

        def _qimage_to_bgra(self, img: QImage) -> tuple[bytes, int, int, bool]:
            conv = img if img.format() == QImage.Format.Format_ARGB32 else img.convertToFormat(QImage.Format.Format_ARGB32)
            ptr = conv.constBits()
            ptr.setsize(conv.sizeInBytes())
            return (bytes(ptr), conv.width(), conv.height(), False)

        def _blit_current_frame(self) -> None:
            if not self._hwnd or not self._current_bgra:
                return
            buf, sw, sh, crop_cover = self._current_bgra
            _win32_blit_bgra_to_hwnd(self._hwnd, buf, sw, sh, vw, vh, crop_cover=crop_cover)

        def _on_tick(self) -> None:
            now = time.monotonic()
            dt = max(0.0, min(0.15, now - self._last_tick))
            self._last_tick = now

            snap = engine.snapshot_for_renderer()
            if snap["stopped"]:
                self.shutdown_surface()
                return

            if snap["deleted"] or snap["inactive"]:
                if not self._canvas_hidden:
                    self._canvas_hidden = True
                    if snap["deleted"]:
                        self._release_video()
                    self._current_bgra = None
                    if self._use_native_canvas and self._hwnd and sys.platform == "win32":
                        u32 = ctypes.windll.user32
                        u32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
                        u32.ShowWindow(wintypes.HWND(self._hwnd), SW_HIDE)
                        repaint_desktop_shell()
                    else:
                        self.hide()
                return
            elif self._canvas_hidden:
                self._canvas_hidden = False
                if self._use_native_canvas and self._hwnd and sys.platform == "win32":
                    u32 = ctypes.windll.user32
                    u32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
                    u32.ShowWindow(wintypes.HWND(self._hwnd), SW_SHOWNA)
                    if snap["host_info"]:
                        enforce_desktop_zorder(self._hwnd, snap["host_info"])
                else:
                    self.show()

            preset = snap["preset"]
            if snap["generation"] != self._last_gen:
                self._last_gen = snap["generation"]
                self._ensure_video(snap["active_video"])

            # 3-second Z-order watchdog keeps canvas behind SHELLDLL_DefView & in front of WorkerW
            self._watchdog_accum += dt
            if self._watchdog_accum >= 3.0 and self._hwnd and snap["host_info"]:
                self._watchdog_accum = 0.0
                enforce_desktop_zorder(self._hwnd, snap["host_info"])

            if snap["paused"] and self._current_bgra is not None:
                return

            # Adaptive Eco pacing: ~24fps on AC, ~15fps on battery
            target_interval = 1.0 / (15.0 if snap["on_battery"] else 24.0)
            self._render_accum += dt
            if self._current_bgra is not None and self._render_accum < target_interval:
                return
            step_dt = self._render_accum if self._current_bgra is not None else dt
            self._render_accum = 0.0

            period = max(4.0, float(preset.get("loopPeriod", 8)))
            speed = float(preset.get("refractionSpeed", 1.0))
            self._phase = (self._phase + (step_dt * speed) / period) % 1.0

            mx, my = _get_normalized_cursor()
            self._smooth_mx += (mx - self._smooth_mx) * 0.12
            self._smooth_my += (my - self._smooth_my) * 0.12

            if self._cap is not None:
                self._video_accum += step_dt
                vid_cap = 15.0 if snap["on_battery"] else 24.0
                src_interval = 1.0 / max(10.0, self._video_fps)
                interval = max(src_interval, 1.0 / vid_cap)
                if self._video_accum >= interval or self._current_bgra is None:
                    advance = max(1, int(self._video_accum / src_interval)) if self._current_bgra is not None else 1
                    self._video_accum = max(0.0, self._video_accum - advance * src_interval)
                    self._read_next_video_frame(
                        scrim_opacity=float(preset.get("scrimOpacity", 0.0)),
                        skip_frames=advance - 1,
                    )
            elif self._gpu.ready:
                rendered = self._gpu.render_frame(preset, self._phase, self._smooth_mx, self._smooth_my)
                if rendered is not None:
                    self._current_bgra = self._qimage_to_bgra(rendered)
            else:
                self._current_bgra = self._render_fallback_bgra(preset)

            if self._use_native_canvas:
                self._blit_current_frame()
            else:
                self.update()

        def paintEvent(self, _event: Any) -> None:
            if self._use_native_canvas or not self._current_bgra:
                return
            buf, sw, sh, crop_cover = self._current_bgra
            img = QImage(buf, sw, sh, sw * 4, QImage.Format.Format_ARGB32)
            painter = QPainter(self)
            painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
            if crop_cover:
                scaled = img.scaled(
                    self.size(),
                    Qt.AspectRatioMode.KeepAspectRatioByExpanding,
                    Qt.TransformationMode.SmoothTransformation,
                )
                ox = (self.width() - scaled.width()) // 2
                oy = (self.height() - scaled.height()) // 2
                painter.drawImage(ox, oy, scaled)
            else:
                painter.drawImage(self.rect(), img)
            painter.end()

        def shutdown_surface(self) -> None:
            self._timer.stop()
            self._release_video()
            self._gpu.dispose()
            if self._use_native_canvas and self._hwnd and sys.platform == "win32":
                try:
                    u32 = ctypes.windll.user32
                    u32.DestroyWindow.argtypes = [wintypes.HWND]
                    u32.DestroyWindow(wintypes.HWND(self._hwnd))
                except Exception:
                    pass
                self._hwnd = None
                self._use_native_canvas = False
            self.close()
            repaint_desktop_shell()

        def closeEvent(self, event: Any) -> None:
            self._timer.stop()
            self._release_video()
            self._gpu.dispose()
            super().closeEvent(event)

    widget = NativeLayeredWallpaperWidget()
    if engine.enable_desktop_attach and sys.platform == "win32":
        host = _locate_desktop_host()
        canvas_hwnd = _win32_create_layered_canvas(int(host["parent_hwnd"]), vw, vh) if host else 0
        if host and canvas_hwnd:
            enforce_desktop_zorder(canvas_hwnd, host)
            info = {
                "mode": host["mode"],
                "parent_hwnd": int(host["parent_hwnd"]),
                "insert_after": int(host["insert_after"]),
                "workerw_hwnd": int(host.get("workerw_hwnd", 0)),
                "width": vw,
                "height": vh,
            }
            widget._hwnd = canvas_hwnd
            widget._host_info = info
            widget._use_native_canvas = True
            engine.mark_attached(info, hwnd=canvas_hwnd)
        else:
            widget.show()
            hwnd = int(widget.winId())
            widget._hwnd = hwnd
            engine.mark_attached(attach_window_to_desktop(hwnd), hwnd=hwnd)
    elif engine.enable_desktop_attach and sys.platform == "darwin":
        widget.show()
        hwnd = int(widget.winId())
        widget._hwnd = hwnd
        info = attach_window_to_desktop_macos(widget)
        engine.mark_attached(info, hwnd=hwnd)
    else:
        widget.show()
        hwnd = int(widget.winId())
        widget._hwnd = hwnd
        engine.mark_attached(None, hwnd=hwnd)
    # Paint first frame synchronously right away
    widget._on_tick()
    return widget, widget.shutdown_surface


def run_native_qt_loop(engine: LumenWallEngine) -> int:
    from PyQt6.QtWidgets import QApplication

    app = QApplication(sys.argv[:1])
    app.setQuitOnLastWindowClosed(False)
    _widget, shutdown = create_layered_wallpaper_widget(engine)

    from PyQt6.QtCore import QTimer

    watch = QTimer()
    watch.timeout.connect(lambda: app.quit() if engine.stopped else None)
    watch.start(250)

    exit_code = app.exec()
    shutdown()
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
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-LumenWall-Scrim")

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
            parsed_path = urllib.parse.urlparse(self.path).path
            if parsed_path == "/api/health":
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
                        "os_wallpaper_synced": status["os_wallpaper_synced"],
                        "lockscreen_synced": status["lockscreen_synced"],
                        "kept": status["kept"],
                        "deleted": status["deleted"],
                        "paused": status["paused"],
                        "pause_reason": status["pause_reason"],
                        "battery_mode": status["battery_mode"],
                        "active_url": status["active_url"],
                    },
                )
                return
            if parsed_path == "/api/status":
                self._send_json(200, engine.get_status())
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

        def _is_request_authorized(self) -> bool:
            origin = self.headers.get("Origin")
            sec_site = (self.headers.get("Sec-Fetch-Site") or "").lower()
            if origin and not is_allowed_cors_origin(origin):
                return False
            if sec_site in {"cross-site", "same-site"} and not is_allowed_cors_origin(origin):
                return False
            return True

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            parsed_path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)
            if parsed_path in {"/api/delete", "/api/keep", "/api/apply", "/api/stop", "/api/upload-video"}:
                if not self._is_request_authorized():
                    self._send_json(403, {"ok": False, "error": "Unauthorized origin."})
                    return
            if parsed_path == "/api/pause":
                self._send_json(200, engine.pause("manual"))
                return
            if parsed_path == "/api/resume":
                self._send_json(200, engine.resume())
                return
            if parsed_path == "/api/restore-wallpaper":
                self._send_json(200, engine.restore_wallpaper())
                return
            if parsed_path == "/api/delete":
                self._send_json(200, engine.delete_wallpaper())
                return
            if parsed_path == "/api/keep":
                ctype = (self.headers.get("Content-Type") or "").lower()
                if int(self.headers.get("Content-Length", "0") or 0) > 0 and "application/json" not in ctype:
                    self._send_json(415, {"ok": False, "error": "Content-Type must be application/json."})
                    return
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
                    status = engine.keep(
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
            if parsed_path == "/api/stop":
                status = engine.stop()
                self._send_json(200, status)
                if on_shutdown is not None:
                    threading.Thread(target=on_shutdown, daemon=True).start()
                return
            if parsed_path == "/api/upload-video":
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
                keep_flag = qs.get("keep", ["0"])[0] in {"1", "true", "yes"}
                prefix = "kept_" if keep_flag else "active_"
                dest = target_dir / f"{prefix}{uuid.uuid4().hex[:12]}{ext}"
                dest.write_bytes(data)
                preset_override: Optional[dict[str, Any]] = None
                scrim_hdr = self.headers.get("X-LumenWall-Scrim")
                if scrim_hdr is not None:
                    preset_override = dict(engine.active_preset)
                    preset_override["scrimOpacity"] = _clamp_float(scrim_hdr, 0.0, 0.85, 0.22)
                try:
                    if keep_flag:
                        status = engine.keep(video_path=str(dest), preset=preset_override)
                    else:
                        status = engine.apply(video_path=str(dest), preset=preset_override)
                    self._send_json(200, status)
                except Exception as exc:
                    self._send_json(500, {"ok": False, "error": str(exc)})
                return
            if parsed_path == "/api/apply":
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
    parser = argparse.ArgumentParser(description="LumenWall Dual-Layer Windows Wallpaper Engine v3.0")
    parser.add_argument("--video", type=str, default=None, help="Path to local loopable video file")
    parser.add_argument("--url", type=str, default=None, help="Live LumenWall Studio wallpaper URL")
    parser.add_argument("--bridge", action="store_true", help="Run local HTTP companion bridge")
    parser.add_argument("--port", type=int, default=DEFAULT_BRIDGE_PORT, help="Bridge port (default 47890)")
    parser.add_argument("--backend", choices=["auto", "native-layered-gpu", "edge"], default="auto")
    parser.add_argument("--install-startup", action="store_true", help="Register HKCU Run startup entry")
    parser.add_argument("--uninstall-startup", action="store_true", help="Remove HKCU Run startup entry")
    parser.add_argument("--restore-wallpaper", action="store_true", help="Restore backed-up original OS wallpaper")
    parser.add_argument("--stop", action="store_true", help="Stop a running LumenWall bridge instance")
    parser.add_argument("--no-battery-pause", action="store_true", help="Disable auto-pause on battery")
    parser.add_argument("--no-fullscreen-pause", action="store_true", help="Disable auto-pause on fullscreen apps")
    args = parser.parse_args(argv)

    if args.restore_wallpaper:
        ok, orig = restore_original_wallpaper()
        print(f"Restored original wallpaper: {orig}" if ok else "No backup wallpaper found.")
        return 0 if ok else 1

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

    set_low_process_priority()
    engine = LumenWallEngine(
        pause_on_battery=not args.no_battery_pause,
        pause_on_fullscreen=not args.no_fullscreen_pause,
        backend=args.backend,
    )
    engine.port = int(args.port)

    if args.video or args.url:
        engine.apply(url=args.url, video_path=args.video)
    else:
        saved = load_kept_state()
        if saved:
            vid = saved.get("video")
            url = saved.get("url")
            preset = saved.get("preset")
            if isinstance(vid, str) and Path(vid).is_file():
                engine.keep(video_path=vid, preset=preset)
            elif isinstance(url, str):
                engine.keep(url=url, preset=preset)

    if engine.backend.startswith("native") and sys.platform in {"win32", "darwin"}:
        srv: Optional[ThreadingHTTPServer] = None
        if args.bridge:
            engine.start_monitor()
            srv = create_bridge_server(engine, host=DEFAULT_BRIDGE_HOST, port=args.port)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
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
