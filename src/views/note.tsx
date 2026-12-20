import { useState } from 'preact/hooks';
import { byOrder, live, type Content, type Kind, type Note } from '../model';
import { usePicture } from '../images';
import { put, remove } from '../store';

export const MARK: Record<Kind, string> = { do: '✓', avoid: '✗', info: '•' };

export function Thumb({ path, onOpen }: { path?: string; onOpen: () => void }) {
  const url = usePicture(path);
  if (!path) return null;
  return (
    <button class="thumb" onClick={onOpen} aria-label="Show the picture larger">
      {url && url !== 'missing' ? <img src={url} alt="" loading="lazy" /> : <span class="thumbph">{url === 'missing' ? 'No picture' : '…'}</span>}
    </button>
  );
}

export function Viewer({ note, onClose }: { note: Note; onClose: () => void }) {
  const url = usePicture(note.image);
  return (
    <div class="viewer" onClick={onClose} role="dialog" aria-label="Picture">
      <div class="viewerimg">{url && url !== 'missing' && <img src={url} alt={note.caption || ''} onClick={(e) => e.stopPropagation()} />}</div>
      <div class="viewercap">
        {note.caption && <div>{note.caption}</div>}
        <div class="muted small">{note.text}</div>
        <button class="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

export function NoteRow({ note, c, showMove, showLesson }: { note: Note; c: Content; showMove?: boolean; showLesson?: boolean }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const lesson = c.lessons.find((l) => l.id === note.lessonId);
  const move = c.moves.find((m) => m.id === note.moveId);
  return (
    <div class={`note ${note.kind}`}>
      <div class="notebody" onClick={() => setEdit(true)}>
        <span class={`mark ${note.kind}`}>{MARK[note.kind]}</span>
        <span class="notetext">{note.text}</span>
        <div class="notemeta">
          {showMove && move && <span class="chip">{move.name}</span>}
          {showLesson && lesson && (
            <a class="chip" href={`#/lesson/${lesson.id}`} onClick={(e) => e.stopPropagation()}>
              {lesson.title}
            </a>
          )}
          {note.time && <span class="time">{note.time}</span>}
        </div>
      </div>
      <Thumb path={note.image} onOpen={() => setOpen(true)} />
      {open && <Viewer note={note} onClose={() => setOpen(false)} />}
      {edit && <NoteEditor note={note} c={c} onClose={() => setEdit(false)} />}
    </div>
  );
}

export function NoteEditor({ note, c, onClose }: { note: Note; c: Content; onClose: () => void }) {
  const [n, setN] = useState<Note>(note);
  const lesson = c.lessons.find((l) => l.id === n.lessonId);
  const formId = lesson?.formId;
  const sections = byOrder(live(c.sections).filter((s) => s.formId === formId));
  const save = () => {
    put('notes', n);
    onClose();
  };
  return (
    <div class="sheetback" onClick={onClose}>
      <div class="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>Change this note</h2>
        <div class="seg">
          {(['do', 'avoid', 'info'] as Kind[]).map((k) => (
            <button class={n.kind === k ? 'on' : ''} onClick={() => setN({ ...n, kind: k })}>
              {MARK[k]} {k === 'do' ? 'Do this' : k === 'avoid' ? 'Avoid' : 'Point'}
            </button>
          ))}
        </div>
        <label class="field">
          <span>Note</span>
          <textarea rows={5} value={n.text} onInput={(e) => setN({ ...n, text: (e.target as HTMLTextAreaElement).value })} />
        </label>
        <label class="field">
          <span>Belongs to move</span>
          <select value={n.moveId} onChange={(e) => setN({ ...n, moveId: (e.target as HTMLSelectElement).value })}>
            {sections.map((s) => (
              <optgroup label={s.name}>
                {byOrder(live(c.moves).filter((m) => m.sectionId === s.id)).map((m) => (
                  <option value={m.id}>{m.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div class="row2">
          <label class="field">
            <span>Time in the video</span>
            <input value={n.time || ''} onInput={(e) => setN({ ...n, time: (e.target as HTMLInputElement).value })} />
          </label>
          <label class="field">
            <span>Picture caption</span>
            <input value={n.caption || ''} onInput={(e) => setN({ ...n, caption: (e.target as HTMLInputElement).value })} />
          </label>
        </div>
        <div class="actions">
          <button
            class="btn danger"
            onClick={() => {
              if (confirm('Delete this note?')) {
                remove('notes', n.id);
                onClose();
              }
            }}
          >
            Delete
          </button>
          <span class="grow" />
          <button class="btn" onClick={onClose}>
            Cancel
          </button>
          <button class="btn primary" onClick={save}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
