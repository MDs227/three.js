// Shelf stock. Every product is a small mesh whose front is a cut-out from the generated product sheets,
// so a shelf reads as real packaging up close. Thousands of them are merged into a few static meshes.
import * as THREE from 'three';
import { PRODUCTS } from './data/products.js';

const W_BAG = 0.172, W_BOX = 0.108, H_BOTTLE = 0.208, H_CAN = 0.118, W_CUP = 0.098;

const BOX_WIDTH = { toothpaste: 0.058 };

// physical width (m) of the pieces that are not derived from their group
const CHILLED = {
	onigiri_sake: 0.108, onigiri_ume: 0.108, onigiri_tuna: 0.108, onigiri_kombu: 0.108,
	sand_egg: 0.098, sand_ham: 0.098, sand_fruit: 0.098, salad: 0.115,
	bento_karaage: 0.215, bento_sake: 0.215, bento_hamburg: 0.215, soba: 0.205,
	pudding: 0.082, parfait: 0.084, choux: 0.125, rollcake: 0.125
};

const cache = new Map();

/** Collects quads/triangles, then hands back flat arrays. */
class Shape {

	constructor() {

		this.p = []; this.uv = []; this.i = []; this.ao = [];

	}

	v( x, y, z, u, w, ao = 1 ) {

		this.p.push( x, y, z ); this.uv.push( u, w ); this.ao.push( ao );
		return this.ao.length - 1;

	}

	tri( a, b, c ) {

		this.i.push( a, b, c );

	}

	quad( a, b, c, d ) { // counter-clockwise

		this.i.push( a, b, c, a, c, d );

	}

	done( rect, w, h, d ) {

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( this.p, 3 ) );
		const uv = this.uv.slice();
		for ( let k = 0; k < uv.length; k += 2 ) {

			uv[ k ] = rect[ 0 ] + uv[ k ] * rect[ 2 ];
			uv[ k + 1 ] = rect[ 1 ] + uv[ k + 1 ] * rect[ 3 ];

		}

		g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
		g.setIndex( this.i );
		g.computeVertexNormals();
		return { pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv.array, ao: this.ao, idx: this.i, w, h, d };

	}

}

const lerpRow = ( rows, v ) => {

	for ( let k = 1; k < rows.length; k ++ ) if ( v <= rows[ k ][ 0 ] ) {

		const a = rows[ k - 1 ], b = rows[ k ], t = ( v - a[ 0 ] ) / ( b[ 0 ] - a[ 0 ] || 1 );
		return a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t;

	}

	return rows[ rows.length - 1 ][ 1 ];

};

// pillow bag: silhouette pinched like the photo, flat welded seals at both ends. The back has the colour of the bag's edge and a seam
const BAG_EDGE = [ [ 0, 0 ], [ 0.08, 0.012 ], [ 0.17, 0.03 ], [ 0.27, 0.048 ], [ 0.75, 0.05 ], [ 0.85, 0.028 ], [ 0.93, 0.01 ], [ 1, 0 ] ];
function bag( rect, W, H, D, lod = 0, back = ! lod ) {

	const s = new Shape(), nx = lod > 1 ? 2 : 6, ys = lod > 1 ? [ 0, 0.12, 0.5, 0.88, 1 ] : [ 0, 0.055, 0.12, 0.24, 0.42, 0.6, 0.78, 0.885, 0.945, 1 ];
	for ( const side of back ? [ 1, - 1 ] : [ 1 ] ) {

		const base = s.ao.length;
		for ( const v of ys ) for ( let i = 0; i <= nx; i ++ ) {

			const u = i / nx, e = lerpRow( BAG_EDGE, v ), uu = e + ( 1 - 2 * e ) * u;
			const a = Math.max( 0, 1 - Math.pow( Math.abs( u * 2 - 1 ), 2.4 ) );
			const vv = Math.min( 1, Math.max( 0, ( v - 0.055 ) / 0.89 ) );
			const b = Math.max( 0, 1 - Math.pow( Math.abs( vv * 2 - 1 ), 2.8 ) );
			const sag = 1 + 0.22 * ( 0.5 - v ); // contents settle at the bottom
			const wr = 0.0016 * Math.sin( u * 17 + v * 5 ) * ( 1 - b );
			const seam = side < 0 && i * 2 === nx, t = D / 2 * Math.pow( a, 0.55 ) * Math.pow( b, 0.55 ) * sag + wr + ( seam ? 0.003 : 0 );
			const ao = 0.72 + 0.28 * Math.min( 1, v * 3 );
			s.v( ( uu - 0.5 ) * W, v * H, side * t, side > 0 ? uu : e + 0.045 - 0.02 * Math.abs( u * 2 - 1 ), v, side > 0 ? ao : ao * ( seam ? 0.95 : 0.8 ) );

		}

		for ( let j = 0; j < ys.length - 1; j ++ ) for ( let i = 0; i < nx; i ++ ) {

			const a = base + j * ( nx + 1 ) + i, b = a + 1, c = b + nx + 1, d = a + nx + 1;
			if ( side > 0 ) s.quad( a, b, c, d ); else s.quad( b, a, d, c );

		}

	}

	return s.done( rect, W, H, D );

}

// carton: the lid repeats the name from the front ( name = where it is, from the top of the photo, whose top 4.5 % show the lid )
function box( rect, W, H, D, lod = 0, back = ! lod, name = [ 0.175, 0.445 ] ) {

	const s = new Shape(), t = 0.045, x = W / 2, z = D / 2, a = 0.015, b = 0.035;
	const f = ( pts, ao ) => s.quad( ...pts.map( ( p, k ) => s.v( p[ 0 ], p[ 1 ], p[ 2 ], p[ 3 ], p[ 4 ], ao[ k ] ) ) );
	f( [ [ - x, 0, z, 0, 0 ], [ x, 0, z, 1, 0 ], [ x, H, z, 1, 1 - t ], [ - x, H, z, 0, 1 - t ] ], [ 0.75, 0.75, 1, 1 ] );
	if ( back ) f( [ [ x, 0, - z, 0, 0 ], [ - x, 0, - z, 1, 0 ], [ - x, H, - z, 1, 1 - t ], [ x, H, - z, 0, 1 - t ] ], [ 0.5, 0.5, 0.6, 0.6 ] );
	if ( lod < 2 ) f( [ [ x, 0, z, 1 - a, 0 ], [ x, 0, - z, 1 - b, 0 ], [ x, H, - z, 1 - b, 1 - t ], [ x, H, z, 1 - a, 1 - t ] ], [ 0.65, 0.5, 0.65, 0.85 ] );
	if ( lod < 2 ) f( [ [ - x, 0, - z, b, 0 ], [ - x, 0, z, a, 0 ], [ - x, H, z, a, 1 - t ], [ - x, H, - z, b, 1 - t ] ], [ 0.5, 0.65, 0.85, 0.65 ] );
	f( [ [ - x, H, z, 0.03, 1 - name[ 1 ] ], [ x, H, z, 0.97, 1 - name[ 1 ] ], [ x, H, - z, 0.97, 1 - name[ 0 ] ], [ - x, H, - z, 0.03, 1 - name[ 0 ] ] ], [ 1, 1, 0.8, 0.8 ] );
	return s.done( rect, W, H, D );

}

// turned bodies: the photo is projected from the front, and once more from behind
function lathe( rect, prof, W, H, seg, lod = 0, back = ! lod ) {

	const s = new Shape(), D = W;
	if ( lod ) seg = lod > 1 ? 4 : 7;
	if ( lod ) prof = prof.filter( ( p, i ) => lod > 1 ? i % 2 || i === prof.length - 1 : ! p[ 2 ] );
	for ( const side of back ? [ 1, - 1 ] : [ 1 ] ) {

		const base = s.ao.length, n = back ? Math.max( 3, seg - ( side > 0 ? 1 : 2 ) ) : seg, arc = Math.PI * ( back ? 1 : 1.1 );
		for ( const [ r, y ] of prof ) for ( let k = 0; k <= n; k ++ ) {

			const a = ( k / n - 0.5 ) * arc, x = Math.sin( a ) * r, z = Math.cos( a ) * r;
			s.v( side * x * W, y * H, side * z * D, 0.5 + x * 0.985, y, ( side > 0 && z >= - 0.001 ? 1 : 0.75 ) * ( 0.75 + 0.25 * Math.min( 1, y * 4 ) ) );

		}

		for ( let j = 0; j < prof.length - 1; j ++ ) for ( let k = 0; k < n; k ++ ) {

			const a = base + j * ( n + 1 ) + k, b = a + 1, c = b + n + 1, d = a + n + 1;
			s.quad( a, b, c, d );

		}

	}

	return s.done( rect, W, H, D );

}

// [ radius, height ]; a third entry marks rings that nobody misses on a shelf
const P_BOTTLE = [ [ 0.02, 0.002, 1 ], [ 0.4, 0.004 ], [ 0.485, 0.03 ], [ 0.495, 0.1, 1 ], [ 0.49, 0.68 ], [ 0.46, 0.755 ], [ 0.36, 0.815 ], [ 0.265, 0.85 ], [ 0.235, 0.885 ], [ 0.23, 0.92, 1 ], [ 0.19, 0.925 ], [ 0.18, 0.99 ], [ 0.02, 0.998 ] ];
const P_CAN = [ [ 0.02, 0.004, 1 ], [ 0.4, 0.006 ], [ 0.485, 0.05 ], [ 0.49, 0.93 ], [ 0.42, 0.985 ], [ 0.02, 0.975 ] ];
const P_CUP = [ [ 0.02, 0.03, 1 ], [ 0.33, 0.03 ], [ 0.36, 0.06 ], [ 0.462, 0.905 ], [ 0.48, 0.925 ], [ 0.47, 0.945 ] ];

function lid( rect, R, lod = 0 ) {

	const s = new Shape(), n = lod > 1 ? 6 : lod ? 10 : 14, c = s.v( 0, 0.0015, 0, 0.5, 0.5 );
	const ring = [];
	for ( let k = 0; k <= n; k ++ ) {

		const a = k / n * Math.PI * 2;
		ring.push( s.v( Math.sin( a ) * R, 0.0012, Math.cos( a ) * R, 0.5 + Math.sin( a ) * 0.488, 0.5 - Math.cos( a ) * 0.488 ) );

	}

	for ( let k = 0; k < n; k ++ ) s.tri( c, ring[ k ], ring[ k + 1 ] );
	return s.done( rect, R * 2, 0.002, R * 2 );

}

// extruded outline with a small bevel: rice balls, sandwiches. `edge` shades the narrow side: seaweed is nearly black there
function slab( rect, outline, W, H, D, lod = 0, edge = 1 ) {

	const s = new Shape(), n = outline.length, cx = 0.5, cy = 0.42, k = 0.93;
	const P = ( [ u, v ], z, inset, ao, flip ) => {

		const uu = cx + ( u - cx ) * inset, vv = cy + ( v - cy ) * inset;
		return s.v( ( uu - 0.5 ) * W, vv * H, z, flip ? 1 - uu : uu, vv, ao );

	};

	const ringF = outline.map( p => P( p, D / 2, k, 1 ) ), ringM = outline.map( p => P( p, D / 2 - 0.004, 1, 0.92 ) );
	const ringS = edge < 1 && lod < 2 ? outline.map( p => P( p, D / 2 - 0.004, 1, 0.92 * edge ) ) : ringM;
	const ringN = outline.map( p => P( p, - D / 2 + 0.004, 1, 0.6 * edge ) ), ringB = outline.map( p => P( p, - D / 2, k, 0.7, true ) );
	const cf = s.v( 0, cy * H, D / 2, cx, cy ), cb = s.v( 0, cy * H, - D / 2, cx, cy, 0.7 );
	for ( let i = 0; i < n; i ++ ) {

		const j = ( i + 1 ) % n;
		s.tri( cf, ringF[ i ], ringF[ j ] );
		s.quad( ringF[ i ], ringM[ i ], ringM[ j ], ringF[ j ] );
		if ( lod < 2 ) s.quad( ringS[ i ], ringN[ i ], ringN[ j ], ringS[ j ] );
		if ( lod ) continue;
		s.tri( cb, ringB[ j ], ringB[ i ] );
		s.quad( ringN[ i ], ringB[ i ], ringB[ j ], ringN[ j ] );

	}

	return s.done( rect, W, H, D );

}

const O_ONIGIRI = [ [ 0.12, 0.012 ], [ 0.88, 0.012 ], [ 0.965, 0.075 ], [ 0.545, 0.955 ], [ 0.5, 0.99 ], [ 0.455, 0.955 ], [ 0.035, 0.075 ] ];
const O_SAND = [ [ 0.62, 0.01 ], [ 0.72, 0.012 ], [ 0.985, 0.235 ], [ 0.83, 0.93 ], [ 0.75, 0.985 ], [ 0.33, 0.985 ], [ 0.27, 0.93 ], [ 0.012, 0.09 ] ];

// tray with the photo (taken from above) on top; it lies slightly tilted towards the customer
function tray( rect, W, L, H ) {

	const s = new Shape(), x = W / 2, z = L / 2, b = 0.86, m = 0.02;
	const top = [ s.v( - x, H, z, m, m ), s.v( x, H, z, 1 - m, m ), s.v( x, H, - z, 1 - m, 1 - m ), s.v( - x, H, - z, m, 1 - m ) ];
	s.quad( ...top );
	const side = ( a, c ) => {

		const q = [ s.v( a[ 0 ] * b, 0, a[ 1 ] * b, 0.04, 0.05, 0.5 ), s.v( c[ 0 ] * b, 0, c[ 1 ] * b, 0.05, 0.05, 0.5 ), s.v( c[ 0 ], H, c[ 1 ], 0.05, 0.06, 0.9 ), s.v( a[ 0 ], H, a[ 1 ], 0.04, 0.06, 0.9 ) ];
		s.quad( ...q );

	};

	side( [ - x, z ], [ x, z ] ); side( [ x, z ], [ x, - z ] ); side( [ x, - z ], [ - x, - z ] ); side( [ - x, - z ], [ - x, z ] );
	return s.done( rect, W, H, L );

}

// clear cup photographed from ~17° above: project the photo back along that view
function dessertCup( rect, W, Hpic, elev, lod = 0 ) {

	const s = new Shape(), seg = lod > 1 ? 6 : lod ? 9 : 16, arc = lod ? Math.PI * 1.15 : Math.PI * 2, ce = Math.cos( elev ), se = Math.sin( elev ), R = W / 2;
	const H = ( Hpic - 2 * R * se * 0.86 ) / ce; // body height that fills the picture
	const prof = [ [ 0.02, 0 ], [ 0.76, 0 ], [ 0.8, 0.03 ], [ 0.93, 0.86 ], [ 1, 0.88 ], [ 1, 0.97 ], [ 0.9, 1 ], [ 0, 1 ] ];
	const vMin = - R * 0.78 * se, vMax = H * ce + R * se;
	for ( const [ r, y ] of prof ) for ( let k = 0; k <= seg; k ++ ) {

		const a = ( k / seg - 0.5 ) * arc, x = Math.sin( a ) * r * R, z = Math.cos( a ) * r * R;
		const zz = y > 0.9 ? z : Math.abs( z );
		s.v( x, y * H, z, 0.5 + x / W * 0.97, 0.015 + 0.97 * ( y * H * ce - zz * se - vMin ) / ( vMax - vMin ), z > 0 ? 1 : 0.7 );

	}

	for ( let j = 0; j < prof.length - 1; j ++ ) for ( let k = 0; k < seg; k ++ ) {

		const a = j * ( seg + 1 ) + k, b = a + 1;
		s.quad( a, b, b + seg + 1, a + seg + 1 );

	}

	return s.done( rect, W, H, W );

}

/**
 * Geometry template: front faces +Z, origin at the bottom centre. lod 0 = loose item, 1 = front of a shelf, 2 = behind it.
 * Goods on a shelf have no back; `back` gives them one where the camera can look over the shelf.
 */
export function productShape( name, lod = 0, back = ! lod ) {

	const id = name + lod + ( back ? 'b' : '' );
	if ( cache.has( id ) ) return cache.get( id );
	const r = PRODUCTS[ name ];
	if ( ! r ) throw new Error( 'unknown product ' + name );
	const grp = r[ 4 ], asp = r[ 3 ] / r[ 2 ]; // height / width of the picture
	let g;
	if ( grp === 'bags' ) g = bag( r, W_BAG, W_BAG * asp, 0.062, lod, back );
	else if ( grp === 'boxes' ) { const W = BOX_WIDTH[ name ] || W_BOX; g = box( r, W, W * asp * 0.955, 0.042, lod, back, name === 'medicine' ? [ 0.14, 0.52 ] : undefined ); }
	else if ( grp === 'cups' ) g = lathe( r, P_CUP, W_CUP, W_CUP * asp, 14, lod, back );
	else if ( grp === 'lids' ) g = lid( r, W_CUP * 0.472, lod );
	else if ( grp === 'drinks' ) g = lathe( r, P_BOTTLE, H_BOTTLE / asp, H_BOTTLE, 12, lod, back );
	else if ( grp === 'cans' ) g = lathe( r, P_CAN, H_CAN / asp, H_CAN, 12, lod, back );
	else {

		const W = CHILLED[ name ];
		if ( name.startsWith( 'onigiri' ) ) g = slab( r, O_ONIGIRI, W, W * asp, 0.036, lod, 0.2 );
		else if ( name.startsWith( 'sand' ) ) g = slab( r, O_SAND, W, W * asp, 0.056, lod );
		else if ( name === 'salad' || name === 'pudding' || name === 'parfait' ) g = dessertCup( r, W, W * asp, 0.3, lod );
		else if ( name === 'choux' ) g = bag( r, W, W * asp, 0.05, lod );
		else g = tray( r, W, W * asp, name === 'rollcake' ? 0.05 : 0.042 );

	}

	cache.set( id, g );
	return g;

}

const _v = new THREE.Vector3(), _n = new THREE.Matrix3();

export class ProductBatch {

	constructor() {

		this.items = []; this.nv = 0; this.ni = 0;

	}

	/** shade: 0..1 multiplies the vertex colour (rows further back on a shelf are darker). */
	add( name, matrix, shade = 1, lod = 0, back = ! lod ) {

		const g = productShape( name, lod, back );
		this.items.push( [ g, matrix, shade ] );
		this.nv += g.ao.length; this.ni += g.idx.length;
		return g;

	}

	/** cup noodles come with their printed lid */
	cup( kind, matrix, shade = 1, lod = 0, back = ! lod ) {

		const g = this.add( 'cup_' + kind, matrix, shade, lod, back );
		this.add( 'lid_' + kind, matrix.clone().multiply( new THREE.Matrix4().makeTranslation( 0, g.h * 0.948, 0 ) ), shade, lod );
		return g;

	}

	build( material, name = 'products' ) {

		const P = new Float32Array( this.nv * 3 ), N = new Float32Array( this.nv * 3 ), U = new Float32Array( this.nv * 2 ), C = new Uint8Array( this.nv * 4 );
		const I = this.nv > 65535 ? new Uint32Array( this.ni ) : new Uint16Array( this.ni );
		let v = 0, o = 0;
		for ( const [ g, m, shade ] of this.items ) {

			_n.getNormalMatrix( m );
			const n = g.ao.length;
			for ( let k = 0; k < n; k ++ ) {

				_v.fromArray( g.pos, k * 3 ).applyMatrix4( m ).toArray( P, ( v + k ) * 3 );
				_v.fromArray( g.nor, k * 3 ).applyMatrix3( _n ).normalize().toArray( N, ( v + k ) * 3 );
				C[ ( v + k ) * 4 ] = C[ ( v + k ) * 4 + 1 ] = C[ ( v + k ) * 4 + 2 ] = Math.round( 255 * g.ao[ k ] * shade );
				C[ ( v + k ) * 4 + 3 ] = 255;

			}

			U.set( g.uv, v * 2 );
			for ( let k = 0; k < g.idx.length; k ++ ) I[ o + k ] = g.idx[ k ] + v;
			v += n; o += g.idx.length;

		}

		const geo = new THREE.BufferGeometry();
		geo.setAttribute( 'position', new THREE.BufferAttribute( P, 3 ) );
		geo.setAttribute( 'normal', new THREE.BufferAttribute( N, 3 ) );
		geo.setAttribute( 'uv', new THREE.BufferAttribute( U, 2 ) );
		geo.setAttribute( 'color', new THREE.BufferAttribute( C, 4, true ) );
		geo.setIndex( new THREE.BufferAttribute( I, 1 ) );
		geo.computeBoundingSphere();
		const mesh = new THREE.Mesh( geo, material );
		mesh.name = name;
		mesh.matrixAutoUpdate = false;
		this.count = this.items.length;
		this.items.length = 0;
		return mesh;

	}

}

/** A single loose item (in her hand, on the counter). */
export function productMesh( name, material ) {

	const b = new ProductBatch();
	const m = new THREE.Matrix4();
	if ( name.startsWith( 'cup_' ) ) b.cup( name.slice( 4 ), m ); else b.add( name, m );
	const mesh = b.build( material, 'item:' + name );
	mesh.matrixAutoUpdate = true;
	return mesh;

}
