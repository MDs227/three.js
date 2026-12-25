// Building helpers: every call adds world-space geometry to a merge-by-material batch.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Batcher, M, rodGeo, tubeGeo, wireGeo, quadGeo } from './world_util.js';
import { SIGNS } from './data/signs.js';

export const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
export const C = {
	navy: 0x21406f, gold: 0xe9c46a, teal: 0x4f9a97, ivory: 0xf6f2e7, ink: 0x2b2f36, red: 0xb8433a,
	white: 0xf1f1ee, light: 0xd9dbda, mid: 0x8d9296, dark: 0x3a3f45, black: 0x16181b, steel: 0xb4b9bd
};

const missing = new Set();
/** size in metres and place in the atlas of a sign */
export function signInfo( key ) {

	const s = SIGNS[ key ];
	if ( s ) return s;
	if ( ! missing.has( key ) ) { missing.add( key ); console.warn( 'sign missing: ' + key ); }
	return { u0: 0, v0: 0, u1: 0.01, v1: 0.01, w: 0.5, h: 0.3 };

}

const _n = new THREE.Vector3();

export class Kit {

	constructor( name, { noReflect = false } = {} ) {

		this.name = name;
		this.B = new Batcher();
		this.noReflect = noReflect;

	}

	geo( mat, col, geo, m = null ) {

		const tile = mat.userData.tile;
		if ( ! tile ) { this.B.add( geo, mat, m, col ); return this; }
		// world-space planar uvs: courses line up from one piece to the next
		const g = geo.index ? geo.toNonIndexed() : geo.clone();
		if ( m ) g.applyMatrix4( m );
		if ( ! g.attributes.normal ) g.computeVertexNormals();
		const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array( p.count * 2 );
		for ( let i = 0; i < p.count; i ++ ) {

			_n.fromBufferAttribute( n, i );
			const ax = Math.abs( _n.x ), ay = Math.abs( _n.y ), az = Math.abs( _n.z );
			const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i );
			if ( ay > ax && ay > az ) { uv[ i * 2 ] = x / tile; uv[ i * 2 + 1 ] = - z / tile; }
			else if ( ax > az ) { uv[ i * 2 ] = - z * Math.sign( _n.x ) / tile; uv[ i * 2 + 1 ] = y / tile; }
			else { uv[ i * 2 ] = x * Math.sign( _n.z ) / tile; uv[ i * 2 + 1 ] = y / tile; }

		}

		g.setAttribute( 'uv', new THREE.BufferAttribute( uv, 2 ) );
		this.B.add( g, mat, null, col );
		return this;

	}

	/** centre and size */
	box( mat, col, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0 ) {

		return this.geo( mat, col, new THREE.BoxGeometry( w, h, d ), M( x, y, z, rx, ry, rz ) );

	}

	/** min / max */
	bx( mat, col, x0, x1, y0, y1, z0, z1 ) {

		return this.geo( mat, col, new THREE.BoxGeometry( x1 - x0, y1 - y0, z1 - z0 ), M( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ) );

	}

	/** box with rounded edges: anything the player gets close to */
	rbox( mat, col, w, h, d, x, y, z, r = 0.012, ry = 0, rx = 0, rz = 0 ) {

		return this.geo( mat, col, new RoundedBoxGeometry( w, h, d, 1, Math.min( r, w / 2.1, h / 2.1, d / 2.1 ) ), M( x, y, z, rx, ry, rz ) );

	}

	cyl( mat, col, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0, open = false ) {

		return this.geo( mat, col, new THREE.CylinderGeometry( rt, rb, h, seg, 1, open ), M( x, y, z, rx, ry, rz ) );

	}

	rod( mat, col, a, b, r, seg = 6, open = true ) { return this.geo( mat, col, rodGeo( a, b, r, seg, open ) ); }
	tube( mat, col, pts, r, segs = 16, radial = 6, closed = false ) { return this.geo( mat, col, tubeGeo( pts, r, segs, radial, closed ) ); }
	wire( mat, col, a, b, sag, r = 0.012, segs = 24 ) { return this.geo( mat, col, wireGeo( a, b, sag, r, segs ) ); }

	/** vertical sheet, faces +Z before ry */
	sheet( mat, col, w, h, x, y, z, ry = 0, rx = 0 ) { return this.geo( mat, col, new THREE.PlaneGeometry( w, h ), M( x, y, z, rx, ry, 0 ) ); }

	/** horizontal sheet facing up (or down) */
	flat( mat, col, x0, x1, z0, z1, y, down = false ) {

		return this.geo( mat, col, new THREE.PlaneGeometry( x1 - x0, z1 - z0 ), M( ( x0 + x1 ) / 2, y, ( z0 + z1 ) / 2, down ? Math.PI / 2 : - Math.PI / 2 ) );

	}

	/** printed panel from the sign atlas; s scales it, w / h stretch it */
	sign( mat, key, x, y, z, ry = 0, { s = 1, w, h, rx = 0, rz = 0, col = 0xffffff } = {} ) {

		const r = signInfo( key );
		this.B.add( quadGeo( w ?? r.w * s, h ?? r.h * s, r ), mat, M( x, y, z, rx, ry, rz ), col );
		return this;

	}

	/** picture panel from any other texture, rect = [ u0, v0, u1, v1 ] */
	pic( mat, rect, w, h, x, y, z, ry = 0, { rx = 0, col = 0xffffff } = {} ) {

		this.B.add( quadGeo( w, h, { u0: rect[ 0 ], v0: rect[ 1 ], u1: rect[ 2 ], v1: rect[ 3 ] } ), mat, M( x, y, z, rx, ry, 0 ), col );
		return this;

	}

	build( root ) {

		const list = this.B.build( root, this.name );
		for ( const m of list ) {

			m.castShadow = m.receiveShadow = false;
			if ( this.noReflect ) m.layers.set( 2 );

		}

		return list;

	}

}
