import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { APPEARANCES, MAX_COVERS, SKIN_IDS, type Appearance } from '../core';
import { PREF_TABS, type PrefTab } from './route';
import { SKINS } from './skins';
import {
  activeConfig,
  addDemoSource,
  addSource,
  go,
  hashFor,
  notify,
  reconnectSource,
  removeSource,
  setActiveSource,
  setAppearance,
  setSkin,
  settings,
  update,
  type NewSourceInput,
} from './state';
import { Icon } from './ui';

const TABS: Record<PrefTab, { label: string; icon: string }> = {
  general: { label: 'General', icon: 'gear' },
  servers: { label: 'Servers', icon: 'volume' },
  privacy: { label: 'Privacy', icon: 'heart' },
};

export function Preferences({ tab }: { tab: PrefTab }): JSX.Element {
  return (
    <div class="scroll prefs-page">
      <div class="prefs-window">
        <nav class="prefs-tabs">
          {PREF_TABS.map((t) => (
            <a key={t} class={t === tab ? 'on' : ''} href={hashFor({ name: 'preferences', tab: t })}>
              <Icon name={TABS[t].icon} size={22} />
              {TABS[t].label}
            </a>
          ))}
        </nav>
        {tab === 'general' ? <General /> : tab === 'servers' ? <Servers /> : <Privacy />}
      </div>
    </div>
  );
}

const APPEARANCE_NAMES: Record<Appearance, string> = { light: 'Light', dark: 'Dark', system: 'Match System' };

function General(): JSX.Element {
  const current = settings.value.skin;
  return (
    <section>
      <h2>Look like</h2>
      <div class="skins" role="radiogroup" aria-label="iTunes version">
        {SKIN_IDS.map((id) => {
          const s = SKINS[id];
          return (
            <button key={id} role="radio" aria-checked={current === id} class={`skin-card ${current === id ? 'on' : ''}`} data-version={id} onClick={() => setSkin(id)}>
              <span class={`preview pv-${id}`} aria-hidden="true">
                <i class="pv-bar">
                  <b />
                  <b />
                  <b />
                  <em />
                </i>
                {s.nav === 'sidebar' ? <i class="pv-side" /> : <i class="pv-tabs" />}
                <i class="pv-main" />
              </span>
              <strong>{s.name}</strong>
              <small>{s.year}</small>
              <span class="blurb">{s.blurb}</span>
            </button>
          );
        })}
      </div>
      <h2>Appearance</h2>
      <div class="segmented appearance" role="radiogroup" aria-label="Appearance">
        {APPEARANCES.map((a) => (
          <button key={a} role="radio" aria-checked={settings.value.appearance === a} class={settings.value.appearance === a ? 'on' : ''} data-appearance={a} onClick={() => setAppearance(a)}>
            {APPEARANCE_NAMES[a]}
          </button>
        ))}
      </div>
      <p class="fine">Changes apply at once.</p>
    </section>
  );
}

function Servers(): JSX.Element {
  const s = settings.value;
  const [form, setForm] = useState<NewSourceInput>({ kind: 'jellyfin', name: '', url: '', username: '', password: '', allowSelfSigned: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reconnecting, setReconnecting] = useState<string>();
  const [rePw, setRePw] = useState('');
  const set = <K extends keyof NewSourceInput>(k: K, v: NewSourceInput[K]): void => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await addSource(form);
      setForm({ ...form, password: '', name: '', url: '', username: '' });
      notify('Connected');
      go({ name: 'songs' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h2>Your servers</h2>
      {s.sources.length === 0 && <div class="status">No servers yet</div>}
      <ul class="server-list">
        {s.sources.map((c) => {
          const active = activeConfig.value?.id === c.id;
          const signedIn = c.kind === 'demo' || !!c.token || !!c.subsonicToken;
          return (
            <li key={c.id}>
              <div class="server-main">
                <strong>{c.name}</strong>
                <small>
                  {c.kind} · {c.kind === 'demo' ? 'offline sample data' : `${c.url} · ${c.username}`}
                  {!signedIn && ' · signed out'}
                </small>
              </div>
              {active ? (
                <span class="badge">In use</span>
              ) : (
                <button class="btn" onClick={() => setActiveSource(c.id)}>
                  Use
                </button>
              )}
              {c.kind !== 'demo' && (
                <button class="btn" onClick={() => setReconnecting(reconnecting === c.id ? undefined : c.id)}>
                  Sign In Again
                </button>
              )}
              <button class="btn" onClick={() => removeSource(c.id)}>
                Remove
              </button>
              {reconnecting === c.id && (
                <form
                  class="reconnect"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await reconnectSource(c.id, rePw);
                      setReconnecting(undefined);
                      setRePw('');
                      notify('Signed in');
                    } catch (err) {
                      notify((err as Error).message, 'error');
                    }
                  }}
                >
                  <input type="password" aria-label="Password" placeholder={`password for ${c.username}`} value={rePw} onInput={(e) => setRePw((e.target as HTMLInputElement).value)} />
                  <button class="btn primary" type="submit">
                    Sign In
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      {!s.sources.some((c) => c.kind === 'demo') && (
        <button class="btn" onClick={addDemoSource}>
          Add Demo Library
        </button>
      )}

      <h2>Add a server</h2>
      <form class="form" onSubmit={submit}>
        <label>
          Type
          <select value={form.kind} onChange={(e) => set('kind', (e.target as HTMLSelectElement).value as NewSourceInput['kind'])}>
            <option value="jellyfin">Jellyfin</option>
            <option value="navidrome">Navidrome</option>
          </select>
        </label>
        <label>
          Name
          <input value={form.name} onInput={(e) => set('name', (e.target as HTMLInputElement).value)} placeholder="Home server (optional)" />
        </label>
        <label>
          Address
          <input
            value={form.url}
            onInput={(e) => set('url', (e.target as HTMLInputElement).value)}
            placeholder={form.kind === 'jellyfin' ? 'http://192.168.1.10:8096' : 'http://192.168.1.10:4533'}
            required
          />
        </label>
        <label>
          Username
          <input value={form.username} onInput={(e) => set('username', (e.target as HTMLInputElement).value)} autocomplete="username" required />
        </label>
        <label>
          Password
          <input type="password" value={form.password} onInput={(e) => set('password', (e.target as HTMLInputElement).value)} autocomplete="current-password" />
        </label>
        <label class="check">
          <input type="checkbox" checked={form.allowSelfSigned} onChange={(e) => set('allowSelfSigned', (e.target as HTMLInputElement).checked)} />
          Trust a self-signed certificate for this server
        </label>
        {error && <div class="form-error">{error}</div>}
        <button class="btn primary" type="submit" disabled={busy}>
          {busy ? 'Connecting…' : 'Connect'}
        </button>
      </form>
    </section>
  );
}

function Privacy(): JSX.Element {
  const s = settings.value;
  return (
    <section>
      <h2>Privacy</h2>
      <p>
        This app talks only to the servers you add. No accounts, no analytics, no telemetry. Your password is used once to sign in and is never
        stored; only an access token is kept on this computer. Genius mixes come from your own server.
      </p>
      <p>
        Artwork you change stays on this computer ({Object.keys(s.covers).length} of {MAX_COVERS} used). Recently played songs and what Genius has
        learned from your skips are kept in this computer&apos;s settings file only.
      </p>
      <div class="buttons">
        <button class="btn" disabled={!s.recent.length} onClick={() => update((x) => (x.recent = []))}>
          Clear Recently Played
        </button>
        <button
          class="btn"
          disabled={!Object.keys(s.taste.skips).length}
          onClick={() => {
            update((x) => (x.taste.skips = {}));
            notify('Genius forgot what you skipped');
          }}
        >
          Reset Genius
        </button>
      </div>
      <p class="fine">oldSchool iTunes is an unofficial project, not affiliated with or endorsed by Apple. iTunes is a trademark of Apple Inc.</p>
    </section>
  );
}
