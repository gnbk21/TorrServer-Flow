"""Local generated media, dashboard auth, VOD renditions and a random seek."""
import argparse
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import urlopen

from controlled_peer import LocalSwarm
from playback_harness import OwnedServer, upload
from high_bitrate_check import joint_loopback_port


def exercise(exe, root):
    clip = root / "adaptive.mkv"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i",
                    "testsrc2=size=1280x720:rate=24", "-f", "lavfi", "-i", "sine=frequency=440",
                    "-t", "15", "-c:v", "libx264", "-preset", "ultrafast", "-g", "48",
                    "-c:a", "aac", str(clip)], check=True, timeout=40)
    server = OwnedServer(exe, root / "state", auth=True, peer_port=joint_loopback_port())
    try:
        server.ready()
        with LocalSwarm([clip], piece_length=262144, high_throughput=True) as swarm:
            index = upload(server, swarm)["file_stats"][0]["id"]
            key = swarm.info_hash.hex()
            base = f"/flow/adaptive/{key}/{index}/"
            try:
                with urlopen(server.base + base + "master.m3u8", timeout=5):
                    raise AssertionError("unauthenticated request succeeded")
            except HTTPError as exc:
                assert exc.code in (401, 403), exc.code
            print("Anonymous request denied", flush=True)
            with server.request(f"/stream/generated?link={key}&index={index}&preload=&stat=", timeout=40) as response:
                response.read()
            for _ in range(80):
                meta = server.json(f"/flow/media/{key}/{index}")
                if meta.get("known"):
                    break
                time.sleep(.25)
            assert meta.get("known"), meta
            for path in ("master.m3u8", "480.m3u8", "720.m3u8", "480-0.ts", "720-2.ts", "480-1.ts"):
                with server.request(base + path, timeout=35) as response:
                    data = response.read()
                assert b"probe_key" not in data
                if path.endswith(".ts"):
                    decoded = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                        "-show_entries", "stream=height", "-of", "csv=p=0", "pipe:0"], input=data, timeout=10)
                    assert path[:3].encode() in decoded, decoded
                else:
                    assert data.startswith(b"#EXTM3U")
                print(path, len(data), flush=True)
    finally:
        server.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("exe", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="flow-adaptive-") as tmp:
        exercise(args.exe, Path(tmp))
