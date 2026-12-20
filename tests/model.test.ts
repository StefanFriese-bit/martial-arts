import { describe, expect, it } from 'vitest';
import { emptyContent, formView, matches, merge, sameContent, startSeconds, upgrade } from '../src/model';
import { sample } from './fixture';

describe('merge', () => {
  it('newer change of a record wins, from either side', () => {
    const a = sample();
    const b = sample();
    a.notes[0] = { ...a.notes[0], text: 'old', u: 5 };
    b.notes[0] = { ...b.notes[0], text: 'new', u: 9 };
    expect(merge(a, b).notes.find((n) => n.id === 'n1')!.text).toBe('new');
    expect(merge(b, a).notes.find((n) => n.id === 'n1')!.text).toBe('new');
  });
  it('keeps records only one side has, and deletions travel as records', () => {
    const a = sample();
    const b = emptyContent();
    b.notes.push({ id: 'nx', u: 3, lessonId: 'l1', moveId: 'm2', kind: 'do', text: 'extra' });
    const m = merge(a, b);
    expect(m.notes).toHaveLength(4);
    const del = { ...a.notes[1], del: true, u: 10 };
    expect(merge(m, { ...emptyContent(), notes: [del] }).notes.find((n) => n.id === 'n2')!.del).toBe(true);
  });
  it('sameContent ignores record order', () => {
    const a = sample();
    const b = sample();
    b.notes.reverse();
    expect(sameContent(a, b)).toBe(true);
  });
});

describe('formView', () => {
  it('lays out sections and moves in order, notes by lesson date then time', () => {
    const v = formView(sample(), 'f1')!;
    expect(v.sections.map((s) => s.section.name)).toEqual(['Opening', 'Middle']);
    expect(v.sections[0].moves.map((m) => m.move.name)).toEqual(['Bow', 'Step out']);
    expect(v.sections[0].moves[0].notes.map((n) => n.id)).toEqual(['n2', 'n1']);
  });
  it('hides deleted things and applies the filter', () => {
    const c = sample();
    c.moves[1] = { ...c.moves[1], del: true };
    const v = formView(c, 'f1', (n) => n.kind === 'info')!;
    expect(v.sections[0].moves.map((m) => m.move.id)).toEqual(['m1']);
    expect(v.sections[1].moves[0].notes.map((n) => n.id)).toEqual(['n3']);
    expect(formView(c, 'nope')).toBeNull();
  });
});

describe('helpers', () => {
  it('startSeconds reads the first time', () => {
    expect(startSeconds('5:00–5:35')).toBe(300);
    expect(startSeconds('12:07')).toBe(727);
    expect(startSeconds(undefined)).toBe(1e9);
  });
  it('matches every word in text or caption', () => {
    const n = sample().notes[1];
    expect(matches(n, 'lean')).toBe(true);
    expect(matches(n, 'LEANING forward')).toBe(true);
    expect(matches(n, 'shoulders')).toBe(false);
  });
  it('upgrade drops junk and fills missing lists', () => {
    const c = upgrade({ forms: [{ id: 'a', u: 1 }, null, { x: 1 }], notes: 'bad' });
    expect(c.forms).toHaveLength(1);
    expect(c.notes).toEqual([]);
    expect(upgrade(null)).toEqual(emptyContent());
  });
});
