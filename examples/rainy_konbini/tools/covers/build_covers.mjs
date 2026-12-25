// Sets the magazines of the shop in type and photographs them.
//
//   node tools/covers/build_covers.mjs <fontsource dir> <photo dir> <out dir>
//
//   <fontsource dir>  .../node_modules/@fontsource with shippori-mincho, zen-antique, zen-kaku-gothic-new, zen-maru-gothic (all OFL)
//   <photo dir>       cat, alley, train, record .jpg ( 640 x 889, no print on them ) and mags.png, the sheet of the rack
//
// out: assets/covers.webp ( five pages, 576 x 800 each ) and <out dir>/mags.png for tools/build_textures.py
// Needs playwright (Chromium) and sharp, looked up next to the fonts first.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const HERE = path.dirname( fileURLToPath( import.meta.url ) ), [ , , fonts, photos, out ] = process.argv;
const dirs = [ path.dirname( path.resolve( fonts ) ), path.resolve( fonts, '../..' ), HERE, '/opt/node-tools' ];
const find = name => { for ( const d of dirs ) try { return createRequire( path.join( d, 'x.js' ) )( name ); } catch ( e ) { if ( e.code !== 'MODULE_NOT_FOUND' ) throw e; } throw new Error( name + ' not found' ); };
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg' };
const FACES = [ [ 'shippori-mincho', 500 ], [ 'shippori-mincho', 600 ], [ 'shippori-mincho', 700 ], [ 'shippori-mincho', 800 ], [ 'zen-antique', 400 ], [ 'zen-kaku-gothic-new', 500 ], [ 'zen-kaku-gothic-new', 700 ], [ 'zen-kaku-gothic-new', 900 ], [ 'zen-maru-gothic', 900 ] ];

const { chromium } = find( 'playwright' ), sharp = find( 'sharp' );
const browser = await chromium.launch( { args: [ '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text' ] } );
const page = await browser.newPage( { viewport: { width: 3200, height: 2480 }, deviceScaleFactor: 2 } );
page.on( 'pageerror', e => console.error( String( e ) ) );
await page.route( 'http://covers.local/**', async route => {

	const [ , top, ...rest ] = decodeURIComponent( new URL( route.request().url() ).pathname ).split( '/' );
	const file = path.join( { fonts, photos, src: HERE }[ top ] || HERE, ...rest );
	await route.fulfill( { body: await readFile( file ), contentType: TYPES[ path.extname( file ) ] } ).catch( () => route.abort() );

} );
await page.goto( 'http://covers.local/src/covers.html' );
for ( const [ f, w ] of FACES ) await page.addStyleTag( { url: `http://covers.local/fonts/${ f }/${ w }.css` } );
await page.evaluate( async () => { document.body.offsetHeight; await document.fonts.ready; await new Promise( r => setTimeout( r, 400 ) ); await document.fonts.ready; } );
const sheet = await page.locator( '#sheet' ).screenshot(), rack = await page.locator( '#rack' ).screenshot();
const file = path.join( HERE, '../../assets/covers.webp' );
await sharp( sheet ).resize( 576 * 5, 800, { kernel: 'lanczos3' } ).webp( { quality: 80, effort: 6, smartSubsample: true } ).toFile( file );
await sharp( sheet ).resize( 576 * 5, 800, { kernel: 'lanczos3' } ).png().toFile( path.join( out, 'covers.png' ) );
await sharp( rack ).resize( 1144, 1536, { kernel: 'lanczos3' } ).png().toFile( path.join( out, 'mags.png' ) );
console.log( 'covers.webp', ( await stat( file ) ).size );
await browser.close();
