"use strict";
// D77: is bake@bake on here? Pure: reads parsed settings objects, no files.
Object.defineProperty(exports, "__esModule", { value: true });
exports.LAYERS = exports.PLUGIN_ID = void 0;
exports.pluginEnabled = pluginEnabled;
exports.PLUGIN_ID = 'bake@bake';
// Highest priority first: a project's own local file beats its shared file, which beats the user's.
exports.LAYERS = ['local', 'project', 'user'];
// `layers` holds each settings file as parsed (anything else, or a missing file, is skipped).
function pluginEnabled(layers) {
    for (var _i = 0, LAYERS_1 = exports.LAYERS; _i < LAYERS_1.length; _i++) {
        var layer = LAYERS_1[_i];
        var s = layers[layer];
        if (!s || typeof s !== 'object')
            continue;
        var ep = s.enabledPlugins;
        if (!ep || typeof ep !== 'object')
            continue;
        var v = ep[exports.PLUGIN_ID];
        if (typeof v === 'boolean')
            return { enabled: v, layer: layer };
    }
    return { enabled: null, layer: null };
}
