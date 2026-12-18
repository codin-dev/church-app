import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type KeyboardEventHandler } from 'react';

interface Props {
  children: ReactNode;
  onScroll: () => void;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
}

export default function ScrollableMenu({ children, onScroll, onKeyDown }: Props) {
  const list = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ above: false, below: false });

  useEffect(() => {
    const nav = list.current;
    if (!nav) return;
    function measure() {
      if (!nav) return;
      const above = nav.scrollTop > 1;
      const below = nav.scrollHeight - nav.scrollTop - nav.clientHeight > 1;
      setEdges(old => old.above === above && old.below === below ? old : { above, below });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(nav.firstElementChild!);
    nav.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      nav.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, []);

  const fade = 'linear-gradient(to bottom, ' +
    (edges.above ? 'transparent, black 44px' : 'black') + ', ' +
    (edges.below ? 'black calc(100% - 44px), transparent' : 'black') + ')';

  return (
    <div className="relative min-h-0 flex-1">
      <nav id="sidebar-links" ref={list} aria-label="Pagini" onScroll={onScroll} onKeyDown={onKeyDown}
        style={{ maskImage: fade }}
        className="h-full overflow-y-auto overscroll-contain scroll-py-12 [scrollbar-width:thin]">
        <div className="px-3 py-3">{children}</div>
      </nav>
      {(['above', 'below'] as const).map(edge => {
        if (!edges[edge]) return null;
        const up = edge === 'above';
        const Arrow = up ? ChevronUp : ChevronDown;
        return (
          <button key={edge} type="button" aria-label={up ? 'Derulează meniul în sus' : 'Derulează meniul în jos'}
            className={`absolute left-1/2 grid size-11 -translate-x-1/2 place-items-center rounded-full text-white focus-visible:outline-white ${up ? 'top-0' : 'bottom-0'}`}
            onClick={() => {
              const nav = list.current;
              if (!nav) return;
              nav.scrollBy({
                top: (up ? -1 : 1) * Math.max(48, nav.clientHeight - 96),
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              });
            }}>
            <span className="grid size-7 place-items-center rounded-full border border-white/30 bg-slate-800 shadow-md">
              <Arrow size={17} aria-hidden="true" />
            </span>
          </button>
        );
      })}
    </div>
  );
}
