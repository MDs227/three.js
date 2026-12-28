// Records the trailer: the game itself acts, frame by frame, and every sound it asks for is written down with its time.
//
//   node tools/trailer/record.mjs <url of index.html> <out dir> [--probe] [--only name,name] [--size 1280x720] [--scale 2] [--fps 24]
//
// out: f_00001.jpg ..., track.json ( sound calls and listener per frame ). --probe keeps every 12th picture only.
// --scale 2 draws with twice as many pixels each way, as on a fine screen, and saves them scaled down.
// --only leaves shots out, but keeps the numbers that the pictures have in the whole film: a long recording can be done in parts
// ( opening,shoes,phone / run / ... / cat,give,home: these three follow from each other ). Its sounds go to track_<first shot>.json; join.mjs makes one track of them.
// Then: tools/trailer/mix.mjs renders the sound, tools/trailer/cut.mjs puts both together.

import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const find = name => { for ( const d of [ process.cwd(), '/opt/node-tools' ] ) try { return createRequire( path.join( d, 'x.js' ) )( name ); } catch ( e ) { if ( e.code !== 'MODULE_NOT_FOUND' ) throw e; } throw new Error( name + ' not found' ); };
const { chromium } = find( 'playwright' );
const [ , , url, out, ...rest ] = process.argv, arg = ( n, d ) => { const i = rest.indexOf( '--' + n ); return i < 0 ? d : rest[ i + 1 ]; };
const probe = rest.includes( '--probe' ), fps = + arg( 'fps', 24 ), scale = + arg( 'scale', 1 ), [ W, H ] = arg( 'size', '1280x720' ).split( 'x' ).map( Number ), only = arg( 'only', '' ).split( ',' ).filter( Boolean );

// each shot: [ name, seconds, what happens before, seconds that pass unseen ]. The functions run in the page
const SHOTS = [
	[ 'opening', 4.3, async () => { game.start(); await T.sleep( 1100 ); }, 0.95 ],
	[ 'shoes', 2.3, null, 0.45 ],
	[ 'phone', 2.6, null, 0.45 ],
	[ 'run', 2.5, () => { T.fresh(); const p = game.player; p.place( - 9.4, 8.0, Math.PI / 2 ); p.umbrella = 1; p.want = true; p.walkTo( 9, 8.0, { speed: 4.6, limit: 20 } );
		T.cam( () => [ p.x + 0.9, 0.60, p.z + 3.35 ], () => [ p.x + 0.10, 0.98, p.z ], 37 ); }, 0.7 ],
	[ 'front', 2.5, () => { T.fresh(); const p = game.player; p.place( 2.9, 21.2, Math.PI ); p.umbrella = 1; p.want = true; p.walkTo( 2.9, 4, { speed: 4.0, limit: 20 } );
		T.cam( () => [ p.x - 0.75, 0.74, p.z - 3.35 ], () => [ p.x - 0.05, 0.96, p.z ], 42 ); }, 0.7 ],
	[ 'door', 3.9, () => { T.fresh(); const p = game.player; p.place( 3.5, 4.4, Math.PI ); p.want = false; p.umbrella = 1; game.rig.release( p, 0 ); game.rig.snap( p ); game.mode = 'play'; game.busy = 1; p.walkTo( 3.3, - 3.4, { speed: 1.75, limit: 20 } ); }, 0.6 ],
	[ 'shelf', 3.0, () => { T.fresh(); const g = game, p = g.player, on = g.world.items.onigiri; p.want = false; p.umbrella = 0; p.place( - 6.32, - 5.6, - Math.PI / 2 ); g.girl.snap?.();
		T.cam( k => [ - 6.99, 1.33, - 6.78 + 0.05 * k ], () => [ - 6.51, 1.225, - 5.58 ], 36 );
		const at = on.getWorldPosition( T.v( 0, 0, 0 ) ); g.girl.lookAt( at );
		T.later( 0.62, () => { const own = T.own = on.clone(); own.matrixAutoUpdate = true; own.position.copy( at ); g.stage.scene.add( own ); on.visible = false; g.girl.lookAt( null ); g.girl.play( 'take', { target: T.v( at.x, at.y + 0.03, at.z ), item: own, grip: 0.045, hold: 4 } ); g.girl.setExpression( 'smile', 0.7 ); } ); T.later( 1.24, () => g.sound.pickup( 'wrap' ) ); }, 0.5 ],
	[ 'till', 2.7, () => { T.fresh(); const p = game.player; p.want = false; p.umbrella = 0; p.place( 4.3, - 5.3, Math.PI / 2 ); game._counterShot( true ); game.rig.from = null; game.rig.cutNow = true; T.later( 0.55, () => { game.clerk.play( 'tap' ); game.sound.beep(); } ); T.later( 1.05, () => { game.clerk.play( 'tap' ); game.sound.beep(); } ); T.later( 1.7, () => { game.clerk.play( 'bow' ); game.sound.cash(); } ); }, 0.45 ],
	[ 'cat', 5.8, async () => { T.fresh(); const g = game, p = g.player; for ( const i of [ 'tea', 'pudding', 'onigiri' ] ) g.items.add( i ); g.paid = true; g.entered = true; p.want = false; p.umbrella = 0; g.mode = 'play'; g.busy = 0; p.place( - 3.95, 1.16, Math.PI );
		g.petted = false; g.met = false; g.left = false; const picks = [ 'pet' ]; g.say = async ( who, text, list ) => { await g.wait( list ? 0.05 : 0.9 ); if ( ! list ) return; if ( picks.length ) return picks.shift(); return new Promise( () => {} ); };
		g.near = { id: 'cat' }; g._use( 'cat' ).catch( () => {} ); }, 1.75 ],
	[ 'give', 4.9, () => { const g = game; g.say = () => new Promise( () => {} ); g._giveUmbrella( g.run ).catch( () => {} ); }, 2.98 ],
	[ 'home', 3.8, () => { T.fresh(); const p = game.player; p.umbrella = 0; p.want = false; p.wet = 0.7; p.place( 2.6, 5.2, 0 ); p.walkTo( 3.0, 24, { speed: 4.2, limit: 30 } ); game.girl.setExpression( 'smile', 0.8 );
		T.cam( () => [ p.x + 1.05, 0.95, p.z + 2.55 ], () => [ p.x + 0.20, 1.10, p.z ], 38 ); }, 0.7 ],
	[ 'title', 11.2, () => { T.fresh(); game.home = false; game.title(); game.rig.cutNow = true; }, 1.0 ]
];

await mkdir( out, { recursive: true } );
const b = await chromium.launch( { args: [ '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist' ] } );
const page = await ( await b.newContext( { viewport: { width: W, height: H }, deviceScaleFactor: scale, locale: 'zh-TW' } ) ).newPage();
page.on( 'pageerror', e => console.log( 'pageerror', e.message ) );
page.on( 'console', m => { if ( m.type() === 'error' ) console.log( m.text().slice( 0, 200 ) ); } );
await page.goto( url + '?mute&q=high' );
await page.waitForFunction( () => window.game && document.querySelector( '.title.ready' ), null, { timeout: 120000, polling: 200 } );
await page.evaluate( async () => {

	const THREE = await import( 'three' ), g = window.game;
	const raf = window.requestAnimationFrame; window.requestAnimationFrame = f => f.name === 'loop' ? 0 : raf.call( window, f ); // the clock is ours
	g.adapt.on = false; g.stage.reduceFlash = true;
	document.getElementById( 'ui' ).style.opacity = 0;
	const real = g.stage.render.bind( g.stage ); let live = false; g.stage.render = ( ...a ) => { if ( live ) real( ...a ); };
	const T = window.T = { log: [], frame: 0, waits: [] };
	T.sleep = ms => new Promise( r => setTimeout( r, ms ) );
	T.v = ( x, y, z ) => new THREE.Vector3( x, y, z );
	const say = g.say.bind( g );
	T.fresh = () => { g.run ++; g.waits.length = 0; T.waits.length = 0; g.say = say; g.cut = false; g.mode = 'film'; g.busy = 1; g.dof = null; g.slow = 1; g.girl.stop( 'crouch' ); g.girl.stop( 'phone' ); g.girl.stop( 'offer' ); g.girl.stop( 'take' ); if ( T.own ) { g.girl.hold( null ); T.own.removeFromParent(); T.own = null; } g.girl.lookAt( null ); g.girl.setExpression( 'neutral' ); g.player.stop(); g._bagDown?.( false ); g.taxi.enabled = false; };
	T.cam = ( pos, look, fov ) => { const t0 = g.clock; const V = a => T.v( ...a ); g.rig.shot( { pos: () => V( pos( g.clock - t0 ) ), look: () => V( look( g.clock - t0 ) ), fov, time: 60, ease: 'linear' } ); g.rig.cutNow = true; };
	T.later = ( s, f ) => T.waits.push( [ g.clock + s, f ] );
	const S = g.sound, names = [ ...new Set( [ ...Object.getOwnPropertyNames( Object.getPrototypeOf( S ) ) ] ) ].filter( n => typeof S[ n ] === 'function' && ! /^_|constructor|start|suspend|resume|volumes/.test( n ) );
	for ( const n of names ) S[ n ] = ( ...a ) => { if ( n === 'update' ) T.env = JSON.parse( JSON.stringify( a[ 1 ] || {} ) ); else T.log.push( [ T.on ? T.frame : - 1, n, JSON.parse( JSON.stringify( a ) ) ] ); };
	T.step = async dt => { g.tick( dt ); for ( let i = T.waits.length; i --; ) if ( T.waits[ i ][ 0 ] <= g.clock ) T.waits.splice( i, 1 )[ 0 ][ 1 ](); await T.sleep( 0 ); };
	T.pass = async ( s, dt ) => { for ( let t = 0; t < s; t += dt ) await T.step( dt ); };
	T.shoot = async ( dt, keep ) => { await T.step( dt ); if ( ! keep ) return null; live = true; g.draw(); live = false; const view = document.querySelector( 'canvas.view' ); if ( devicePixelRatio === 1 ) return view.toDataURL( 'image/jpeg', 0.95 ); small.drawImage( view, 0, 0, innerWidth, innerHeight ); return small.canvas.toDataURL( 'image/jpeg', 0.95 ); };
	const small = Object.assign( document.createElement( 'canvas' ), { width: innerWidth, height: innerHeight } ).getContext( '2d' ); small.imageSmoothingQuality = 'high';

} );

let n = 0; const cuts = [], env = [], t0 = Date.now();
for ( const [ name, seconds, setup, skip ] of SHOTS ) {

	const use = ! only.length || only.includes( name ), count = Math.round( seconds * fps );
	if ( ! use && ! [ 'opening', 'shoes', 'phone' ].includes( name ) ) { n += count; continue; }

	await page.evaluate( () => { T.on = false; } );
	if ( setup ) await page.evaluate( `( ${ setup } )()` );
	await page.evaluate( ( [ s, dt ] ) => T.pass( s, dt ), [ skip, 1 / fps ] );
	if ( use ) cuts.push( [ name, n, count ] );
	for ( let i = 0; i < count; i ++ ) {

		n ++;
		const keep = use && ( ! probe || i % 12 === 6 );
		const data = await page.evaluate( ( [ f, dt, keep, on ] ) => { T.frame = f; T.on = on; return T.shoot( dt, keep ).then( d => [ d, T.env ] ); }, [ n, 1 / fps, keep, use ] );
		if ( use ) env.push( data[ 1 ] );
		if ( data[ 0 ] ) await writeFile( path.join( out, `f_${ String( n ).padStart( 5, '0' ) }.jpg` ), Buffer.from( data[ 0 ].slice( data[ 0 ].indexOf( ',' ) + 1 ), 'base64' ) );

	}

	console.log( name, count, 'frames', ( ( Date.now() - t0 ) / 1000 ).toFixed( 0 ) + ' s' );

}

const log = await page.evaluate( () => T.log );
await writeFile( path.join( out, only.length ? `track_${ only[ 0 ] }.json` : 'track.json' ), JSON.stringify( { fps, frames: n, cuts, env, log: log.filter( e => e[ 0 ] >= 0 ) } ) );
await b.close();
