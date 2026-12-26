import { useState } from 'react';
import { useT } from './i18n';

export interface Item {
  id: string;
  kind: 'game' | 'watch' | 'music' | 'app';
  source: string;
  title: string;
  art: string;
  color: string;
  last_played: number;
  note: string;
  art_style?: '' | 'icon';
}

const SIZES = {
  portrait: { md: 'w-[8.5rem] h-[12.75rem]', lg: 'w-[11rem] h-[16.5rem]' },
  landscape: { md: 'w-[13rem] h-[7.3rem]', lg: 'w-[16rem] h-[9rem]' },
};

/** One thing you can open. Art when there is some; otherwise its name on its own colour. */
export function Tile({ item, size = 'md', onOpen, fav }: { item: Item; size?: 'md' | 'lg'; onOpen: (i: Item) => void; fav?: boolean }) {
  const t = useT();
  const [broken, setBroken] = useState(false);
  const portrait = item.kind === 'game';
  const hasArt = !!item.art && !broken;
  const icon = hasArt && item.art_style === 'icon';
  return (
    <button
      type="button"
      data-nav
      data-item={item.id}
      onClick={() => onOpen(item)}
      className={`tile group relative shrink-0 overflow-hidden rounded-[0.9rem] text-left ${SIZES[portrait ? 'portrait' : 'landscape'][size]}`}
      style={{ background: hasArt && !icon ? 'var(--raised)' : item.color || 'var(--raised)' }}
      aria-label={`${item.title}${item.note ? `, ${item.note}` : ''}${fav ? `, ${t('rowFavourites').toLowerCase()}` : ''}`}
    >
      {icon ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-[0.5rem] bg-[linear-gradient(150deg,rgb(255_255_255/0.1),transparent_60%)] p-[0.6rem]">
          <img src={item.art} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={`${portrait ? 'h-[4rem] w-[4rem]' : 'h-[3.2rem] w-[3.2rem]'} object-contain`} />
          <span className="max-w-full truncate text-[1.05rem] font-semibold text-white">{item.title}</span>
        </span>
      ) : hasArt ? (
        <img src={item.art} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <span className={`absolute inset-0 flex items-end bg-[linear-gradient(150deg,rgb(255_255_255/0.16),transparent_55%,rgb(0_0_0/0.3))] p-[0.8rem] font-bold leading-tight text-white ${portrait ? 'text-[1.15rem]' : 'text-[1.35rem]'}`}>
          {item.title}
        </span>
      )}
      {fav && (
        <span className="absolute right-[0.45rem] top-[0.45rem] flex h-[1.5rem] w-[1.5rem] items-center justify-center rounded-full bg-black/65 text-[0.85rem] text-warn" aria-hidden="true">
          ★
        </span>
      )}
    </button>
  );
}
