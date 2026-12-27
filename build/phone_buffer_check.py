"""Test the real initial GET on a signed link without dashboard credentials."""
import argparse
import hashlib
from pathlib import Path
import tempfile
import time
from urllib.request import Request, urlopen

from controlled_peer import LocalSwarm, PeerPlan
from playback_harness import OwnedServer, upload
from high_bitrate_check import joint_loopback_port, MIB


def check(executable, root):
    fixture = root / 'range-fixture.mkv'
    fixture.write_bytes(hashlib.shake_256(b"range test data").digest(48 * MIB))
    server = OwnedServer(executable, root / 'state', auth=True, peer_port=joint_loopback_port())
    try:
        server.ready()
        with LocalSwarm([fixture], peers=[PeerPlan(rate=8*MIB)], piece_length=512*1024,
                        high_throughput=True) as swarm:
            index = upload(server, swarm)["file_stats"][0]["id"]
            key = swarm.info_hash.hex()
            path = server.json("/flow/playback-link", {"hash": key, "index": index, "kind": "phone"})["path"]
            url = server.base + path
            with urlopen(Request(url, method="HEAD"), timeout=15) as response:
                assert response.status == 200
            status = lambda: server.json("/flow/status/" + key)["startup"]
            assert not status()["startup_target_bytes"]
            start = time.monotonic()
            with urlopen(Request(url, headers={"Range": "bytes=0-"}), timeout=30) as response:
                assert response.status == 206
                assert response.read(1) == swarm.data[:1]
                first = round((time.monotonic()-start)*1000)
                sample = status()
                assert response.read(4*MIB) == swarm.data[1:4*MIB+1]
            print("First byte ms", first, "startup target bytes", sample["startup_target_bytes"],
                  "prebuffer ms", sample["startup_prebuffer_ms"], flush=True)
            assert sample["startup_target_bytes"] > 0
            with urlopen(Request(url, headers={"Range": "bytes=33554432-33555455"}), timeout=20) as response:
                assert response.read() == swarm.data[33554432:33555456]
            print("Verified signed link, HEAD, initial video bytes and seek")
    finally:
        server.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("exe", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="flow-phone-") as tmp:
        check(args.exe, Path(tmp))
