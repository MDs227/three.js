// Renders the signage and packs it into one atlas.
//
//   node tools/signs/build_signs.mjs <fontsource dir> <photo dir> [contact sheet .png]
//
//   <fontsource dir>  .../node_modules/@fontsource with zen-maru-gothic, zen-kaku-gothic-new, noto-sans-jp,
//                     dela-gothic-one, zen-antique, kaisei-decol, yusei-magic (all OFL)
//   <photo dir>       food.png (cut-outs with alpha) and rects.json
//
// in:  signs.html, signs.js      out: assets/signs.webp, js/data/signs.js
// Needs playwright (Chromium) and sharp, looked up next to the fonts first.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const ROOT = path.join( HERE, '../..' );
const SIZE = 2048;	// atlas edge
const PAD = 6;		// bleed around every sign, so neighbours stay 12 px apart
const SS = 4;		// supersampling
const LIMIT = 900 * 1024;

function find( name, dirs ) {

	for ( const d of [ ...dirs, HERE, '/opt/node-tools' ] ) {

		try {

			return createRequire( path.join( d, 'x.js' ) )( name );

		} catch ( e ) {

			if ( e.code !== 'MODULE_NOT_FOUND' ) throw e;

		}

	}

	throw new Error( `${ name } not found: npm i ${ name }` );

}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };

/** open signs.html with fonts and photos served from disk */
export async function open( fonts, photos ) {

	const dirs = [ path.dirname( path.resolve( fonts ) ), path.resolve( fonts, '../..' ) ];
	const { chromium } = find( 'playwright', dirs );
	const browser = await chromium.launch( { args: [ '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text' ] } );
	const page = await browser.newPage( { viewport: { width: 1640, height: 720 }, deviceScaleFactor: SS } );
	const problems = [];
	page.on( 'console', m => m.type() === 'error' && problems.push( m.text() ) );
	page.on( 'pageerror', e => problems.push( String( e ) ) );
	await page.route( 'http://signs.local/**', async route => {

		const [ , top, ...rest ] = decodeURIComponent( new URL( route.request().url() ).pathname ).split( '/' );
		const file = path.join( { fonts, photos, src: HERE }[ top ] || HERE, ...rest );
		await route.fulfill( { path: file, contentType: TYPES[ path.extname( file ) ] } ).catch( () => route.abort() );

	} );
	await page.goto( 'http://signs.local/src/signs.html?build&fonts=/fonts&photos=/photos' );
	await page.waitForFunction( () => document.title === 'DONE', null, { timeout: 120000 } ).catch( () => {

		throw new Error( 'signs.html did not finish: ' + problems.join( ' | ' ) );

	} );
	return { browser, page, sharp: find( 'sharp', dirs ), problems };

}

/** one sign as straight-alpha RGBA at atlas size */
export async function shoot( { page, sharp }, key ) {

	const info = await page.evaluate( k => window.signs.show( k ), key );
	const png = await page.screenshot( { clip: { x: 0, y: 0, width: info.W, height: info.H }, omitBackground: true, scale: 'device' } );
	const { data, info: big } = await sharp( png ).ensureAlpha().raw().toBuffer( { resolveWithObject: true } );
	const w = info.W, h = info.H, out = Buffer.alloc( w * h * 4 );
	if ( big.width !== w * SS || big.height !== h * SS ) throw new Error( `${ key }: got ${ big.width }x${ big.height }` );
	// plain area average on premultiplied colour: no ringing around the type
	for ( let y = 0; y < h; y ++ ) for ( let x = 0; x < w; x ++ ) {

		let r = 0, g = 0, b = 0, a = 0;
		for ( let j = 0; j < SS; j ++ ) for ( let i = 0; i < SS; i ++ ) {

			const p = ( ( y * SS + j ) * big.width + x * SS + i ) * 4, q = data[ p + 3 ];
			r += data[ p ] * q; g += data[ p + 1 ] * q; b += data[ p + 2 ] * q; a += q;

		}

		const o = ( y * w + x ) * 4;
		if ( a ) { out[ o ] = Math.round( r / a ); out[ o + 1 ] = Math.round( g / a ); out[ o + 2 ] = Math.round( b / a ); }
		out[ o + 3 ] = Math.round( a / ( SS * SS ) );

	}

	return { key, w, h, data: out, out: info.out, texts: info.texts };

}
