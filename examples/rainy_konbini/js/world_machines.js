// Fittings and machines of the shop. Each one is built where it stands, seen from its front:
// x to the right, y up, z towards whoever is in front of it.
import * as THREE from 'three';
import { M } from './world_util.js';
import { V, C, signInfo } from './world_kit.js';

const STEEL = 0xb9bdc0, BODY = 0xdcdeda, SOFT = 0xc3c7c6, DARK = 0x2b3036, SLOT = 0x0d0f11;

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

/** the dim line where something stands on a worktop */
function foot( k, X, x0, x1, z0, z1, y = 0 ) {

	k.flat( X.matte, 0xcbc8c0, x0 - 0.014, x1 + 0.014, z0 - 0.014, z1 + 0.014, y + 0.001 );
	k.flat( X.matte, 0x96938c, x0 - 0.005, x1 + 0.005, z0 - 0.005, z1 + 0.005, y + 0.002 );

}

/** price tag of a product, centre at x, y on a front at z */
export function priceTag( k, X, name, x, y, z, s = 1 ) {

	k.sign( X.print, 'pt_' + name, x, y + 0.01 * s, z, 0, { s } ).sign( X.print, 'py_' + signInfo( 'pt_' + name ).yen, x, y - 0.008 * s, z, 0, { s } );

}

// ================================================================ magazines

/** rack w wide with four steps of magazines, back at z = 0; R = random numbers */
export function magazineRack( k, X, w, R ) {

	const SHELF = 0xf3f2ee, SIDE = 0xdcdbd5, LEAN = - 0.27;
	k.bx( X.paint, 0xe4e3dd, - w / 2, w / 2, 0, 1.12, 0, 0.02 );
	k.bx( X.matte, 0x44494f, - w / 2, w / 2, 0, 0.08, 0.02, 0.42 );
	for ( let i = 0; i < 8; i ++ ) k.sign( X.print, 'mg_' + i, ( i - 3.5 ) * w / 8, 1.094, 0.021, 0, { s: 1.3 } );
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
			for ( let q = 1; q < copies; q ++ ) g.flat( X.matte, 0x8a8781, - mw / 2, mw / 2, - q * 0.0055 - 0.0006, - q * 0.0055 + 0.0006, mh );

		}

	}

}

// ================================================================ counter

/**
 * Register, on a counter 0.75 deep (z = ± 0.375, customer in front). Left to right for the customer: change machine with the
 * receipt printer behind it, terminal on the cash drawer with the money tray in front, card reader and scanner.
 */
export function till( k, X, L, hdr, fine ) {

	// drawer, opens to the staff
	foot( k, X, - 0.08, 0.32, - 0.33, 0.09 );
	k.rbox( X.paint, 0x6b7175, 0.4, 0.085, 0.42, 0.12, 0.0445, - 0.12, 0.006 );
	k.box( X.matte, 0x3a3f45, 0.402, 0.003, 0.422, 0.12, 0.076, - 0.12 );
	k.box( X.paint, 0x7b8185, 0.372, 0.058, 0.004, 0.12, 0.039, - 0.331 );
	k.cyl( X.chrome, 0xd5d8da, 0.009, 0.009, 0.006, 10, 0.27, 0.045, - 0.335, Math.PI / 2 );
	// terminal: the staff's screen leans back, customers see its housing
	profile( k, X.paint, BODY, [ [ - 0.075, 0.087 ], [ 0.075, 0.087 ], [ 0.068, 0.15 ], [ 0.02, 0.2 ], [ - 0.02, 0.2 ], [ - 0.075, 0.13 ] ], 0.22, { x: 0.12 } );
	k.box( X.matte, 0x8f9598, 0.14, 0.003, 0.002, 0.12, 0.115, 0.0725, 0, 0.11 );
	const scr = stand( k, M( 0.12, 0.285, - 0.03, 0, Math.PI ).multiply( M( 0, 0, 0, - 0.35 ) ) );
	scr.rbox( X.paint, BODY, 0.345, 0.25, 0.022, 0, 0, 0, 0.008 );
	scr.box( X.gloss, DARK, 0.327, 0.23, 0.002, 0, 0, 0.0115 );
	scr.sign( L.screen, 'sc_pos_clerk', 0, 0.004, 0.0132, 0, { col: hdr( 0.95, 0.95, 0.95 ) } );
	scr.rbox( X.paint, SOFT, 0.21, 0.15, 0.02, 0, - 0.015, - 0.019, 0.008 );
	for ( let i = 0; i < 5; i ++ ) scr.box( X.matte, 0x5f6568, 0.12, 0.004, 0.001, 0, 0.034 - i * 0.011, - 0.0293 );
	k.tube( X.rubber, DARK, [ V( 0.21, 0.2, 0.03 ), V( 0.25, 0.17, 0.09 ), V( 0.262, 0.1, 0.115 ), V( 0.25, 0.012, 0.13 ), V( 0.33, 0.006, 0.1 ), V( 0.36, 0.005, - 0.1 ) ], 0.0035, 16, 5 );
	// what the customer reads
	k.rod( X.metal, 0x9aa0a4, V( 0.1, 0.087, 0.066 ), V( 0.1, 0.42, 0.086 ), 0.01, 8 );
	const cd = stand( k, M( 0.1, 0.44, 0.1, - 0.12 ) );
	cd.rbox( X.paint, BODY, 0.236, 0.156, 0.02, 0, 0, 0, 0.007 );
	cd.box( X.gloss, DARK, 0.224, 0.144, 0.002, 0, 0, 0.0104 );
	cd.sign( L.screen, 'sc_pos_customer', 0, 0, 0.0121, 0, { s: 1.06, col: hdr( 1.0, 1.0, 1.05 ) } );
	// keys for the staff
	const kb = stand( k, M( 0.12, 0.1, - 0.235, 0, Math.PI ).multiply( M( 0, 0, 0, 0.1 ) ) );
	kb.rbox( X.matte, 0x3a3f45, 0.36, 0.018, 0.16, 0, 0, 0, 0.005 );
	if ( fine ) for ( let r = 0; r < 4; r ++ ) for ( let c = 0; c < 10; c ++ ) kb.box( X.matte, c > 7 ? [ 0x3f8a6b, 0x3f8a6b, 0xe9c46a, 0xb8433a ][ r ] : c < 3 ? 0x5b86b0 : 0xe9e7df, 0.026, 0.009, 0.026, - 0.144 + c * 0.032, 0.011, - 0.051 + r * 0.034 );

	// change machine: notes go into the slope, coins into the funnel, the change comes out below
	foot( k, X, - 0.37, - 0.1, - 0.2, 0.17 );
	profile( k, X.paint, BODY, [ [ - 0.2, 0.002 ], [ 0.17, 0.002 ], [ 0.17, 0.065 ], [ 0.105, 0.14 ], [ - 0.2, 0.15 ] ], 0.27, { x: - 0.235 } );
	const sl = stand( k, M( - 0.235, 0.1025, 0.1375, - Math.atan2( 0.065, 0.075 ) ) );
	sl.box( X.gloss, DARK, 0.25, 0.086, 0.003, 0, 0, 0.001 );
	sl.sign( X.print, 'tl_pay', - 0.032, 0.022, 0.0032, 0, { s: 1.12 } );
	sl.box( X.matte, SLOT, 0.1, 0.008, 0.002, 0.05, - 0.012, 0.0025 );
	sl.box( X.metal, STEEL, 0.112, 0.003, 0.004, 0.05, - 0.0055, 0.003 );
	sl.box( L.small, hdr( 0.12, 0.6, 0.95 ), 0.1, 0.003, 0.002, 0.05, - 0.0205, 0.0028 );
	k.sign( X.print, 'tl_change', - 0.318, 0.04, 0.171 );
	k.box( X.matte, SLOT, 0.12, 0.036, 0.002, - 0.19, 0.038, 0.1702 );
	k.rbox( X.metal, STEEL, 0.13, 0.014, 0.034, - 0.19, 0.014, 0.182, 0.005 );
	k.cyl( X.rubber, DARK, 0.05, 0.053, 0.014, 18, - 0.29, 0.155, 0.0 );
	k.cyl( X.metal, 0x8a9094, 0.042, 0.042, 0.001, 18, - 0.29, 0.1625, 0.0 );
	k.box( X.matte, SLOT, 0.034, 0.001, 0.008, - 0.29, 0.1635, 0.0 );
	k.box( X.matte, 0x8f9598, 0.002, 0.002, 0.29, - 0.215, 0.148, - 0.05 );

	// receipt printer, the last slip still in it
	foot( k, X, - 0.355, - 0.205, - 0.35, - 0.215 );
	k.rbox( X.paint, 0x4a5057, 0.15, 0.135, 0.14, - 0.28, 0.0685, - 0.28, 0.01 );
	k.box( X.matte, SLOT, 0.09, 0.003, 0.008, - 0.28, 0.136, - 0.262 );
	k.box( L.small, hdr( 0.1, 0.8, 0.35 ), 0.008, 0.004, 0.002, - 0.225, 0.11, - 0.2095 );
	const slip = stand( k, M( - 0.28, 0.183, - 0.27, - 0.18 ) );
	slip.sign( X.print, 'tl_slip', 0, 0, 0.0004 );
	slip.sheet( X.matte, 0xf4f3ee, 0.058, 0.104, 0, 0, - 0.0004, Math.PI );

	// money tray with a ribbed mat, and the note about bags
	foot( k, X, 0.01, 0.23, 0.165, 0.315 );
	k.rbox( X.rubber, 0x2d5d86, 0.22, 0.012, 0.15, 0.12, 0.0075, 0.24, 0.005 );
	for ( const o of [ - 1, 1 ] ) { k.box( X.rubber, 0x3a72a0, 0.216, 0.013, 0.007, 0.12, 0.017, 0.24 + o * 0.0705 ); k.box( X.rubber, 0x3a72a0, 0.007, 0.013, 0.146, 0.12 + o * 0.1055, 0.017, 0.24 ); }
	for ( let i = 0; i < 9; i ++ ) k.box( X.rubber, 0x4a84b2, 0.19, 0.004, 0.005, 0.12, 0.0145, 0.185 + i * 0.01375 );
	const bag = stand( k, M( 0.12, 0.018, 0.347, - 0.5 ) );
	bag.box( X.paint, 0xe9e8e2, 0.156, 0.034, 0.003, 0, 0, - 0.002 );
	bag.sign( X.print, 'tl_bag', 0, 0, 0.0002 );

	// card reader
	foot( k, X, 0.33, 0.42, 0.2, 0.29 );
	k.rbox( X.matte, DARK, 0.09, 0.03, 0.09, 0.375, 0.017, 0.245, 0.008 );
	const card = stand( k, M( 0.375, 0.075, 0.25, - 0.8 ) );
	card.rbox( X.matte, DARK, 0.092, 0.182, 0.026, 0, 0, 0, 0.01 );
	card.sign( L.screen, 'tl_tap', 0, 0.044, 0.0135, 0, { s: 1.12, col: hdr( 0.85, 0.85, 0.88 ) } );
	for ( let i = 0; i < 12; i ++ ) card.box( X.matte, i < 9 || i === 10 ? 0xd9dbd8 : i === 9 ? 0xb8433a : 0x3f8a6b, 0.018, 0.0105, 0.004, ( i % 3 - 1 ) * 0.024, - 0.014 - Math.floor( i / 3 ) * 0.0165, 0.0135 );

	// hand scanner in its stand
	k.cyl( X.matte, DARK, 0.042, 0.047, 0.014, 18, 0.4, 0.008, - 0.06 );
	k.tube( X.matte, 0x4a5057, [ V( 0.4, 0.012, - 0.06 ), V( 0.4, 0.08, - 0.075 ), V( 0.4, 0.15, - 0.07 ), V( 0.4, 0.185, - 0.03 ) ], 0.006, 8, 6 );
	const gun = stand( k, M( 0.4, 0.2, 0.0, 0.5 ) );
	gun.rbox( X.matte, DARK, 0.066, 0.042, 0.11, 0, 0, 0, 0.014 );
	gun.rbox( X.paint, BODY, 0.05, 0.012, 0.08, 0, 0.02, - 0.006, 0.006 );
	gun.rbox( X.matte, DARK, 0.032, 0.1, 0.036, 0, - 0.052, - 0.036, 0.012, 0, 0.3 );
	gun.box( L.small, hdr( 1.4, 0.12, 0.08 ), 0.044, 0.01, 0.002, 0, 0, 0.0552 );

}

/** a stack of paper cups, upside down */
export function cupStack( k, mat, x, y, z, n, r = 0.04, h = 0.095, col = 0xf3f1ea ) {

	for ( let i = 0; i < n; i ++ ) k.cyl( mat, i % 2 ? 0xdedbd2 : col, r * 0.985, r, 0.007, 14, x, y + 0.0035 + i * 0.0075, z, 0, 0, 0, true );
	k.cyl( mat, col, r * 0.72, r * 0.98, h, 16, x, y + n * 0.0075 + h / 2, z );

}
