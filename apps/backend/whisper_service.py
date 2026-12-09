import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

WORKSPACE_ROOT = Path(__file__).resolve().parents[2]
WHISPER_REPO_PATH = WORKSPACE_ROOT / "whisper"

if WHISPER_REPO_PATH.exists() and str(WHISPER_REPO_PATH) not in sys.path:
    sys.path.insert(0, str(WHISPER_REPO_PATH))

_MODEL_CACHE: Dict[str, Any] = {}


def _find_ffmpeg() -> Optional[str]:
    found = shutil.which("ffmpeg")
    if found:
        return found
    # Also check imageio-ffmpeg if installed
    try:
        import imageio_ffmpeg  # type: ignore

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).exists():
            return exe
    except Exception:
        pass
    return None


def get_whisper_status() -> Dict[str, Any]:
    repo_found = (WHISPER_REPO_PATH / "whisper" / "__init__.py").exists()
    ffmpeg_path = _find_ffmpeg()

    torch_available = False
    try:
        import torch  # noqa: F401

        torch_available = True
    except Exception:
        torch_available = False

    whisper_importable = False
    available_models: List[str] = [
        "tiny.en",
        "tiny",
        "base.en",
        "base",
        "small.en",
        "small",
        "medium.en",
        "medium",
        "large-v3-turbo",
        "turbo",
    ]
    if torch_available:
        try:
            import whisper  # type: ignore

            whisper_importable = True
            available_models = whisper.available_models()
        except Exception:
            whisper_importable = False

    cache_dir = Path.home() / ".cache" / "whisper"
    cached_models = []
    if cache_dir.exists():
        cached_models = [p.stem for p in cache_dir.glob("*.pt")]

    active_mode = "whisper_local" if (whisper_importable and torch_available and ffmpeg_path) else "hybrid_web_speech_fallback"

    return {
        "whisper_repo_found": repo_found,
        "whisper_importable": whisper_importable,
        "torch_available": torch_available,
        "ffmpeg_available": ffmpeg_path is not None,
        "ffmpeg_path": ffmpeg_path,
        "available_models": available_models,
        "cached_models": cached_models,
        "active_mode": active_mode,
    }


def _convert_to_wav_16k(input_path: Path, output_path: Path, ffmpeg_path: str) -> None:
    cmd = [
        ffmpeg_path,
        "-y",
        "-i",
        str(input_path),
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        str(output_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg audio conversion failed: {proc.stderr[-300:]}")


def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    model_name: str = "base",
    language: Optional[str] = None,
) -> Dict[str, Any]:
    status = get_whisper_status()
    if not audio_bytes:
        raise ValueError("Empty audio payload")

    suffix = Path(filename).suffix or ".webm"

    if status["whisper_importable"] and status["torch_available"]:
        import whisper  # type: ignore

        with tempfile.TemporaryDirectory() as tmpdir:
            raw_path = Path(tmpdir) / f"input{suffix}"
            wav_path = Path(tmpdir) / "audio_16k.wav"
            raw_path.write_bytes(audio_bytes)

            target_path = raw_path
            if suffix.lower() != ".wav" and status["ffmpeg_path"]:
                _convert_to_wav_16k(raw_path, wav_path, status["ffmpeg_path"])
                target_path = wav_path

            if model_name not in _MODEL_CACHE:
                _MODEL_CACHE[model_name] = whisper.load_model(model_name)
            model = _MODEL_CACHE[model_name]

            options: Dict[str, Any] = {
                "fp16": False,
                "initial_prompt": (
                    "Indian kitchen household inventory in English, Hindi, and Hinglish: "
                    "Amul doodh, paneer, dahi, desi ghee, atta, basmati chawal, toor dal, "
                    "aloo, pyaaz, tamatar, sarson tel, haldi, chai patti, cheeni, poha, matar, "
                    "fridge, freezer, ration almirah, masala dabba, kirana, DMart, shopping list."
                ),
            }
            if language and language != "auto":
                options["language"] = language
            result = model.transcribe(str(target_path), **options)

            segments = [
                {
                    "start": round(float(s.get("start", 0)), 2),
                    "end": round(float(s.get("end", 0)), 2),
                    "text": (s.get("text") or "").strip(),
                }
                for s in result.get("segments", [])
            ]
            return {
                "transcript": (result.get("text") or "").strip(),
                "language": result.get("language") or "en",
                "engine": f"openai-whisper ({model_name})",
                "segments": segments,
            }

    # If local torch is not installed, verify audio readability via ffmpeg if available and report clearly
    if status["ffmpeg_path"] and suffix.lower() != ".wav":
        with tempfile.TemporaryDirectory() as tmpdir:
            raw_path = Path(tmpdir) / f"input{suffix}"
            wav_path = Path(tmpdir) / "audio_16k.wav"
            raw_path.write_bytes(audio_bytes)
            _convert_to_wav_16k(raw_path, wav_path, status["ffmpeg_path"])

    raise RuntimeError(
        "Local OpenAI Whisper inference requires PyTorch (`pip install torch`). "
        "Whisper repository & ffmpeg are detected, and live browser Web Speech / text command mode is ready immediately."
    )
