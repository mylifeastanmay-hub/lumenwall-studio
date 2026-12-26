"""Build standalone single-file LumenWall.exe via PyInstaller (lean exclusions)."""

from __future__ import annotations

from pathlib import Path
import subprocess
import sys

EXCLUDES = [
    "PyQt6.QtWebEngineWidgets",
    "PyQt6.QtWebEngineCore",
    "PyQt6.QtMultimedia",
    "PyQt6.QtMultimediaWidgets",
    "PyQt6.QtQuick",
    "PyQt6.QtQml",
    "PyQt6.QtSql",
    "PyQt6.QtSvg",
    "PyQt6.QtPrintSupport",
    "PyQt6.QtNetwork",
    "PyQt6.QtBluetooth",
    "PyQt6.QtDesigner",
    "PyQt6.QtHelp",
    "PyQt6.QtSensors",
    "PyQt6.QtSerialPort",
    "PyQt6.QtTest",
    "PyQt6.QtXml",
    "tkinter",
    "matplotlib",
    "scipy",
    "pandas",
    "IPython",
    "pytest",
    "unittest",
    "pydoc",
]


def main() -> int:
    desktop_dir = Path(__file__).resolve().parent
    entry = desktop_dir / "lumenwall_app.py"
    dist_dir = desktop_dir / "dist"
    work_dir = desktop_dir / "build"

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--windowed",
        "--name",
        "LumenWall",
        "--distpath",
        str(dist_dir),
        "--workpath",
        str(work_dir),
        "--specpath",
        str(work_dir),
        "--paths",
        str(desktop_dir),
        "--hidden-import",
        "PyQt6.QtOpenGL",
        "--hidden-import",
        "PyQt6.QtGui",
        "--hidden-import",
        "PyQt6.QtWidgets",
        "--hidden-import",
        "PyQt6.QtCore",
        "--hidden-import",
        "cv2",
        "--hidden-import",
        "PIL",
        "--hidden-import",
        "numpy",
    ]
    for mod in EXCLUDES:
        cmd.extend(["--exclude-module", mod])
    cmd.append(str(entry))

    print("Running PyInstaller:", " ".join(cmd))
    proc = subprocess.run(cmd, cwd=str(desktop_dir))
    if proc.returncode != 0:
        return proc.returncode
    exe_path = dist_dir / "LumenWall.exe"
    if exe_path.is_file():
        mb = exe_path.stat().st_size / (1024 * 1024)
        print(f"BUILT: {exe_path} ({mb:.2f} MB)")
        return 0
    print("ERROR: LumenWall.exe was not generated.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
