#!/usr/bin/env python3
"""Classify Flow tags and package the exact CI binaries, using only the stdlib."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import zipfile
from sbom import generate as generate_sbom

REPOSITORY = "gnbk21/TorrServer-Flow"
PLATFORMS = ("windows-amd64", "linux-amd64", "linux-arm64", "linux-armv7",
             "android-arm64", "android-armv7", "darwin-amd64", "darwin-arm64")
GST = {"windows-amd64", "linux-amd64", "linux-arm64", "darwin-amd64", "darwin-arm64"}


def classify(tag):
    if re.fullmatch(r"MatriX\.(?:145|148|152)\.Flow-v[0-9]+\.[0-9]+\.[0-9]+", tag):
        return "stable"
    if re.fullmatch(r"MatriX\.(?:145|148|152)\.Flow-v[0-9]+\.[0-9]+\.[0-9]+-(preview|alpha|beta|rc)\.[0-9]+", tag) or re.fullmatch(r"MatriX\.(?:145|148|152)\.Flow-preview\.[0-9]+", tag):
        return "preview"
    raise ValueError("Use MatriX.152.Flow-vX.Y.Z or MatriX.152.Flow-vX.Y.Z-preview.N (legacy MatriX.145.Flow and MatriX.148.Flow tags remain supported)")


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def find_binary(artifact_dir, name):
    found = [path for path in artifact_dir.rglob(name) if path.is_file()]
    if len(found) != 1:
        raise ValueError(f"Expected exactly one {name}")
    return found[0]


def binary_identity_matches(info, tag, commit):
    settings = {}
    for line in info.splitlines():
        fields = line.split(maxsplit=1)
        if len(fields) == 2 and fields[0] == "build":
            key, separator, value = fields[1].partition("=")
            if separator and key in ("vcs.revision", "vcs.modified", "-ldflags"):
                if key in settings:
                    return False
                settings[key] = value
    if settings.get("vcs.revision") != commit or settings.get("vcs.modified") != "false":
        return False
    try:
        value = shlex.split(settings.get("-ldflags", ""))
        if len(value) != 1:
            return False
        flags = shlex.split(value[0])
    except ValueError:
        return False
    symbol = f"server/version.Version={tag}"
    return any(flag == f"-X={symbol}" or (flag == "-X" and index + 1 < len(flags) and flags[index + 1] == symbol) for index, flag in enumerate(flags))


def module_notices(binaries, native_root):
    modules = set()
    for binary in binaries:
        info = subprocess.check_output(["go", "version", "-m", str(binary)], text=True)
        modules.update(re.findall(r"^\s*dep\s+(\S+)\s+(\S+)", info, re.M))
    cache = Path(subprocess.check_output(["go", "env", "GOMODCACHE"], text=True).strip())
    goroot = Path(subprocess.check_output(["go", "env", "GOROOT"], text=True).strip())
    sections = [("Go runtime", (goroot / "LICENSE").read_text(encoding="utf-8"))]
    for name, version in sorted(modules):
        escaped = re.sub(r"[A-Z]", lambda m: "!" + m[0].lower(), name)
        directory = cache / f"{escaped}@{version}"
        notices = [p for p in directory.iterdir() if p.is_file() and re.match(r"^(LICENSE|LICENCE|COPYING|NOTICE|COPYRIGHT)([._-].*)?$", p.name, re.I)]
        if not notices:
            raise ValueError(f"Missing original license notice: {name}@{version}")
        sections.extend((f"{name}@{version}/{p.name}", p.read_text(encoding="utf-8", errors="replace")) for p in sorted(notices))
    # License files from pinned native sources, including nested WebRTC deps.
    # No network-dependent license lookup is needed during packaging.
    native_notices = []
    for base in native_root.iterdir():
        if not base.is_dir():
            continue
        for directory, dirs, files in os.walk(base):
            dirs[:] = [d for d in dirs if d not in {".git", "doc", "docs", "test", "tests", "example", "examples"}]
            for name in files:
                if re.match(r"^(LICENSE|LICENCE|COPYING|NOTICE|COPYRIGHT)([._-].*)?$", name, re.I) and not name.endswith((".html", ".rst")):
                    path = Path(directory) / name
                    native_notices.append((path.relative_to(native_root).as_posix(), path.read_text(encoding="utf-8", errors="replace")))
    for component in ("boost_", "openssl-", "libtorrent/"):
        if not any(name.startswith(component) for name, _ in native_notices):
            raise ValueError(f"Missing native license sources: {component}")
    sections.extend(sorted(native_notices))
    return "\n\n".join(f"{'=' * 72}\n{name}\n{'=' * 72}\n{text}" for name, text in sections)


def validate_guard(helper, metadata, root, commit):
    if (metadata.get("schema_version") != 1 or metadata.get("source_commit") != commit
            or metadata.get("name") != helper.name or metadata.get("executable_sha256") != digest(helper)
            or metadata.get("source_sha256") != digest(root / "build/windows-interface-guard.cpp")):
        raise ValueError("Windows interface guard source/binary identity mismatch")
    compiler = metadata.get('compiler', {})
    archives = metadata.get('runtime_archives', [])
    expected = {'libstdc++.a','libgcc.a','libgcc_eh.a','libmingw32.a','libmingwex.a'}
    # Debian MinGW reports e.g. "13-win32" from -dumpfullversion. Retain its
    # thread-model suffix in provenance rather than rejecting or truncating it.
    if (compiler.get('target') != 'x86_64-w64-mingw32'
        or not re.fullmatch(r'[0-9]+(?:\.[0-9]+)*(?:-(?:win32|posix))?',compiler.get('version',''))
        or not isinstance(archives,list) or len(archives)!=len(expected)
        or any(not isinstance(entry,dict) or not re.fullmatch(r'[a-f0-9]{64}',entry.get('sha256','')) for entry in archives)
        or {entry.get('name') for entry in archives} != expected):
        raise ValueError('Incomplete Windows interface guard runtime inventory')


def selected_platforms(scope):
    if scope == 'all':
        return PLATFORMS
    if scope == 'non-macos':
        return tuple(p for p in PLATFORMS if not p.startswith('darwin-'))
    raise ValueError('Unknown platform scope')


def package(artifact_dir, output, tag, commit, native_root, platform_scope='all', packaging_commit=None, availability_reason=None, recovery_provenance=False):
    channel = classify(tag)
    platforms = selected_platforms(platform_scope)
    if packaging_commit is not None and not re.fullmatch(r'[a-f0-9]{40}', packaging_commit):
        raise ValueError('Expected full packaging workflow commit')
    if not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise ValueError("Expected full build commit")
    output.mkdir(parents=True, exist_ok=False)
    root = Path(__file__).resolve().parent.parent
    binaries = []
    files = {}
    for platform in platforms:
        names = [f"TorrServer-LT-{platform}" + (".exe" if platform.startswith("windows") else "")]
        if platform in GST:
            names.append(f"TorrServer-LT-{platform}-gst" + (".exe" if platform.startswith("windows") else ""))
        for name in names:
            binary = find_binary(artifact_dir, name)
            info = subprocess.check_output(["go", "version", "-m", str(binary)], text=True)
            if not binary_identity_matches(info, tag, commit):
                raise ValueError(f"Binary identity mismatch: {name}")
            binaries.append(binary)
            files[name] = {"sha256": digest(binary), "size": binary.stat().st_size}
            (output / name).write_bytes(binary.read_bytes())
    helper = find_binary(artifact_dir, "FlowNetworkGuard-windows-amd64.exe")
    helper_metadata = json.loads(find_binary(artifact_dir, "FlowNetworkGuard-build.json").read_text(encoding="utf-8"))
    validate_guard(helper, helper_metadata, root, commit)
    (output / helper.name).write_bytes(helper.read_bytes())
    files[helper.name] = {"sha256": digest(helper), "size": helper.stat().st_size, "optional": True}
    base_url = f"https://github.com/{REPOSITORY}/releases/download/{tag}/"
    provenance = {"schema_version": 1, "repository": REPOSITORY, "source_commit": commit,
                  "version": tag, "channel": channel, "binaries": files,
                  "source_url": f"https://github.com/{REPOSITORY}/tree/{commit}"}
    provenance["native_build_pins"] = (root / "build/_common.sh").read_text(encoding="utf-8")
    provenance["windows_interface_guard"] = helper_metadata
    availability = {"included": list(platforms), "pending": [p for p in PLATFORMS if p not in platforms]}
    if availability['pending']:
        availability['reason'] = availability_reason or 'GitHub hosted macOS ARM runner capacity; no macOS build steps executed. Assets are not included or claimed verified.'
    provenance['platform_availability'] = availability
    if packaging_commit is not None:
        provenance['packaging_workflow_commit'] = packaging_commit
    if recovery_provenance:
        if not packaging_commit: raise ValueError('Recovery provenance requires packaging identity')
        provenance['provenance'] = dict(workflow='release-recovery.yml',source_commit=packaging_commit,source_ref='refs/heads/master')
    provenance["native_cache_extension"] = {"version": 2, "declarations_sha256": digest(root / "build/patch_libtorrent_header.py"), "implementation_sha256": digest(root / "server/lt/lt_shim.cpp")}
    runtime_notices = {platform: find_binary(artifact_dir, f"RUNTIME_NOTICES-{platform}.txt") for platform in ("windows-amd64", "android-arm64", "android-armv7")}
    provenance["toolchain_runtime_notices"] = {platform: {"sha256": digest(path), "size": path.stat().st_size} for platform, path in runtime_notices.items()}
    (output / "BUILDINFO.json").write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")
    notices = module_notices(binaries, native_root)
    for platform, path in runtime_notices.items():
        text = path.read_text(encoding="utf-8")
        if not text.strip():
            raise ValueError(f"Empty original toolchain runtime notice: {platform}")
        notices += f"\n\n{'=' * 72}\nStatic toolchain runtime: {platform}\n{'=' * 72}\n{text}"
    (output / "NATIVE_AND_GO_NOTICES.txt").write_text(notices, encoding="utf-8")
    for name in ("LICENSE", "DISTRIBUTION.md"):
        (output / name).write_bytes((root / name).read_bytes())
    (output / "WINDOWS_INTERFACE_GUARD.md").write_bytes((root / "WINDOWS_INTERFACE_GUARD.md").read_bytes())
    (output / "THIRD_PARTY_NOTICES.txt").write_bytes((root / "server/web/pages/template/pages/THIRD_PARTY_NOTICES.txt").read_bytes())
    build_epoch = int(subprocess.check_output(["git", "show", "-s", "--format=%ct", commit], cwd=root, text=True).strip())
    timestamp = datetime.datetime.fromtimestamp(build_epoch, datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
    (output / "SBOM.cdx.json").write_text(json.dumps(generate_sbom(root, binaries, tag, commit, timestamp, native_root, helper_metadata), indent=2)+'\n', encoding='utf-8')
    (output / "FlowTray.ps1").write_bytes((root / "tray/FlowTray.ps1").read_bytes())
    for name in ("Install-Flow.ps1", "Update-Flow.ps1", "FlowRelease.ps1"):
        (output / name).write_bytes((root / "distribution" / name).read_bytes())
    documents = ("LICENSE", "DISTRIBUTION.md", "BUILDINFO.json", "NATIVE_AND_GO_NOTICES.txt", "THIRD_PARTY_NOTICES.txt", "SBOM.cdx.json")
    packages = {}
    for platform in platforms:
        name = f"TorrServer-Flow-{platform}-{tag}.zip"
        with zipfile.ZipFile(output / name, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            def add(path, executable=False):
                entry = zipfile.ZipInfo(path.name, (1980, 1, 1, 0, 0, 0))
                entry.compress_type = zipfile.ZIP_DEFLATED
                entry.create_system = 3
                entry.external_attr = ((0o100755 if executable else 0o100644) << 16)
                archive.writestr(entry, path.read_bytes(), compresslevel=9)
            contents = [(output / doc, False) for doc in documents]
            for binary in binaries:
                if binary.name.startswith(f"TorrServer-LT-{platform}"):
                    contents.append((binary, True))
            if platform.startswith("windows"):
                contents.extend([(output / helper.name, True), (output / "WINDOWS_INTERFACE_GUARD.md", False)])
                for script in ("FlowTray.ps1", "Install-Flow.ps1", "Update-Flow.ps1", "FlowRelease.ps1"):
                    contents.append((output / script, False))
            for path, executable in sorted(contents, key=lambda item: item[0].name):
                add(path, executable)
        packages[platform] = {"name": name, "url": base_url + name, "sha256": digest(output / name), "size": (output / name).stat().st_size}
    build_epoch = int(subprocess.check_output(["git", "show", "-s", "--format=%ct", commit], cwd=root, text=True).strip())
    manifest = {"Name": "TorrServer-Flow", "Version": tag, "BuildDate": datetime.datetime.fromtimestamp(build_epoch, datetime.timezone.utc).isoformat(),
                "schema_version": 1, "repository": REPOSITORY, "channel": channel, "commit": commit,
                "Links": {p + (".exe" if p.startswith("windows") else ""): base_url + "TorrServer-LT-" + p + (".exe" if p.startswith("windows") else "") for p in platforms},
                "files": {n: dict(v, url=base_url+n) for n,v in files.items()}, "packages": packages}
    manifest['platform_availability'] = availability
    if packaging_commit is not None:
        manifest['packaging_workflow_commit'] = packaging_commit
    if recovery_provenance:
        manifest['provenance'] = provenance['provenance']
    (output / "release.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    (output / "SHA256SUMS").write_text("".join(f"{digest(p)}  {p.name}\n" for p in sorted(output.iterdir()) if p.is_file()), encoding="utf-8")
    print(json.dumps({"channel": channel, "binaries": len(binaries), "packages": len(packages)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag", required=True)
    parser.add_argument("--classify", action="store_true")
    parser.add_argument("--artifacts", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--commit")
    parser.add_argument("--native-sources", type=Path)
    parser.add_argument('--platform-scope', choices=('all', 'non-macos'), default='all')
    parser.add_argument('--packaging-commit')
    parser.add_argument('--availability-reason')
    parser.add_argument('--recovery-provenance',action='store_true')
    args = parser.parse_args()
    if args.classify:
        print(classify(args.tag))
    else:
        if not all((args.artifacts, args.output, args.commit, args.native_sources)):
            parser.error("packaging requires --artifacts --output --commit --native-sources")
        package(args.artifacts, args.output, args.tag, args.commit, args.native_sources, args.platform_scope, args.packaging_commit, args.availability_reason, args.recovery_provenance)
