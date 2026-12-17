import { Link } from 'react-router';
import { chargeCost } from '../../domain/costs';
import { findChannel } from '../../domain/channels';
import type { Charge, HomePrice, Settings } from '../../domain/types';
import { formatEuro, formatKWh, formatKm, formatShortDate } from '../../domain/units';
import { CHANNEL_STYLE } from './channelStyle';
import { BoltIcon } from './icons';

function Badge({ tone, children }: { tone: 'warn' | 'info' | 'muted'; children: string }) {
  const cls = {
    warn: 'bg-warn-bg text-warn-text',
    info: 'bg-info-bg text-info-text',
    muted: 'bg-surface2 text-muted',
  }[tone];
  return (
    <span className={`rounded-full px-[7px] py-0.5 text-[10px] font-bold ${cls}`}>{children}</span>
  );
}

/** Riga di una ricarica negli elenchi (mockup Home e Ricariche). */
export function ChargeRow({
  charge,
  settings,
  prices,
  pending,
  last,
}: {
  charge: Charge;
  settings: Settings;
  prices: HomePrice[];
  pending: boolean;
  last: boolean;
}) {
  const channel = findChannel(settings.channels, charge.channelId);
  const style = CHANNEL_STYLE[channel?.color ?? 'sc'];
  const cost = chargeCost(charge, channel, prices, settings.defaultHomePriceE4);
  const level = charge.levelPct === null ? '' : ` · ${charge.levelPct}%`;
  const sub =
    charge.kind === 'history'
      ? formatShortDate(charge.at)
      : `${formatShortDate(charge.at)} · ${formatKm(charge.odometerKm ?? 0)} km`;

  return (
    <Link
      to={`/ricariche/${charge.id}`}
      className={`flex h-[62px] items-center gap-3 ${last ? '' : 'border-b border-border'}`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.tile}`}
      >
        <BoltIcon size={20} />
      </span>
      <span className="flex min-w-0 grow flex-col gap-[3px]">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">
            {channel?.name ?? charge.channelId}
            {level}
          </span>
          {pending && <Badge tone="warn">in attesa</Badge>}
          {charge.energySource === 'wallbox' && <Badge tone="info">wallbox</Badge>}
          {charge.kind === 'history' && <Badge tone="muted">storico</Badge>}
        </span>
        <span className="truncate text-xs text-muted">{sub}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-[3px]">
        <span className="text-[15px] font-semibold">{formatKWh(charge.energyWh)} kWh</span>
        <span className="text-xs text-muted">
          {formatEuro(cost.cents)}
          {cost.provisional ? ' · provv.' : ''}
        </span>
      </span>
    </Link>
  );
}
