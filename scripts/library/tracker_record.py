"""One record per work in the books register (ARCHITECTURE L.53.5, L.53.6).

The PD Work Studio (tools/pd-ingestor/lib.mjs, withTrackerRecord) writes the same
files with the same lock. The pipeline changes only the "pipeline" part.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import socket
import time

LOCK_STALE_SECONDS = 30
LOCK_WAIT_SECONDS = 5
CLAIM_STALE_SECONDS = 30 * 60
BEAT_SECONDS = 30
OUTCOMES = ("built", "embedded", "budget-reached", "no-verified-source", "held", "failed")


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _age_seconds(stamp: str) -> float:
    then = datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - then).total_seconds()


def empty_record(catalogue_id: str) -> dict:
    return {
        "schemaVersion": 1, "catalogueId": catalogue_id, "revision": 0,
        "operator": {}, "sources": {}, "package": {},
        "pipeline": {"claim": None, "lastRun": None, "progress": None},
        "studio": {"working": None, "lastFetch": None, "lastStage": None, "run": None},
    }


def _acquire(lock: Path, catalogue_id: str) -> int:
    started = time.monotonic()
    while True:
        try:
            return os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            try:
                if time.time() - lock.stat().st_mtime > LOCK_STALE_SECONDS:
                    lock.unlink()
                    continue
            except FileNotFoundError:
                continue
        if time.monotonic() - started > LOCK_WAIT_SECONDS:
            raise RuntimeError(f"Record {catalogue_id} is busy; try again")
        time.sleep(0.05)


def with_record(tracker_dir, catalogue_id: str, mutate, tool: str):
    """Change one record under its lock. mutate returning False writes nothing."""
    if not re.fullmatch(r"C\d{3,}", catalogue_id):
        raise ValueError(f"Unknown work {catalogue_id}")
    directory = Path(tracker_dir)
    directory.mkdir(parents=True, exist_ok=True)
    lock = directory / f"{catalogue_id}.lock"
    path = directory / f"{catalogue_id}.json"
    fd = _acquire(lock, catalogue_id)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"tool": tool, "host": socket.gethostname(), "pid": os.getpid(), "at": now()}, handle)
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            record = empty_record(catalogue_id)
        result = mutate(record)
        if result is False:
            return result
        record["revision"] += 1
        tmp = directory / f"{catalogue_id}.json.tmp-{os.getpid()}"
        tmp.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(tmp, path)
        return result
    finally:
        lock.unlink(missing_ok=True)


def _is_running(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


class WorkClaim:
    """The pipeline's mark on a work: claimed, how far it is, and how it ended."""

    def __init__(self, tracker_dir, catalogue_id: str, phase: str, take_over: bool = False):
        self.tracker_dir = tracker_dir
        self.catalogue_id = catalogue_id
        self.phase = phase
        self.take_over = take_over
        self.host = socket.gethostname()
        self.pid = os.getpid()
        self.since = now()
        self._last_beat = time.monotonic()

    def _write(self, mutate):
        try:
            return with_record(self.tracker_dir, self.catalogue_id, mutate, "pipeline")
        except Exception as error:  # the tracker never fails the work itself (L.53.6)
            print(f"{self.catalogue_id} tracker not updated: {error}", flush=True)
            return None

    def _claim(self) -> dict:
        return {"phase": self.phase, "host": self.host, "pid": self.pid, "since": self.since, "beat": now()}

    def start(self) -> bool:
        holder = {}

        def mutate(record):
            claim = record["pipeline"]["claim"]
            # a claim left by a program that ended on this computer holds nobody up
            other = claim and (claim["host"] != self.host
                               or (claim["pid"] != self.pid and _is_running(claim["pid"])))
            if other and not self.take_over and _age_seconds(claim["beat"]) < CLAIM_STALE_SECONDS:
                holder.update(claim)
                return False
            record["pipeline"]["claim"] = self._claim()
            record["pipeline"]["progress"] = None
            return True

        self._write(mutate)
        if holder:
            print(f"{self.catalogue_id} is being worked on by {holder['host']} "
                  f"({holder['phase']}, since {holder['since']}); skipped", flush=True)
            return False
        return True

    def _taken_over(self, record) -> bool:
        """True when another run holds the claim now: its mark is not ours to change."""
        claim = record["pipeline"]["claim"]
        return bool(claim) and (claim["host"], claim["pid"], claim["since"]) != (self.host, self.pid, self.since)

    def beat(self, done: int | None = None, total: int | None = None, force: bool = False) -> None:
        if not force and time.monotonic() - self._last_beat < BEAT_SECONDS:
            return
        self._last_beat = time.monotonic()

        def mutate(record):
            if self._taken_over(record):
                return False
            record["pipeline"]["claim"] = self._claim()
            if done is not None:
                record["pipeline"]["progress"] = {"done": done, "total": total, "at": now()}
            return True

        self._write(mutate)

    def release(self) -> None:
        """Give the work up without a result: stopped from outside, or nothing to do."""

        def mutate(record):
            if not record["pipeline"]["claim"] or self._taken_over(record):
                return False
            record["pipeline"]["claim"] = None
            record["pipeline"]["progress"] = None
            return True

        self._write(mutate)

    def finish(self, outcome: str, counts=None, sqlite_sha256=None, error=None) -> None:
        if outcome not in OUTCOMES:
            raise ValueError(f"Unknown outcome {outcome}")

        def mutate(record):
            if self._taken_over(record):
                return False
            record["pipeline"]["claim"] = None
            record["pipeline"]["progress"] = None
            record["pipeline"]["lastRun"] = {
                "phase": self.phase, "host": self.host, "startedAt": self.since, "finishedAt": now(),
                "outcome": outcome, "counts": counts, "sqliteSha256": sqlite_sha256, "error": error,
            }
            return True

        self._write(mutate)
