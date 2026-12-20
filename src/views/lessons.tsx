import { live, startSeconds } from '../model';
import { useContent } from '../store';
import { NoteRow } from './note';

function nice(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function LessonsList() {
  const c = useContent();
  const lessons = live(c.lessons).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div class="page">
      <h1>Lessons</h1>
      {lessons.length === 0 && <p class="muted">No lessons yet.</p>}
      <div class="cards">
        {lessons.map((l) => {
          const form = c.forms.find((f) => f.id === l.formId);
          const notes = live(c.notes).filter((n) => n.lessonId === l.id);
          return (
            <a class="card" href={`#/lesson/${l.id}`} key={l.id}>
              <div class="formname">{l.title}</div>
              <div class="muted">
                {nice(l.date)} · {form?.name}
                {l.length ? ` · ${l.length}` : ''}
              </div>
              <div class="facts">
                <span>{notes.length} notes</span>
                <span>{notes.filter((n) => n.image).length} pictures</span>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function LessonPage({ id }: { id: string }) {
  const c = useContent();
  const l = c.lessons.find((x) => x.id === id && !x.del);
  if (!l) return <div class="page">This lesson was not found.</div>;
  const notes = live(c.notes)
    .filter((n) => n.lessonId === id)
    .sort((a, b) => startSeconds(a.time) - startSeconds(b.time));
  const form = c.forms.find((f) => f.id === l.formId);
  return (
    <div class="page">
      <a class="back" href={`#/form/${l.formId}`}>
        ‹ {c.forms.find((f) => f.id === l.formId)?.name || 'Back'}
      </a>
      <h1>{l.title}</h1>
      <p class="muted">
        {nice(l.date)} · <a href={`#/form/${l.formId}`}>{form?.name}</a>
        {l.length ? ` · ${l.length}` : ''}
      </p>
      {l.intro && <p class="intro">{l.intro}</p>}
      <p class="muted small">In the order it was taught. Each note also sits under its move in the form.</p>
      {notes.map((n) => (
        <NoteRow key={n.id} note={n} c={c} showMove />
      ))}
    </div>
  );
}
