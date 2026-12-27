import type {FillLayerSpecification, LineLayerSpecification, LngLatLike, Map} from 'maplibre-gl';

export interface FootprintOptions {
	/** Size from left to right, in metres. Default 10. */
	width?: number;
	/** Size from front to back, in metres. Default 10. */
	depth?: number;
	/** Direction the front faces, in degrees clockwise from north. Default 0. */
	bearing?: number;
	/** What it is. Shown as a label, read out by screen readers and saved in the GeoJSON. */
	name?: string;
	/** Paint properties of the area. */
	fill?: FillLayerSpecification['paint'];
	/** Paint properties of the outline. */
	line?: LineLayerSpecification['paint'];
	/** Whether pointer and arrow keys can move it. Default true. */
	draggable?: boolean;
	/** Whether the handle and the R key can turn it. Default true. */
	rotatable?: boolean;
	/** Metres per arrow key press, ten times as much with Shift. Default 0.5. */
	moveStep?: number;
	/** Degrees per press of R. Default 5. */
	rotateStep?: number;
	/** Keyboard help for screen readers. Default 'Arrow keys move, R rotates'. */
	help?: string;
}

export interface FootprintFeature {
	type: 'Feature';
	properties: {name: string; width: number; depth: number; bearing: number; center: [number, number]};
	geometry: {type: 'Polygon'; coordinates: [number, number][][]};
}

/** A rectangle with a real size in metres that can be moved and turned. Fires `select`, `move`, `rotate` and `change`. */
export class Footprint extends EventTarget {
	constructor(center: LngLatLike, options?: FootprintOptions);
	addTo(map: Map): this;
	remove(): this;
	getCenter(): [number, number];
	setCenter(center: LngLatLike): this;
	getBearing(): number;
	setBearing(bearing: number): this;
	setSize(width: number, depth: number): this;
	setName(name: string): this;
	toGeoJSON(): FootprintFeature;
	/** Selects it, as a click does. */
	focus(): this;
}
