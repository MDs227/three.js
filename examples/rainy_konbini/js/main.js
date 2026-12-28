// Boot, picture loop, settings, quality, photographs. What happens in the night is told in game.js.
import * as THREE from 'three';
import { UI } from './ui.js';
import { Input } from './input.js';
import { settings, onSetting, setSetting } from './store.js';
import { loadBytes } from './assets.js';
import { SoundScape } from './audio.js';
import { Stage } from './stage.js';
import { Rig } from './camera.js';
import { Player } from './player.js';
import { Game } from './game.js';
import { Heroine } from './heroine.js';
import { Cat } from './cat.js';
import * as cars from './car.js';
import { catTin } from './world_interior.js';
import { productMesh } from './products.js';
import { makeCard } from './share.js';
import { damp, lerp } from './util.js';

const query = ( () => { try { return new URLSearchParams( location.search ); } catch ( e ) { return new URLSearchParams(); } } )();
const ui = new UI();
const LEVEL = { low: 'low', mid: 'medium', high: 'high' };
const _v = new THREE.Vector3();

let stage, rig, player, game, sound, input, girl, cat, clerk = null, taxi = null, kei = null;
let last = 0, paused = false, idle = 0, running = false, width = 1, height = 1;
const expose = { value: 2.1, extra: 1 };
const photo = { on: false, dof: 0.3, exposure: 1, roll: 0, fov: 45 };

// in the single file the assets have already moved the bar while the page was coming in
const loading = k => ui.loading( lerp( window.pageLoaded || 0, 1, k ) );

async function boot() {

	loading( 0.02 );
	if ( query.has( 'lang' ) ) setSetting( 'lang', query.get( 'lang' ) );
	const canvas = document.createElement( 'canvas' );
	canvas.className = 'view';
	canvas.setAttribute( 'aria-hidden', 'true' );
	if ( ! canvas.getContext( 'webgl2', { antialias: false, powerPreference: 'high-performance' } ) ) {

		ui.fail( { detail: 'WebGL 2', retry: () => location.reload() } );
		return;

	}

	document.getElementById( 'app' ).append( canvas );
	await frame(); // let the title paint

	const quality = startQuality();
	const [ s, heroineBytes, catBytes, taxiBytes, keiBytes ] = await Promise.all( [
		Stage.load( { canvas, quality, onProgress: k => loading( 0.05 + k * 0.7 ) } ),
		loadBytes( 'heroine.bin' ), loadBytes( 'cat.glb' ), loadBytes( 'taxi.glb' ).catch( () => null ), loadBytes( 'kei.glb' ).catch( () => null )
	] );
	stage = s;
	const { scene, world, renderer } = stage;
	// a phone may take the graphics away while another app is open. The browser gives them back a moment later, and the errand goes on
	let gone = 0;
	const over = () => { gone = 0; ui.fail( { detail: 'WebGL context lost', retry: () => location.reload() } ); };
	canvas.addEventListener( 'webglcontextlost', e => {

		e.preventDefault();
		if ( ! running && ! gone ) return over(); // still loading
		running = false;
		clearTimeout( gone );
		gone = setTimeout( over, 8000 );

	} );
	canvas.addEventListener( 'webglcontextrestored', async () => {

		if ( ! gone ) return;
		clearTimeout( gone );
		const mine = gone;
		await frame(); // the old loop has seen that it is over
		const seen = girl.root.visible;
		girl.root.visible = false; // she may stand where the reflections are taken
		stage.captureEnv();
		girl.root.visible = seen;
		await stage.warm( rig.camera, [ game.art.drink( 'water' ) ] );
		if ( gone !== mine ) return; // lost again meanwhile
		gone = 0;
		running = true;
		last = performance.now();
		requestAnimationFrame( loop );

	} );

	loading( 0.8 ); await frame();
	girl = await Heroine.load( { bytes: heroineBytes, quality } );
	scene.add( girl.root );
	cat = await Cat.load( { bytes: catBytes } );
	cat.root.position.copy( world.catSpot );
	cat.root.rotation.y = 0.35;
	scene.add( cat.root );
	if ( Heroine.clerk ) {

		clerk = await Heroine.clerk( { bytes: heroineBytes, quality } );
		clerk.root.position.copy( world.clerkPosition ); clerk.root.rotation.y = - Math.PI / 2;
		scene.add( clerk.root );
		clerk.root.traverse( o => o.layers.set( 2 ) );

	}

	// not in the puddles: drawn outlines are finer there than a pixel, and the clerk stands behind her counter
	for ( const f of [ girl, cat ] ) f.root.traverse( o => { if ( /(Line|Outline)$/.test( o.name ) ) o.layers.set( 2 ); } );

	loading( 0.86 ); await frame();
	sound = new SoundScape();
	if ( cars.Taxi.load && taxiBytes ) taxi = await cars.Taxi.load( scene, sound, { bytes: taxiBytes } );
	if ( cars.placeKeiCar && keiBytes ) kei = await cars.placeKeiCar( scene, keiBytes, { x: - 12.35, z: 1.2, yaw: - Math.PI / 2 } );
	for ( const o of [ taxi, kei ] ) for ( const m of o?.materials || [] ) { stage.gi.patch( m, { spec: m.userData.spec } ); world.materials.all.out.push( m ); }

	loading( 0.9 ); await frame();
	stage.captureEnv();
	player = new Player( world );
	rig = new Rig( world, stage.gi );
	input = new Input( { el: canvas, ui } );
	const art = { covers: covers(), ending: endings(), tin: open => catTin( world.materials.out, open ), drink: name => productMesh( name, world.materials.out.goods ) };
	game = new Game( { stage, rig, player, ui, input, sound, girl, cat, clerk, taxi, art } );
	game.onShare = id => share( id );

	wire( canvas );
	applySettings();
	resize();
	game.title();
	loading( 0.95 ); await frame();
	girl.prepare();
	await stage.warm( rig.camera, [ art.drink( 'water' ) ] );
	tick( 0.02 ); tick( 0.02 );
	draw();
	await frame();
	loading( 1 );
	running = true;
	last = performance.now();
	requestAnimationFrame( loop );
	const go = opts => { hear(); game.start( opts ); };
	const showTitle = () => ui.title( { ready: true, onStart: () => go() } );
	game.showTitle = showTitle;
	showTitle();
	window.game = Object.assign( game, { advance, draw, tick, photo, openPhoto, openPause, stage, adapt, expose } );
	if ( query.has( 'skip' ) ) go( { skip: true } );

}

const frame = () => new Promise( r => { let done = false; const go = () => { if ( ! done ) { done = true; r(); } }; requestAnimationFrame( go ); setTimeout( go, 120 ); } );

function startQuality() {

	const q = query.get( 'q' ) || settings.quality;
	if ( LEVEL[ q ] ) return LEVEL[ q ];
	const touch = matchMedia( '(pointer: coarse)' ).matches, cores = navigator.hardwareConcurrency || 4, memory = navigator.deviceMemory || 8;
	if ( memory <= 3 || cores <= 3 ) return 'low';
	return touch ? 'medium' : 'high';

}

// ------------------------------------------------------------------ frame

function loop( now ) {

	if ( ! running ) return;
	requestAnimationFrame( loop );
	const ms = now - last;
	last = now;
	if ( document.hidden ) return;
	lobbyTag( paused || game.mode === 'title' || game.mode === 'end' );
	if ( paused ) { // the street holds its breath behind the menu
		if ( ( idle += ms ) > 200 ) { idle = 0; draw(); }
		return;

	}

	tick( Math.min( 0.05, Math.max( 0.001, ms / 1000 ) ) );
	draw();
	adapt.frame( ms );

}

/** a host page may add a tag that leads back to its lobby ( game.md227.net does ). It hides while <body> has this class */
function lobbyTag( on ) {

	const c = document.body.classList;
	if ( c.contains( 'md227-playing' ) === on ) c.toggle( 'md227-playing', ! on );

}

function tick( dt ) {

	const o = game.update( dt );
	stage.update( o.dt, o.player, o );
	// eyes: the street is dark, the shop is not. Walking through the door takes a moment to get used to
	const cam = rig.camera.position, inside = cam.z < 0 && Math.abs( cam.x ) < 8 && cam.z > - 12 ? 1 : 0;
	expose.value = damp( expose.value, inside, 2.6, dt );
	for ( const m of stage.world.farFront ) m.visible = cam.z < 25.05;
	if ( rig.cutNow ) { expose.value = inside; rig.cutNow = false; }

}

function draw() {

	const cam = rig.camera, U = stage.post.uniforms, k = expose.value;
	U.uExposure.value = ( 2.15 + 0.08 * k ) * ( photo.on ? photo.exposure : 1 );
	U.uTint.value.set( 1 - 0.02 * k, 1, 1 + 0.07 * k );
	// a lit shop is crisp: white is nearly white, colours on the packets are strong
	U.uWhite.value = 1 + 0.66 * k; U.uContrast.value = 1.18 + 0.18 * k; U.uSat.value = 1.12 + 0.08 * k; U.uWarm.value.set( 1.03 - 0.015 * k, 1, 0.955 + 0.03 * k );
	// seen from the blue street the shop glows like a lantern; inside, the eye takes most of that for white, and it stays a warm place
	stage.gi.uniforms.uGiIn.value.set( 1.12 - 0.10 * k, 0.95 + 0.05 * k, 0.70 + 0.30 * k );
	stage.lightToon( girl.light, girl.root.position, cam, { lift: 2.2 } );
	if ( cat ) stage.lightToon( cat.light, cat.root.position, cam, { height: 0.25, lift: 2 } );
	if ( clerk ) stage.lightToon( clerk.light, clerk.root.position, cam, { lift: 1 } );
	const p = girl.root.position, on = girl.root.visible ? 1 : 0;
	stage.wet.setShade( 0, p.x, p.z, 0.40, 0.42 * on );
	// under each sole it is darkest, and a foot in the air lets go of its shadow
	const c = Math.cos( girl.root.rotation.y ), s = Math.sin( girl.root.rotation.y );
	[ 'L', 'R' ].forEach( ( side, i ) => {

		const a = girl.B[ 'foot' + side ].p, b = girl.B[ 'toe' + side ].p, x = a.x * 0.45 + b.x * 0.55, z = a.z * 0.45 + b.z * 0.55, up = Math.max( 0, Math.min( a.y - girl.B[ 'foot' + side ].rest.y, b.y - girl.B[ 'toe' + side ].rest.y ) );
		stage.wet.setShade( 3 + i, p.x + x * c + z * s, p.z - x * s + z * c, 0.125 + up * 0.5, on * 0.78 * Math.max( 0, 1 - up / 0.20 ) );

	} );
	const K = girl.light.uniforms.uKeyDir.value, flat = Math.hypot( K.x, K.z ) || 1, far = Math.min( 1.25, 1.1 * flat / Math.max( 0.2, K.y ) );
	stage.wet.setCast( p.x, p.z, - K.x / flat * far, - K.z / flat * far, on * 0.50 * Math.min( 1, flat * 1.2 ) );
	if ( cat ) stage.wet.setShade( 1, cat.root.position.x, cat.root.position.z, 0.26, 0.4 );
	if ( taxi ) stage.wet.setShade( 2, taxi.position.x, taxi.position.z, 1.25, taxi.active ? 0.7 : 0 );
	const dof = photo.on ? photo.dof > 0.02 ? { focus: focus(), strength: photo.dof * 6 } : null : game.dof;
	stage.render( cam, { dof } );

}

const focus = () => Math.max( 0.4, rig.camera.position.distanceTo( girl.getHeadPosition( _v ) ) );

/** For tests: let time pass without drawing. */
async function advance( seconds, step = 1 / 30 ) {

	for ( let t = 0; t < seconds; t += step ) { tick( step ); if ( ( Math.round( t / step ) & 3 ) === 0 ) await null; }

}

// ------------------------------------------------------------------ quality by frame time

const adapt = {
	on: true, sum: 0, n: 0, late: 0, good: 0, ceiling: 1, whole: 0, held: 0, told: false,
	frame( ms ) {

		if ( ! this.on || settings.quality !== 'auto' || query.has( 'q' ) ) return;
		if ( ms <= 120 ) this.late = 0; else if ( ++ this.late < 4 ) return; // one long frame is a hiccup, four in a row are a slow machine
		this.sum += Math.min( ms, 400 ); this.n ++;
		if ( this.n < 45 && this.sum < 1600 ) return;
		const avg = this.sum / this.n, s = stage.scale || 1, slow = Math.max( 24, this.held * 1.25 );
		this.sum = this.n = 0;
		if ( avg > slow && s > 0.5 ) { if ( s === 1 ) this.whole = avg; this.ceiling = s; this.set( avg > 90 ? 0.5 : Math.max( 0.5, s * ( avg > 40 ? 0.75 : 0.87 ) ) ); this.good = 0; }
		else if ( avg > slow && avg < 60 && avg > this.whole * 0.85 ) { this.held = avg; this.ceiling = 1; this.set( 1 ); } // a quarter of the dots and hardly faster: the browser holds the pace ( battery saver, 30 pictures a second ), so it may be sharp
		else if ( avg > Math.max( 30, slow ) && stage.quality !== 'low' ) this.easier( avg > 90 );
		else if ( avg > 90 ) this.tell();
		else if ( avg < 17.4 && s < 1 && ++ this.good > 6 ) { this.good = 0; const next = Math.min( 1, s * 1.1 ); if ( next < this.ceiling * 0.99 || this.ceiling === 1 ) this.set( next ); }

	},
	/** a smaller picture was not enough: fewer samples, coarser reflections. The picture keeps its size */
	easier( most ) {

		const sharp = () => Math.min( devicePixelRatio || 1, stage.q.dpr ), had = sharp() * ( stage.scale || 1 );
		stage.setQuality( most || stage.quality === 'medium' ? 'low' : 'medium' );
		this.ceiling = 1; this.good = 0;
		this.set( Math.min( 1, had / sharp() ) );

	},
	/** nothing is left to take away: most likely the browser draws without the graphics card */
	tell() { if ( this.told || game.mode === 'title' ) return; this.told = true; ui.toast( 'slow.note', { time: 9000 } ); },
	set( k ) { stage.scale = k; stage.rain.setDensity( k < 0.7 ? 0.6 : 1 ); resize(); }
};

// ------------------------------------------------------------------ settings, window, keys

function applySettings( key ) {

	if ( ! key || key === 'master' || key === 'music' || key === 'sfx' ) sound.volumes( { master: query.has( 'mute' ) ? 0 : settings.master, music: settings.music, sfx: settings.sfx, ambience: settings.sfx } );
	if ( ! key || key === 'reduceMotion' ) rig.calm = settings.reduceMotion;
	if ( ! key || key === 'reduceFlash' ) stage.reduceFlash = settings.reduceFlash;
	if ( key === 'quality' ) { stage.setQuality( startQuality() ); stage.scale = 1; adapt.ceiling = 1; adapt.good = adapt.held = 0; resize(); if ( paused ) draw(); }

}

function resize() {

	width = Math.max( 2, innerWidth ); height = Math.max( 2, innerHeight );
	stage.resize( width, height, Math.min( 2, devicePixelRatio || 1 ) );
	rig.resize( width, height );
	game.width = width; game.height = height;
	if ( paused ) draw();

}

let heard = false, hinted = false;
function hear() { if ( sound ) { sound.start(); heard = true; } }

/** not every browser takes a gamepad's button as leave to make a sound: say once what it does take */
function silent() { if ( hinted || ! sound.suspended || ui.device !== 'pad' || game.mode === 'title' ) return; hinted = true; ui.toast( 'sound.note', { time: 8000 } ); }

function wire( canvas ) {

	addEventListener( 'resize', resize );
	screen.orientation?.addEventListener?.( 'change', () => setTimeout( resize, 150 ) );
	onSetting( applySettings );
	// a finger that comes down is no permission everywhere, one that goes up is
	for ( const t of [ 'pointerdown', 'pointerup', 'touchend', 'click', 'keydown' ] ) addEventListener( t, () => { if ( ! heard || sound.suspended ) hear(); }, { capture: true, passive: true } );
	input.on( 'press', () => { if ( heard && ! sound.suspended ) return; hear(); setTimeout( silent, 1500 ); } );
	document.addEventListener( 'touchstart', () => {}, { passive: true } ); // without this, iPhones never show a button as pressed
	ui.sound = name => sound.ui( name );
	input.on( 'interact', () => game.interact() );
	input.on( 'umbrella', () => game.toggleUmbrella() );
	input.on( 'memo', () => { if ( game.mode === 'play' ) ui.toggleMemo(); } );
	input.on( 'photo', () => openPhoto() );
	input.on( 'pause', () => openPause() );
	document.addEventListener( 'visibilitychange', () => {

		if ( document.hidden ) { if ( game.mode === 'play' && ! ui.blocking ) openPause(); sound.suspend(); }
		else { last = performance.now(); sound.resume(); }

	} );
	void canvas;

}

function openPause() {

	if ( paused || photo.on || game.mode !== 'play' && game.mode !== 'film' || ui.blocking ) return;
	paused = true;
	sound.duck( true );
	const back = () => { paused = false; last = performance.now(); sound.duck( false ); };
	ui.pause( {
		onListen: on => sound.duck( paused && ! on ),
		onResume: back,
		onRestart: () => { back(); game.start( { skip: true } ); },
		onTitle: () => { back(); ui.fade( 1, 500 ).then( () => { game.title(); game.showTitle(); ui.fade( 0, 900 ); } ); },
		onPhoto: () => { back(); openPhoto(); },
		sure: ! game.free // ask before an errand is given up
	} );

}

// ------------------------------------------------------------------ photographs

const POSES = [ 'wave', 'stretch', 'phone', 'bow', 'nod' ];

function openPhoto() {

	if ( photo.on || paused || game.mode !== 'play' || game.busy || ui.blocking ) return;
	Object.assign( photo, { on: true, fov: Math.round( rig.camera.fov ), dof: 0.3, exposure: 1, roll: 0 } );
	game.mode = 'photo';
	rig.photoView = photo;
	player.stop();
	let pose = null;
	const rest = () => { if ( pose ) girl.stop( pose ); pose = null; };
	ui.photo( {
		on: true, values: { fov: photo.fov, dof: photo.dof, exposure: 1, roll: 0 },
		onChange( key, v ) {

			if ( key === 'pose' ) { rest(); pose = POSES[ ( v - 1 ) % POSES.length ]; girl.play( pose ); girl.setExpression( v % 2 ? 'smile' : 'neutral', 0.8 ); return; }
			photo[ key ] = v;

		},
		onShutter: () => shoot(),
		onExit() { rest(); girl.setExpression( 'neutral' ); photo.on = false; rig.photoView = null; game.mode = 'play'; rig.release( player, 0.6, { yaw: rig.yaw, pitch: rig.pitch } ); }
	} );

}

function picture() { // the canvas is only readable right after drawing

	draw();
	const c = document.createElement( 'canvas' );
	c.width = stage.width; c.height = stage.height;
	c.getContext( '2d' ).drawImage( stage.renderer.domElement, 0, 0 );
	return c;

}

async function shoot() {

	const card = await makeCard( { picture: picture() } );
	ui.print( card );

}

async function share( id ) {

	const url = await game.art.ending( id );
	const card = await makeCard( { picture: url ? await load( url ) : picture(), receipt: game.receipt } );
	ui.print( card );

}

const load = url => new Promise( ( ok, no ) => { const i = new Image(); i.onload = () => ok( i ); i.onerror = no; i.src = url; } );

// ------------------------------------------------------------------ pictures for the interface

/** the magazines to leaf through: the cover with the cat, its page 72, three more covers side by side in one picture */
function covers() {

	let got = null;
	const get = async () => {

		const url = URL.createObjectURL( new Blob( [ await loadBytes( 'covers.webp' ) ], { type: 'image/webp' } ) ), sheet = await load( url ), W = sheet.naturalWidth / 5, H = sheet.naturalHeight;
		const pages = [ 0, 1, 2, 3, 4 ].map( i => { const c = document.createElement( 'canvas' ); c.width = W; c.height = H; c.getContext( '2d' ).drawImage( sheet, i * W, 0, W, H, 0, 0, W, H ); return c; } );
		URL.revokeObjectURL( url );
		return pages;

	};
	return () => got ||= get().catch( () => { got = null; return []; } ); // without the picture the interface draws three of its own

}

function endings() {

	const got = {}, get = async id => {

		const url = URL.createObjectURL( new Blob( [ await loadBytes( `end_${ id }.webp` ) ], { type: 'image/webp' } ) );
		await load( url ).then( i => i.decode?.() );
		return url;

	};
	return id => got[ id ] ||= get( id ).catch( () => null ); // without its picture the ending is drawn in lines

}

boot().catch( e => {

	console.error( e );
	ui.fail( { detail: e && e.message, retry: () => location.reload() } );

} );
