"""Verify release evidence without embedding a commit's own SHA in its tree."""
import json
import os
import pathlib
import subprocess
import sys


def check(record, tag, parent, changed, head, runs):
    policy = record.get("publication_policy", {})
    if record.get("release_target") != tag or policy.get("requested_release") != tag:
        raise ValueError("Release identity mismatch")
    if policy.get("owner_authorized") is not True or record.get("stable_approved") is not True or record.get("remaining") != []:
        raise ValueError("Stable acceptance is incomplete")
    if changed != ["RELEASE_ACCEPTANCE.json"]:
        raise ValueError("Use a final acceptance-only commit after qualifying the source")
    if not any(item.get("tag") == tag and item.get("source_commit") == parent
               and item.get("status") == "passed" for item in record.get("evidence", [])):
        raise ValueError("Missing qualification for the exact parent revision")
    if not runs or runs[0].get("headSha") != head or runs[0].get("conclusion") != "success":
        raise ValueError("The latest Flow CodeQL run must pass on the tagged commit")


def output(*args):
    return subprocess.check_output(args, text=True).strip()


if __name__ == "__main__":
    tag = sys.argv[1]
    head = output("git", "rev-parse", "HEAD")
    parent = output("git", "rev-parse", "HEAD^")
    if head != os.environ["GITHUB_SHA"]:
        raise SystemExit("Unexpected tag checkout")
    runs = json.loads(output("gh", "run", "list", "--workflow", "codeql.yml",
                             "--commit", head, "--limit", "1", "--json", "headSha,conclusion"))
    record = json.loads(pathlib.Path("RELEASE_ACCEPTANCE.json").read_text(encoding="utf8"))
    check(record, tag, parent, output("git", "diff", "--name-only", parent, head).splitlines(), head, runs)
