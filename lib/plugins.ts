// D77: is bake@bake on here? Pure: reads parsed settings objects, no files.

export const PLUGIN_ID = 'bake@bake'

// Highest priority first: a project's own local file beats its shared file, which beats the user's.
export const LAYERS = ['local', 'project', 'user'] as const
export type SettingsLayer = (typeof LAYERS)[number]

export interface PluginEnabled {
  // null: no layer says anything about bake.
  enabled: boolean | null
  layer: SettingsLayer | null
}

// `layers` holds each settings file as parsed (anything else, or a missing file, is skipped).
export function pluginEnabled(layers: Partial<Record<SettingsLayer, unknown>>): PluginEnabled {
  for (const layer of LAYERS) {
    const s = layers[layer]
    if (!s || typeof s !== 'object') continue
    const ep = (s as { enabledPlugins?: unknown }).enabledPlugins
    if (!ep || typeof ep !== 'object') continue
    const v = (ep as Record<string, unknown>)[PLUGIN_ID]
    if (typeof v === 'boolean') return { enabled: v, layer }
  }
  return { enabled: null, layer: null }
}
