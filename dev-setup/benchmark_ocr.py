"""Time local OCR of one known bitmap stream. No services, uploads or library writes."""

import argparse
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


def peak_memory_mib():
    if os.name == "nt":
        import win32api
        import win32process
        return win32process.GetProcessMemoryInfo(win32api.GetCurrentProcess())["PeakWorkingSetSize"] / 2**20
    import resource
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return peak / (2**20 if sys.platform == "darwin" else 1024)


class CountingFile(io.FileIO):
    bytes_read = 0

    def read(self, size=-1):
        block = super().read(size)
        self.bytes_read += len(block)
        return block


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("stream", type=int, help="Absolute ffprobe stream index")
    parser.add_argument("--language", default="eng", help="Tesseract language code")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--reuse", action="store_true", help="Reuse the SRT after the first pass")
    options = parser.parse_args()
    os.environ["NO_CLI"] = "true"
    os.environ.setdefault("BAZARR_VERSION", "benchmark")
    os.environ.setdefault("SZ_USER_AGENT", "bazarr-benchmark")
    sys.path[:0] = [str(ROOT), str(ROOT / "bazarr")]
    import bazarr.app.libs  # noqa: F401
    from subtitles.tools.bitmap import extract_bitmap, recognize_subtitles
    import pysubs2

    with tempfile.TemporaryDirectory() as folder:
        output = str(Path(folder) / "benchmark.srt")
        for run in range(options.runs):
            with CountingFile(options.video, "rb") as source:
                start = time.perf_counter()
                cpu = time.process_time()
                reused = False
                if options.reuse:
                    _, reused = extract_bitmap(source, options.stream, options.language, output, None, True)
                else:
                    recognize_subtitles(source, options.stream, options.language, output, None)
                cpu = time.process_time() - cpu
                elapsed = time.perf_counter() - start
                subs = pysubs2.load(output)
                print(json.dumps({
                    "run": run + 1, "reused": reused, "cues": len(subs), "wall_s": round(elapsed, 4),
                    "cpu_s": round(cpu, 3), "peak_process_MiB": round(peak_memory_mib(), 1),
                    "read_MiB": round(source.bytes_read / 2**20, 1),
                    "file_MiB": round(options.video.stat().st_size / 2**20, 1),
                    "first_ms": subs[0].start, "last_ms": subs[-1].end,
                }))


if __name__ == "__main__":
    main()
