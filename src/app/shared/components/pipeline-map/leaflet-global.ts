import * as L from 'leaflet';

/**
 * Makes sure `window.L` exists before a Leaflet plugin runs. Import this before
 * any plugin (`leaflet-fullscreen`, `leaflet-measure`, `leaflet-boundary-canvas`):
 *
 *     import '@shared/components/pipeline-map/leaflet-global';
 *     import 'leaflet-fullscreen';
 *
 * The plugins are plain scripts that read the global `L` as soon as they load.
 * Leaflet is CommonJS, so the bundler runs it only where a module first uses
 * it, and that is after the plugin scripts in the same chunk. Since the map
 * screens became lazy chunks, nothing else loads Leaflet first, and the
 * plugins failed with "L is not defined". Using Leaflet in this module's own
 * body runs it, and with it the line that sets `window.L`, ahead of them.
 */
(globalThis as { L?: typeof L }).L ??= L;
