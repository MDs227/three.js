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
		k.bx( X.paint, SHELF, - w / 2, w / 2, y - 0.012, y, Math.max( 0.01, z - 0.16 ), z + 0.02 );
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

/** rounded block with the outline pts = [ [ x, z ], … ], lying flat, h high */
function slabGeo( pts, h, r ) {

	return new THREE.ExtrudeGeometry( new THREE.Shape( pts.map( ( [ x, z ] ) => new THREE.Vector2( x, - z ) ) ), { depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: - r, bevelSegments: 2, curveSegments: 4 } ).rotateX( - Math.PI / 2 ).translate( 0, r, 0 );

}

const TRI = [ [ - 0.04, 0.025 ], [ 0.04, 0.025 ], [ 0, - 0.043 ] ];

/** pot of oden, 0.76 × 0.46: eight parts, seven kinds, the last one is for the ladle */
export function oden( k, X, R, fine ) {

	const W = 0.76, D = 0.46, H = 0.19, POT = 0xa9aeb1, S = 0.164; // S = surface of the broth
	const tint = ( col, k0 = 0.88 ) => new THREE.Color( col ).multiplyScalar( k0 + R() * 0.2 );
	foot( k, X, - W / 2, W / 2, - D / 2, D / 2 );
	k.bx( X.matte, DARK, - W / 2 + 0.015, W / 2 - 0.015, 0, 0.018, - D / 2 + 0.015, D / 2 - 0.015 );
	for ( const s of [ - 1, 1 ] ) {

		k.bx( X.metal, POT, - W / 2, W / 2, 0.018, H, s > 0 ? D / 2 - 0.014 : - D / 2, s > 0 ? D / 2 : - D / 2 + 0.014 );
		k.bx( X.metal, POT, s > 0 ? W / 2 - 0.014 : - W / 2, s > 0 ? W / 2 : - W / 2 + 0.014, 0.018, H, - D / 2 + 0.014, D / 2 - 0.014 );
		k.rod( X.chrome, 0xc9cdd0, V( - W / 2, H, s * ( D / 2 - 0.004 ) ), V( W / 2, H, s * ( D / 2 - 0.004 ) ), 0.007, 8, false );
		k.rod( X.chrome, 0xc9cdd0, V( s * ( W / 2 - 0.004 ), H, - D / 2 ), V( s * ( W / 2 - 0.004 ), H, D / 2 ), 0.007, 8, false );

	}

	k.flat( X.gloss, 0x6a4417, - W / 2 + 0.012, W / 2 - 0.012, - D / 2 + 0.012, D / 2 - 0.012, S );
	// eyes of fat on the broth, most of them along the walls of a compartment
	if ( fine ) for ( let i = 0; i < 64; i ++ ) {

		const c = ( i % 4 - 1.5 ) * W / 4, s = i % 8 < 4 ? 1 : - 1, wall = R() < 0.6, r = 0.0025 + 0.0065 * R() * R();
		const x = c + ( wall ? ( R() < 0.5 ? - 1 : 1 ) * ( 0.078 + 0.008 * R() ) : 0.16 * ( R() - 0.5 ) ), z = s * ( 0.012 + 0.195 * R() );
		k.geo( X.gloss, tint( 0x94652a, 0.92 ), new THREE.CircleGeometry( r, 10 ), M( x, S + 0.0006, z, - Math.PI / 2 ) );

	}

	for ( let i = - 1; i < 2; i ++ ) k.bx( X.metal, 0xb4b9bc, i * W / 4 - 0.002, i * W / 4 + 0.002, S - 0.02, H - 0.004, - D / 2 + 0.014, D / 2 - 0.014 );
	k.bx( X.metal, 0xb4b9bc, - W / 2 + 0.014, W / 2 - 0.014, S - 0.02, H - 0.004, - 0.002, 0.002 );
	const cell = ( i, back ) => [ ( i - 1.5 ) * W / 4, back ? - 0.11 : 0.11 ];

	// 大根: thick slices, cut crosswise on top
	{

		const [ cx, cz ] = cell( 0 );
		for ( const [ x, y, z, a, b ] of [ [ - 0.042, 0, - 0.045, 0.1, 0 ], [ 0.042, 0.002, - 0.05, - 0.08, 0.1 ], [ - 0.04, 0.004, 0.042, 0, 0.12 ], [ 0.044, 0, 0.04, 0.12, - 0.1 ], [ 0.004, 0.022, 0.0, 0.16, - 0.14 ] ] ) {

			const d = stand( k, M( cx + x, S + y, cz + z, a, 0, b ) ), t = R() * 3;
			d.cyl( X.gloss, tint( 0xc99a50 ), 0.0385, 0.0375, 0.032, 20, 0, 0, 0 );
			d.cyl( X.gloss, tint( 0xe9cf98, 0.95 ), 0.034, 0.0378, 0.004, 20, 0, 0.0178, 0 );
			for ( const o of [ 0, 1 ] ) d.box( X.matte, 0xb98b48, 0.05, 0.0008, 0.0018, 0, 0.0198, 0, t + o * Math.PI / 2 );

		}

	}

	// 玉子
	{

		const [ cx, cz ] = cell( 1 ), g = new THREE.SphereGeometry( 0.0235, 14, 10 ).scale( 1, 1, 1.28 );
		for ( const [ x, z, a, u ] of [ [ - 0.05, - 0.05, 0.4, 0 ], [ 0.004, - 0.056, 1.9, 0 ], [ 0.055, - 0.045, 0.9, 0 ], [ - 0.045, 0.03, 2.6, 0 ], [ 0.012, 0.042, 0.1, 0 ], [ 0.056, 0.03, 1.2, 0 ], [ - 0.016, - 0.01, 1.0, 0.018 ], [ 0.034, - 0.006, 2.2, 0.016 ] ] ) k.geo( X.gloss, tint( 0xd6a566 ), g, M( cx + x, S + 0.004 + u, cz + z, 0, a, 0 ) );

	}

	// こんにゃく: brownish grey triangles, scored, with dark specks of seaweed
	{

		const [ cx, cz ] = cell( 2 ), g = slabGeo( TRI, 0.024, 0.004 );
		for ( const [ x, y, z, a, ry, rx ] of [ [ - 0.04, 0, - 0.045, 0, 0.3, 0 ], [ 0.044, 0.002, - 0.04, 0.1, 2.4, 0 ], [ - 0.036, 0.002, 0.045, 0, 1.5, 0.1 ], [ 0.045, 0, 0.044, 0, 3.4, 0 ], [ 0.002, 0.02, - 0.002, 0.22, 0.9, 0.12 ], [ 0.03, 0.03, 0.03, - 0.25, 2.0, 0.2 ] ] ) {

			const t = stand( k, M( cx + x, S - 0.006 + y, cz + z, rx, ry, a ) );
			t.geo( X.gloss, tint( 0x675c50 ), g );
			for ( let i = - 1; i < 2; i ++ ) t.box( X.matte, 0x453c34, 0.044 - Math.abs( i ) * 0.008, 0.0008, 0.0014, i * 0.004, 0.0242, 0.012 - ( i + 1 ) * 0.011, 0.5 );
			if ( fine ) for ( let i = 0; i < 9; i ++ ) { const u = R(), v = R() * ( 1 - u ); t.box( X.matte, 0x2f2a26, 0.0016, 0.0006, 0.0016, ( u - 0.5 ) * 0.052, 0.0242, 0.02 - v * 0.05, R() * 3 ); }

		}

	}

	// 牛すじ串: the sticks stand out of the pot
	{

		const [ cx, cz ] = cell( 3 ), g = new THREE.IcosahedronGeometry( 0.0155, 1 );
		for ( let i = 0; i < 5; i ++ ) {

			const a = V( cx - 0.055 + i * 0.024, S - 0.012, cz + 0.055 - i * 0.012 ), b = V( cx - 0.012 + i * 0.026, S + 0.105, cz - 0.07 - i * 0.008 ), d = b.clone().sub( a );
			k.rod( X.matte, 0xd9b980, a, b, 0.0021, 5, false );
			for ( let j = 0; j < 3; j ++ ) k.geo( X.gloss, tint( [ 0x7a4524, 0x92582f, 0x6b3a1e ][ j ] ), g, M().compose( a.clone().addScaledVector( d, 0.06 + j * 0.17 ), new THREE.Quaternion().setFromEuler( new THREE.Euler( R() * 3, R() * 3, 0 ) ), V( 1.15, 0.85, 1 ) ) );

		}

	}

	// ちくわ: pale ends, browned skin, a hole right through
	{

		const [ cx, cz ] = cell( 0, true );
		for ( const [ x, y, z, a, e ] of [ [ - 0.045, 0.004, 0.0, 0.25, 0.05 ], [ - 0.005, 0.002, 0.004, 0.18, 0 ], [ 0.036, 0.004, 0.0, 0.3, 0.06 ], [ - 0.022, 0.028, 0.002, - 0.35, 0.1 ], [ 0.024, 0.028, 0.0, - 0.2, - 0.08 ] ] ) {

			const t = stand( k, M( cx + x, S + y, cz + z, Math.PI / 2 + e, 0, a ) );
			t.cyl( X.gloss, tint( 0xb0682b ), 0.0165, 0.0165, 0.084, 12, 0, 0, 0, 0, 0, 0, true );
			for ( const s of [ - 1, 1 ] ) { t.cyl( X.gloss, 0xe8d2a6, 0.016, 0.016, 0.02, 12, 0, s * 0.052, 0 ); t.cyl( X.matte, 0x4a2f18, 0.0065, 0.0065, 0.001, 8, 0, s * 0.0622, 0 ); }

		}

	}

	// はんぺん: white and puffy
	{

		const [ cx, cz ] = cell( 1, true ), g = slabGeo( TRI.map( ( [ x, z ] ) => [ x * 1.12, z * 1.12 ] ), 0.027, 0.009 );
		for ( const [ x, y, z, ry, rx ] of [ [ - 0.042, 0, - 0.045, 0.2, 0.05 ], [ 0.045, 0, - 0.042, 1.8, 0 ], [ - 0.04, 0, 0.045, 3.3, - 0.05 ], [ 0.046, 0, 0.045, 0.9, 0 ], [ 0.004, 0.02, 0.0, 2.6, 0.16 ] ] ) k.geo( X.matte, tint( 0xf6f0e0, 0.92 ), g, M( cx + x, S - 0.006 + y, cz + z, rx, ry, 0 ) );

	}

	// 結び昆布
	{

		const [ cx, cz ] = cell( 2, true );
		for ( const [ x, y, z ] of [ [ - 0.05, 0, - 0.05 ], [ 0.005, 0.002, - 0.055 ], [ 0.055, 0, - 0.045 ], [ - 0.045, 0.002, 0.01 ], [ 0.012, 0.004, 0.0 ], [ 0.055, 0.002, 0.015 ], [ - 0.02, 0, 0.055 ], [ 0.035, 0, 0.058 ] ] ) {

			const t = stand( k, M( cx + x, S + 0.006 + y, cz + z, R() * 0.4, R() * 6, 0 ) );
			t.geo( X.gloss, tint( 0x39422a ), new THREE.TorusKnotGeometry( 0.0115, 0.0062, fine ? 28 : 16, 5, 2, 3 ).scale( 1.2, 1, 0.8 ), M( 0, 0, 0, Math.PI / 2 ) );
			for ( const s of [ - 1, 1 ] ) t.box( X.gloss, 0x30381f, 0.034, 0.003, 0.014, s * 0.028, - 0.003, 0, s * 0.3, 0, s * - 0.25 );

		}

	}

	// ladle and tongs in the free part
	{

		const [ cx, cz ] = cell( 3, true );
		k.geo( X.metal, 0xc6cacd, new THREE.SphereGeometry( 0.036, 16, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2 ), M( cx - 0.03, S + 0.014, cz + 0.02, 0.12, 0, - 0.1 ) );
		k.geo( X.metal, 0x6f7578, new THREE.CylinderGeometry( 0.034, 0.034, 0.0006, 16 ), M( cx - 0.03, S + 0.008, cz + 0.02 ) );
		k.tube( X.metal, 0xc6cacd, [ V( cx - 0.002, S + 0.014, cz + 0.002 ), V( cx + 0.02, S + 0.05, cz - 0.02 ), V( cx + 0.05, S + 0.2, cz - 0.075 ), V( cx + 0.056, S + 0.225, cz - 0.09 ), V( cx + 0.05, S + 0.215, cz - 0.105 ) ], 0.0042, 14, 6 );
		for ( const s of [ - 1, 1 ] ) {

			const a = V( cx + 0.05 + s * 0.012, S - 0.01, cz + 0.05 ), b = V( cx + 0.085 + s * 0.003, S + 0.17, cz - 0.03 );
			k.rod( X.metal, 0xc6cacd, a, b, 0.0036, 5, false );

		}

		k.rbox( X.metal, 0xc6cacd, 0.016, 0.03, 0.012, cx + 0.0855, S + 0.168, cz - 0.029, 0.004 );

	}

	// price tags in the order of the parts, front row first
	[ 'daikon', 'tamago', 'konnyaku', 'gyusuji', 'chikuwa', 'hanpen', 'kombu' ].forEach( ( name, i ) => priceTag( k, X, name, ( i - 3 ) * 0.106, 0.1, D / 2 + 0.0015, 0.98 ) );
	// the board stands behind the pot, so the food is seen
	k.box( X.paint, C.navy, 0.86, 0.2, 0.014, 0, 0.52, - 0.262 );
	k.sign( X.print, 'sg_oden', 0, 0.52, - 0.2545, 0, { s: 0.94 } );
	for ( const s of [ - 0.36, 0.36 ] ) k.rod( X.metal, STEEL, V( s, 0, - 0.276 ), V( s, 0.6, - 0.276 ), 0.007, 6 );
	// lid, leaning against the pot
	const lid = stand( k, M( - W / 2 - 0.036, 0.004, - 0.02, 0, 0, - 0.2 ) );
	lid.rbox( X.metal, 0xbfc4c7, 0.01, 0.2, 0.36, 0, 0.1, 0, 0.004 );
	lid.cyl( X.matte, DARK, 0.014, 0.018, 0.02, 12, - 0.014, 0.1, 0, 0, 0, Math.PI / 2 );
	// bowls and their lids
	for ( let i = 0; i < 9; i ++ ) k.cyl( X.gloss, i % 2 ? 0xdcd9d0 : 0xf1efe8, 0.06, 0.057, 0.008, 18, - 0.52, 0.055 + i * 0.0095, 0.13, 0, 0, 0, true );
	k.cyl( X.gloss, 0xf1efe8, 0.057, 0.044, 0.052, 18, - 0.52, 0.027, 0.13 );
	k.cyl( X.gloss, 0x9a958a, 0.054, 0.05, 0.001, 18, - 0.52, 0.128, 0.13 );

}

/** steamed bun: round body, pleats gathered into a small swirl on top. The folds are darker faces: the shop's light is too even to draw them */
function bun( k, mat, x, y, z, seg ) {

	const P = [ [ 0.0005, 0 ], [ 0.03, 0 ], [ 0.046, 0.004 ], [ 0.0525, 0.015 ], [ 0.052, 0.027 ], [ 0.047, 0.037 ], [ 0.0385, 0.0455 ], [ 0.029, 0.051 ], [ 0.019, 0.0548 ], [ 0.011, 0.0572 ], [ 0.005, 0.0572 ], [ 0.0005, 0.055 ] ];
	const smooth = THREE.MathUtils.smoothstep, fold = ( x, y, z ) => { const r = Math.hypot( x, z ); return Math.pow( 1 - Math.abs( Math.sin( Math.atan2( z, x ) * 9 + ( 0.05 - r ) * 55 ) ), 2 ) * smooth( y, 0.022, 0.048 ); };
	let g = new THREE.LatheGeometry( P.map( p => new THREE.Vector2( ...p ) ), seg );
	const p = g.attributes.position, f = [];
	for ( let i = 0; i < p.count; i ++ ) {

		const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i ), r = Math.hypot( x, z ), v = fold( x, y, z );
		f.push( v );
		p.setXYZ( i, x * ( 1 - 0.09 * v ), y - 0.0042 * v * smooth( r, 0.004, 0.012 ), z * ( 1 - 0.09 * v ) );

	}

	g.computeVertexNormals();
	const idx = g.index.array, tone = [ [], [], [], [] ];
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = [ idx[ i ], idx[ i + 1 ], idx[ i + 2 ] ], v = ( f[ t[ 0 ] ] + f[ t[ 1 ] ] + f[ t[ 2 ] ] ) / 3, h = ( p.getY( t[ 0 ] ) + p.getY( t[ 1 ] ) + p.getY( t[ 2 ] ) ) / 3, r = Math.hypot( p.getX( t[ 0 ] ), p.getZ( t[ 0 ] ) );
		tone[ h < 0.007 || r < 0.004 && h > 0.05 ? 3 : v > 0.5 ? 2 : v > 0.2 || h < 0.016 ? 1 : 0 ].push( ...t );

	}

	tone.forEach( ( list, i ) => { const part = g.clone(); part.setIndex( list ); k.geo( mat, new THREE.Color( [ 0xfffaf0, 0xeee2cb, 0xd6c5a4, 0xb9a682 ][ i ] ).multiplyScalar( 1.12 ), part, M( x, y, z ) ); } );

}

/** glass cabinet for steamed buns, 0.4 × 0.4 × 0.62. The panes are left out: in this light nobody would see them */
export function steamer( k, X, L, hdr, fine ) {

	const W = 0.4, D = 0.4, H = 0.62, F = D / 2, G = 0xb0b5b8;
	foot( k, X, - W / 2, W / 2, - F, F );
	k.bx( X.matte, DARK, - W / 2 + 0.012, W / 2 - 0.012, 0, 0.02, - F + 0.012, F - 0.012 );
	k.rbox( X.metal, G, W, 0.095, D, 0, 0.0675, 0, 0.01 );
	k.rbox( X.metal, G, W, 0.055, D, 0, H - 0.0275, 0, 0.014 );
	for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) k.bx( X.metal, 0xc3c8ca, a * ( W / 2 - 0.012 ) - 0.008, a * ( W / 2 - 0.012 ) + 0.008, 0.112, H - 0.05, b * ( F - 0.012 ) - 0.008, b * ( F - 0.012 ) + 0.008 );
	// controls
	k.box( X.gloss, DARK, 0.32, 0.055, 0.002, 0, 0.068, F + 0.0005 );
	k.sign( L.screen, 'tl_temp', - 0.1, 0.068, F + 0.002, 0, { s: 1.15, col: hdr( 1.1, 1.0, 0.95 ) } );
	k.cyl( X.metal, 0xd5d8da, 0.016, 0.018, 0.014, 18, 0.03, 0.068, F + 0.008, Math.PI / 2 );
	k.box( X.matte, DARK, 0.003, 0.013, 0.001, 0.03, 0.074, F + 0.0155 );
	for ( const [ x, c ] of [ [ 0.085, hdr( 1.4, 0.45, 0.1 ) ], [ 0.12, hdr( 0.15, 0.9, 0.35 ) ] ] ) k.box( L.small, c, 0.014, 0.007, 0.002, x, 0.068, F + 0.002 );
	k.box( L.case, hdr( 2.0, 1.55, 0.95 ), W - 0.06, 0.012, 0.02, 0, H - 0.061, F - 0.05 );
	// doors of the staff at the back, up to the top shelf: the white bun needs something dark behind it
	k.bx( X.paint, 0x4f565b, - W / 2 + 0.02, W / 2 - 0.02, 0.112, 0.446, - F + 0.003, - F + 0.01 );
	k.bx( X.matte, 0x33383d, - 0.0015, 0.0015, 0.112, 0.446, - F + 0.01, - F + 0.0112 );
	// wire shelves with parchment; each has its label, only the middle one still has something on it
	[ 'pizaman', 'nikuman', 'anman' ].forEach( ( name, i ) => {

		const y = 0.15 + i * 0.148, a = W / 2 - 0.02, b = F - 0.022;
		for ( const s of [ - 1, 1 ] ) { k.rod( X.metal, 0xc3c8ca, V( - a, y, s * b ), V( a, y, s * b ), 0.0035, 6 ); k.rod( X.metal, 0xc3c8ca, V( s * a, y, - b ), V( s * a, y, b ), 0.0035, 6 ); }
		if ( fine ) for ( let j = 1; j < 12; j ++ ) k.rod( X.metal, 0xb4b9bc, V( - a + j * a / 6, y, - b ), V( - a + j * a / 6, y, b ), 0.0017, 4 );
		k.flat( X.matte, 0xdccfb0, - 0.155, 0.155, - 0.165, 0.15, y + 0.0048 );
		k.flat( X.matte, 0xb5aa90, - 0.155, 0.155, - 0.165, 0.15, y + 0.0036, true );
		k.box( X.paint, 0xf2f1ec, W - 0.05, 0.036, 0.003, 0, y - 0.004, F - 0.014 );
		priceTag( k, X, name, 0, y - 0.004, F - 0.0115, 0.94 );

	} );
	const y0 = 0.15 + 0.148 + 0.005;
	bun( k, X.matte, 0, y0 + 0.001, 0.04, fine ? 90 : 36 );
	// frame and handle of the door
	for ( const s of [ - 1, 1 ] ) { k.bx( X.metal, 0xc3c8ca, s * ( W / 2 - 0.028 ) - 0.006, s * ( W / 2 - 0.028 ) + 0.006, 0.118, H - 0.058, F + 0.001, F + 0.007 ); }
	for ( const y of [ 0.124, H - 0.063 ] ) k.bx( X.metal, 0xc3c8ca, - W / 2 + 0.022, W / 2 - 0.022, y - 0.006, y + 0.006, F + 0.001, F + 0.007 );
	k.rod( X.chrome, 0xd5d8da, V( 0.172, 0.24, F + 0.03 ), V( 0.172, 0.44, F + 0.03 ), 0.005, 8, false );
	for ( const y of [ 0.26, 0.42 ] ) k.rod( X.chrome, 0xd5d8da, V( 0.172, y, F + 0.004 ), V( 0.172, y, F + 0.03 ), 0.004, 6 );

}

const lump = ( g, amp, f, seed ) => {

	const p = g.attributes.position;
	for ( let i = 0; i < p.count; i ++ ) {

		const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i ), n = 1 + amp * ( Math.sin( x * f + seed ) * Math.sin( y * f * 1.3 + seed * 2 ) * Math.cos( z * f + seed ) + 0.5 * Math.sin( x * f * 2.3 + z * f * 1.9 + seed ) );
		p.setXYZ( i, x * n, y * n, z * n );

	}

	g.computeVertexNormals();
	return g;

};

/** heated case for fried things, 0.78 × 0.44 × 0.5, open at the back for the staff */
export function hotCase( k, X, L, hdr, R, fine ) {

	const W = 0.78, D = 0.44, H = 0.5, F = D / 2, G = 0xb0b5b8, lod = fine ? 1 : 0;
	const fried = ( col, k0 = 0.86 ) => new THREE.Color( col ).multiplyScalar( k0 + R() * 0.32 );
	// three shapes of each kind are enough: they are turned and tinted
	const nugget = [ 0, 1, 2 ].map( s => lump( new THREE.IcosahedronGeometry( 0.0185, lod ), 0.16, 130, s * 2.1 ) );
	const patty = [ 0, 1, 2 ].map( s => lump( new THREE.SphereGeometry( 1, 12, 7 ).scale( 0.041, 0.0135, 0.029 ), 0.05, 210, s * 1.7 ) );
	const dog = lump( new THREE.CapsuleGeometry( 0.0195, 0.062, fine ? 4 : 2, 10 ).rotateX( Math.PI / 2 ), 0.03, 90, 1 );
	const stick = ( t, x, y, z0, z1, r ) => t.rod( X.matte, 0xe2c994, V( x, y, z0 ), V( x, y, z1 ), r, 5, false );

	const KIND = {
		// skewers of chicken, the sticks towards the staff
		karaage: t => { for ( let i = 0; i < 5; i ++ ) { if ( R() < 0.12 ) continue; const x = - 0.084 + i * 0.042; stick( t, x, 0.02, - 0.115, 0.08, 0.0018 ); for ( let j = 0; j < 4; j ++ ) t.geo( X.matte, fried( 0xa9601f ), nugget[ ( i + j ) % 3 ], M( x, 0.021, 0.07 - j * 0.033, R() * 6, R() * 6, 0, 1.08, 0.95, 1 ) ); } },
		// croquettes lean against each other
		korokke: t => { for ( let i = 0; i < 2; i ++ ) for ( let j = 0; j < 4; j ++ ) if ( R() > 0.12 ) t.geo( X.matte, fried( 0xbb7a30 ), patty[ ( i + j ) % 3 ], M( - 0.048 + i * 0.096, 0.027, 0.066 - j * 0.042, 0.62, ( R() - 0.5 ) * 0.2, 0 ) ); },
		// corn dogs, sticks towards the customer
		amerikan: t => { for ( let i = 0; i < 4; i ++ ) if ( R() > 0.12 ) { const x = - 0.075 + i * 0.05; stick( t, x, 0.022, - 0.02, 0.1, 0.0026 ); t.geo( X.matte, fried( 0xb0651f ), dog, M( x, 0.022, - 0.02, 0, ( R() - 0.5 ) * 0.1, R() * 6 ) ); } }
	};

	foot( k, X, - W / 2, W / 2, - F, F );
	k.bx( X.matte, DARK, - W / 2 + 0.012, W / 2 - 0.012, 0, 0.018, - F + 0.012, F - 0.012 );
	k.rbox( X.metal, G, W, 0.075, D, 0, 0.0555, 0, 0.01 );
	k.rbox( X.metal, G, W, 0.03, D * 0.8, 0, H, - 0.04, 0.008 );
	k.box( X.gloss, DARK, 0.3, 0.046, 0.002, 0.2, 0.056, F + 0.0005 );
	k.sign( L.screen, 'tl_temp', 0.1, 0.056, F + 0.002, 0, { s: 1.0, col: hdr( 1.1, 1.0, 0.95 ) } );
	for ( const x of [ 0.2, 0.25 ] ) { k.cyl( X.metal, 0xd5d8da, 0.013, 0.015, 0.012, 16, x, 0.056, F + 0.007, Math.PI / 2 ); k.box( X.matte, DARK, 0.0025, 0.011, 0.001, x, 0.061, F + 0.0135 ); }
	k.box( L.small, hdr( 1.4, 0.45, 0.1 ), 0.014, 0.007, 0.002, 0.31, 0.056, F + 0.002 );
	k.sign( X.print, 'sg_hotsnack', - 0.18, 0.056, F + 0.001, 0, { h: 0.044, w: 0.198 } );
	for ( const s of [ - 1, 1 ] ) for ( const z of [ F - 0.095, - F + 0.012 ] ) k.bx( X.metal, 0xc3c8ca, s * ( W / 2 - 0.01 ) - 0.007, s * ( W / 2 - 0.01 ) + 0.007, 0.09, H, z - 0.007, z + 0.007 );
	// decks: y, front edge, what lies there from left to right
	for ( const [ y, z1, kinds ] of [ [ 0.12, F - 0.05, [ 'korokke', 'karaage', 'amerikan' ] ], [ 0.29, 0.07, [ 'karaage', 'amerikan', 'korokke' ] ] ] ) {

		const z0 = - F + 0.02, zc = z1 - 0.13;
		if ( y > 0.2 ) k.bx( X.metal, 0xa9aeb1, - W / 2 + 0.02, W / 2 - 0.02, y - 0.008, y, z0, z1 );
		k.box( X.paint, 0xf2f1ec, W - 0.04, 0.038, 0.003, 0, y - 0.006, z1 + 0.004 );
		k.box( L.case, hdr( 2.2, 1.5, 0.75 ), W - 0.08, 0.01, 0.018, 0, y > 0.2 ? H - 0.021 : 0.277, y > 0.2 ? F - 0.1 : 0.056 );
		kinds.forEach( ( kind, i ) => {

			const t = stand( k, M( ( i - 1 ) * 0.246, y, zc ) );
			t.box( X.metal, 0x8b9194, 0.232, 0.004, 0.25, 0, 0.003, 0 );
			for ( const s of [ - 1, 1 ] ) { t.box( X.metal, 0x9aa0a3, 0.004, 0.016, 0.25, s * 0.116, 0.009, 0 ); t.box( X.metal, 0x9aa0a3, 0.232, 0.016, 0.004, 0, 0.009, s * 0.125 ); }
			t.flat( X.matte, 0xefe4cc, - 0.105, 0.105, - 0.115, 0.115, 0.0062 );
			KIND[ kind ]( t );
			priceTag( k, X, kind, ( i - 1 ) * 0.246, y - 0.006, z1 + 0.0062, 0.94 );

		} );

	}

}

/** clear box for small change, a few coins in it */
export function coinBox( k, X, R ) {

	foot( k, X, - 0.06, 0.06, - 0.06, 0.06 );
	k.rbox( X.paint, C.teal, 0.124, 0.02, 0.124, 0, 0.012, 0, 0.005 );
	k.rbox( X.paint, C.teal, 0.124, 0.018, 0.124, 0, 0.165, 0, 0.005 );
	k.box( X.matte, SLOT, 0.05, 0.001, 0.006, 0, 0.1745, 0 );
	for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) k.bx( X.paint, 0xdfe5e6, a * 0.0565 - 0.002, a * 0.0565 + 0.002, 0.02, 0.16, b * 0.0565 - 0.002, b * 0.0565 + 0.002 );
	for ( let i = 0; i < 26; i ++ ) k.cyl( X.metal, [ 0xb9764a, 0xc9ccd0, 0xc9ccd0, 0xd3b566 ][ i % 4 ], 0.0115, 0.0115, 0.0018, 10, ( R() - 0.5 ) * 0.08, 0.026 + i * 0.0009, ( R() - 0.5 ) * 0.08, ( R() - 0.5 ) * 0.7, 0, ( R() - 0.5 ) * 0.7 );

}

// ================================================================ machines by the entrance

/** thin gap between two panels, on a front at z */
const seam = ( k, X, x0, x1, y0, y1, z ) => k.bx( X.matte, 0x868c8f, x0, x1, y0, y1, z - 0.002, z + 0.0008 );

/**
 * Cash machine, 0.96 wide, front of the lower part at z = 0. Lower part with vault door and instructions, desk with keypad, notes and coins,
 * screen between card slot and telephone, wings that keep the neighbours from looking.
 */
export function atm( k, X, L, hdr, fine ) {

	const W = 0.92, H1 = 1.05, WHITE = 0xe3e5e3, GREY = 0xc6cac9;
	// ---- lower part
	k.bx( X.matte, 0x33383d, - W / 2 + 0.02, W / 2 - 0.02, 0, 0.09, - 0.8, - 0.035 );
	profile( k, X.paint, WHITE, [ [ - 0.8, 0.09 ], [ 0, 0.09 ], [ 0, 0.985 ], [ - 0.045, H1 ], [ - 0.8, H1 ] ], W, { r: 0.01 } );
	// vault door: seam all round, hinge side, lock, louvres
	seam( k, X, - 0.42, 0.42, 0.6, 0.603, 0 ); seam( k, X, - 0.42, 0.42, 0.112, 0.115, 0 ); seam( k, X, - 0.42, - 0.417, 0.112, 0.603, 0 ); seam( k, X, 0.417, 0.42, 0.112, 0.603, 0 );
	seam( k, X, - 0.0015, 0.0015, 0.115, 0.6, 0 );
	for ( const s of [ - 1, 1 ] ) for ( let i = 0; i < 7; i ++ ) k.box( X.matte, 0x5b6165, 0.26, 0.006, 0.002, s * 0.21, 0.16 + i * 0.016, 0.0004 );
	k.cyl( X.metal, 0xb4b9bd, 0.017, 0.017, 0.008, 16, 0.045, 0.42, 0.003, Math.PI / 2 );
	k.box( X.matte, SLOT, 0.003, 0.012, 0.001, 0.045, 0.42, 0.0075 );
	k.rbox( X.metal, 0xa9aeb1, 0.024, 0.09, 0.008, - 0.04, 0.42, 0.003, 0.003 );
	k.sign( X.print, 'at_no', - 0.36, 0.565, 0.0012 ).sign( X.print, 'at_maker', 0.36, 0.565, 0.0012 );
	// stripes of the shop, band with the instructions
	for ( const [ c, y, h ] of [ [ C.teal, 0.632, 0.018 ], [ C.gold, 0.66, 0.018 ] ] ) k.box( X.paint, c, W - 0.02, h, 0.002, 0, y, 0.0002 );
	k.box( X.paint, C.navy, W - 0.02, 0.27, 0.002, 0, 0.822, 0.0002 );
	k.sign( X.print, 'at_guide', - 0.14, 0.822, 0.0018, 0, { s: 1.5 } );
	k.sign( X.print, 'at_fraud', 0.3, 0.862, 0.0018, 0, { s: 1.05 } );
	k.sign( X.print, 'at_refund', 0.3, 0.79, 0.0018, 0, { s: 1.3 } );

	// ---- desk, sloping towards the customer
	const DZ = 0.34, tilt = Math.atan2( 0.06, DZ ), desk = stand( k, M( 0, H1 + 0.032, - 0.045 - DZ / 2, tilt ) );
	desk.rbox( X.paint, GREY, W, 0.03, DZ + 0.02, 0, - 0.012, 0, 0.008 );
	// keypad under a hood
	desk.rbox( X.matte, DARK, 0.18, 0.012, 0.2, - 0.24, 0.005, 0.03, 0.005 );
	const key = ( x, z, w, col, sign, s ) => { desk.rbox( X.paint, col, w, 0.01, 0.026, x, 0.0145, z, 0.003 ); if ( sign ) desk.geo( X.print, 0xffffff, face( sign, s ), M( x, 0.0202, z, - Math.PI / 2 ) ); };
	for ( let i = 0; i < 12; i ++ ) { const n = i < 9 ? i + 1 : i === 10 ? 0 : null; key( - 0.29 + ( i % 3 ) * 0.034, - 0.028 + Math.floor( i / 3 ) * 0.034, 0.029, n === null ? 0xaeb4b5 : 0xf1f1ec, n === null ? null : 'no_' + n, 1.1 ); }
	for ( const [ sign, i ] of [ [ 'at_stop', 0 ], [ 'at_redo', 1 ], [ 'at_ok', 2 ] ] ) key( - 0.182, - 0.028 + i * 0.034, 0.036, [ 0xb8433a, 0xe9c46a, 0x3f8a57 ][ i ], sign, 1 );
	for ( const x of [ - 0.336, - 0.144 ] ) profile( desk, X.paint, 0x5b6165, [ [ - 0.1, 0 ], [ 0.075, 0 ], [ 0.07, 0.016 ], [ 0.0, 0.052 ], [ - 0.06, 0.062 ], [ - 0.1, 0.05 ] ], 0.01, { x, r: 0.002 } );
	profile( desk, X.paint, 0x6b7175, [ [ - 0.1, 0.04 ], [ - 0.1, 0.052 ], [ - 0.06, 0.066 ], [ - 0.012, 0.058 ], [ - 0.014, 0.052 ], [ - 0.06, 0.057 ] ], 0.2, { x: - 0.24, r: 0.001 } );
	// tray for the notes
	desk.rbox( X.matte, DARK, 0.25, 0.01, 0.16, 0.07, 0.004, 0.025, 0.006 );
	desk.box( X.matte, SLOT, 0.2, 0.002, 0.095, 0.07, 0.0092, 0.028 );
	desk.box( X.metal, 0x9aa0a4, 0.2, 0.002, 0.006, 0.07, 0.0102, 0.028 );
	desk.box( L.small, hdr( 0.15, 0.95, 0.5 ), 0.2, 0.003, 0.004, 0.07, 0.01, 0.085 );
	desk.geo( X.print, 0xffffff, face( 'at_note', 0.95 ), M( 0.07, 0.0096, - 0.035, - Math.PI / 2 ) );
	// cup for the coins
	desk.cyl( X.matte, DARK, 0.062, 0.064, 0.012, 24, 0.335, 0.004, 0.03 );
	desk.cyl( X.metal, 0x5f6568, 0.05, 0.05, 0.001, 24, 0.335, 0.0105, 0.03 );
	desk.cyl( X.matte, 0x23272b, 0.03, 0.03, 0.001, 20, 0.335, 0.0112, 0.03 );
	desk.geo( X.print, 0xffffff, face( 'at_coin', 0.95 ), M( 0.335, 0.0038, - 0.055, - Math.PI / 2 ) );

	// ---- upper part, further back
	const Z = - 0.315;
	k.rbox( X.paint, WHITE, W, 0.92, 0.5, 0, 1.52, Z - 0.25, 0.012 );
	k.box( X.paint, GREY, W - 0.06, 0.46, 0.012, 0, 1.36, Z + 0.004 );
	seam( k, X, - W / 2 + 0.01, W / 2 - 0.01, 1.614, 1.617, Z + 0.001 );
	// screen, leaning back, a little right of the middle
	const scr = stand( k, M( 0.06, 1.33, - 0.23, - 0.22 ) );
	scr.rbox( X.matte, DARK, 0.42, 0.33, 0.05, 0, 0, - 0.008, 0.01 );
	scr.sign( L.screen, 'sc_atm', 0, 0, 0.0178, 0, { col: hdr( 1.15, 1.15, 1.15 ) } );
	// left: card and receipt
	const slot = ( y, w, sign, glow ) => {

		k.rbox( X.matte, DARK, 0.15, 0.062, 0.03, - 0.285, y, Z + 0.018, 0.008 );
		k.box( X.matte, SLOT, w, 0.007, 0.002, - 0.285, y - 0.004, Z + 0.0335 );
		k.box( L.small, glow, w, 0.0035, 0.002, - 0.285, y - 0.0135, Z + 0.0335 );
		k.sign( X.print, sign, - 0.285, y + 0.052, Z + 0.0112, 0, { s: 1.18 } );

	};

	slot( 1.345, 0.092, 'at_card', hdr( 0.12, 0.95, 0.45 ) );
	slot( 1.215, 0.086, 'at_slip', hdr( 0.2, 0.55, 0.95 ) );
	k.sheet( X.matte, 0xf4f3ee, 0.06, 0.05, - 0.285, 1.192, Z + 0.042, 0, 0.3 );
	// right: telephone to the bank
	k.rbox( X.matte, 0x4a5057, 0.075, 0.23, 0.02, 0.385, 1.34, Z + 0.016, 0.008 );
	k.rbox( X.matte, DARK, 0.034, 0.2, 0.026, 0.385, 1.345, Z + 0.052, 0.012 );
	for ( const s of [ - 1, 1 ] ) k.rbox( X.matte, DARK, 0.046, 0.05, 0.036, 0.385, 1.345 + s * 0.08, Z + 0.04, 0.012 );
	const cord = []; for ( let i = 0; i <= 30; i ++ ) cord.push( V( 0.385 + 0.006 * Math.cos( i * 1.9 ) + 0.012 * Math.sin( i / 30 * Math.PI ), 1.24 - 0.055 * Math.sin( i / 30 * Math.PI ) - i * 0.0004, Z + 0.045 + 0.006 * Math.sin( i * 1.9 ) ) );
	if ( fine ) k.tube( X.rubber, DARK, cord, 0.0022, 48, 4 );
	k.sign( X.print, 'at_phone', 0.385, 1.175, Z + 0.0112, 0, { s: 0.95 } );
	// camera and lit header
	k.box( X.gloss, 0x14171a, 0.3, 0.05, 0.004, 0.06, 1.575, Z + 0.011 );
	k.cyl( X.chrome, 0x8f959a, 0.012, 0.012, 0.004, 16, 0.06, 1.575, Z + 0.014, Math.PI / 2 );
	k.cyl( X.gloss, 0x05070a, 0.008, 0.008, 0.004, 14, 0.06, 1.575, Z + 0.0155, Math.PI / 2 );
	k.box( L.small, hdr( 0.9, 0.08, 0.05 ), 0.005, 0.005, 0.002, 0.1, 1.575, Z + 0.0138 );
	k.sign( X.print, 'st_camera', - 0.285, 1.56, Z + 0.0112, 0, { s: 0.42 } );
	k.box( X.paint, C.navy, W - 0.02, 0.26, 0.05, 0, 1.8, Z + 0.01 );
	k.sign( L.sign, 'hd_atm', 0, 1.8, Z + 0.0355, 0, { w: 0.78, h: 0.245, col: hdr( 1.3, 1.28, 1.2 ) } );
	// wings
	for ( const s of [ - 1, 1 ] ) {

		profile( k, X.paint, GREY, [ [ Z - 0.02, 1.0 ], [ - 0.03, 1.0 ], [ - 0.01, 1.03 ], [ - 0.01, 1.42 ], [ - 0.045, 1.55 ], [ - 0.11, 1.62 ], [ Z - 0.02, 1.64 ] ], 0.022, { x: s * ( W / 2 + 0.008 ), r: 0.005 } );
		k.box( X.paint, C.navy, 0.0235, 0.36, 0.012, s * ( W / 2 + 0.008 ), 1.23, - 0.022 );

	}

}

/** quad with a print, centre at the origin, facing +Z */
function face( key, s = 1 ) {

	const r = signInfo( key ), g = new THREE.PlaneGeometry( r.w * s, r.h * s ), uv = g.attributes.uv;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, r.u0 + uv.getX( i ) * ( r.u1 - r.u0 ), r.v0 + uv.getY( i ) * ( r.v1 - r.v0 ) );
	return g;

}

/**
 * Copier with coin unit, 0.95 wide, front at z = 0, 0.68 deep: four paper trays, a gap where the copies come out, scanner with lid and
 * document feeder, screen on an arm; to the right the unit that takes coins and cards.
 */
export function copier( k, X, L, hdr, R ) {

	const A = - 0.475, B = 0.19, MID = ( A + B ) / 2, W = B - A, D = 0.68, WHITE = 0xe6e8e4, GREY = 0xc6cac9;
	k.bx( X.matte, 0x33383d, A + 0.02, B - 0.02, 0.02, 0.08, - D + 0.02, - 0.03 );
	for ( const x of [ A + 0.06, B - 0.06 ] ) k.cyl( X.rubber, DARK, 0.025, 0.025, 0.03, 12, x, 0.025, - 0.06, 0, 0, Math.PI / 2 );
	// ---- trays
	k.rbox( X.paint, 0xd3d6d3, W, 0.645, D - 0.02, MID, 0.3975, - D / 2 - 0.01, 0.01 );
	[ 'cp_a4', 'cp_b5', 'cp_b4', 'cp_a3' ].forEach( ( size, i ) => {

		const y = 0.64 - i * 0.157, h = 0.15;
		k.rbox( X.paint, WHITE, W - 0.012, h, 0.02, MID, y, - 0.009, 0.006 );
		// recessed grip: dark hollow under an overhanging edge
		k.box( X.matte, 0x23272b, 0.2, 0.03, 0.002, MID, y + 0.03, 0.0003 );
		k.box( X.paint, 0xb0b5b6, 0.2, 0.006, 0.008, MID, y + 0.017, 0.002 );
		k.box( X.matte, 0x5b6165, 0.206, 0.003, 0.002, MID, y + 0.0465, 0.0006 );
		k.sign( X.print, size, B - 0.055, y + 0.03, 0.0015, 0, { s: 1.35 } );
		// how much paper is left: none in the first one
		k.box( X.matte, 0x2b3036, 0.012, 0.05, 0.002, A + 0.045, y, 0.0003 );
		if ( i ) k.box( X.paint, 0xf4f3ee, 0.008, 0.012 + i * 0.01, 0.002, A + 0.045, y - 0.019 + i * 0.005, 0.0008 );

	} );
	// ---- output: open to the front, a few copies nobody took
	k.bx( X.paint, WHITE, A, A + 0.05, 0.72, 0.89, - D, - 0.02 );
	k.bx( X.paint, WHITE, B - 0.05, B, 0.72, 0.89, - D, - 0.02 );
	k.bx( X.matte, 0x2b3036, A + 0.05, B - 0.05, 0.72, 0.89, - D, - 0.44 );
	k.bx( X.matte, 0x3a3f45, A + 0.05, B - 0.05, 0.878, 0.89, - 0.44, - 0.02 );
	for ( const x of [ A + 0.0505, B - 0.0505 ] ) k.box( X.matte, 0x7b8285, 0.001, 0.17, 0.41, x, 0.805, - 0.235 );
	k.box( X.matte, 0x14171a, 0.36, 0.014, 0.002, MID, 0.855, - 0.4385 );
	profile( k, X.paint, 0x8d9497, [ [ - 0.44, 0.72 ], [ - 0.02, 0.72 ], [ - 0.02, 0.742 ], [ - 0.12, 0.752 ], [ - 0.44, 0.79 ] ], W - 0.1, { x: MID, r: 0.003 } );
	const out = stand( k, M( MID, 0.7755, - 0.275, - Math.PI / 2 + 0.118 ) );
	for ( let i = 0; i < 4; i ++ ) { const x = - 0.02 + ( R() - 0.5 ) * 0.03, y = ( R() - 0.5 ) * 0.03, a = ( R() - 0.5 ) * 0.09; if ( i < 3 ) out.box( X.matte, i % 2 ? 0xe3e1da : 0xf4f3ee, 0.21, 0.297, 0.0014, x, y, i * 0.0016, 0, 0, a ); else out.sign( X.print, 'cp_page', x, y, 0.0056, 0, { w: 0.21, h: 0.297, rz: a } ); }

	// ---- scanner, lid, document feeder
	k.rbox( X.paint, WHITE, W, 0.1, D, MID, 0.94, - D / 2, 0.012 );
	k.box( X.paint, 0x4a5057, W - 0.03, 0.05, 0.004, MID, 0.94, 0.0005 );
	k.box( L.small, hdr( 1.5, 0.62, 0.08 ), 0.05, 0.007, 0.003, B - 0.06, 0.94, 0.0025 );
	k.sign( X.print, 'cp_orig', A + 0.13, 0.94, 0.0032, 0, { s: 1.15 } );
	k.sign( X.print, 'cp_usb', 0.032, 0.94, 0.0032, 0, { s: 0.95 } );
	k.bx( X.matte, 0x22262a, A + 0.02, B - 0.02, 0.989, 0.995, - D + 0.04, - 0.05 );
	k.rbox( X.paint, 0xa4aaac, W - 0.03, 0.032, D - 0.1, MID, 1.011, - D / 2 - 0.01, 0.01 );
	for ( const x of [ A + 0.1, B - 0.1 ] ) { k.rbox( X.matte, 0x4a5057, 0.05, 0.05, 0.05, x, 1.005, - D + 0.045, 0.008 ); k.cyl( X.metal, 0x9aa0a4, 0.012, 0.012, 0.07, 12, x, 1.03, - D + 0.04, 0, 0, Math.PI / 2 ); }
	k.rbox( X.paint, 0x5b6266, 0.23, 0.085, 0.43, A + 0.14, 1.062, - 0.36, 0.018 );
	k.box( X.matte, 0x33383d, 0.232, 0.002, 0.4, A + 0.14, 1.05, - 0.36 );
	const feed = stand( k, M( A + 0.375, 1.075, - 0.36, 0, 0, 0.2 ) );
	feed.rbox( X.paint, 0xb4babb, 0.27, 0.01, 0.34, 0, 0, 0, 0.004 );
	for ( const s of [ - 1, 1 ] ) feed.rbox( X.matte, 0x4a5057, 0.11, 0.02, 0.008, - 0.02, 0.014, s * 0.112, 0.003 );
	feed.box( X.matte, 0x8f9598, 0.004, 0.001, 0.19, 0.06, 0.0056, 0 );
	k.box( X.matte, SLOT, 0.004, 0.012, 0.26, A + 0.256, 1.066, - 0.36 );
	// screen
	k.rbox( X.paint, 0x4a5057, 0.06, 0.1, 0.03, 0.03, 1.02, - 0.055, 0.008, 0, - 0.3 );
	const scr = stand( k, M( 0.03, 1.13, - 0.02, - 0.5 ) );
	scr.rbox( X.matte, DARK, 0.34, 0.24, 0.026, 0, 0, 0, 0.01 );
	scr.sign( L.screen, 'sc_copy', 0, 0.002, 0.0142, 0, { col: hdr( 1.05, 1.05, 1.05 ) } );

	// ---- coins and cards
	const cx = 0.335, cw = 0.24, cz = - 0.05, F = ( x, y, z ) => [ cx + x, y, cz + z ];
	k.bx( X.matte, 0x33383d, cx - cw / 2 + 0.015, cx + cw / 2 - 0.015, 0, 0.07, cz - 0.4, cz - 0.02 );
	k.rbox( X.paint, WHITE, cw, 1.05, 0.42, cx, 0.59, cz - 0.21, 0.014 );
	k.rbox( X.paint, 0x4a5057, cw - 0.03, 0.42, 0.012, cx, 0.875, cz + 0.002, 0.008 );
	k.sign( L.screen, 'cp_zero', ...F( 0, 1.045, 0.0092 ), 0, { s: 2.2, col: hdr( 1.15, 1.05, 0.9 ) } );
	k.cyl( X.metal, STEEL, 0.026, 0.028, 0.01, 22, ...F( 0.055, 0.955, 0.012 ), Math.PI / 2 );
	k.box( X.matte, SLOT, 0.0045, 0.032, 0.002, ...F( 0.055, 0.955, 0.0168 ) );
	k.sign( X.print, 'cp_coin', ...F( - 0.035, 0.955, 0.0085 ), 0, { s: 1.05 } );
	k.box( L.small, hdr( 0.12, 0.95, 0.45 ), 0.007, 0.007, 0.002, ...F( 0.055, 0.991, 0.0085 ) );
	k.sign( L.screen, 'tl_tap', ...F( - 0.028, 0.84, 0.0086 ), 0, { s: 1.6, col: hdr( 0.85, 0.85, 0.88 ) } );
	k.rod( X.chrome, 0xc9cdd0, V( ...F( 0.075, 0.86, 0.008 ) ), V( ...F( 0.075, 0.86, 0.03 ) ), 0.009, 12, false );
	k.sign( X.print, 'cp_return', ...F( 0.07, 0.8, 0.0085 ), 0, { s: 0.9 } );
	k.rbox( X.metal, 0xa9aeb1, 0.11, 0.075, 0.016, ...F( 0, 0.71, 0.006 ), 0.008 );
	k.box( X.matte, SLOT, 0.086, 0.05, 0.002, ...F( 0, 0.712, 0.0142 ) );
	k.rbox( X.metal, STEEL, 0.09, 0.01, 0.028, ...F( 0, 0.684, 0.018 ), 0.004 );
	k.sign( X.print, 'cp_price', ...F( 0, 0.43, 0.0012 ), 0, { s: 1.55 } );
	seam( k, X, cx - cw / 2 + 0.012, cx + cw / 2 - 0.012, 0.262, 0.265, cz );
	k.cyl( X.metal, 0xb4b9bd, 0.011, 0.011, 0.006, 12, ...F( 0.085, 0.2, 0.002 ), Math.PI / 2 );

}

/** cigarettes on the wall behind the counter, one lane per brand with its number below. Origin: middle of the lower edge, on the wall */
export function tobaccoRack( k, X, W, rows, R ) {

	const dy = 0.128, cols = Math.round( W / 0.0625 ), pw = W / cols, H = rows * dy, F = 0.27, FRAME = 0xd9d8d2;
	const TOP = [ 0x24406e, 0xefe9dc, 0x8fb0b5, 0xe4e6e2, 0x6d1f2a, 0xefe9dc, 0x2b2f38, 0xdde5da, 0xc29a4a, 0x2f5a44, 0xf4f3ee, 0x3a7a88, 0xbe4034, 0x3c3358, 0x17191c, 0xc8d3e4 ];
	k.bx( X.matte, 0x747a7d, - W / 2, W / 2, - 0.03, H, 0, 0.1 );
	for ( const s of [ - 1, 1 ] ) k.rbox( X.paint, FRAME, 0.024, H + 0.085, F + 0.025, s * ( W / 2 + 0.012 ), H / 2 - 0.004, ( F + 0.025 ) / 2, 0.005 );
	k.rbox( X.paint, FRAME, W + 0.048, 0.028, F + 0.025, 0, H + 0.024, ( F + 0.025 ) / 2, 0.005 );
	for ( let c = 10; c < cols; c += 10 ) k.bx( X.paint, 0xc3c2bc, - W / 2 + c * pw - 0.003, - W / 2 + c * pw + 0.003, 0, H, 0.1, F + 0.002 );
	const MIX = [ 0, 0, 1, 2, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9, 9, 10, 11, 11, 12, 12, 13, 13, 14, 15 ]; // more of the strong colours
	let brand = 12, no = 1;
	for ( let r = rows - 1; r >= 0; r -- ) {

		const y = r * dy;
		k.bx( X.paint, 0xb9b8b2, - W / 2, W / 2, y - 0.012, y - 0.004, 0.1, F );
		k.bx( X.paint, 0xf0efe9, - W / 2, W / 2, y - 0.034, y - 0.002, F, F + 0.005 );
		for ( let c = 0; c < cols; c += 2, no ++ ) {

			const x = - W / 2 + ( c + 1 ) * pw;
			if ( R() < 0.72 ) brand = MIX[ Math.floor( R() * MIX.length ) ];
			for ( const o of [ - 0.5, 0.5 ] ) {

				if ( R() < 0.04 ) continue; // sold out
				k.sign( X.print, 'pk_' + brand, x + o * pw, y + 0.0405, F - 0.012 );
				if ( r < 4 ) k.flat( X.paint, TOP[ brand ], x + o * pw - 0.0275, x + o * pw + 0.0275, 0.13, F - 0.012, y + 0.0845 );

			}

			k.sheet( X.paint, C.navy, 0.058, 0.026, x, y - 0.018, F + 0.0056 );
			[ ...String( no ).padStart( 3, '0' ) ].forEach( ( d, i ) => k.sign( X.print, 'no_' + d, x + ( i - 1 ) * 0.0165, y - 0.018, F + 0.0062, 0, { w: 0.0166, h: 0.0205 } ) );

		}

	}

}

/** coffee machine for the customers, 0.36 × 0.46, front at z = 0: beans on top, touch screen, niche with the cup below two spouts */
export function coffeeMachine( k, X, L, hdr, R ) {

	const W = 0.36, D = 0.46, H = 0.62, BLACK = 0x24282d;
	foot( k, X, - W / 2, W / 2, - D, 0.045 );
	k.bx( X.matte, 0x14171a, - W / 2 + 0.01, W / 2 - 0.01, 0, 0.022, - D + 0.01, - 0.005 );
	for ( const s of [ - 1, 1 ] ) k.rbox( X.gloss, 0x343a40, 0.022, H - 0.02, D, s * ( W / 2 - 0.011 ), H / 2 + 0.01, - D / 2, 0.006 );
	k.rbox( X.gloss, BLACK, W - 0.042, H - 0.266, D - 0.012, 0, 0.133 + H / 2, - D / 2 - 0.002, 0.01 );
	k.box( X.gloss, 0x0c0e10, 0.256, 0.332, 0.004, 0, 0.44, - 0.001 );
	k.sign( L.screen, 'sc_coffee', 0, 0.44, 0.0016, 0, { s: 0.92, col: hdr( 1.05, 1.0, 0.95 ) } );
	// niche
	k.box( X.metal, 0x6b7175, W - 0.04, 0.22, 0.004, 0, 0.155, - 0.17 );
	k.flat( X.matte, 0x2b3036, - W / 2 + 0.02, W / 2 - 0.02, - 0.17, - 0.008, 0.2655, true );
	k.box( L.case, hdr( 1.9, 1.65, 1.3 ), 0.22, 0.005, 0.012, 0, 0.2625, - 0.022 );
	k.rbox( X.matte, 0x33383d, 0.1, 0.036, 0.06, 0, 0.246, - 0.085, 0.008 );
	for ( const x of [ - 0.018, 0.018 ] ) k.cyl( X.metal, 0xc9cdd0, 0.008, 0.006, 0.03, 10, x, 0.214, - 0.085 );
	k.rbox( X.metal, 0x9aa0a4, W - 0.02, 0.03, 0.218, 0, 0.037, - 0.064, 0.006 );
	k.box( X.matte, 0x23272b, W - 0.056, 0.002, 0.172, 0, 0.0522, - 0.074 );
	for ( let i = 0; i < 9; i ++ ) k.box( X.metal, 0xb4b9bd, W - 0.056, 0.003, 0.007, 0, 0.0535, - 0.15 + i * 0.019 );
	k.cyl( X.gloss, 0xf3f1ea, 0.041, 0.03, 0.095, 18, 0, 0.1025, - 0.085 );
	k.cyl( X.paint, C.navy, 0.0391, 0.0354, 0.032, 18, 0, 0.106, - 0.085, 0, 0, 0, true );
	// beans
	k.rbox( X.gloss, BLACK, 0.3, 0.02, 0.24, 0, H + 0.008, - 0.25, 0.006 );
	k.rbox( X.gloss, BLACK, 0.31, 0.016, 0.25, 0, H + 0.126, - 0.25, 0.006 );
	k.bx( X.gloss, BLACK, - 0.004, 0.004, H + 0.018, H + 0.118, - 0.368, - 0.132 );
	for ( const s of [ - 1, 1 ] ) {

		const top = H + ( s < 0 ? 0.088 : 0.066 );
		k.bx( X.matte, 0x3b271a, s * 0.0725 - 0.0665, s * 0.0725 + 0.0665, H + 0.018, top, - 0.368, - 0.135 );
		for ( let i = 0; i < 60; i ++ ) { const front = i < 34; k.box( X.matte, [ 0x493121, 0x2e1d12, 0x412b1c ][ i % 3 ], 0.011, 0.007, 0.005, s * 0.0725 + ( R() - 0.5 ) * 0.12, front ? H + 0.024 + R() * ( top - H - 0.026 ) : top, front ? - 0.1355 : - 0.142 - R() * 0.22, 0, front ? 0 : R() * 3, R() * 3 ); }
		for ( const z of [ - 0.371, - 0.131 ] ) k.bx( X.gloss, 0x9aa1a5, s * 0.1435 - 0.0025, s * 0.1435 + 0.0025, H + 0.016, H + 0.12, z - 0.0025, z + 0.0025 );

	}

}

/** shopping baskets nested into each other on a trolley, the open one on top. Origin: floor, long side along x */
export function basketStack( k, X, n, fine ) {

	const W = 0.47, D = 0.335, step = 0.05, y0 = 0.335, TAPER = 0.12;
	k.rbox( X.metal, 0x5c6268, 0.44, 0.022, 0.3, 0, 0.082, 0, 0.006 );
	for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) { k.cyl( X.rubber, DARK, 0.028, 0.028, 0.02, 12, a * 0.185, 0.029, b * 0.12, 0, 0, Math.PI / 2 ); k.box( X.metal, 0x8b9194, 0.03, 0.03, 0.03, a * 0.185, 0.062, b * 0.12 ); }

	// walls of one basket from the rim down, ribs with slots between them
	const wall = ( y, h, dark, rib ) => {

		for ( const [ len, off, yaw ] of [ [ W, D / 2, 0 ], [ W, D / 2, Math.PI ], [ D, W / 2, Math.PI / 2 ], [ D, W / 2, - Math.PI / 2 ] ] ) {

			const side = stand( k, M( 0, y, 0, 0, yaw ).multiply( M( 0, 0, off - 0.01, TAPER ) ) );
			side.sheet( X.matte, dark, len - 0.03 - h * TAPER, h, 0, - h / 2, 0 );
			const m = Math.round( len / 0.036 );
			for ( let i = 0; i <= m; i ++ ) side.sheet( X.paint, rib, 0.014, h, ( i / m - 0.5 ) * ( len - 0.045 ), - h / 2, 0.002 );
			if ( h > 0.1 ) for ( const v of [ 0.35, 0.68, 0.97 ] ) side.box( X.paint, rib, len - 0.03 - v * h * TAPER, 0.012, 0.006, 0, - v * h, 0.001 );

		}

	};

	for ( let i = 0; i < n; i ++ ) {

		const y = y0 + i * step, col = [ 0x4a9a96, 0x458f8b, 0x4f9f9a ][ i % 3 ];
		const h = i ? step - 0.01 : 0.225, rib = i ? 0x3c817e : 0x458f8b;
		wall( y - 0.012, h, 0x1f4a48, rib );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) k.rod( X.paint, rib, V( a * ( W / 2 - 0.018 ), y - 0.01, b * ( D / 2 - 0.018 ) ), V( a * ( W / 2 - 0.018 - h * TAPER ), y - 0.012 - h, b * ( D / 2 - 0.018 - h * TAPER ) ), 0.0135, 8 );
		for ( const s of [ - 1, 1 ] ) {

			k.rbox( X.paint, col, W, 0.024, 0.016, 0, y, s * ( D / 2 - 0.004 ), 0.005 );
			k.rbox( X.paint, col, 0.016, 0.024, D, s * ( W / 2 - 0.004 ), y, 0, 0.005 );

		}

	}

	// the open one: inside walls, floor, handles folded down to the long sides
	const top = y0 + ( n - 1 ) * step, h = 0.2;
	for ( const [ len, off, yaw ] of [ [ W, D / 2, 0 ], [ W, D / 2, Math.PI ], [ D, W / 2, Math.PI / 2 ], [ D, W / 2, - Math.PI / 2 ] ] ) {

		const side = stand( k, M( 0, top + 0.01, 0, 0, yaw ).multiply( M( 0, 0, - off + 0.013, - TAPER ) ) ), m = Math.round( len / 0.036 );
		side.sheet( X.paint, 0x3c817e, len - 0.024, h, 0, - h / 2, 0 );
		if ( fine ) for ( let i = 0; i < m; i ++ ) for ( const v of [ 0.3, 0.68 ] ) side.sheet( X.matte, 0x1f4a48, 0.016, h * 0.3, ( ( i + 0.5 ) / m - 0.5 ) * ( len - 0.07 ), - v * h, 0.001 );

	}

	k.flat( X.paint, 0x397a77, - W / 2 + 0.03, W / 2 - 0.03, - D / 2 + 0.03, D / 2 - 0.03, top - 0.175 );
	for ( const s of [ - 1, 1 ] ) {

		const z = s * ( D / 2 - 0.002 ), y = top + 0.018;
		k.tube( X.rubber, DARK, [ V( - W / 2 + 0.05, y - 0.004, s * 0.03 ), V( - W / 2 + 0.055, y + 0.004, z * 0.72 ), V( - W / 2 + 0.085, y + 0.004, z ), V( 0, y + 0.004, z * 1.02 ), V( W / 2 - 0.085, y + 0.004, z ), V( W / 2 - 0.055, y + 0.004, z * 0.72 ), V( W / 2 - 0.05, y - 0.004, s * 0.03 ) ], 0.0048, fine ? 28 : 14, 5 );
		k.rod( X.rubber, 0x23272b, V( - 0.06, y + 0.004, z * 1.02 ), V( 0.06, y + 0.004, z * 1.02 ), 0.0095, 10, false );

	}

}

// ================================================================ in front of the shop

/** bins in a cabinet with three doors. Origin: floor, middle of the front */
export function wasteStation( k, X ) {

	k.bx( X.rubber, 0x15171a, - 0.64, 0.64, 0, 0.06, - 0.47, - 0.05 );
	k.rbox( X.paint, 0x9a9f9f, 1.36, 0.94, 0.48, 0, 0.52, - 0.26, 0.012 );
	profile( k, X.metal, 0x8d9296, [ [ - 0.51, 0.98 ], [ 0.03, 0.98 ], [ 0.03, 1.0 ], [ - 0.51, 1.07 ] ], 1.39, { r: 0.004 } );
	[ [ 'lb_bin1', C.red ], [ 'lb_bin2', C.navy ], [ 'lb_bin3', C.teal ] ].forEach( ( [ key, col ], i ) => {

		const x = ( i - 1 ) * 0.445, info = signInfo( key );
		k.rbox( X.paint, 0xcdd1cf, 0.432, 0.89, 0.03, x, 0.522, - 0.012, 0.01 );
		k.rbox( X.paint, col, 0.33, 0.2, 0.012, x, 0.81, 0.005, 0.02 );
		if ( i ) for ( const o of [ - 0.076, 0.076 ] ) { k.cyl( X.metal, 0xb4b9bd, 0.064, 0.064, 0.012, 26, x + o, 0.81, 0.009, Math.PI / 2 ); k.cyl( X.rubber, 0x08090b, 0.054, 0.054, 0.002, 24, x + o, 0.81, 0.0155, Math.PI / 2 ); }
		else {

			k.rbox( X.rubber, 0x08090b, 0.272, 0.14, 0.004, x, 0.81, 0.0105, 0.002 );
			k.box( X.metal, 0x757c80, 0.26, 0.106, 0.005, x, 0.795, 0.017, 0, 0.12 );

		}

		k.sign( X.print, key, x, 0.61, 0.0042, 0, { w: 0.3, h: 0.3 * info.h / info.w } );
		k.box( X.matte, 0x4a5055, 0.12, 0.022, 0.003, x, 0.13, 0.0038 );
		k.cyl( X.metal, 0x7d8286, 0.011, 0.011, 0.008, 12, x + 0.18, 0.46, 0.006, Math.PI / 2 );
		for ( const y of [ 0.2, 0.9 ] ) k.box( X.metal, 0x8d9296, 0.012, 0.06, 0.012, x - 0.2115, y, 0.004 );

	} );

}

/** chest for ice cream and bags of ice, two sliding lids of glass. Origin: floor, middle of the front */
export function iceChest( k, X ) {

	const W = 1.1, D = 0.62, H = 0.76;
	k.bx( X.rubber, 0x15171a, - W / 2 + 0.05, W / 2 - 0.05, 0.02, 0.1, - D + 0.05, - 0.05 );
	for ( const x of [ - 0.45, 0.45 ] ) k.cyl( X.rubber, 0x0c0d0f, 0.03, 0.03, 0.03, 12, x, 0.03, - 0.045, 0, 0, Math.PI / 2 );
	k.bx( X.gloss, 0xdfe5e8, - W / 2, W / 2, 0.09, 0.62, - D, 0 );
	for ( const [ a, b, c, d ] of [ [ - W / 2, W / 2, - 0.05, 0 ], [ - W / 2, W / 2, - D, - D + 0.05 ], [ - W / 2, - W / 2 + 0.05, - D, 0 ], [ W / 2 - 0.05, W / 2, - D, 0 ] ] ) k.bx( X.gloss, 0xdfe5e8, a, b, 0.6, H - 0.03, c, d );
	// grille of the cooler, stripes, name
	k.box( X.matte, 0x15171a, 0.44, 0.1, 0.002, 0.27, 0.17, 0.0005 );
	for ( let i = 0; i < 6; i ++ ) k.box( X.paint, 0xb7bdbf, 0.44, 0.008, 0.008, 0.27, 0.128 + i * 0.017, 0.003, 0, 0.5 );
	k.box( X.paint, C.navy, W - 0.004, 0.022, 0.002, 0, 0.268, 0.0006 );
	k.box( X.paint, C.gold, W - 0.004, 0.01, 0.002, 0, 0.246, 0.0006 );
	k.sign( X.print, 'lb_ice', 0, 0.47, 0.0015, 0, { s: 1.35 } );
	// rim, what lies inside, lids
	for ( const z of [ 0.005, - D - 0.005 ] ) k.rbox( X.metal, 0xa9aeb2, W + 0.03, 0.045, 0.045, 0, H - 0.01, z - Math.sign( z + 0.3 ) * 0.02, 0.01 );
	for ( const x of [ - W / 2, W / 2 ] ) k.rbox( X.metal, 0xa9aeb2, 0.045, 0.045, D, x - Math.sign( x ) * 0.01, H - 0.01, - D / 2, 0.01 );
	const PACK = [ 0x7fb4d6, 0xf0ede2, 0xc9483c, 0xf0ede2, 0x4f8f6a, 0xe3b64a, 0x7a4a30, 0xd98fa3 ];
	for ( let i = 0; i < 8; i ++ ) for ( let j = 0; j < 4; j ++ ) k.box( X.paint, PACK[ ( i + ( j >> 1 ) * 3 ) % 8 ], 0.115, 0.03, 0.115, - 0.445 + i * 0.127, 0.655 + ( ( i * 5 + j * 3 ) % 4 ) * 0.008, - 0.105 - j * 0.132, ( ( i * 7 + j * 5 ) % 5 - 2 ) * 0.05, 0.05 );
	for ( const [ x0, x1, y ] of [ [ - W / 2 + 0.03, 0.03, H - 0.006 ], [ - 0.03, W / 2 - 0.03, H + 0.008 ] ] ) {

		for ( const z of [ - 0.045, - D + 0.045 ] ) k.bx( X.metal, 0x8d9296, x0, x1, y, y + 0.012, z - 0.009, z + 0.009 );
		for ( const x of [ x0 + 0.009, x1 - 0.009 ] ) k.bx( X.metal, 0x8d9296, x - 0.009, x + 0.009, y, y + 0.012, - D + 0.045, - 0.045 );
		k.rbox( X.rubber, 0x15171a, 0.018, 0.02, 0.14, x0 < - 0.1 ? x0 + 0.02 : x1 - 0.02, y + 0.016, - D / 2, 0.004 );

	}

}
