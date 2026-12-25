#!/usr/bin/env python3
"""Offline Qwen3 embeddings for SanctissiMissa's per-book ingestion.

The document and future query vectors must use the *same* GGUF weights,
last-token pooling, plain input text, and first-512 + L2 normalization.
This module is a localhost client, not a paid API. CPU is the default.
"""
from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import math
import os
import platform
import shutil
import signal
import tarfile
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import build_opener, ProxyHandler, Request, urlopen
from urllib.parse import urlparse

MODEL_REPO = "Qwen/Qwen3-Embedding-0.6B-GGUF"
MODEL_REVISION = "370f27d7550e0def9b39c1f16d3fbaa13aa67728"
MODEL_FILENAME = "Qwen3-Embedding-0.6B-Q8_0.gguf"
MODEL_SHA256 = "06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439"
MODEL_BYTES = 639150592
MODEL_URL = f"https://huggingface.co/{MODEL_REPO}/resolve/{MODEL_REVISION}/{MODEL_FILENAME}"
LLAMA_CPU_TAG = "b13638"
LLAMA_CPU_ARCHIVE = f"llama-{LLAMA_CPU_TAG}-bin-ubuntu-x64.tar.gz"
LLAMA_CPU_ARCHIVE_SHA256 = "62c807f09f4450e346cbd288115e13950ff49f4ff8ad6bf86650ed4eb7aa09e4"
LLAMA_CPU_SERVER_SHA256 = "70ed81e32ded506c82d4a8681719333684382f4cc65d6d5c8a459663d8871357"
LLAMA_COMMIT = "cbe12fcef"
LLAMA_CPU_ARCHIVE_URL = f"https://github.com/ggml-org/llama.cpp/releases/download/{LLAMA_CPU_TAG}/{LLAMA_CPU_ARCHIVE}"
NATIVE_DIMENSIONS = 1024
DIMENSIONS = 512
MODEL_ALIAS = "sanctissimissa-qwen3-embedding-0.6b-q8_0"
DEFAULT_URL = "http://127.0.0.1:39119"
# Never route local book passages through configured HTTP proxies.
_OPENER = build_opener(ProxyHandler({}))


def identity() -> dict:
    return {
        "model_repo": MODEL_REPO,
        "model_revision": MODEL_REVISION,
        "model_file": MODEL_FILENAME,
        "model_sha256": MODEL_SHA256,
        "model_bytes": MODEL_BYTES,
        "quantization": "Q8_0",
        "alias": MODEL_ALIAS,
        "pooling": "last",
        "native_dimensions": NATIVE_DIMENSIONS,
        "dimensions": DIMENSIONS,
        "normalization": "prefix_512_then_l2",
        "input_format": "plain_text",
    }


def verify_model(path: str | Path) -> Path:
    """Pin both byte count and digest; never accept an unverified model tag."""
    p = Path(path).expanduser().resolve(strict=True)
    if not p.is_file() or p.stat().st_size != MODEL_BYTES:
        raise ValueError(f"Model byte size mismatch: {p}")
    with p.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    if digest != MODEL_SHA256:
        raise ValueError(f"Model SHA-256 mismatch: {p}")
    return p


def model_store_path(root: str | Path) -> Path:
    return Path(root) / "models" / "sha256" / MODEL_SHA256 / MODEL_FILENAME


def _hash(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


# What this process created and has not finished; nobody else's unfinished file is ever in here.
_UNFINISHED: list[Path] = []


def discard_unfinished() -> None:
    while _UNFINISHED:
        path = _UNFINISHED.pop()
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        else:
            path.unlink(missing_ok=True)


def _download(url: str, dest: Path, digest: str, size: int) -> Path:
    """Reuse only verified bytes, download to a sibling stage, never overwrite."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        if dest.stat().st_size != size or _hash(dest) != digest:
            raise ValueError(f"Existing download failed verification; retain for inspection: {dest}")
        return dest
    stage = dest.with_name(dest.name + ".part")
    if stage.exists():
        # Never discard a user's partial file or silently restart it.
        if stage.stat().st_size == size and _hash(stage) == digest:
            stage.rename(dest)
            return dest
        raise ValueError(f"Incomplete staged download retained: {stage}")
    request = Request(url, headers={"User-Agent": "SanctissiMissa-offline-embedding/1"})
    n = 0
    try:
        with urlopen(request, timeout=120) as inp, stage.open("xb") as out:
            _UNFINISHED.append(stage)
            while data := inp.read(1024 * 1024):
                n += len(data)
                if n > size:
                    raise ValueError("Download exceeded pinned content length")
                out.write(data)
    except Exception:
        print(f"Incomplete download retained: {stage}", file=sys.stderr)
        raise
    if n != size or _hash(stage) != digest:
        raise ValueError(f"Downloaded size/digest mismatch; retained: {stage}")
    stage.rename(dest)
    _UNFINISHED.remove(stage)
    return dest


def prepare(store_root: str | Path, runtime_dir: str | Path, *,
            model_only: bool = False) -> dict:
    """Install exact model into the common digest layout; optionally Linux CPU runtime."""
    store = Path(store_root).expanduser().resolve()
    model = model_store_path(store)
    _download(MODEL_URL, model, MODEL_SHA256, MODEL_BYTES)
    model = verify_model(model)
    d = model.parent
    (d / "meta.json").write_text(json.dumps({"bytes": MODEL_BYTES,
        "fileName": MODEL_FILENAME, "completeAt": int(time.time()*1000)}) + "\n")
    (d / ".complete").write_text("1")
    index = store / "models" / "hf" / (MODEL_REPO.replace("/", "__") + ".json")
    index.parent.mkdir(parents=True, exist_ok=True)
    data = json.loads(index.read_text()) if index.exists() else {"repo": MODEL_REPO, "files": {}}
    if data.get("repo") != MODEL_REPO or not isinstance(data.get("files"), dict):
        raise ValueError(f"Incompatible existing HF index: {index}")
    data["files"][MODEL_FILENAME] = {"sha256": MODEL_SHA256, "bytes": MODEL_BYTES}
    index_stage = index.with_suffix(".json.part")
    # Atomic publication preserves existing repo-file entries.
    index_stage.write_text(json.dumps(data, indent=2) + "\n")
    os.replace(index_stage, index)
    receipt = {"identity": identity(), "model_path": str(model)}
    if model_only:
        return receipt
    if platform.system() != "Linux" or platform.machine() not in ("x86_64", "AMD64"):
        raise ValueError("Bundled CPU runtime setup is Linux x86-64; use --model-only and an appropriate llama-server binary")
    runtime = Path(runtime_dir).expanduser().resolve()
    archive = _download(LLAMA_CPU_ARCHIVE_URL, runtime / LLAMA_CPU_ARCHIVE,
                        LLAMA_CPU_ARCHIVE_SHA256, 24_813_799)
    binary = runtime / f"llama-{LLAMA_CPU_TAG}" / "llama-server"
    if not binary.exists():
        if (runtime / f"llama-{LLAMA_CPU_TAG}").exists():
            raise ValueError("Incomplete runtime extraction retained; choose a fresh runtime directory")
        # Python 3.12 data filter rejects absolute/traversal links.
        binary.parent.mkdir()
        _UNFINISHED.append(binary.parent)
        with tarfile.open(archive, "r:gz") as tar:
            tar.extractall(runtime, filter="data")
        _UNFINISHED.remove(binary.parent)
    if _hash(binary) != LLAMA_CPU_SERVER_SHA256:
        raise ValueError(f"Verified CPU binary hash mismatch: {binary}")
    receipt.update(runtime_binary=str(binary), runtime_tag=LLAMA_CPU_TAG,
                   runtime_commit=LLAMA_COMMIT, runtime_archive_sha256=LLAMA_CPU_ARCHIVE_SHA256,
                   runtime_binary_sha256=LLAMA_CPU_SERVER_SHA256)
    return receipt


def _base_url(server: str) -> str:
    url = urlparse(server)
    if (url.scheme != "http" or url.username or url.password or url.query
        or url.fragment or url.path not in ("", "/") or not url.hostname):
        raise ValueError("Embedding server must be a plain HTTP loopback URL")
    try:
        is_loopback = ipaddress.ip_address(url.hostname).is_loopback
    except ValueError:
        is_loopback = url.hostname == "localhost"
    if not is_loopback:
        raise ValueError("Embedding server must be on loopback")
    return server.rstrip("/")


def _request(server: str, path: str, body: dict | None = None,
             timeout: float = 300) -> dict:
    destination = _base_url(server) + path
    request = Request(destination, data=None if body is None else
                      json.dumps(body, ensure_ascii=False).encode("utf-8"),
                      headers={"Content-Type": "application/json"})
    with _OPENER.open(request, timeout=timeout) as response:
        return json.load(response)


def normalize_prefix(vector: list[float]) -> list[float]:
    if len(vector) != NATIVE_DIMENSIONS:
        raise ValueError(f"Expected {NATIVE_DIMENSIONS} native dimensions, got {len(vector)}")
    if not all(isinstance(x, (int, float)) and math.isfinite(x) for x in vector):
        raise ValueError("Non-finite or non-numeric native vector")
    prefix = vector[:DIMENSIONS]
    norm = math.sqrt(math.fsum(float(x) ** 2 for x in prefix))
    if not norm or not math.isfinite(norm):
        raise ValueError("Zero or invalid Qwen3 vector norm")
    out = [float(x) / norm for x in prefix]
    if len(out) != DIMENSIONS or abs(math.fsum(x*x for x in out)-1.0) > 1e-8:
        raise ValueError("Normalized vector failed the 512-dimensional contract")
    return out


def embed_batch(texts: list[str], *, server: str = DEFAULT_URL,
                timeout: float = 300) -> tuple[list[list[float]], dict]:
    """One bounded batch, with strict server identity and complete result order."""
    if not isinstance(texts, list) or not texts or not all(
            isinstance(x, str) and bool(x.strip()) for x in texts):
        raise ValueError("Expected a non-empty list of nonblank strings")
    started = time.monotonic()
    response = _request(server, "/v1/embeddings", {
        "model": MODEL_ALIAS,
        "input": texts,
        "encoding_format": "float",
    }, timeout=timeout)
    if response.get("model") != MODEL_ALIAS:
        raise ValueError(f"Unexpected embedding server model: {response.get('model')!r}")
    rows = response.get("data")
    if not isinstance(rows, list) or len(rows) != len(texts):
        raise ValueError("Embedding server returned incorrect number of rows")
    rows = sorted(rows, key=lambda row: row["index"])
    if [row["index"] for row in rows] != list(range(len(texts))):
        raise ValueError("Embedding server returned missing or repeated indices")
    vectors = [normalize_prefix(row["embedding"]) for row in rows]
    metrics = {
        "elapsed_seconds": time.monotonic() - started,
        "vectors": len(vectors),
        "dimensions": DIMENSIONS,
        "usage": response.get("usage", {}),
        "token_fees_usd": 0,
    }
    return vectors, metrics


def embed_texts(texts: list[str], *, server: str = DEFAULT_URL,
                batch_size: int = 8, timeout: float = 300) -> list[list[float]]:
    if batch_size <= 0:
        raise ValueError("batch_size must be positive")
    result: list[list[float]] = []
    for start in range(0, len(texts), batch_size):
        result.extend(embed_batch(texts[start:start+batch_size], server=server,
                                  timeout=timeout)[0])
    return result


def serve(binary: str | Path, model: str | Path, *, host: str = "127.0.0.1",
          port: int = 39119, threads: int = 4, context: int = 4096,
          parallel: int = 1, gpu_layers: int = 0, receipt: Path | None = None) -> int:
    """Run a pinned, locally available llama-server. GPU use is opt-in only."""
    if host != "127.0.0.1":
        raise ValueError("Server must bind to 127.0.0.1")
    if threads < 1 or context < 512 or parallel < 1 or gpu_layers < 0:
        raise ValueError("Invalid server resource limits")
    binary_path = Path(binary).expanduser().resolve(strict=True)
    model_path = verify_model(model)
    args = [
        str(binary_path), "--model", str(model_path),
        "--alias", MODEL_ALIAS, "--embeddings", "--pooling", "last",
        "--embd-normalize", "2",
        "--host", host, "--port", str(port),
        "--ctx-size", str(context), "--parallel", str(parallel),
        "--batch-size", str(context), "--ubatch-size", str(context),
        "--threads", str(threads), "--threads-batch", str(threads),
        "--n-gpu-layers", str(gpu_layers),
    ]
    print(json.dumps({"identity": identity(), "runtime_binary": str(binary_path),
                      "gpu_layers": gpu_layers, "cpu_threads": threads,
                      "context": context, "parallel": parallel}),
          file=sys.stderr, flush=True)
    if receipt is None:
        return subprocess.call(args, env=os.environ.copy())
    # Write a measured startup receipt only after the newly launched process responds
    # with the exact alias and normalized dimensions. GPU layers are requested
    # configuration, not a claim that the device/runtime actually offloaded.
    server = f"http://{host}:{port}"
    receipt = receipt.expanduser().resolve()
    if receipt.exists():
        receipt.rename(receipt.with_name(receipt.name + f".previous-{time.time_ns()}"))
    process = subprocess.Popen(args, env=os.environ.copy())
    original_term = signal.getsignal(signal.SIGTERM)
    def forward_term(signum, frame):
        if process.poll() is None:
            process.terminate()
    signal.signal(signal.SIGTERM, forward_term)
    try:
        for _ in range(180):
            if process.poll() is not None:
                raise RuntimeError(f"Embedding server exited ({process.returncode})")
            try:
                if _request(server, "/health", timeout=2).get("status") == "ok":
                    break
            except (OSError, ValueError):
                pass
            time.sleep(1)
        else:
            raise RuntimeError("Embedding server did not become healthy")
        rows, smoke = embed_batch(["SanctissiMissa startup verification"], server=server)
        info = {"identity": identity(), "runtime_binary": str(binary_path),
                "runtime_binary_sha256": _hash(binary_path), "gpu_layers": gpu_layers,
                "gpu_layers_are_requested": True, "cpu_threads": threads,
                "context": context, "parallel": parallel, "server": server,
                "startup_smoke": smoke, "sample_dimensions": len(rows[0]),
                "sample_norm": math.sqrt(math.fsum(x*x for x in rows[0])),
                "verified_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        receipt.parent.mkdir(parents=True, exist_ok=True)
        dest = receipt.with_name(receipt.name + f".{os.getpid()}.writing")
        dest.write_text(json.dumps(info, indent=2) + "\n")
        os.replace(dest, receipt)
        return process.wait()
    finally:
        signal.signal(signal.SIGTERM, original_term)
        if process.poll() is None:
            process.terminate()
            process.wait()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="operation", required=True)
    sub.add_parser("identity", help="Print the pinned embedding contract")
    q = sub.add_parser("prepare", help="Download and verify pinned GGUF and Linux x64 CPU runtime")
    q.add_argument("--store-root", default=os.environ.get("SHARED_MODEL_ROOT", str(Path.home() / ".local/share/mba.robin")))
    q.add_argument("--runtime-dir", default=str(Path.home() / ".local/share/mba.robin/runtime/llama.cpp" / LLAMA_CPU_TAG))
    q.add_argument("--model-only", action="store_true", help="Prepare verified model only (for another compatible runtime)")
    q.add_argument("--discard-unfinished", action="store_true",
                   help="When stopped or failing, remove the unfinished files this run itself created")
    s = sub.add_parser("serve", help="Verify GGUF, then start llama-server")
    s.add_argument("--binary", default=os.environ.get("LLAMA_SERVER", "llama-server"))
    s.add_argument("--model", default=os.environ.get("QWEN3_EMBED_GGUF"))
    s.add_argument("--port", type=int, default=39119)
    s.add_argument("--threads", type=int, default=min(os.cpu_count() or 1, 4))
    s.add_argument("--context", type=int, default=4096)
    s.add_argument("--parallel", type=int, default=1)
    s.add_argument("--gpu-layers", type=int, default=0,
                   help="Default 0 is CPU-only; opt in if the binary supports GPU")
    s.add_argument("--receipt", type=Path, help="Write measured local runtime receipt after startup model smoke")
    e = sub.add_parser("embed", help="Read JSON lines (list of text strings or one text); return vectors + metrics per line")
    e.add_argument("--server", default=DEFAULT_URL)
    e.add_argument("--batch-size", type=int, default=8)
    e.add_argument("--timeout", type=float, default=300)
    opts = parser.parse_args()
    if opts.operation == "identity":
        print(json.dumps(identity(), indent=2))
        return 0
    if opts.operation == "prepare":
        if opts.discard_unfinished:
            signal.signal(signal.SIGTERM, lambda signum, frame: sys.exit(143))
        try:
            print(json.dumps(prepare(opts.store_root, opts.runtime_dir, model_only=opts.model_only), indent=2))
        finally:
            if opts.discard_unfinished:
                discard_unfinished()
        return 0
    if opts.operation == "serve":
        if not opts.model:
            parser.error("--model or QWEN3_EMBED_GGUF must identify the verified GGUF")
        binary = shutil.which(opts.binary) or opts.binary
        return serve(binary, opts.model, port=opts.port, threads=opts.threads,
                     context=opts.context, parallel=opts.parallel, gpu_layers=opts.gpu_layers, receipt=opts.receipt)
    if opts.batch_size <= 0:
        parser.error("--batch-size must be positive")
    for line in sys.stdin:
        data = json.loads(line)
        texts = [data] if isinstance(data, str) else data
        if not isinstance(texts, list) or not texts:
            raise ValueError("Each JSON line must be text or a nonempty text list")
        vectors, batches = [], []
        for start in range(0, len(texts), opts.batch_size):
            rows, metrics = embed_batch(texts[start:start+opts.batch_size],
                                        server=opts.server, timeout=opts.timeout)
            vectors.extend(rows)
            batches.append(metrics)
        print(json.dumps({"vectors": vectors, "batches": batches, "identity": identity()},
                         separators=(",", ":")), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
