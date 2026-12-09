import React, { useEffect, useRef, useState } from 'react';
import type { ReaVoiceAnalysis, WhisperStatus } from '@home-stock/shared';
import { Mic, MicOff, Send, Sparkles, Volume2, Waves, X } from 'lucide-react';
import { api } from '../lib/api';
import { ReaProvenanceCard } from './ReaProvenanceCard';

interface Props {
  open: boolean;
  onClose: () => void;
  onActionSuccess: () => void;
  whisperStatus: WhisperStatus | null;
}

const SAMPLE_PROMPTS = [
  'Fridge mein 2 litre doodh add karo',
  '2 kilo chini add karo',
  '1 packet paneer use kar liya',
  'Chai patti khatam ho gayi shopping list mein daal do',
  'फ्रिज में 2 लीटर दूध डाल दो',
  'Jhadu pocha saaf kar diya chore done',
  'Kya kya expire hone wala hai?',
];

export const WhisperVoiceModal: React.FC<Props> = ({
  open,
  onClose,
  onActionSuccess,
  whisperStatus,
}) => {
  const [recording, setRecording] = useState(false);
  const [listeningSpeech, setListeningSpeech] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ReaVoiceAnalysis | null>(null);
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'hi-IN' | 'en-US'>('en-IN');
  const [captureMode, setCaptureMode] = useState<'server_whisper' | 'web_speech'>('server_whisper');
  const [bars, setBars] = useState<number[]>(Array(20).fill(12));

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const animRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<any>(null);
  const latestTranscriptRef = useRef<string>('');
  const submittedRef = useRef<boolean>(false);

  const hasWebSpeech =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  // Choose best available mode automatically when status loads
  useEffect(() => {
    if (whisperStatus?.server_transcribe_ready) {
      setCaptureMode('server_whisper');
    } else if (hasWebSpeech) {
      setCaptureMode('web_speech');
    } else {
      setCaptureMode('server_whisper');
    }
  }, [whisperStatus?.server_transcribe_ready, hasWebSpeech]);

  useEffect(() => {
    return () => {
      stopAllStreams();
    };
  }, []);

  const stopAllStreams = () => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
  };

  const runTextCommand = async (
    text: string,
    source: 'whisper_local' | 'web_speech' | 'text_command' = 'text_command',
    force = false
  ) => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.executeVoiceCommand(text, source, force);
      setAnalysis(res);
      if (res.executed) {
        onActionSuccess();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to process command');
    } finally {
      setBusy(false);
    }
  };

  const startServerWhisperRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Microphone recording requires HTTPS or localhost. Type your command below.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const src = audioCtx.createMediaStreamSource(stream);
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const next = Array.from({ length: 20 }, (_, i) => Math.max(10, Math.min(100, (data[i] || 0) / 2.2)));
        setBars(next);
        animRef.current = requestAnimationFrame(tick);
      };
      tick();

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stopAllStreams();
        setBars(Array(20).fill(12));
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (blob.size < 200) {
          setError('No audio captured. Hold/speak for at least 1 second.');
          return;
        }
        setBusy(true);
        try {
          const whisperLang = speechLang === 'hi-IN' ? 'hi' : speechLang === 'en-US' ? 'en' : 'auto';
          const res = await api.transcribeAudio(blob, 'tiny', whisperLang);
          setTranscript(res.transcript);
          if (!res.transcript.trim()) {
            setError('Whisper heard silence. Please speak closer to the mic or type below.');
            return;
          }
          const exec = await api.executeVoiceCommand(res.transcript, 'whisper_local');
          setAnalysis(exec);
          if (exec.executed) onActionSuccess();
        } catch (err: any) {
          setError(err.message || 'Whisper transcription failed');
        } finally {
          setBusy(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err: any) {
      setError(err.message || 'Microphone permission denied');
    }
  };

  const startWebSpeech = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Browser SpeechRecognition is unavailable here. Switched to Server Whisper mode.');
      setCaptureMode('server_whisper');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = speechLang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    recognitionRef.current = rec;
    latestTranscriptRef.current = '';
    submittedRef.current = false;
    setListeningSpeech(true);

    const pulseTimer = window.setInterval(() => {
      setBars(Array.from({ length: 20 }, () => 18 + Math.random() * 68));
    }, 110);

    const finishSpeech = (finalText: string) => {
      window.clearInterval(pulseTimer);
      setListeningSpeech(false);
      setBars(Array(20).fill(12));
      if (finalText.trim() && !submittedRef.current) {
        submittedRef.current = true;
        runTextCommand(finalText.trim(), 'web_speech');
      }
    };

    rec.onresult = (event: any) => {
      const results = Array.from(event.results || []) as any[];
      const text = results.map((r) => r[0]?.transcript || '').join(' ').trim();
      latestTranscriptRef.current = text;
      setTranscript(text);

      const lastResult = results[results.length - 1];
      if (lastResult?.isFinal) {
        finishSpeech(text);
      }
    };

    rec.onerror = (e: any) => {
      window.clearInterval(pulseTimer);
      setListeningSpeech(false);
      setBars(Array(20).fill(12));
      if (e.error === 'not-allowed') {
        setError('Microphone permission blocked. Allow mic access in browser settings.');
      } else if (e.error === 'network') {
        setError('Browser speech service unreachable. Switch to "Whisper Audio" mode or type below.');
      } else {
        setError(`Speech error (${e.error}). Try speaking again or switch to Whisper Audio mode.`);
      }
    };

    rec.onend = () => {
      finishSpeech(latestTranscriptRef.current);
    };

    try {
      rec.start();
    } catch (err: any) {
      window.clearInterval(pulseTimer);
      setListeningSpeech(false);
      setError(err.message || 'Could not start speech recognition');
    }
  };

  const handleToggleMic = async () => {
    if (recording || listeningSpeech) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (listeningSpeech && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setRecording(false);
      setListeningSpeech(false);
      setBars(Array(20).fill(12));
      return;
    }

    setError(null);
    if (captureMode === 'server_whisper') {
      await startServerWhisperRecording();
    } else {
      startWebSpeech();
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-3xl border border-white/15 bg-[#0d1411] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Waves className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Whisper Voice & REA Command Studio</h2>
              <p className="text-xs text-zinc-400">
                Engine:{' '}
                <span className="font-mono-num text-emerald-300">
                  {whisperStatus?.active_mode === 'whisper_local'
                    ? 'OpenAI Whisper (Local PyTorch)'
                    : whisperStatus?.active_mode === 'faster_whisper'
                      ? 'Whisper (faster-whisper int8)'
                      : whisperStatus?.active_mode === 'groq_whisper_api'
                        ? 'Groq Whisper Large-v3-Turbo'
                        : whisperStatus?.active_mode === 'openai_whisper_api'
                          ? 'OpenAI Whisper-1'
                          : 'Browser Live Speech + REA Hinglish'}
                </span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[80vh] space-y-5 overflow-y-auto p-6">
          {/* Capture Mode + Language Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5 rounded-xl bg-black/40 p-1">
              <button
                type="button"
                onClick={() => setCaptureMode('server_whisper')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  captureMode === 'server_whisper'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Whisper Audio
              </button>
              <button
                type="button"
                onClick={() => setCaptureMode('web_speech')}
                disabled={!hasWebSpeech}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-35 ${
                  captureMode === 'web_speech'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Live Speech
              </button>
            </div>

            <div className="flex gap-1.5 rounded-xl bg-black/40 p-1">
              {(
                [
                  ['en-IN', 'Hinglish / Indian EN'],
                  ['hi-IN', 'हिन्दी (Hindi)'],
                  ['en-US', 'English'],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSpeechLang(code)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    speechLang === code
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Mic & Waveform */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-b from-emerald-950/30 to-black/30 p-6">
            <div className="mb-5 flex h-16 items-end gap-1.5">
              {bars.map((h, i) => (
                <div
                  key={i}
                  className={`w-1.5 rounded-full transition-all duration-100 ${
                    recording || listeningSpeech ? 'bg-emerald-400' : 'bg-white/15'
                  }`}
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>

            <button
              onClick={handleToggleMic}
              className={`relative flex h-16 w-16 items-center justify-center rounded-full transition ${
                recording || listeningSpeech
                  ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                  : 'bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400'
              }`}
            >
              {(recording || listeningSpeech) && (
                <span className="animate-pulse-ring absolute inset-0 rounded-full border-2 border-rose-400" />
              )}
              {recording || listeningSpeech ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
            </button>
            <p className="mt-3 text-xs font-medium text-zinc-300">
              {recording
                ? 'Recording audio for Whisper... Tap again to transcribe & run'
                : listeningSpeech
                  ? 'Listening live... Speak clearly, then pause or tap Stop'
                  : captureMode === 'server_whisper'
                    ? 'Tap mic to record audio for Whisper (or type command below)'
                    : 'Tap mic for instant speech recognition (or type command below)'}
            </p>
          </div>

          {/* Text Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runTextCommand(transcript, 'text_command');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder='e.g. "Fridge mein 2 litre doodh add karo" or "2 kilo chini add karo"'
              className="flex-1 rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={busy || !transcript.trim()}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
              {busy ? 'Running...' : 'Run'}
            </button>
          </form>

          {/* Sample Voice Prompts */}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              Instant Voice Presets
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setTranscript(p);
                    runTextCommand(p, 'text_command');
                  }}
                  className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200"
                >
                  "{p}"
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* REA Provenance Result */}
          {analysis && (
            <ReaProvenanceCard
              analysis={analysis}
              onConfirmExecute={(a) => runTextCommand(a.observation.raw_transcript, 'text_command', true)}
              onUndo={async (a) => {
                if (a.transaction_id) {
                  await api.undoStockTransaction(a.transaction_id);
                  onActionSuccess();
                  setAnalysis({ ...a, executed: false });
                }
              }}
            />
          )}

          {/* Whisper Readiness Note */}
          {whisperStatus && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-2.5 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                Whisper package:{' '}
                <strong className="text-emerald-300">
                  {whisperStatus.whisper_repo_found ? 'Bundled' : 'Standby'}
                </strong>
              </span>
              <span>
                FFmpeg: <strong className="text-zinc-200">{whisperStatus.ffmpeg_available ? 'Ready' : 'No'}</strong> ·
                Server Whisper:{' '}
                <strong className={whisperStatus.server_transcribe_ready ? 'text-emerald-300' : 'text-amber-300'}>
                  {whisperStatus.server_transcribe_ready ? whisperStatus.active_mode : 'Web Speech Fallback'}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
