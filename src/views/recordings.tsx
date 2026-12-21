// "My recordings" on a form: record in the app (camera), or upload a video from the phone/Mac; play; delete.
import { useEffect, useRef, useState } from 'preact/hooks';
import { byOrder, formVideos, live, niceBytes, niceSeconds, type Video } from '../model';
import { getConn, useContent } from '../store';
import { checkInput, checkSize, deleteVideo, loadVideo, probeSeconds, recorderMime, RECORD_BITS, today, uploadVideo } from '../videos';

export function niceDate(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** My own recordings of a form: for the teacher to look at, or to see my progress over time. */
export function Recordings({ formId, formName }: { formId: string; formName: string }) {
  const c = useContent();
  const vids = formVideos(c, formId);
  const [open, setOpen] = useState(true);
  const [recording, setRecording] = useState(false);
  const [pending, setPending] = useState<{ blob: Blob; seconds?: number; name?: string } | null>(null);
  const [playing, setPlaying] = useState<Video | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const connected = !!getConn();
  return (
    <section class="card recs">
      <div class="recshead">
        <h2 class="clickable" onClick={() => setOpen(!open)}>
          {open ? '▾' : '▸'} My recordings <span class="count">{vids.length}</span>
        </h2>
        <span class="grow" />
        <button class="btn primary" disabled={!connected} onClick={() => setRecording(true)}>
          ● Record
        </button>
        <button class="btn" disabled={!connected} onClick={() => file.current?.click()}>
          Upload a video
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
      {!connected && <p class="muted small">Connect the private store in Settings to record or upload.</p>}
      {open && vids.length === 0 && connected && <p class="muted small">No recordings yet. Record yourself doing {formName}, or upload a video you already have.</p>}
      {open &&
        vids.map((v) => (
          <button class="recrow" key={v.id} onClick={() => setPlaying(v)}>
            <span class="play">▶</span>
            <span class="rectitle">
              {v.title}
              <span class="muted small">
                {niceDate(v.date)}
                {v.seconds ? ` · ${niceSeconds(v.seconds)}` : ''} · {niceBytes(v.size)}
              </span>
              {v.note && <span class="small recnote">{v.note}</span>}
            </span>
          </button>
        ))}
      {recording && (
        <Recorder
          onClose={() => setRecording(false)}
          onDone={(blob, seconds) => {
            setRecording(false);
            setPending({ blob, seconds });
          }}
        />
      )}
      {pending && <SaveSheet formId={formId} formName={formName} pending={pending} onClose={() => setPending(null)} />}
      {playing && <Player v={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}

export function Recorder({ onClose, onDone }: { onClose: () => void; onDone: (b: Blob, seconds: number) => void }) {
  const view = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('environment');
  const [err, setErr] = useState('');
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);

  useEffect(() => {
    let s: MediaStream | null = null;
    let alive = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
      .then((x) => {
        if (!alive) return x.getTracks().forEach((t) => t.stop());
        s = x;
        setStream(x);
        if (view.current) view.current.srcObject = x;
      })
      .catch(() => setErr('The camera could not be opened. Allow camera and microphone for this page, or use "Upload a video" instead.'));
    if (!navigator.mediaDevices) setErr('This browser cannot record here. Use "Upload a video" instead.');
    return () => {
      alive = false;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setSecs((Date.now() - started.current) / 1000), 250);
    return () => clearInterval(t);
  }, [rec]);

  const start = () => {
    if (!stream) return;
    const mime = recorderMime();
    const r = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: RECORD_BITS });
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => onDone(new Blob(chunks.current, { type: (r.mimeType || mime || 'video/mp4').split(';')[0] }), (Date.now() - started.current) / 1000);
    started.current = Date.now();
    r.start(1000);
    setRec(r);
  };
  const estimate = (secs * RECORD_BITS) / 8;
  return (
    <div class="viewer recorder" role="dialog" aria-label="Record">
      <div class="viewerimg">{err ? <p class="recerr">{err}</p> : <video ref={view} autoPlay muted playsInline class={facing === 'user' ? 'mirror' : ''} />}</div>
      <div class="viewercap">
        {rec && (
          <div class="rectime">
            <span class="dot" /> {niceSeconds(secs) || '0:00'} · about {niceBytes(Math.max(estimate, 1024))}
          </div>
        )}
        <div class="actions">
          {!rec ? (
            <>
              <button class="btn" onClick={onClose}>
                Cancel
              </button>
              <button class="btn" disabled={!!err} onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>
                Switch camera
              </button>
              <span class="grow" />
              <button class="btn primary" disabled={!stream} onClick={start}>
                ● Start recording
              </button>
            </>
          ) : (
            <>
              <span class="grow" />
              <button class="btn danger stop" onClick={() => rec.stop()}>
                ■ Stop
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function SaveSheet({ formId, formName, pending, onClose, kind = 'mine', sectionId: sec0 }: { formId: string; formName: string; pending: { blob: Blob; seconds?: number; name?: string }; onClose: () => void; kind?: 'mine' | 'reference'; sectionId?: string }) {
  const c = useContent();
  const sections = byOrder(live(c.sections).filter((s) => s.formId === formId));
  const [sectionId, setSectionId] = useState(sec0 || '');
  const [title, setTitle] = useState(pending.name || (kind === 'mine' ? `${formName} run` : 'Shown in full'));
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [err, setErr] = useState(checkInput(pending.blob, pending.seconds) || '');
  const [shrinking, setShrinking] = useState<number | null>(null);
  const [made, setMade] = useState<{ blob: Blob; seconds?: number; info: string } | null>(null);
  const [url] = useState(() => URL.createObjectURL(pending.blob));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const busy = shrinking !== null || (!!prog && prog[0] < prog[1] && !err);
  const save = async () => {
    setErr('');
    try {
      // 1. Make it smaller on this device (once — a retried upload reuses the smaller copy).
      let ready = made;
      if (!ready) {
        setShrinking(0);
        const { shrinkVideo } = await import('../shrink'); // loaded only when a video is saved
        const r = await shrinkVideo(pending.blob, (p) => setShrinking(p));
        setShrinking(null);
        ready = 'blob' in r
          ? { blob: r.blob, seconds: pending.seconds ?? r.seconds, info: `Made smaller: ${niceBytes(pending.blob.size)} → ${niceBytes(r.blob.size)}` }
          : { blob: pending.blob, seconds: pending.seconds, info: `Kept as it is (${r.skipped})` };
        setMade(ready);
      }
      const tooBig = checkSize(ready.blob);
      if (tooBig) throw new Error(ready.blob === pending.blob ? `${tooBig} It could not be made smaller on this device (${ready.info.replace(/^Kept as it is \(|\)$/g, '')}).` : tooBig);
      // 2. Upload.
      const order = 1 + Math.max(0, ...formVideos(c, formId, 'reference').filter((v) => (v.sectionId || '') === (sectionId || '')).map((v) => v.order ?? 0));
      await uploadVideo(ready.blob, { formId, title: title.trim() || `${formName} run`, date, note: note.trim(), seconds: ready.seconds, kind, sectionId: sectionId || undefined, order }, (d, t) => setProg([d, t]));
      onClose();
    } catch (e: any) {
      setShrinking(null);
      setErr(e?.message || 'The upload did not finish — check the connection and try again.');
      setProg(null);
    }
  };
  return (
    <div class="sheetback" onClick={() => !busy && onClose()}>
      <div class="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>Save this video</h2>
        <video class="preview" src={url} controls playsInline />
        <p class="muted small">
          {niceBytes(pending.blob.size)}
          {pending.seconds ? ` · ${niceSeconds(pending.seconds)}` : ''} — made smaller on this device (720p), then kept in your private store.
        </p>
        {made && <p class="muted small shrunk">{made.info}</p>}
        <label class="field">
          <span>Title</span>
          <input value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
        </label>
        {kind === 'reference' && (
          <label class="field">
            <span>Section</span>
            <select value={sectionId} onChange={(e) => setSectionId((e.target as HTMLSelectElement).value)}>
              <option value="">— not in a section —</option>
              {sections.map((s) => (
                <option value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        )}
        <label class="field">
          <span>Date</span>
          <input type="date" value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          <span>Note (optional)</span>
          <textarea rows={2} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
        </label>
        {shrinking !== null && (
          <div class="progress" aria-label="Making it smaller">
            <i style={{ width: `${100 * shrinking}%` }} />
            <span class="small">Making it smaller… {Math.round(100 * shrinking)}% — keep this page open</span>
          </div>
        )}
        {prog && (
          <div class="progress" aria-label="Upload progress">
            <i style={{ width: `${(100 * prog[0]) / prog[1]}%` }} />
            <span class="small">
              Uploading… {Math.round((100 * prog[0]) / prog[1])}% — keep this page open
            </span>
          </div>
        )}
        {err && <p class="err small">{err}</p>}
        <div class="actions">
          <button class="btn" disabled={busy} onClick={onClose}>
            Discard
          </button>
          <span class="grow" />
          <button class="btn primary" disabled={busy || !!checkInput(pending.blob, pending.seconds)} onClick={() => void save()}>
            Save video
          </button>
        </div>
      </div>
    </div>
  );
}

export function Player({ v, onClose }: { v: Video; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [prog, setProg] = useState<[number, number]>([0, v.parts]);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    loadVideo(v, (d, t) => alive && setProg([d, t]))
      .then((u) => alive && setUrl(u))
      .catch((e) => alive && setErr(e?.message || 'The video could not be loaded.'));
    return () => void (alive = false);
  }, [v.id]);
  return (
    <div class="viewer" role="dialog" aria-label="Video">
      <div class="viewerimg">
        {url ? <video src={url} controls autoPlay playsInline /> : <p class="recerr">{err || `Loading the video… ${Math.round((100 * prog[0]) / Math.max(prog[1], 1))}%`}</p>}
      </div>
      <div class="viewercap">
        <div>{v.title}</div>
        {v.note && <div class="muted small">{v.note}</div>}
        <div class="actions">
          <button
            class="btn danger"
            onClick={() => {
              if (confirm(`Delete "${v.title}"? It is removed from the private store and every device.`)) {
                void deleteVideo(v);
                onClose();
              }
            }}
          >
            Delete
          </button>
          <span class="grow" />
          <button class="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
