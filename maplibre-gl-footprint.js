/*!
 * maplibre-gl-footprint 1.0.0
 * Rectangles with a real size in metres that you can move and turn on a MapLibre GL JS map.
 * (c) 2026 Akari Events, https://www.akari-events.de/en/ - MIT License
 */
const rad = Math.PI / 180;
const arrows = {ArrowUp: [0, 1], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowLeft: [-1, 0]};
const prefix = 'footprint-';
let count = 0;

const defaults = {
	width: 10,
	depth: 10,
	bearing: 0,
	name: '',
	draggable: true,
	rotatable: true,
	moveStep: 0.5,
	rotateStep: 5,
	help: 'Arrow keys move, R rotates'
};
const defaultFill = {'fill-color': '#ffd21f', 'fill-opacity': 0.85};
const defaultLine = {'line-color': '#17191b', 'line-width': 2};

const toPair = c => (Array.isArray(c) ? [c[0], c[1]] : [c.lng ?? c.lon, c.lat]);

// metres per degree of longitude and latitude, on the WGS 84 ellipsoid
function scale(lat) {
	const w = Math.sqrt(1 - 0.00669438 * Math.sin(lat * rad) ** 2);
	return [6378137 * Math.cos(lat * rad) * rad / w, 6335439.327 * rad / w ** 3];
}

// the position that lies the given metres to the east and north
function offset([lng, lat], east, north) {
	const [x, y] = scale(lat);
	return [lng + east / x, lat + north / y];
}

// the direction from one position to another, in degrees clockwise from north
function direction([lng, lat], to) {
	const [x, y] = scale(lat);
	return Math.atan2((to[0] - lng) * x, (to[1] - lat) * y) / rad;
}

const normalize = degrees => (degrees % 360 + 360) % 360;

export class Footprint extends EventTarget {

	constructor(center, options) {
		super();
		this.options = {...defaults, ...options};
		this._id = prefix + ++count;
		this._center = toPair(center);
		this._bearing = normalize(this.options.bearing);

		this._draw = this._draw.bind(this);
		this._place = this._place.bind(this);
		this._onDown = this._onDown.bind(this);

		// the label is also what takes the keyboard focus, as shapes on the canvas can't
		const label = this._label = document.createElement('div');
		label.className = 'maplibregl-footprint';
		label.style.cssText = 'position:absolute;top:0;left:0;min-width:12px;min-height:12px;pointer-events:none;white-space:nowrap;' +
			'font:600 13px/1.2 system-ui,sans-serif;color:#17191b;text-align:center';
		label.addEventListener('keydown', e => this._onKeyDown(e));
		label.addEventListener('focus', () => this._select(true));
		label.addEventListener('blur', () => this._select(false));

		// with its bottom edge in the middle of the front edge: a stem and a round knob
		const handle = this._handle = document.createElement('div');
		const color = {...defaultLine, ...this.options.line}['line-color'];
		handle.className = 'maplibregl-footprint-handle';
		handle.style.cssText = `position:absolute;top:-40px;left:-16px;width:32px;height:40px;transform-origin:50% 100%;cursor:grab;touch-action:none;
			background:radial-gradient(circle at 16px 16px,#fff 5px,${color} 6px 8px,transparent 9px),linear-gradient(${color},${color}) 50% 100%/2px 16px no-repeat`;
		handle.hidden = true;
		handle.addEventListener('pointerdown', e => this._onHandleDown(e));
		// the map must not pan, and the focus stays on the label
		for (const type of ['mousedown', 'touchstart', 'click', 'dblclick']) {
			handle.addEventListener(type, e => { e.stopPropagation(); if (type === 'mousedown') { e.preventDefault(); } }, {passive: type !== 'mousedown'});
		}
		this._describe();
	}

	addTo(map) {
		this.remove();
		this._map = map;
		try { this._draw(); } catch { /* the style is still loading, style.load draws it */ }
		map.on('style.load', this._draw); // also after setStyle(), which removes sources and layers
		map.on('move', this._place);
		map.on('resize', this._place);
		map.getCanvasContainer().append(this._label, this._handle);

		if (this.options.draggable) {
			map.on('mousedown', this._id, this._onDown);
			map.on('touchstart', this._id, this._onDown);
			map.on('mouseenter', this._id, this._onEnter = () => { map.getCanvas().style.cursor = 'move'; });
			map.on('mouseleave', this._id, this._onLeave = () => { map.getCanvas().style.cursor = ''; });
		}
		this._place();
		return this;
	}

	remove() {
		const map = this._map;
		if (!map) { return this; }

		this._endDrag?.();
		if (this.options.draggable) {
			map.off('mousedown', this._id, this._onDown);
			map.off('touchstart', this._id, this._onDown);
			map.off('mouseenter', this._id, this._onEnter);
			map.off('mouseleave', this._id, this._onLeave);
			map.getCanvas().style.cursor = '';
		}
		map.off('style.load', this._draw);
		map.off('move', this._place);
		map.off('resize', this._place);
		this._label.remove();
		this._handle.remove();
		if (map.getSource(this._id)) {
			map.removeLayer(`${this._id}-line`);
			map.removeLayer(this._id);
			map.removeSource(this._id);
		}
		this._map = undefined;
		return this;
	}

	getCenter() {
		return [...this._center];
	}

	setCenter(center) {
		this._center = toPair(center);
		return this._update('move');
	}

	getBearing() {
		return this._bearing;
	}

	setBearing(bearing) {
		this._bearing = normalize(bearing);
		return this._update('rotate');
	}

	setSize(width, depth) {
		Object.assign(this.options, {width, depth});
		this._describe();
		return this._update();
	}

	setName(name) {
		this.options.name = name;
		this._describe();
		return this._update();
	}

	toGeoJSON() {
		const {name, width, depth} = this.options,
		ring = [[-1, 1], [-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => this._at(x, y));
		return {
			type: 'Feature',
			properties: {name, width, depth, bearing: this._bearing, center: this.getCenter()},
			geometry: {type: 'Polygon', coordinates: [ring]}
		};
	}

	focus() {
		this._label.focus({preventScroll: true});
		return this;
	}

	// a point of the rectangle: x to the right, y to the front, both from -1 to 1
	_at(x, y) {
		const right = x * this.options.width / 2, front = y * this.options.depth / 2,
		sin = Math.sin(this._bearing * rad), cos = Math.cos(this._bearing * rad);
		return offset(this._center, right * cos + front * sin, front * cos - right * sin);
	}

	_draw() {
		const map = this._map;
		if (map.getSource(this._id)) { return; }
		map.addSource(this._id, {type: 'geojson', data: this.toGeoJSON(), tolerance: 0});
		map.addLayer({id: this._id, source: this._id, type: 'fill', paint: {...defaultFill, ...this.options.fill}});
		map.addLayer({id: `${this._id}-line`, source: this._id, type: 'line', layout: {'line-join': 'round'}, paint: {...defaultLine, ...this.options.line}});
	}

	_update(type) {
		this._map?.getSource(this._id)?.setData(this.toGeoJSON());
		this._place();
		if (type) { this.dispatchEvent(new Event(type)); }
		return this;
	}

	_place() {
		const map = this._map;
		if (!map) { return; }
		const center = map.project(this._center), front = map.project(this._at(0, 1)),
		angle = Math.atan2(front.x - center.x, center.y - front.y) / rad;
		this._label.style.transform = `translate(${center.x}px,${center.y}px) translate(-50%,-50%)`;
		this._handle.style.transform = `translate(${front.x}px,${front.y}px) rotate(${angle}deg)`;
	}

	_describe() {
		const {draggable, help, name, rotatable, width, depth} = this.options, label = this._label;
		label.textContent = name;
		label.setAttribute('aria-label', `${name} ${width} \u00d7 ${depth} m`.trim());
		if (draggable || rotatable) {
			label.tabIndex = 0;
			label.setAttribute('role', 'application'); // screen readers pass the arrow keys on
			label.setAttribute('aria-description', help);
		}
	}

	_select(selected) {
		const map = this._map, line = `${this._id}-line`;
		if (selected) { this.dispatchEvent(new Event('select')); }
		this._handle.hidden = !(selected && this.options.rotatable);
		if (map?.getLayer(line)) {
			map.setPaintProperty(line, 'line-width', {...defaultLine, ...this.options.line}['line-width'] * (selected ? 2 : 1));
		}
	}

	_onDown(e) {
		const map = this._map, touch = e.type === 'touchstart',
		top = map.queryRenderedFeatures(e.point).find(feature => feature.source.startsWith(prefix));
		if (top?.source !== this._id || (touch ? e.points.length > 1 : e.originalEvent.button)) { return; }

		e.preventDefault(); // the map stays where it is
		const grabbed = [e.lngLat.lng - this._center[0], e.lngLat.lat - this._center[1]],
		[move, up] = touch ? ['touchmove', 'touchend'] : ['mousemove', 'mouseup'];
		let moved = false;

		const onMove = ({lngLat}) => {
			moved = true;
			this.setCenter([lngLat.lng - grabbed[0], lngLat.lat - grabbed[1]]);
		};
		const end = this._endDrag = () => {
			map.off(move, onMove);
			window.removeEventListener(up, end);
			this._endDrag = undefined;
			if (moved) { this.dispatchEvent(new Event('change')); }
		};
		map.on(move, onMove);
		window.addEventListener(up, end);
		// after the browser has moved the focus to the canvas
		setTimeout(() => this.focus());
	}

	_onHandleDown(e) {
		if (e.button) { return; }
		const map = this._map, handle = this._handle, container = map.getContainer(),
		pointer = ({clientX, clientY}) => {
			const box = container.getBoundingClientRect();
			return direction(this._center, map.unproject([clientX - box.left, clientY - box.top]).toArray());
		},
		grabbed = this._bearing - pointer(e);
		let moved = false;

		const onMove = event => {
			const step = event.shiftKey ? 15 : 1;
			moved = true;
			this.setBearing(Math.round((pointer(event) + grabbed) / step) * step);
		};
		const end = this._endDrag = () => {
			handle.removeEventListener('pointermove', onMove);
			handle.removeEventListener('lostpointercapture', end);
			this._endDrag = undefined;
			if (moved) { this.dispatchEvent(new Event('change')); }
		};
		handle.setPointerCapture(e.pointerId);
		handle.addEventListener('pointermove', onMove);
		handle.addEventListener('lostpointercapture', end);
	}

	_onKeyDown(e) {
		const {draggable, moveStep, rotatable, rotateStep} = this.options, arrow = arrows[e.key];

		if (e.altKey || e.ctrlKey || e.metaKey) { return; }

		if (arrow && draggable) {
			// up is up on the screen, also when the map is turned
			const step = moveStep * (e.shiftKey ? 10 : 1), turn = this._map.getBearing() * rad,
			[x, y] = arrow, sin = Math.sin(turn), cos = Math.cos(turn);
			this.setCenter(offset(this._center, (x * cos + y * sin) * step, (y * cos - x * sin) * step));
		} else if (rotatable && e.key.toLowerCase() === 'r') {
			this.setBearing(this._bearing + (e.shiftKey ? -rotateStep : rotateStep));
		} else {
			return;
		}
		e.preventDefault();
		e.stopPropagation();
		this.dispatchEvent(new Event('change'));
	}
}
