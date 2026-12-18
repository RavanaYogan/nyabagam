import { describe, expect, it } from 'vitest';

import { audioTypeFor } from '@/server/ai/transcribe';

describe('audioTypeFor', () => {
  it('goes by the extension, whatever the browser claimed', () => {
    // What Windows reports for a phone recording, and what WhatsApp gives.
    expect(audioTypeFor('Voice 012.m4a', 'audio/x-m4a')).toBe('audio/mp4');
    expect(audioTypeFor('PTT-20261218-WA0003.opus', '')).toBe('audio/ogg');
    expect(audioTypeFor('NOTE.MP3', '')).toBe('audio/mp3');
    expect(audioTypeFor('memo.wav', '')).toBe('audio/wav');
  });

  it('falls back to the reported type when the name says nothing', () => {
    expect(audioTypeFor('recording', 'audio/mpeg')).toBe('audio/mp3');
    expect(audioTypeFor('recording', 'audio/x-wav')).toBe('audio/wav');
    expect(audioTypeFor('recording', 'audio/flac')).toBe('audio/flac');
  });

  it('refuses what the model cannot read', () => {
    expect(audioTypeFor('call.amr', 'audio/amr')).toBeNull();
    expect(audioTypeFor('photo.jpg', 'image/jpeg')).toBeNull();
    expect(audioTypeFor('notes.txt', '')).toBeNull();
  });
});
