"""Controlled, authenticated continuity exercise with temporary state and local peers."""
import argparse
import base64
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.error import HTTPError

from controlled_peer import LocalSwarm
from high_bitrate_check import joint_loopback_port, MIB
from playback_harness import OwnedServer, upload


def run(exe, root):
    files = [root / ("Movie.S01E0%d.mkv" % i) for i in (1, 2)]
    for i, f in enumerate(files):
        f.write_bytes(bytes([i+65]) * (3*MIB))
    server = OwnedServer(exe, root / "state", auth=True, peer_port=joint_loopback_port(),
                         seed_files={"accs.db": json.dumps({"fixture": "local-fixture-only",
                                    "other": "second-fixture"}).encode()},
                         extra_settings={"TrackTimecode": True})
    other = {"Authorization": "Basic " + base64.b64encode(b"other:second-fixture").decode()}
    guest = {"Authorization": ""}
    def call(op, data=None, code=200, headers=None, method=None):
        try:
            with server.request("/flow/v1/"+op, data, headers, method, timeout=10) as response:
                assert response.status == code, (op, code, response.status)
                b = response.read()
                return json.loads(b) if b else None
        except HTTPError as e:
            with e:
                assert e.code == code, (op, code, e.code, e.read(70))
                return e.code

    def report(session, seq, event, at, rev, status=200, headers=None):
        return call("progress", dict(session_id=session["session_id"], sequence=seq,
                    event=event, position_ms=at, duration_ms=7200000,
                    expected_revision=rev), status, headers, "PUT")
    try:
        server.ready()
        with LocalSwarm(files, piece_length=262144, high_throughput=True) as swarm:
            uploaded = upload(server, swarm)
            key = swarm.info_hash.hex()
            index = uploaded["file_stats"][0]["id"]
            file = {"hash": key, "index": index}
            query = "?hash="+key+"&index="+str(index)
            call("library", code=401, headers=guest)
            first = call("devices", {"action": "create"}, 201)
            def claim(_):
                try:
                    return call("claim", {"code":first["code"], "name":"Test Player"}, headers=guest)
                except AssertionError as e:
                    if e.args[0][:3] == ("claim",200,403):
                        return None
                    raise
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                winners = list(filter(bool, pool.map(claim, range(2))))
            assert len(winners) == 1
            device = winners[0]
            auth = {"Authorization":"Bearer "+device["token"], "X-Flow-Device":device["id"]}
            assert "token" not in json.dumps(call("devices"))
            call("library",code=403,headers=auth)
            call("devices", {"action":"approve","id":device["id"]},404,other)
            call("devices", {"action":"approve","id":device["id"]},204)
            call("devices",code=401,headers=auth)
            assert call("library?hash="+key+"&limit=1",headers=auth)["total"]==2
            link = call("device/play",dict(file,kind="player"),headers=auth)
            assert link["renewable"]
            token = link["path"].split("/")[3]
            assert call("device/resolve",{"token":token},headers=auth)["index"]==index
            session = call("sessions",file,201,auth)
            report(session,1,"playing",2500000,0,headers=auth)
            report(session,2,"pause",2537000,1,headers=auth)
            assert report(session,2,"pause",2537000,1,headers=auth)["status"]=="duplicate"
            assert call("progress"+query,headers=other)["revision"]==0
            assert call("progress?hash="+key+"&index="+str(uploaded["file_stats"][1]["id"]))["revision"]==0
            call("devices",{"action":"revoke","id":device["id"]},204)
            report(session,3,"playing",2590000,2,401,auth)
            try:
                server.request(link["path"],headers=guest,method="HEAD")
                raise AssertionError("stream survived device revocation")
            except HTTPError as e:
                assert e.code==410
                e.close()
            print("PASS approval race, device scopes, two files, two profiles, duplicate and revoke",flush=True)
            args = server.process.args
            server.close()
            server.log = (server.state/"restart.log").open("wb")
            server.process = subprocess.Popen(args, stdout=server.log, stderr=subprocess.STDOUT,
                                               creationflags=subprocess.CREATE_NO_WINDOW if os.name=="nt" else 0)
            server.ready()
            assert call("progress"+query)["position_ms"]==2537000
            script = Path(__file__).resolve().parents[1]/"web/scripts/continuity-browser.mjs"
            subprocess.run(["node", str(script), server.base, key, str(index)], check=True, timeout=60)
            assert call("progress"+query)["position_ms"]==2220000
            report(session,4,"exit",2620000,2,410)
            assert call("progress"+query)["position_ms"]==2220000
            print("PASS restart and expired writer",flush=True)
    finally:
        server.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("exe",type=Path)
    with tempfile.TemporaryDirectory(prefix="flow-progress-") as tmp:
        run(parser.parse_args().exe, Path(tmp))
