// Inside the shop: shelves with real stock, chilled wall, drinks wall, counter with its machines, ATM, copier.
import * as THREE from 'three';
import { M, rng } from './world_util.js';
import { V, C, signInfo } from './world_kit.js';
import { ProductBatch, productShape, productMesh } from './products.js';
import { stand, magazineRack } from './world_machines.js';

export const CEIL = 2.99;

export function buildInterior( ctx ) {

	const { I: X, L, root, collide } = ctx;
	const R = rng( 11 );
	const WHITE = 0xf1f0ea, STEEL = 0xb9bdc0, SHELF = 0xf3f2ee, RAIL = 0xd4d6d5, KICK = 0x44494f;
	const hdr = ctx.hdr;

	// ================================================================ shell
	const fl = ctx.kit( 'shopfloor', { noReflect: true } );
	fl.flat( X.floor, 0xffffff, - 7.9, 7.9, - 11.9, - 0.08, 0.001 );
	fl.build( root );

	const k = ctx.kit( 'shop' );
	k.flat( X.ceil, 0xffffff, - 7.9, 7.9, - 11.9, - 0.04, CEIL, true );
	k.bx( X.matte, WHITE, - 7.9, - 7.88, 0, CEIL, - 11.9, - 0.1 );
	k.bx( X.matte, WHITE, 7.88, 7.9, 0, CEIL, - 11.9, - 0.1 );
	k.bx( X.matte, WHITE, - 7.9, 7.9, 0, CEIL, - 11.9, - 11.88 );
	k.bx( X.matte, WHITE, - 7.9, - 4.55, 0, CEIL, - 0.13, - 0.12 );
	k.bx( X.matte, WHITE, - 4.55, 7.9, 2.9, CEIL, - 0.13, - 0.12 );
	// colour band round the walls: navy, gold, teal
	const band = ( x0, x1, z0, z1 ) => { for ( const [ c, a, b ] of [ [ C.navy, 2.5, 2.6 ], [ C.gold, 2.455, 2.485 ], [ C.teal, 2.41, 2.44 ] ] ) k.bx( X.paint, c, x0, x1, a, b, z0, z1 ); };
	band( - 7.88, - 7.872, - 11.9, - 0.1 ); band( 7.872, 7.88, - 11.9, - 0.1 ); band( - 7.9, 7.9, - 11.88, - 11.872 ); band( - 7.9, - 4.55, - 0.138, - 0.13 );
	for ( const [ a, b, c, d ] of [ [ 7.862, 7.88, - 11.9, - 0.12 ], [ 0.26, 7.9, - 11.88, - 11.862 ], [ - 7.9, - 4.55, - 0.142, - 0.13 ] ] ) k.bx( X.rubber, 0x5a5f64, a, b, 0, 0.09, c, d );

	// ---------------------------------------------------------------- ceiling: lamps, air conditioning, small fittings
	const lampCol = hdr( 1.95, 1.62, 1.08 );
	const troffer = ( x, z, along = true, len = 2.4 ) => {

		for ( const o of [ - 0.11, 0.11 ] ) {

			const [ w, d ] = along ? [ 0.1, len ] : [ len, 0.1 ], [ dx, dz ] = along ? [ o, 0 ] : [ 0, o ];
			k.box( L.ceiling, lampCol, w, 0.01, d, x + dx, CEIL - 0.008, z + dz );

		}

		const [ w, d ] = along ? [ 0.42, len + 0.08 ] : [ len + 0.08, 0.42 ];
		k.box( X.paint, 0xe6e7e4, w, 0.012, d, x, CEIL - 0.002, z );
		for ( const o of [ - 1, 1 ] ) k.box( X.paint, 0xd2d4d2, along ? 0.012 : len + 0.08, 0.018, along ? len + 0.08 : 0.012, x + ( along ? o * 0.21 : 0 ), CEIL - 0.007, z + ( along ? 0 : o * 0.21 ) );

	};

	for ( const x of [ - 6.35, - 3.85, - 0.95, 2.6 ] ) for ( const z of [ - 1.7, - 4.5, - 7.3, - 10.0 ] ) troffer( x, z );
	for ( const z of [ - 1.5, - 5.0, - 8.3, - 10.6 ] ) troffer( 6.35, z, false, 1.8 );

	const cassette = ( x, z ) => {

		k.rbox( X.paint, 0xeeeeea, 0.92, 0.035, 0.92, x, CEIL - 0.015, z, 0.012 );
		k.box( X.matte, 0xc9ccca, 0.46, 0.006, 0.46, x, CEIL - 0.035, z );
		for ( let i = - 4; i <= 4; i ++ ) k.box( X.matte, 0x8c9092, 0.44, 0.005, 0.012, x, CEIL - 0.039, z + i * 0.05 );
		for ( const [ dx, dz, r ] of [ [ 0, 0.36, 0 ], [ 0, - 0.36, 0 ], [ 0.36, 0, 1 ], [ - 0.36, 0, 1 ] ] ) k.box( X.matte, 0x33383d, r ? 0.07 : 0.6, 0.005, r ? 0.6 : 0.07, x + dx, CEIL - 0.0345, z + dz );

	};

	cassette( - 2.4, - 5.9 ); cassette( 4.3, - 2.7 ); cassette( 4.3, - 9.6 );
	for ( const [ x, z ] of [ [ - 5.1, - 3 ], [ - 5.1, - 8.7 ], [ 0.8, - 3 ], [ 0.8, - 8.7 ], [ 5.2, - 6.6 ] ] ) { k.cyl( X.paint, 0xf0f0ec, 0.055, 0.065, 0.035, 14, x, CEIL - 0.017, z ); k.cyl( X.metal, STEEL, 0.02, 0.02, 0.05, 8, x + 0.5, CEIL - 0.02, z + 0.4 ); }
	for ( const [ x, z ] of [ [ 3.9, - 1.0 ], [ - 7.2, - 1.0 ], [ 7.2, - 3.9 ] ] ) { k.cyl( X.paint, 0xe8e8e4, 0.075, 0.075, 0.03, 16, x, CEIL - 0.015, z ); k.geo( X.gloss, 0x0b0d10, new THREE.SphereGeometry( 0.055, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2 ), M( x, CEIL - 0.03, z ) ); }

	// hanging category signs
	const hang = ( key, x, z, ry = 0, y = 2.5 ) => {

		const s = signInfo( key ), c = Math.cos( ry ), sn = Math.sin( ry );
		k.box( X.paint, C.navy, s.w + 0.02, s.h + 0.02, 0.022, x, y, z, ry );
		for ( const o of [ 1, - 1 ] ) k.sign( X.print, key, x + sn * 0.0125 * o, y, z + c * 0.0125 * o, ry + ( o < 0 ? Math.PI : 0 ) );
		for ( const o of [ - 0.45, 0.45 ] ) k.rod( X.metal, 0x9aa0a4, V( x + c * o, y + s.h / 2, z - sn * o ), V( x + c * o, CEIL, z - sn * o ), 0.003, 4 );

	};

	hang( 'ai_noodle', - 3.85, - 2.55 ); hang( 'ai_snack', - 0.95, - 2.55 ); hang( 'ai_daily', - 6.3, - 2.55 );
	hang( 'ai_drink', - 2.6, - 9.75 ); hang( 'ai_mag', - 2.0, - 1.35 );
	hang( 'sg_register', 4.55, - 5.3, Math.PI / 2, 2.42 ); hang( 'sg_register', 4.55, - 7.75, Math.PI / 2, 2.42 );

	// mirror and clock
	k.geo( X.chrome, 0xe6ecef, new THREE.SphereGeometry( 0.62, 20, 8, 0, Math.PI * 2, 0, 0.5 ).applyMatrix4( M( 0, 0, - 0.54, Math.PI / 2 ) ), M( - 7.45, 2.66, - 11.35, 0.35, 0.8, 0 ) );
	k.geo( X.paint, 0xd8dad8, new THREE.TorusGeometry( 0.3, 0.014, 6, 28 ), M( - 7.45, 2.66, - 11.35, 0.35, 0.8, 0 ) );
	k.cyl( X.paint, C.ink, 0.175, 0.175, 0.03, 28, 7.86, 2.74, - 10.6, 0, 0, Math.PI / 2 );
	k.sign( X.print, 'clock', 7.843, 2.74, - 10.6, - Math.PI / 2 );

	// ================================================================ stock helpers
	const batches = { dry: new ProductBatch(), cold: new ProductBatch() };
	/** tag with name and price of a product, on the rail of the shelf that `m` belongs to */
	const priceTag = ( name, m, y, z ) => {

		const t = stand( k, m );
		t.sign( X.print, 'pt_' + name, 0, y + 0.01, z ).sign( X.print, 'py_' + signInfo( 'pt_' + name ).yen, 0, y - 0.008, z );

	};

	const pool = list => { let i = Math.floor( R() * list.length ); return () => list[ i ++ % list.length ]; };
	/**
	 * Fill one shelf. place( s, depth, y ) → matrix for a piece whose centre is `s` along the shelf and `depth` behind its edge.
	 * Shops face up two or three of the same thing side by side; here and there one has been sold.
	 * tag = height and distance of the price tag from the shelf's front edge; back: seen from the side or behind as well;
	 * own = [ s, name ]: three of that kind stand around s, and the first in the middle is left out for the one she can take
	 */
	const stock = ( P, next, s0, s1, place, opt = {} ) => {

		const { rows = 2, gap = 0.007, sold = 0.05, shade = 1, stack = 1, facings = [ 2, 3 ], open = false, back = open, tag, own, lone } = opt;
		if ( own ) {

			const [ c, name ] = own, h = 1.5 * ( productShape( name, 1 ).w + gap ), rest = { ...opt, own: null };
			stock( P, next, s0, c - h, place, rest );
			stock( P, () => name, c - h, c + h, place, { ...rest, facings: [ 3, 3 ], lone: true } );
			stock( P, next, c + h, s1, place, rest );
			return;

		}

		let s = s0, last = '';
		while ( s < s1 - 0.03 ) {

			const name = next(), cup = name.startsWith( 'cup_' ), g = productShape( name, 1 );
			const w = g.w + gap, room = Math.floor( ( s1 + 0.004 - s ) / w ), n = Math.min( room, facings[ 0 ] + Math.floor( R() * ( facings[ 1 ] - facings[ 0 ] + 1 ) ) );
			if ( ! n ) return;
			if ( tag && name !== last && n * w > 0.1 ) priceTag( name, place( s + n * w / 2, 0, 0, 0 ), ...tag );
			last = name;
			for ( let f = 0; f < n; f ++ ) {

				const taken = lone ? f === 1 ? 1 : 0 : R() < sold ? 1 + ( R() < 0.3 ? 1 : 0 ) : 0;
				for ( let r = taken; r < rows; r ++ ) for ( let u = 0; u < ( r === 0 ? stack : stack ); u ++ ) {

					const behind = r > 0, m = place( s + w / 2 + ( R() - 0.5 ) * 0.005, 0.012 + g.d / 2 + r * ( g.d + 0.006 ), u * g.h, ( R() - 0.5 ) * 0.07 );
					const dim = shade * ( behind ? open ? 0.85 : 0.62 : 1 ); // `open`: nothing above, so it is lit and seen from behind as well
					const lod = behind || ctx.quality === 'low' ? 2 : 1;
					if ( cup ) P.cup( name.slice( 4 ), m, dim, lod, back ); else P.add( name, m, dim, lod, back );

				}

				s += w;

			}

		}

	};

	const BAGS_SALT = [ 'chips_salt', 'chips_nori', 'ebisen', 'popcorn', 'kakinotane', 'satsumaimo', 'noriten', 'wasabi', 'caramel_corn' ];
	const BAGS_SWEET = [ 'almond_choco', 'peach_gummy', 'marshmallow', 'atarime', 'cookie', 'nuts', 'lemon_candy', 'caramel_corn' ];
	const BOX_SWEET = [ 'choco_milk', 'choco_bitter', 'biscuit_almond', 'cookie_butter', 'biscuit_matcha', 'caramel' ];
	const BOX_FOOD = [ 'cereal', 'miso', 'curry', 'blacktea' ];
	const BOX_DAILY = [ 'kairo', 'bandage', 'toothpaste', 'battery', 'tissue', 'medicine' ];
	const CUPS = [ 'shoyu', 'miso', 'shio', 'tonkotsu', 'curry', 'kitsune', 'tempura', 'yakisoba' ].map( s => 'cup_' + s );

	// rail for the price tags along a shelf edge. dir: 0 → faces +X, 1 → −X, 2 → +Z, 3 → −Z
	const YAW = [ Math.PI / 2, - Math.PI / 2, 0, Math.PI ];
	const priceRail = ( dir, edge, a, b, y ) => {

		const t = 0.0055;
		if ( dir < 2 ) k.bx( X.paint, RAIL, edge - t / 2, edge + t / 2, y - 0.024, y + 0.024, a, b ); else k.bx( X.paint, RAIL, a, b, y - 0.024, y + 0.024, edge - t / 2, edge + t / 2 );

	};

	const pop = ( key, dir, x, y, z, s = 1 ) => {

		k.sign( X.print, key, x, y, z, YAW[ dir ], { s, rz: ( R() - 0.5 ) * 0.05 } );
		const d = dir === 0 ? [ - 0.004, 0 ] : dir === 1 ? [ 0.004, 0 ] : dir === 2 ? [ 0, - 0.004 ] : [ 0, 0.004 ];
		k.box( X.paint, 0xe9e8e2, 0.16 * s, 0.11 * s, 0.003, x + d[ 0 ], y, z + d[ 1 ], YAW[ dir ] );
		k.box( X.metal, STEEL, 0.008, 0.075, 0.002, x + d[ 0 ] * 1.6, y - 0.055 * s - 0.03, z + d[ 1 ] * 1.6, YAW[ dir ] );

	};

	// ================================================================ gondolas
	const LV = [ 0.13, 0.505, 0.88, 1.255 ], LSHADE = [ 0.8, 0.9, 0.97, 1 ];
	const Z0 = - 8.6, Z1 = - 3.0;
	const gondola = ( cx, left, right, front, back ) => {

		k.bx( X.matte, KICK, cx - 0.4, cx + 0.4, 0, 0.1, Z0, Z1 );
		k.bx( X.paint, SHELF, cx - 0.45, cx + 0.45, 0.1, LV[ 0 ], Z0, Z1 );
		k.bx( X.paint, 0xdfded8, cx - 0.018, cx + 0.018, 0.1, 1.56, Z0, Z1 );
		k.bx( X.paint, C.navy, cx - 0.024, cx + 0.024, 1.53, 1.575, Z0, Z1 );
		LV.forEach( ( y, i ) => {

			if ( i ) k.bx( X.paint, SHELF, cx - 0.41, cx + 0.41, y - 0.018, y, Z0, Z1 );
			const e = i ? 0.413 : 0.453;
			for ( const [ side, [ kinds, stack = [], end = Z1 ] ] of [ [ - 1, left ], [ 1, right ] ] ) {

				priceRail( side < 0 ? 1 : 0, cx + side * e, Z0, Z1, y - 0.016 );
				const next = pool( kinds[ i ] ), ed = i ? 0.405 : 0.445;
				stock( batches.dry, next, Z0 + 0.03, ( i === 3 ? end : Z1 ) - 0.03, ( s, d, u, j ) => M( cx + side * ( ed - d ), y + u, side > 0 ? Z0 + Z1 - s : s, 0, side * Math.PI / 2 + j, 0 ), { shade: LSHADE[ i ], stack: stack[ i ], open: i === 3, tag: [ - 0.016, 0.0115 ] } );

			}

		} );
		for ( const z of [ Z0, Z1 ] ) k.bx( X.paint, 0xe9e8e3, cx - 0.45, cx + 0.45, 0, 1.56, z - 0.012, z + 0.012 );
		// end displays
		for ( const [ s, z, [ kinds, stack, card ] ] of [ [ 1, Z1, front ], [ - 1, Z0, back ] ] ) {

			const zf = z + s * 0.37, dir = s > 0 ? 2 : 3;
			k.bx( X.matte, KICK, cx - 0.42, cx + 0.42, 0, 0.1, Math.min( z, z + s * 0.33 ), Math.max( z, z + s * 0.33 ) );
			LV.forEach( ( y, i ) => {

				k.bx( X.paint, SHELF, cx - 0.45, cx + 0.45, y - 0.018, y, Math.min( z, zf ), Math.max( z, zf ) );
				priceRail( dir, zf + s * 0.003, cx - 0.45, cx + 0.45, y - 0.016 );
				stock( batches.dry, pool( kinds[ i % kinds.length ] ), cx - 0.44, cx + 0.44, ( t, d, u, j ) => M( s > 0 ? t : 2 * cx - t, y + u, zf - s * d, 0, ( s > 0 ? 0 : Math.PI ) + j, 0 ), { shade: LSHADE[ i ], facings: [ 3, 5 ], stack, open: i === 3, back: true, tag: [ - 0.016, 0.0065 ] } );

			} );
			if ( s < 0 ) continue; // no board at the back: it would stand in front of the drinks
			k.sign( X.print, card, cx, 1.735, zf - s * 0.12, 0, { w: 0.45, h: 0.31 } );
			k.box( X.paint, 0xe9e8e2, 0.47, 0.33, 0.004, cx, 1.735, zf - s * 0.1235, 0 );
			k.sign( X.print, card === 'pop_new' ? 'pop_two' : 'pop_new', cx, 1.735, zf - s * 0.127, Math.PI, { w: 0.45, h: 0.31 } );
			for ( const o of [ - 0.18, 0.18 ] ) k.rod( X.metal, STEEL, V( cx + o, 1.5, zf - s * 0.127 ), V( cx + o, 1.8, zf - s * 0.127 ), 0.004, 4 );

		}

		collide( cx - 0.47, cx + 0.47, Z0 - 0.4, Z1 + 0.4, 1.6 );
		ctx.colliders[ ctx.colliders.length - 1 ].fade = true; // dissolves when it stands between her and the camera

	};

	// each side: goods per level, how many on top of each other, where the top level ends; each end: goods, stack, card above it
	gondola( - 5.3, [ [ BOX_DAILY, BOX_DAILY, BOX_DAILY, BOX_FOOD ], [], - 3.64 ], [ [ CUPS, CUPS, CUPS, CUPS ], [ 2, 2, 2, 1 ] ],
		[ [ [ 'kairo' ], [ 'tissue', 'kairo' ], [ 'kairo' ], [ 'battery', 'bandage' ] ], 1, 'pop_reco' ], [ [ BOX_FOOD, CUPS ], 1 ] );
	gondola( - 2.4, [ [ CUPS, CUPS, CUPS, CUPS ], [ 2, 2, 2, 1 ] ], [ [ BAGS_SALT, BAGS_SALT, BAGS_SALT, BAGS_SALT ] ],
		[ [ CUPS ], 2, 'pop_new' ], [ [ BAGS_SWEET ], 1 ] );
	gondola( 0.5, [ [ BAGS_SWEET, BOX_SWEET, BOX_SWEET, BOX_SWEET ] ], [ [ BAGS_SALT, BAGS_SALT, BAGS_SWEET, BAGS_SWEET ] ],
		[ [ [ 'chips_nori', 'chips_salt' ], [ 'popcorn', 'caramel_corn' ], [ 'satsumaimo', 'cookie' ], [ 'almond_choco', 'marshmallow' ] ], 1, 'pop_new' ], [ [ BAGS_SALT ], 1 ] );
	for ( const [ key, dir, x, y, z ] of [ [ 'pop_two', 0, - 1.945, 1.345, - 5.2 ], [ 'pop_new', 0, 0.955, 1.345, - 4.4 ], [ 'pop_reco', 0, 0.955, 0.97, - 6.6 ], [ 'pop_new', 1, 0.045, 1.345, - 6.2 ], [ 'pop_reco', 1, - 2.855, 1.345, - 5.6 ], [ 'pop_two', 0, - 4.845, 1.345, - 7.0 ] ] ) pop( key, dir, x, y, z, 0.8 );

	// the cat food: end of the household shelf, left of the front gondola
	{

		// two rows, two high; the one she can take is on top of the middle stack
		const at = ( i, r, u ) => [ - 5.655 + r * 0.09, LV[ 3 ] + u * TIN_H, - 3.14 - i * 0.092 ], tin = catTin( X );
		tin.position.set( ...at( 2, 0, 1 ) );
		tin.rotation.y = - Math.PI / 2;
		tin.name = 'item:catfood';
		root.add( tin );
		ctx.items.catfood = tin;
		for ( let i = 0; i < 5; i ++ ) for ( let r = 0; r < 2; r ++ ) for ( let u = 0; u < 2; u ++ ) if ( u < 1 || i !== 2 && ( i !== 1 || r ) ) catTinInto( k, X, ...at( i, r, u ), - Math.PI / 2 );
		pop( 'pop_cat', 1, - 5.72, 1.36, - 3.62, 0.9 );
		priceTag( 'catfood', M( - 5.705, LV[ 3 ], at( 2 )[ 2 ], 0, - Math.PI / 2 ), - 0.016, 0.0115 );
		ctx.interactables.push( { id: 'catfood', position: V( - 6.05, 1.0, - 3.4 ), radius: 0.95 } );

	}

	// ================================================================ magazines along the window
	{

		const x0 = - 4.45, x1 = 0.5, zb = - 0.3; // back of the rack is towards the street
		magazineRack( stand( k, M( ( x0 + x1 ) / 2, 0, zb, 0, Math.PI ) ), X, x1 - x0, R );
		// what the street sees of it
		[ 'po_nikuman', 'po_pudding', 'po_onigiri', 'po_umbrella', 'po_oden' ].forEach( ( key, i ) => k.sign( X.print, key, - 3.95 + i * 0.98, 0.66, zb + 0.004, 0, { s: 1.12 } ) );
		collide( x0, x1, zb - 0.5, zb + 0.05, 1.2 );
		ctx.interactables.push( { id: 'magazine', position: V( - 2.0, 1.0, - 1.05 ), radius: 0.95 } );

	}

	// household wall in the corner behind the vending machines
	{

		const x0 = - 7.5, x1 = - 4.7, z = - 0.14, d = 0.34;
		k.bx( X.matte, KICK, x0, x1, 0, 0.1, z - d + 0.03, z );
		k.bx( X.paint, 0xe2e1db, x0, x1, 0.1, 1.9, z - 0.03, z - 0.01 );
		for ( const x of [ x0, ( x0 + x1 ) / 2, x1 ] ) k.bx( X.paint, 0xdcdbd5, x - 0.012, x + 0.012, 0, 1.9, z - d, z );
		[ 0.13, 0.5, 0.86, 1.2 ].forEach( ( y, i ) => {

			k.bx( X.paint, SHELF, x0, x1, y - 0.018, y, z - d, z );
			priceRail( 3, z - d - 0.003, x0, x1, y - 0.016 );
			stock( batches.dry, pool( i === 1 ? BOX_FOOD : BOX_DAILY ), x0 + 0.03, x1 - 0.03, ( t, dd, u, j ) => M( x0 + x1 - t, y + u, z - d + dd, 0, Math.PI + j, 0 ), { shade: 0.85 + i * 0.05, facings: [ 3, 4 ], tag: [ - 0.016, 0.0065 ] } );

		} );
		// folded umbrellas on hooks
		for ( let i = 0; i < 9; i ++ ) {

			const x = x0 + 0.25 + i * 0.3;
			k.rod( X.metal, STEEL, V( x, 1.86, z - 0.02 ), V( x, 1.86, z - 0.16 ), 0.004, 4 );
			k.geo( X.gloss, [ 0xd5dfe2, 0xd5dfe2, 0x3b4553, 0xd5dfe2, 0x7c8f98 ][ i % 5 ], new THREE.CylinderGeometry( 0.024, 0.01, 0.36, 8 ), M( x, 1.62, z - 0.13 ) );
			k.tube( X.rubber, 0x17191c, [ V( x, 1.8, z - 0.13 ), V( x, 1.87, z - 0.13 ), V( x + 0.03, 1.905, z - 0.13 ), V( x + 0.06, 1.87, z - 0.13 ) ], 0.007, 8, 5 );

		}

		k.sign( X.print, 'po_umbrella', - 5.0, 2.2, z - 0.004, Math.PI, { s: 0.55 } );
		collide( x0 - 0.4, x1 + 0.02, z - d - 0.04, z, 2 );

	}

	// ================================================================ chilled case along the left wall
	{

		const xb = - 7.86, xf = - 6.86, z0 = - 10.42, z1 = - 2.0;
		const cold = hdr( 1.5, 1.52, 1.46 );
		k.bx( X.matte, KICK, xb, xf - 0.06, 0, 0.1, z0, z1 );
		k.bx( X.paint, 0xe8e8e4, xb, xf, 0.1, 0.38, z0, z1 );
		k.bx( X.paint, C.navy, xf, xf + 0.004, 0.24, 0.27, z0, z1 ); k.bx( X.paint, C.gold, xf, xf + 0.004, 0.215, 0.228, z0, z1 );
		for ( let i = 0; i < 4; i ++ ) k.bx( X.matte, 0x8d9294, xf, xf + 0.003, 0.125 + i * 0.018, 0.132 + i * 0.018, z0, z1 );
		k.bx( X.paint, 0xf4f4f0, xb, xb + 0.03, 0.38, 2.2, z0, z1 );
		k.bx( X.metal, STEEL, xf - 0.03, xf + 0.012, 0.38, 0.4, z0, z1 );
		k.bx( X.paint, 0xf0f0ec, xb, xf - 0.06, 1.98, 2.24, z0, z1 );
		k.box( L.case, cold, 0.03, 0.02, z1 - z0 - 0.1, xf - 0.1, 1.968, ( z0 + z1 ) / 2 );
		for ( const z of [ z0, z1 ] ) {

			k.bx( X.paint, 0xe8e8e4, xb, xf + 0.01, 0, 0.62, z - 0.025, z + 0.025 );
			k.bx( X.paint, 0xe8e8e4, xb, xf - 0.32, 0.62, 2.24, z - 0.025, z + 0.025 );
			ctx.glass( 0.34, 1.36, xf - 0.16, 1.3, z, null, Math.PI / 2 + Math.PI / 2 );

		}

		const SH = [ [ 0.42, 0.95 ], [ 0.84, 0.66 ], [ 1.19, 0.56 ], [ 1.53, 0.46 ] ];
		const sections = [
			[ - 10.4, - 8.6, 'hd_sweets', [ [ 'pudding', 'parfait' ], [ 'choux', 'rollcake' ], [ 'parfait', 'pudding', 'salad' ], [ 'pudding' ] ] ],
			[ - 8.6, - 6.8, 'hd_bento', [ [ 'bento_karaage', 'bento_hamburg' ], [ 'bento_sake', 'bento_karaage' ], [ 'soba', 'bento_hamburg' ], [ 'salad' ] ] ],
			[ - 6.8, - 4.4, 'hd_onigiri', [ [ 'salad', 'soba' ], [ 'onigiri_sake', 'onigiri_ume', 'onigiri_kombu' ], [ 'onigiri_tuna', 'onigiri_sake', 'onigiri_kombu' ], [ 'onigiri_ume', 'onigiri_tuna', 'onigiri_sake' ] ] ],
			[ - 4.4, - 2.0, 'hd_sand', [ [ 'bento_sake', 'soba' ], [ 'sand_egg', 'sand_ham' ], [ 'sand_fruit', 'sand_egg', 'sand_ham' ], [ 'sand_ham', 'sand_fruit' ] ] ]
		];
		for ( const [ a, b, head, goods ] of sections ) {

			if ( b < - 2.1 ) k.bx( X.metal, STEEL, xb, xf - 0.4, 0.4, 1.98, b - 0.006, b + 0.006 );
			k.sign( L.sign, head, xf - 0.055, 2.11, ( a + b ) / 2, Math.PI / 2, { w: b - a - 0.02, h: ( b - a - 0.02 ) * 0.09, col: hdr( 1.12, 1.08, 1.0 ) } );
			SH.forEach( ( [ y, d ], i ) => {

				const e = xb + d;
				if ( i ) { k.bx( X.paint, 0xe9eae7, xb, e, y - 0.014, y, a, b ); k.box( L.case, hdr( 1.25, 1.27, 1.22 ), 0.012, 0.007, b - a - 0.08, e - 0.03, y - 0.018, ( a + b ) / 2 ); }
				priceRail( 0, e + 0.002, a + 0.01, b - 0.01, y - 0.004 );
				const flat = goods[ i ].some( g => g.startsWith( 'bento' ) || g === 'soba' );
				// the two that she can take stand among their own kind
				const own = i === 1 && head === 'hd_onigiri' ? [ a + b + 5.6, 'onigiri_sake' ] : i === 0 && head === 'hd_sweets' ? [ a + b + 9.5, 'pudding' ] : null;
				stock( batches.cold, pool( goods[ i ] ), a + 0.04, b - 0.04, ( s, dd, u, j ) => M( e - 0.02 - dd, y + 0.004 + u, a + b - s, 0, Math.PI / 2 + j * ( flat ? 0.4 : 1 ), flat ? 0 : 0 ), { rows: flat ? ( i ? 2 : 3 ) : i ? 4 : 5, gap: 0.012, sold: 0.09, facings: [ 3, 4 ], stack: flat ? 2 : 1, tag: [ - 0.008, 0.0255 ], own } );

			} );

		}

		collide( xb, xf + 0.03, z0 - 0.02, z1 + 0.03, 2.2 );
		k.bx( X.matte, WHITE, - 7.9, - 5.8, 0, CEIL, - 11.9, - 10.92 );
		k.sign( X.print, 'po_delivery', - 6.35, 1.62, - 10.914, 0, { s: 1.15 } );
		collide( - 7.9, - 5.8, - 11.9, - 10.9, 3 );

		const at = ( name, x, y, z ) => { const m = productMesh( name, X.product ); m.position.set( x, y, z ); m.rotation.y = Math.PI / 2; root.add( m ); return m; };
		ctx.items.onigiri = at( 'onigiri_sake', xb + 0.635, 0.844, - 5.6 );
		ctx.items.pudding = at( 'pudding', xb + 0.898, 0.424, - 9.5 );
		ctx.interactables.push( { id: 'onigiri', position: V( - 6.35, 1, - 5.6 ), radius: 1.05 }, { id: 'pudding', position: V( - 6.35, 0.8, - 9.5 ), radius: 1.05 } );

	}

	// ================================================================ drinks wall
	{

		const x0 = - 5.8, W = 0.75, n = 8, zf = - 10.9, zb = - 11.86, H = 2.16;
		k.bx( X.matte, KICK, x0, x0 + n * W, 0, 0.12, zb, zf );
		k.bx( X.paint, 0xf4f5f3, x0, x0 + n * W, 0.12, H, zb, zb + 0.02 );
		k.bx( X.paint, 0xe7e8e5, x0, x0 + n * W, H, CEIL, zb, zf - 0.02 );
		k.bx( X.paint, C.navy, x0, x0 + n * W, H - 0.005, H + 0.05, zf - 0.02, zf + 0.012 );
		k.sign( L.sign, 'hd_fridge', x0 + n * W / 2, H + 0.2, zf + 0.004, 0, { w: n * W, h: 0.24, col: hdr( 1.12, 1.1, 1.04 ) } );
		k.bx( X.paint, 0xdcddd9, x0 + n * W, x0 + n * W + 0.06, 0, CEIL, zb, zf + 0.01 );
		k.bx( X.metal, 0x8f959a, x0, x0 + n * W, 0.12, 0.17, zf - 0.05, zf );
		const rows = 6, step = 0.302, y0 = 0.25;
		const doors = [
			[ 'water', 'lemonwater' ], [ 'mugicha', 'jasmine' ], [ 'greentea', 'greentea_strong', 'oolong' ], [ 'greentea', 'mugicha', 'oolong', 'jasmine' ],
			[ 'greentea', 'greentea_strong' ], [ 'milktea', 'royalmilktea', 'coldbrew' ], [ 'sports', 'peach', 'orange', 'lemonsoda', 'grape' ],
			[ 'can_black', 'can_aulait', 'can_cocoa', 'can_corn', 'can_lemon', 'can_tomato', 'can_ginger', 'can_azuki' ] ];
		for ( let i = 0; i <= n; i ++ ) {

			const x = x0 + i * W;
			k.bx( X.metal, 0x9ba1a5, x - 0.022, x + 0.022, 0.12, H, zf - 0.05, zf - 0.012 );
			for ( const o of i === 0 ? [ 1 ] : i === n ? [ - 1 ] : [ - 1, 1 ] ) k.box( L.case, hdr( 1.7, 1.76, 1.78 ), 0.012, H - 0.3, 0.02, x + o * 0.03, H / 2 + 0.06, zf - 0.07 );

		}

		for ( let i = 0; i < n; i ++ ) {

			const a = x0 + i * W + 0.05, b = a + W - 0.1, next = pool( doors[ i ] );
			for ( let r = 0; r < rows; r ++ ) {

				const y = y0 + r * step;
				k.bx( X.metal, 0xb9bec1, a - 0.03, b + 0.03, y - 0.012, y, zb + 0.02, zf - 0.09 );
				priceRail( 2, zf - 0.088, a - 0.02, b + 0.02, y - 0.01 );
				if ( r > 0 ) next();
				stock( batches.cold, next, a, b, ( s, d, u, j ) => M( s, y + u, zf - 0.1 - d, 0, j * 3, 0 ), { rows: 2, gap: 0.004, sold: 0.05, stack: i === 7 ? 2 : 1, facings: i === 7 ? [ 2, 2 ] : [ 2, 4 ], tag: [ - 0.01, 0.0155 ], own: i === 4 && r === 3 ? [ - 2.42, 'greentea' ] : null } );

			}

		}

		// doors. The one with the green tea can open
		const door = ( kk, ox, oy, oz ) => {

			const w = W - 0.012, h = H - 0.17, b = ( mat, col, x0, x1, y0, y1, z0, z1 ) => kk.bx( mat, col, ox + x0, ox + x1, oy + y0, oy + y1, oz + z0, oz + z1 );
			for ( const o of [ 0, w - 0.03 ] ) b( X.paint, 0x2c3137, o, o + 0.03, 0, h, - 0.012, 0.014 );
			for ( const y of [ 0, h - 0.035 ] ) b( X.paint, 0x2c3137, 0, w, y, y + 0.035, - 0.012, 0.014 );
			b( X.chrome, STEEL, w - 0.05, w - 0.032, 0.55, 1.35, 0.03, 0.045 );
			for ( const y of [ 0.58, 1.32 ] ) b( X.chrome, STEEL, w - 0.047, w - 0.035, y - 0.01, y + 0.01, 0.01, 0.035 );

		};

		const TEA = 4, gw = W - 0.07, gh = H - 0.24, gy = ( H - 0.17 ) / 2;
		for ( let i = 0; i < n; i ++ ) if ( i !== TEA ) {

			door( k, x0 + i * W + 0.006, 0.17, zf );
			ctx.glass( gw, gh, x0 + ( i + 0.5 ) * W, 0.17 + gy, zf, null, 0, 'fridge' );

		}

		const hinge = new THREE.Group(), kk = ctx.kit( 'fridgedoor' );
		door( kk, 0, 0, 0 ); kk.build( hinge );
		ctx.glass( gw, gh, W / 2 - 0.006, gy, 0, hinge, 0, 'fridge' );
		hinge.position.set( x0 + TEA * W + 0.006, 0.17, zf );
		root.add( hinge );
		ctx.fridge = { hinge, want: 0, open: 0 };
		ctx.updaters.push( dt => { const f = ctx.fridge, d = f.want - f.open; if ( d ) { f.open = Math.abs( d ) < 0.002 ? f.want : f.open + d * Math.min( 1, dt * 5 ); hinge.rotation.y = - f.open * 1.35; } } );
		const tea = productMesh( 'greentea', X.product );
		tea.position.set( - 2.42, y0 + 3 * step, zf - 0.13 );
		root.add( tea );
		ctx.items.tea = tea;
		ctx.interactables.push( { id: 'tea', position: V( - 2.42, 1.1, - 10.35 ), radius: 1.05 } );
		collide( x0, x0 + n * W + 0.06, zb, zf + 0.03, 3 );

	}

	// ================================================================ back wall, right of the drinks
	{

		const z = - 11.87;
		const doorway = ( x, col, key, s ) => {

			k.bx( X.paint, 0xb7bbbb, x - 0.47, x + 0.47, 0, 2.08, z, z + 0.03 );
			k.rbox( X.paint, col, 0.84, 2.0, 0.03, x, 1.0, z + 0.035, 0.006 );
			k.cyl( X.chrome, STEEL, 0.025, 0.025, 0.05, 12, x + 0.34, 0.98, z + 0.07, Math.PI / 2 );
			k.rod( X.chrome, STEEL, V( x + 0.34, 0.98, z + 0.09 ), V( x + 0.23, 0.98, z + 0.09 ), 0.01, 6, false );
			k.sign( X.print, key, x, 1.52, z + 0.052, 0, { s } );

		};

		doorway( 1.15, 0xd9d6cc, 'lb_toilet', 1.25 );
		doorway( 6.45, 0xc6ccce, 'lb_staff', 1.4 );
		k.box( X.paint, 0x2c8a53, 0.42, 0.22, 0.05, 6.45, 2.3, z + 0.03 );
		k.sign( L.sign, 'sg_exit', 6.45, 2.3, z + 0.056, 0, { col: hdr( 1.5, 1.5, 1.5 ) } );
		k.box( X.matte, 0x7a5a3c, 0.96, 0.66, 0.02, 2.35, 1.62, z + 0.02 );
		k.sign( X.print, 'notice', 2.35, 1.62, z + 0.032 );
		k.sign( X.print, 'po_staff', 3.25, 1.62, z + 0.012, 0, { s: 1.05 } );
		// food shelf
		const x0 = 3.65, x1 = 5.75, d = 0.36;
		k.bx( X.matte, KICK, x0, x1, 0, 0.1, z, z + d - 0.03 );
		k.bx( X.paint, 0xe2e1db, x0, x1, 0.1, 1.92, z, z + 0.02 );
		for ( const x of [ x0, x1 ] ) k.bx( X.paint, 0xdcdbd5, x - 0.012, x + 0.012, 0, 1.92, z, z + d );
		[ 0.13, 0.5, 0.87, 1.24, 1.58 ].forEach( ( y, i ) => {

			k.bx( X.paint, SHELF, x0, x1, y - 0.018, y, z, z + d );
			priceRail( 2, z + d + 0.003, x0, x1, y - 0.016 );
			stock( batches.dry, pool( i % 2 ? BOX_FOOD : BOX_SWEET ), x0 + 0.03, x1 - 0.03, ( s, dd, u, j ) => M( s, y + u, z + d - dd, 0, j, 0 ), { shade: LSHADE[ Math.min( 3, i ) ], facings: [ 2, 4 ], tag: [ - 0.016, 0.0065 ] } );

		} );
		collide( x0 - 0.02, x1 + 0.02, z, z + d + 0.03, 2 );
		ctx.interactables.push( { id: 'toilet', position: V( 1.15, 1.1, - 11.3 ), radius: 0.85 } );

	}

	// ================================================================ counter
	{

		const x0 = 4.8, x1 = 5.55, z0 = - 9.3, z1 = - 4.2, T = 0.98;
		k.bx( X.rubber, 0x33373c, x0 + 0.05, x1, 0, 0.1, z0, z1 );
		k.bx( X.paint, 0xeeece4, x0, x1, 0.1, T - 0.04, z0, z1 );
		k.bx( X.wood, 0xffffff, x0 - 0.012, x0, 0.12, 0.62, z0, z1 );
		for ( const [ c, a, b ] of [ [ C.navy, 0.79, 0.85 ], [ C.gold, 0.76, 0.78 ], [ C.teal, 0.73, 0.75 ] ] ) k.bx( X.paint, c, x0 - 0.006, x0, a, b, z0, z1 );
		for ( let z = z0; z <= z1 + 0.01; z += 1.02 ) k.bx( X.metal, 0x8f959a, x0 - 0.016, x0 - 0.002, 0.1, T - 0.04, z - 0.006, z + 0.006 );
		// the end that faces the entrance, and the half door beside it
		for ( const [ a, b, z ] of [ [ x0 - 0.012, x1, z1 ], [ x1 + 0.02, 7.13, z1 - 0.03 ] ] ) {

			k.bx( X.wood, 0xffffff, a, b, 0.12, 0.62, z, z + 0.012 );
			for ( const [ c, u, v ] of [ [ C.navy, 0.79, 0.85 ], [ C.gold, 0.76, 0.78 ], [ C.teal, 0.73, 0.75 ] ] ) k.bx( X.paint, c, a, b, u, v, z, z + 0.006 );
			for ( const x of [ a + 0.006, b - 0.006 ] ) k.bx( X.metal, 0x8f959a, x - 0.006, x + 0.006, 0.1, T - 0.05, z, z + 0.016 );

		}

		k.bx( X.rubber, 0x33373c, x1, 7.13, 0, 0.1, z1 - 0.1, z1 - 0.034 );
		k.sign( X.print, 'lb_staff', 6.35, 0.405, z1 - 0.014, 0, { s: 1.15 } );
		k.rbox( X.gloss, 0xe3e1da, x1 - x0 + 0.1, 0.04, z1 - z0 + 0.08, ( x0 + x1 ) / 2, T - 0.02, ( z0 + z1 ) / 2, 0.012 );
		collide( x0 - 0.05, x1 + 0.05, z0 - 0.04, z1 + 0.04, 1.1 );
		collide( x1, 7.9, z1 - 0.12, z1 + 0.04, 1.1 );
		k.bx( X.paint, 0xeeece4, x1, 7.15, 0, T - 0.05, z1 - 0.09, z1 - 0.03 ); // half door into the staff side
		k.rbox( X.gloss, 0xe3e1da, 7.15 - x1, 0.03, 0.2, ( x1 + 7.15 ) / 2, T - 0.035, z1 - 0.06, 0.01 );

		const till = z => {

			k.rbox( X.matte, 0x2f3338, 0.34, 0.1, 0.36, 5.3, T + 0.05, z, 0.015 );
			k.rbox( X.matte, 0x24282d, 0.03, 0.24, 0.34, 5.27, T + 0.3, z, 0.01, 0, 0, - 0.3 );
			k.sign( L.screen, 'sc_pos_clerk', 5.291, T + 0.305, z, Math.PI / 2, { rx: 0, col: hdr( 0.95, 0.95, 0.95 ) } );
			k.rod( X.matte, 0x24282d, V( 5.1, T, z + 0.1 ), V( 5.1, T + 0.42, z + 0.1 ), 0.014, 8 );
			k.rbox( X.matte, 0x24282d, 0.02, 0.14, 0.22, 5.08, T + 0.44, z + 0.1, 0.008 );
			k.sign( L.screen, 'sc_pos_customer', 5.068, T + 0.44, z + 0.1, - Math.PI / 2, { col: hdr( 1.0, 1.0, 1.05 ) } );
			// scanner on its stand, card reader, tray for the coins
			k.rod( X.matte, 0x2a2e33, V( 5.02, T, z - 0.3 ), V( 5.0, T + 0.2, z - 0.3 ), 0.01, 6 );
			k.rbox( X.matte, 0x2a2e33, 0.1, 0.05, 0.06, 4.98, T + 0.21, z - 0.3, 0.015, 0, 0, 0.3 );
			k.box( L.small, hdr( 1.6, 0.12, 0.08 ), 0.004, 0.012, 0.04, 4.93, T + 0.195, z - 0.3 );
			k.rbox( X.gloss, 0x1a1d21, 0.09, 0.035, 0.15, 4.93, T + 0.025, z + 0.34, 0.01, 0, 0, 0.25 );
			k.box( L.small, hdr( 0.15, 0.5, 0.75 ), 0.05, 0.002, 0.09, 4.925, T + 0.0445, z + 0.335, 0, 0, 0.25 );
			k.rbox( X.rubber, 0x2d5d86, 0.17, 0.018, 0.24, 4.95, T + 0.009, z, 0.008 );
			for ( let i = 0; i < 7; i ++ ) k.box( X.rubber, 0x3c74a3, 0.12, 0.006, 0.006, 4.95, T + 0.02, z - 0.08 + i * 0.027 );
			k.rbox( X.paint, 0xd9dad6, 0.16, 0.13, 0.15, 5.42, T + 0.065, z - 0.3, 0.012 ); // receipt printer
			k.box( X.matte, 0xf6f5f0, 0.08, 0.06, 0.002, 5.42, T + 0.155, z - 0.27, 0, - 0.3 );

		};

		till( - 5.3 ); till( - 7.75 );
		k.sign( X.print, 'lb_age', x0 - 0.014, 0.9, - 5.3, - Math.PI / 2, { s: 0.8 } );

		// coffee machine for the customers, at the end of the counter
		k.rbox( X.gloss, 0x202429, 0.46, 0.62, 0.36, 5.2, T + 0.31, - 4.52, 0.02 );
		k.sign( L.screen, 'sc_coffee', 4.968, T + 0.42, - 4.52, - Math.PI / 2, { s: 0.92, col: hdr( 1.05, 1.0, 0.95 ) } );
		k.rbox( X.metal, 0x8f959a, 0.12, 0.015, 0.3, 4.93, T + 0.02, - 4.52, 0.004 );
		k.sign( X.print, 'po_coffee', 5.2, T + 0.335, - 4.3385, 0, { s: 0.66 } ); // on the side that is seen from the door
		k.bx( X.rubber, 0x0c0e10, 4.955, 4.972, T + 0.03, T + 0.23, - 4.62, - 4.42 );
		for ( const o of [ - 0.03, 0.03 ] ) k.cyl( X.metal, STEEL, 0.008, 0.006, 0.03, 8, 4.95, T + 0.225, - 4.52 + o );
		k.cyl( X.gloss, 0xf3f1ea, 0.04, 0.03, 0.095, 16, 4.93, T + 0.076, - 4.52 );
		for ( let i = 0; i < 7; i ++ ) for ( const o of [ 0, 0.09 ] ) k.cyl( X.gloss, 0xf3f1ea, 0.04, 0.036, 0.02, 14, 4.98 + o * 1.1, T + 0.012 + i * 0.021, - 4.82 );
		ctx.interactables.push( { id: 'coffee', position: V( 4.35, 1.1, - 4.5 ), radius: 0.75 } );

		// steamer with meat buns
		{

			const z = - 6.12, w = 0.4, h = 0.62, x = 5.12, d = 0.4;
			k.rbox( X.metal, STEEL, d, 0.1, w, x, T + 0.05, z, 0.01 ); k.rbox( X.metal, STEEL, d, 0.07, w, x, T + h, z, 0.01 );
			for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) k.bx( X.metal, STEEL, x + a * ( d / 2 - 0.012 ) - 0.01, x + a * ( d / 2 - 0.012 ) + 0.01, T + 0.1, T + h - 0.03, z + b * ( w / 2 - 0.012 ) - 0.01, z + b * ( w / 2 - 0.012 ) + 0.01 );
			k.box( L.case, hdr( 2.0, 1.55, 0.95 ), 0.02, 0.012, w - 0.06, x - d / 2 + 0.05, T + h - 0.042, z );
			for ( let s = 0; s < 3; s ++ ) {

				const y = T + 0.13 + s * 0.15;
				k.bx( X.metal, 0xa9aeb1, x - d / 2 + 0.03, x + d / 2 - 0.03, y - 0.006, y, z - w / 2 + 0.02, z + w / 2 - 0.02 );
				for ( let i = 0; i < 3; i ++ ) for ( let j = 0; j < 2; j ++ ) if ( ! ( s === 1 && i === 2 && j === 0 ) ) bun( k, X, x - 0.09 + j * 0.13, y, z - 0.115 + i * 0.115, R() * 6 );

			}

			ctx.glass( w - 0.03, h - 0.12, x - d / 2, T + h / 2 + 0.03, z, null, Math.PI / 2, 'fridge' );
			k.sign( L.sign, 'sg_hotsnack', x - d / 2 - 0.005, T + h + 0.09, - 6.55, - Math.PI / 2, { s: 0.92, col: hdr( 1.15, 1.12, 1.05 ) } );
			k.box( X.paint, C.navy, 0.03, 0.19, 0.84, x - d / 2 + 0.012, T + h + 0.09, - 6.55 );
			ctx.steam.push( { position: V( x - 0.05, T + h + 0.02, z ), size: 0.3, rate: 0.5 } );

		}

		// hot case: croquettes, chicken, skewers
		{

			const z = - 6.92, w = 0.78, h = 0.5, x = 5.12, d = 0.44;
			k.rbox( X.metal, STEEL, d, 0.09, w, x, T + 0.045, z, 0.01 ); k.rbox( X.metal, STEEL, d * 0.8, 0.03, w, x + 0.04, T + h, z, 0.008 );
			k.bx( X.metal, 0xa3a8ab, x + d / 2 - 0.02, x + d / 2, T + 0.09, T + h, z - w / 2, z + w / 2 );
			for ( const b of [ - 1, 1 ] ) k.bx( X.metal, STEEL, x - d / 2 + 0.09, x - d / 2 + 0.105, T + 0.09, T + h, z + b * ( w / 2 - 0.01 ) - 0.007, z + b * ( w / 2 - 0.01 ) + 0.007 );
			for ( const [ y, dep ] of [ [ T + 0.1, 0.4 ], [ T + 0.29, 0.28 ] ] ) {

				if ( y > T + 0.2 ) k.bx( X.metal, 0xb3b8bb, x + d / 2 - dep, x + d / 2 - 0.02, y - 0.008, y, z - w / 2 + 0.02, z + w / 2 - 0.02 );
				k.box( L.case, hdr( 2.2, 1.5, 0.75 ), 0.018, 0.01, w - 0.08, x + d / 2 - dep + 0.05, y + 0.165, z );
				for ( let t = 0; t < 3; t ++ ) {

					const cz = z - 0.24 + t * 0.24;
					k.rbox( X.matte, 0x24272b, dep - 0.05, 0.02, 0.215, x + d / 2 - dep / 2 - 0.02, y + 0.012, cz, 0.006 );
					for ( let i = 0; i < 9; i ++ ) {

						if ( R() < 0.18 ) continue;
						const px = x + d / 2 - 0.09 - Math.floor( i / 3 ) * ( dep > 0.3 ? 0.1 : 0.07 ), pz = cz - 0.065 + ( i % 3 ) * 0.065;
						const col = [ 0xa5601f, 0xb87328, 0x8f4d1a, 0xc58a3b ][ ( t + ( y > T + 0.2 ? 2 : 0 ) ) % 4 ];
						const g = new THREE.IcosahedronGeometry( 1, 2 ), p = g.attributes.position, sq = t === 1 ? [ 0.026, 0.02, 0.036 ] : [ 0.03, 0.024, 0.028 ];
						for ( let q = 0; q < p.count; q ++ ) { const n = 1 + 0.16 * Math.sin( p.getX( q ) * 5 + i * 3 ) * Math.sin( p.getY( q ) * 6 + t ) * Math.cos( p.getZ( q ) * 5 ); p.setXYZ( q, p.getX( q ) * n * sq[ 0 ], p.getY( q ) * n * sq[ 1 ], p.getZ( q ) * n * sq[ 2 ] ); }
						g.computeVertexNormals();
						k.geo( X.matte, new THREE.Color( col ).multiplyScalar( 0.85 + R() * 0.4 ), g, M( px, y + 0.038, pz, 0, R() * 6, 0 ) );

					}

				}

			}

			ctx.glass( w - 0.02, h - 0.1, x - d / 2 + 0.05, T + 0.09 + ( h - 0.1 ) / 2, z, null, Math.PI / 2, 'fridge' );
			pop( 'pop_hot', 1, x - d / 2 + 0.045, T + 0.2, z + 0.24, 0.8 );
			ctx.interactables.push( { id: 'hotsnack', position: V( 4.35, 1.1, - 6.75 ), radius: 0.8 } );

		}

		// oden
		{

			const z = - 8.62, x = 5.14, w = 0.72, d = 0.46;
			k.rbox( X.metal, 0xa8adb0, d, 0.2, w, x, T + 0.1, z, 0.015 );
			k.bx( X.matte, 0x5a3a1c, x - d / 2 + 0.03, x + d / 2 - 0.03, T + 0.17, T + 0.18, z - w / 2 + 0.03, z + w / 2 - 0.03 );
			for ( const o of [ - 0.115, 0.115 ] ) k.bx( X.metal, STEEL, x - d / 2 + 0.03, x + d / 2 - 0.03, T + 0.15, T + 0.2, z + o - 0.004, z + o + 0.004 );
			k.bx( X.metal, STEEL, x - 0.004, x + 0.004, T + 0.15, T + 0.2, z - w / 2 + 0.03, z + w / 2 - 0.03 );
			for ( let c = 0; c < 6; c ++ ) for ( let i = 0; i < 6; i ++ ) {

				const px = x + ( c % 2 ? 0.1 : - 0.1 ) + ( R() - 0.5 ) * 0.12, pz = z - 0.225 + Math.floor( c / 2 ) * 0.225 + ( R() - 0.5 ) * 0.13, y = T + 0.185 + R() * 0.01;
				if ( c === 0 ) k.cyl( X.gloss, 0xd8b878, 0.032, 0.032, 0.028, 14, px, y, pz, R() * 0.3 );
				else if ( c === 1 ) k.geo( X.gloss, 0xc99a5c, new THREE.SphereGeometry( 0.024, 12, 9 ), M( px, y, pz, 0, 0, 0, 1, 1, 1.25 ) );
				else if ( c === 2 ) k.geo( X.gloss, 0x6c675f, new THREE.CylinderGeometry( 0.036, 0.036, 0.02, 3 ), M( px, y + 0.004, pz, 0.2, R() * 6 ) );
				else if ( c === 3 ) k.cyl( X.gloss, 0xb5722c, 0.015, 0.015, 0.1, 10, px, y, pz, Math.PI / 2, 0, R() * 0.6 );
				else if ( c === 4 ) k.geo( X.matte, 0xc07a30, new THREE.SphereGeometry( 0.026, 10, 8 ), M( px, y, pz, 0, 0, 0, 1, 0.8, 1 ) );
				else k.rbox( X.gloss, 0xe6dcc4, 0.05, 0.022, 0.05, px, y, pz, 0.006, R() * 2 );

			}

			for ( const o of [ - 0.2, 0.18 ] ) k.rod( X.metal, STEEL, V( x + 0.05, T + 0.19, z + o ), V( x + 0.24, T + 0.36, z + o + 0.05 ), 0.005, 5 );
			for ( let i = 0; i < 5; i ++ ) k.cyl( X.gloss, 0xf1efe8, 0.062, 0.05, 0.03, 16, 5.0, T + 0.016 + i * 0.022, - 9.12 );
			k.box( X.paint, C.navy, 0.014, 0.19, 0.84, x - d / 2 - 0.012, T + 0.36, z );
			k.sign( X.print, 'sg_oden', x - d / 2 - 0.0205, T + 0.36, z, - Math.PI / 2, { s: 0.92 } );
			for ( const o of [ - 0.4, 0.4 ] ) k.rod( X.metal, STEEL, V( x - d / 2 - 0.004, T, z + o ), V( x - d / 2 - 0.004, T + 0.4, z + o ), 0.006, 5 );
			ctx.steam.push( { position: V( x, T + 0.22, z ), size: 0.55, rate: 1 } );
			ctx.interactables.push( { id: 'oden', position: V( 4.35, 1.1, - 8.62 ), radius: 0.8 } );

		}

		// sweets beside the till
		k.rbox( X.paint, 0xdedcd4, 0.2, 0.02, 0.36, 4.95, T + 0.012, - 5.82, 0.005 );
		for ( let i = 0; i < 3; i ++ ) for ( let r = 0; r < 2; r ++ ) batches.dry.add( [ 'caramel', 'choco_milk', 'choco_bitter' ][ i ], M( 4.9 + r * 0.055, T + 0.022, - 5.94 + i * 0.118, 0, - Math.PI / 2, 0, 0.85, 0.85, 0.85 ), 1, r ? 2 : 1 );
		k.rbox( X.gloss, 0xdfe9ec, 0.12, 0.16, 0.12, 4.93, T + 0.08, - 7.28, 0.012 ); // donation box
		k.cyl( X.gloss, 0x2f343a, 0.03, 0.03, 0.002, 12, 4.93, T + 0.161, - 7.28 );

	}

	// ---------------------------------------------------------------- behind the counter
	{

		const x0 = 7.2, x1 = 7.87, z0 = - 9.3, z1 = - 4.3;
		k.bx( X.paint, 0xe6e4dc, x0, x1, 0.08, 0.86, z0, z1 );
		k.bx( X.rubber, 0x33373c, x0 + 0.04, x1, 0, 0.08, z0, z1 );
		k.rbox( X.gloss, 0xd8d6cf, x1 - x0 + 0.03, 0.035, z1 - z0 + 0.04, ( x0 + x1 ) / 2, 0.878, ( z0 + z1 ) / 2, 0.01 );
		for ( let z = z0 + 0.5; z < z1; z += 0.62 ) { k.bx( X.matte, 0xa9aaa6, x0 - 0.002, x0, 0.1, 0.84, z - 0.004, z + 0.004 ); k.rod( X.chrome, STEEL, V( x0 - 0.02, 0.72, z + 0.06 ), V( x0 - 0.02, 0.72, z + 0.22 ), 0.006, 6 ); }
		collide( x0 - 0.02, x1, z0, z1, 1 );
		for ( const z of [ - 8.75, - 8.15 ] ) {

			k.rbox( X.metal, 0x9ba1a5, 0.42, 0.34, 0.54, 7.6, 1.07, z, 0.015 );
			k.rbox( X.gloss, 0x111418, 0.01, 0.25, 0.36, 7.388, 1.08, z + 0.06, 0.004 );
			k.box( L.small, hdr( 0.25, 1.0, 0.7 ), 0.003, 0.026, 0.09, 7.386, 1.18, z - 0.19 );
			k.rod( X.chrome, STEEL, V( 7.37, 0.98, z - 0.13 ), V( 7.37, 1.18, z - 0.13 ), 0.008, 6 );

		}

		// numbered cigarette rack, plain packs
		{

			const a = - 7.7, b = - 5.2, y0 = 1.28, cols = 40, rows = 7, dy = 0.128, pw = ( b - a ) / cols;
			k.bx( X.paint, 0xe8e6df, 7.72, 7.87, y0 - 0.04, y0 + rows * dy + 0.02, a - 0.03, b + 0.03 );
			const tones = [ 0xe9e6dd, 0x8fa3ab, 0x3f5a70, 0xc9b98f, 0x8f4c40, 0x5f7d6a, 0xd7d2c6, 0x2f3a48, 0xb7a06a, 0xdcd6c8 ];
			for ( let r = 0; r < rows; r ++ ) {

				const y = y0 + r * dy;
				k.bx( X.gloss, 0xf4f3ee, 7.6, 7.72, y - 0.012, y - 0.006, a, b );
				k.bx( X.paint, 0xf2f1ec, 7.594, 7.6, y - 0.026, y - 0.002, a, b );
				for ( let c = 0; c < cols; c ++ ) {

					const z = a + ( c + 0.5 ) * pw, i = Math.floor( c / 2 + r * 3 ), col = tones[ i * 7 % tones.length ], col2 = tones[ ( i * 3 + 4 ) % tones.length ];
					k.sheet( X.gloss, col, pw - 0.004, 0.09, 7.618, y + 0.041, z, - Math.PI / 2 );
					k.sheet( X.gloss, col2, pw - 0.004, 0.026 + ( i % 3 ) * 0.008, 7.6175, y + 0.052 - ( i % 4 ) * 0.006, z, - Math.PI / 2 );
					k.sheet( X.gloss, 0xf6f4ee, pw - 0.02, 0.006, 7.617, y + 0.02, z, - Math.PI / 2 );
					if ( c % 2 ) k.sheet( X.matte, C.navy, 0.034, 0.012, 7.5935, y - 0.014, z - pw / 2, - Math.PI / 2 );

				}

			}

			k.sign( L.sign, 'sg_tobacco', 7.59, y0 + rows * dy + 0.09, ( a + b ) / 2, - Math.PI / 2, { s: 0.95, col: hdr( 1.15, 1.12, 1.06 ) } );
			k.box( X.paint, C.navy, 0.1, 0.2, 0.88, 7.645, y0 + rows * dy + 0.09, ( a + b ) / 2 );

		}

		// lit menu boards over the staff's heads
		[ [ 'mb_oden', - 8.65 ], [ 'mb_nikuman', - 6.45 ], [ 'mb_coffee', - 4.3 ] ].forEach( ( [ key, z ], i ) => {

			const x = i === 1 ? 7.05 : 7.2, y = 2.6;
			k.box( X.paint, 0x2b3036, 0.05, 0.56, 0.94, x + 0.03, y, z, 0, 0, 0.0 );
			k.sign( L.sign, key, x + 0.003, y, z, - Math.PI / 2, { col: hdr( 1.2, 1.16, 1.08 ) } );
			for ( const o of [ - 0.36, 0.36 ] ) k.rod( X.metal, STEEL, V( x + 0.03, y + 0.28, z + o ), V( x + 0.03, CEIL, z + o ), 0.005, 4 );

		} );
		for ( let i = 0; i < 6; i ++ ) k.cyl( X.gloss, 0xf1efe8, 0.042, 0.034, 0.1, 14, 7.5 + ( i % 2 ) * 0.1, 0.95 + Math.floor( i / 2 ) * 0.03, - 4.6 - Math.floor( i / 2 ) * 0.11 );
		k.rbox( X.matte, 0xb98a5a, 0.34, 0.2, 0.26, 7.62, 1.0, - 5.0, 0.004, 0.08 ); // a parcel waiting for pickup
		k.box( X.paint, 0xf4f2ea, 0.1, 0.003, 0.08, 7.58, 1.102, - 5.0, 0.08 );
		ctx.clerkPosition = V( 6.25, 0, - 5.3 );
		ctx.interactables.push( { id: 'register', position: V( 4.3, 1, - 5.3 ), radius: 1.05 } );

	}

	// ================================================================ cash machine and copier by the entrance
	{

		const x = 7.45, z = - 1.55;
		k.rbox( X.paint, 0xe2e4e3, 0.78, 1.08, 0.92, x, 0.54, z, 0.02 );
		k.rbox( X.paint, 0xe2e4e3, 0.46, 0.9, 0.92, x + 0.16, 1.5, z, 0.02 );
		k.bx( X.paint, C.navy, 7.055, 7.062, 0.2, 0.92, z - 0.42, z + 0.42 );
		k.box( X.gloss, 0x1a1e24, 0.3, 0.03, 0.8, 7.2, 1.09, z );
		k.rbox( X.matte, 0x23282e, 0.03, 0.36, 0.46, 7.29, 1.33, z + 0.06, 0.01, 0, 0, - 0.22 );
		k.B.add( new THREE.PlaneGeometry( 0.36, 0.27 ).applyMatrix4( M( 0, 0, 0.0165 ) ).applyMatrix4( M( 0, 0, 0, - 0.22, 0, 0 ) ).applyMatrix4( M( 7.29, 1.33, z + 0.06, 0, - Math.PI / 2, 0 ) ), L.screen, null, hdr( 1.15, 1.15, 1.15 ) );
		remapLast( k, L.screen, signInfo( 'sc_atm' ) );
		k.rbox( X.metal, 0x9ba1a5, 0.12, 0.016, 0.16, 7.15, 1.108, z - 0.22, 0.004 );
		for ( let i = 0; i < 12; i ++ ) k.rbox( X.matte, i === 11 ? 0x3f8a6b : 0x3a4047, 0.02, 0.008, 0.028, 7.115 + ( i % 4 ) * 0.025, 1.118, z - 0.255 + Math.floor( i / 4 ) * 0.036, 0.003 );
		k.box( L.small, hdr( 0.1, 0.9, 0.45 ), 0.004, 0.014, 0.1, 7.27, 1.18, z - 0.33 );
		k.rbox( X.gloss, 0x111418, 0.02, 0.04, 0.12, 7.275, 1.2, z - 0.33, 0.006 );
		k.rbox( X.gloss, 0x111418, 0.02, 0.05, 0.2, 7.275, 1.2, z + 0.3, 0.006 );
		k.box( X.paint, C.navy, 0.06, 0.24, 0.8, 7.36, 1.82, z );
		k.sign( L.sign, 'hd_atm', 7.328, 1.82, z, - Math.PI / 2, { w: 0.76, h: 0.235, col: hdr( 1.3, 1.28, 1.2 ) } );
		for ( const o of [ - 0.48, 0.48 ] ) k.rbox( X.paint, 0xd0d3d3, 0.34, 0.75, 0.02, 7.27, 1.4, z + o, 0.008 );
		collide( 7.03, 7.9, z - 0.5, z + 0.5, 2 );
		k.sign( X.print, 'po_atm', 7.868, 1.7, - 2.42, - Math.PI / 2 );
		ctx.interactables.push( { id: 'atm', position: V( 6.55, 1.1, z ), radius: 1.05 } );

		const c = - 3.3;
		k.rbox( X.paint, 0xe8e9e6, 0.68, 0.78, 0.95, 7.5, 0.42, c, 0.02 );
		k.rbox( X.paint, 0x4a5057, 0.66, 0.16, 0.95, 7.5, 0.9, c, 0.02 );
		k.rbox( X.paint, 0xdfe1de, 0.6, 0.11, 0.72, 7.54, 1.06, c - 0.09, 0.02 );
		for ( let i = 0; i < 3; i ++ ) { k.bx( X.matte, 0x9ca09f, 7.155, 7.162, 0.16 + i * 0.2, 0.166 + i * 0.2, c - 0.44, c + 0.44 ); k.rbox( X.matte, 0x6b7074, 0.012, 0.025, 0.18, 7.158, 0.29 + i * 0.2, c, 0.004 ); }
		k.rbox( X.matte, 0x23282e, 0.03, 0.24, 0.34, 7.2, 1.16, c + 0.3, 0.01, 0, 0, - 0.5 );
		k.B.add( new THREE.PlaneGeometry( 0.3, 0.2 ).applyMatrix4( M( 0, 0, 0.0165 ) ).applyMatrix4( M( 0, 0, 0, - 0.5, 0, 0 ) ).applyMatrix4( M( 7.2, 1.16, c + 0.3, 0, - Math.PI / 2, 0 ) ), L.screen, null, hdr( 1.05, 1.05, 1.05 ) );
		remapLast( k, L.screen, signInfo( 'sc_copy' ) );
		k.sign( X.print, 'hd_copy', 7.868, 1.95, c, - Math.PI / 2, { s: 1.35 } );
		collide( 7.1, 7.9, c - 0.5, c + 0.5, 1.2 );
		ctx.interactables.push( { id: 'copier', position: V( 6.6, 1.0, c ), radius: 0.9 } );

	}

	// ================================================================ just inside the door
	{

		k.flat( X.rubber, 0x2b3036, 2.55, 4.45, - 1.55, - 0.2, 0.006 );
		k.flat( X.rubber, 0x3f8583, 2.6, 4.4, - 1.5, - 1.46, 0.007 ); k.flat( X.rubber, 0x3f8583, 2.6, 4.4, - 0.29, - 0.25, 0.007 );
		// baskets
		const bx = 1.72, bz = - 0.72;
		k.rbox( X.metal, 0x5c6268, 0.5, 0.04, 0.38, bx, 0.06, bz, 0.01 );
		for ( let i = 0; i < 9; i ++ ) {

			const y = 0.1 + i * 0.062, t = 0.012;
			for ( const s of [ - 1, 1 ] ) { k.box( X.paint, i === 8 ? C.teal : 0x47918e, 0.47, 0.03, t, bx, y + 0.028, bz + s * 0.165 ); k.box( X.paint, i === 8 ? C.teal : 0x47918e, t, 0.03, 0.34, bx + s * 0.23, y + 0.028, bz ); }

		}

		k.bx( X.paint, 0x2f6e6b, bx - 0.21, bx + 0.21, 0.5, 0.51, bz - 0.14, bz + 0.14 );
		k.tube( X.rubber, 0x2b2f36, [ V( bx - 0.2, 0.66, bz - 0.02 ), V( bx - 0.16, 0.72, bz - 0.02 ), V( bx + 0.16, 0.72, bz - 0.02 ), V( bx + 0.2, 0.66, bz - 0.02 ) ], 0.008, 14, 5 );
		collide( bx - 0.27, bx + 0.27, bz - 0.21, bz + 0.21, 0.8 );
		// caution board for wet floors
		for ( const s of [ - 1, 1 ] ) k.box( X.paint, 0xe2b53a, 0.26, 0.56, 0.012, 5.02, 0.28, - 0.72 + s * 0.08, 0, - s * 0.27 );
		for ( const s of [ - 1, 1 ] ) {

			const sign = new THREE.PlaneGeometry( 0.25, 0.5 );
			k.geo( X.print, 0xffffff, sign, M( 5.02, 0.285, - 0.72 + s * 0.0875, - s * 0.27, s > 0 ? 0 : Math.PI, 0 ) );
			remapLast( k, X.print, signInfo( 'lb_wet' ) );

		}

		collide( 4.88, 5.16, - 0.9, - 0.55, 0.6 );

	}

	for ( const [ key, z ] of [ [ 'po_nikuman', - 10.3 ], [ 'po_coffee', - 9.7 ] ] ) k.sign( X.print, key, 7.868, 1.6, z, - Math.PI / 2 );

	k.build( root );
	for ( const [ name, P ] of Object.entries( batches ) ) { const m = P.build( X.product, 'stock:' + name ); root.add( m ); ctx.stock = ( ctx.stock || 0 ) + P.count; }

}

// ---- small shapes

function remapLast( kit, mat, r ) {

	const list = [ ...kit.B.groups.values() ].find( g => g.mat === mat ).geos, uv = list[ list.length - 1 ].attributes.uv;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, r.u0 + uv.getX( i ) * ( r.u1 - r.u0 ), r.v0 + uv.getY( i ) * ( r.v1 - r.v0 ) );

}

const BUN = [ [ 0.001, 0 ], [ 0.03, 0 ], [ 0.046, 0.008 ], [ 0.05, 0.022 ], [ 0.044, 0.038 ], [ 0.028, 0.05 ], [ 0.01, 0.056 ], [ 0.001, 0.055 ] ];
function bunGeo() {

	const g = new THREE.LatheGeometry( BUN.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ), 20 ), p = g.attributes.position;
	for ( let i = 0; i < p.count; i ++ ) { // pleats gathered at the top

		const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i ), a = Math.atan2( z, x ), k = Math.min( 1, Math.max( 0, ( y - 0.026 ) / 0.024 ) );
		const s = 1 + 0.07 * k * Math.sin( a * 9 + y * 90 );
		p.setX( i, x * s ); p.setZ( i, z * s );

	}

	g.computeVertexNormals();
	return g;

}

const bun = ( k, X, x, y, z, a ) => k.geo( X.matte, 0xf1e9d8, bunGeo(), M( x, y, z, 0, a, 0 ) );

const TIN_R = 0.042, TIN_H = 0.033;
/** printed label round the front of a tin: the upper part of the card on the shelf */
function tinLabel() {

	const s = signInfo( 'pop_cat' ), g = new THREE.CylinderGeometry( TIN_R + 0.0009, TIN_R + 0.0009, TIN_H * 0.66, 10, 1, true, - 0.69, 1.38 ).translate( 0, TIN_H / 2, 0 ), uv = g.attributes.uv;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, s.u0 + ( 0.05 + 0.93 * uv.getX( i ) ) * ( s.u1 - s.u0 ), s.v0 + ( 0.34 + 0.5 * uv.getY( i ) ) * ( s.v1 - s.v0 ) );
	return g;

}

function catTinInto( k, X, x, y, z, ry ) {

	k.cyl( X.metal, 0xc9a94e, TIN_R, TIN_R, TIN_H, 20, x, y + TIN_H / 2, z );
	k.cyl( X.paint, C.teal, TIN_R + 0.0004, TIN_R + 0.0004, TIN_H * 0.66, 20, x, y + TIN_H / 2, z, 0, 0, 0, true );
	k.cyl( X.metal, 0xd8d3c4, TIN_R * 0.9, TIN_R * 0.9, 0.002, 20, x, y + TIN_H - 0.0004, z );
	k.geo( X.print, 0xffffff, tinLabel(), M( x, y, z, 0, ry, 0 ) );

}

/** The tin the cat gets. Loose mesh so it can be picked up; open: the lid is bent back and the food shows. */
export function catTin( X, open = false ) {

	const g = new THREE.Group();
	const add = ( geo, mat, col ) => {

		const c = new THREE.Color( col ), n = geo.attributes.position.count, a = new Float32Array( n * 3 );
		for ( let i = 0; i < n; i ++ ) c.toArray( a, i * 3 );
		geo.setAttribute( 'color', new THREE.BufferAttribute( a, 3 ) );
		g.add( new THREE.Mesh( geo, mat ) );

	};

	add( new THREE.CylinderGeometry( TIN_R, TIN_R, TIN_H, 28 ).translate( 0, TIN_H / 2, 0 ), X.metal, 0xc9a94e );
	add( new THREE.CylinderGeometry( TIN_R + 0.0005, TIN_R + 0.0005, TIN_H * 0.66, 28, 1, true ).translate( 0, TIN_H / 2, 0 ), X.paint, C.teal );
	add( tinLabel(), X.print, 0xffffff );
	if ( open ) {

		add( new THREE.TorusGeometry( TIN_R - 0.0008, 0.0013, 5, 28 ).rotateX( Math.PI / 2 ).translate( 0, TIN_H, 0 ), X.metal, 0xd9bd66 );
		add( new THREE.CylinderGeometry( TIN_R * 0.93, TIN_R * 0.93, 0.001, 24 ).translate( 0, TIN_H + 0.0002, 0 ), X.paint, 0x8a5a44 );
		for ( let i = 0; i < 11; i ++ ) { const a = i * 2.4, d = TIN_R * 0.78 * Math.sqrt( i / 11 ), e = 0.0085 + 0.003 * Math.sin( i * 5.1 ); add( new THREE.IcosahedronGeometry( e, 1 ).scale( 1.25, 0.55, 0.9 ).rotateY( i * 1.7 ).translate( Math.cos( a ) * d, TIN_H + 0.001, Math.sin( a ) * d ), X.paint, [ 0xa06a50, 0x94604a, 0xad7a5c ][ i % 3 ] ); }
		add( new THREE.CylinderGeometry( TIN_R * 0.93, TIN_R * 0.93, 0.0008, 24 ).translate( TIN_R * 0.93, 0, 0 ).rotateZ( 1.95 ).translate( - TIN_R * 0.95, TIN_H, 0 ), X.metal, 0xd8cfae );
		return g;

	}

	add( new THREE.TorusGeometry( 0.01, 0.0016, 5, 14 ).rotateX( Math.PI / 2 ).translate( 0, TIN_H + 0.002, 0.012 ), X.metal, 0xe0dccf );
	const r = signInfo( 'pop_cat' ), q = new THREE.PlaneGeometry( 0.05, 0.034 ).rotateX( - Math.PI / 2 ).translate( 0, TIN_H + 0.0008, 0 ), uv = q.attributes.uv;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, r.u0 + uv.getX( i ) * ( r.u1 - r.u0 ), r.v0 + uv.getY( i ) * ( r.v1 - r.v0 ) );
	add( q, X.print, 0xffffff );
	return g;

}
