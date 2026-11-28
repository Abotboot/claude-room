/** Claude Code plugin packaging: the plugin bundles the same hooks the installer adds. */
import { buildHooksMap } from './hooks-config';

/** "claude-*" plugin names are reserved for Anthropic, so the plugin has its own name. */
export const PLUGIN_NAME = 'pixel-room';

/** Claude Code substitutes ${CLAUDE_PLUGIN_ROOT}; dist/emit.mjs ships in the npm package. */
export const PLUGIN_COMMAND = 'node "${CLAUDE_PLUGIN_ROOT}/dist/emit.mjs"';

/** Contents of hooks/hooks.json (the file form wraps the event map in "hooks"). */
export const pluginHooksFile = () => ({ hooks: buildHooksMap(PLUGIN_COMMAND) });

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** True when settings.json enables our plugin ("pixel-room@<marketplace>": true). */
export function pluginEnabled(settings: unknown): boolean {
  if (!isObject(settings) || !isObject(settings.enabledPlugins)) return false;
  return Object.entries(settings.enabledPlugins).some(
    ([id, on]) => on === true && id.startsWith(`${PLUGIN_NAME}@`),
  );
}
