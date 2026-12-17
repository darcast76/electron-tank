import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import { useIsDark } from '../../app/theme';

// Solo i controller usati: linee, barre e ciambella (research R12).
Chart.register(
  ArcElement,
  DoughnutController,
  LineController,
  LineElement,
  PointElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
);
Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
Chart.defaults.font.size = 11;

export interface ChartColors {
  text: string;
  muted: string;
  border: string;
  surface: string;
  casa: string;
  sc: string;
  ev: string;
  danger: string;
}

/**
 * Colori dei grafici per tema, allineati ai token di src/ui/theme/tokens.css. Sono costanti (non
 * letti dal CSS) così il grafico ha già i colori giusti al primo render, anche prima che la classe
 * .dark sia applicata a <html>.
 */
export const CHART_COLORS: Record<'light' | 'dark', ChartColors> = {
  light: {
    text: '#10130f',
    muted: '#5a6056',
    border: '#e0e3da',
    surface: '#ffffff',
    casa: '#4a6600',
    sc: '#3d5bff',
    ev: '#c2510a',
    danger: '#b3261e',
  },
  dark: {
    text: '#f1f3ee',
    muted: '#9ba296',
    border: '#252a25',
    surface: '#141714',
    casa: '#c8f135',
    sc: '#8ca0ff',
    ev: '#ff9a5c',
    danger: '#ff7a6e',
  },
};

/** Colori del tema corrente. */
export function useChartColors(): ChartColors {
  return CHART_COLORS[useIsDark() ? 'dark' : 'light'];
}

/** Opzioni comuni: niente legenda interna (la legenda è HTML), assi sobri, animazioni ridotte. */
export function baseOptions<T extends 'line' | 'bar'>(
  c: ChartColors,
  opts: { stacked?: boolean } = {},
): ChartOptions<T> {
  const reduce =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: reduce ? false : { duration: 300 },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: c.text,
        titleColor: c.surface,
        bodyColor: c.surface,
        displayColors: false,
      },
    },
    scales: {
      x: {
        stacked: opts.stacked,
        grid: { display: false },
        border: { color: c.border },
        ticks: { color: c.muted, maxRotation: 0, autoSkip: true },
      },
      y: {
        stacked: opts.stacked,
        grid: { color: c.border },
        border: { display: false },
        ticks: { color: c.muted, maxTicksLimit: 4 },
      },
    },
  } as unknown as ChartOptions<T>;
}

/** Colore di un canale dal suo token (data-model.md Channel.color). */
export const channelColor = (c: ChartColors, color: 'casa' | 'sc' | 'ev') => c[color];
