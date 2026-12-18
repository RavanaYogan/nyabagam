'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Records from the microphone, for a voice note spoken straight into an entry.
 *
 * The browser's own recorder, in the smallest format it has - Opus in WebM on
 * Chromium, which is what the Windows app runs on - so an hour of talking is a
 * few tens of megabytes rather than hundreds. Nothing leaves the page until
 * Stop: the finished file is handed to `onDone`, and Cancel throws it away.
 *
 * The level meter is written straight to an element's style rather than
 * through state. It changes every frame, and re-rendering the editor sixty
 * times a second to move five bars would make typing beside it stutter.
 */

export type RecorderPhase = 'idle' | 'starting' | 'recording';

/** In order of preference; the first one the browser can make is used. */
const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

/** A forgotten recording stops itself, well inside what can be transcribed. */
const LIMIT_SECONDS = 60 * 60;

type Session = {
  recorder: MediaRecorder;
  stream: MediaStream;
  context: AudioContext;
  chunks: Blob[];
  started: number;
  frame: number;
  clock: number;
  cancelled: boolean;
};

function extensionFor(type: string): string {
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mp4')) return 'm4a';
  return 'webm';
}

function reasonFor(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access is blocked. Allow it in Windows Settings › Privacy & security › Microphone, then try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found.';
  if (name === 'NotReadableError') return 'The microphone is being used by another app.';
  return 'Could not start the microphone.';
}

export function useRecorder(onDone: (file: File) => void) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const session = useRef<Session | null>(null);
  /** The element whose `--level` follows the microphone, from 0 to 1. */
  const meter = useRef<HTMLElement | null>(null);

  // The latest callback, so a recording started before a re-render still
  // hands its file to the editor as it is now.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const release = useCallback(() => {
    const current = session.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    clearInterval(current.clock);
    for (const track of current.stream.getTracks()) track.stop();
    void current.context.close().catch(() => undefined);
    session.current = null;
    meter.current?.style.setProperty('--level', '0');
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    setError(null);

    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot record audio. Upload a recording instead.');
      return;
    }

    setPhase('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (reason) {
      setError(reasonFor(reason));
      setPhase('idle');
      return;
    }

    const type = TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48_000 } : undefined);

    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);

    const current: Session = {
      recorder,
      stream,
      context,
      chunks: [],
      started: Date.now(),
      frame: 0,
      clock: 0,
      cancelled: false,
    };
    session.current = current;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) current.chunks.push(event.data);
    };

    recorder.onstop = () => {
      const { chunks, cancelled } = current;
      const recorded = recorder.mimeType || type || 'audio/webm';
      release();
      setPhase('idle');
      setSeconds(0);
      if (cancelled || chunks.length === 0) return;

      const mime = recorded.split(';')[0];
      const file = new File([new Blob(chunks, { type: mime })], `recording.${extensionFor(recorded)}`, {
        type: mime,
      });
      done.current(file);
    };

    // Smoothed peak level, so the bars move with the voice instead of
    // flickering with every sample.
    let level = 0;
    const draw = () => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128));
      level = level * 0.75 + Math.min(1, (peak / 128) * 1.6) * 0.25;
      meter.current?.style.setProperty('--level', level.toFixed(3));
      current.frame = requestAnimationFrame(draw);
    };

    current.clock = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - current.started) / 1000);
      setSeconds(elapsed);
      if (elapsed >= LIMIT_SECONDS && recorder.state === 'recording') recorder.stop();
    }, 250);

    // A slice every second, so a long recording is not held as one growing
    // buffer inside the recorder.
    recorder.start(1000);
    current.frame = requestAnimationFrame(draw);
    setSeconds(0);
    setPhase('recording');
  }, [release]);

  const stop = useCallback(() => {
    const current = session.current;
    if (current && current.recorder.state !== 'inactive') current.recorder.stop();
  }, []);

  const cancel = useCallback(() => {
    const current = session.current;
    if (!current) return;
    current.cancelled = true;
    if (current.recorder.state !== 'inactive') current.recorder.stop();
    else release();
  }, [release]);

  // Leaving the page mid-recording lets go of the microphone and keeps
  // nothing: a half-said note is not saved behind your back.
  useEffect(
    () => () => {
      const current = session.current;
      if (!current) return;
      current.cancelled = true;
      if (current.recorder.state !== 'inactive') current.recorder.stop();
      release();
    },
    [release],
  );

  return { phase, seconds, error, meter, start, stop, cancel, clearError: () => setError(null) };
}

/** 75 → "1:15". */
export function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
