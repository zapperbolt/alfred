"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

export type VoiceState = "idle" | "recording" | "transcribing";

// Minimal typing for the browser speech API (webkit-prefixed on Safari/Chrome).
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => SpeechRecognitionLike) | null;
}

function pickMimeType(): { mime: string; ext: string } {
  const options = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/mp4", ext: "mp4" },
    { mime: "audio/webm", ext: "webm" },
  ];
  for (const o of options) if (MediaRecorder.isTypeSupported(o.mime)) return o;
  return { mime: "", ext: "webm" };
}

/**
 * Records speech and hands back text.
 * Server transcription when the backend has it; otherwise the browser's speech recognition.
 * A failed upload keeps the recording so it can be retried, so nothing said is lost.
 */
export function useVoice(serverTranscription: boolean, onText: (text: string) => void) {
  const [state, setState] = useState<VoiceState>("idle");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ blob: Blob; name: string } | null>(null);

  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const transcript = useRef("");
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const supported =
    typeof window !== "undefined" &&
    (serverTranscription ? typeof MediaRecorder !== "undefined" : speechRecognitionCtor() !== null);

  const upload = useCallback(async (blob: Blob, name: string) => {
    setState("transcribing");
    setError(null);
    try {
      const { text } = await api.transcribe(blob, name);
      setPending(null);
      if (text) onTextRef.current(text);
      else setError("I didn't catch anything. Try again?");
    } catch {
      setPending({ blob, name });
      setError("Transcription failed. Your recording is kept.");
    } finally {
      setState("idle");
    }
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (serverTranscription) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const { mime, ext } = pickMimeType();
        const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks: Blob[] = [];
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: rec.mimeType || mime });
          if (blob.size) void upload(blob, `capture.${ext}`);
          else setState("idle");
        };
        rec.start();
        recorder.current = rec;
        setState("recording");
      } catch {
        setError("Microphone access was blocked.");
      }
      return;
    }

    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      setError("Voice isn't supported in this browser. Type instead.");
      return;
    }
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = true;
    r.lang = navigator.language || "en-US";
    transcript.current = "";
    r.onresult = (e) => {
      let finalText = "";
      let interimText = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interimText += res[0].transcript;
      }
      transcript.current = finalText;
      setInterim((finalText + " " + interimText).trim());
    };
    r.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") setError("Voice recognition stopped.");
    };
    r.onend = () => {
      const text = transcript.current.trim() || "";
      setInterim("");
      setState("idle");
      recognition.current = null;
      if (text) onTextRef.current(text);
    };
    r.start();
    recognition.current = r;
    setState("recording");
  }, [serverTranscription, upload]);

  const interimRef = useRef("");
  useEffect(() => {
    interimRef.current = interim;
  }, [interim]);

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.stop();
      recorder.current = null;
    }
    if (recognition.current) {
      // Keep interim words if the engine never finalised them.
      if (!transcript.current.trim()) transcript.current = interimRef.current;
      recognition.current.stop();
    }
  }, []);

  const retryUpload = useCallback(() => {
    if (pending) void upload(pending.blob, pending.name);
  }, [pending, upload]);

  return { state, interim, error, supported, start, stop, canRetry: pending !== null, retryUpload };
}
