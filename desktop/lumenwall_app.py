"""
LumenWall Studio — Unified Zero-PowerShell Self-Installing Desktop App v4.0.

When run as a single downloaded LumenWall.exe, it automatically:
- Copies itself into %LOCALAPPDATA%\\LumenWall\\LumenWall.exe
- Registers auto-start on Windows boot (HKCU\\...\\Run\\LumenWallEngine)
- Registers the lumenwall:// custom URL protocol
- Creates Desktop & Start Menu shortcuts (LumenWall.lnk)
- Starts silently in the background at BELOW_NORMAL priority (near-0% load)
- Syncs Desktop Wallpaper + Windows Lock Screen (visible on power-on before password)
- Supports 1-click Keep Wallpaper & Delete Wallpaper (full restore + cleanup)
"""

from __future__ import annotations

import argparse
import ctypes
import json
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser

THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

import lumenwall_engine as lw

VERSION = lw.VERSION
STUDIO_WEB_URL = "https://lumenwall-studio.vercel.app"
DETACHED_PROCESS = 0x00000008
CREATE_NEW_PROCESS_GROUP = 0x00000200
PROTOCOL_KEY_PATH = r"Software\Classes\lumenwall"

SHADER_CARDS = [
    ("obsidian-prism", "Liquid Obsidian Prism", "#38BDF8"),
    ("aurora-veil", "Refractive Aurora Veil", "#22D3EE"),
    ("frosted-caustics", "Kinetic Frosted Caustics", "#38BDF8"),
    ("iridescent-silk", "Iridescent Silk Glass", "#C084FC"),
    ("solar-amber", "Solar Amber Refraction", "#F59E0B"),
    ("deep-ocean-bokeh", "Deep Ocean Bokeh", "#0EA5E9"),
]

DARK_STYLE = """
QMainWindow, QWidget#root {
    background-color: #07090F;
    color: #F1F5F9;
    font-family: 'Segoe UI', Inter, sans-serif;
}
QFrame#card {
    background-color: rgba(15, 20, 34, 0.90);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 14px;
}
QLabel#heading {
    font-size: 20px;
    font-weight: 700;
    color: #FFFFFF;
}
QLabel#muted {
    color: #94A3B8;
    font-size: 12px;
}
QPushButton {
    background-color: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 10px;
    padding: 8px 14px;
    color: #F8FAFC;
    font-size: 12px;
    font-weight: 600;
}
QPushButton:hover {
    background-color: rgba(255, 255, 255, 0.14);
    border-color: rgba(56, 189, 248, 0.5);
}
QPushButton#keepBtn {
    background-color: #10B981;
    border: 1px solid #34D399;
    color: #04130D;
    font-weight: 700;
    padding: 12px 18px;
    font-size: 13px;
}
QPushButton#keepBtn:hover {
    background-color: #34D399;
}
QPushButton#deleteBtn {
    background-color: rgba(244, 63, 94, 0.16);
    border: 1px solid rgba(244, 63, 94, 0.5);
    color: #FDA4AF;
    font-weight: 700;
    padding: 12px 18px;
    font-size: 13px;
}
QPushButton#deleteBtn:hover {
    background-color: rgba(244, 63, 94, 0.28);
}
"""


def _register_protocol_handler(exe_path: Path) -> None:
    if sys.platform != "win32":
        return
    import winreg

    try:
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, PROTOCOL_KEY_PATH) as key:
            winreg.SetValueEx(key, "", 0, winreg.REG_SZ, "URL:LumenWall Protocol")
            winreg.SetValueEx(key, "URL Protocol", 0, winreg.REG_SZ, "")
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, PROTOCOL_KEY_PATH + r"\shell\open\command") as key:
            winreg.SetValueEx(
                key,
                "",
                0,
                winreg.REG_SZ,
                f'"{exe_path.resolve(strict=False)}" --uri "%1"',
            )
    except Exception:
        pass


def _create_shortcuts(exe_path: Path) -> None:
    if sys.platform != "win32":
        return
    target = str(exe_path.resolve(strict=False))
    work_dir = str(exe_path.resolve(strict=False).parent)
    ps_script = (
        "$wsh = New-Object -ComObject WScript.Shell; "
        "$paths = @("
        "(Join-Path ([Environment]::GetFolderPath('Desktop')) 'LumenWall.lnk'), "
        "(Join-Path ([Environment]::GetFolderPath('Programs')) 'LumenWall.lnk')"
        "); "
        "foreach ($p in $paths) { "
        "$sc = $wsh.CreateShortcut($p); "
        "$sc.TargetPath = $env:LW_TARGET; "
        "$sc.WorkingDirectory = $env:LW_WORKDIR; "
        "$sc.Description = 'LumenWall — Free Live Desktop & Lock Screen Wallpaper'; "
        "$sc.Save() "
        "}"
    )
    import os

    env = os.environ.copy()
    env["LW_TARGET"] = target
    env["LW_WORKDIR"] = work_dir
    try:
        subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script],
            env=env,
            capture_output=True,
            timeout=10,
            creationflags=lw.CREATE_NO_WINDOW,
        )
    except Exception:
        pass


def _probe_existing_bridge(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{int(port)}/api/health", timeout=1.0) as resp:
            return resp.status == 200
    except Exception:
        return False


def _forward_uri_to_running(uri: str, port: int) -> None:
    try:
        parsed = urllib.parse.urlparse(uri)
        if parsed.scheme.lower() != "lumenwall":
            return
        qs = urllib.parse.parse_qs(parsed.query)
        action = (parsed.netloc or parsed.path.strip("/")).lower()
        if action == "delete":
            req = urllib.request.Request(
                f"http://127.0.0.1:{int(port)}/api/delete",
                method="POST",
                data=b"{}",
                headers={"Content-Type": "application/json"},
            )
            urllib.request.urlopen(req, timeout=5.0).read()
            return
        raw_url = qs.get("url", [None])[0]
        if raw_url:
            validated = lw.validate_url(raw_url)
            req = urllib.request.Request(
                f"http://127.0.0.1:{int(port)}/api/keep",
                method="POST",
                data=json.dumps({"url": validated}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            urllib.request.urlopen(req, timeout=5.0).read()
    except Exception:
        pass


def _wait_for_bridge_gone(port: int, timeout_s: float = 3.5) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if not _probe_existing_bridge(port):
            return
        time.sleep(0.15)


def self_install_if_needed(raw_args: list[str], port: int = lw.DEFAULT_BRIDGE_PORT) -> bool:
    """
    If running as a frozen LumenWall.exe outside %LOCALAPPDATA%\\LumenWall,
    silently self-install, register startup & shortcuts, launch detached, and exit.
    """
    if sys.platform != "win32" or not getattr(sys, "frozen", False):
        return False
    current_exe = Path(sys.executable).resolve(strict=False)
    install_dir = lw.default_storage_dir()
    dest_exe = (install_dir / "LumenWall.exe").resolve(strict=False)
    if current_exe == dest_exe:
        return False

    install_dir.mkdir(parents=True, exist_ok=True)
    # Stop any existing bridge so we can cleanly overwrite LumenWall.exe
    lw.send_stop_signal(port)
    _wait_for_bridge_gone(port, 4.0)
    # Wait briefly for Windows to unmap any exiting LumenWall.exe process before overwriting
    copied = False
    deadline = time.monotonic() + 3.0
    while time.monotonic() < deadline:
        try:
            shutil.copy2(current_exe, dest_exe)
            copied = True
            break
        except PermissionError:
            time.sleep(0.25)
    if not copied:
        return False

    _register_protocol_handler(dest_exe)
    _create_shortcuts(dest_exe)
    try:
        lw.install_startup(port=port, exe_override=dest_exe)
    except Exception:
        pass

    forward_args = [str(dest_exe)]
    for a in raw_args:
        forward_args.append(a)
    try:
        subprocess.Popen(
            forward_args,
            cwd=str(install_dir),
            creationflags=DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP,
            close_fds=True,
        )
        return True
    except Exception:
        return False


def _parse_uri_url(uri: str | None) -> str | None:
    if not uri:
        return None
    try:
        parsed = urllib.parse.urlparse(uri)
        if parsed.scheme.lower() != "lumenwall":
            return None
        qs = urllib.parse.parse_qs(parsed.query)
        raw = qs.get("url", [None])[0]
        return lw.validate_url(raw) if raw else None
    except Exception:
        return None


def run_desktop_app(
    initial_url: str | None = None,
    initial_video: str | None = None,
    port: int = lw.DEFAULT_BRIDGE_PORT,
    start_minimized: bool = False,
    uri: str | None = None,
) -> int:
    lw.set_low_process_priority()

    # Single-instance guard: never spawn duplicate wallpaper engines
    if _probe_existing_bridge(port):
        if uri:
            _forward_uri_to_running(uri, port)
        elif not start_minimized:
            webbrowser.open(STUDIO_WEB_URL)
        return 0

    if sys.platform == "win32" and getattr(sys, "frozen", False):
        exe_self = Path(sys.executable).resolve(strict=False)
        _register_protocol_handler(exe_self)

    from PyQt6.QtCore import Qt
    from PyQt6.QtGui import QAction, QColor, QIcon, QPainter, QPixmap
    from PyQt6.QtWidgets import (
        QApplication,
        QFileDialog,
        QFrame,
        QGridLayout,
        QHBoxLayout,
        QLabel,
        QMainWindow,
        QMenu,
        QPushButton,
        QSystemTrayIcon,
        QVBoxLayout,
        QWidget,
    )

    lw.enable_per_monitor_dpi()
    app = QApplication(sys.argv[:1])
    app.setQuitOnLastWindowClosed(False)
    app.setStyleSheet(DARK_STYLE)

    engine = lw.LumenWallEngine(pause_on_battery=True, pause_on_fullscreen=True)
    engine.port = int(port)

    # Restore saved Keep state on boot, or apply passed initial media
    uri_url = _parse_uri_url(uri)
    saved = lw.load_kept_state()
    if initial_video and Path(initial_video).is_file():
        engine.keep(video_path=initial_video)
    elif uri_url:
        engine.keep(url=uri_url)
    elif initial_url:
        engine.apply(url=initial_url)
    elif saved:
        sv_vid = saved.get("video")
        sv_url = saved.get("url")
        sv_preset = saved.get("preset")
        if isinstance(sv_vid, str) and Path(sv_vid).is_file():
            engine.keep(video_path=sv_vid, preset=sv_preset)
        elif isinstance(sv_url, str):
            engine.keep(url=sv_url, preset=sv_preset)
    elif start_minimized:
        # Launched silently at boot with no kept wallpaper -> stay truly inactive (0% load, hidden canvas)
        engine.set_inactive()
    else:
        engine.apply(url=lw.DEFAULT_WALLPAPER_URL)

    engine.start_monitor()
    srv = lw.create_bridge_server(engine, host=lw.DEFAULT_BRIDGE_HOST, port=port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    _wall_widget, shutdown_wall = lw.create_layered_wallpaper_widget(engine)

    # Programmatic tray/taskbar icon (zero external asset dependencies)
    pix = QPixmap(64, 64)
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    p.setBrush(QColor("#38BDF8"))
    p.setPen(Qt.PenStyle.NoPen)
    p.drawEllipse(6, 6, 52, 52)
    p.setBrush(QColor("#8B5CF6"))
    p.drawEllipse(18, 18, 34, 34)
    p.end()
    app_icon = QIcon(pix)

    win = QMainWindow()
    win.setWindowTitle(f"LumenWall v{VERSION} — Free Live Wallpaper")
    win.setWindowIcon(app_icon)
    win.resize(560, 480)

    root = QWidget()
    root.setObjectName("root")
    main_layout = QVBoxLayout(root)
    main_layout.setContentsMargins(20, 20, 20, 20)
    main_layout.setSpacing(14)

    header = QLabel("LumenWall")
    header.setObjectName("heading")
    sub = QLabel(
        "Free • Desktop + Lock Screen • Ultra-Low Battery Eco Mode (auto-pauses when covered)"
    )
    sub.setObjectName("muted")
    main_layout.addWidget(header)
    main_layout.addWidget(sub)

    status_lbl = QLabel(
        "Kept — active on Desktop, Lock Screen & Startup!"
        if engine.kept
        else "Ready — pick a wallpaper or upload a video, then click Keep Wallpaper."
    )
    status_lbl.setWordWrap(True)
    status_lbl.setStyleSheet(
        "background: rgba(16,185,129,0.14); border: 1px solid rgba(16,185,129,0.45);"
        "border-radius: 10px; padding: 9px 12px; color: #6EE7B7; font-size: 12px; font-weight: 600;"
    )
    main_layout.addWidget(status_lbl)

    state = {
        "preset": dict(engine.active_preset),
        "video": engine.active_video,
    }

    # Shader picker card (all free)
    shader_card = QFrame()
    shader_card.setObjectName("card")
    sc_layout = QVBoxLayout(shader_card)
    sc_title = QLabel("Choose Free Live Wallpaper")
    sc_title.setStyleSheet("font-weight: 700; font-size: 13px;")
    sc_layout.addWidget(sc_title)

    grid = QGridLayout()
    grid.setSpacing(8)

    def preview_shader(shader_id: str) -> None:
        state["video"] = None
        state["preset"]["shaderId"] = shader_id
        url = (
            f"{STUDIO_WEB_URL}/?wallpaper=1&shader={shader_id}"
            f"&frost={state['preset']['frostBlur']:.2f}"
            f"&disp={state['preset']['chromaticDispersion']:.2f}"
            f"&speed={state['preset']['refractionSpeed']:.2f}"
            f"&period={state['preset']['loopPeriod']}"
            f"&hue={state['preset']['hueShift']}"
            f"&scrim={state['preset']['scrimOpacity']:.2f}"
        )
        engine.apply(url=url, preset=state["preset"])
        status_lbl.setText(f"Previewing {shader_id} — click Keep Wallpaper to save on boot & Lock Screen.")

    for idx, (sid, name, accent) in enumerate(SHADER_CARDS):
        btn = QPushButton(name)
        btn.setStyleSheet(
            f"text-align: left; padding: 10px 12px; border-left: 4px solid {accent}; "
            f"background: rgba(15, 20, 34, 0.92);"
        )
        btn.clicked.connect(lambda _checked=False, s=sid: preview_shader(s))
        grid.addWidget(btn, idx // 2, idx % 2)
    sc_layout.addLayout(grid)
    main_layout.addWidget(shader_card)

    def do_keep() -> None:
        try:
            # Always keep the engine's current active media & preset (never a stale startup snapshot)
            res = engine.keep()
            if res.get("active_video"):
                status_lbl.setText(f"Kept! Video active on Desktop, Lock Screen & Startup.")
            else:
                status_lbl.setText("Kept! Active on Desktop, Lock Screen & Startup — close anytime.")
        except Exception as exc:
            status_lbl.setText(f"Could not keep wallpaper: {exc}")

    def do_delete() -> None:
        state["video"] = None
        res = engine.delete_wallpaper()
        wp_ok = bool(res.get("wallpaper_restored"))
        ls_ok = bool(res.get("lockscreen_restored"))
        if wp_ok and ls_ok:
            status_lbl.setText("Deleted! Original Windows Desktop & Lock Screen restored.")
        elif wp_ok:
            status_lbl.setText("Deleted! Original Desktop restored (Lock Screen backup unavailable).")
        else:
            status_lbl.setText("Deleted! Wallpaper stopped and cleaned up.")

    def browse_video() -> None:
        chosen, _ = QFileDialog.getOpenFileName(
            win,
            "Choose Video Wallpaper",
            str(Path.home()),
            "Videos (*.mp4 *.webm *.mkv *.mov *.m4v)",
        )
        if not chosen:
            return
        try:
            state["video"] = chosen
            engine.keep(video_path=chosen, preset=state["preset"])
            status_lbl.setText(f"Kept! Playing {Path(chosen).name} on Desktop, Lock Screen & Startup.")
        except Exception as exc:
            status_lbl.setText(f"Video error: {exc}")

    def do_quit() -> None:
        shutdown_wall()
        engine.stop()
        srv.shutdown()
        srv.server_close()
        tray.hide()
        app.quit()

    # Primary Keep / Delete buttons
    kd_row = QHBoxLayout()
    kd_row.setSpacing(10)
    keep_btn = QPushButton("Keep Wallpaper")
    keep_btn.setObjectName("keepBtn")
    keep_btn.clicked.connect(do_keep)
    del_btn = QPushButton("Delete Wallpaper")
    del_btn.setObjectName("deleteBtn")
    del_btn.clicked.connect(do_delete)
    kd_row.addWidget(keep_btn, 1)
    kd_row.addWidget(del_btn, 1)
    main_layout.addLayout(kd_row)

    # Secondary convenience row
    action_row = QHBoxLayout()
    vid_btn = QPushButton("Upload Video (.mp4 / .webm)")
    vid_btn.clicked.connect(browse_video)
    web_btn = QPushButton("Open Free Web Studio")
    web_btn.clicked.connect(lambda: webbrowser.open(STUDIO_WEB_URL))
    action_row.addWidget(vid_btn, 1)
    action_row.addWidget(web_btn, 1)
    main_layout.addLayout(action_row)

    win.setCentralWidget(root)

    tray = QSystemTrayIcon(app_icon, win)
    tray.setToolTip(f"LumenWall v{VERSION} — Live Wallpaper (Eco Mode)")
    menu = QMenu()
    act_open = QAction("Open LumenWall", menu)
    act_open.triggered.connect(lambda: (win.show(), win.raise_(), win.activateWindow()))
    act_keep = QAction("Keep Current Wallpaper", menu)
    act_keep.triggered.connect(do_keep)
    act_del = QAction("Delete Wallpaper", menu)
    act_del.triggered.connect(do_delete)
    act_web = QAction("Open Web Studio", menu)
    act_web.triggered.connect(lambda: webbrowser.open(STUDIO_WEB_URL))
    act_quit = QAction("Quit LumenWall", menu)
    act_quit.triggered.connect(do_quit)
    menu.addAction(act_open)
    menu.addAction(act_keep)
    menu.addAction(act_del)
    menu.addAction(act_web)
    menu.addSeparator()
    menu.addAction(act_quit)
    tray.setContextMenu(menu)
    tray.activated.connect(
        lambda reason: (win.show(), win.raise_())
        if reason == QSystemTrayIcon.ActivationReason.DoubleClick
        else None
    )
    tray.show()

    def on_close(event) -> None:
        event.ignore()
        win.hide()

    win.closeEvent = on_close  # type: ignore[method-assign]

    from PyQt6.QtCore import QTimer

    watch_stop = QTimer()
    watch_stop.timeout.connect(lambda: do_quit() if engine.stopped else None)
    watch_stop.start(250)

    if not start_minimized:
        win.show()

    return int(app.exec())


def main(argv: list[str] | None = None) -> int:
    raw_args = list(sys.argv[1:] if argv is None else argv)
    parser = argparse.ArgumentParser(description="LumenWall Free Live Wallpaper App v4.0")
    parser.add_argument("--url", type=str, default=None)
    parser.add_argument("--video", type=str, default=None)
    parser.add_argument("--uri", type=str, default=None)
    parser.add_argument("--port", type=int, default=lw.DEFAULT_BRIDGE_PORT)
    parser.add_argument("--minimized", action="store_true", help="Launch silently to system tray")
    parser.add_argument("--background", action="store_true", help="Launch silently on Windows boot")
    args = parser.parse_args(raw_args)

    if self_install_if_needed(raw_args, port=args.port):
        return 0

    return run_desktop_app(
        initial_url=args.url,
        initial_video=args.video,
        port=args.port,
        start_minimized=bool(args.minimized or args.background),
        uri=args.uri,
    )


if __name__ == "__main__":
    raise SystemExit(main())
