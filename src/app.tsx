import { useEffect, useState } from 'preact/hooks';
import { byOrder, live, uid } from './model';
import { getConn, put, useContent, useSyncStatus, syncNow } from './store';
import { FormPage } from './views/form';
import { LessonPage, LessonsList } from './views/lessons';
import { Settings, Connect } from './views/settings';

function useRoute(): string[] {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'forms').split('/');
  const [r, setR] = useState(read());
  useEffect(() => {
    const f = () => setR(read());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}
export const go = (path: string) => (location.hash = '#/' + path);

export function SyncDot() {
  const st = useSyncStatus();
  const text = st.kind === 'off' ? 'Not connected' : st.kind === 'syncing' ? 'Saving…' : st.kind === 'ok' ? 'Saved' : st.kind === 'offline' ? 'Offline' : 'Problem — tap';
  return (
    <button class={`syncdot ${st.kind}`} onClick={() => void syncNow()} title={st.kind === 'error' ? st.message : 'Tap to sync now'}>
      <i /> {text}
    </button>
  );
}

function FormsList() {
  const c = useContent();
  const forms = byOrder(live(c.forms));
  return (
    <div class="page">
      <div class="h1row">
        <h1>Forms</h1>
        <button
          class="btn primary"
          onClick={() => {
            const name = prompt('Name of the new form')?.trim();
            if (!name) return;
            const id = uid('f');
            put('forms', { id, u: 0, name, order: (forms.at(-1)?.order ?? 0) + 1 });
            go('form/' + id);
          }}
        >
          + New form
        </button>
      </div>
      {forms.length === 0 && <p class="muted">No forms yet.</p>}
      <div class="cards">
        {forms.map((f) => {
          const secIds = new Set(live(c.sections).filter((s) => s.formId === f.id).map((s) => s.id));
          const moveIds = new Set(live(c.moves).filter((m) => secIds.has(m.sectionId)).map((m) => m.id));
          const notes = live(c.notes).filter((n) => moveIds.has(n.moveId));
          const lessons = live(c.lessons).filter((l) => l.formId === f.id);
          return (
            <a class="card formcard" href={`#/form/${f.id}`} key={f.id}>
              <div class="formname">{f.name}</div>
              {f.subtitle && <div class="muted">{f.subtitle}</div>}
              <div class="facts">
                <span>{moveIds.size} moves</span>
                <span>{notes.length} notes</span>
                <span>{notes.filter((n) => n.image).length} pictures</span>
                <span>{lessons.length} lesson{lessons.length === 1 ? '' : 's'}</span>
                <span>{live(c.videos).filter((v) => v.formId === f.id).length} recordings</span>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function App() {
  const route = useRoute();
  const c = useContent();
  const connected = !!getConn();
  const empty = live(c.forms).length === 0;
  let body;
  if (!connected && empty && route[0] !== 'settings') body = <Connect />;
  else if (route[0] === 'form' && route[1]) body = <FormPage id={route[1]} />;
  else if (route[0] === 'lessons') body = <LessonsList />;
  else if (route[0] === 'lesson' && route[1]) body = <LessonPage id={route[1]} />;
  else if (route[0] === 'settings') body = <Settings />;
  else body = <FormsList />;
  const tab = route[0] === 'lesson' ? 'lessons' : route[0] === 'form' ? 'forms' : route[0];
  return (
    <div class="shell">
      <header class="top">
        <span class="brand">Martial arts</span>
        <SyncDot />
      </header>
      <main>{body}</main>
      <nav class="tabs">
        <a class={tab === 'forms' ? 'on' : ''} href="#/forms">
          Forms
        </a>
        <a class={tab === 'lessons' ? 'on' : ''} href="#/lessons">
          Lessons
        </a>
        <a class={tab === 'settings' ? 'on' : ''} href="#/settings">
          Settings
        </a>
      </nav>
    </div>
  );
}
