import 'server-only';

import { createPartFromBase64, createPartFromUri, type Part } from '@google/genai';

import { client, ExtractionError, isRetryable } from '@/server/ai/extract';
import { recordUsage } from '@/server/usage';

/**
 * Turning a voice recording into words for an entry.
 *
 * The recording is sent to the model, the words come back, and the recording
 * itself is not kept anywhere: what goes into the diary is the text, in the
 * entry, where it is summarised and searched like anything typed. A file the
 * app stored would be a second copy of your voice that the diary does not
 * need in order to remember what you said.
 */

/**
 * What the model is told.
 *
 * Verbatim and untranslated, because this becomes part of the entry and the
 * entry is yours: a transcript that tidied up, summarised or translated what
 * you said would be the model writing your diary, and summarising is a
 * separate step you choose afterwards.
 */
const INSTRUCTION = [
  'Transcribe this voice recording word for word.',
  'Write what was said in the language it was said in. Do not translate it.',
  'Do not summarise, explain, correct or add anything.',
  'No timestamps, no speaker labels, no notes about sounds or silence.',
  'Use normal sentences and paragraphs with punctuation.',
  'If nothing intelligible is said, reply with nothing at all.',
].join(' ');

/** The audio types the model reads, by file extension. */
const AUDIO_TYPES: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mp3',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  // Phone voice recorders save these: AAC audio in an MP4 box.
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  webm: 'audio/webm',
};

/**
 * The type to send for an uploaded file.
 *
 * The extension decides, not the browser's claim: Windows reports an `.m4a`
 * as `audio/x-m4a` and a WhatsApp `.opus` as nothing at all, and neither of
 * those is a name the model accepts.
 */
export function audioTypeFor(fileName: string, reported: string): string | null {
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  if (AUDIO_TYPES[extension]) return AUDIO_TYPES[extension];
  const type = reported.toLowerCase();
  if (type === 'audio/mpeg') return 'audio/mp3';
  if (type === 'audio/x-wav' || type === 'audio/wave') return 'audio/wav';
  if (Object.values(AUDIO_TYPES).includes(type)) return type;
  return null;
}

/**
 * Above this the recording goes through the Files API instead of inside the
 * request. A request has a size cap, and base64 makes the audio a third
 * bigger on the way in.
 */
const INLINE_LIMIT_BYTES = 14 * 1024 * 1024;

/** Longer than any voice note someone would keep in a diary, at ~1 MB a minute. */
export const MAX_AUDIO_BYTES = 200 * 1024 * 1024;

const ATTEMPTS = 3;
const BACKOFF_MS = [800, 2500];

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function transcribeAudio(audio: Buffer, mimeType: string): Promise<string> {
  const { ai, model: defaultModel } = client();
  const model = process.env.TRANSCRIPTION_MODEL?.trim() || defaultModel;

  if (audio.length === 0) throw new ExtractionError('The recording is empty.', false);
  if (audio.length > MAX_AUDIO_BYTES) {
    throw new ExtractionError('That recording is too long to transcribe in one go. Split it into parts under 200 MB.', false);
  }

  let uploadedName: string | null = null;
  let part: Part;

  if (audio.length <= INLINE_LIMIT_BYTES) {
    part = createPartFromBase64(audio.toString('base64'), mimeType);
  } else {
    const blob = new Blob([new Uint8Array(audio)], { type: mimeType });
    let file = await ai.files.upload({ file: blob, config: { mimeType } });
    uploadedName = file.name ?? null;

    // Audio is usually ready at once, but the API is allowed to make it wait.
    for (let waited = 0; file.state === 'PROCESSING' && waited < 60; waited += 1) {
      await pause(1000);
      file = await ai.files.get({ name: file.name! });
    }
    if (file.state === 'FAILED' || !file.uri) {
      throw new ExtractionError('The recording could not be read by the model.', false);
    }
    part = createPartFromUri(file.uri, file.mimeType ?? mimeType);
  }

  try {
    let lastError: ExtractionError | null = null;

    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [part, { text: INSTRUCTION }] }],
          config: { temperature: 0 },
        });
        recordUsage(
          response.usageMetadata?.promptTokenCount ?? 0,
          response.usageMetadata?.candidatesTokenCount ?? 0,
        );
        return (response.text ?? '').trim();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const retryable = isRetryable(error);
        lastError = new ExtractionError(message, retryable);
        if (!retryable || attempt === ATTEMPTS - 1) break;
        console.warn(`[ai] transcription attempt ${attempt + 1} failed, retrying: ${message.slice(0, 120)}`);
        await pause(BACKOFF_MS[attempt] ?? 2500);
      }
    }

    throw lastError ?? new ExtractionError('The recording could not be transcribed.', true);
  } finally {
    // Not left on Google's side for the 48 hours it would otherwise sit there.
    if (uploadedName) await ai.files.delete({ name: uploadedName }).catch(() => undefined);
  }
}
