"""Keep a real server's console pipe full while exercising the Lampa add path."""
import argparse
import http.client
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import quote

from console_harness import port
from controlled_peer import LocalSwarm


def play_fixture(torrents, endpoint, swarm):
    digest = swarm.info_hash.hex()
    magnet = f"magnet:?xt=urn:btih:{digest}&tr={quote(swarm.tracker_url, safe='')}"
    status = torrents({"action": "add", "link": magnet, "save_to_db": True}, 200)
    deadline = time.monotonic() + 20
    while not status.get("file_stats") and time.monotonic() < deadline:
        time.sleep(.1)
        status = torrents({"action": "get", "hash": digest}, 200)
    if not status.get("file_stats") or status["hash"] != digest:
        raise AssertionError("metadata lookup did not complete")
    index = status["file_stats"][0]["id"]
    stream = http.client.HTTPConnection("127.0.0.1", endpoint, timeout=20)
    try:
        stream.request("GET", f"/play/{digest}/{index}?play", headers={"Range": "bytes=0-65535"})
        reply = stream.getresponse()
        if reply.status != 206 or reply.read() != swarm.data[:65536]:
            raise AssertionError("wrong playback range during console stall")
    finally:
        stream.close()


def exercise(binary, mode, selection=None):
    with tempfile.TemporaryDirectory(prefix="flow-console-") as state:
        fixture = Path(state) / "generated.ts"
        fixture.write_bytes(bytes(range(256)) * 16384)
        with LocalSwarm([fixture], private=True) as swarm:
            run_server(binary, mode, state, swarm, selection)


def run_server(binary, mode, state, swarm, selection):
    config = {"DisableDHT": True, "DisablePEX": True, "DisableUPNP": True,
              "EnableLPD": False, "EnableBonjour": False, "EnableDLNA": False,
              "PeersListenPort": 0, "RetrackersMode": 0, "DefaultTrackers": "",
              "TrackersListURL": swarm.tracker_list_url, "StoreSettingsInJson": True}
    (Path(state) / "settings.json").write_text(json.dumps({"BitTorr": config}), encoding="utf-8")
    endpoint = port()
    cmd = [str(binary), "--ip", "127.0.0.1", "--port", str(endpoint),
           "--path", state, "--console", mode]
    # Leave the pipe unread through shutdown. A synchronous console writer
    # eventually blocks, just as it does during Windows text selection.
    options = {"stdout": subprocess.PIPE, "stderr": subprocess.STDOUT}
    if sys.platform == "linux":
        options["pipesize"] = 4096
    if selection:
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        options = {"creationflags": subprocess.CREATE_NEW_CONSOLE, "startupinfo": startup}
    with subprocess.Popen(cmd, cwd=state, **options) as process:
        conn = http.client.HTTPConnection("127.0.0.1", endpoint, timeout=3)
        try:
            deadline = time.monotonic() + 40
            while time.monotonic() < deadline and process.poll() is None:
                try:
                    conn.request("GET", "/runtime/status")
                    response = conn.getresponse()
                    response.read()
                    if response.status == 200:
                        break
                except OSError:
                    conn.close()
                time.sleep(.1)
            else:
                raise RuntimeError("engine did not start")

            if selection:
                window = select_console(process)

            def torrents(payload, expected):
                conn.request("POST", "/torrents", json.dumps(payload),
                             {"Content-Type": "application/json"})
                reply = conn.getresponse()
                body = json.loads(reply.read())
                if reply.status != expected:
                    raise AssertionError((reply.status, expected))
                return body

            # Invalid scheme exercises both logging calls without fetching
            # a remote URL, creating torrents or contacting any swarm.
            worst = 0
            for i in range(1200):
                start = time.monotonic()
                try:
                    reply = torrents({"action": "add", "link": "fixture:invalid"}, 400)
                except TimeoutError as exc:
                    raise AssertionError(f"{mode} blocked on add {i+1}") from exc
                worst = max(worst, time.monotonic() - start)
                if reply.get("code") != "INVALID_REQUEST":
                    raise AssertionError("wrong add response")
            if torrents({"action": "list"}, 200) != []:
                raise AssertionError("invalid add modified the library")
            deadline = time.monotonic() + 5
            while True:
                conn.request("GET", "/runtime/status")
                console = json.loads(conn.getresponse().read())["console"]
                if console["delayed"] or time.monotonic() > deadline:
                    break
                time.sleep(.1)
            if not console["delayed"] or not console["dropped"] or console["pending"] > console["capacity"]:
                raise AssertionError(console)
            play_fixture(torrents, endpoint, swarm)
            if selection == "resume":
                release_console(window)
                deadline = time.monotonic() + 5
                while time.monotonic() < deadline:
                    conn.request("GET", "/runtime/status")
                    after = json.loads(conn.getresponse().read())["console"]
                    if not after["delayed"] and not after["pending"]:
                        break
                    time.sleep(.1)
                else:
                    raise AssertionError("queue failed to drain after selection")
            conn.request("GET", "/shutdown")
            conn.getresponse().read()
            if process.wait(timeout=20) != 0:
                raise AssertionError("shutdown failed")
            print(json.dumps(dict(mode=mode, selection=selection, requests=i+1, max_ms=round(worst*1000, 2),
                                  console=console, verified_bytes=65536)))
        finally:
            conn.close()
            if selection:
                import ctypes
                ctypes.windll.kernel32.FreeConsole()
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)


def select_console(process):
    """Attach only to this test's private classic Windows console."""
    import ctypes as c
    kernel = c.windll.kernel32
    kernel.FreeConsole()
    if process.poll() is not None or not kernel.AttachConsole(process.pid):
        raise RuntimeError("cannot attach to fixture console")
    kernel.GetConsoleWindow.restype = c.c_void_p
    window = c.c_void_p(kernel.GetConsoleWindow())
    # WM_SYSCOMMAND, ID_CONSOLE_SELECTALL in Microsoft's console host.
    if not window.value or not c.windll.user32.PostMessageW(window, 0x112, 0xFFF5, 0):
        raise RuntimeError("classic console required")
    flags = (c.c_uint * 4)()
    for _ in range(40):
        if kernel.GetConsoleSelectionInfo(c.byref(flags)) and flags[0] & 3 == 3:
            return window
        time.sleep(.05)
    raise RuntimeError("fixture console selection not observed")


def release_console(window):
    import ctypes as c
    for message, params in [(0x100, 0x10001), (0x101, 0xc0010001)]:
        if not c.windll.user32.PostMessageW(window, message, 27, params):
            raise RuntimeError("could not release fixture selection")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--executable", type=Path, required=True)
    parser.add_argument("--windows-selection", choices=("resume", "shutdown"))
    args = parser.parse_args()
    if args.windows_selection:
        if sys.platform != "win32":
            parser.error("selection requires a classic Windows console")
        exercise(args.executable.resolve(), "auto", args.windows_selection)
    else:
        for setting in ("auto", "plain", "off"):
            exercise(args.executable.resolve(), setting)
