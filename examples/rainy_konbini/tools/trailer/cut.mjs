// Puts the trailer together: pictures of record.mjs, sound of mix.mjs, and the lines in between, set in type here.
//
//   node tools/trailer/cut.mjs <picture dir with track.json> <mix.wav> <fontsource dir> <out.mp4> [--rate 4300k | --crf 18]
//
// --rate: two passes to a given size ( kbit/s × 49.5 s / 8 ), so that the calm shots pay for the running ones; --crf: one pass at a given quality.
//
// Fonts: Shippori Mincho B1, Noto Sans TC ( both OFL ). The lettering of the title comes from index.html.

import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname( fileURLToPath( import.meta.url ) ), [ , , dir, wav, fonts, out, ...rest ] = process.argv;
const find = name => { for ( const d of [ process.cwd(), '/opt/node-tools' ] ) try { return createRequire( path.join( d, 'x.js' ) )( name ); } catch ( e ) { if ( e.code !== 'MODULE_NOT_FOUND' ) throw e; } throw new Error( name + ' not found' ); };
const { chromium } = find( 'playwright' ), { fps, frames, cuts } = JSON.parse( await readFile( path.join( dir, 'track.json' ), 'utf8' ) );
const at = name => cuts.find( c => c[ 0 ] === name )[ 1 ] / fps, len = name => cuts.find( c => c[ 0 ] === name )[ 2 ] / fps, total = frames / fps;
const logo = ( await readFile( path.join( HERE, '../../index.html' ), 'utf8' ) ).match( /<h1 class="logo"[^>]*>([\s\S]*?)<\/h1>/ )[ 1 ].replace( /<path class="g r en"[^>]*>/, '' );

// [ from, to, Japanese, Chinese ]
const LINES = [
	[ 0.9, at( 'shoes' ) - 0.1, '二十三時四十一分、雨。', '深夜十一點四十一分，下著雨。' ],
	[ at( 'phone' ) + 0.15, at( 'run' ) - 0.05, '湊が、プリンを食べたいと言う。', '弟弟說，想吃布丁。' ],
	[ at( 'door' ) + 0.5, at( 'shelf' ) - 0.35, '明かりは、ついている。', '店裡的燈，還亮著。' ],
	[ at( 'cat' ) + 0.35, at( 'cat' ) + 3.0, '軒下に、先客がいた。', '屋簷下，已經有客人了。' ],
	[ at( 'give' ) + 0.5, at( 'give' ) + 3.3, '傘は、ひとつ。', '傘，只有一把。' ]
];
const END = at( 'title' ) + 2.9;

const style = `
	* { margin: 0; box-sizing: border-box } html, body { background: transparent } body { width: 1920px; height: 1080px; position: relative; color: #f5f1e6; overflow: hidden }
	.l { position: absolute; left: 0; right: 0; bottom: 92px; text-align: center; font: 500 46px/1.4 'Shippori Mincho B1'; letter-spacing: .12em; text-shadow: 0 0 18px rgba(5,9,16,.75), 0 1px 5px rgba(5,9,16,.8) }
	.l small { display: block; margin-top: 10px; font: 400 25px/1.4 'Noto Sans TC'; letter-spacing: .1em; opacity: .88 }
	.foot { position: absolute; left: 0; right: 0; bottom: 0; height: 420px; background: linear-gradient(0deg, rgba(7,12,20,.62), rgba(7,12,20,.50) 24%, rgba(7,12,20,.24) 56%, rgba(7,12,20,0)) } /* a line must also be read on a white floor */
	.scrim { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(7,12,20,.72), rgba(7,12,20,.44) 24%, rgba(7,12,20,0) 46%) }
	svg { position: absolute; left: 128px; top: 116px; height: 640px; fill: #f5f1e6; overflow: visible } svg .r { display: none }
	svg .wet { fill: #e6c375 } svg .wet path:nth-child(1) { opacity: .85 } svg .wet path:nth-child(2) { opacity: .6 } svg .wet path:nth-child(3) { opacity: .4 } svg .wet path:nth-child(4) { opacity: .24 }
	.t { position: absolute; left: 132px; bottom: 108px; font: 500 34px/1.5 'Shippori Mincho B1'; letter-spacing: .1em; text-shadow: 0 0 14px rgba(5,9,16,.8) } .t small { display: block; margin-top: 6px; font: 400 23px/1.6 'Noto Sans TC'; letter-spacing: .08em; opacity: .85 }`;
const cards = [ ...LINES.map( ( [ , , ja, zh ] ) => `<div class="foot"></div><p class="l">${ ja }<small lang="zh-Hant">${ zh }</small></p>` ), `<div class="scrim"></div>${ logo }<p class="t">ブラウザで歩く、<br>雨の夜の短い話。<small lang="zh-Hant">在瀏覽器裡，走一段雨夜。</small></p>` ];

const probe = spawnSync( 'ffprobe', [ '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join( dir, 'f_00001.jpg' ) ] ).stdout.toString().trim().split( ',' ).map( Number );
const [ W, H ] = probe, TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const tmp = path.join( dir, 'cards' ); await mkdir( tmp, { recursive: true } );
const b = await chromium.launch( { args: [ '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text' ] } );
const page = await b.newPage( { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: W / 1920 } );
await page.route( 'http://cards.local/**', async r => { const f = path.join( fonts, decodeURIComponent( new URL( r.request().url() ).pathname ).replace( '/fonts/', '' ) ); await r.fulfill( { body: await readFile( f ), contentType: TYPES[ path.extname( f ) ] } ).catch( () => r.abort() ); } );
await page.route( 'http://cards.local/', r => r.fulfill( { contentType: 'text/html', body: `<!DOCTYPE html><meta charset="utf-8"><style>${ style }</style><body></body>` } ) );
await page.goto( 'http://cards.local/' );
for ( const [ f, k ] of [ [ 'shippori-mincho-b1', 500 ], [ 'noto-sans-tc', 400 ] ] ) await page.addStyleTag( { url: `http://cards.local/fonts/${ f }/${ k }.css` } );
for ( const [ i, html ] of cards.entries() ) {

	await page.evaluate( async html => { document.body.innerHTML = html; await new Promise( r => setTimeout( r, 250 ) ); await document.fonts.ready; await new Promise( r => setTimeout( r, 150 ) ); }, html );
	await page.screenshot( { path: path.join( tmp, i + '.png' ), omitBackground: true } );

}

await b.close();

// ------------------------------------------------------------------ ffmpeg
const times = [ ...LINES.map( l => [ l[ 0 ], l[ 1 ], 0.45 ] ), [ END, total, 1.4 ] ], args = [ '-hide_banner', '-loglevel', 'error', '-y', '-framerate', fps, '-i', path.join( dir, 'f_%05d.jpg' ), '-i', wav ];
times.forEach( ( _, i ) => args.push( '-loop', 1, '-framerate', fps, '-t', total, '-i', path.join( tmp, i + '.png' ) ) );
let graph = '[0:v]format=yuv444p,fade=t=in:st=0:d=1.1[v0];';
times.forEach( ( [ s, e, d ], i ) => {

	const last = i === times.length - 1;
	graph += `[${ i + 2 }:v]format=yuva444p,fade=t=in:st=${ s.toFixed( 3 ) }:d=${ d }:alpha=1${ last ? '' : `,fade=t=out:st=${ ( e - 0.4 ).toFixed( 3 ) }:d=0.4:alpha=1` }[c${ i }];[v${ i }][c${ i }]overlay=shortest=0:eof_action=pass:format=yuv444[v${ i + 1 }];`;

} );
// one gain for the whole track, so that quiet places stay quiet; the limiter only touches the few loudest drops
const heard = spawnSync( 'ffmpeg', [ '-hide_banner', '-i', wav, '-af', 'loudnorm=print_format=json', '-f', 'null', '-' ] ).stderr.toString(), gain = - 17 - Number( heard.match( /"input_i" : "([-.\d]+)"/ )[ 1 ] );
graph += `[v${ times.length }]fade=t=out:st=${ ( total - 1.6 ).toFixed( 3 ) }:d=1.5,format=yuv420p[v];[1:a]volume=${ gain.toFixed( 2 ) }dB,aresample=192000,alimiter=limit=0.75:attack=2:release=60:level=false,aresample=48000,afade=t=in:st=0:d=0.6,afade=t=out:st=${ ( total - 1.7 ).toFixed( 3 ) }:d=1.6[a]`;
const opt = name => rest.includes( '--' + name ) ? rest[ rest.indexOf( '--' + name ) + 1 ] : null, rate = opt( 'rate' );
args.push( '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-t', total, '-c:v', 'libx264', '-preset', 'slower', '-aq-mode', 3, '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709' );
const log = [ '-passlogfile', path.join( tmp, 'pass' ) ], sound = [ '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out ];
for ( const last of rate ? [ [ '-b:v', rate, '-pass', 1, ...log, '-c:a', 'pcm_s16le', '-f', 'null', '-' ], [ '-b:v', rate, '-pass', 2, ...log, ...sound ] ] : [ [ '-crf', opt( 'crf' ) || 18, ...sound ] ] ) {

	const run = spawnSync( 'ffmpeg', [ ...args, ...last ].map( String ), { stdio: [ 'ignore', 'inherit', 'inherit' ] } );
	if ( run.status ) process.exit( run.status );

}

console.log( out, W + 'x' + H, total.toFixed( 2 ) + ' s' );
