"""Bounded access to administrator-mounted folders and verified immutable archives."""

import hashlib
import json
import os
import stat
import uuid
from pathlib import Path

MAX_FILE = 10 * 1024 * 1024
MAX_TOTAL = 100 * 1024 * 1024
MAX_FILES = 500


def roots_from_env():
    raw = json.loads(os.getenv("STATION_ROOTS") or "{}")
    if not isinstance(raw, dict):
        raise ValueError(  # noqa: TRY004 — configuration validation
            "STATION_ROOTS must be an object of mounted folder definitions."
        )
    return raw


def resolve_folder(roots, connection, write=False):
    config = roots.get(connection["root_id"])
    if not config:
        raise ValueError("This folder root is no longer mounted. Check local setup.")
    if write and not config.get("writable", False):
        raise ValueError("The destination root is read-only.")
    root = Path(config["path"]).absolute()
    relative = Path(connection.get("folder", ""))
    if relative.is_absolute() or ".." in relative.parts or "\\" in str(relative):
        raise ValueError("Use a relative folder inside the selected root.")
    path = root
    marker = root / ".station-root"
    if config.get("marker") and (
        marker.is_symlink()
        or not marker.is_file()
        or marker.read_text().strip() != config["marker"]
    ):
        raise ValueError(
            "Folder identity marker is missing or mismatched. Check the sync/NAS mount before running."
        )
    if root.is_symlink():
        raise ValueError("Symlink roots are not supported.")
    for part in relative.parts:
        path /= part
        if path.is_symlink():
            raise ValueError("Symlinks are not allowed in workspace paths.")
    path = path.resolve(strict=True)
    if not path.is_relative_to(root.resolve(strict=True)) or not path.is_dir():
        raise ValueError("Choose an existing directory inside the mounted root.")
    return path


def inventory(root):
    if not root.is_dir():
        raise ValueError(
            "Source folder is unavailable; no deletion conclusions were made."
        )
    result = []
    total = 0

    def on_error(error):
        raise ValueError(
            "A source folder is unreadable; the scan was stopped."
        ) from error

    for parent, dirs, files in os.walk(root, followlinks=False, onerror=on_error):
        for name in dirs + files:
            if (Path(parent) / name).is_symlink():
                raise ValueError(
                    "Source contains a symlink. Use a workspace without links."
                )
        for name in sorted(files):
            if name == ".station-root":
                continue
            path = Path(parent) / name
            size = path.stat().st_size
            if size > MAX_FILE:
                raise ValueError(f"{name}: exceeds the 10 MB per-file limit.")
            total += size
            if total > MAX_TOTAL or len(result) >= MAX_FILES:
                raise ValueError(
                    "Workspace exceeds 500 files or 100 MB per run. Narrow its folder."
                )
            result.append(path)
    return sorted(result)


def read_stable(path, root):
    relative = path.relative_to(root)
    cursor = root
    for part in relative.parts:
        cursor /= part
        if cursor.is_symlink():
            raise ValueError("A source path changed to a symlink; run stopped.")
    if not path.resolve(strict=True).is_relative_to(root.resolve(strict=True)):
        raise ValueError("Source escaped its workspace.")
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    with os.fdopen(fd, "rb") as handle:
        before = os.fstat(handle.fileno())
        if not stat.S_ISREG(before.st_mode):
            raise ValueError("Only regular files are supported.")
        data = handle.read(MAX_FILE + 1)
        after = os.fstat(handle.fileno())
    if len(data) > MAX_FILE or (before.st_size, before.st_mtime_ns) != (
        after.st_size,
        after.st_mtime_ns,
    ):
        raise ValueError(
            f"{path.name} changed during reading. Try again after sync completes."
        )
    return data


def digest(data):
    return hashlib.sha256(data).hexdigest()


def safe_subdir(root, *parts):
    path = root
    for part in parts:
        path /= part
        if path.is_symlink():
            raise ValueError("Destination contains a symlink; writing was stopped.")
        path.mkdir(exist_ok=True)
    return path


def atomic_write(path, data, replace=False):
    if path.is_symlink():
        raise ValueError("Destination file is a symlink.")
    if path.exists() and not replace:
        if digest(path.read_bytes()) != digest(data):
            raise ValueError("Destination already exists with different contents.")
        return
    tmp = path.with_name(".station-" + uuid.uuid4().hex + ".tmp")
    try:
        with tmp.open("xb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        if replace:
            os.replace(tmp, path)
        else:
            # Exclusive installation; never overwrite another report/version.
            try:
                os.link(tmp, path)
            except FileExistsError:
                if digest(path.read_bytes()) != digest(data):
                    raise ValueError("Destination changed while writing.")
        if digest(path.read_bytes()) != digest(data):
            raise ValueError("Destination verification failed.")
    finally:
        tmp.unlink(missing_ok=True)


def archive_folder(source, destination, agent_id, run_id):
    if (
        source == destination
        or destination.is_relative_to(source)
        or source.is_relative_to(destination)
    ):
        raise ValueError("Source and archive must be separate, non-nested folders.")
    paths = inventory(source)
    base = safe_subdir(destination, "Automation Station", agent_id)
    objects = safe_subdir(base, "objects")
    snapshots = safe_subdir(base, "snapshots")
    manifest = base / "manifest.json"
    if manifest.is_symlink():
        raise ValueError("Archive manifest cannot be a symlink.")
    previous = json.loads(manifest.read_text()) if manifest.exists() else {"files": {}}
    files = dict(previous["files"])
    current = set()
    copied = 0
    for path in paths:
        name = path.relative_to(source).as_posix()
        current.add(name)
        data = read_stable(path, source)
        sha = digest(data)
        object_path = objects / sha
        if not object_path.exists():
            copied += 1
        atomic_write(object_path, data)
        versions = files.get(name, {}).get("versions", [])
        if sha not in versions:
            versions.append(sha)
        files[name] = {
            "versions": versions,
            "latest": sha,
            "bytes": len(data),
            "present": True,
        }
    retained = []
    for name in files.keys() - current:
        # Verify preserved bytes still exist before reporting protection.
        for sha in files[name]["versions"]:
            if len(sha) != 64 or any(c not in "0123456789abcdef" for c in sha):
                raise ValueError("Archive manifest has an invalid object reference.")
            candidate = objects / sha
            if (
                candidate.is_symlink()
                or not candidate.is_file()
                or digest(candidate.read_bytes()) != sha
            ):
                raise ValueError(
                    "A retained archive version is missing or corrupted. Restore the archive before continuing."
                )
        files[name]["present"] = False
        retained.append(name)
    payload = json.dumps({"run_id": run_id, "files": files}, indent=2).encode()
    atomic_write(snapshots / f"{run_id}.json", payload)
    atomic_write(manifest, payload, replace=True)
    return {
        "scanned": len(paths),
        "copied": copied,
        "retained": retained,
        "versions": sum(len(item["versions"]) for item in files.values()),
        "manifest": f"Automation Station/{agent_id}/manifest.json",
        "note": "Sources are never deleted. Files removed before their first successful archive cannot be recovered. Offline/sync gaps can miss changes.",
    }
