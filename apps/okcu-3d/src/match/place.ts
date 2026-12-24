import { cleanServer, type Place } from '@oyun/core/line';
import { ARENA } from '@sim/arena';
import { DEV_SERVER } from '../dev';

/** The arena's match server; an empty address in a build without one: then nothing online is offered. */
export const PLACE: Place = { server: cleanServer(DEV_SERVER ?? (import.meta.env.VITE_OYUN_ONLINE as string | undefined)), game: 'okcu', version: ARENA.version };
export const CARD_KEY = 'oyun:okcu-3d:card';
