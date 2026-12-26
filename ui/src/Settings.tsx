import QRCode from 'qrcode';
import { useEffect, useState, type ReactNode } from 'react';
import type { State } from './App';
import { api } from './nav';

const SERVICES: [string, string][] = [
  ['netflix', 'Netflix'], ['youtube', 'YouTube'], ['prime', 'Prime Video'], ['disney', 'Disney+'], ['max', 'HBO Max'], ['appletv', 'Apple TV'],
  ['paramount', 'Paramount+'], ['hulu', 'Hulu'], ['crunchyroll', 'Crunchyroll'], ['twitch', 'Twitch'], ['plex', 'Plex'], ['spotify', 'Spotify'], ['ytmusic', 'YouTube Music'],
];
const REGIONS = ['AR', 'AU', 'BR', 'CA', 'CL', 'CO', 'DE', 'ES', 'FR', 'GB', 'IE', 'IN', 'IT', 'JP', 'KR', 'MX', 'NL', 'NZ', 'PE', 'PT', 'SE', 'US', 'UY'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl bg-surface p-7">
      <h2 className="mb-4 text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

const btn = 'rounded-xl bg-raised px-5 py-3 text-lg font-semibold';
const field = 'h-12 rounded-xl bg-raised px-4 text-lg outline-none';

export function Settings({ state, reload, say }: { state: State; reload: () => Promise<void>; say: (t: string) => void }) {
  const [qr, setQr] = useState('');
  const [key, setKey] = useState('');
  const [update, setUpdate] = useState<{ available: boolean; reason?: string; current?: string; latest?: string; changes?: string[] } | null>(null);
  const [newName, setNewName] = useState('');
  useEffect(() => {
    QRCode.toDataURL(state.remote_url, { margin: 1, width: 240, color: { dark: '#0b0d12', light: '#ffffff' } }).then(setQr);
  }, [state.remote_url]);
  const s = state.settings;
  const save = async (patch: Record<string, unknown>, msg = 'Saved') => {
    await api('/api/settings', patch);
    await reload();
    say(msg);
  };

  return (
    <div className="grid grid-cols-2 gap-6 px-14">
      <Section title="Phone as controller">
        <div className="flex gap-6">
          {qr ? <img src={qr} alt="QR code to open the phone remote" className="h-[180px] w-[180px] rounded-xl" /> : <div className="h-[180px] w-[180px] rounded-xl bg-raised" />}
          <div>
            <p className="text-muted">Scan with your phone, or open</p>
            <p className="num mt-1 break-all text-lg">{state.remote_url}</p>
            <p className="mt-4 text-muted">PIN</p>
            <p className="num text-5xl font-bold tracking-[0.2em]">{state.pin ?? '······'}</p>
          </div>
        </div>
        <p className={`mt-4 text-sm ${state.input ? 'text-good' : 'text-warn'}`}>
          {state.input ? 'Gamepad, keyboard and touchpad are ready.' : 'Phone input is in preview mode: this box hasn’t allowed virtual controllers yet. Run install.sh with sudo.'}
        </p>
        <button type="button" data-nav className={`${btn} mt-4`} onClick={() => save({ new_pin: true }, 'New PIN. Paired phones need to enter it again.')}>New PIN</button>
      </Section>

      <Section title="TV">
        <p className="text-muted">{state.cec ? `HDMI-CEC through ${state.cec}. The TV turns off when Couch sleeps and on when it wakes.` : 'No HDMI-CEC device found. Most PC graphics cards can’t control the TV; the Steam Deck dock or a USB-CEC adapter can.'}</p>
        <div className="mt-4 flex gap-3">
          <button type="button" data-nav className={btn} disabled={!state.cec} onClick={async () => say((await api<{ ok: boolean; message?: string }>('/api/cec', { action: 'on' })).message ?? 'Sent')}>Turn TV on</button>
          <button type="button" data-nav className={btn} disabled={!state.cec} onClick={async () => say((await api<{ ok: boolean; message?: string }>('/api/cec', { action: 'standby' })).message ?? 'Sent')}>Turn TV off</button>
        </div>
      </Section>

      <Section title="Streaming">
        <label className="flex items-center justify-between gap-4">
          <span className="text-lg">Country for “where to watch”</span>
          <select data-nav className={field} value={s.region} onChange={(e) => save({ region: e.target.value })}>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <div className="mt-5">
          <p className="text-lg">TMDB key {s.tmdb_key_set && <span className="text-sm text-good">· set</span>}</p>
          <p className="text-sm text-muted">Free from themoviedb.org (Settings, API). Needed to search streaming availability.</p>
          <div className="mt-2 flex gap-2">
            <input data-nav className={`${field} min-w-0 flex-1`} value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.tmdb_key_set ? 'Replace key' : 'Paste key'} aria-label="TMDB API key" />
            <button type="button" data-nav className={btn} disabled={!key.trim()} onClick={() => save({ tmdb_key: key.trim() }).then(() => setKey(''))}>Save</button>
          </div>
        </div>
        <p className="mt-5 text-lg">Services on the home screen</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SERVICES.map(([id, name]) => {
            const on = s.services.includes(id);
            return (
              <button key={id} type="button" data-nav aria-pressed={on} onClick={() => save({ services: on ? s.services.filter((x) => x !== id) : [...s.services, id] })} className={`rounded-full px-4 py-2 font-semibold ${on ? 'bg-accent text-accent-ink' : 'bg-raised text-muted'}`}>
                {name}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Profiles">
        <div className="space-y-2">
          {s.profiles.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl bg-raised px-4 py-2">
              <span className="h-8 w-8 rounded-full" style={{ background: p.color }} />
              <span className="flex-1 text-lg">{p.name}</span>
              {s.profiles.length > 1 && (
                <button type="button" data-nav className="rounded-lg px-3 py-1 text-muted" onClick={async () => { await api('/api/profiles', { action: 'delete', id: p.id }); await reload(); }}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input data-nav className={`${field} min-w-0 flex-1`} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name" aria-label="New profile name" />
          <button type="button" data-nav className={btn} disabled={!newName.trim()} onClick={async () => { await api('/api/profiles', { action: 'add', name: newName.trim() }); setNewName(''); await reload(); say('Profile added'); }}>
            Add profile
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">Profiles keep their own favourites and recently played. Steam accounts are switched in Steam.</p>
      </Section>

      <Section title="Updates">
        <p className="text-muted">Couch {state.version}</p>
        {update && (
          <div className="mt-2">
            {update.available ? (
              <>
                <p className="text-lg text-good">An update is ready ({update.latest}).</p>
                <ul className="mt-1 list-disc pl-6 text-sm text-muted">{update.changes?.slice(0, 5).map((c) => <li key={c}>{c.replace(/^\w+ /, '')}</li>)}</ul>
              </>
            ) : (
              <p>{update.reason ?? `Up to date (${update.current}).`}</p>
            )}
          </div>
        )}
        <div className="mt-4 flex gap-3">
          <button type="button" data-nav className={btn} onClick={async () => setUpdate(await api('/api/update'))}>Check for updates</button>
          {update?.available && (
            <button type="button" data-nav className={`${btn} bg-accent text-accent-ink`} onClick={async () => { const r = await api<{ ok: boolean; message: string }>('/api/update', {}); say(r.ok ? 'Updating. Couch restarts in a moment.' : r.message); }}>
              Update now
            </button>
          )}
        </div>
      </Section>

      <Section title="System">
        <div className="flex flex-wrap gap-3">
          <button type="button" data-nav className={btn} onClick={async () => { const r = await api<{ count: number }>('/api/rescan', {}); await reload(); say(`Found ${r.count} games and apps`); }}>
            Rescan library
          </button>
        </div>
        <p className="mt-4 text-sm text-muted">
          Couch is a layer over Steam, SteamOS or Bazzite, not an operating system. Games launch through their own stores; streaming apps open in your browser.
          {state.demo && ' This box is running a demo library for development.'}
        </p>
      </Section>
    </div>
  );
}
