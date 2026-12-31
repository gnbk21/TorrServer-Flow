"""Controlled, authenticated continuity exercise with temporary state and local peers."""
import argparse
import base64
import hashlib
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
        f.write_bytes(bytes([i+65]) * (5*MIB))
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
            assert "device_shelf_edit" not in call("capabilities",headers=auth)["features"]
            assert "peers" in call("device/health"+query,headers=auth)
            shelf = call("device/shelf",headers=auth)
            assert not shelf["editable"]
            save = dict(file,revision=shelf["revision"],field="queue",enabled=True)
            call("device/shelf",save,403,auth)
            invite = call("devices",{"action":"create"},201)
            editor = call("claim",{"code":invite["code"],"name":"Editor"},headers=guest)
            edit = {"Authorization":"Bearer "+editor["token"],"X-Flow-Device":editor["id"]}
            call("devices",{"action":"approve","id":editor["id"],"edit_library":True,"offline":True,"add_media":True},204)
            assert "device_shelf_edit" in call("capabilities",headers=edit)["features"]
            queued = call("device/shelf",save,headers=edit)
            assert queued["queue"] == [key+":"+str(index)]
            assert call("queue",headers=auth)["items"][0]["index"] == index
            call("device/shelf",save,409,edit)
            starred = call("device/shelf",dict(save,field="favorites",revision=queued["revision"]),headers=edit)
            assert starred["favorites"] == [key]
            assert call("library?detail=1&filter=favorites",headers=edit)["items"][0]["hash"]==key
            assert call("library?detail=1&group=unknown",headers=edit)["total"]==0
            assert call("library?detail=1&hash="+key+"&filter=completed",headers=edit)["total"]==0
            assert call("device/shelf",dict(save,field="queue_first",revision=starred["revision"]),headers=edit)["revision"]==starred["revision"]
            call("device/reconcile",headers=auth,code=403)
            scope=call("device/reconcile",headers=edit)["scope"]
            badcopy=dict(file,scope="wrong",operation="1"*32,revision=0,position_ms=92000,duration_ms=300000,ended=False)
            call("device/reconcile",badcopy,headers=edit,code=403)
            call("device/reconcile",dict(badcopy,scope=scope,revision=900),headers=edit,code=409)
            print("PASS profile filtering, queue order, offline consent and stale revision",flush=True)
            assert call("device/shelf",headers=auth)["favorites"] == [key]
            call("device/offline"+query,headers=auth,code=403)
            metadata = call("device/offline"+query,headers=edit)
            assert metadata["length"]==5*MIB and metadata["chunk"]==4*MIB
            assert not metadata["caption"]
            vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nOne\n"
            call("captions/choice"+query,{"revision":starred["revision"],"name":"English","text":vtt})
            assert call("device/offline"+query,headers=edit)["caption"]
            timing=call("device/timing"+query,headers=edit)
            assert ":online:" in timing["key"]
            marker=dict(file,revision=timing["revision"],key=timing["key"],from_ms=140000,delay_ms=8000)
            call("device/timing",marker,403,auth)
            assert call("device/timing",marker,headers=edit)["delay_ms"]==8000
            call("device/timing",marker,409,edit)
            assert call("device/timing"+query,headers=auth)["from_ms"]==140000
            print("PASS saved caption marker, scope and stale revision",flush=True)
            with server.request("/flow/v1/device/offline"+query+"&caption=1",headers=edit) as cap:
                assert cap.read()==vtt.encode()
                assert cap.headers["X-Flow-Caption-From-Ms"]=="140000"
                assert cap.headers["X-Flow-Caption-Delay-Ms"]=="8000"
                assert cap.headers["X-Flow-SHA256"]==hashlib.sha256(vtt.encode()).hexdigest()
            target = "/flow/v1/device/offline"+query+"&length="+str(5*MIB)+"&offset="
            call(target.split("/flow/v1/")[1]+"5",headers=edit,code=416)
            for start in [0,4*MIB]:
                with server.request(target+str(start),headers=edit,timeout=70) as res:
                    assert res.status == 206
                    data = res.read()
                    assert data == files[0].read_bytes()[start:start+4*MIB]
                    assert res.headers["X-Flow-SHA256"]==hashlib.sha256(data).hexdigest()
                    assert res.headers["X-Flow-File"]==key+":"+str(index)
            print("PASS offline permission, aligned ranges, final short chunk, SHA-256",flush=True)
            preview={"id":"unique-import-job-001","magnet":"magnet:?xt=urn:btih:"+key}
            call("device/import",preview,403,auth)
            assert call("device/import",preview,headers=edit)["duplicate"]
            call("device/import",dict(preview,confirm="b"*40),409,edit)
            accepted=call("device/import",dict(preview,confirm=key),headers=edit)
            assert accepted["accepted"] and accepted["duplicate"]
            assert call("device/import",dict(preview,confirm=key),headers=edit)==accepted
            call("device/import",dict(preview,magnet=preview["magnet"]+"&dn=changed"),409,edit)
            call("device/import",dict(preview,magnet="file://invalid"),400,edit)
            document=base64.b64encode(b"d4:info"+swarm.metadata+b"e").decode()
            assert call("device/import",{"id":"unique-document-job","document":document},headers=edit)["hash"]==key
            print("PASS magnet and document preview, duplicate, identity, explicit scope and replay",flush=True)
            # An import must survive a completely lost first acknowledgement.
            # Reuse local fixture media with distinct filenames and no remote trackers.
            second = root / "Phone.Import.mkv"
            second.write_bytes(b"z" * MIB)
            with LocalSwarm([second],piece_length=262144,high_throughput=True) as extra:
                candidate={"id":"unique-phone-import","document":base64.b64encode(b"d4:info"+extra.metadata+b"e").decode()}
                response=call("device/import",candidate,headers=edit)
                assert not response["duplicate"] and not response["accepted"]
                result=call("device/import",dict(candidate,confirm=response["hash"]),headers=edit)
                assert result["accepted"] and not result["duplicate"]
                assert call("device/import",dict(candidate,confirm=response["hash"]),headers=edit)==result
                assert sum(item["hash"]==result["hash"] for item in call("library",headers=auth)["items"])==1
            print("PASS new torrent document, confirmation, single catalog entry",flush=True)
            route = "device/receiver"
            call(route, {"action":"list"},403,auth)
            call("reconnect",{"id":device["id"]},403,guest)
            def companion(name):
                invite = call("devices", {"action":"create"},201)
                target = call("claim", {"code":invite["code"],"name":name},headers=guest)
                call("devices", {"action":"approve","id":target["id"],"transfer":True,"control":True},204)
                return {"Authorization":"Bearer "+target["token"],"X-Flow-Device":target["id"]}
            sender, receiver = companion("Phone"), companion("TV")
            assert not call(route,{"action":"list"},headers=sender)["items"]
            call(route,{"action":"listen","control":True},headers=receiver)
            tv = call(route,{"action":"list"},headers=sender)["items"][0]
            media = dict(hash=result["hash"],index=1)
            source_session = call("sessions",media,201,sender)
            report(source_session,1,"playing",45000,0,headers=sender)
            report(source_session,2,"pause",48000,1,headers=sender)
            proposal = dict(media,action="offer",to=tv["id"],play=True,session=source_session["session_id"],
                            revision=2,position=48000)
            call(route,dict(proposal,revision=1),409,sender)
            request = call(route,proposal,headers=sender)
            assert call(route,proposal,headers=sender)["id"]==request["id"]
            transfer = {"id":request["id"]}
            assert call(route,{"action":"listen","control":True},headers=receiver)["state"]=="offered"
            call(route,dict(transfer,action="commit"),409,sender)
            target = call("sessions",media,201,receiver)
            ready = dict(media,**transfer,action="ready",session=target["session_id"],position=48000,frame=True)
            call(route,dict(ready,frame=False),409,receiver)
            call(route,dict(ready,position=41000),409,receiver)
            call(route,dict(ready,hash=key),409,receiver)
            assert call(route,ready,headers=receiver)["state"]=="ready"
            for _ in range(2):
                assert call(route,dict(transfer,action="commit"),headers=sender)["state"]=="committed"
            report(source_session,3,"exit",50000,2,410,sender)
            report(target,1,"playing",48000,2,headers=receiver)
            command=dict(transfer,action="command",command="pause",number=1)
            call(route,command,409,receiver)
            call(route,command,headers=sender)
            assert call(route,dict(transfer,action="status"),headers=receiver)["command"]=="pause"
            reply=dict(transfer,action="ack",session=target["session_id"],number=1)
            assert call(route,reply,headers=receiver)["ack"]==1
            call("devices",{"action":"revoke","id":tv["id"]},204)
            call(route,dict(transfer,action="status"),410,sender)
            print("PASS receiver permission, first frame, wrong scene, duplicate commit, writer, remote control, revoke",flush=True)
            private_link = call("device/play", dict(file,kind="player"),headers=edit)
            lease = {"id":private_link["id"]}
            call("device/lease",lease,410,auth)
            call("device/lease",lease,204,edit)
            fixed = call("device/play", dict(file,kind="player",renewable=False),headers=edit)
            call("device/lease",{"id":fixed["id"]},410,edit)
            other_index = uploaded["file_stats"][1]["id"]
            other_query = "progress?hash="+key+"&index="+str(other_index)
            assert call(other_query)["revision"]==0
            saved_copy = dict(badcopy,scope=scope,index=other_index)
            assert call("device/reconcile",saved_copy,headers=edit)["revision"]==1
            assert call("device/reconcile",saved_copy,headers=edit)["revision"]==1
            call("device/reconcile",dict(saved_copy,operation="2"*32),headers=edit,code=409)
            assert call(other_query)["position_ms"]==92000
            assert call(other_query,headers=other)["revision"]==0
            print("PASS offline checkpoint, exact replay, stale edit and isolation",flush=True)
            call("devices",{"action":"revoke","id":editor["id"]},204)
            call("device/lease",lease,401,edit)
            call("device/shelf",headers=edit,code=401)
            print("PASS companion health, read-only, edits, revision conflict, revoke",flush=True)
            link = call("device/play",dict(file,kind="player"),headers=auth)
            assert link["renewable"]
            token = link["path"].split("/")[3]
            resolved=call("device/resolve",{"token":token},headers=auth)
            assert resolved["index"]==index and resolved["tracking"]
            assert resolved["lease_id"]==link["id"] and 5000<=resolved["lease_interval_ms"]<=300000
            session = call("sessions",file,201,auth)
            report(session,1,"playing",2500000,0,headers=auth)
            report(session,2,"pause",2537000,1,headers=auth)
            assert report(session,2,"pause",2537000,1,headers=auth)["status"]=="duplicate"
            assert call("progress"+query,headers=other)["revision"]==0
            assert call(other_query)["revision"]==1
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
