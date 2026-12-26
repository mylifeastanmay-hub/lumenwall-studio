"""
LumenWall Studio — Standalone Native Windows Desktop App v3.0.

A real desktop application (no browser required!) that lets anyone worldwide:
- Browse and apply 6 HD glassmorphism live shaders directly as their OS wallpaper
- Pick ANY local .mp4 / .webm / .mkv / .mov video and set it as their real desktop background
- Adjust Frost Blur, Chromatic Dispersion, Speed, Hue Shift, and Icon-Legibility Scrim
- Restore their original static Windows wallpaper in 1 click
- Keep running silently in the Windows System Tray while syncing with lumenwall-studio.vercel.app
"""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import threading
import webbrowser

THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

import lumenwall_engine as lw

SHADER_CARDS = [
    ("obsidian-prism", "Liquid Obsidian Prism", "#38BDF8", "#8B5CF6"),
    ("aurora-veil", "Refractive Aurora Veil", "#22D3EE", "#A78BFA"),
    ("frosted-caustics", "Kinetic Frosted Caustics", "#38BDF8", "#2DD4BF"),
    ("iridescent-silk", "Iridescent Silk Glass", "#C084FC", "#F472B6"),
    ("solar-amber", "Solar Amber Refraction", "#F59E0B", "#F43F5E"),
    ("deep-ocean-bokeh", "Deep Ocean Bokeh", "#0EA5E9", "#6366F1"),
]

DARK_STYLE = """
QMainWindow, QWidget#root {
    background-color: #07090F;
    color: #F1F5F9;
    font-family: 'Segoe UI', Inter, sans-serif;
}
QFrame#card {
    background-color: rgba(15, 20, 34, 0.88);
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
QPushButton#primary {
    background-color: #0EA5E9;
    border: 1px solid #38BDF8;
    color: #07090F;
    font-weight: 700;
    padding: 11px 18px;
}
QPushButton#primary:hover {
    background-color: #38BDF8;
}
QPushButton#danger {
    background-color: rgba(244, 63, 94, 0.14);
    border: 1px solid rgba(244, 63, 94, 0.45);
    color: #FDA4AF;
}
QSlider::groove:horizontal {
    height: 6px;
    background: rgba(255, 255, 255, 0.12);
    border-radius: 3px;
}
QSlider::handle:horizontal {
    background: #38BDF8;
    width: 14px;
    height: 14px;
    margin: -4px 0;
    border-radius: 7px;
}
"""


def run_desktop_app(
    initial_url: str = lw.DEFAULT_WALLPAPER_URL,
    initial_video: str | None = None,
    port: int = lw.DEFAULT_BRIDGE_PORT,
    start_minimized: bool = False,
) -> int:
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
        QSlider,
        QSystemTrayIcon,
        QVBoxLayout,
        QWidget,
    )

    lw.enable_per_monitor_dpi()
    app = QApplication(sys.argv[:1])
    app.setQuitOnLastWindowClosed(False)
    app.setStyleSheet(DARK_STYLE)

    engine = lw.LumenWallEngine(pause_on_battery=True, pause_on_fullscreen=True)
    if initial_video:
        engine.apply(video_path=initial_video)
    else:
        engine.apply(url=initial_url)

    engine.start_monitor()
    srv = lw.create_bridge_server(engine, host=lw.DEFAULT_BRIDGE_HOST, port=port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    _wall_widget, shutdown_wall = lw.create_layered_wallpaper_widget(engine)

    # Create simple cyan-violet orb icon programmatically for taskbar & tray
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
    win.setWindowTitle("LumenWall Studio v3.0 — Native Desktop Wallpaper")
    win.setWindowIcon(app_icon)
    win.resize(620, 620)

    root = QWidget()
    root.setObjectName("root")
    main_layout = QVBoxLayout(root)
    main_layout.setContentsMargins(18, 18, 18, 18)
    main_layout.setSpacing(14)

    header = QLabel("LumenWall Studio v3.0")
    header.setObjectName("heading")
    sub = QLabel(
        f"Dual-Layer OS Wallpaper + Live Motion • Windows 10/11 (24H2/25H2) • Bridge 127.0.0.1:{port}"
    )
    sub.setObjectName("muted")
    main_layout.addWidget(header)
    main_layout.addWidget(sub)

    status_lbl = QLabel("Status: OS Wallpaper Replaced • Live Motion Active")
    status_lbl.setStyleSheet(
        "background: rgba(16,185,129,0.14); border: 1px solid rgba(16,185,129,0.45);"
        "border-radius: 10px; padding: 8px 12px; color: #6EE7B7; font-size: 12px; font-weight: 600;"
    )
    main_layout.addWidget(status_lbl)

    state = {
        "preset": dict(engine.active_preset),
        "video": engine.active_video,
    }

    # Shader picker card
    shader_card = QFrame()
    shader_card.setObjectName("card")
    sc_layout = QVBoxLayout(shader_card)
    sc_title = QLabel("Choose HD Glassmorphism Shader")
    sc_title.setStyleSheet("font-weight: 700; font-size: 13px;")
    sc_layout.addWidget(sc_title)

    grid = QGridLayout()
    grid.setSpacing(8)

    def apply_current_shader(shader_id: str) -> None:
        state["video"] = None
        state["preset"]["shaderId"] = shader_id
        url = (
            f"https://lumenwall-studio.vercel.app/?wallpaper=1&shader={shader_id}"
            f"&frost={state['preset']['frostBlur']:.2f}"
            f"&disp={state['preset']['chromaticDispersion']:.2f}"
            f"&speed={state['preset']['refractionSpeed']:.2f}"
            f"&period={state['preset']['loopPeriod']}"
            f"&hue={state['preset']['hueShift']}"
            f"&scrim={state['preset']['scrimOpacity']:.2f}"
        )
        engine.apply(url=url, preset=state["preset"])
        status_lbl.setText(f"Active OS Wallpaper + Live Shader: {shader_id}")

    for idx, (sid, name, c1, c2) in enumerate(SHADER_CARDS):
        btn = QPushButton(name)
        btn.setStyleSheet(
            f"text-align: left; padding: 10px 12px; border-left: 4px solid {c1}; "
            f"background: rgba(15, 20, 34, 0.92);"
        )
        btn.clicked.connect(lambda _checked=False, s=sid: apply_current_shader(s))
        grid.addWidget(btn, idx // 2, idx % 2)
    sc_layout.addLayout(grid)
    main_layout.addWidget(shader_card)

    # Controls card
    ctrl_card = QFrame()
    ctrl_card.setObjectName("card")
    cc_layout = QVBoxLayout(ctrl_card)
    sliders: dict[str, QSlider] = {}

    def add_slider(key: str, label: str, low: int, high: int, initial: int, fmt) -> None:
        row = QHBoxLayout()
        lbl = QLabel(label)
        lbl.setFixedWidth(160)
        lbl.setStyleSheet("font-size: 12px; color: #CBD5E1;")
        val_lbl = QLabel(fmt(initial))
        val_lbl.setFixedWidth(54)
        val_lbl.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        val_lbl.setStyleSheet("font-size: 12px; color: #38BDF8; font-weight: 600;")
        s = QSlider(Qt.Orientation.Horizontal)
        s.setRange(low, high)
        s.setValue(initial)
        s.valueChanged.connect(lambda v, vl=val_lbl, f=fmt: vl.setText(f(v)))
        sliders[key] = s
        row.addWidget(lbl)
        row.addWidget(s)
        row.addWidget(val_lbl)
        cc_layout.addLayout(row)

    p0 = state["preset"]
    add_slider("frostBlur", "Frost Blur", 0, 100, int(p0["frostBlur"] * 100), lambda v: f"{v}%")
    add_slider("chromaticDispersion", "Chromatic Dispersion", 0, 100, int(p0["chromaticDispersion"] * 100), lambda v: f"{v}%")
    add_slider("refractionSpeed", "Motion Speed", 25, 200, int(p0["refractionSpeed"] * 100), lambda v: f"{v/100:.2f}x")
    add_slider("hueShift", "Hue Shift", -180, 180, int(p0["hueShift"]), lambda v: f"{v}°")
    add_slider("scrimOpacity", "Icon Legibility Scrim", 0, 85, int(p0["scrimOpacity"] * 100), lambda v: f"{v}%")
    main_layout.addWidget(ctrl_card)

    def sync_and_apply() -> None:
        state["preset"]["frostBlur"] = sliders["frostBlur"].value() / 100.0
        state["preset"]["chromaticDispersion"] = sliders["chromaticDispersion"].value() / 100.0
        state["preset"]["refractionSpeed"] = sliders["refractionSpeed"].value() / 100.0
        state["preset"]["hueShift"] = sliders["hueShift"].value()
        state["preset"]["scrimOpacity"] = sliders["scrimOpacity"].value() / 100.0
        if state["video"]:
            engine.apply(video_path=state["video"], preset=state["preset"])
            status_lbl.setText(f"Active Video Wallpaper: {Path(state['video']).name}")
        else:
            apply_current_shader(state["preset"]["shaderId"])

    def browse_video() -> None:
        chosen, _ = QFileDialog.getOpenFileName(
            win,
            "Select Video for Live Desktop Wallpaper",
            str(Path.home()),
            "Videos (*.mp4 *.webm *.mkv *.mov *.m4v)",
        )
        if not chosen:
            return
        try:
            state["video"] = chosen
            engine.apply(video_path=chosen, preset=state["preset"])
            status_lbl.setText(f"Active Video Wallpaper: {Path(chosen).name}")
        except Exception as exc:
            status_lbl.setText(f"Video error: {exc}")

    def do_restore() -> None:
        engine.pause("manual")
        res = engine.restore_wallpaper()
        if res.get("ok"):
            status_lbl.setText("Restored original Windows wallpaper.")
        else:
            status_lbl.setText("Paused live motion (no original backup file found).")

    def do_quit() -> None:
        shutdown_wall()
        engine.stop()
        srv.shutdown()
        srv.server_close()
        tray.hide()
        app.quit()

    apply_btn = QPushButton("Set as My Laptop Wallpaper (OS + Live)")
    apply_btn.setObjectName("primary")
    apply_btn.clicked.connect(sync_and_apply)
    main_layout.addWidget(apply_btn)

    action_row = QHBoxLayout()
    vid_btn = QPushButton("Browse Local Video (.mp4/.webm)")
    vid_btn.clicked.connect(browse_video)
    pause_btn = QPushButton("Pause / Resume")
    pause_btn.clicked.connect(
        lambda: engine.resume() if engine.paused else engine.pause("manual")
    )
    restore_btn = QPushButton("Restore Original")
    restore_btn.setObjectName("danger")
    restore_btn.clicked.connect(do_restore)
    web_btn = QPushButton("Open Web Studio")
    web_btn.clicked.connect(lambda: webbrowser.open("https://lumenwall-studio.vercel.app"))
    action_row.addWidget(vid_btn)
    action_row.addWidget(pause_btn)
    action_row.addWidget(restore_btn)
    action_row.addWidget(web_btn)
    main_layout.addLayout(action_row)

    win.setCentralWidget(root)

    # System tray keeps live wallpaper running when studio window is closed
    tray = QSystemTrayIcon(app_icon, win)
    tray.setToolTip("LumenWall Studio v3.0 — Live Desktop Wallpaper")
    menu = QMenu()
    act_open = QAction("Open LumenWall Studio", menu)
    act_open.triggered.connect(lambda: (win.show(), win.raise_(), win.activateWindow()))
    act_toggle = QAction("Pause / Resume Wallpaper", menu)
    act_toggle.triggered.connect(
        lambda: engine.resume() if engine.paused else engine.pause("manual")
    )
    act_restore = QAction("Restore Original Wallpaper", menu)
    act_restore.triggered.connect(do_restore)
    act_quit = QAction("Quit LumenWall", menu)
    act_quit.triggered.connect(do_quit)
    menu.addAction(act_open)
    menu.addAction(act_toggle)
    menu.addAction(act_restore)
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

    if not start_minimized:
        win.show()

    return int(app.exec())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LumenWall Studio Standalone Desktop App v3.0")
    parser.add_argument("--url", type=str, default=lw.DEFAULT_WALLPAPER_URL)
    parser.add_argument("--video", type=str, default=None)
    parser.add_argument("--port", type=int, default=lw.DEFAULT_BRIDGE_PORT)
    parser.add_argument("--minimized", action="store_true", help="Launch silently to system tray")
    args = parser.parse_args(argv)
    return run_desktop_app(
        initial_url=args.url,
        initial_video=args.video,
        port=args.port,
        start_minimized=args.minimized,
    )


if __name__ == "__main__":
    raise SystemExit(main())
