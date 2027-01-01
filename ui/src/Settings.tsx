import QRCode from 'qrcode';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Btn } from './Bits';
import { Dialog, PinPad } from './Overlays';
import type { State } from './App';
import { LangContext, useT } from './i18n';
import { api } from './nav';

const SERVICES: [string, string][] = [
  ['netflix', 'Netflix'], ['youtube', 'YouTube'], ['prime', 'Prime Video'], ['disney', 'Disney+'], ['max', 'HBO Max'], ['appletv', 'Apple TV'],
  ['paramount', 'Paramount+'], ['hulu', 'Hulu'], ['crunchyroll', 'Crunchyroll'], ['twitch', 'Twitch'], ['plex', 'Plex'], ['spotify', 'Spotify'], ['ytmusic', 'YouTube Music'],
];
const REGIONS = ['AR', 'AU', 'BR', 'CA', 'CL', 'CO', 'DE', 'ES', 'FR', 'GB', 'IE', 'IN', 'IT', 'JP', 'KR', 'MX', 'NL', 'NZ', 'PE', 'PT', 'SE', 'US', 'UY'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[1.6rem] bg-white/[0.045] p-[1.6rem] ring-1 ring-white/6" aria-label={title}>
      <h2 className="mb-[0.9rem] text-[1.55rem] font-bold tracking-[-0.01em]">{title}</h2>
      {children}
    </section>
  );
}

const btn = 'rounded-full bg-white/10 px-[1.2rem] py-[0.6rem] text-[1.15rem] font-semibold disabled:opacity-40';
const field = 'focus-ring h-[2.9rem] rounded-[0.9rem] bg-white/8 px-[1rem] text-[1.15rem] outline-none';
const chip = (on: boolean) => `rounded-full px-[1rem] py-[0.42rem] text-[1.1rem] font-semibold ${on ? 'bg-accent text-accent-ink' : 'bg-white/8 text-ink/80'}`;

/** A row of choices that works with a controller: each choice is a button, the current one is filled. */
function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="mt-[0.9rem]" role="radiogroup" aria-label={label}>
      <p className="mb-[0.5rem] text-[1.15rem] font-medium">{label}</p>
      <div className="flex flex-wrap gap-[0.4rem]">
        {options.map(([v, name]) => (
          <Btn tone="none" key={String(v)} type="button" role="radio" aria-checked={value === v} data-nav onClick={() => onPick(v)} className={chip(value === v)}>
            {name}
          </Btn>
        ))}
      </div>
    </div>
  );
}

export function Settings({ state, reload, say }: { state: State; reload: () => Promise<void>; say: (t: string) => void }) {
  const t = useT();
  const [qr, setQr] = useState('');
  const [key, setKey] = useState('');
  const [update, setUpdate] = useState<{ available: boolean; reason?: string; current?: string; latest?: string; changes?: string[] } | null>(null);
  const [newName, setNewName] = useState('');
  const [items, setItems] = useState<{ id: string; title: string }[]>([]);
  const lang = useContext(LangContext);
  const [regionOpen, setRegionOpen] = useState(false);
  const country = (code: string) => {
    try {
      return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  // Parent PIN: asked once per visit to Settings, then remembered until you leave.
  const parent = useRef('');
  const [pinStep, setPinStep] = useState<null | { kind: 'check' | 'new' | 'again'; first?: string; then: (pin: string) => void }>(null);
  const [choosing, setChoosing] = useState<null | { id: string; name: string; picked: string[] }>(null);
  const [all, setAll] = useState<{ id: string; title: string; kind: string }[]>([]);
  const withParent = (then: (pin: string) => void) => {
    if (parent.current) return then(parent.current);
    setPinStep({ kind: state.settings.parent_pin_set ? 'check' : 'new', then });
  };
  const pinSubmit = async (pin: string): Promise<string | null> => {
    const step = pinStep!;
    const code = (e: unknown) => ((e as { data?: { code?: string } }).data?.code === 'locked' ? t('parentPinLocked') : t('parentPinWrong'));
    if (step.kind === 'new') {
      setPinStep({ ...step, kind: 'again', first: pin });
      return null;
    }
    if (step.kind === 'again') {
      if (pin !== step.first) {
        setPinStep({ ...step, kind: 'new', first: undefined });
        return t('parentPinMismatch');
      }
      try {
        await api('/api/parent', { action: 'set', pin, current: parent.current || undefined });
      } catch (e) {
        return code(e);
      }
      say(t('parentPinSet'));
      await reload();
    } else {
      try {
        await api('/api/parent', { action: 'check', pin });
      } catch (e) {
        return code(e);
      }
    }
    parent.current = pin;
    setPinStep(null);
    step.then(pin);
    return null;
  };
  const kidOp = async (body: Record<string, unknown>) => {
    try {
      await api('/api/profiles', { ...body, parent: parent.current });
    } catch {
      parent.current = '';
      say(t('didntWork'));
    }
    await reload();
  };
  const openChooser = (p: { id: string; name: string; allowed?: string[] }) =>
    withParent(async () => {
      const l = await api<{ items: { id: string; title: string; kind: string }[] }>('/api/library').catch(() => ({ items: [] }));
      setAll(l.items);
      setChoosing({ id: p.id, name: p.name, picked: p.allowed ?? [] });
    });
  useEffect(() => {
    QRCode.toDataURL(state.remote_url, { margin: 1, width: 240, color: { dark: '#0b0d12', light: '#ffffff' } }).then(setQr);
  }, [state.remote_url]);
  const s = state.settings;
  useEffect(() => {
    if (s.hidden.length) api<{ items: { id: string; title: string }[] }>('/api/library').then((l) => setItems(l.items)).catch(() => {});
  }, [s.hidden.length]);
  const save = async (patch: Record<string, unknown>, msg = t('saved')) => {
    try {
      await api('/api/settings', patch);
      await reload();
      say(msg);
    } catch (e) {
      say((e as Error).message);
    }
  };

  return (
    <div className="grid grid-cols-2 items-start gap-[1.4rem] px-[3.6rem] pb-[2rem]">
      <Section title={t('sPhone')}>
        <div className="flex gap-[1.2rem]">
          {qr ? <img src={qr} alt="" className="h-[9rem] w-[9rem] rounded-[0.7rem]" /> : <div className="h-[9rem] w-[9rem] rounded-[0.7rem] bg-raised" />}
          <div className="min-w-0">
            <p className="text-[1rem] text-muted">{t('sScan')}</p>
            <p className="num mt-[0.15rem] break-all text-[1.05rem]">{state.remote_url}</p>
            <p className="mt-[0.7rem] text-[1rem] text-muted">{t('pin')}</p>
            <p className="num text-[2.6rem] font-bold tracking-[0.2em]">{state.pin ?? '······'}</p>
          </div>
        </div>
        <p className={`mt-[0.8rem] text-[1rem] ${state.input ? 'text-good' : 'text-warn'}`}>{state.input ? t('inputReady') : t('inputPreview')}</p>
        <Btn tone="none" data-nav data-nav-default className={`${btn} mt-[0.8rem]`} onClick={() => save({ new_pin: true }, t('newPinDone'))}>{t('newPin')}</Btn>
      </Section>

      <Section title={t('sLook')}>
        <Choice label={t('language')} value={s.language} options={[['auto', t('langAuto')], ['en', 'English'], ['es', 'Español']]} onPick={(v) => save({ language: v })} />
        <Choice label={t('textSize')} value={s.text_size} options={[[1, t('sizeStandard')], [1.2, t('sizeLarge')], [1.4, t('sizeLargest')]]} onPick={(v) => save({ text_size: v })} />
        <Choice label={t('buttons')} value={s.button_labels} options={[['auto', t('btnAuto')], ['xbox', 'Xbox'], ['playstation', 'PlayStation'], ['nintendo', 'Nintendo'], ['keyboard', t('btnKeyboard')]]} onPick={(v) => save({ button_labels: v })} />
        <Choice label={t('sounds')} value={s.sounds === false ? 'off' : 'on'} options={[['on', t('on')], ['off', t('off')]]} onPick={(v) => save({ sounds: v === 'on' })} />
        <Choice label={t('idle')} value={s.idle_minutes} options={[[0, t('idleOff')], [5, t('minutes', { n: 5 })], [10, t('minutes', { n: 10 })], [30, t('minutes', { n: 30 })]]} onPick={(v) => save({ idle_minutes: v })} />
      </Section>

      <Section title={t('sStreaming')}>
        <div className="flex items-center justify-between gap-[1rem]">
          <span className="text-[1.05rem]">{t('country')}</span>
          {/* Not a <select>: a controller can't work the browser's own drop-down list. */}
          <Btn tone="none" data-nav className={btn} onClick={() => setRegionOpen(true)}>{country(s.region)}</Btn>
        </div>
        {regionOpen && (
          <Dialog label={t('country')} wide>
            <h2 className="mb-[0.8rem] text-[1.5rem] font-bold">{t('country')}</h2>
            <div className="flex flex-wrap gap-[0.4rem]">
              {[...REGIONS].sort((a, b) => country(a).localeCompare(country(b), lang)).map((r) => (
                <Btn tone="none" key={r} type="button" role="radio" aria-checked={s.region === r} data-nav className={chip(s.region === r)} onClick={() => { setRegionOpen(false); save({ region: r }); }}>
                  {country(r)}
                </Btn>
              ))}
            </div>
            <Btn tone="none" data-nav className={`${btn} mt-[1rem]`} onClick={() => setRegionOpen(false)}>{t('cancel')}</Btn>
          </Dialog>
        )}
        <div className="mt-[1rem]">
          <p className="text-[1.05rem]">{t('tmdbKey')} {s.tmdb_key_set && <span className="text-[1.05rem] text-good">· {t('tmdbSet')}</span>}</p>
          <p className="text-[1.05rem] text-muted">{t('tmdbHelp')}</p>
          <div className="mt-[0.4rem] flex gap-[0.4rem]">
            <input data-nav className={`${field} min-w-0 flex-1`} value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.tmdb_key_set ? t('replaceKey') : t('pasteKey')} aria-label={t('tmdbKey')} autoComplete="off" spellCheck={false} />
            <Btn tone="none" data-nav className={btn} disabled={!key.trim()} onClick={() => save({ tmdb_key: key.trim() }).then(() => setKey(''))}>{t('save')}</Btn>
          </div>
        </div>
        <p className="mt-[1rem] text-[1.05rem]">{t('servicesOnHome')}</p>
        <div className="mt-[0.4rem] flex flex-wrap gap-[0.4rem]">
          {SERVICES.map(([id, name]) => {
            const on = s.services.includes(id);
            return (
              <Btn tone="none" key={id} type="button" data-nav aria-pressed={on} onClick={() => save({ services: on ? s.services.filter((x) => x !== id) : [...s.services, id] })} className={chip(on)}>
                {name}
              </Btn>
            );
          })}
        </div>
        {s.services.includes('youtube') && !state.vacuumtube && <p className="mt-[0.8rem] max-w-[48rem] text-[1.05rem] text-muted">{t('vacuumTip')}</p>}
      </Section>

      <Section title={t('sTv')}>
        <p className="text-[1rem] text-muted">{state.cec ? t('cecOn', { backend: state.cec }) : t('cecOff')}</p>
        <div className="mt-[0.8rem] flex gap-[0.6rem]">
          <Btn tone="none" data-nav className={btn} disabled={!state.cec} onClick={async () => say((await api<{ ok: boolean; message?: string }>('/api/cec', { action: 'on' })).message ?? t('sent'))}>{t('tvOn')}</Btn>
          <Btn tone="none" data-nav className={btn} disabled={!state.cec} onClick={async () => say((await api<{ ok: boolean; message?: string }>('/api/cec', { action: 'standby' })).message ?? t('sent'))}>{t('tvOff')}</Btn>
        </div>
      </Section>

      <Section title={t('sProfiles')}>
        <div className="space-y-[0.4rem]">
          {s.profiles.map((p) => (
            <div key={p.id} className="rounded-[0.8rem] bg-raised px-[0.8rem] py-[0.4rem]">
              <div className="flex items-center gap-[0.7rem]">
                <span className="h-[1.6rem] w-[1.6rem] shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[1.1rem]">{p.name}</span>
                <Btn tone="none" role="switch" aria-checked={!!p.kid} data-nav className={`${chip(!!p.kid)} shrink-0`} aria-label={`${t('kidProfile')}: ${p.name}`} onClick={() => withParent(() => kidOp({ action: 'kid', id: p.id, on: !p.kid }))}>
                  {t('kidProfile')}
                </Btn>
                {s.profiles.length > 1 && (
                  <Btn tone="none" data-nav className="shrink-0 rounded-[0.6rem] px-[0.7rem] py-[0.2rem] text-[1rem] text-muted" aria-label={`${t('remove')} ${p.name}`} onClick={() => (p.kid ? withParent(() => kidOp({ action: 'delete', id: p.id })) : api('/api/profiles', { action: 'delete', id: p.id }).then(reload))}>
                    {t('remove')}
                  </Btn>
                )}
              </div>
              {p.kid && (
                <Btn tone="none" data-nav className="mb-[0.2rem] ml-[2.3rem] mt-[0.3rem] rounded-[0.6rem] bg-surface px-[0.8rem] py-[0.3rem] text-[1rem]" onClick={() => openChooser(p)}>
                  {t('kidChoose', { name: p.name })} <span className="text-muted">({t('kidChosen', { n: (p.allowed ?? []).length })})</span>
                </Btn>
              )}
            </div>
          ))}
        </div>
        <div className="mt-[0.6rem] flex gap-[0.4rem]">
          <input data-nav className={`${field} min-w-0 flex-1`} value={newName} maxLength={24} onChange={(e) => setNewName(e.target.value)} placeholder={t('name')} aria-label={t('name')} />
          <Btn tone="none" data-nav className={btn} disabled={!newName.trim()} onClick={async () => { await api('/api/profiles', { action: 'add', name: newName.trim() }); setNewName(''); await reload(); say(t('profileAdded')); }}>
            {t('addProfile')}
          </Btn>
        </div>
        <p className="mt-[0.6rem] text-[1.05rem] text-muted">{t('profilesHelp')}</p>
        <p className="mt-[0.4rem] max-w-[48rem] text-[1.05rem] text-muted">{t('kidHelp')}</p>
        {s.parent_pin_set && (
          <Btn tone="none" data-nav className={`${btn} mt-[0.6rem]`} onClick={() => withParent(() => setPinStep({ kind: 'new', then: () => {} }))}>
            {t('parentPinChange')}
          </Btn>
        )}
        {pinStep && (
          <PinPad
            key={pinStep.kind}
            title={t(pinStep.kind === 'check' ? 'parentPinEnter' : pinStep.kind === 'new' ? 'parentPinNew' : 'parentPinAgain')}
            onCancel={() => setPinStep(null)}
            onSubmit={pinSubmit}
          />
        )}
        {choosing && (
          <Dialog label={t('kidChoose', { name: choosing.name })} wide>
            <h2 className="mb-[0.8rem] text-[1.5rem] font-bold">{t('kidChoose', { name: choosing.name })}</h2>
            <div className="flex flex-wrap gap-[0.4rem]">
              {all.map((it) => {
                const on = choosing.picked.includes(it.id);
                return (
                  <Btn tone="none" key={it.id} type="button" data-nav aria-pressed={on} className={chip(on)} onClick={() => setChoosing({ ...choosing, picked: on ? choosing.picked.filter((x) => x !== it.id) : [...choosing.picked, it.id] })}>
                    {it.title}
                  </Btn>
                );
              })}
            </div>
            <div className="mt-[1rem] flex gap-[0.5rem]">
              <Btn tone="none" data-nav className="rounded-[0.8rem] bg-accent px-[1rem] py-[0.55rem] text-[1.05rem] font-semibold text-accent-ink" onClick={async () => { const c = choosing; setChoosing(null); await kidOp({ action: 'allow', id: c.id, items: c.picked }); say(t('saved')); }}>
                {t('save')}
              </Btn>
              <Btn tone="none" data-nav className={btn} onClick={() => setChoosing(null)}>{t('cancel')}</Btn>
            </div>
          </Dialog>
        )}
      </Section>

      <Section title={t('sHidden')}>
        {s.hidden.length ? (
          <div className="flex flex-wrap gap-[0.4rem]">
            {s.hidden.map((id) => (
              <Btn tone="none" key={id} type="button" data-nav className={btn} onClick={() => save({ hidden: s.hidden.filter((x) => x !== id) })}>
                {t('show')}: {items.find((i) => i.id === id)?.title ?? id}
              </Btn>
            ))}
          </div>
        ) : (
          <p className="text-[1rem] text-muted">{t('noneHidden')}</p>
        )}
      </Section>

      <Section title={t('sUpdates')}>
        <p className="text-[1rem] text-muted">Couch {state.version}</p>
        {update && (
          <div className="mt-[0.4rem] text-[1.05rem]" aria-live="polite">
            {update.available ? (
              <>
                <p className="text-good">{t('updateReady', { v: update.latest ?? '' })}</p>
                <ul className="mt-[0.2rem] list-disc pl-[1.2rem] text-[1.05rem] text-muted">{update.changes?.slice(0, 5).map((c) => <li key={c}>{c.replace(/^\w+ /, '')}</li>)}</ul>
              </>
            ) : (
              <p>{update.reason ?? t('upToDate', { v: update.current ?? '' })}</p>
            )}
          </div>
        )}
        <div className="mt-[0.8rem] flex gap-[0.6rem]">
          <Btn tone="none" data-nav className={btn} onClick={async () => setUpdate(await api('/api/update'))}>{t('checkUpdates')}</Btn>
          {update?.available && (
            <Btn tone="none" data-nav className="rounded-[0.8rem] bg-accent px-[1rem] py-[0.55rem] text-[1.05rem] font-semibold text-accent-ink" onClick={async () => { const r = await api<{ ok: boolean; message: string }>('/api/update', {}); say(r.ok ? t('updating') : r.message); }}>
              {t('updateNow')}
            </Btn>
          )}
        </div>
      </Section>

      <Section title={t('sSystem')}>
        <Btn tone="none" data-nav className={btn} onClick={async () => { const r = await api<{ count: number }>('/api/rescan', {}); await reload(); say(t('found', { n: r.count })); }}>
          {t('rescan')}
        </Btn>
        <p className="mt-[0.8rem] text-[1.05rem] text-muted">
          {t('aboutLayer')} {state.demo && t('aboutSim')}
        </p>
      </Section>
    </div>
  );
}

