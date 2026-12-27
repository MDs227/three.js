// Sets the poster of the game in type: the lettering of the title screen on the key picture.
//
//   node tools/poster/build_poster.mjs <fontsource dir> <key picture, 3:4> <out.jpg> [wide picture 16:9] [out_wide.jpg]
//   node tools/poster/build_poster.mjs <fontsource dir> --cover <picture, 4:3> <out.jpg>      ( 480 x 360, for a game shelf )
//
// Lettering comes from index.html, the small print is set in Shippori Mincho and Zen Kaku Gothic New ( both OFL ).
// Needs playwright (Chromium) and sharp, looked up next to the fonts first.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const HERE = path.dirname( fileURLToPath( import.meta.url ) ), cover = process.argv[ 3 ] === '--cover', [ , , fonts, key, out, wide, outWide ] = process.argv.filter( a => a !== '--cover' );
const dirs = [ path.dirname( path.resolve( fonts ) ), path.resolve( fonts, '../..' ), HERE, '/opt/node-tools' ];
const find = name => { for ( const d of dirs ) try { return createRequire( path.join( d, 'x.js' ) )( name ); } catch ( e ) { if ( e.code !== 'MODULE_NOT_FOUND' ) throw e; } throw new Error( name + ' not found' ); };
const { chromium } = find( 'playwright' ), sharp = find( 'sharp' );
const index = await readFile( path.join( HERE, '../../index.html' ), 'utf8' ), logo = index.match( /<h1 class="logo"[^>]*>([\s\S]*?)<\/h1>/ )[ 1 ].replace( /<path class="g r en"[^>]*>/, '' );
const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg' };

const style = `
	* { margin: 0; box-sizing: border-box }
	body { background: #070c14; color: #f5f1e6; font-family: 'Shippori Mincho', serif; font-weight: 500; -webkit-font-smoothing: antialiased }
	#p { position: relative; overflow: hidden }
	#p > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
	.veil { position: absolute; inset: 0 }
	svg { position: absolute; fill: #f5f1e6; overflow: visible }
	svg .r { display: none } svg .wet { fill: #e6c375 } svg .wet path:nth-child(1) { opacity: .85 } svg .wet path:nth-child(2) { opacity: .6 } svg .wet path:nth-child(3) { opacity: .4 } svg .wet path:nth-child(4) { opacity: .24 }
	.v { position: absolute; writing-mode: vertical-rl; letter-spacing: .16em; line-height: 2.05 }
	.g { font-family: 'Zen Kaku Gothic New', sans-serif } .row { position: absolute; display: flex; align-items: baseline }
	.line { position: absolute; height: 1px; background: #e6c375; opacity: .8 }`;

const PAGES = cover ? [ [ key, out, 960, 720, `
		<div class="veil" style="background: linear-gradient(90deg, rgba(7,12,20,.78), rgba(7,12,20,.50) 27%, rgba(7,12,20,0) 52%)"></div>
		<div class="logo">${ logo }</div>`, 'left: 52px; top: 48px; height: 560px', 480 ] ] : [
	[ key, out, 1200, 1607, `
		<div class="veil" style="background: linear-gradient(180deg, rgba(7,12,20,.62), rgba(7,12,20,.30) 22%, rgba(7,12,20,0) 40%, rgba(7,12,20,0) 78%, rgba(7,12,20,.72))"></div>
		<div class="logo">${ logo }</div>
		<p class="v" style="left: 142px; top: 86px; font-size: 24px">二十三時四十一分、雨。<br>湊が、<br>プリンを食べたいと言う。</p>
		<div class="line" style="left: 78px; bottom: 116px; width: 68px"></div>
		<div class="row g" style="left: 78px; bottom: 66px; gap: 26px; font-size: 21px; letter-spacing: .1em"><b style="font-weight: 500">AMAYO NO KONBINI</b><span style="font-size: 17px; opacity: .82; letter-spacing: .06em">ブラウザで歩く、雨の夜の短い話</span></div>
		<div class="row g" style="right: 78px; bottom: 66px; font-size: 17px; opacity: .82; letter-spacing: .1em">three.js</div>`,
		'right: 84px; top: 82px; height: 505px' ]
];
if ( wide ) PAGES.push( [ wide, outWide, 1600, 900, `
		<div class="veil" style="background: linear-gradient(90deg, rgba(7,12,20,.80), rgba(7,12,20,.52) 26%, rgba(7,12,20,0) 54%), linear-gradient(0deg, rgba(7,12,20,.6), rgba(7,12,20,0) 26%)"></div>
		<div class="logo">${ logo }</div>
		<div class="row g" style="left: 96px; bottom: 74px; gap: 24px; font-size: 21px; letter-spacing: .1em"><b style="font-weight: 500">AMAYO NO KONBINI</b><span style="font-size: 17px; opacity: .85; letter-spacing: .05em">ブラウザで歩く、雨の夜の短い話</span></div>`,
	'left: 96px; top: 92px; height: 560px' ] );

const browser = await chromium.launch( { args: [ '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text' ] } );
for ( const [ picture, file, w, h, body, place, size ] of PAGES ) {

	const page = await browser.newPage( { viewport: { width: w, height: h }, deviceScaleFactor: 1.5 } );
	await page.route( 'http://poster.local/**', async r => { const u = decodeURIComponent( new URL( r.request().url() ).pathname ); const f = u === '/key' ? path.resolve( picture ) : path.join( fonts, u.replace( '/fonts/', '' ) ); await r.fulfill( { body: await readFile( f ), contentType: TYPES[ path.extname( f ) ] } ).catch( () => r.abort() ); } );
	await page.route( 'http://poster.local/', r => r.fulfill( { contentType: 'text/html', body: `<!DOCTYPE html><meta charset="utf-8"><style>${ style } .logo svg { ${ place }; width: auto }</style><div id="p" style="width: ${ w }px; height: ${ h }px"><img src="/key">${ body }</div>` } ) );
	await page.goto( 'http://poster.local/' );
	for ( const [ f, k ] of [ [ 'shippori-mincho', 500 ], [ 'zen-kaku-gothic-new', 500 ], [ 'zen-kaku-gothic-new', 400 ] ] ) await page.addStyleTag( { url: `http://poster.local/fonts/${ f }/${ k }.css` } );
	await page.evaluate( async () => { document.body.offsetHeight; await document.fonts.ready; await new Promise( r => setTimeout( r, 400 ) ); await document.fonts.ready; } );
	await sharp( await page.locator( '#p' ).screenshot() ).resize( size || Math.round( w * 1.5 ) ).jpeg( { quality: 90, mozjpeg: true } ).toFile( file );
	console.log( file, ( await stat( file ) ).size );

}

await browser.close();
