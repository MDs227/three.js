// node tools/build_single.mjs [out.html]
// One self-contained page: styles, fonts, pictures, models and code inside a single HTML file.
// It runs from disk without a network and in sandboxed frames whose origin is "null" (claude.ai artifacts).
// Needs esbuild: npm i --no-save esbuild, or ESBUILD=/path/to/node_modules/esbuild/lib/main.js
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const HERE = path.resolve( import.meta.dirname, '..' ), REPO = path.resolve( HERE, '../..' );
const out = path.resolve( process.argv[ 2 ] || path.join( HERE, 'dist/index.html' ) );
const esbuild = createRequire( import.meta.url )( process.env.ESBUILD || 'esbuild' );

const SEARCH = 'Amayo no Konbini (雨夜のコンビニ, Rainy Night Konbini) is a short 3D walking game in the browser, drawn live with three.js. On a rainy night a girl with a clear umbrella crosses the street to a small Japanese convenience store to buy pudding, tea and a rice ball for her brother, uses the ATM, pays, and meets a stray cat. Cel-shaded anime look, wet reflections, warm shop light against blue rain. Keyboard, mouse and touch; Japanese, Traditional Chinese and English; three endings and a photo mode.';

const CREDITS = `雨夜のコンビニ — Rainy Night Konbini
three.js (MIT, © 2010-2026 three.js authors, https://threejs.org) · fflate (MIT, © 2023 Arjun Barrett)
heroine and clerk based on a CC0 VRoid sample model · fonts: SIL Open Font License 1.1
pictures made with GPT Image and by script · sound synthesised in the browser
The full notices are at the end of this file.`;

const js = await esbuild.build( {
	entryPoints: [ path.join( HERE, 'js/main.js' ) ], bundle: true, format: 'esm', minify: true, target: [ 'es2022', 'safari15.4' ], charset: 'utf8', legalComments: 'none', write: false, metafile: true,
	plugins: [ { name: 'three', setup( b ) {

		b.onResolve( { filter: /^three$/ }, () => ( { path: path.join( REPO, 'build/three.module.js' ) } ) );
		b.onResolve( { filter: /^three\/addons\// }, a => ( { path: path.join( REPO, 'examples/jsm', a.path.slice( 13 ) ) } ) );

	} } ]
} );
const code = js.outputFiles[ 0 ].text.replace( /<\/script/gi, '<\\/script' ).replace( /<!--/g, '<\\!--' );

const css = await esbuild.transform( await readFile( path.join( HERE, 'css/ui.css' ), 'utf8' ), { loader: 'css', minify: true, charset: 'utf8' } );

const names = [];
for ( const e of await readdir( path.join( HERE, 'assets' ), { withFileTypes: true } ) ) {

	if ( e.isDirectory() ) for ( const f of await readdir( path.join( HERE, 'assets', e.name ) ) ) names.push( `${ e.name }/${ f }` );
	else names.push( e.name );

}

// fonts first, the pictures of the endings last
const rank = n => n.startsWith( 'fonts/' ) ? 0 : n.startsWith( 'end_' ) ? 2 : 1;
names.sort( ( a, b ) => rank( a ) - rank( b ) || a.localeCompare( b ) );
const files = await Promise.all( names.map( async n => ( await readFile( path.join( HERE, 'assets', n ) ) ).toString( 'base64' ) ) );
const total = files.reduce( ( s, f ) => s + f.length, 0 );
let sum = 0;
const assets = files.map( ( f, i ) => `<script type="text/plain" data-asset="${ names[ i ] }">${ f }</script>\n<script>got(${ ( ( sum += f.length ) / total ).toFixed( 3 ) })</script>` ).join( '\n' );

let html = await readFile( path.join( HERE, 'index.html' ), 'utf8' );
const swap = ( from, to ) => { if ( ! html.includes( from ) ) throw new Error( 'index.html changed: ' + from ); html = html.replace( from, () => to ); };
swap( html.match( /<script type="importmap">.*?<\/script>\n/s )[ 0 ], '' );
swap( '</title>', `</title>\n<meta name="claude:search" content="${ SEARCH }">` );
swap( '<link rel="stylesheet" href="./css/ui.css">', `<style>${ css.code.trim() }</style>` );
swap( '<!DOCTYPE html>\n', `<!DOCTYPE html>\n<!--\n${ CREDITS }\n-->\n` );
swap( '<script type="module" src="./js/main.js"></script>', `<script>
function got( k ) { // the page is long: show how much of it has arrived
	window.pageLoaded = k * 0.6;
	var bar = document.querySelector( '.ti-load i' );
	if ( bar ) bar.style.transform = 'scaleX(' + window.pageLoaded + ')';
}
</script>
${ assets }
<script type="module">
${ code }</script>` );

// at the end: in front they would push the charset out of the first kilobyte
const notices = await readFile( path.join( HERE, 'LICENSES.txt' ), 'utf8' );
if ( /--!?>/.test( notices ) ) throw new Error( 'LICENSES.txt would end the comment it is put in' );
html = `${ html.trimEnd() }\n<!--\n${ notices }-->\n`;

await mkdir( path.dirname( out ), { recursive: true } );
await writeFile( out, html );
const kb = n => ( n / 1024 ).toFixed( 0 ) + ' KB';
console.log( out, kb( Buffer.byteLength( html ) ), '| code', kb( Buffer.byteLength( code ) ), '| assets', kb( total ), `(${ names.length })` );
const by = Object.entries( Object.values( js.metafile.outputs )[ 0 ].inputs ).map( ( [ f, v ] ) => [ path.basename( f ), v.bytesInOutput ] ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 8 );
console.log( by.map( ( [ f, n ] ) => `${ f } ${ kb( n ) }` ).join( ', ' ) );
