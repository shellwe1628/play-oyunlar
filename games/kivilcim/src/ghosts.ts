import type { OyunContext } from '@oyun/core';
import { createSaveStore, type SaveOptions, type SaveStore, type StorageAdapter } from '@oyun/core/pure';
import { noGhosts, repairGhosts, type GhostSave } from './sim/ghost';
import { LEVEL_COUNT } from './sim/levels';
import { sanitizePowers } from './sim/powers';

/**
 * Ghosts live under their own key, beside the save: the save is written several times a run and
 * must stay small, a ghost only on a new best, and losing the ghosts must never cost progress.
 * At most 50 x 1600 + 3 x 6000 characters (a usual full set is about 12 KB).
 */
export const GHOST_VERSION = 1;

export function ghostOptions(storage: StorageAdapter, gameId: string): SaveOptions<GhostSave> {
  return {
    key: `oyun:${gameId}:ghosts`,
    version: GHOST_VERSION,
    defaults: () => noGhosts(LEVEL_COUNT),
    validate: (d): d is GhostSave => repairGhosts(d, LEVEL_COUNT, sanitizePowers),
    storage,
    onError: (e) => console.warn('[ghosts]', e),
  };
}

const stores = new WeakMap<StorageAdapter, SaveStore<GhostSave>>();

export function gameGhosts(ctx: OyunContext): SaveStore<GhostSave> {
  let store = stores.get(ctx.storage);
  if (!store) {
    store = createSaveStore(ghostOptions(ctx.storage, ctx.info.id));
    stores.set(ctx.storage, store);
  }
  return store;
}
