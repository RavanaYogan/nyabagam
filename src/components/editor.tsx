'use client';

import { mdiAutoFix, mdiClose, mdiFountainPen, mdiMicrophone, mdiStop, mdiTrayArrowUp } from '@mdi/js';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { saveEntry, transcribeVoiceNote } from '@/app/actions';
import { formatDuration, useRecorder } from '@/components/use-recorder';
import { Icon } from '@/components/icon';
import { MarkedText } from '@/components/marked-text';
import { MentionMenu } from '@/components/mention-menu';
import { caretPosition, type CaretPosition } from '@/lib/caret';
import { countWords, formatLongDate, isFutureDate, toLocalDate } from '@/lib/date';
import { mentionAtCaret } from '@/lib/mentions';

import styles from './editor.module.css';

const AUTOSAVE_DELAY_MS = 1500;

type SaveState = 'clean' | 'pending' | 'saving' | 'saved' | 'error';

const SAVE_LABEL: Record<SaveState, string> = {
  clean: '',
  pending: 'unsaved',
  saving: 'saving',
  saved: 'saved',
  error: 'could not save',
};

/** At most this many names at once. A menu you scroll is a menu you read. */
const MATCH_LIMIT = 6;

export function Editor({
  initialUid = null,
  initialText = '',
  initialDate,
  people = [],
}: {
  initialUid?: string | null;
  initialText?: string;
  initialDate?: string;
  /** Everyone already in the diary, for the `@` picker. */
  people?: string[];
}) {
  const router = useRouter();
  const today = toLocalDate();

  const [text, setText] = useState(initialText);
  const [entryDate, setEntryDate] = useState(initialDate ?? today);
  const [saveState, setSaveState] = useState<SaveState>('clean');
  // A voice note being turned into words, or the reason it could not be.
  const [voice, setVoice] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const voiceInput = useRef<HTMLInputElement>(null);
  // Spoken straight into the entry: recorded here, then transcribed and added
  // the same way as an uploaded recording.
  const recorder = useRecorder((file) => void addVoiceNote(file));
  const recording = recorder.phase !== 'idle';

  // Refs, not state: the autosave timer reads these after the component has
  // stopped re-rendering, so a value closed over at keystroke time would be
  // the stale one - and the entry would be filed on the wrong day.
  const uid = useRef<string | null>(initialUid);
  const latestText = useRef(initialText);
  const latestDate = useRef(entryDate);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  // The `@` picker. `mention` is where the name being typed starts and what
  // has been typed of it; null means the menu is closed.
  const [mention, setMention] = useState<{ at: number; query: string } | null>(null);
  const [caret, setCaret] = useState<CaretPosition>({ top: 0, left: 0, height: 0 });
  const [highlight, setHighlight] = useState(0);
  const backdrop = useRef<HTMLDivElement>(null);

  const matches = matching(people, mention?.query ?? '');
  // Dismissed with Escape, and stays dismissed until the next `@` - reopening
  // a menu someone just closed is how a picker becomes something to fight.
  const dismissed = useRef<number | null>(null);

  /**
   * Reads the text around the caret after anything that could have moved it.
   *
   * Typing, clicking and arrowing all land here, because "am I inside an
   * @name" is a question about where the caret is, not about what was typed.
   */
  const syncMention = (value: string, position: number) => {
    const found = mentionAtCaret(value, position);
    if (!found || dismissed.current === found.at) {
      setMention(null);
      return;
    }

    if (found.at !== mention?.at) setHighlight(0);
    setMention(found);
    if (field.current) setCaret(caretPosition(field.current, found.at));
  };

  /** Puts the chosen name in, and leaves the caret after it, ready to keep writing. */
  const insert = (name: string) => {
    const box = field.current;
    if (!box || !mention) return;

    const before = text.slice(0, mention.at);
    const after = text.slice(box.selectionStart);
    const written = `@${name} `;
    const next = `${before}${written}${after}`;

    onChangeText(next);
    setMention(null);
    dismissed.current = null;

    // After React has written the value, or the caret is set on the old one.
    requestAnimationFrame(() => {
      const caretAt = before.length + written.length;
      box.focus();
      box.setSelectionRange(caretAt, caretAt);
    });
  };

  /**
   * The save running now, so the next one waits for it.
   *
   * Two saves of a new entry at once would both see no uid and both create
   * a file. That happens as soon as anything slow sits between them - the
   * server runs actions one at a time, so an autosave queued behind a voice
   * note's transcription lands at the same moment as the save after it.
   */
  const inFlight = useRef<Promise<void>>(Promise.resolve());

  const saveNow = useCallback(async () => {
    const value = latestText.current;
    if (value.trim().length === 0) {
      setSaveState('clean');
      return;
    }

    setSaveState('saving');
    try {
      const result = await saveEntry({
        uid: uid.current,
        text: value,
        entryDate: latestDate.current,
      });
      if (result) uid.current = result.uid;
      setSaveState(latestText.current === value ? 'saved' : 'pending');
    } catch {
      // Never silently. Losing a paragraph without being told is the one
      // failure this screen must not have.
      setSaveState('error');
    }
  }, []);

  const save = useCallback(() => {
    const run = inFlight.current.then(saveNow);
    inFlight.current = run.catch(() => undefined);
    return run;
  }, [saveNow]);

  const onChangeText = (value: string) => {
    setText(value);
    latestText.current = value;
    setSaveState('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
  };

  const onChangeDate = (next: string) => {
    // The input carries max=today, but a typed value gets past that, and the
    // server clamps it regardless. This is the visible half of the rule.
    if (!next || isFutureDate(next, today)) return;
    latestDate.current = next;
    setEntryDate(next);
    setSaveState('pending');
    if (uid.current !== null) void save();
  };

  // Leaving must not cost a paragraph, so flush rather than cancel.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void saveRef.current();
    },
    [],
  );

  /**
   * A recording, transcribed and added to the end of the entry.
   *
   * Added, never swapped in: whatever is already written stays, and the words
   * from the recording become the next paragraph. Saved at once rather than
   * after the usual pause, because a transcript that took a model call to get
   * should not be one closed tab from gone - and once it is in the entry,
   * Summarize reads it like anything typed.
   */
  const addVoiceNote = async (file: File) => {
    recorder.clearError();
    setVoice({ busy: true, error: null });
    // Whatever is typed is saved first, so the entry exists before a call
    // that can take a while - and the transcript is added to that entry.
    if (timer.current) clearTimeout(timer.current);
    await save();

    const form = new FormData();
    form.append('audio', file);

    try {
      const result = await transcribeVoiceNote(form);
      if (!result.ok) {
        setVoice({ busy: false, error: result.reason });
        return;
      }

      const current = latestText.current.trimEnd();
      const next = current.length > 0 ? `${current}\n\n${result.text}` : result.text;
      onChangeText(next);
      if (timer.current) clearTimeout(timer.current);
      await save();
      setVoice({ busy: false, error: null });
    } catch {
      setVoice({ busy: false, error: 'Could not transcribe that recording.' });
    }
  };

  const words = countWords(text);

  // The same list the menu draws, so the keyboard and the pointer are choosing
  // from one thing rather than two that can disagree.
  const typed = mention?.query.trim() ?? '';
  const exact = matches.some((name) => name.toLowerCase() === typed.toLowerCase());
  const options = typed.length > 0 && !exact ? [...matches, typed] : matches;
  const optionCount = options.length;

  const saving = saveState === 'saving' || saveState === 'pending';

  return (
    <div className={styles.editor}>
      {/* The page says what it is before the paper does, so the blank sheet
          is not the first thing you meet. */}
      <header className={styles.intro}>
        <span className={styles.mark} aria-hidden="true">
          <Icon path={mdiFountainPen} size={22} />
        </span>
        <div>
          <h1 className={styles.title}>{initialUid ? 'Your entry' : 'What happened today?'}</h1>
          <p className="caption secondary">{formatLongDate(entryDate)}</p>
        </div>
      </header>

      <div className={styles.paper}>
        {/* The tape holding the note down. Drawn, not an image: two gradients
            and a shadow, so it costs no request and follows the theme. */}
        <span className={styles.tape} aria-hidden="true" />

        <div className={styles.header}>
          <label className={styles.dateLabel}>
            <span className="caption muted">Date of this entry</span>
            <input
              type="date"
              value={entryDate}
              max={today}
              onChange={(event) => onChangeDate(event.target.value)}
              className={`box ${styles.date}`}
            />
          </label>

          <span
            className={`caption ${styles.status} ${saveState === 'error' ? styles.error : ''}`}
            role="status">
            {/* The dot pulses only while there is something not yet on disk,
                so a still dot means saved and means it. */}
            <span
              className={`${styles.dot} ${saving ? styles.dotBusy : ''} ${
                saveState === 'error' ? styles.dotBad : ''
              }`}
              aria-hidden="true"
            />
            {words} {words === 1 ? 'word' : 'words'}
            {SAVE_LABEL[saveState] ? ` · ${SAVE_LABEL[saveState]}` : ''}
          </span>
        </div>

        {/* The menu is positioned against this box, so it has to be the thing
            the offsets are measured inside. */}
        <div className={styles.writing}>
          {/*
            The highlights, drawn behind the text rather than in it.
            A textarea holds characters, not markup, so the marks are painted
            on a copy underneath with the same typography and the real text
            sitting transparent-backed on top. It is aria-hidden because every
            word of it is already in the textarea above.
          */}
          <div ref={backdrop} className={styles.backdrop} aria-hidden="true">
            <MarkedText text={text} people={people} />
            {/* A trailing newline has no height of its own; without this the
                backdrop stops one line short of the caret. */}
            {'\n'}
          </div>

          <textarea
            ref={field}
            value={text}
            onChange={(event) => {
              onChangeText(event.target.value);
              syncMention(event.target.value, event.target.selectionStart);
            }}
            onClick={(event) => syncMention(text, event.currentTarget.selectionStart)}
            onKeyUp={(event) => {
              // Only the keys that move the caret without changing the text;
              // the rest already came through onChange.
              if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
                syncMention(text, event.currentTarget.selectionStart);
              }
            }}
            onBlur={() => setMention(null)}
            onScroll={(event) => {
              const layer = backdrop.current;
              if (!layer) return;
              layer.scrollTop = event.currentTarget.scrollTop;
              layer.scrollLeft = event.currentTarget.scrollLeft;
            }}
            onKeyDown={(event) => {
              if (!mention || matches.length === 0) return;

              // While the menu is open these keys belong to it. Enter must not
              // break the line underneath a list someone is choosing from.
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setHighlight((current) => (current + 1) % optionCount);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setHighlight((current) => (current - 1 + optionCount) % optionCount);
              } else if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                insert(options[highlight] ?? options[0]);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                dismissed.current = mention.at;
                setMention(null);
              }
            }}
            placeholder="It was an ordinary day, and here is what was in it…"
            aria-label="Your entry"
            autoFocus
            className={styles.text}
          />

          {mention ? (
            <MentionMenu
              matches={matches}
              query={mention.query}
              highlight={highlight}
              position={caret}
              onPick={insert}
              onHighlight={setHighlight}
            />
          ) : null}
        </div>

        <div className={styles.footer}>
          <p className="caption muted">
            {voice.busy ? (
              'Transcribing your voice note…'
            ) : recording ? (
              'Recording… press Stop when you are done, and the words are added to this entry.'
            ) : voice.error || recorder.error ? (
              <span className={styles.error} role="alert">
                {voice.error ?? recorder.error}
              </span>
            ) : (
              <>
                Saved as you type, to a file in <code>diary/</code>. Type <code>@</code> to name
                someone.
              </>
            )}
          </p>
          <div className={styles.actions}>
            <input
              ref={voiceInput}
              type="file"
              accept="audio/*,.m4a,.opus,.ogg,.aac,.flac"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Cleared so choosing the same file again still fires.
                event.target.value = '';
                if (file) void addVoiceNote(file);
              }}
            />
            {recording ? (
              <>
                {/* Stop is the big target: it is what you reach for when you
                    have finished speaking. The bars follow your voice, so it
                    is plain the microphone is hearing you. */}
                <button
                  type="button"
                  className={styles.recording}
                  disabled={recorder.phase === 'starting'}
                  onClick={recorder.stop}
                  aria-label="Stop recording">
                  <span className={styles.recDot} aria-hidden="true" />
                  <Icon path={mdiStop} size={18} />
                  Stop
                  <span className={styles.recTime} aria-hidden="true">
                    {formatDuration(recorder.seconds)}
                  </span>
                  <span
                    ref={(element) => {
                      recorder.meter.current = element;
                    }}
                    className={styles.meter}
                    aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.discard}
                  onClick={recorder.cancel}
                  aria-label="Discard this recording"
                  title="Discard this recording">
                  <Icon path={mdiClose} size={18} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.voice}
                  disabled={voice.busy}
                  onClick={() => void recorder.start()}>
                  <Icon path={mdiMicrophone} size={18} />
                  {voice.busy ? 'Transcribing…' : 'Record'}
                </button>
                <button
                  type="button"
                  className={styles.voice}
                  disabled={voice.busy}
                  onClick={() => voiceInput.current?.click()}
                  title="Upload a recording: m4a, mp3, wav, ogg, opus, aac, flac or webm">
                  <Icon path={mdiTrayArrowUp} size={18} />
                  Upload audio
                </button>
              </>
            )}
            <button
              type="button"
              className={styles.summarize}
              disabled={words === 0 || voice.busy || recording}
              onClick={async () => {
                if (timer.current) clearTimeout(timer.current);
                await save();
                // Straight to the entry, where Summarize is. Writing never waits
                // on a model: the paragraph is on disk by now, and asking for a
                // summary is a separate decision made on a separate screen.
                router.push(uid.current ? `/day/${uid.current}` : '/timeline');
                router.refresh();
              }}>
              <Icon path={mdiAutoFix} size={18} />
              Summarize your day
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The people worth offering for what has been typed.
 *
 * Names that START with the query come first: someone typing "Am" means Amma
 * before they mean "Sam", and a list sorted any other way makes you read it
 * instead of pressing Enter.
 */
function matching(people: readonly string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return people.slice(0, MATCH_LIMIT);

  const starts: string[] = [];
  const contains: string[] = [];

  for (const name of people) {
    const value = name.toLowerCase();
    if (value.startsWith(needle)) starts.push(name);
    else if (value.includes(needle)) contains.push(name);
  }

  return [...starts, ...contains].slice(0, MATCH_LIMIT);
}
