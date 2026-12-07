import type { ExplorerPlugin } from '../types/plugin';

/** Types a plugin definition. Returns it unchanged; the explorer checks it when it mounts. */
export function defineExplorerPlugin<T extends ExplorerPlugin>(plugin: T): T {
  return plugin;
}
