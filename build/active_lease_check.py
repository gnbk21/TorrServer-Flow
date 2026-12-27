"""Cross the configured playback deadline on loopback. Never print bearer URLs."""
import argparse
from pathlib import Path
import time
import tempfile
import hashlib
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from controlled_peer import LocalSwarm, PeerPlan
from playback_harness import OwnedServer, upload
from high_bitrate_check import joint_loopback_port, MIB


def check(exe, root, baseline):
    fixture = root / "lease.mkv"
    fixture.write_bytes(hashlib.shake_256(b"lease test").digest(32*MIB))
    server = OwnedServer(exe, root / "state", auth=True, peer_port=joint_loopback_port(),
                         extra_settings={"Flow": {"Enabled": True, "PlaybackTokenTTL": 30,
                                         "StartupBufferMaxMB": 8, "StartupBufferMinMB": 1,
                                         "StartupBufferSeconds": 1}})
    try:
        server.ready()
        print(server.request("/echo").read().decode(), flush=True)
        with LocalSwarm([fixture], peers=[PeerPlan(rate=12*MIB)], piece_length=512*1024,
                        high_throughput=True) as swarm:
            index = upload(server, swarm)["file_stats"][0]["id"]
            key = swarm.info_hash.hex()
            def issue(kind, **kwargs):
                return server.json("/flow/playback-link", dict(hash=key, index=index, kind=kind, **kwargs))

            started = time.monotonic()
            grants = [issue("player"), issue("phone"), issue("share"), issue("player", renewable=False),
                      issue("phone"), issue("cast", renewable=True)]
            def probe(i, expected, head=False):
                start = int(time.monotonic()-started)*4096
                req = Request(server.base + grants[i]["path"] + "?ss=fixture",
                              headers={"Range": f"bytes={start}-{start+4095}"},
                              method="HEAD" if head else "GET")
                try:
                    with urlopen(req, timeout=15) as response:
                        assert response.status == expected, (i, response.status, expected)
                        if not head:
                            assert response.read() == swarm.data[start:start+4096]
                except HTTPError as e:
                    assert e.code == expected, (i, e.code, expected)
                    e.close()

            for sec in (0, 12, 23):
                time.sleep(max(0, started+sec-time.monotonic()))
                for i in range(6):
                    probe(i, 206, i == 4)
                print("reads verified at", sec, flush=True)
            time.sleep(max(0, started+32-time.monotonic()))
            for i in range(6):
                probe(i, 206 if i == 5 or (not baseline and i < 2) else 410)
            server.json("/flow/handoffs/" + grants[5]["id"] + "/revoke", {})
            probe(5, 410)
            print("PASS", "baseline expiry reproduced" if baseline else "player + phone survive original deadline",
                  "fixed, share, HEAD and revoke verified")
    finally:
        server.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("exe", type=Path)
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="flow-lease-") as tmp:
        check(args.exe, Path(tmp), args.baseline)
