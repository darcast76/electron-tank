import { NavLink } from 'react-router';
import { ChartIcon, GaugeIcon, HomeIcon, ListIcon, PlusIcon } from './icons';

const item = ({ isActive }: { isActive: boolean }) =>
  `flex flex-col items-center gap-1 text-[11px] ${isActive ? 'font-bold text-text' : 'font-medium text-muted'}`;

export function BottomNav() {
  return (
    <nav
      aria-label="Navigazione principale"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-nav-bg backdrop-blur"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 14px)' }}
    >
      <div className="mx-auto grid h-[66px] max-w-md grid-cols-5 items-center px-3">
        <NavLink to="/" end className={item}>
          <HomeIcon />
          Home
        </NavLink>
        <NavLink to="/ricariche" className={item}>
          <ListIcon />
          Ricariche
        </NavLink>
        <NavLink
          to="/nuova"
          aria-label="Nuova ricarica"
          className="flex h-14 w-14 items-center justify-center justify-self-center rounded-[20px] bg-accent text-accent-ink"
        >
          <PlusIcon size={26} />
        </NavLink>
        <NavLink to="/statistiche" className={item}>
          <GaugeIcon />
          Statistiche
        </NavLink>
        <NavLink to="/grafici" className={item}>
          <ChartIcon />
          Grafici
        </NavLink>
      </div>
    </nav>
  );
}
