import { inflate } from './assets.js';

// Reader for heroine.bin (written by tools/heroine/pack.py): 'HRN1', packed size, json size,
// deflate-raw( json + numeric streams ), images. Streams are component-wise, delta coded and byte split.

const VIEW = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array };

const known = new WeakMap();

/** the same bytes are only read once: the clerk is made from the heroine's file, too */
export function unpack( bytes ) {

	if ( ! known.has( bytes ) ) known.set( bytes, read( bytes ) );
	return known.get( bytes );

}

async function read( bytes ) {

	const dv = new DataView( bytes );
	if ( dv.getUint32( 0, false ) !== 0x48524e31 ) throw new Error( 'heroine.bin: unknown format' );
	const nz = dv.getUint32( 4, true ), nj = dv.getUint32( 8, true );
	const raw = new Uint8Array( await inflate( bytes.slice( 12, 12 + nz ) ) );
	const head = JSON.parse( new TextDecoder().decode( raw.subarray( 0, nj ) ) );
	const bin = raw.subarray( nj );

	function array( name ) {

		const m = head.arrays[ name ], n = m.n, c = m.c, N = n * c;
		if ( m.t === 'u8' || m.t === 'i8' ) {

			const out = new Uint8Array( N );
			for ( let k = 0; k < c; k ++ ) for ( let i = 0, p = m.o + k * n, a = 0; i < n; i ++ ) { a = m.d ? a + bin[ p + i ] & 255 : bin[ p + i ]; out[ i * c + k ] = a; }
			return new VIEW[ m.t ]( out.buffer );

		}

		const out = new Uint16Array( N );
		for ( let k = 0; k < c; k ++ ) for ( let i = 0, p = m.o + k * n, a = 0; i < n; i ++ ) {

			let z = bin[ p + i ] | bin[ p + i + N ] << 8;
			if ( m.d ) { z = ( z >>> 1 ) ^ - ( z & 1 ); a = a + z & 65535; } else a = z;
			out[ i * c + k ] = a;

		}

		if ( m.t !== 'q16' ) return new VIEW[ m.t ]( out.buffer );
		const f = new Float32Array( N );
		for ( let i = 0; i < N; i ++ ) f[ i ] = m.lo[ i % c ] + out[ i ] / 65535 * m.s[ i % c ];
		return f;

	}

	const images = {};
	if ( typeof createImageBitmap !== 'undefined' ) await Promise.all( head.images.map( async m => {

		const blob = new Blob( [ new Uint8Array( bytes, 12 + nz + m.o, m.n ) ], { type: 'image/webp' } );
		images[ m.name ] = await createImageBitmap( blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } );

	} ) );
	return { head, array, images, textures: {} };

}
