"""Exercise a cold 1.8 -> preview -> rollback with generated data only."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.error import HTTPError

from controlled_peer import LocalSwarm
from high_bitrate_check import MIB, joint_loopback_port
from playback_harness import OwnedServer, upload


def manifest(root):
    return {f.relative_to(root): hashlib.sha256(f.read_bytes()).hexdigest()
            for f in root.rglob("*") if f.is_file()}


def run(old, new, root):
    source = root / "baseline"
    server = OwnedServer(old, source, auth=True, peer_port=joint_loopback_port(),
                         seed_files={"accs.db": b'{"fixture":"local-fixture-only","other":"second-fixture"}'},
                         extra_settings={"TrackTimecode": True})
    args = list(server.process.args)
    other = {"Authorization": "Basic " + base64.b64encode(b"other:second-fixture").decode()}

    def restart(binary, label):
        server.close()
        server.state = shutil.copytree(source, root / label)
        command = args.copy()
        command[0] = str(binary.resolve())
        command[command.index("--path") + 1] = str(server.state)
        server.log = (server.state / "test.log").open("wb")
        server.process = subprocess.Popen(command, stdout=server.log, stderr=subprocess.STDOUT,
                                          creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
        server.ready()

    try:
        server.ready()
        media = root / "Fixture.S02E05.mkv"
        media.write_bytes(b"H" * (5*MIB))
        with LocalSwarm([media], piece_length=262144, high_throughput=True) as swarm:
            entry = upload(server, swarm)
            key = swarm.info_hash.hex()
            index = entry["file_stats"][0]["id"]
            query = "?hash=" + key + "&index=" + str(index)
            file = {"hash": key, "index": index}
            progress = "/flow/v1/progress"
            choice = "/flow/v1/captions/choice" + query
            vtt = "WEBVTT\n\n00:00:03.000 --> 00:00:05.000\nHello\n"
            profile = server.json("/flow/profile")
            saved = server.json(choice, {"name": "English", "text": vtt, "revision": profile["revision"]})
            track = saved["captionChoices"][key + ":" + str(index)]["id"]
            session = server.json("/flow/v1/sessions", file)
            mark = dict(session_id=session["session_id"], sequence=1, event="playing",
                        position_ms=2537000, duration_ms=7200000, expected_revision=0)
            with server.request(progress, mark, method="PUT") as response:
                assert response.status == 200
            mark.update(sequence=2, event="pause", expected_revision=1)
            with server.request(progress, mark, method="PUT") as response:
                assert response.status == 200
            server.close()
            pristine = manifest(source)
            for binary, label in [(new, "upgrade"), (new, "retry"), (old, "rollback")]:
                restart(binary, label)
                assert server.json("/flow/profile")["revision"] == saved["revision"]
                with server.request(choice + "&id=" + track) as response:
                    assert response.read() == vtt.encode()
                current = server.json(progress + query)
                assert current["position_ms"] == 2537000 and current["revision"] == 2
                with server.request(progress + query, headers=other) as response:
                    assert json.load(response)["revision"] == 0
                try:
                    server.request(progress + query, headers={"Authorization": ""})
                    raise AssertionError("unexpected guest access")
                except HTTPError as exc:
                    assert exc.code == 401
                    exc.close()
                assert any(x["hash"] == key for x in server.json("/flow/v1/library")["items"])
                assert json.loads((server.state / "settings.json").read_text())["BitTorr"]["TrackTimecode"]
                if label == "upgrade":
                    # Simulate a forced stop of only the disposable preview, after startup.
                    server.process.kill()
                    server.process.wait(10)
                server.close()
                assert manifest(source) == pristine
                print("PASS", label, "two profiles, auth, catalog, saved VTT, progress, custom port, original unchanged")
    finally:
        server.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("baseline", type=Path)
    parser.add_argument("preview", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="flow-upgrade-") as tmp:
        root = Path(tmp)
        run(Path(shutil.copy2(args.baseline, root / args.baseline.name)), args.preview, root)
