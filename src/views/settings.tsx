import { useEffect, useState } from 'preact/hooks';
import { cachedCount, clearPictures } from '../images';
import { live } from '../model';
import { getConn, getContent, OWNER, REPO, setConn, syncNow, useContent, useSyncStatus } from '../store';

function KeyForm() {
  const [t, setT] = useState('');
  return (
    <form
      class="keyform"
      onSubmit={(e) => {
        e.preventDefault();
        if (t.trim()) setConn(t.trim());
      }}
    >
      <label class="field">
        <span>Access key</span>
        <input type="password" autoComplete="off" placeholder="github_pat_…" value={t} onInput={(e) => setT((e.target as HTMLInputElement).value)} />
      </label>
      <button class="btn primary" type="submit">
        Connect
      </button>
    </form>
  );
}

export function Connect() {
  return (
    <div class="page narrow">
      <h1>Martial arts</h1>
      <p>Your forms, corrections and pictures are kept in your private store, not in the app. Paste your access key once on this device to open them.</p>
      <KeyForm />
      <p class="muted small">
        The key opens only the private store <b>{OWNER}/{REPO}</b>. It stays on this device.
      </p>
    </div>
  );
}

export function Settings() {
  const c = useContent();
  const st = useSyncStatus();
  const conn = getConn();
  const [pics, setPics] = useState(0);
  useEffect(() => void cachedCount().then(setPics), []);
  const backup = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(getContent(), null, 1)], { type: 'application/json' }));
    a.download = `martial-arts-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  return (
    <div class="page narrow">
      <h1>Settings</h1>
      <section class="card">
        <h2>Private store</h2>
        {conn ? (
          <>
            <p>
              Connected to <b>{REPO}</b>. {st.kind === 'ok' ? 'Everything is saved.' : st.kind === 'error' ? st.message : st.kind === 'offline' ? 'Offline — saves when back online.' : 'Saving…'}
            </p>
            <div class="actions">
              <button class="btn" onClick={() => void syncNow()}>
                Sync now
              </button>
              <button
                class="btn danger"
                onClick={() => {
                  if (confirm('Disconnect this device? Your content stays in the private store.')) setConn(null);
                }}
              >
                Disconnect
              </button>
            </div>
          </>
        ) : (
          <KeyForm />
        )}
      </section>
      <section class="card">
        <h2>On this device</h2>
        <p>
          {live(c.forms).length} forms · {live(c.lessons).length} lessons · {live(c.notes).length} notes · {pics} pictures kept for offline use
        </p>
        <div class="actions">
          <button class="btn" onClick={backup}>
            Download a backup
          </button>
          <button
            class="btn"
            onClick={() =>
              void clearPictures().then(() => {
                setPics(0);
              })
            }
          >
            Clear stored pictures
          </button>
        </div>
      </section>
      <p class="muted small">Version {__BUILD_DATE__}</p>
    </div>
  );
}
