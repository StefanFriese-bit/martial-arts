// Made-up content for tests only — never real lesson text or pictures.
import type { Content } from '../src/model';
export function sample(): Content {
  return {
    v: 1,
    forms: [{ id: 'f1', u: 1, name: 'Test Form', subtitle: 'A made-up form', order: 1 }],
    sections: [
      { id: 's1', u: 1, formId: 'f1', name: 'Opening', order: 1 },
      { id: 's2', u: 1, formId: 'f1', name: 'Middle', order: 2 },
    ],
    moves: [
      { id: 'm1', u: 1, sectionId: 's1', name: 'Bow', order: 1 },
      { id: 'm2', u: 1, sectionId: 's1', name: 'Step out', order: 2 },
      { id: 'm3', u: 1, sectionId: 's2', name: 'Turn', order: 1 },
    ],
    lessons: [
      { id: 'l1', u: 1, formId: 'f1', date: '2024-01-10', title: 'Lesson A' },
      { id: 'l2', u: 1, formId: 'f1', date: '2024-02-10', title: 'Lesson B' },
      { id: 'lr', u: 1, formId: 'f1', date: '2022-01-01', title: 'Reference', reference: true },
    ],
    notes: [
      { id: 'n1', u: 1, lessonId: 'l2', moveId: 'm1', kind: 'do', text: 'Relax the shoulders', time: '1:00' },
      { id: 'n2', u: 1, lessonId: 'l1', moveId: 'm1', kind: 'avoid', text: 'Do not lean forward', time: '9:00', image: 'img/test.png', caption: 'leaning' },
      { id: 'n3', u: 1, lessonId: 'l1', moveId: 'm3', kind: 'info', text: 'Weight on the back leg', time: '2:30' },
      { id: 'n4', u: 1, lessonId: 'lr', moveId: 'm2', kind: 'do', text: 'Reference: step out wide', time: '0:10' },
    ],
    videos: [
      { id: 'v1', u: 1, formId: 'f1', title: 'Old run', date: '2024-03-01', mime: 'video/mp4', size: 6, parts: 2, seconds: 75 },
      { id: 'vr', u: 1, formId: 'f1', title: 'Shown in full', date: '2022-01-01', mime: 'video/mp4', size: 3, parts: 1, seconds: 12, kind: 'reference', sectionId: 's1', order: 1 },
    ],
  };
}
