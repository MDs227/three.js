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
import { writeFile, mkdir } from 'node:fs/promises';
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

// ---------------------------------------------------------------- main

/** MaxRects packing: several orders and fit rules are tried, the first that takes every sign wins */
function pack( items ) {

	const orders = [
		( a, b ) => b.h - a.h || b.w - a.w, ( a, b ) => b.w - a.w || b.h - a.h,
		( a, b ) => b.w * b.h - a.w * a.h, ( a, b ) => Math.max( b.w, b.h ) - Math.max( a.w, a.h ) || b.w * b.h - a.w * a.h
	];
	const rules = [
		( f, w, h ) => [ Math.min( f.w - w, f.h - h ), Math.max( f.w - w, f.h - h ) ],
		( f, w, h ) => [ f.y + h, f.x ],
		( f, w, h ) => [ f.w * f.h - w * h, Math.min( f.w - w, f.h - h ) ]
	];
	for ( const order of orders ) for ( const rule of rules ) {

		if ( tryPack( [ ...items ].sort( ( a, b ) => order( a, b ) || a.key.localeCompare( b.key, 'en' ) ), rule ) ) return Math.max( ...items.map( it => it.y + it.h + PAD ) );

	}

	throw new Error( 'atlas full: lower the DENSITY of the least visible signs in signs.js' );

}

function tryPack( items, rule ) {

	let free = [ { x: 0, y: 0, w: SIZE, h: SIZE } ];
	for ( const it of items ) {

		const w = it.w + PAD * 2, h = it.h + PAD * 2;
		let best = null, score;
		for ( const f of free ) {

			if ( w > f.w || h > f.h ) continue;
			const q = rule( f, w, h );
			if ( ! best || q[ 0 ] < score[ 0 ] || q[ 0 ] === score[ 0 ] && q[ 1 ] < score[ 1 ] ) { best = f; score = q; }

		}

		if ( ! best ) return false;
		const { x, y } = best;
		it.x = x + PAD;
		it.y = y + PAD;
		const next = [];
		for ( const f of free ) {

			if ( x >= f.x + f.w || x + w <= f.x || y >= f.y + f.h || y + h <= f.y ) { next.push( f ); continue; }
			if ( x > f.x ) next.push( { x: f.x, y: f.y, w: x - f.x, h: f.h } );
			if ( x + w < f.x + f.w ) next.push( { x: x + w, y: f.y, w: f.x + f.w - x - w, h: f.h } );
			if ( y > f.y ) next.push( { x: f.x, y: f.y, w: f.w, h: y - f.y } );
			if ( y + h < f.y + f.h ) next.push( { x: f.x, y: y + h, w: f.w, h: f.y + f.h - y - h } );

		}

		// drop free rectangles that lie inside another
		free = next.filter( ( a, i ) => ! next.some( ( b, j ) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
			&& ( j < i || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h ) ) );

	}

	return true;

}

/** copy a sign into the atlas and fill its padding */
function place( atlas, { x, y, w, h, data, alpha } ) {

	const cw = w + PAD * 2, ch = h + PAD * 2, cell = Buffer.alloc( cw * ch * 4 ), known = new Uint8Array( cw * ch );
	for ( let j = 0; j < ch; j ++ ) for ( let i = 0; i < cw; i ++ ) {

		const sx = Math.max( 0, Math.min( w - 1, i - PAD ) ), sy = Math.max( 0, Math.min( h - 1, j - PAD ) );
		if ( alpha && ( sx !== i - PAD || sy !== j - PAD ) ) continue;
		data.copy( cell, ( j * cw + i ) * 4, ( sy * w + sx ) * 4, ( sy * w + sx ) * 4 + 4 );
		if ( cell[ ( j * cw + i ) * 4 + 3 ] ) known[ j * cw + i ] = 1;

	}

	// grow the colour outwards ring by ring under the transparent pixels; alpha stays as it is
	for ( let more = alpha; more; ) {

		const next = [];
		for ( let p = 0; p < cw * ch; p ++ ) {

			if ( known[ p ] ) continue;
			const i = p % cw, j = p / cw | 0;
			let r = 0, g = 0, b = 0, c = 0;
			for ( let dy = - 1; dy <= 1; dy ++ ) for ( let dx = - 1; dx <= 1; dx ++ ) {

				const u = i + dx, v = j + dy, q = v * cw + u;
				if ( u < 0 || v < 0 || u >= cw || v >= ch || ! known[ q ] ) continue;
				r += cell[ q * 4 ]; g += cell[ q * 4 + 1 ]; b += cell[ q * 4 + 2 ]; c ++;

			}

			if ( c ) next.push( [ p, r / c, g / c, b / c ] );

		}

		for ( const [ p, r, g, b ] of next ) {

			cell[ p * 4 ] = Math.round( r ); cell[ p * 4 + 1 ] = Math.round( g ); cell[ p * 4 + 2 ] = Math.round( b );
			known[ p ] = 1;

		}

		more = next.length > 0;

	}

	for ( let j = 0; j < ch; j ++ ) cell.copy( atlas, ( ( y - PAD + j ) * SIZE + x - PAD ) * 4, j * cw * 4, ( j + 1 ) * cw * 4 );

}

/** every sign at 1:1 with its name, for checking by eye */
async function contact( sharp, items, file ) {

	const W = 1960, GAP = 14, LABEL = 16, rows = [];
	let x = GAP, y = GAP, high = 0;
	for ( const it of items ) {

		const cw = Math.max( it.w, it.key.length * 7 + 60 );
		if ( x + cw + GAP > W ) { x = GAP; y += high + LABEL + GAP; high = 0; }
		rows.push( { it, x, y } );
		x += cw + GAP;
		high = Math.max( high, it.h );

	}

	const H = y + high + LABEL + GAP;
	const labels = rows.map( r => `<text x="${ r.x }" y="${ r.y + 11 }">${ r.it.key } ${ r.it.w }x${ r.it.h }</text>` ).join( '' );
	const layers = rows.map( r => ( { input: r.it.data, raw: { width: r.it.w, height: r.it.h, channels: 4 }, left: r.x, top: r.y + LABEL } ) );
	layers.push( { input: Buffer.from( `<svg xmlns="http://www.w3.org/2000/svg" width="${ W }" height="${ H }" font-family="monospace" font-size="11" fill="#fff">${ labels }</svg>` ), left: 0, top: 0 } );
	await mkdir( path.dirname( path.resolve( file ) ), { recursive: true } );
	await sharp( { create: { width: W, height: H, channels: 4, background: '#5b616b' } } ).composite( layers ).png().toFile( file );
	return `${ W }x${ H }`;

}

async function main() {

	const [ fonts, photos, sheet ] = process.argv.slice( 2 );
	if ( ! photos ) throw new Error( 'usage: node build_signs.mjs <fontsource dir> <photo dir> [contact sheet .png]' );
	const ctx = await open( fonts, photos ), items = [], bad = [];
	try {

		for ( const s of await ctx.page.evaluate( () => window.signs.list() ) ) {

			const shot = await shoot( ctx, s.key );
			if ( shot.out.length ) bad.push( `${ s.key }: text leaves the sheet: ${ shot.out.join( ' / ' ) }` );
			if ( ! s.alpha ) for ( let i = 3; i < shot.data.length; i += 4 ) if ( shot.data[ i ] !== 255 ) { bad.push( `${ s.key }: not opaque, but not marked alpha` ); break; }
			items.push( { ...shot, alpha: s.alpha, m: s.m, unit: s.unit, parts: s.parts } );

		}

		if ( ctx.problems.length ) bad.push( ...ctx.problems );

	} finally {

		await ctx.browser.close();

	}

	if ( bad.length ) throw new Error( 'signs are broken:\n  ' + bad.join( '\n  ' ) );

	const used = pack( items ), atlas = Buffer.alloc( SIZE * SIZE * 4 );
	for ( const it of items ) place( atlas, it );

	const { sharp } = ctx;
	let webp, quality = 94;
	for ( ; ; quality -= 2 ) {

		webp = await sharp( atlas, { raw: { width: SIZE, height: SIZE, channels: 4 } } ).webp( { quality, alphaQuality: 100, smartSubsample: true, effort: 6, exact: true } ).toBuffer();
		if ( webp.length <= LIMIT ) break;
		if ( quality <= 70 ) throw new Error( `signs.webp is ${ webp.length } bytes at quality ${ quality }` );

	}

	const uv = v => + ( v / SIZE ).toFixed( 6 );
	const entry = ( key, x, y, w, h, m, more = '' ) => `\t${ key }: { u0: ${ uv( x + 0.5 ) }, v0: ${ uv( SIZE - y - h + 0.5 ) }, u1: ${ uv( x + w - 0.5 ) }, v1: ${ uv( SIZE - y - 0.5 ) }, w: ${ + m[ 0 ].toFixed( 4 ) }, h: ${ + m[ 1 ].toFixed( 4 ) }${ more } }`;
	const lines = items.flatMap( it => {

		if ( ! it.parts ) return [ entry( it.key, it.x, it.y, it.w, it.h, it.m ) ];
		const sx = it.w / it.unit[ 0 ], sy = it.h / it.unit[ 1 ];
		return Object.entries( it.parts ).map( ( [ key, { at: [ x, y, w, h ], yen } ] ) => entry( key, it.x + x * sx, it.y + y * sy, w * sx, h * sy, [ w * it.m[ 0 ] / it.unit[ 0 ], h * it.m[ 1 ] / it.unit[ 1 ] ], yen ? `, yen: ${ yen }` : '' ) );

	} );
	await mkdir( path.join( ROOT, 'assets' ), { recursive: true } );
	await mkdir( path.join( ROOT, 'js/data' ), { recursive: true } );
	await writeFile( path.join( ROOT, 'assets/signs.webp' ), webp );
	await writeFile( path.join( ROOT, 'js/data/signs.js' ), `// Written by tools/signs/build_signs.mjs - do not edit.\n// Rectangles in assets/signs.webp (uv origin bottom left, inset half a texel); w, h = size in metres.\n\nexport const SIGNS = {\n${ lines.join( ',\n' ) }\n};\n` );

	const area = items.reduce( ( a, it ) => a + it.w * it.h, 0 );
	console.log( `${ items.length } signs, rows used ${ used }/${ SIZE }, sign area ${ ( 100 * area / SIZE / SIZE ).toFixed( 1 ) }%, signs.webp ${ webp.length } bytes (q${ quality })` );
	if ( sheet ) console.log( `contact sheet ${ await contact( sharp, items, sheet ) } ${ sheet }` );

}

if ( process.argv[ 1 ] && path.resolve( process.argv[ 1 ] ) === fileURLToPath( import.meta.url ) ) await main();
