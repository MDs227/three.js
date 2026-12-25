// Renders the sound of the trailer: the game's own SoundScape, fed with the track that record.mjs wrote down.
//
//   node tools/trailer/mix.mjs <url of the game's folder/> <track.json> <out.wav>
//
// The piece is the one for the run. It starts before the picture, so that its climax falls on the cut to the way home,
// and is brought to rest on the tonic after sixteen bars.

import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const find = name => { for ( const d of [ process.cwd(), '/opt/node-tools' ] ) try { return createRequire( path.join( d, 'x.js' ) )( name ); } catch ( e ) { if ( e.code !== 'MODULE_NOT_FOUND' ) throw e; } throw new Error( name + ' not found' ); };
const { chromium } = find( 'playwright' );
const [ , , base, file, out ] = process.argv, track = JSON.parse( await readFile( file, 'utf8' ) );
const BAR = 240 / 76, peak = track.cuts.find( c => c[ 0 ] === 'home' )[ 1 ] / track.fps; // bars 13 to 16 are the climax
const b = await chromium.launch(), page = await b.newPage();
page.on( 'pageerror', e => console.log( 'pageerror', e.message ) );
page.on( 'console', m => console.log( m.text() ) );
await page.route( '**/__mix', r => r.fulfill( { contentType: 'text/html', body: '<!DOCTYPE html>' } ) );
await page.goto( new URL( '__mix', base ).href );
const pcm = await page.evaluate( async ( { track, base, BAR, peak } ) => {

	const { SoundScape } = await import( new URL( 'js/audio.js', base ).href );
	const RATE = 48000, pre = 12 * BAR - peak + 0.08, seconds = track.frames / track.fps, total = pre + seconds;
	if ( pre < 0 ) throw new Error( 'the way home comes later than bar 13' );
	const ctx = new OfflineAudioContext( 2, Math.ceil( total * RATE ), RATE ), s = new SoundScape( { context: ctx } );
	await s.start(); await s.ready;
	s.volumes( { master: 1, music: 1, sfx: 0.9, ambience: 0.72 } );
	const ring = track.cuts.find( c => c[ 0 ] === 'phone' ), queue = [ ...track.log, [ ring[ 1 ] - 6, 'phone', [ true ] ] ].filter( e => e[ 1 ] !== 'music' && e[ 1 ] !== 'ui' ).sort( ( x, y ) => x[ 0 ] - y[ 0 ] ), dt = 1 / track.fps, end = pre + peak + 4 * BAR;
	let ended = false;
	const step = t => {

		const f = Math.floor( ( t - pre ) * track.fps + 0.5 );
		s.update( dt, track.env[ Math.max( 0, Math.min( track.frames - 1, f ) ) ] );
		if ( s._play && s._play.until === Infinity ) s._play.until = s._play.t0 + 16 * BAR - 0.01;
		while ( queue.length && queue[ 0 ][ 0 ] <= f + 1 && f >= 0 ) { const [ , name, args ] = queue.shift(); s[ name ]( ...args ); }
		if ( ! ended && t >= end - 0.05 && s._play ) {

			// home: D major, rolled
			ended = true;
			const d = end - t, { out, pad } = s._play;
			for ( const m of [ 54, 57, 61, 64, 69 ] ) s._padNote( m, 0.95, d, 3.4, pad );
			s._note( 'bass', 38, 0.8, d, out ); s._note( 'piano', 62, 0.9, d, out ); s._note( 'piano', 50, 0.6, d, out );
			[ 66, 69, 73, 76, 81 ].forEach( ( m, i ) => s._note( 'piano', m, 0.5, d + 0.14 + i * 0.13, out ) );
			s._note( 'bell', 86, 0.34, d + 1.55, out );

		}

	};

	step( 0 ); s.music( 'run', { fade: 0.4 } );
	for ( let k = 1; k * dt < total - dt; k ++ ) ctx.suspend( k * dt ).then( () => { step( k * dt ); ctx.resume(); } );
	const buf = await ctx.startRendering(), from = Math.round( pre * RATE ), n = buf.length - from, d = new Int16Array( n * 2 ), ch = [ 0, 1 ].map( c => buf.getChannelData( c ) );
	let top = 0;
	for ( let i = 0; i < n; i ++ ) for ( const c of [ 0, 1 ] ) { const v = ch[ c ][ from + i ]; top = Math.max( top, Math.abs( v ) ); d[ i * 2 + c ] = Math.max( - 1, Math.min( 1, v ) ) * 32767; }
	console.log( 'pre-roll', pre.toFixed( 2 ), 'seconds', seconds.toFixed( 2 ), 'peak', top.toFixed( 3 ), 'last chord', ( end - pre ).toFixed( 2 ) );
	const u = new Uint8Array( d.buffer ); let t = ''; for ( let i = 0; i < u.length; i += 32768 ) t += String.fromCharCode( ...u.subarray( i, i + 32768 ) );
	return btoa( t );

}, { track, base, BAR, peak } );
await b.close();
const data = Buffer.from( pcm, 'base64' ), head = Buffer.alloc( 44 );
head.write( 'RIFF', 0 ); head.writeUInt32LE( 36 + data.length, 4 ); head.write( 'WAVEfmt ', 8 ); head.writeUInt32LE( 16, 16 ); head.writeUInt16LE( 1, 20 ); head.writeUInt16LE( 2, 22 );
head.writeUInt32LE( 48000, 24 ); head.writeUInt32LE( 192000, 28 ); head.writeUInt16LE( 4, 32 ); head.writeUInt16LE( 16, 34 ); head.write( 'data', 36 ); head.writeUInt32LE( data.length, 40 );
await writeFile( out, Buffer.concat( [ head, data ] ) );
