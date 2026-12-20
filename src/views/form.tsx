import { useState } from 'preact/hooks';
import { byOrder, formView, isReferenceNote, live, matches, uid, type Kind, type Move, type Section } from '../model';
import { put, remove, useContent } from '../store';
import { NoteRow } from './note';

type Filter = 'all' | Kind;

/** In-depth feedback: the corrections and tips from the lessons, move by move (the reference notes live under Form recording). */
export function FeedbackPage({ id }: { id: string }) {
  const c = useContent();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(false);
  const [opened, setOpened] = useState<Record<string, boolean>>({}); // every section starts closed
  const v = formView(c, id, (n) => !isReferenceNote(c, n) && (filter === 'all' || n.kind === filter) && matches(n, q));
  if (!v) return <div class="page">This form was not found.</div>;
  const total = v.sections.reduce((a, s) => a + s.moves.reduce((b, m) => b + m.notes.length, 0), 0);
  return (
    <div class="page">
      <a class="back" href={`#/form/${id}`}>
        ‹ {v.form.name}
      </a>
      <h1>In-depth feedback</h1>
      <p class="muted">Corrections and tips from the online lessons, move by move.</p>
      <div class="toolbar">
        <div class="seg small">
          {(
            [
              ['all', 'All'],
              ['do', '✓ Do'],
              ['avoid', '✗ Avoid'],
              ['info', '• Points'],
            ] as [Filter, string][]
          ).map(([k, t]) => (
            <button class={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {t}
            </button>
          ))}
        </div>
        <input class="search" type="search" placeholder="Search notes" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <button class={`btn ${editing ? 'primary' : ''}`} onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : 'Edit moves'}
        </button>
      </div>
      {(q || filter !== 'all') && <p class="muted small">{total} notes shown</p>}
      {v.sections.length === 0 && !editing && <p class="muted">No moves yet. Press <b>Edit moves</b> to add the form's sections and moves.</p>}
      {v.sections.length > 0 && !editing && v.sections.every((s) => s.moves.every((m) => m.notes.length === 0)) && <p class="muted">No feedback notes yet.</p>}
      {v.sections.map(({ section, moves }, si) => {
        const count = moves.reduce((a, m) => a + m.notes.length, 0);
        const searching = !!q || filter !== 'all';
        if (!editing && count === 0) return null;
        const isOpen = editing || searching || !!opened[section.id];
        return (
        <section class="sec" key={section.id}>
          <div class="sechead">
            {editing ? (
              <NameEdit value={section.name} onSave={(name) => put('sections', { ...section, name })} />
            ) : (
              <h2 onClick={() => setOpened({ ...opened, [section.id]: !opened[section.id] })} class="clickable">
                {isOpen ? '▾' : '▸'} {section.name} <span class="count">{count}</span>
              </h2>
            )}
            {editing && <OrderButtons list={v.sections.map((x) => x.section)} index={si} coll="sections" />}
          </div>
          {isOpen &&
            moves.map(({ move, notes }, mi) =>
              !editing ? (
                notes.length > 0 && <MoveBlock key={move.id} move={move} notes={notes} c={c} editing={false} />
              ) : (
                <MoveBlock key={move.id} move={move} notes={notes} c={c} editing={editing} order={<OrderButtons list={moves.map((x) => x.move)} index={mi} coll="moves" />} />
              ),
            )}
          {editing && (
            <button
              class="btn add"
              onClick={() => {
                const name = prompt('Name of the new move');
                if (name) put('moves', { id: uid('m'), sectionId: section.id, name, order: (moves.at(-1)?.move.order ?? 0) + 1, u: 0 });
              }}
            >
              + Add a move to {section.name}
            </button>
          )}
        </section>
        );
      })}
      {editing && (
        <button
          class="btn add"
          onClick={() => {
            const name = prompt('Name of the new section');
            const last = byOrder(live(c.sections).filter((s) => s.formId === id)).at(-1);
            if (name) put('sections', { id: uid('s'), formId: id, name, order: (last?.order ?? 0) + 1, u: 0 });
          }}
        >
          + Add a section
        </button>
      )}
    </div>
  );
}

function MoveBlock({ move, notes, c, editing, order }: { move: Move; notes: any[]; c: any; editing: boolean; order?: any }) {
  return (
    <div class="move">
      <div class="movehead">
        {editing ? <NameEdit value={move.name} onSave={(name) => put('moves', { ...move, name })} /> : <h3>{move.name}</h3>}
        {editing && order}
        {editing && notes.length === 0 && (
          <button class="btn tiny danger" onClick={() => remove('moves', move.id)}>
            Remove
          </button>
        )}
      </div>
      {notes.length === 0 && !editing && <p class="muted small">No notes yet.</p>}
      {notes.map((n) => (
        <NoteRow key={n.id} note={n} c={c} showLesson />
      ))}
    </div>
  );
}

function NameEdit({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input class="nameedit" value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} onBlur={() => v.trim() && v !== value && onSave(v.trim())} />;
}

function OrderButtons<T extends Section | Move>({ list, index, coll }: { list: T[]; index: number; coll: 'sections' | 'moves' }) {
  const swap = (j: number) => {
    const a = list[index],
      b = list[j];
    if (!b) return;
    put(coll, { ...(a as any), order: b.order });
    put(coll, { ...(b as any), order: a.order === b.order ? a.order + (j > index ? -1 : 1) : a.order });
  };
  return (
    <span class="order">
      <button class="btn tiny" disabled={index === 0} onClick={() => swap(index - 1)} aria-label="Move up">
        ↑
      </button>
      <button class="btn tiny" disabled={index === list.length - 1} onClick={() => swap(index + 1)} aria-label="Move down">
        ↓
      </button>
    </span>
  );
}
