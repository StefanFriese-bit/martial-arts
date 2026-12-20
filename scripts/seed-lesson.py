#!/usr/bin/env python3
"""Turn a lesson manual's extracted text (text.txt + media/) into private/seed/content.json + img/*.jpg.
Output goes to private/ (never committed to the public app). Move grouping is a first guess - editable in the app."""
import json, re, subprocess, sys, os
src, out = sys.argv[1], sys.argv[2]
lines = open(os.path.join(src, 'text.txt')).read().split('\n')
T = 1766000000000  # fixed timestamp so re-seeding is stable
heads = {  # manual heading number -> (section, move)
 1: ('Opening (first five counts)', 'Opening: eyes and hands'),
 2: ('Opening (first five counts)', 'Moving from the centre'),
 3: ('Opening (first five counts)', 'Blocking and the one–two'),
 5: ('Opening (first five counts)', 'Stability between moves'),
 6: ('The strikes', 'One, two, three'),
 9: ('The strikes', 'Turning back and striking'),
 4: ('Whole form', 'My habits (teacher’s comments)'),
 7: ('Whole form', 'Every move connects'),
 8: ('Whole form', 'Stance, breathing, first five moves'),
 10: ('Whole form', 'Teaching notes and footwork'),
}
c = {'v': 1, 'forms': [], 'sections': [], 'moves': [], 'lessons': [], 'notes': []}
intro = lines[1].split('] ', 1)[1].strip()
c['forms'].append({'id': 'f-lbc', 'u': T, 'name': 'Lian Bu Chuan', 'subtitle': 'Corrections move by move', 'order': 1})
c['lessons'].append({'id': 'l-lbc-1', 'u': T, 'formId': 'f-lbc', 'date': '2024-03-13', 'title': 'Lesson 1', 'length': '52 min', 'intro': intro})
secs = {}
for n, (s, m) in sorted(heads.items(), key=lambda kv: list(heads).index(kv[0])):
    if s not in secs:
        secs[s] = f's-lbc-{len(secs)+1}'
        c['sections'].append({'id': secs[s], 'u': T, 'formId': 'f-lbc', 'name': s, 'order': len(secs)})
    order = sum(1 for x in c['moves'] if x['sectionId'] == secs[s]) + 1
    c['moves'].append({'id': f'm-lbc-{n}', 'u': T, 'sectionId': secs[s], 'name': m, 'order': order})
cur, last, nn, pending_img = None, None, 0, None
for ln in lines[2:]:
    style, body = re.match(r'\[([^\]]*)\] ?(.*)', ln).groups()
    body = body.strip()
    if style == 'Heading1':
        cur = int(body.split('.')[0]); continue
    if body.startswith('IMG:'):
        pending_img = body[4:]; continue
    if pending_img:  # the line after a picture is its caption
        nn_img = f"img/l1-{len([x for x in c['notes'] if x.get('image')])+1:02d}.jpg"
        last['image'], last['caption'] = nn_img, body
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '74', '-Z', '1100', os.path.join(src, 'x/word', pending_img), '--out', os.path.join(out, nn_img)], check=True, capture_output=True)
        pending_img = None; continue
    k = {'✓': 'do', '✗': 'avoid', '•': 'info'}.get(body[:1])
    if not k: raise SystemExit('unexpected line: ' + ln)
    text = body[1:].strip()
    tm = re.search(r'\s*\[([\d:–\-]+)\]\s*$', text)
    time = tm.group(1) if tm else None
    if tm: text = text[:tm.start()].strip()
    nn += 1
    last = {'id': f'n-lbc1-{nn:02d}', 'u': T, 'lessonId': 'l-lbc-1', 'moveId': f'm-lbc-{cur}', 'kind': k, 'text': text}
    if time: last['time'] = time
    c['notes'].append(last)
json.dump(c, open(os.path.join(out, 'content.json'), 'w'), ensure_ascii=False, indent=1)
print(len(c['notes']), 'notes,', sum(1 for x in c['notes'] if x.get('image')), 'pictures,', len(c['moves']), 'moves')
