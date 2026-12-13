export const MAX_VOICE_MANTRA_SECONDS = 30;
export const MAX_VOICE_MANTRA_BYTES = 1_600_000;

export interface VoiceMantraRecord {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  updatedAt: string;
}

/**
 * Picks the most reliable audio recording container across iOS Safari, macOS Safari,
 * Chrome, Android Chrome, and Firefox.
 */
export function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported probe
    }
  }
  return '';
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function formatVoiceClock(seconds: number): string {
  const safe = Math.max(0, Math.min(MAX_VOICE_MANTRA_SECONDS, Math.floor(seconds)));
  return `0:${safe < 10 ? `0${safe}` : safe}`;
}
