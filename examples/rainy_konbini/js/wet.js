// Water on the ground. One planar mirror at street level serves road, pavements and the shop floor.
// How far a reflection smears depends on how rough the wet surface is and on how far away the mirrored thing stands,
// so a shoe meets its reflection sharply while the sign above it runs down the asphalt in a long streak.
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const FLIP = new THREE.Matrix4().makeScale( 1, - 1, 1 );
export const RIPPLES = 10, SHADOWS = 4;

export class Mirror {

	constructor( { scale = 0.5, maxHeight = 720 } = {} ) {

		this.scale = scale; this.maxHeight = maxHeight;
		this.target = new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter } );
		this.target.depthTexture = new THREE.DepthTexture( 4, 4, THREE.UnsignedIntType );
		this.camera = new THREE.PerspectiveCamera();
		this.camera.matrixAutoUpdate = false;
		this.boost = []; // [ material, factor ]: lamps are far brighter than the picture can show, their streaks are not
		this.before = null; this.after = null;

	}

	setSize( w, h ) {

		const s = Math.min( this.scale, this.maxHeight / h );
		this.target.setSize( Math.max( 4, Math.round( w * s ) ), Math.max( 4, Math.round( h * s ) ) );

	}

	render( renderer, scene, camera ) {

		const c = this.camera;
		camera.updateMatrixWorld();
		c.matrixWorld.copy( FLIP ).multiply( camera.matrixWorld ).multiply( FLIP );
		c.matrixWorldInverse.copy( c.matrixWorld ).invert();
		c.matrixWorld.decompose( c.position, c.quaternion, c.scale );
		c.matrix.copy( c.matrixWorld );
		c.projectionMatrix.copy( camera.projectionMatrix );
		c.projectionMatrixInverse.copy( camera.projectionMatrixInverse );
		c.near = camera.near; c.far = camera.far; c.fov = camera.fov; c.aspect = camera.aspect;
		c.layers.set( 0 ); c.layers.enable( 1 );
		c.matrixWorldAutoUpdate = false;
		for ( const [ m, k ] of this.boost ) m.color.multiplyScalar( k );
		this.before?.();
		const old = renderer.getRenderTarget(), tone = renderer.toneMapping, shadow = renderer.shadowMap.autoUpdate;
		renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.autoUpdate = false;
		renderer.setRenderTarget( this.target );
		renderer.clear();
		renderer.render( scene, c );
		renderer.setRenderTarget( old );
		renderer.toneMapping = tone; renderer.shadowMap.autoUpdate = shadow;
		this.after?.();
		for ( const [ m, k ] of this.boost ) m.color.multiplyScalar( 1 / k );

	}

}

// WET_Q 0 low, 1 medium, 2 high; WET_TAPS: how many looks into the mirror to each side of the middle one
const chunk = /* glsl */`
	uniform sampler2D tMirror, tMirrorDepth, tNoise;
	uniform mat4 uVP;
	uniform vec4 uMirrorInfo;	// width, height, near, far of the mirror picture
	uniform float uFocal, uRainTime, uRainLevel;
	uniform vec4 uRipple[ ${ RIPPLES } ];	// x, z, age, strength
	uniform vec4 uShade[ ${ SHADOWS } ];	// x, z, radius, strength

	float wetHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }

	// rings of falling drops: one per cell and beat
	vec2 rain1( vec2 p, float t, float s ) {

		vec2 g = floor( p ), f = p - g - 0.5;
		float h = wetHash( g + s ), a = t + h * 7.0, k = fract( a );
		vec2 c = ( vec2( wetHash( g + floor( a ) + s * 3.1 ), wetHash( g - floor( a ) * 1.7 + s ) ) - 0.5 ) * 0.5, d = f - c;
		float r = length( d ), e = r - k * 0.42;
		return d / max( r, 1e-3 ) * sin( e * 46.0 ) * exp( - abs( e ) * 26.0 ) * ( 1.0 - k ) * ( 1.0 - k ) * step( h, uRainLevel );

	}

	/** cell: size of a pixel on the ground in metres. Rings finer than that would only be noise: first they grow, then they
	    fade, and what is no longer seen as a ring comes back as roughness ( lost ) */
	vec2 ripples( vec2 p, float cell, out float lost ) {

		float t = uRainTime, o = smoothstep( 0.006, 0.013, cell ), k = smoothstep( 0.042, 0.016, cell );
		vec2 n = vec2( 0.0 );
		lost = 1.0 - k;
		if ( k > 0.0 ) {

			n += rain1( p * 3.1 + 9.1, t * 1.05, 9.0 );
			#if WET_Q > 0
				if ( o < 1.0 ) n += rain1( p * 5.0, t * 1.3, 1.0 ) * ( 1.0 - o );
			#endif
			#if WET_Q > 1
				if ( o < 1.0 ) n += rain1( p * 7.3 + 3.7, t * 1.55, 5.0 ) * ( 1.0 - o );
				if ( o > 0.0 ) n += rain1( p * 2.5 + 4.3, t * 0.95, 3.0 ) * o;
			#endif
			n *= k;

		}

		for ( int i = 0; i < ${ RIPPLES }; i ++ ) {

			vec4 q = uRipple[ i ];
			if ( q.w <= 0.0 ) continue;
			vec2 d = p - q.xy;
			float r = length( d ), e = r - q.z * 0.9;
			n += d / max( r, 1e-3 ) * sin( e * 30.0 ) * exp( - abs( e ) * 9.0 ) * q.w;

		}

		return n;

	}

	float mirrorDepth( vec2 uv ) {

		float z = textureLod( tMirrorDepth, uv, 0.0 ).x * 2.0 - 1.0;
		return 2.0 * uMirrorInfo.z * uMirrorInfo.w / ( uMirrorInfo.w + uMirrorInfo.z - z * ( uMirrorInfo.w - uMirrorInfo.z ) );

	}

	/** how much of the way to the mirrored thing lies behind the ground, 0..1; four points, so that outlines do not show the mirror's pixels */
	float mirrorFar( vec2 uv, float dist ) {

		#if WET_Q == 0
			return clamp( 1.0 - dist / mirrorDepth( clamp( uv, 0.002, 0.998 ) ), 0.0, 1.0 );
		#endif
		vec2 o = 0.8 / uMirrorInfo.xy;
		#if WET_Q == 1
			vec2 e = vec2( mirrorDepth( clamp( uv + o, 0.002, 0.998 ) ), mirrorDepth( clamp( uv - o, 0.002, 0.998 ) ) );
			return dot( clamp( 1.0 - dist / e, 0.0, 1.0 ), vec2( 0.5 ) );
		#endif
		vec4 d = vec4( mirrorDepth( clamp( uv + o, 0.002, 0.998 ) ), mirrorDepth( clamp( uv - o, 0.002, 0.998 ) ), mirrorDepth( clamp( uv + vec2( o.x, - o.y ), 0.002, 0.998 ) ), mirrorDepth( clamp( uv + vec2( - o.x, o.y ), 0.002, 0.998 ) ) );
		return dot( clamp( 1.0 - dist / d, 0.0, 1.0 ), vec4( 0.25 ) );

	}

	/** two random numbers -1..1 per stone. Stones are at least 9 mm; far away they are drawn as large as the eye can still tell apart */
	vec2 stones( vec2 p, float cell ) {

		float o = log2( max( cell, 0.009 ) / 0.009 ), i = floor( o ), f = o - i, s = 1.0 / ( 256.0 * 0.009 * exp2( i ) );
		vec2 a = textureLod( tNoise, p * s, 0.0 ).ba - 0.5, b = textureLod( tNoise, p * s * 0.5 + 0.31 * mod( i, 3.0 ), 0.0 ).ba - 0.5;
		return mix( a, b, f ) * 2.0 / sqrt( f * f + ( 1.0 - f ) * ( 1.0 - f ) );

	}

	/** sigma: roughness of the wet surface as slope, wobble: slope of the surface at this point, grain: -1..1 per stone */
	vec3 mirrorColor( vec3 P, float dist, float sigma, vec2 wobble, vec2 grain ) {

		vec3 ray = P - cameraPosition;
		vec4 q = uVP * vec4( P - vec3( 0.0, 2.0 * P.y, 0.0 ), 1.0 );
		vec2 uv = vec2( q.x, - q.y ) / q.w * 0.5 + 0.5;
		if ( P.y > 0.01 ) {	// pavements lie above the mirror: look the point up again at the distance just found

			float k = mirrorDepth( clamp( uv, 0.002, 0.998 ) ) / dist;
			q = uVP * vec4( cameraPosition + ray * max( k, 1.0 ) - vec3( 0.0, 2.0 * P.y, 0.0 ), 1.0 );
			uv = vec2( q.x, - q.y ) / q.w * 0.5 + 0.5;

		}

		float far = mirrorFar( uv, dist );
		uv += wobble * vec2( 0.35, 1.0 ) * far * uFocal * 2.0;
		float spread = 2.0 * sigma * ( 0.03 + far ) * uFocal;	// height of the smear on screen
		// every stone picks its own place in the smear, the film around it blurs a little
		uv += grain * vec2( 0.07, 0.62 ) * spread;
		float r = spread * 0.62, lod = max( 0.0, log2( r * uMirrorInfo.y / ( 1.5 * float( WET_TAPS ) ) ) );
		vec3 c = vec3( 0.0 );
		float w = 0.0;
		for ( int i = - WET_TAPS; i <= WET_TAPS; i ++ ) {

			float o = float( i ) / float( WET_TAPS ), g = exp( - 2.4 * o * o );
			vec2 s = uv + vec2( 0.0, o * r );
			c += textureLod( tMirror, clamp( s, 0.001, 0.999 ), lod ).rgb * g; w += g;

		}

		return c / w;

	}
`;

const KINDS = {
	// dark: how much darker water makes it, sigma: smear, film: share of the surface that is under a closed film, puddle: do puddles form
	asphalt: { dark: 0.42, sigma: 0.13, film: 0.8, puddle: 1, grain: 1 },
	pave: { dark: 0.55, sigma: 0.09, film: 0.6, puddle: 0.55, grain: 0.45 },
	paint: { dark: 0.86, sigma: 0.1, film: 0.7, puddle: 1, grain: 0.8 },
	floor: { dark: 1, sigma: 0.02, film: 0.62, puddle: 0, grain: 0 }
};

export class Wet {

	constructor( { T, mirror, quality = 'high' } ) {

		this.mirror = mirror; this.quality = quality; this.materials = [];
		this.uniforms = {
			tMirror: { value: mirror.target.texture }, tMirrorDepth: { value: mirror.target.depthTexture }, tNoise: { value: T.noise },
			uVP: { value: new THREE.Matrix4() }, uMirrorInfo: { value: new THREE.Vector4( 1, 1, 0.1, 100 ) }, uFocal: { value: 1 },
			uRainTime: { value: 0 }, uRainLevel: { value: 1 }, uMirrorGain: { value: 1 },
			uRipple: { value: Array.from( { length: RIPPLES }, () => new THREE.Vector4() ) },
			uShade: { value: Array.from( { length: SHADOWS }, () => new THREE.Vector4( 0, 0, 1, 0 ) ) }
		};
		this.next = 0;

	}

	/** is there standing water at this place? 0..1, the same sum as in the shader */
	puddle( x, z ) {

		if ( Math.abs( x ) < 8.4 && z < 1.4 || z > 8.85 && z < 11.9 || z > 22.05 ) return 0;
		const g = ( c, k ) => Math.exp( - Math.pow( ( z - c ) * k, 2 ) );
		const low = 0.20 * ( g( 14.1, 1.7 ) + g( 15.8, 1.7 ) + g( 18.4, 1.7 ) + g( 20, 1.7 ) ) + 0.24 * ( g( 12.35, 2.6 ) + g( 21.65, 2.6 ) + g( 8.3, 1.8 ) ) + ( Math.abs( x + 4 ) < 15 ? 0.10 * g( 5.9, 0.55 ) : 0 );
		const level = this._noise( x * 0.045, z * 0.045, 0 ) * 0.72 + this._noise( x * 0.31 + 0.4, z * 0.31 + 0.4, 1 ) * 0.28 + low;
		return Math.min( 1, Math.max( 0, ( level - 0.645 ) / 0.07 ) );

	}

	_noise( u, v, c ) {

		const { data, width: N } = this.uniforms.tNoise.value.image;
		const x = ( ( u % 1 ) + 1 ) % 1 * N - 0.5, y = ( ( v % 1 ) + 1 ) % 1 * N - 0.5, i = Math.floor( x ), j = Math.floor( y ), a = x - i, b = y - j;
		const g = ( p, q ) => data[ ( ( ( q + N ) % N ) * N + ( p + N ) % N ) * 4 + c ] / 255;
		return ( g( i, j ) * ( 1 - a ) + g( i + 1, j ) * a ) * ( 1 - b ) + ( g( i, j + 1 ) * ( 1 - a ) + g( i + 1, j + 1 ) * a ) * b;

	}

	/** x, z in metres; strength about 0.05 (cat paw) to 0.35 (stamping into a puddle) */
	addRipple( x, z, strength = 0.15 ) {

		this.uniforms.uRipple.value[ this.next ].set( x, z, 0, strength );
		this.next = ( this.next + 1 ) % RIPPLES;

	}

	/** soft contact shadow of something that moves */
	setShade( i, x, z, radius, strength ) { this.uniforms.uShade.value[ i ].set( x, z, radius, strength ); }

	update( dt, renderer, scene, camera, mirrorOn = true ) {

		const u = this.uniforms;
		u.uRainTime.value = ( u.uRainTime.value + dt ) % 1000;
		for ( const r of u.uRipple.value ) if ( r.w > 0 ) { r.z += dt; r.w *= Math.exp( - 2.6 * dt ); if ( r.z > 2.2 ) r.w = 0; }
		if ( ! mirrorOn ) return;
		this.mirror.render( renderer, scene, camera );
		const t = this.mirror.target;
		u.uMirrorInfo.value.set( t.width, t.height, camera.near, camera.far );
		u.uFocal.value = camera.projectionMatrix.elements[ 5 ] * 0.5;
		u.uVP.value.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse );

	}

	patch( material, kind ) {

		const K = KINDS[ kind ], floor = kind === 'floor', n = v => v.toFixed( 4 );
		const before = material.onBeforeCompile, key = material.customProgramCacheKey.call( material );
		material.onBeforeCompile = ( s, r ) => {

			before.call( material, s, r );
			Object.assign( s.uniforms, this.uniforms );
			s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nvarying vec3 vWet;' )
				.replace( '#include <begin_vertex>', '#include <begin_vertex>\nvWet = ( modelMatrix * vec4( position, 1.0 ) ).xyz;' );
			s.fragmentShader = s.fragmentShader
				.replace( '#include <common>', '#include <common>\nvarying vec3 vWet;\nuniform float uMirrorGain;\n' + chunk )
				.replace( '#include <color_fragment>', `#include <color_fragment>
					float wDist = 1.0 / gl_FragCoord.w;
					vec4 nA = texture2D( tNoise, vWet.xz * 0.045 ), nB = texture2D( tNoise, vWet.xz * 0.31 + 0.4 );
					float lumA = dot( diffuseColor.rgb, vec3( 0.333 ) );
					${ floor ? 'float wet = 0.0, puddle = 0.0;' : `
					// dry islands under the eave, water collecting in the wheel tracks and along the kerbs
					float eave = step( abs( vWet.x ), 8.4 ) * step( - 12.0, vWet.z ) * ( 1.0 - smoothstep( 0.1, 1.9, vWet.z + ( nB.r - 0.5 ) * 0.9 ) );
					float wet = 1.0 - 0.8 * eave;
					float z = vWet.z, low = 0.0;
					low += 0.20 * ( exp( - pow( ( z - 14.1 ) * 1.7, 2.0 ) ) + exp( - pow( ( z - 15.8 ) * 1.7, 2.0 ) ) + exp( - pow( ( z - 18.4 ) * 1.7, 2.0 ) ) + exp( - pow( ( z - 20.0 ) * 1.7, 2.0 ) ) );
					low += 0.24 * ( exp( - pow( ( z - 12.35 ) * 2.6, 2.0 ) ) + exp( - pow( ( z - 21.65 ) * 2.6, 2.0 ) ) + exp( - pow( ( z - 8.3 ) * 1.8, 2.0 ) ) );
					low += 0.10 * exp( - pow( ( z - 5.9 ) * 0.55, 2.0 ) ) * step( abs( vWet.x + 4.0 ), 15.0 );
					float level = nA.r * 0.72 + nB.g * 0.28 + low;
					float puddle = ${ n( K.puddle ) } * smoothstep( 0.645, 0.715, level ) * smoothstep( 0.55, 0.9, wet );
					float damp = smoothstep( 0.50, 0.68, level );
					diffuseColor.rgb *= mix( 1.0, ${ n( K.dark ) } * ( 1.06 - 0.22 * damp ), wet );
					diffuseColor.rgb *= mix( 1.0, 0.55, puddle );` }
				` )
				.replace( '#include <opaque_fragment>', `
					float shadeK = 1.0;
					for ( int i = 0; i < ${ SHADOWS }; i ++ ) { vec4 q = uShade[ i ]; vec2 d = ( vWet.xz - q.xy ) / q.z; shadeK *= 1.0 - q.w * exp( - dot( d, d ) * 1.6 ); }
					outgoingLight *= shadeK;
					{
						vec3 V = normalize( cameraPosition - vWet );
						float c = clamp( V.y, 0.0, 1.0 ), F = 0.02 + 0.98 * pow( 1.0 - c, 5.0 );
						${ floor ? `
						vec2 wob = ( nB.rg - 0.5 ) * 0.006, grain = vec2( 0.0 );
						float share = ${ n( K.film ) } * ( 0.035 + F * 1.05 ), sigma = ${ n( K.sigma ) };` : `
						// stones catch single glints, the film between them carries the picture
						float cell = 1.25 * wDist / ( uFocal * uMirrorInfo.y * 2.0 ) / clamp( V.y, 0.06, 1.0 );
						vec2 st = stones( vWet.xz, cell );
						vec2 grain = clamp( st, - 1.5, 1.5 ) * ${ n( K.grain ) } * ( 1.0 - puddle );
						float lost = 1.0;
						vec2 rip = ripples( vWet.xz, cell, lost ) * wet;
						// the wind keeps the water moving: long low waves and short ones across them
						vec2 w0 = texture2D( tNoise, vWet.xz * vec2( 0.21, 0.34 ) + vec2( uRainTime * 0.011, uRainTime * 0.017 ) ).rg, w1 = texture2D( tNoise, vWet.xz * vec2( 0.55, 1.05 ) - vec2( uRainTime * 0.019, uRainTime * 0.027 ) ).gr;
						vec2 wave = ( w0 - 0.5 ) * 0.030 + ( w1 - 0.5 ) * 0.020;
						vec2 wob = rip * mix( 0.05, 0.11, puddle ) + wave * puddle;
						float sigma = mix( ${ n( K.sigma ) } * mix( 1.15, 0.7, damp ), 0.007 + 0.034 * lost * uRainLevel, puddle );
						float share = mix( ${ n( K.film ) } * mix( 0.7, 1.15, damp ) * ( 0.05 + 1.5 * F ), 0.06 + 1.15 * F, puddle ) * mix( 0.25, 1.0, wet );
						share *= 1.0 + 0.75 * clamp( st.x, - 1.0, 1.0 ) * ( 1.0 - puddle ) * ${ n( K.grain ) };
						share *= 1.0 + dot( rip, rip ) * 0.8;` }
						share = clamp( share, 0.0, 0.92 );
						vec3 m = mirrorColor( vWet, wDist, sigma, wob, grain ) * uMirrorGain;
						outgoingLight = outgoingLight * ( 1.0 - share ) + m * share * mix( 1.0, shadeK, 0.35 );
					}
					#include <opaque_fragment>` );

		};

		material.customProgramCacheKey = () => key + '|wet:' + kind;
		material.defines ||= {};
		this.materials.push( [ material, floor ] );
		this._define( material, floor );
		return material;

	}

	setQuality( quality ) { this.quality = quality; for ( const [ m, floor ] of this.materials ) this._define( m, floor ); }

	_define( material, floor ) {

		const q = { low: 0, medium: 1, high: 2 }[ this.quality ];
		Object.assign( material.defines, { WET_Q: q, WET_TAPS: floor ? [ 2, 3, 3 ][ q ] : [ 2, 4, 6 ][ q ] } );
		material.needsUpdate = true;

	}

}

void _m;
