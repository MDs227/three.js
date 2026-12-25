import * as THREE from 'three';

// Scene → triangle soup for the offline light bake (tools/bake_export.mjs saves it, tools/bake.py reads it).
//
// Everything visible is exported in world space with one reflectance per corner and one radiance per emitting
// triangle. What a material means for the light is taken from the material itself; `userData.bake` overrides it.
// It can sit on a material or on any Object3D (then it applies to the whole branch, factors multiply):
//
//   { skip: true }     leave out                    { skip: false }    keep although transparent (alpha = coverage)
//   { emit: k }        scale of emitted radiance    { albedo: k }      scale of reflectance
//   { color: 0x… }     stands in for color × map, needed for ShaderMaterials (otherwise they are left out)
//
// Defaults: transparent → out, MeshBasicMaterial → emitter with k = 1, others → lit (plus emissive × emissiveMap).
// alphaTest cut-outs (leaves, nets) keep their triangles and store the mean coverage.

const MAGIC = 0x4b424947; // 'GIBK'
const MAX_ALBEDO = 0.88; // whiter paint only means more bounces, not a nicer picture

const SRGB = Float32Array.from( { length: 256 }, ( _, i ) => {

	const c = i / 255;
	return c <= 0.04045 ? c / 12.92 : Math.pow( ( c + 0.055 ) / 1.055, 2.4 );

} );

/** Linear, small, mipmapped CPU copy of a texture. rgb is weighted with the coverage in a. */
class TextureCopy {

	constructor( tex, alphaTest, size ) {

		const src = readImage( tex );
		this.tex = tex;
		this.levels = [];
		if ( ! src ) {

			this.levels.push( { w: 1, h: 1, d: new Float32Array( [ 0.4, 0.4, 0.4, 1 ] ) } );
			return;

		}

		const { data, width: W, height: H, channels: C, scale } = src;
		const srgb = tex.colorSpace === THREE.SRGBColorSpace;
		const f = Math.max( 1, Math.max( W, H ) / size );
		const w = Math.max( 1, Math.round( W / f ) ), h = Math.max( 1, Math.round( H / f ) );
		const d = new Float32Array( w * h * 4 ), n = new Float32Array( w * h );
		for ( let y = 0; y < H; y ++ ) {

			const row = Math.min( h - 1, Math.floor( ( y + 0.5 ) * h / H ) ) * w;
			for ( let x = 0; x < W; x ++ ) {

				const s = ( y * W + x ) * C;
				const o = row + Math.min( w - 1, Math.floor( ( x + 0.5 ) * w / W ) );
				let a = C > 3 ? data[ s + 3 ] * scale : 1;
				if ( alphaTest === null ) a = 1; else if ( alphaTest > 0 ) a = a >= alphaTest ? 1 : 0;
				for ( let k = 0; k < 3; k ++ ) {

					const v = data[ s + ( C > 2 ? k : 0 ) ];
					d[ o * 4 + k ] += a * ( srgb && scale === 1 / 255 ? SRGB[ v ] : srgb ? THREE.MathUtils.clamp( v * scale, 0, 1 ) ** 2.2 : v * scale );

				}

				d[ o * 4 + 3 ] += a;
				n[ o ] ++;

			}

		}

		for ( let i = 0; i < w * h; i ++ ) for ( let k = 0; k < 4; k ++ ) d[ i * 4 + k ] /= Math.max( 1, n[ i ] );
		let l = { w, h, d };
		this.levels.push( l );
		while ( l.w > 1 || l.h > 1 ) this.levels.push( l = halve( l ) );

	}

	/** Mean over a uv triangle → out = [ r, g, b, coverage ] */
	mean( au, av, bu, bv, cu, cv, out ) {

		const L0 = this.levels[ 0 ], tex = this.tex;
		const area = Math.abs( ( bu - au ) * ( cv - av ) - ( cu - au ) * ( bv - av ) ) * 0.5 * L0.w * L0.h;
		const li = Math.min( this.levels.length - 1, Math.max( 0, Math.ceil( 0.5 * Math.log2( Math.max( 1, area ) / 200 ) ) ) );
		const { w, h, d } = this.levels[ li ];
		// centroids of an n × n split: an even, deterministic pattern
		const n = Math.min( 14, Math.max( 2, Math.ceil( Math.sqrt( area / 4 ** li ) ) ) );
		let r = 0, g = 0, b = 0, a = 0, count = 0;
		for ( let i = 0; i < n; i ++ ) for ( let j = 0; j < 2 * ( n - i ) - 1; j ++ ) {

			const c = j & 1 ? 2 / 3 : 1 / 3; // odd ones point down
			const s = ( ( j >> 1 ) + c ) / n, t = ( i + c ) / n;
			const x = wrap( au + ( bu - au ) * s + ( cu - au ) * t, tex.wrapS, w );
			let y = wrap( av + ( bv - av ) * s + ( cv - av ) * t, tex.wrapT, h );
			if ( this.flip ) y = h - 1 - y;
			const o = ( y * w + x ) * 4;
			r += d[ o ]; g += d[ o + 1 ]; b += d[ o + 2 ]; a += d[ o + 3 ];
			count ++;

		}

		const k = a > 1e-4 ? 1 / a : 0;
		out[ 0 ] = r * k; out[ 1 ] = g * k; out[ 2 ] = b * k; out[ 3 ] = a / count;

	}

	// WebGL ignores UNPACK_FLIP_Y for ImageBitmaps, so three does as well
	get flip() {

		return this.tex.flipY && ! ( typeof ImageBitmap !== 'undefined' && this.tex.image instanceof ImageBitmap );

	}

}

function wrap( u, mode, n ) {

	if ( mode === THREE.ClampToEdgeWrapping ) u = Math.min( 1, Math.max( 0, u ) );
	else if ( mode === THREE.MirroredRepeatWrapping ) {

		u = Math.abs( u ) % 2;
		if ( u > 1 ) u = 2 - u;

	} else u -= Math.floor( u );
	return Math.min( n - 1, Math.floor( u * n ) );

}

function halve( { w, h, d } ) {

	const W = Math.max( 1, w >> 1 ), H = Math.max( 1, h >> 1 ), o = new Float32Array( W * H * 4 ), n = new Float32Array( W * H );
	for ( let y = 0; y < h; y ++ ) for ( let x = 0; x < w; x ++ ) {

		const t = Math.min( H - 1, Math.floor( y * H / h ) ) * W + Math.min( W - 1, Math.floor( x * W / w ) );
		for ( let k = 0; k < 4; k ++ ) o[ t * 4 + k ] += d[ ( y * w + x ) * 4 + k ];
		n[ t ] ++;

	}

	for ( let i = 0; i < W * H; i ++ ) for ( let k = 0; k < 4; k ++ ) o[ i * 4 + k ] /= n[ i ];
	return { w: W, h: H, d: o };

}

function readImage( tex ) {

	const im = tex.image;
	if ( ! im || tex.isCompressedTexture ) {

		console.warn( 'bake: texture is not readable, using grey', tex.name );
		return null;

	}

	if ( im.data && im.data.length ) {

		const channels = im.data.length / ( im.width * im.height );
		const data = tex.type === THREE.HalfFloatType ? Float32Array.from( im.data, THREE.DataUtils.fromHalfFloat ) : im.data;
		return { data, width: im.width, height: im.height, channels, scale: tex.type === THREE.UnsignedByteType ? 1 / 255 : 1 };

	}

	const width = im.naturalWidth || im.videoWidth || im.width, height = im.naturalHeight || im.videoHeight || im.height;
	if ( ! width || ! height ) return null;
	const cv = document.createElement( 'canvas' );
	cv.width = width; cv.height = height;
	const c = cv.getContext( '2d', { willReadFrequently: true } );
	c.drawImage( im, 0, 0 );
	return { data: c.getImageData( 0, 0, width, height ).data, width, height, channels: 4, scale: 1 / 255 };

}

/** Growing triangle store */
class Soup {

	constructor() {

		this.n = 0; this.m = 0;
		this.reserve( 1 << 16 );
		this.eIndex = new Uint32Array( 1 << 12 );
		this.eRad = new Float32Array( 3 << 12 );

	}

	reserve( cap ) {

		const grow = ( a, T, k ) => {

			const b = new T( cap * k );
			if ( a ) b.set( a );
			return b;

		};

		this.cap = cap;
		this.pos = grow( this.pos, Float32Array, 9 );
		this.alb = grow( this.alb, Uint8Array, 9 ); // sqrt encoded
		this.cov = grow( this.cov, Uint8Array, 1 );
		this.flag = grow( this.flag, Uint8Array, 1 ); // 1: emits from both sides

	}

	add( p, alb, cov, two, rad ) {

		if ( this.n === this.cap ) this.reserve( this.cap * 2 );
		const i = this.n ++;
		this.pos.set( p, i * 9 );
		for ( let k = 0; k < 9; k ++ ) this.alb[ i * 9 + k ] = Math.round( Math.sqrt( Math.min( MAX_ALBEDO, Math.max( 0, alb[ k ] ) ) ) * 255 );
		this.cov[ i ] = Math.round( Math.min( 1, cov ) * 255 );
		this.flag[ i ] = two ? 1 : 0;
		if ( rad ) {

			if ( this.m === this.eIndex.length ) {

				const a = new Uint32Array( this.m * 2 ), b = new Float32Array( this.m * 6 );
				a.set( this.eIndex ); b.set( this.eRad );
				this.eIndex = a; this.eRad = b;

			}

			this.eIndex[ this.m ] = i;
			this.eRad.set( rad, this.m ++ * 3 );

		}

	}

}

/**
 * @param {THREE.Object3D} root
 * @param {Object} o
 * @param {Array} o.lights extra emitters without geometry:
 *   { type:'point'|'spot'|'area', position, target, color, intensity (cd) | power (W) | radiance (area), angle, blend, size | width, height }
 *   `angle` is the half angle as in THREE.SpotLight, `blend` its penumbra, `size` the radius of the source (softness of the shadow).
 * @param {THREE.ColorRepresentation|number[]} o.ambient radiance of the sky (linear)
 * @param {function} o.emit optional ( { object, material, center, radiance } ) → factor, for scenes whose materials cannot carry userData
 * @param {THREE.Box3} o.focus the playable area; emitter cells grow with the distance from it
 * @returns {Promise<ArrayBuffer>}
 */
export async function exportForBake( root, { lights = [], ambient = [ 0, 0, 0 ], emit = null, focus = null, cell = 0.3, minCellSize = 0.35, minRadiance = 0.008, textureSize = 512 } = {} ) {

	const area = focus || new THREE.Box3( new THREE.Vector3( - 24, 0, - 13 ), new THREE.Vector3( 24, 9, 27.5 ) );
	const soup = new Soup(), stats = new Map(), copies = new Map();
	const copyOf = ( tex, alphaTest ) => {

		const key = tex.uuid + '|' + alphaTest;
		if ( ! copies.has( key ) ) copies.set( key, new TextureCopy( tex, alphaTest, textureSize ) );
		return copies.get( key );

	};

	const white = new THREE.Color( 1, 1, 1 );
	const M = new THREE.Matrix4(), IM = new THREE.Matrix4(), IC = new THREE.Color(), V = new THREE.Vector3(), C = new THREE.Vector3();
	const P = new Float32Array( 9 ), ALB = new Float32Array( 9 ), RAD = new Float32Array( 9 ), mA = [ 1, 1, 1, 1 ], mE = [ 1, 1, 1, 1 ], rad = new Float32Array( 3 );

	const describe = ( mat, bake ) => {

		const lit = !! mat.emissive, basic = mat.isMeshBasicMaterial;
		if ( bake.skip === true || mat.visible === false ) return null;
		if ( mat.transparent && bake.skip !== false ) return null;
		if ( ! lit && ! basic && bake.color === undefined ) return null;
		const color = bake.color !== undefined ? new THREE.Color( bake.color ) : mat.color || white;
		const map = bake.color !== undefined ? null : mat.map || null;
		const alphaTest = mat.transparent ? 0 : mat.alphaTest > 0 ? mat.alphaTest : null;
		const kE = bake.emit ?? ( basic || lit ? 1 : 0 );
		const e = lit ? mat.emissive.clone().multiplyScalar( ( mat.emissiveIntensity ?? 1 ) * kE ) : color.clone().multiplyScalar( kE );
		const eMap = lit ? mat.emissiveMap || null : map;
		return {
			name: mat.name || mat.type, mat, color, map, alphaTest,
			opacity: mat.transparent ? mat.opacity : 1,
			albedo: bake.albedo ?? 1,
			e: Math.max( e.r, e.g, e.b ) > 0 ? e : null, eMap,
			eTinted: ! lit, // vertex and instance colours tint a basic material's radiance but not `emissive`
			vcol: mat.vertexColors,
			flip: mat.side === THREE.BackSide, two: mat.side === THREE.DoubleSide
		};

	};

	/** Everything that does not depend on the instance */
	const prepare = ( geo, d, start, count ) => {

		const index = geo.index, pos = geo.attributes.position, col = d.vcol ? geo.attributes.color : null;
		const T = Math.floor( count / 3 );
		const uvOf = tex => tex ? geo.attributes[ tex.channel ? 'uv' + tex.channel : 'uv' ] : null;
		const g = { T, pos: new Float32Array( T * 9 ), col: col ? new Float32Array( T * 9 ) : null, uv: null, euv: null };
		const uvs = ( tex ) => {

			const a = uvOf( tex );
			if ( ! a ) return null;
			if ( tex.matrixAutoUpdate ) tex.updateMatrix();
			const e = tex.matrix.elements, out = new Float32Array( T * 6 );
			for ( let i = 0; i < T * 3; i ++ ) {

				const k = index ? index.getX( start + i ) : start + i, u = a.getX( k ), v = a.getY( k );
				out[ i * 2 ] = e[ 0 ] * u + e[ 3 ] * v + e[ 6 ];
				out[ i * 2 + 1 ] = e[ 1 ] * u + e[ 4 ] * v + e[ 7 ];

			}

			return out;

		};

		for ( let i = 0; i < T * 3; i ++ ) {

			const k = index ? index.getX( start + i ) : start + i;
			g.pos[ i * 3 ] = pos.getX( k ); g.pos[ i * 3 + 1 ] = pos.getY( k ); g.pos[ i * 3 + 2 ] = pos.getZ( k );
			if ( col ) {

				g.col[ i * 3 ] = col.getX( k ); g.col[ i * 3 + 1 ] = col.getY( k ); g.col[ i * 3 + 2 ] = col.getZ( k );

			}

		}

		g.uv = uvs( d.map );
		g.euv = d.e ? ( d.eMap === d.map ? g.uv : uvs( d.eMap ) ) : null;
		return g;

	};

	const rectKey = r => r ? r.join() : '';
	const means = ( cache, tex, uv, T, alphaTest, rect ) => {

		if ( ! uv ) return null;
		const key = rectKey( rect );
		let m = cache.get( key );
		if ( m ) return m;
		m = new Float32Array( T * 4 );
		const c = copyOf( tex, alphaTest ), out = [ 0, 0, 0, 0 ], [ u0, v0, du, dv ] = rect || [ 0, 0, 1, 1 ];
		for ( let t = 0; t < T; t ++ ) {

			const o = t * 6;
			c.mean( u0 + uv[ o ] * du, v0 + uv[ o + 1 ] * dv, u0 + uv[ o + 2 ] * du, v0 + uv[ o + 3 ] * dv, u0 + uv[ o + 4 ] * du, v0 + uv[ o + 5 ] * dv, out );
			m.set( out, t * 4 );

		}

		cache.set( key, m );
		return m;

	};

	const emitInstance = ( object, d, g, matrix, tint, rect, caches, factor ) => {

		const e = matrix.elements;
		const mirrored = object.matrixWorld.determinant() < 0;
		const swap = mirrored !== d.flip;
		const tm = means( caches.map, d.map, g.uv, g.T, d.alphaTest, rect );
		const em = d.e ? ( d.eMap === d.map ? tm : means( caches.emit, d.eMap, g.euv, g.T, null, rect ) ) : null;
		const st = stats.get( d.name ) || { name: d.name, tris: 0, area: 0, emitTris: 0, emitArea: 0, power: 0 };
		stats.set( d.name, st );
		for ( let t = 0; t < g.T; t ++ ) {

			const o = t * 9;
			for ( let c = 0; c < 3; c ++ ) {

				// keep "visible side = counter-clockwise" in world space
				const s = o + ( swap ? 2 - c : c ) * 3, x = g.pos[ s ], y = g.pos[ s + 1 ], z = g.pos[ s + 2 ];
				P[ c * 3 ] = e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ];
				P[ c * 3 + 1 ] = e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ];
				P[ c * 3 + 2 ] = e[ 2 ] * x + e[ 6 ] * y + e[ 10 ] * z + e[ 14 ];
				for ( let k = 0; k < 3; k ++ ) {

					const v = ( g.col ? g.col[ s + k ] : 1 ) * ( k === 0 ? tint.r : k === 1 ? tint.g : tint.b );
					const base = k === 0 ? d.color.r : k === 1 ? d.color.g : d.color.b;
					ALB[ c * 3 + k ] = base * v * d.albedo;
					if ( d.e ) RAD[ c * 3 + k ] = ( k === 0 ? d.e.r : k === 1 ? d.e.g : d.e.b ) * ( d.eTinted ? v : 1 ) * factor;

				}

			}

			const A = triArea( P );
			if ( ! ( A > 1e-10 ) ) continue;
			for ( let k = 0; k < 4; k ++ ) {

				mA[ k ] = tm ? tm[ t * 4 + k ] : 1;
				mE[ k ] = em ? em[ t * 4 + k ] : 1;

			}

			const cov = mA[ 3 ] * d.opacity;
			if ( cov < 0.02 ) continue;
			st.tris ++; st.area += A;
			if ( ! d.e ) {

				soup.add( P, scaled( ALB, mA ), cov, d.two, null );
				continue;

			}

			let k = 1;
			for ( let i = 0; i < 3; i ++ ) rad[ i ] = ( RAD[ i ] + RAD[ 3 + i ] + RAD[ 6 + i ] ) / 3 * mE[ i ];
			if ( emit ) {

				C.set( ( P[ 0 ] + P[ 3 ] + P[ 6 ] ) / 3, ( P[ 1 ] + P[ 4 ] + P[ 7 ] ) / 3, ( P[ 2 ] + P[ 5 ] + P[ 8 ] ) / 3 );
				k = emit( { object, material: d.mat, center: C, radiance: rad } ) ?? 1;

			}

			if ( em && longest( P ) > minCellSize ) {

				tessellate( d, g, t, swap, rect, k, cov, st );
				continue;

			}

			for ( let i = 0; i < 3; i ++ ) rad[ i ] *= k;
			finish( P, scaled( ALB, mA ), cov, d.two, rad, A, st );

		}

	};

	const finish = ( p, alb, cov, two, r, A, st ) => {

		const on = Math.max( r[ 0 ], r[ 1 ], r[ 2 ] ) > minRadiance;
		soup.add( p, alb, cov, two, on ? r : null );
		if ( on ) {

			st.emitTris ++; st.emitArea += A;
			st.power += A * Math.PI * ( 0.2126 * r[ 0 ] + 0.7152 * r[ 1 ] + 0.0722 * r[ 2 ] );

		}

	};

	// longest-edge bisection of a large textured emitter: cells stay well shaped whatever the aspect of the sign
	const tessellate = ( d, g, t, swap, rect, k, cov, st ) => {

		const [ u0, v0, du, dv ] = rect || [ 0, 0, 1, 1 ];
		const S = 14, a = new Float32Array( 3 * S ); // xyz, emission uv, map uv, radiance, albedo ( 3 + 2 + 2 + 3 + 3 )
		const uvE = g.euv, uvA = g.uv;
		for ( let c = 0; c < 3; c ++ ) {

			const s = swap ? 2 - c : c, o = c * S;
			for ( let i = 0; i < 3; i ++ ) {

				a[ o + i ] = P[ c * 3 + i ]; a[ o + 7 + i ] = RAD[ c * 3 + i ]; a[ o + 10 + i ] = ALB[ c * 3 + i ];

			}

			a[ o + 3 ] = u0 + uvE[ t * 6 + s * 2 ] * du; a[ o + 4 ] = v0 + uvE[ t * 6 + s * 2 + 1 ] * dv;
			if ( uvA ) {

				a[ o + 5 ] = u0 + uvA[ t * 6 + s * 2 ] * du; a[ o + 6 ] = v0 + uvA[ t * 6 + s * 2 + 1 ] * dv;

			}

		}

		C.set( ( P[ 0 ] + P[ 3 ] + P[ 6 ] ) / 3, ( P[ 1 ] + P[ 4 ] + P[ 7 ] ) / 3, ( P[ 2 ] + P[ 5 ] + P[ 8 ] ) / 3 );
		const far = area.distanceToPoint( C );
		const size = cell * Math.max( 1, far / 6 );
		const cE = copyOf( d.eMap, null ), cA = d.map ? copyOf( d.map, d.alphaTest ) : null;
		const p = new Float32Array( 9 ), al = new Float32Array( 9 ), stack = [ a ];
		while ( stack.length ) {

			const q = stack.pop();
			let best = - 1, bl = size * size;
			for ( let i = 0; i < 3; i ++ ) {

				const j = ( i + 1 ) % 3, l = ( q[ i * S ] - q[ j * S ] ) ** 2 + ( q[ i * S + 1 ] - q[ j * S + 1 ] ) ** 2 + ( q[ i * S + 2 ] - q[ j * S + 2 ] ) ** 2;
				if ( l > bl ) {

					bl = l; best = i;

				}

			}

			if ( best >= 0 ) {

				const i = best, j = ( i + 1 ) % 3, A = q.slice(), B = q.slice();
				for ( let n = 0; n < S; n ++ ) A[ j * S + n ] = B[ i * S + n ] = ( q[ i * S + n ] + q[ j * S + n ] ) / 2;
				stack.push( A, B );
				continue;

			}

			cE.mean( q[ 3 ], q[ 4 ], q[ S + 3 ], q[ S + 4 ], q[ 2 * S + 3 ], q[ 2 * S + 4 ], mE );
			let cv = cov;
			mA[ 0 ] = mA[ 1 ] = mA[ 2 ] = 1;
			if ( cA ) {

				cA.mean( q[ 5 ], q[ 6 ], q[ S + 5 ], q[ S + 6 ], q[ 2 * S + 5 ], q[ 2 * S + 6 ], mA );
				cv = mA[ 3 ] * d.opacity;

			}

			for ( let i = 0; i < 3; i ++ ) {

				rad[ i ] = ( q[ 7 + i ] + q[ S + 7 + i ] + q[ 2 * S + 7 + i ] ) / 3 * mE[ i ] * k;
				for ( let c = 0; c < 3; c ++ ) {

					p[ c * 3 + i ] = q[ c * S + i ];
					al[ c * 3 + i ] = q[ c * S + 10 + i ] * mA[ i ];

				}

			}

			if ( cv >= 0.02 ) finish( p, al, cv, d.two, rad, triArea( p ), st );

		}

	};

	const visit = ( object, up ) => {

		if ( object.visible === false ) return;
		const own = object.userData.bake;
		const bake = own ? { skip: own.skip ?? up.skip, emit: ( own.emit ?? 1 ) * up.emit, albedo: ( own.albedo ?? 1 ) * up.albedo } : up;
		if ( bake.skip !== true && object.isMesh && ! object.isSkinnedMesh && object.geometry?.attributes.position ) mesh( object, bake );
		for ( const c of object.children ) visit( c, bake );

	};

	const mesh = ( object, up ) => {

		const geo = object.geometry, multi = Array.isArray( object.material );
		const total = geo.index ? geo.index.count : geo.attributes.position.count;
		const lo = Math.max( 0, geo.drawRange.start ), hi = Math.min( total, lo + geo.drawRange.count );
		const groups = multi ? geo.groups : [ { start: lo, count: hi - lo, materialIndex: 0 } ];
		for ( const gr of groups ) {

			const mat = multi ? object.material[ gr.materialIndex ] : object.material;
			if ( ! mat ) continue;
			const own = mat.userData.bake || {};
			const d = describe( mat, { ...own, skip: own.skip ?? up.skip } );
			if ( ! d ) continue;
			d.albedo *= up.albedo;
			const s = Math.max( lo, gr.start ), n = Math.min( hi, gr.start + gr.count ) - s;
			if ( n < 3 && ! object.isBatchedMesh ) continue;

			if ( object.isBatchedMesh ) {

				const range = {}, parts = new Map();
				for ( let i = 0; i < object.maxInstanceCount; i ++ ) {

					let id;
					try {

						if ( ! object.getVisibleAt( i ) ) continue;
						id = object.getGeometryIdAt( i );

					} catch {

						continue; // deleted instance

					}

					if ( ! parts.has( id ) ) {

						object.getGeometryRangeAt( id, range );
						parts.set( id, { g: prepare( geo, d, range.start, range.count ), map: new Map(), emit: new Map() } );

					}

					const part = parts.get( id );
					object.getMatrixAt( i, IM );
					emitInstance( object, d, part.g, M.multiplyMatrices( object.matrixWorld, IM ), object.getColorAt( i, IC ) || white, null, part, up.emit );

				}

				continue;

			}

			const g = prepare( geo, d, s, n ), caches = { map: new Map(), emit: new Map() };
			if ( object.isInstancedMesh ) {

				const rects = geo.attributes.rect;
				for ( let i = 0; i < object.count; i ++ ) {

					object.getMatrixAt( i, IM );
					if ( object.instanceColor ) object.getColorAt( i, IC ); else IC.copy( white );
					const rect = rects ? [ rects.getX( i ), rects.getY( i ), rects.getZ( i ), rects.getW( i ) ] : null;
					emitInstance( object, d, g, M.multiplyMatrices( object.matrixWorld, IM ), IC, rect, caches, up.emit );

				}

			} else emitInstance( object, d, g, object.matrixWorld, white, null, caches, up.emit );

		}

	};

	root.updateWorldMatrix( true, true );
	visit( root, { skip: undefined, emit: 1, albedo: 1 } );

	// ---- pack
	const vec = v => v.isVector3 ? v.toArray() : [ v[ 0 ], v[ 1 ], v[ 2 ] ];
	const rgb = c => Array.isArray( c ) ? c.slice( 0, 3 ) : new THREE.Color( c ?? 0xffffff ).toArray();
	const head = {
		tris: soup.n, emitters: soup.m,
		ambient: rgb( ambient ),
		lights: lights.map( l => ( { ...l, position: vec( l.position ), target: l.target ? vec( l.target ) : undefined, color: rgb( l.color ) } ) ),
		stats: [ ...stats.values() ].sort( ( a, b ) => b.power - a.power || b.area - a.area ),
		blobs: {}
	};
	const parts = [
		[ 'position', soup.pos.subarray( 0, soup.n * 9 ) ], [ 'emitIndex', soup.eIndex.subarray( 0, soup.m ) ], [ 'emitRadiance', soup.eRad.subarray( 0, soup.m * 3 ) ],
		[ 'albedo', soup.alb.subarray( 0, soup.n * 9 ) ], [ 'coverage', soup.cov.subarray( 0, soup.n ) ], [ 'flag', soup.flag.subarray( 0, soup.n ) ]
	];
	let offset = 0;
	for ( const [ name, a ] of parts ) {

		head.blobs[ name ] = { offset, length: a.length, type: a.constructor.name };
		offset += Math.ceil( a.byteLength / 8 ) * 8;

	}

	let json = JSON.stringify( head );
	const bytes = new TextEncoder().encode( json ), pad = ( 8 - bytes.length % 8 ) % 8;
	json = new Uint8Array( bytes.length + pad ).fill( 32 );
	json.set( bytes );
	const out = new ArrayBuffer( 16 + json.length + offset );
	new Uint32Array( out, 0, 4 ).set( [ MAGIC, 1, json.length, 0 ] );
	new Uint8Array( out, 16 ).set( json );
	for ( const [ name, a ] of parts ) new Uint8Array( out, 16 + json.length + head.blobs[ name ].offset, a.byteLength ).set( new Uint8Array( a.buffer, a.byteOffset, a.byteLength ) );
	return out;

	function scaled( a, m ) {

		for ( let c = 0; c < 3; c ++ ) for ( let k = 0; k < 3; k ++ ) SC[ c * 3 + k ] = a[ c * 3 + k ] * m[ k ];
		return SC;

	}

	function triArea( p ) {

		V.set( p[ 3 ] - p[ 0 ], p[ 4 ] - p[ 1 ], p[ 5 ] - p[ 2 ] );
		return 0.5 * V.cross( W.set( p[ 6 ] - p[ 0 ], p[ 7 ] - p[ 1 ], p[ 8 ] - p[ 2 ] ) ).length();

	}

}

const SC = new Float32Array( 9 ), W = new THREE.Vector3();

function longest( p ) {

	let m = 0;
	for ( let i = 0; i < 3; i ++ ) {

		const j = ( i + 1 ) % 3;
		m = Math.max( m, Math.hypot( p[ i * 3 ] - p[ j * 3 ], p[ i * 3 + 1 ] - p[ j * 3 + 1 ], p[ i * 3 + 2 ] - p[ j * 3 + 2 ] ) );

	}

	return m;

}
