"""Check the embedded Flow build against a generated private loopback swarm."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import urllib.request
import urllib.error

from controlled_peer import LocalSwarm
from playback_harness import OwnedServer, upload


def digests(file):
    output = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(file), "-an", "-f", "framemd5", "-"
    ]).decode()
    return [line.split(",")[-1].strip() for line in output.splitlines()
            if not line.startswith("#")]


def run(exe, directory):
    video = directory / "Series 057-058 RAW.mp4"
    subtitles = video.with_suffix(".en.srt")
    subtitles.write_text("1\n00:00:00,400 --> 00:00:04,800\nFlow test track\n")
    subprocess.run([
        "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=480x270:rate=24",
        "-f", "lavfi", "-i", "sine=frequency=441", "-t", "12", "-c:v", "libx264",
        "-bf", "0", "-g", "48", "-sc_threshold", "0", "-preset", "ultrafast",
        "-c:a", "ac3", "-movflags", "+faststart", str(video)
    ], check=True)
    server = OwnedServer(exe, directory / "owned", auth=True, extra_settings={
        "TrackTimecode": True, "Flow": {"Enabled": True, "RecentPlaybackHistory": True,
                                       "PlaybackTokenTTL": 600}})
    try:
        server.ready()
        profile = server.json("/flow/profile")
        assert "caption_choices" in server.json("/flow/v1/capabilities")["features"]
        with LocalSwarm([video, subtitles], private=True) as peer:
            torrent = upload(server, peer)
            identity = torrent["hash"]
            index = next(f["id"] for f in torrent["file_stats"] if f["path"].endswith(".mp4"))
            tracks = server.json(f"/subs/{identity}/{index}")["tracks"]
            assert len(tracks) == 1
            grant = server.json("/flow/playback-link", {
                "hash": identity, "index": index, "subtitle_file_index": tracks[0]["file_index"]
            })
            with urllib.request.urlopen(server.base + grant["path"], timeout=35) as response:
                assert response.read() == video.read_bytes()
            print("Signed anonymous video delivery matched every source byte", flush=True)
            invitation = server.json("/flow/playback-link", {"hash": identity, "index": index, "kind": "phone"})
            text = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nPhone subtitle\n"
            choice = f"/flow/v1/captions/choice?hash={identity}&index={index}"
            result = server.json(choice, {"revision": profile["revision"], "name": "English", "text": text})
            track_id = result["captionChoices"][f"{identity}:{index}"]["id"]
            resource = choice + "&id=" + track_id
            try:
                urllib.request.urlopen(server.base + resource, timeout=5).close()
                raise AssertionError("Profile caption allowed an unsigned request")
            except urllib.error.HTTPError as refusal:
                assert refusal.code in (401, 403)
            with server.request(resource) as response:
                restored = response.read().decode()
            assert restored == text
            attached = server.json("/flow/captions/attach", {"path": invitation["path"], "text": restored})
            assert attached["path"].startswith(invitation["path"] + "/user-")
            with urllib.request.urlopen(server.base + attached["path"], timeout=10) as response:
                assert response.read() == text.encode()
            print("Signed phone subtitle matched without dashboard authentication", flush=True)
            assert server.json("/flow/handoffs/" + invitation["id"] + "/revoke", {})["revoked"]
            try:
                urllib.request.urlopen(server.base + attached["path"], timeout=5).close()
                raise AssertionError("A revoked invitation still serves its captions")
            except urllib.error.HTTPError as refusal:
                assert refusal.code in (401, 403, 404, 410)
            print("Private profile access and independent phone grant revocation passed", flush=True)
            with urllib.request.urlopen(server.base + grant["subtitle_path"] + "?format=vtt", timeout=20) as response:
                data = response.read()
                assert data.startswith(b"WEBVTT") and b"Flow test track" in data
            start = 5.3
            origin = server.json(f"/flow/remux?hash={identity}&index={index}&start={start}")["origin"]
            out = directory / "remux.mp4"
            with server.request(f"/play/{identity}/{index}?remux=audio&start={start}", timeout=35) as response:
                out.write_bytes(response.read())
            audio = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "a:0",
                "-show_entries", "stream=codec_name", "-of", "csv=p=0", str(out)]).strip()
            assert audio == b"aac"
            frames, converted = digests(video), digests(out)
            first = frames.index(converted[0])
            assert abs(first / 24 - origin) < .05, (first, origin)
            assert converted == frames[first:first+len(converted)]
            with server.request("/viewed", {"hash": identity, "file_index": index,
                    "action": "set", "position_source": "internal_player", "timecode": origin+3},
                    {"X-Flow-Profile": "1"}) as response:
                assert response.status == 200
            with server.request("/viewed", {"action": "list", "hash": identity},
                                {"X-Flow-Profile": "1"}) as response:
                assert json.load(response)[0]["timecode"] == origin+3
            print(json.dumps({"requested": start, "measured_origin": origin,
                "matched_frames": len(converted), "first_source_frame": first,
                "audio": audio.decode(), "subtitle": "WebVTT", "saved_position": origin+3}))
    finally:
        server.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--executable", type=Path, required=True)
    args = parser.parse_args()
    with TemporaryDirectory(prefix="flow-studio-") as temporary:
        run(args.executable, Path(temporary))
