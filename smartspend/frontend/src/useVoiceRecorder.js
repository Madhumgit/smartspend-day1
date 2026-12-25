import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SECONDS = 20;

/**
 * Record a short voice clip with the browser microphone.
 * The clip is handed to onClip(blob); transcription/speech happens on the server via Sarvam.
 */
export default function useVoiceRecorder(onClip) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const discardRef = useRef(false);
  const onClipRef = useRef(onClip);
  onClipRef.current = onClip;

  const release = useCallback(() => {
    window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
    setRecording(false);
    setSeconds(0);
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === "undefined") {
      throw new Error("Voice recording is not supported in this browser. Use Chrome or Edge.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    const mimeType = preferred.find((type) => window.MediaRecorder.isTypeSupported?.(type));
    const recorder = new window.MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    discardRef.current = false;
    chunksRef.current = [];
    streamRef.current = stream;
    recorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      release();
    };
    recorder.onstop = () => {
      const chunks = chunksRef.current;
      const type = recorder.mimeType || mimeType || "audio/webm";
      const discarded = discardRef.current;
      release();
      if (discarded) return;
      const blob = new Blob(chunks, { type });
      if (blob.size > 0) onClipRef.current?.(blob);
    };

    recorder.start();
    setRecording(true);
    setSeconds(0);
    const startedAt = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS && recorder.state !== "inactive") recorder.stop();
    }, 250);
  }, [release]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const cancel = useCallback(() => {
    discardRef.current = true;
    stop();
  }, [stop]);

  useEffect(() => () => {
    discardRef.current = true;
    window.clearInterval(timerRef.current);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return { recording, seconds, start, stop, cancel };
}
