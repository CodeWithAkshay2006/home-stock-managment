import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

BACKEND_DIR = Path(__file__).resolve().parent
WORKSPACE_ROOT = BACKEND_DIR.parent.parent
BUNDLED_WHISPER_DIR = BACKEND_DIR / "whisper"
WHISPER_REPO_PATH = WORKSPACE_ROOT / "whisper"

if BUNDLED_WHISPER_DIR.exists():
    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))
elif WHISPER_REPO_PATH.exists() and str(WHISPER_REPO_PATH) not in sys.path:
    sys.path.insert(0, str(WHISPER_REPO_PATH))

_MODEL_CACHE: Dict[str, Any] = {}
_FASTER_CACHE: Dict[str, Any] = {}

INDIAN_WHISPER_PROMPT = (
    "Indian kitchen household inventory in English, Hindi, and Hinglish: "
    "Amul doodh, paneer, dahi, desi ghee, atta, basmati chawal, toor dal, "
    "aloo, pyaaz, tamatar, sarson tel, haldi, namak, jeera, mirch, besan, "
    "chai patti, cheeni, chini, poha, matar, dhaniya, fridge, freezer, ration almirah."
)


def _find_ffmpeg() -> Optional[str]:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg  # type: ignore

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).exists():
            return exe
    except Exception:
        pass
    return None


def get_whisper_status() -> Dict[str, Any]:
    repo_found = (BUNDLED_WHISPER_DIR / "__init__.py").exists() or (
        WHISPER_REPO_PATH / "whisper" / "__init__.py"
    ).exists()
    ffmpeg_path = _find_ffmpeg()

    torch_available = importlib.util.find_spec("torch") is not None
    faster_whisper_available = importlib.util.find_spec("faster_whisper") is not None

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

    groq_configured = bool(os.environ.get("GROQ_API_KEY", "").strip())
    openai_configured = bool(os.environ.get("OPENAI_API_KEY", "").strip())

    cache_dir = Path.home() / ".cache" / "whisper"
    cached_models = []
    if cache_dir.exists():
        cached_models = [p.stem for p in cache_dir.glob("*.pt")]

    if whisper_importable and torch_available and ffmpeg_path:
        active_mode = "whisper_local"
    elif faster_whisper_available:
        active_mode = "faster_whisper"
    elif groq_configured:
        active_mode = "groq_whisper_api"
    elif openai_configured:
        active_mode = "openai_whisper_api"
    else:
        active_mode = "hybrid_web_speech_fallback"

    return {
        "whisper_repo_found": repo_found,
        "whisper_importable": whisper_importable,
        "faster_whisper_available": faster_whisper_available,
        "torch_available": torch_available,
        "ffmpeg_available": ffmpeg_path is not None,
        "ffmpeg_path": ffmpeg_path,
        "groq_api_configured": groq_configured,
        "openai_api_configured": openai_configured,
        "server_transcribe_ready": active_mode
        in ("whisper_local", "faster_whisper", "groq_whisper_api", "openai_whisper_api"),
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


def _transcribe_cloud_api(
    audio_bytes: bytes,
    filename: str,
    provider: str,
    api_key: str,
    language: Optional[str],
) -> Dict[str, Any]:
    import requests  # type: ignore

    if provider == "groq":
        url = "https://api.groq.com/openai/v1/audio/transcriptions"
        model = "whisper-large-v3-turbo"
        engine_label = "groq-whisper-large-v3-turbo"
    else:
        url = "https://api.openai.com/v1/audio/transcriptions"
        model = "whisper-1"
        engine_label = "openai-whisper-1"

    data: Dict[str, Any] = {
        "model": model,
        "prompt": INDIAN_WHISPER_PROMPT,
        "response_format": "verbose_json",
    }
    if language and language != "auto":
        data["language"] = language

    resp = requests.post(
        url,
        headers={"Authorization": f"Bearer {api_key}"},
        files={"file": (filename, audio_bytes, "application/octet-stream")},
        data=data,
        timeout=30,
    )
    if not resp.ok:
        raise RuntimeError(f"Cloud Whisper API error ({resp.status_code}): {resp.text[:250]}")

    payload = resp.json()
    segments = [
        {
            "start": round(float(s.get("start", 0)), 2),
            "end": round(float(s.get("end", 0)), 2),
            "text": (s.get("text") or "").strip(),
        }
        for s in payload.get("segments", [])
    ]
    return {
        "transcript": (payload.get("text") or "").strip(),
        "language": payload.get("language") or (language or "auto"),
        "engine": engine_label,
        "segments": segments,
    }


def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    model_name: str = "tiny",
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
                "initial_prompt": INDIAN_WHISPER_PROMPT,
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

    if status["faster_whisper_available"]:
        from faster_whisper import WhisperModel  # type: ignore

        fw_model_name = "tiny" if model_name in ("base", "tiny") else model_name
        if fw_model_name not in _FASTER_CACHE:
            _FASTER_CACHE[fw_model_name] = WhisperModel(
                fw_model_name, device="cpu", compute_type="int8", cpu_threads=2
            )
        fw_model = _FASTER_CACHE[fw_model_name]

        with tempfile.TemporaryDirectory() as tmpdir:
            raw_path = Path(tmpdir) / f"input{suffix}"
            wav_path = Path(tmpdir) / "audio_16k.wav"
            raw_path.write_bytes(audio_bytes)

            target_path = raw_path
            if suffix.lower() != ".wav" and status["ffmpeg_path"]:
                _convert_to_wav_16k(raw_path, wav_path, status["ffmpeg_path"])
                target_path = wav_path

            lang_arg = None if (not language or language == "auto") else language
            segs_iter, info = fw_model.transcribe(
                str(target_path),
                language=lang_arg,
                initial_prompt=INDIAN_WHISPER_PROMPT,
                vad_filter=True,
            )
            segments = []
            texts = []
            for s in segs_iter:
                t = s.text.strip()
                if t:
                    texts.append(t)
                    segments.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": t})
            return {
                "transcript": " ".join(texts).strip(),
                "language": info.language or (language or "auto"),
                "engine": f"faster-whisper ({fw_model_name}-int8)",
                "segments": segments,
            }

    groq_key = os.environ.get("GROQ_API_KEY", "").strip()
    if groq_key:
        return _transcribe_cloud_api(audio_bytes, filename, "groq", groq_key, language)

    openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if openai_key:
        return _transcribe_cloud_api(audio_bytes, filename, "openai", openai_key, language)

    raise RuntimeError(
        "Server-side Whisper requires faster-whisper/torch or GROQ_API_KEY/OPENAI_API_KEY. "
        "Browser Whisper / Web Speech remain active."
    )
