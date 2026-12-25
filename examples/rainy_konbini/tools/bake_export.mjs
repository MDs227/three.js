// Save the light-bake export of a page: node tools/bake_export.mjs <url> <out.bin>
// The page sets `window.__bake` to the ArrayBuffer of exportForBake() (js/bake_export.js), or to a promise of it.
import { closeSync, openSync, writeSync } from 'node:fs';
import { createRequire } from 'node:module';

const [ , , url, out ] = process.argv;
if ( ! out ) {

	console.error( 'usage: node tools/bake_export.mjs <url> <out.bin>' );
	process.exit( 1 );

}

const { chromium } = await import( process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright/index.mjs' )
	.catch( () => createRequire( import.meta.url )( 'playwright' ) );

const CHUNK = 6 << 20; // multiple of 3, so the base64 pieces join without padding
const t0 = Date.now();
const browser = await chromium.launch( { args: [ '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist' ] } );
let failed = true;
try {

	const page = await browser.newPage( { viewport: { width: 320, height: 180 } } );
	page.on( 'console', m => [ 'error', 'warning' ].includes( m.type() ) && console.log( `[${ m.type() }]`, m.text() ) );
	page.on( 'pageerror', e => console.log( '[pageerror]', e.message ) );
	await page.goto( url, { waitUntil: 'domcontentloaded', timeout: 120000 } );
	await page.waitForFunction( () => window.__bake !== undefined, null, { timeout: 300000 } );
	const { size, head } = await page.evaluate( async () => {

		const b = window.__bakeBytes = new Uint8Array( await window.__bake );
		return { size: b.length, head: JSON.parse( new TextDecoder().decode( b.subarray( 16, 16 + new DataView( b.buffer ).getUint32( 8, true ) ) ) ) };

	} );

	const fd = openSync( out, 'w' );
	for ( let o = 0; o < size; o += CHUNK ) {

		const text = await page.evaluate( ( [ a, n ] ) => new Promise( ( ok, bad ) => {

			const r = new FileReader();
			r.onload = () => ok( r.result.slice( r.result.indexOf( ',' ) + 1 ) );
			r.onerror = bad;
			r.readAsDataURL( new Blob( [ window.__bakeBytes.subarray( a, a + n ) ] ) );

		} ), [ o, CHUNK ] );
		writeSync( fd, Buffer.from( text, 'base64' ) );

	}

	closeSync( fd );
	console.log( `${ out }: ${ ( size / 1e6 ).toFixed( 1 ) } MB, ${ head.tris } triangles, ${ head.emitters } emitting, ${ head.lights.length } lights, ${ ( ( Date.now() - t0 ) / 1000 ).toFixed( 1 ) } s` );
	console.log( 'emitters by material (area m², mean radiance, power = π·L·A):' );
	for ( const s of head.stats.filter( s => s.power > 0 ).slice( 0, 24 ) ) console.log( `  ${ s.name.padEnd( 16 ) } ${ String( s.emitTris ).padStart( 7 ) } tris ${ s.emitArea.toFixed( 2 ).padStart( 9 ) } ${ ( s.power / Math.PI / s.emitArea ).toFixed( 3 ).padStart( 8 ) } ${ s.power.toFixed( 2 ).padStart( 9 ) }` );
	failed = false;

} finally {

	await browser.close();

}

process.exit( failed ? 1 : 0 );
