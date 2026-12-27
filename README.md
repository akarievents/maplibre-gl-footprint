# maplibre-gl-footprint

Puts things on a [MapLibre GL JS](https://maplibre.org) map at their real size: a stage, a tent, a truck, a container, a market stall. You give the width and depth in metres, then drag the shape into place and turn it.

**[Demo](https://akarievents.github.io/maplibre-gl-footprint/)**

[![A plan of an event on Bebelplatz in Berlin on a tilted aerial photo: stage, truck, tent, bar and stalls. The stage is selected and shows its rotation handle.](demo.jpg)](https://akarievents.github.io/maplibre-gl-footprint/)

Drawing plugins let you draw a rectangle of any size. This one starts from the size, because a truck doesn't get shorter when the yard is full.

- Works with MapLibre GL JS 4, 5 and 6, no other dependencies, 4 kB gzipped
- Mouse, touch, pen and keyboard, also on turned and tilted maps
- Sizes follow the WGS 84 ellipsoid: a few millimetres off at most for a 100 m hall, a few centimetres for 500 m
- Survives `setStyle()`

There is also a [version for Leaflet](https://github.com/akarievents/leaflet-footprint).

## Use it

With a bundler:

```sh
npm install github:akarievents/maplibre-gl-footprint
```

```js
import {Map} from 'maplibre-gl';
import {Footprint} from 'maplibre-gl-footprint';

const map = new Map({
	container: 'map',
	style: 'https://tiles.openfreemap.org/styles/liberty',
	center: [13.3939, 52.5166],
	zoom: 18
});

const stage = new Footprint([13.3938, 52.5169], {
	name: 'Stage',
	width: 12,    // metres, left to right
	depth: 8,     // metres, front to back
	bearing: 176  // degrees, where the front faces
}).addTo(map);
```

Without a bundler, import the file from a CDN. It doesn't import MapLibre itself, so it also works with the global `maplibregl`:

```js
import {Footprint} from 'https://cdn.jsdelivr.net/gh/akarievents/maplibre-gl-footprint@1.0.0/maplibre-gl-footprint.js';
```

## Moving and turning

| | Pointer | Keyboard |
|---|---|---|
| Select | click or tap | `Tab` |
| Move | drag | arrow keys, half a metre. With `Shift` 5 m |
| Turn | drag the round handle in front, with `Shift` in steps of 15° | `R`, 5° clockwise. With `Shift` anticlockwise |

The handle shows up when a footprint is selected.

## Options

| Option | Default | |
|---|---|---|
| `width` | `10` | size from left to right, in metres |
| `depth` | `10` | size from front to back, in metres |
| `bearing` | `0` | where the front faces, in degrees clockwise from north |
| `name` | `''` | what it is: the label, the name for screen readers, and saved in the GeoJSON |
| `fill` | yellow | [paint properties](https://maplibre.org/maplibre-style-spec/layers/#fill) of the area, like `{'fill-color': '#0a7a45'}` |
| `line` | dark, 2 px | [paint properties](https://maplibre.org/maplibre-style-spec/layers/#line) of the outline |
| `draggable` | `true` | can be moved |
| `rotatable` | `true` | can be turned |
| `moveStep` | `0.5` | metres per arrow key press |
| `rotateStep` | `5` | degrees per press of `R` |
| `help` | `'Arrow keys move, R rotates'` | keyboard help for screen readers, for example to translate it |

The label is an element with the class `maplibregl-footprint`, so CSS can style or hide it.

## Methods

| Method | |
|---|---|
| `addTo(map)`, `remove()` | as for markers and popups |
| `getCenter()`, `setCenter(lngLat)` | position of the middle, as `[lng, lat]` |
| `getBearing()`, `setBearing(degrees)` | direction of the front |
| `setSize(width, depth)` | new size in metres |
| `setName(name)` | new label |
| `toGeoJSON()` | a GeoJSON polygon with `name`, `width`, `depth`, `bearing` and `center` in its properties |
| `focus()` | selects it, as a click does |

## Events

Footprints are ordinary event targets: `stage.addEventListener('change', …)`.

| Event | |
|---|---|
| `select` | someone selected it |
| `move` | the position changed. Fires all the time during a drag |
| `rotate` | the direction changed. Fires all the time during a drag |
| `change` | someone finished moving or turning it. The moment to save or to calculate |

## Save and restore

The properties of the GeoJSON are the options, so a plan comes back like this:

```js
const saved = JSON.stringify(stage.toGeoJSON());

const {properties} = JSON.parse(saved);
new Footprint(properties.center, properties).addTo(map);
```

## Development

`npm install`, then `npm test` runs the plugin in Chromium with MapLibre GL JS 4, 5 and 6.

## Licence

[MIT](LICENSE). Made by [Akari Events](https://www.akari-events.de/en/), event equipment rental in Berlin. The aerial photo in the demo is from the [State of Berlin](https://www.berlin.de/sen/sbw/stadtdaten/geoportal/) (dl-de/zero-2-0).
