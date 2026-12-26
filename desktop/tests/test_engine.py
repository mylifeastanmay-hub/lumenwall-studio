"""
Pytest verification suite for LumenWall Native Windows WorkerW Desktop Engine.

Strictly non-mutating: NEVER touches the live desktop WorkerW window,
never writes to the Windows registry, and never spawns Microsoft Edge.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
import threading
import urllib.error
import urllib.request

import pytest

DESKTOP_DIR = Path(__file__).resolve().parents[1]
if str(DESKTOP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_DIR))

import lumenwall_engine as engine_mod


class TestValidationSecurity:
    def test_validate_url_accepts_https_and_http(self) -> None:
        assert engine_mod.validate_url("https://lumenwall-studio.vercel.app/?wallpaper=1") == (
            "https://lumenwall-studio.vercel.app/?wallpaper=1"
        )
        assert engine_mod.validate_url("http://127.0.0.1:5173/") == "http://127.0.0.1:5173/"

    @pytest.mark.parametrize(
        "bad_url",
        [
            "",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/cmd.exe",
            "data:text/html,<script>alert(1)</script>",
            "https://example.com/\r\nInjected: 1",
            "ftp://example.com/loop.mp4",
        ],
    )
    def test_validate_url_rejects_unsafe_schemes(self, bad_url: str) -> None:
        with pytest.raises(ValueError):
            engine_mod.validate_url(bad_url)

    def test_validate_video_path_rejects_traversal_and_bad_ext(self, tmp_path: Path) -> None:
        with pytest.raises(ValueError):
            engine_mod.validate_video_path(str(tmp_path / ".." / "secret.mp4"))

        with pytest.raises(ValueError):
            engine_mod.validate_video_path("C:\\temp\\payload.exe")

        with pytest.raises(ValueError):
            engine_mod.validate_video_path("http://evil.com/video.mp4")

        with pytest.raises(ValueError):
            engine_mod.validate_video_path("good.mp4\x00.exe")

    def test_validate_video_path_enforces_allowed_dirs(self, tmp_path: Path) -> None:
        allowed = tmp_path / "allowed"
        outside = tmp_path / "outside"
        allowed.mkdir()
        outside.mkdir()
        good_file = allowed / "loop.webm"
        bad_file = outside / "loop.webm"
        good_file.write_bytes(b"webm")
        bad_file.write_bytes(b"webm")

        assert engine_mod.validate_video_path(str(good_file), allowed_dirs=[allowed], must_exist=True) == good_file.resolve()
        with pytest.raises(ValueError):
            engine_mod.validate_video_path(str(bad_file), allowed_dirs=[allowed], must_exist=True)

    def test_validate_preset_clamps_and_rejects_unknown_shader(self) -> None:
        sanitized = engine_mod.validate_preset(
            {
                "shaderId": "aurora-veil",
                "frostBlur": 9.0,
                "chromaticDispersion": -5.0,
                "refractionSpeed": 10.0,
                "loopPeriod": 99,
                "hueShift": 360,
                "scrimOpacity": 0.99,
            }
        )
        assert sanitized["shaderId"] == "aurora-veil"
        assert sanitized["frostBlur"] == 1.0
        assert sanitized["chromaticDispersion"] == 0.0
        assert sanitized["refractionSpeed"] == 2.0
        assert sanitized["loopPeriod"] == 8
        assert sanitized["hueShift"] == 180
        assert sanitized["scrimOpacity"] == 0.85

        with pytest.raises(ValueError):
            engine_mod.validate_preset({"shaderId": "not-a-shader"})

    def test_cors_origin_allowlist(self) -> None:
        assert engine_mod.is_allowed_cors_origin("http://localhost:5173") is True
        assert engine_mod.is_allowed_cors_origin("http://127.0.0.1:4173") is True
        assert engine_mod.is_allowed_cors_origin("https://lumenwall-studio.vercel.app") is True
        assert engine_mod.is_allowed_cors_origin("https://evil-site.example") is False
        assert engine_mod.is_allowed_cors_origin("javascript:alert(1)") is False

    def test_parse_preset_from_url(self) -> None:
        preset = engine_mod.parse_preset_from_url(
            "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=solar-amber&frost=0.42&disp=0.8&speed=1.5&period=12&hue=45&scrim=0.35"
        )
        assert preset["shaderId"] == "solar-amber"
        assert preset["frostBlur"] == 0.42
        assert preset["chromaticDispersion"] == 0.8
        assert preset["refractionSpeed"] == 1.5
        assert preset["loopPeriod"] == 12
        assert preset["hueShift"] == 45
        assert preset["scrimOpacity"] == 0.35

        # Invalid shader & out-of-range values fall back safely
        safe = engine_mod.parse_preset_from_url(
            "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=bad&frost=9&period=7&scrim=2"
        )
        assert safe["shaderId"] == "obsidian-prism"
        assert safe["frostBlur"] == 1.0
        assert safe["loopPeriod"] == 8
        assert safe["scrimOpacity"] == 0.85

    def test_detect_video_extension_magic_bytes(self) -> None:
        assert engine_mod.detect_video_extension(b"\x1a\x45\xdf\xa3" + b"\x00" * 20) == ".webm"
        assert engine_mod.detect_video_extension(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 16) == ".mp4"
        assert engine_mod.detect_video_extension(b"MZ" + b"\x00" * 30) is None
        # Reject MIME-only spoofed payload without real EBML header
        assert engine_mod.detect_video_extension(b"not-a-video-webm-payload", "video/webm") is None


class TestDesktopHostResolution:
    def test_win11_24h2_25h2_progman_behind_defview(self) -> None:
        host = engine_mod.resolve_desktop_host(
            progman_hwnd=0x1015E,
            progman_defview_hwnd=0x10162,
            progman_workerw_hwnd=0x640D10,
            top_workerw_sibling_hwnd=0,
        )
        assert host == {
            "mode": "progman_behind_defview",
            "parent_hwnd": 0x1015E,
            "insert_after": 0x10162,
            "workerw_hwnd": 0x640D10,
        }

    def test_win10_classic_workerw_sibling(self) -> None:
        host = engine_mod.resolve_desktop_host(
            progman_hwnd=0x1015E,
            progman_defview_hwnd=0,
            progman_workerw_hwnd=0,
            top_workerw_sibling_hwnd=0x20400,
        )
        assert host == {
            "mode": "workerw_sibling",
            "parent_hwnd": 0x20400,
            "insert_after": 0,
            "workerw_hwnd": 0x20400,
        }

    def test_progman_root_fallback(self) -> None:
        host = engine_mod.resolve_desktop_host(0x1015E, 0, 0, 0)
        assert host == {
            "mode": "progman_root",
            "parent_hwnd": 0x1015E,
            "insert_after": 0,
            "workerw_hwnd": 0,
        }
        assert engine_mod.resolve_desktop_host(0, 0, 0, 0) is None

    def test_backup_original_wallpaper_never_overwrites(self, tmp_path: Path) -> None:
        manifest = tmp_path / "orig.json"
        lw_wall = tmp_path / "os_wallpaper.png"
        saved1 = engine_mod.backup_original_wallpaper(
            current_path=r"C:\Users\demo\my_photo.jpg",
            manifest_path=manifest,
            lumenwall_wallpaper_path=lw_wall,
        )
        assert saved1 == r"C:\Users\demo\my_photo.jpg"
        # Calling again with LumenWall's own PNG or another photo preserves original
        saved2 = engine_mod.backup_original_wallpaper(
            current_path=str(lw_wall),
            manifest_path=manifest,
            lumenwall_wallpaper_path=lw_wall,
        )
        assert saved2 == r"C:\Users\demo\my_photo.jpg"

    def test_render_keyframe_png_creates_valid_image(self, tmp_path: Path) -> None:
        out = tmp_path / "wall.png"
        res = engine_mod.render_keyframe_png(
            engine_mod.default_preset(),
            output_path=out,
            width=320,
            height=180,
        )
        assert res.is_file()
        assert res.stat().st_size > 1000
        assert res.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"


class TestPowerAndFullscreenPolicy:
    def test_battery_pause_policy(self) -> None:
        # Low battery (<=20%) unplugged -> pause
        assert engine_mod.should_pause_for_power(0, 1, 15, pause_on_battery=True) == (True, "battery_power")
        # Healthy battery unplugged at default threshold -> keep playing
        assert engine_mod.should_pause_for_power(0, 1, 68, pause_on_battery=True) == (False, None)
        # Aggressive threshold pauses at 68%
        assert engine_mod.should_pause_for_power(0, 1, 68, pause_on_battery=True, low_battery_threshold=100) == (True, "battery_power")
        # Plugged in AC -> run
        assert engine_mod.should_pause_for_power(1, 1, 15, pause_on_battery=True) == (False, None)
        # Desktop PC without battery -> run even if ac_line_status unexpected
        assert engine_mod.should_pause_for_power(0, 128, 255, pause_on_battery=True) == (False, None)
        # Battery saver enabled -> pause immediately
        assert engine_mod.should_pause_for_power(1, 1, 80, pause_on_battery=True, battery_saver=True) == (True, "battery_saver")
        # Battery pause disabled -> run
        assert engine_mod.should_pause_for_power(0, 1, 10, pause_on_battery=False) == (False, None)

    def test_fullscreen_pause_policy(self) -> None:
        # Fullscreen game -> pause
        assert engine_mod.should_pause_for_foreground((0, 0, 1920, 1080), 1920, 1080) == (True, "fullscreen_app")
        # Maximized window -> pause to save CPU/GPU
        assert engine_mod.should_pause_for_foreground((0, 0, 1920, 1040), 1920, 1080, is_maximized=True) == (True, "window_covered")
        # Desktop shell (Progman / WorkerW) -> never pause
        assert engine_mod.should_pause_for_foreground((0, 0, 1920, 1080), 1920, 1080, is_desktop_shell=True) == (False, None)
        # Own wallpaper window -> never pause
        assert engine_mod.should_pause_for_foreground((0, 0, 1920, 1080), 1920, 1080, is_own_window=True) == (False, None)
        # Normal windowed app -> run
        assert engine_mod.should_pause_for_foreground((100, 100, 1200, 800), 1920, 1080) == (False, None)

    def test_backup_original_lockscreen_never_overwrites(self, tmp_path: Path) -> None:
        manifest = tmp_path / "orig.json"
        lw_wall = tmp_path / "os_wallpaper.png"
        saved1 = engine_mod.backup_original_lockscreen(
            current_path=r"C:\Windows\Web\Screen\img100.jpg",
            manifest_path=manifest,
            lumenwall_wallpaper_path=lw_wall,
        )
        assert saved1 == r"C:\Windows\Web\Screen\img100.jpg"
        saved2 = engine_mod.backup_original_lockscreen(
            current_path=str(lw_wall),
            manifest_path=manifest,
            lumenwall_wallpaper_path=lw_wall,
        )
        assert saved2 == r"C:\Windows\Web\Screen\img100.jpg"


class TestHtmlPlayerAndStartupCommand:
    def test_generate_player_html_escapes_xss(self) -> None:
        html_doc = engine_mod.generate_player_html(
            source_url="https://example.com/?a=1&b=2",
            title='<script>alert("xss")</script>',
            scrim_opacity=0.35,
        )
        assert "<script>" not in html_doc
        assert "&lt;script&gt;" in html_doc
        assert "rgba(7,9,15,0.35)" in html_doc
        assert 'sandbox="allow-scripts allow-same-origin"' in html_doc

    def test_generate_player_html_local_video(self, tmp_path: Path) -> None:
        vid = tmp_path / "loop.webm"
        vid.write_bytes(b"webm")
        html_doc = engine_mod.generate_player_html(video_path=vid, scrim_opacity=0.2)
        assert "<video" in html_doc
        assert "autoplay loop muted playsinline" in html_doc
        assert "loop.webm" in html_doc

    def test_build_startup_command(self) -> None:
        cmd = engine_mod.build_startup_command(
            "C:\\Python311\\python.exe",
            Path("C:\\LumenWall\\lumenwall_engine.py"),
            url="https://lumenwall-studio.vercel.app/?wallpaper=1",
            port=47890,
        )
        assert "--bridge" in cmd
        assert "--port 47890" in cmd
        assert "https://lumenwall-studio.vercel.app/?wallpaper=1" in cmd

    def test_macos_launch_agent_plist_and_storage_dir(self, monkeypatch: pytest.MonkeyPatch) -> None:
        plist = engine_mod.build_macos_launch_agent_plist(
            Path("/Applications/LumenWall.app/Contents/MacOS/LumenWall"),
            port=47890,
        )
        assert plist["Label"] == "com.lumenwall.app"
        assert plist["RunAtLoad"] is True
        assert plist["ProgramArguments"][1:] == ["--background", "--port", "47890"]

        monkeypatch.setattr(engine_mod.sys, "platform", "darwin")
        storage = engine_mod.default_storage_dir()
        assert storage.parts[-3:] == ("Library", "Application Support", "LumenWall")


class TestHttpBridgeEndpoints:
    def test_bridge_lifecycle_and_validation(self, tmp_path: Path) -> None:
        eng = engine_mod.LumenWallEngine(
            enable_desktop_attach=False,
            allowed_video_dirs=[tmp_path],
        )
        srv = engine_mod.create_bridge_server(eng, host="127.0.0.1", port=0)
        port = srv.server_address[1]
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{port}"

        def _req(method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
            data = json.dumps(body).encode("utf-8") if body is not None else None
            headers = {"Content-Type": "application/json"} if data is not None else {}
            req = urllib.request.Request(f"{base}{path}", data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=3) as resp:
                    return resp.status, json.loads(resp.read().decode("utf-8"))
            except urllib.error.HTTPError as err:
                return err.code, json.loads(err.read().decode("utf-8"))

        try:
            code, health = _req("GET", "/api/health")
            assert code == 200
            assert health["ok"] is True
            assert health["service"] == "lumenwall-bridge"
            assert health["version"] == "4.0.0"
            assert health["backend"] in {"native-layered-gpu", "edge"}
            assert "active_video" not in health
            assert "os_wallpaper_synced" in health
            assert "lockscreen_synced" in health
            assert "kept" in health
            assert "deleted" in health

            # Restore endpoint (non-mutating when enable_desktop_attach=False)
            code, restored = _req("POST", "/api/restore-wallpaper")
            assert code == 200 and "ok" in restored

            # Consecutive same-format video uploads use distinct paths
            fake_webm = b"\x1a\x45\xdf\xa3" + b"\x00" * 32
            r1 = urllib.request.Request(
                f"{base}/api/upload-video",
                data=fake_webm,
                headers={"Content-Type": "video/webm"},
                method="POST",
            )
            with urllib.request.urlopen(r1, timeout=3) as resp:
                up1 = json.loads(resp.read().decode("utf-8"))
            r2 = urllib.request.Request(
                f"{base}/api/upload-video",
                data=fake_webm,
                headers={"Content-Type": "video/webm"},
                method="POST",
            )
            with urllib.request.urlopen(r2, timeout=3) as resp:
                up2 = json.loads(resp.read().decode("utf-8"))
            assert up1["active_video"] != up2["active_video"]
            assert Path(up1["active_video"]).name.startswith("active_")
            assert Path(up2["active_video"]).name.startswith("active_")

            # Valid apply
            code, applied = _req(
                "POST",
                "/api/apply",
                {
                    "url": "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=aurora-veil",
                    "preset": {"shaderId": "aurora-veil", "scrimOpacity": 0.3, "loopPeriod": 12},
                },
            )
            assert code == 200
            assert applied["active_url"].endswith("shader=aurora-veil")
            assert applied["preset"]["loopPeriod"] == 12
            assert applied["preset"]["shaderId"] == "aurora-veil"

            # Hot-swap preset via URL alone (no browser respawn)
            code, swapped = _req(
                "POST",
                "/api/apply",
                {"url": "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=solar-amber&hue=30"},
            )
            assert code == 200
            assert swapped["preset"]["shaderId"] == "solar-amber"
            assert swapped["preset"]["hueShift"] == 30

            # Reject path traversal
            code, err = _req("POST", "/api/apply", {"video": str(tmp_path / ".." / "escape.mp4")})
            assert code == 400
            assert err["ok"] is False

            # Reject unsafe URL scheme
            code, err = _req("POST", "/api/apply", {"url": "javascript:alert(1)"})
            assert code == 400
            assert err["ok"] is False

            # Pause & resume
            code, paused = _req("POST", "/api/pause")
            assert code == 200 and paused["paused"] is True and paused["pause_reason"] == "manual"

            code, resumed = _req("POST", "/api/resume")
            assert code == 200 and resumed["paused"] is False

            # Reject cross-site simple POST to persistent mutation endpoints
            bad_del = urllib.request.Request(
                f"{base}/api/delete",
                data=b"{}",
                headers={"Content-Type": "application/json", "Origin": "https://evil-site.example"},
                method="POST",
            )
            try:
                urllib.request.urlopen(bad_del, timeout=3)
                raise AssertionError("Expected 403 for cross-site /api/delete")
            except urllib.error.HTTPError as err:
                assert err.code == 403

            # Keep & Delete lifecycle (non-mutating when enable_desktop_attach=False)
            code, kept = _req(
                "POST",
                "/api/keep",
                {"url": "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism"},
            )
            assert code == 200 and kept["kept"] is True and kept["deleted"] is False

            code, deleted = _req("POST", "/api/delete", {})
            assert code == 200 and deleted["kept"] is False and deleted["deleted"] is True and deleted["paused"] is True

            # Status
            code, status = _req("GET", "/api/status")
            assert code == 200 and status["ok"] is True
        finally:
            eng.stop()
            srv.shutdown()
            srv.server_close()
            thread.join(timeout=2)
