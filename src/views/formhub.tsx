// A form's front page (three parts), the "Form recording (Taiwan)" page and the "My form" page.
import { useRef, useState } from 'preact/hooks';
import { formVideos, isReferenceNote, live, niceSeconds, referenceView, type Video } from '../model';
import { getConn, useContent } from '../store';
import { probeSeconds } from '../videos';
import { NoteRow } from './note';
import { Player, Recordings, SaveSheet } from './recordings';

const IconFilm = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9.5v5l4.5-2.5z" class="fill" /></svg>
);
const IconNotes = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5z" /><path d="M8 10h8M8 13.5h8M8 17h5" /></svg>
);
const IconCamera = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="13" height="10" rx="2" /><path d="M16 11l5-3v8l-5-3z" /><circle cx="9.5" cy="12" r="1.6" class="fill" /></svg>
);

export function FormHub({ id }: { id: string }) {
  const c = useContent();
  const form = c.forms.find((f) => f.id === id && !f.del);
  if (!form) return <div class="page">This form was not found.</div>;
  const refVids = formVideos(c, id, 'reference').length;
  const lessonIds = new Set(live(c.lessons).filter((l) => l.formId === id).map((l) => l.id));
  const notes = live(c.notes).filter((n) => lessonIds.has(n.lessonId));
  const fb = notes.filter((n) => !isReferenceNote(c, n)).length;
  const mine = formVideos(c, id, 'mine').length;
  const tiles = [
    { href: `#/form/${id}/taiwan`, icon: <IconFilm />, title: 'Form recording', sub: '(Taiwan)', text: refVids ? `${refVids} videos with the teacher's notes, section by section` : 'The form shown by the teacher, section by section' },
    { href: `#/form/${id}/feedback`, icon: <IconNotes />, title: 'In-depth feedback', sub: '', text: fb ? `${fb} corrections and tips from the online lessons` : 'Corrections and tips from lessons' },
    { href: `#/form/${id}/mine`, icon: <IconCamera />, title: 'My form', sub: '', text: mine ? `${mine} of my recordings` : 'Record myself — for my teacher, or to see my progress' },
  ];
  return (
    <div class="page">
      <a class="back" href="#/forms">
        ‹ Forms
      </a>
      <h1>{form.name}</h1>
      <div class="hub">
        {tiles.map((t) => (
          <a class="hubtile" href={t.href} key={t.href}>
            <span class="hubicon">{t.icon}</span>
            <span class="hubtext">
              <b>
                {t.title} {t.sub && <span class="muted">{t.sub}</span>}
              </b>
              <span class="muted small">{t.text}</span>
            </span>
            <span class="chev">›</span>
          </a>
        ))}
      </div>
    </div>
  );
}

export function MyFormPage({ id }: { id: string }) {
  const c = useContent();
  const form = c.forms.find((f) => f.id === id && !f.del);
  if (!form) return <div class="page">This form was not found.</div>;
  return (
    <div class="page">
      <a class="back" href={`#/form/${id}`}>
        ‹ {form.name}
      </a>
      <h1>My form</h1>
      <p class="muted">Record yourself doing {form.name} — for your teacher to look at, or to compare a year from now.</p>
      <Recordings formId={id} formName={form.name} />
    </div>
  );
}

/** The base recording: the teacher's videos and notes for each section, all sections closed at first. */
export function TaiwanPage({ id }: { id: string }) {
  const c = useContent();
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [playing, setPlaying] = useState<Video | null>(null);
  const [pending, setPending] = useState<{ blob: Blob; seconds?: number; name?: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const form = c.forms.find((f) => f.id === id && !f.del);
  if (!form) return <div class="page">This form was not found.</div>;
  const v = referenceView(c, id);
  const VidButton = ({ x }: { x: Video }) => (
    <button class="vidbtn" onClick={() => setPlaying(x)}>
      <span class="play">▶</span>
      <span>
        {x.title}
        {x.seconds ? <span class="muted small"> · {niceSeconds(x.seconds)}</span> : null}
      </span>
    </button>
  );
  return (
    <div class="page">
      <a class="back" href={`#/form/${id}`}>
        ‹ {form.name}
      </a>
      <div class="h1row">
        <h1>
          Form recording <span class="muted">(Taiwan)</span>
        </h1>
        <button class="btn" disabled={!getConn()} onClick={() => file.current?.click()}>
          Add a video
        </button>
        <input
          ref={file}
          type="file"
          accept="video/*"
          hidden
          onChange={async (e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            (e.target as HTMLInputElement).value = '';
            if (f) setPending({ blob: f, seconds: await probeSeconds(f), name: f.name.replace(/\.[^.]+$/, '') });
          }}
        />
      </div>
      <p class="muted">The form as the teacher shows it, section by section — watch each section, then its notes.</p>
      {v.sections.length === 0 && v.loose.length === 0 && <p class="muted">Nothing here yet. Add the teacher's videos with "Add a video".</p>}
      {v.sections.map(({ section, videos, moves }) => {
        const isOpen = !!opened[section.id];
        const n = moves.reduce((a, m) => a + m.notes.length, 0);
        return (
          <section class="sec" key={section.id}>
            <div class="sechead">
              <h2 class="clickable" onClick={() => setOpened({ ...opened, [section.id]: !isOpen })}>
                {isOpen ? '▾' : '▸'} {section.name} <span class="count">{videos.length ? `${videos.length} ▶` : ''}{videos.length && n ? ' · ' : ''}{n ? n : ''}</span>
              </h2>
            </div>
            {isOpen && (
              <div class="refsec">
                {videos.length > 0 && (
                  <div class="vids">
                    {videos.map((x) => (
                      <VidButton x={x} key={x.id} />
                    ))}
                  </div>
                )}
                {moves.map(({ move, notes }) => (
                  <div class="move" key={move.id}>
                    <div class="movehead">
                      <h3>{move.name}</h3>
                    </div>
                    {notes.map((nt) => (
                      <NoteRow key={nt.id} note={nt} c={c} />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {v.loose.length > 0 && (
        <section class="sec">
          <div class="sechead">
            <h2>{v.sections.length ? 'Other videos' : 'Videos'}</h2>
          </div>
          <div class="vids">
            {v.loose.map((x) => (
              <VidButton x={x} key={x.id} />
            ))}
          </div>
        </section>
      )}
      {playing && <Player v={playing} onClose={() => setPlaying(null)} />}
      {pending && <SaveSheet formId={id} formName={form.name} pending={pending} kind="reference" onClose={() => setPending(null)} />}
    </div>
  );
}
