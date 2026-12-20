// The content: forms → sections → moves, lessons, and notes (corrections) that belong to one move and one lesson.
// Every record carries `u` (last change, ms) so two devices can be merged record by record.

export type Kind = 'do' | 'avoid' | 'info';

interface Rec {
  id: string;
  u: number;
  del?: boolean;
}
export interface Form extends Rec {
  name: string;
  subtitle?: string;
  intro?: string;
  order: number;
}
export interface Section extends Rec {
  formId: string;
  name: string;
  order: number;
}
export interface Move extends Rec {
  sectionId: string;
  name: string;
  order: number;
}
export interface Lesson extends Rec {
  formId: string;
  date: string; // YYYY-MM-DD
  title: string;
  length?: string;
  intro?: string;
}
export interface Note extends Rec {
  lessonId: string;
  moveId: string;
  kind: Kind;
  text: string;
  time?: string; // "5:00–5:35" in the lesson recording
  image?: string; // path in the private store, e.g. img/l1-z1.jpg
  caption?: string;
}
/** A video of me doing a form, kept in the private store in pieces of PART_BYTES (GitHub refuses files over 100 MB). */
export interface Video extends Rec {
  formId: string;
  title: string;
  date: string; // YYYY-MM-DD
  mime: string;
  size: number; // bytes
  parts: number; // video/<id>/0, video/<id>/1, …
  seconds?: number;
  note?: string;
}
export const PART_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
export const videoPartPath = (id: string, i: number) => `video/${id}/${i}`;
export interface Content {
  v: 1;
  forms: Form[];
  sections: Section[];
  moves: Move[];
  lessons: Lesson[];
  notes: Note[];
  videos: Video[];
}
export type CollectionName = 'forms' | 'sections' | 'moves' | 'lessons' | 'notes' | 'videos';
export const COLLECTIONS: CollectionName[] = ['forms', 'sections', 'moves', 'lessons', 'notes', 'videos'];

export function emptyContent(): Content {
  return { v: 1, forms: [], sections: [], moves: [], lessons: [], notes: [], videos: [] };
}

export function upgrade(raw: any): Content {
  const c = emptyContent();
  if (!raw || typeof raw !== 'object') return c;
  for (const k of COLLECTIONS) if (Array.isArray(raw[k])) (c as any)[k] = raw[k].filter((r: any) => r && typeof r.id === 'string');
  return c;
}

/** Record-by-record merge: the newer change wins; records only one side has are kept. */
export function merge(a: Content, b: Content): Content {
  const out = emptyContent();
  for (const k of COLLECTIONS) {
    const m = new Map<string, Rec>();
    for (const r of a[k] as Rec[]) m.set(r.id, r);
    for (const r of b[k] as Rec[]) {
      const cur = m.get(r.id);
      if (!cur || r.u > cur.u) m.set(r.id, r);
    }
    (out as any)[k] = [...m.values()];
  }
  return out;
}

export function sameContent(a: Content, b: Content): boolean {
  return JSON.stringify(sortAll(a)) === JSON.stringify(sortAll(b));
}
function sortAll(c: Content) {
  const o: any = {};
  for (const k of COLLECTIONS) o[k] = [...(c[k] as Rec[])].sort((x, y) => (x.id < y.id ? -1 : 1));
  return o;
}

export const live = <T extends Rec>(xs: T[]) => xs.filter((x) => !x.del);
export const byOrder = <T extends { order: number; name?: string }>(xs: T[]) => [...xs].sort((a, b) => a.order - b.order);

/** Seconds from the start of a time like "5:00–5:35" (used to put a lesson's notes in teaching order). */
export function startSeconds(t?: string): number {
  const m = t?.match(/(\d+):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 1e9;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export interface FormView {
  form: Form;
  sections: { section: Section; moves: { move: Move; notes: Note[] }[] }[];
}

/** A form laid out move by move, each move's notes in lesson order then video time. */
export function formView(c: Content, formId: string, filter: (n: Note) => boolean = () => true): FormView | null {
  const form = c.forms.find((f) => f.id === formId && !f.del);
  if (!form) return null;
  const lessonDate = new Map(c.lessons.map((l) => [l.id, l.date]));
  const notes = live(c.notes).filter(filter);
  const secs = byOrder(live(c.sections).filter((s) => s.formId === formId));
  return {
    form,
    sections: secs.map((section) => ({
      section,
      moves: byOrder(live(c.moves).filter((m) => m.sectionId === section.id)).map((move) => ({
        move,
        notes: notes
          .filter((n) => n.moveId === move.id)
          .sort((x, y) => (lessonDate.get(x.lessonId) || '').localeCompare(lessonDate.get(y.lessonId) || '') || startSeconds(x.time) - startSeconds(y.time)),
      })),
    })),
  };
}

export function matches(n: Note, q: string): boolean {
  if (!q.trim()) return true;
  const hay = `${n.text} ${n.caption || ''}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** A form's recordings, newest first. */
export function formVideos(c: Content, formId: string): Video[] {
  return live(c.videos)
    .filter((v) => v.formId === formId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.u - a.u);
}
export const totalVideoBytes = (c: Content) => live(c.videos).reduce((a, v) => a + v.size, 0);
export function niceBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(n >= 100 * 1024 ** 2 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
export function niceSeconds(s?: number): string {
  if (!s || !isFinite(s)) return '';
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}
