import type { ChannelColor } from '../../domain/types';

/** Classi Tailwind letterali per colore del canale (servono intere per la generazione del CSS). */
export const CHANNEL_STYLE: Record<ChannelColor, { tile: string; dot: string }> = {
  casa: { tile: 'bg-casa-bg text-casa', dot: 'bg-casa' },
  sc: { tile: 'bg-sc-bg text-sc', dot: 'bg-sc' },
  ev: { tile: 'bg-ev-bg text-ev', dot: 'bg-ev' },
};
