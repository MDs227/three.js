// Fittings and machines of the shop. Each one is built where it stands, seen from its front:
// x to the right, y up, z towards whoever is in front of it.
import * as THREE from 'three';
import { M } from './world_util.js';

/** the same kit for something that stands at `at`: all that is added goes through that matrix first */
export function stand( kit, at ) {

	const s = Object.create( kit ), put = m => m ? at.clone().multiply( m ) : at;
	s.geo = ( mat, col, geo, m = null ) => { kit.geo( mat, col, geo, put( m ) ); return s; };
	s.B = { add: ( geo, mat, m, col ) => kit.B.add( geo, mat, put( m ), col ) };
	return s;

}

/** a body whose side view stays the same along its width; pts = [ [ z, y ], … ], r = bevel */
export function profile( kit, mat, col, pts, w, { x = 0, r = 0.006 } = {} ) {

	const g = new THREE.ExtrudeGeometry( new THREE.Shape( pts.map( p => new THREE.Vector2( ...p ) ) ), { depth: w - 2 * r, bevelEnabled: r > 0, bevelThickness: r, bevelSize: r, bevelOffset: - r, bevelSegments: 1 } );
	return kit.geo( mat, col, g, M( x + w / 2 - r, 0, 0, 0, - Math.PI / 2, 0 ) );

}

// ================================================================ magazines

/** rack w wide with four steps of magazines, back at z = 0; R = random numbers */
export function magazineRack( k, X, w, R ) {

	const SHELF = 0xf3f2ee, SIDE = 0xdcdbd5, LEAN = - 0.27;
	k.bx( X.paint, 0xe4e3dd, - w / 2, w / 2, 0, 1.12, 0, 0.02 );
	k.bx( X.matte, 0x44494f, - w / 2, w / 2, 0, 0.08, 0.02, 0.42 );
	for ( const x of [ - w / 2, 0, w / 2 ] ) profile( k, X.paint, SIDE, [ [ 0, 0 ], [ 0.465, 0 ], [ 0.465, 0.17 ], [ 0.15, 1.115 ], [ 0, 1.115 ] ], 0.02, { x, r: 0.004 } );
	// sixteen covers, dealt like cards: two of the same never lie far apart, and no title comes back soon
	const deck = Array.from( { length: 16 }, ( _, i ) => i );
	for ( let i = 15; i; i -- ) { const j = Math.floor( R() * ( i + 1 ) ); [ deck[ i ], deck[ j ] ] = [ deck[ j ], deck[ i ] ]; }
	let n = 0;
	for ( let t = 0; t < 4; t ++ ) {

		const y = 0.1 + t * 0.235, z = 0.42 - t * 0.105;
		n += 6; // or the same titles would stand above each other
		k.bx( X.paint, SHELF, - w / 2, w / 2, y - 0.012, y, z - 0.16, z + 0.02 );
		k.sheet( X.paint, 0xc9c8c1, w - 0.02, 0.27, 0, y + 0.13, z - 0.066, 0, LEAN );
		k.bx( X.paint, 0xe9e8e3, - w / 2, w / 2, y - 0.012, y + 0.026, z + 0.02, z + 0.024 );
		k.bx( X.metal, 0xb9bdc0, - w / 2, w / 2, y + 0.026, y + 0.029, z + 0.018, z + 0.026 );
		for ( const half of [ - 1, 1 ] ) for ( let i = 0, left = 0; i < 11; i ++, left -- ) {

			if ( left <= 0 ) { n ++; left = 1 + Math.floor( R() * 2 ); }
			if ( R() < 0.03 ) continue;
			const id = deck[ n % 16 ], s = id % 5 === 3 ? 0.92 : 1, mw = 0.2 * s, mh = 0.27 * s, copies = 2 + Math.floor( R() * 4 ), thick = copies * 0.0055;
			const c = id % 4, r = Math.floor( id / 4 ), g = stand( k, M( half * w / 4 + ( i - 5 ) * 0.2145 + ( R() - 0.5 ) * 0.008, y + 0.001, z + 0.012, LEAN, 0, ( R() - 0.5 ) * 0.02 ) );
			g.pic( X.mags, [ ( c + 0.004 ) / 4, 1 - ( r + 0.996 ) / 4, ( c + 0.996 ) / 4, 1 - ( r + 0.004 ) / 4 ], mw, mh, 0, mh / 2, 0.0008 );
			g.box( X.matte, 0xe8e5dc, mw - 0.001, mh - 0.001, thick, 0, mh / 2, - thick / 2 );
			for ( let q = 1; q < copies; q ++ ) g.box( X.matte, 0x8a8781, mw, 0.0008, 0.001, 0, mh, - q * 0.0055 );

		}

	}

}
