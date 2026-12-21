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
    expect(m.notes).toHaveLength(5);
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

import { formVideos, isReferenceNote, niceBytes, niceSeconds, referenceView, totalVideoBytes, videoPartPath } from '../src/model';
describe('recordings', () => {
  it('lists a form\u2019s videos newest first, without deleted ones', () => {
    const c = sample();
    c.videos.push({ id: 'v2', u: 2, formId: 'f1', title: 'New run', date: '2024-05-01', mime: 'video/mp4', size: 10, parts: 1 });
    c.videos.push({ id: 'v3', u: 2, formId: 'f1', title: 'Gone', date: '2024-06-01', mime: 'video/mp4', size: 10, parts: 1, del: true });
    c.videos.push({ id: 'v4', u: 2, formId: 'other', title: 'Other form', date: '2024-07-01', mime: 'video/mp4', size: 10, parts: 1 });
    expect(formVideos(c, 'f1').map((v) => v.id)).toEqual(['v2', 'v1']);
    expect(formVideos(c, 'f1', 'reference').map((v) => v.id)).toEqual(['vr']);
    expect(totalVideoBytes(c)).toBe(29);
  });
  it('old saved content without videos still opens', () => {
    const { videos, ...old } = sample() as any;
    expect(upgrade(old).videos).toEqual([]);
  });
  it('formats sizes, lengths and piece paths', () => {
    expect(niceBytes(15 * 1024 * 1024)).toBe('15.0 MB');
    expect(niceBytes(1.5 * 1024 ** 3)).toBe('1.50 GB');
    expect(niceSeconds(75)).toBe('1:15');
    expect(niceSeconds(Infinity)).toBe('');
    expect(videoPartPath('v9', 2)).toBe('video/v9/2');
  });
});

describe('form recording (reference)', () => {
  it('shows only sections with reference videos or notes, and only reference notes', () => {
    const c = sample();
    const v = referenceView(c, 'f1');
    expect(v.sections.map((s) => s.section.id)).toEqual(['s1']);
    expect(v.sections[0].videos.map((x) => x.id)).toEqual(['vr']);
    expect(v.sections[0].moves.flatMap((m) => m.notes.map((n) => n.id))).toEqual(['n4']);
    expect(isReferenceNote(c, c.notes.find((n) => n.id === 'n4')!)).toBe(true);
    expect(isReferenceNote(c, c.notes.find((n) => n.id === 'n1')!)).toBe(false);
  });
});

describe('reference video order', () => {
  it('keeps the upload order, and falls back to the number in the title', () => {
    const c = sample();
    const mk = (id: string, title: string, order: number, u: number) => ({ id, u, formId: 'f2', title, date: '2026-12-20', mime: 'video/mp4', size: 1, parts: 1, kind: 'reference' as const, order });
    c.videos.push(mk('a', '3.1. Moves 4-5', 1, 5), mk('b', '10. End', 1, 6), mk('c', '1. Moves 1-3', 1, 9), mk('d', '2. Flow', 1, 2));
    expect(formVideos(c, 'f2', 'reference').map((v) => v.title)).toEqual(['1. Moves 1-3', '2. Flow', '3.1. Moves 4-5', '10. End']);
    c.videos.push(mk('e', 'Zz later upload', 2, 1));
    expect(formVideos(c, 'f2', 'reference').at(-1)!.title).toBe('Zz later upload');
  });
});

import { shrinkSize, shrunkBytes, worthShrinking } from '../src/shrink';
describe('making videos smaller', () => {
  it('shorter side becomes 720, sides even, never enlarged', () => {
    expect(shrinkSize(1920, 1080)).toEqual({ width: 1280, height: 720 });
    expect(shrinkSize(1080, 1920)).toEqual({ width: 720, height: 1280 });
    expect(shrinkSize(3840, 2160)).toEqual({ width: 1280, height: 720 });
    expect(shrinkSize(640, 360)).toEqual({ width: 640, height: 360 });
    expect(shrinkSize(1442, 1080).width % 2).toBe(0);
  });
  it('only shrinks when clearly worth it', () => {
    expect(shrunkBytes(60)).toBe(11_970_000);
    expect(worthShrinking(85_000_000, 60)).toBe(true); // iPhone minute
    expect(worthShrinking(12_000_000, 60)).toBe(false); // already small
    expect(worthShrinking(1000, undefined)).toBe(false);
  });
});
