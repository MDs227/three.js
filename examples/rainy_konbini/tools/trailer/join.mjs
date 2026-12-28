// Joins the sound logs of a recording that was made in parts ( record.mjs --only ... ) into one track.json.
//
//   node tools/trailer/join.mjs <picture dir with track_*.json>
//
// Stops if a picture or the log of a shot is missing.

import { access, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const dir = process.argv[ 2 ], parts = [];
for ( const f of await readdir( dir ) ) if ( /^track_.+\.json$/.test( f ) ) parts.push( JSON.parse( await readFile( path.join( dir, f ), 'utf8' ) ) );

const { fps, frames } = parts[ 0 ], cuts = [], env = [], log = [];
for ( const part of parts ) {

	let i = 0;
	for ( const [ name, from, count ] of part.cuts ) {

		if ( ! cuts.some( c => c[ 0 ] === name ) ) {

			cuts.push( [ name, from, count ] );
			for ( let k = 0; k < count; k ++ ) env[ from + k ] = part.env[ i + k ];
			log.push( ...part.log.filter( e => e[ 0 ] > from && e[ 0 ] <= from + count ) );

		}

		i += count;

	}

}

cuts.sort( ( a, b ) => a[ 1 ] - b[ 1 ] ); log.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
const missing = [];
for ( let i = 0; i < frames; i ++ ) if ( ! env[ i ] || ! await access( path.join( dir, `f_${ String( i + 1 ).padStart( 5, '0' ) }.jpg` ) ).then( () => true, () => false ) ) missing.push( i + 1 );
if ( missing.length ) { console.error( missing.length + ' pictures or logs missing, first: ' + missing.slice( 0, 5 ).join( ' ' ) ); process.exit( 1 ); }

await writeFile( path.join( dir, 'track.json' ), JSON.stringify( { fps, frames, cuts, env, log } ) );
console.log( cuts.map( c => c.join( ' ' ) ).join( ' | ' ), '|', log.length, 'sounds' );
