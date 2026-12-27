// Runs the plugin in a real browser with MapLibre GL JS 4, 5 and 6.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {chromium} from 'playwright';

const root = new URL('../', import.meta.url), types = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css'};
const builds = {
	6: '<script type="module">import * as maplibregl from "/node_modules/maplibre-gl/dist/maplibre-gl.mjs"; run(maplibregl);</script>',
	5: '<script src="/node_modules/maplibre-gl-v5/dist/maplibre-gl.js"></script><script>run(maplibregl)</script>',
	4: '<script src="/node_modules/maplibre-gl-v4/dist/maplibre-gl.js"></script><script>run(maplibregl)</script>'
};
const page = (version, query) => `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/node_modules/maplibre-gl${version === '6' ? '' : `-v${version}`}/dist/maplibre-gl.css">
	<body style="margin:0"><button id="before">before</button><div id="map" style="width:800px;height:600px"></div><script>
	async function run({Map}) {
		const {Footprint} = await import('/maplibre-gl-footprint.js');
		const style = {version: 8, sources: {}, layers: [{id: 'background', type: 'background', paint: {'background-color': '#ddd'}}]};
		const map = new Map({container: 'map', style, center: [13.3636, 52.4572], zoom: 19, bearing: ${query.get('bearing') ?? 0}, pitch: ${query.get('pitch') ?? 0},
			fadeDuration: 0, attributionControl: false, canvasContextAttributes: {preserveDrawingBuffer: true}, preserveDrawingBuffer: true});
		const stage = new Footprint([13.3636, 52.4572], {width: 8, depth: 6, name: 'Stage', fill: {'fill-color': '#ff0000', 'fill-opacity': 1}}).addTo(map);
		const log = [];
		for (const type of ['move', 'rotate', 'change']) { stage.addEventListener(type, () => log.push(type)); }
		map.on('error', ({error}) => { throw error; });
		await map.once('idle');
		Object.assign(window, {Footprint, map, stage, log, style, ready: true});
	}</script>${builds[version]}`;

const server = createServer(async (req, res) => {
	const {pathname, searchParams} = new URL(req.url, 'http://localhost');
	if (pathname === '/') { return res.setHeader('content-type', 'text/html').end(page(searchParams.get('version'), searchParams)); }
	try {
		const body = await readFile(new URL(`.${pathname}`, root));
		res.setHeader('content-type', types[extname(pathname)] ?? 'application/octet-stream').end(body);
	} catch {
		res.writeHead(404).end();
	}
}).listen(0);

const near = (a, b, tolerance, text) => assert.ok(Math.abs(a - b) <= tolerance, `${text}: ${a} instead of ${b}`);
const browser = await chromium.launch({
	executablePath: process.env.CHROME || undefined,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});

async function open(version, query = '', options = {}) {
	const context = await browser.newContext({viewport: {width: 800, height: 640}, ...options}), tab = await context.newPage();
	tab.on('pageerror', error => { throw error; });
	await tab.goto(`http://localhost:${server.address().port}/?version=${version}${query}`);
	await tab.waitForFunction(() => window.ready);
	const state = () => tab.evaluate(async () => {
		const box = document.querySelector('#map').getBoundingClientRect(), {x, y} = map.project(stage.getCenter()),
		handle = document.querySelector('.maplibregl-footprint-handle'), knob = handle.getBoundingClientRect();
		if (!map.areTilesLoaded() || map.isMoving()) { await map.once('idle'); }
		// red pixels on the canvas: the real drawn size
		return {x: x + box.x, y: y + box.y, bearing: stage.getBearing(), view: [...map.getCenter().toArray(), map.getZoom(), map.getBearing()],
			handle: !handle.hidden, knob: [knob.x + knob.width / 2, knob.y + knob.height / 2],
			log: log.splice(0).filter((type, i, all) => type !== all[i - 1]), focus: document.activeElement?.className};
	});
	return {tab, state};
}

for (const version of Object.keys(builds)) {
	const {tab, state} = await open(version), first = await state();

	// drawn at the right size: 8 m x 6 m on the ground
	const size = await tab.evaluate(async () => {
		map.triggerRepaint();
		await map.once('idle');
		const source = map.getCanvas(), canvas = Object.assign(document.createElement('canvas'), {width: source.width, height: source.height}), context = canvas.getContext('2d');
		context.drawImage(source, 0, 0);
		const {data} = context.getImageData(0, 0, canvas.width, canvas.height), xs = [], ys = [];
		for (let i = 0; i < data.length; i += 4) {
			if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) { xs.push(i / 4 % canvas.width); ys.push(Math.floor(i / 4 / canvas.width)); }
		}
		const range = list => list.reduce((a, b) => Math.max(a, b), 0) - list.reduce((a, b) => Math.min(a, b), 1e9) + 1;
		const metres = 40075016.686 * Math.cos(52.4572 * Math.PI / 180) / 2 ** map.getZoom() / 512;
		return [range(xs) * metres, range(ys) * metres, metres];
	});
	near(size[0], 8, 4 * size[2], 'drawn width'); // the outline covers a pixel on each side
	near(size[1], 6, 4 * size[2], 'drawn depth');

	// a click selects and doesn't move
	await tab.mouse.click(first.x + 10, first.y + 12);
	await tab.waitForTimeout(50);
	let now = await state();
	assert.deepEqual([now.log, now.handle, now.focus], [[], true, 'maplibregl-footprint']);
	near(now.x, first.x, 0.01, 'stays');

	// dragging moves by the pointer distance, not the map
	await tab.mouse.move(first.x + 10, first.y + 12);
	await tab.mouse.down();
	await tab.mouse.move(first.x + 60, first.y + 52, {steps: 5});
	await tab.mouse.up();
	now = await state();
	near(now.x - first.x, 50, 0.5, 'moved right');
	near(now.y - first.y, 40, 0.5, 'moved down');
	assert.deepEqual([now.log, now.view], [['move', 'change'], first.view]);

	// the handle turns it, with Shift in steps of 15 degrees
	await tab.mouse.move(now.x, now.knob[1] - 4);
	await tab.mouse.down();
	await tab.mouse.move(now.x + 100, now.y, {steps: 8});
	await tab.keyboard.down('Shift');
	await tab.mouse.move(now.x + 100, now.y + 90, {steps: 3});
	await tab.keyboard.up('Shift');
	await tab.mouse.up();
	let turned = await state();
	assert.equal(turned.bearing, 135);
	assert.deepEqual([turned.log, turned.handle, turned.view], [['rotate', 'change'], true, first.view]);

	// a click on the map takes the handle away
	await tab.mouse.click(30, 610);
	assert.equal((await state()).handle, false);

	// keyboard
	await tab.focus('#before');
	for (let i = 0; i < 4 && (await state()).focus !== 'maplibregl-footprint'; i++) { await tab.keyboard.press('Tab'); }
	assert.equal((await state()).focus, 'maplibregl-footprint');
	const from = await tab.evaluate(() => stage.getCenter());
	await tab.keyboard.press('ArrowUp');
	await tab.keyboard.press('Shift+ArrowRight');
	await tab.keyboard.press('r');
	const to = await tab.evaluate(() => stage.getCenter());
	near((to[1] - from[1]) * 111266, 0.5, 0.005, 'half a metre north');
	near((to[0] - from[0]) * 67992, 5, 0.03, 'five metres east');
	now = await state();
	assert.deepEqual([now.bearing, now.view], [140, first.view]);

	// a new style, save and restore, names, removal
	const result = await tab.evaluate(async () => {
		map.setStyle({...style, name: 'other'}, {diff: false});
		await map.once('idle');
		const redrawn = !!map.getLayer(stage._id);
		const saved = JSON.parse(JSON.stringify(stage.toGeoJSON())), {center, ...options} = saved.properties;
		const same = JSON.stringify(new Footprint(center, options).toGeoJSON()) === JSON.stringify(saved);
		stage.setSize(10, 7).setName('Main stage');
		const label = document.querySelector('.maplibregl-footprint'), text = [label.textContent, label.getAttribute('aria-label')];
		stage.remove();
		return {redrawn, same, text, properties: saved.properties, left: document.querySelectorAll('[class^=maplibregl-footprint]').length, layers: map.getStyle().layers.length};
	});
	assert.deepEqual({...result.properties, center: 0}, {name: 'Stage', width: 8, depth: 6, bearing: 140, center: 0});
	assert.deepEqual([result.redrawn, result.same, result.text, result.left, result.layers], [true, true, ['Main stage', 'Main stage 10 × 7 m'], 0, 1]);
	await tab.context().close();

	// a map that is turned and tilted: the pointer still holds what it grabbed, up is up, the handle points along the front
	const tilted = await open(version, '&bearing=40&pitch=50'), before = await tilted.state();
	await tilted.tab.mouse.move(before.x + 4, before.y + 14);
	await tilted.tab.mouse.down();
	await tilted.tab.mouse.move(before.x - 76, before.y - 46, {steps: 6});
	await tilted.tab.mouse.up();
	let after = await tilted.state();
	near(after.x - before.x, -80, 4, 'tilted left');
	near(after.y - before.y, -60, 4, 'tilted up');
	await tilted.tab.keyboard.press('ArrowUp');
	const up = await tilted.state();
	near(up.x, after.x, 1, 'up is up'); // perspective pulls it a little to the middle
	assert.ok(up.y < after.y);
	await tilted.tab.context().close();

	// touch: one finger moves the footprint, not the map
	const finger = await open(version, '', {hasTouch: true}), start = await finger.state(), cdp = await finger.tab.context().newCDPSession(finger.tab);
	const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
	await touch('touchStart', start.x, start.y);
	for (let i = 1; i <= 6; i++) { await touch('touchMove', start.x - i * 10, start.y + i * 5); }
	await touch('touchEnd');
	await finger.tab.waitForTimeout(50);
	const end = await finger.state();
	near(end.x - start.x, -60, 1, 'touch left');
	near(end.y - start.y, 30, 1, 'touch down');
	assert.deepEqual([end.view, end.handle, end.log], [start.view, true, ['move', 'change']]);
	await finger.tab.context().close();
	console.log(`MapLibre GL JS ${version}: ok`);
}

await browser.close();
server.close();
