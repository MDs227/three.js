// From scene light to picture: HDR target, glow, film curve, grade. One composite pass writes the screen.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

const DOWN = /* glsl */`
	uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst, uKnee; varying vec2 vUv;
	vec3 tap( float x, float y ) { return texture2D( tSrc, vUv + uTexel * vec2( x, y ) ).rgb; }
	// firefly guard: average weighted by 1 / ( 1 + luma ) in the first step
	vec3 box( vec3 a, vec3 b, vec3 c, vec3 d ) {
		if ( uFirst < 0.5 ) return ( a + b + c + d ) * 0.25;
		vec4 w = 1.0 / ( 1.0 + vec4( dot( a, vec3( 0.3, 0.6, 0.1 ) ), dot( b, vec3( 0.3, 0.6, 0.1 ) ), dot( c, vec3( 0.3, 0.6, 0.1 ) ), dot( d, vec3( 0.3, 0.6, 0.1 ) ) ) );
		return ( a * w.x + b * w.y + c * w.z + d * w.w ) / dot( w, vec4( 1.0 ) );
	}
	void main() {
		vec3 a = tap( -2.0, 2.0 ), b = tap( 0.0, 2.0 ), c = tap( 2.0, 2.0 ), d = tap( -2.0, 0.0 ), e = tap( 0.0, 0.0 ), f = tap( 2.0, 0.0 ), g = tap( -2.0, -2.0 ), h = tap( 0.0, -2.0 ), i = tap( 2.0, -2.0 );
		vec3 j = tap( -1.0, 1.0 ), k = tap( 1.0, 1.0 ), l = tap( -1.0, -1.0 ), m = tap( 1.0, -1.0 );
		vec3 r = box( j, k, l, m ) * 0.5 + ( box( a, b, d, e ) + box( b, c, e, f ) + box( d, e, g, h ) + box( e, f, h, i ) ) * 0.125;
		if ( uFirst > 0.5 ) {
			r = min( max( r, 0.0 ), vec3( 24.0 ) );
			if ( any( isnan( r ) ) ) r = vec3( 0.0 );
			float v = max( r.r, max( r.g, r.b ) ), s = clamp( v - uKnee * 0.5, 0.0, uKnee ); s = s * s / ( 2.0 * uKnee );
			r *= max( s, v - uKnee ) / max( v, 1e-4 );
		}
		gl_FragColor = vec4( r, 1.0 );
	}`;

const UP = /* glsl */`
	uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
	void main() {
		vec3 c = texture2D( tSrc, vUv ).rgb * 4.0;
		c += ( texture2D( tSrc, vUv + uTexel * vec2( 1.0, 0.0 ) ).rgb + texture2D( tSrc, vUv - uTexel * vec2( 1.0, 0.0 ) ).rgb + texture2D( tSrc, vUv + uTexel * vec2( 0.0, 1.0 ) ).rgb + texture2D( tSrc, vUv - uTexel * vec2( 0.0, 1.0 ) ).rgb ) * 2.0;
		c += texture2D( tSrc, vUv + uTexel ).rgb + texture2D( tSrc, vUv - uTexel ).rgb + texture2D( tSrc, vUv + uTexel * vec2( 1.0, -1.0 ) ).rgb + texture2D( tSrc, vUv + uTexel * vec2( -1.0, 1.0 ) ).rgb;
		gl_FragColor = vec4( c / 16.0 * uGain, 1.0 );
	}`;

const COMPOSITE = /* glsl */`
	uniform sampler2D tScene, tGlow, tWide, tDepth, tNoise;
	uniform vec2 uRes; uniform float uTime, uExposure, uGlow, uHalo, uVignette, uGrain, uLens, uFade, uSat, uContrast, uAspect;
	uniform vec3 uLift, uCool, uWarm, uTint; uniform vec4 uDof; // focus distance, blur per dioptre, near, far
	varying vec2 vUv;

	const mat3 IN = mat3( 0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859 );
	const mat3 OUT = mat3( 1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405 );
	const mat3 TO2020 = mat3( 0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956 );
	const mat3 TO709 = mat3( 1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187 );

	vec3 film( vec3 c ) { // AgX with a contrast and saturation of our own
		c = IN * ( TO2020 * max( c, 0.0 ) );
		c = clamp( ( log2( max( c, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
		vec3 a = c * c, b = a * a;
		c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + 0.4298 * a + 0.1191 * c - 0.00232;
		float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
		c = pow( max( c, 0.0 ), vec3( uContrast ) );
		float l2 = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
		c = max( l2 + ( c - l2 ) * uSat, 0.0 );
		c = OUT * c;
		return clamp( TO709 * pow( max( c, 0.0 ), vec3( 2.2 ) ), 0.0, 1.0 );
	}

	float viewZ( vec2 uv ) { float z = texture2D( tDepth, uv ).x * 2.0 - 1.0; return 2.0 * uDof.z * uDof.w / ( uDof.w + uDof.z - z * ( uDof.w - uDof.z ) ); }
	float coc( float z ) { return clamp( abs( 1.0 / z - 1.0 / uDof.x ) * uDof.y, 0.0, 1.0 ); }

	vec3 lens( vec2 uv ) {
		vec3 c = texture2D( tScene, uv ).rgb;
		#ifdef DOF
			float z0 = viewZ( uv ), r0 = coc( z0 );
			float n = 1.0, ang = fract( sin( dot( uv * uRes, vec2( 12.9898, 78.233 ) ) ) * 43758.5 ) * 6.283;
			c = min( c, vec3( 12.0 ) );
			for ( int i = 1; i < 40; i ++ ) {
				float r = sqrt( float( i ) / 40.0 ), a = float( i ) * 2.39996 + ang * 0.12;
				vec2 o = vec2( cos( a ), sin( a ) * uAspect ) * r * 0.017;
				float z = viewZ( uv + o ), k = coc( z );
				float w = smoothstep( r - 0.12, r + 0.04, z < z0 ? k : min( k, r0 ) );
				vec3 s = min( texture2D( tScene, uv + o ).rgb, vec3( 12.0 ) );
				w *= 1.0 + 0.6 * smoothstep( 1.0, 4.0, max( s.r, max( s.g, s.b ) ) );
				c += s * w; n += w;
			}
			c /= n;
		#endif
		return c;
	}

	void main() {
		vec2 uv = vUv, d = uv - 0.5;
		vec3 c = lens( uv );
		#ifndef DOF // a trace of lateral colour towards the corners. Not together with blur: two channels would stay sharp
			vec2 o = d * dot( d, d ) * 0.006 * uLens;
			c.r = mix( c.r, texture2D( tScene, uv - o ).r, 0.8 ); c.b = mix( c.b, texture2D( tScene, uv + o ).b, 0.8 );
		#endif
		if ( any( isnan( c ) ) ) c = vec3( 0.0 );
		vec3 g = texture2D( tGlow, uv ).rgb, w = texture2D( tWide, uv ).rgb;
		c += g * uGlow * vec3( 1.0, 0.94, 0.88 ) + w * uHalo * vec3( 1.12, 0.93, 0.80 );
		c *= uExposure * uTint;
		float vig = smoothstep( 1.05, 0.30, length( d * vec2( 1.0, 1.0 / uAspect * 1.25 ) * 1.05 ) );
		c *= mix( 1.0, vig, uVignette );
		c = film( c );
		float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), k = smoothstep( 0.0, 0.42, sqrt( l ) );
		c *= mix( uCool, uWarm, k );
		c = uLift + c * ( 1.0 - uLift );
		gl_FragColor = vec4( c, 1.0 );
		#include <colorspace_fragment>
		float n = texture2D( tNoise, gl_FragCoord.xy / 256.0 + vec2( fract( uTime * 7.31 ), fract( uTime * 3.77 ) ) ).b - 0.5;
		gl_FragColor.rgb += n * uGrain * ( 1.0 - 0.55 * smoothstep( 0.2, 0.9, l ) );
		gl_FragColor.rgb *= 1.0 - uFade;
	}`;

export class Post {

	constructor( renderer, { T, samples = 4, levels = 6 } ) {

		this.renderer = renderer;
		this.scene = new THREE.Scene(); this.camera = new THREE.Camera();
		this.quad = new THREE.Mesh( new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( [ - 1, - 1, 0, 3, - 1, 0, - 1, 3, 0 ], 3 ) ) );
		this.quad.frustumCulled = false; this.scene.add( this.quad );
		const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
		this.hdr = new THREE.WebGLRenderTarget( 4, 4, { ...opt, depthBuffer: true, samples } );
		this.hdr.depthTexture = new THREE.DepthTexture( 4, 4, THREE.UnsignedIntType );
		this.mips = Array.from( { length: levels }, () => new THREE.WebGLRenderTarget( 4, 4, opt ) );
		const mat = ( fs, u, o = {} ) => new THREE.ShaderMaterial( { vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...o } );
		this.down = mat( DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uKnee: { value: 1 } } );
		this.up = mat( UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 0.8 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true } );
		this.uniforms = {
			tScene: { value: this.hdr.texture }, tDepth: { value: this.hdr.depthTexture }, tGlow: { value: this.mips[ 0 ].texture }, tWide: { value: this.mips[ 3 ].texture }, tNoise: { value: T.noise },
			uRes: { value: new THREE.Vector2( 1, 1 ) }, uAspect: { value: 1 }, uTime: { value: 0 }, uExposure: { value: 1.35 }, uGlow: { value: 0.16 }, uHalo: { value: 0.06 }, uVignette: { value: 0.42 },
			uGrain: { value: 0.032 }, uLens: { value: 1 }, uFade: { value: 0 }, uSat: { value: 1.12 }, uContrast: { value: 1.18 },
			uTint: { value: new THREE.Vector3( 1, 1, 1 ) }, uLift: { value: new THREE.Vector3( 0.0030, 0.0042, 0.0062 ) }, uCool: { value: new THREE.Vector3( 0.90, 0.99, 1.13 ) }, uWarm: { value: new THREE.Vector3( 1.03, 1.0, 0.955 ) },
			uDof: { value: new THREE.Vector4( 5, 0, 0.1, 100 ) }
		};
		this.final = mat( COMPOSITE, this.uniforms );
		this.finalDof = mat( COMPOSITE, this.uniforms, { defines: { DOF: 1 } } );

	}

	/** antialiasing can be changed while running */
	setSamples( n ) { if ( this.hdr.samples !== n ) { this.hdr.samples = n; this.hdr.dispose(); } }

	setSize( w, h ) { // device pixels

		this.hdr.setSize( w, h );
		this.uniforms.uRes.value.set( w, h ); this.uniforms.uAspect.value = w / h;
		let a = w, b = h;
		for ( const m of this.mips ) { a = Math.max( 2, Math.round( a / 2 ) ); b = Math.max( 2, Math.round( b / 2 ) ); m.setSize( a, b ); }

	}

	pass( material, target ) {

		this.quad.material = material;
		this.renderer.setRenderTarget( target );
		this.renderer.render( this.scene, this.camera );

	}

	/** dof: { focus: metres, strength } or null */
	render( scene, camera, t, { dof = null, target = null } = {} ) {

		const r = this.renderer, auto = r.autoClear, D = this.down.uniforms, U = this.up.uniforms;
		r.autoClear = true;
		r.setRenderTarget( this.hdr );
		r.render( scene, camera );
		r.autoClear = false;
		let src = this.hdr;
		this.mips.forEach( ( m, i ) => {

			D.tSrc.value = src.texture; D.uTexel.value.set( 1 / src.width, 1 / src.height ); D.uFirst.value = i === 0 ? 1 : 0;
			this.pass( this.down, m ); src = m;

		} );
		for ( let i = this.mips.length - 1; i > 0; i -- ) {

			const m = this.mips[ i ];
			U.tSrc.value = m.texture; U.uTexel.value.set( 1 / m.width, 1 / m.height );
			this.pass( this.up, this.mips[ i - 1 ] );

		}

		const u = this.uniforms;
		u.uTime.value = t % 100;
		if ( dof ) u.uDof.value.set( dof.focus, dof.strength, camera.near, camera.far );
		this.pass( dof ? this.finalDof : this.final, target );
		r.setRenderTarget( null );
		r.autoClear = auto;

	}

}
