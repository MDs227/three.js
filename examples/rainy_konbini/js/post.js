// From scene light to picture: HDR target, glow, film curve, grade, then a last pass that smooths edges and adds the grain.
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

// Lens blur in three small steps: colour and signed blur size at half size, a gather over a disc, a tent filter.
const DEPTH = /* glsl */`
	float viewZ( vec2 uv ) { float z = texture2D( tDepth, uv ).x * 2.0 - 1.0; return 2.0 * uDof.z * uDof.w / ( uDof.w + uDof.z - z * ( uDof.w - uDof.z ) ); }
	float coc( vec2 uv ) { return clamp( ( 1.0 / uDof.x - 1.0 / viewZ( uv ) ) * uDof.y, -1.0, 1.0 ); } // behind the focus: positive`;

const BLUR_IN = /* glsl */`
	uniform sampler2D tScene, tDepth; uniform vec2 uTexel, uDisc; uniform vec4 uDof; varying vec2 vUv;
	${ DEPTH }
	void main() {
		vec4 o = uTexel.xyxy * vec4( -0.25, -0.25, 0.25, 0.25 );
		vec3 a = min( texture2D( tScene, vUv + o.xy ).rgb, 16.0 ), b = min( texture2D( tScene, vUv + o.zy ).rgb, 16.0 ), c = min( texture2D( tScene, vUv + o.xw ).rgb, 16.0 ), d = min( texture2D( tScene, vUv + o.zw ).rgb, 16.0 );
		vec4 k = vec4( coc( vUv + o.xy ), coc( vUv + o.zy ), coc( vUv + o.xw ), coc( vUv + o.zw ) );
		vec4 w = 1.0 / ( 1.0 + 0.35 * vec4( max( a.r, max( a.g, a.b ) ), max( b.r, max( b.g, b.b ) ), max( c.r, max( c.g, c.b ) ), max( d.r, max( d.g, d.b ) ) ) );
		float lo = min( min( k.x, k.y ), min( k.z, k.w ) ), hi = max( max( k.x, k.y ), max( k.z, k.w ) ), r = - lo > hi ? lo : hi;
		vec3 q = ( a * w.x + b * w.y + c * w.z + d * w.w ) / dot( w, vec4( 1.0 ) );
		if ( any( isnan( q ) ) ) q = vec3( 0.0 );
		gl_FragColor = vec4( q * smoothstep( 0.0, uDisc.y, abs( r ) ), r );
	}`;

const BLUR_DISC = /* glsl */`
	uniform sampler2D tSrc; uniform vec2 uDisc; uniform float uAspect; varying vec2 vUv; // disc: radius in heights, soft edge in radii
	void main() {
		vec4 s0 = texture2D( tSrc, vUv ), bg = vec4( 0.0 ), fg = vec4( 0.0 );
		// nine neighbours take different samples of the same disc, BLUR_OUT adds them up: a lamp becomes a disc, not a cluster of dots
		vec2 cell = mod( floor( gl_FragCoord.xy ), 3.0 ); float p = cell.x + cell.y * 3.0;
		for ( int i = 0; i < 72; i ++ ) {
			float r = sqrt( ( float( i ) + ( p + 0.5 ) / 9.0 ) / 72.0 ), a = float( i ) * 2.399963 + p * 1.396263;
			vec4 s = texture2D( tSrc, vUv + vec2( cos( a ) / uAspect, sin( a ) ) * r * uDisc.x );
			// a sharp point next to the blur borrows its colour, so the wider filter finds no black there
			bg += vec4( s.rgb, smoothstep( 0.0, uDisc.y, abs( s.a ) ) ) * clamp( ( max( min( max( s0.a, uDisc.y ), s.a ), 0.0 ) - r ) / uDisc.y + 1.0, 0.0, 1.0 );
			fg += vec4( s.rgb, 1.0 ) * clamp( ( - s.a - r ) / uDisc.y + 1.0, 0.0, 1.0 ) * step( uDisc.y * 0.5, - s.a );
		}
		bg.rgb /= max( bg.a, 1e-4 ); fg.rgb /= fg.a + ( fg.a == 0.0 ? 1.0 : 0.0 );
		float k = clamp( fg.a * 3.1416 / 72.0, 0.0, 1.0 );
		gl_FragColor = vec4( mix( bg.rgb, fg.rgb, k ), k );
	}`;

const BLUR_OUT = /* glsl */`
	uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv; // nine soft taps weigh every one of the nine sample sets the same
	void main() { vec4 c = vec4( 0.0 ); for ( int i = 0; i < 9; i ++ ) c += texture2D( tSrc, vUv + uTexel * 1.33333 * ( vec2( mod( float( i ), 3.0 ), floor( float( i ) / 3.0 ) ) - 1.0 ) ); gl_FragColor = c / 9.0; }`;

const COMPOSITE = /* glsl */`
	uniform sampler2D tScene, tGlow, tWide, tDepth;
	uniform float uExposure, uGlow, uHalo, uVignette, uLens, uSat, uContrast, uWhite, uAspect;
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

	#ifdef DOF
		uniform sampler2D tBlur; uniform vec2 uDisc;
		${ DEPTH }
	#endif

	void main() {
		vec2 uv = vUv, d = uv - 0.5;
		vec3 c = texture2D( tScene, uv ).rgb;
		#ifdef DOF
			vec4 q = texture2D( tBlur, uv );
			float far = smoothstep( uDisc.y, uDisc.y * 2.0, coc( uv ) );
			c = mix( c, q.rgb, far + q.a - far * q.a );
		#else // a trace of lateral colour towards the corners. Not together with blur: two channels would stay sharp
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
		c = c * uWhite / ( 1.0 + ( uWhite - 1.0 ) * c ); // the film curve leaves a lit wall grey: this pulls the light tones up without cutting any off
		float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), k = smoothstep( 0.0, 0.42, sqrt( l ) );
		c *= mix( uCool, uWarm, k );
		c = uLift + c * ( 1.0 - uLift );
		c = sRGBTransferOETF( vec4( c, 1.0 ) ).rgb;
		gl_FragColor = vec4( c, dot( c, vec3( 0.299, 0.587, 0.114 ) ) );
	}`;

// Four samples per pixel are averaged as light, before the film curve: between a dark line and a lit shop most of them end up
// white, and the edge keeps its steps. This looks at the finished picture. It follows an edge to both of its ends, and every pixel
// on the way borrows from the other side as much as its place between them asks for ( after FXAA by Timothy Lottes ).
const EDGE = /* glsl */`
	uniform sampler2D tFlat, tNoise; uniform vec2 uRes; uniform float uTime, uGrain, uFade;
	varying vec2 vUv;
	float lum( vec2 p ) { return textureLod( tFlat, p, 0.0 ).a; }
	void main() {
		vec2 px = 1.0 / uRes;
		vec4 c = textureLod( tFlat, vUv, 0.0 );
		float n = lum( vUv + vec2( 0.0, px.y ) ), s = lum( vUv - vec2( 0.0, px.y ) ), e = lum( vUv + vec2( px.x, 0.0 ) ), w = lum( vUv - vec2( px.x, 0.0 ) );
		float hi = max( c.a, max( max( n, s ), max( e, w ) ) ), span = hi - min( c.a, min( min( n, s ), min( e, w ) ) );
		if ( span > max( 0.05, hi * 0.125 ) ) {
			float ne = lum( vUv + px ), sw = lum( vUv - px ), nw = lum( vUv + vec2( - px.x, px.y ) ), se = lum( vUv + vec2( px.x, - px.y ) );
			bool level = 2.0 * abs( n + s - 2.0 * c.a ) + abs( ne + se - 2.0 * e ) + abs( nw + sw - 2.0 * w ) >= 2.0 * abs( e + w - 2.0 * c.a ) + abs( ne + nw - 2.0 * n ) + abs( se + sw - 2.0 * s );
			vec2 across = level ? vec2( 0.0, px.y ) : vec2( px.x, 0.0 ), along = level ? vec2( px.x, 0.0 ) : vec2( 0.0, px.y );
			float a = level ? n : e, b = level ? s : w, da = abs( a - c.a ), db = abs( b - c.a );
			if ( db > da ) { across = - across; a = b; }
			float mid = 0.5 * ( a + c.a ), end = 0.25 * max( da, db ), stride = 1.0;
			vec2 at = vUv + across * 0.5, go = vec2( 1.0 ); // pixels to the ends of the edge
			vec2 off = vec2( lum( at + along ), lum( at - along ) ) - mid;
			for ( int i = 0; i < 6; i ++ ) {
				bvec2 on = lessThan( abs( off ), vec2( end ) );
				if ( ! any( on ) ) break;
				stride = i < 3 ? 1.5 : i < 5 ? 3.0 : 6.0;
				if ( on.x ) { go.x += stride; off.x = lum( at + along * go.x ) - mid; }
				if ( on.y ) { go.y += stride; off.y = lum( at - along * go.y ) - mid; }
			}
			float near = min( go.x, go.y ), tip = go.x < go.y ? off.x : off.y;
			float shift = ( c.a < mid ) != ( tip < 0.0 ) ? 0.5 - near / ( go.x + go.y ) : 0.0;
			float dot9 = abs( ( 2.0 * ( n + s + e + w ) + ne + nw + se + sw ) / 12.0 - c.a ) / span; // a lone dot or a line thinner than a pixel
			dot9 = smoothstep( 0.0, 1.0, dot9 );
			c = textureLod( tFlat, vUv + across * max( shift, dot9 * dot9 * 0.5 ), 0.0 );
		}
		float grain = texture2D( tNoise, gl_FragCoord.xy / 256.0 + vec2( fract( uTime * 7.31 ), fract( uTime * 3.77 ) ) ).b - 0.5;
		c.rgb += grain * uGrain * ( 1.0 - 0.55 * smoothstep( 0.2, 0.9, pow( c.a, 2.2 ) ) );
		gl_FragColor = vec4( c.rgb * ( 1.0 - uFade ), 1.0 );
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
		this.soft = [ 0, 1 ].map( () => new THREE.WebGLRenderTarget( 4, 4, opt ) );
		this.flat = new THREE.WebGLRenderTarget( 4, 4, { ...opt, type: THREE.UnsignedByteType } ); // the finished picture, brightness in alpha
		this.uniforms = {
			tBlur: { value: this.soft[ 0 ].texture }, uDisc: { value: new THREE.Vector2( 0.028, 0.2 ) },
			tScene: { value: this.hdr.texture }, tDepth: { value: this.hdr.depthTexture }, tGlow: { value: this.mips[ 0 ].texture }, tWide: { value: this.mips[ 3 ].texture }, tNoise: { value: T.noise },
			uRes: { value: new THREE.Vector2( 1, 1 ) }, uAspect: { value: 1 }, uTime: { value: 0 }, uExposure: { value: 1.35 }, uGlow: { value: 0.16 }, uHalo: { value: 0.06 }, uVignette: { value: 0.3 },
			uGrain: { value: 0.032 }, uLens: { value: 1 }, uFade: { value: 0 }, uSat: { value: 1.12 }, uContrast: { value: 1.18 }, uWhite: { value: 1 },
			uTint: { value: new THREE.Vector3( 1, 1, 1 ) }, uLift: { value: new THREE.Vector3( 0.005, 0.008, 0.013 ) }, uCool: { value: new THREE.Vector3( 0.90, 0.99, 1.13 ) }, uWarm: { value: new THREE.Vector3( 1.03, 1.0, 0.955 ) },
			uDof: { value: new THREE.Vector4( 5, 0, 0.1, 100 ) }
		};
		this.final = mat( COMPOSITE, this.uniforms );
		this.finalDof = mat( COMPOSITE, this.uniforms, { defines: { DOF: 1 } } );
		const { tScene, tDepth, uDof, uDisc, uAspect, tNoise, uRes, uTime, uGrain, uFade } = this.uniforms, texel = { value: new THREE.Vector2() };
		this.blurIn = mat( BLUR_IN, { tScene, tDepth, uDof, uDisc, uTexel: texel } );
		this.blurDisc = mat( BLUR_DISC, { tSrc: { value: this.soft[ 0 ].texture }, uDisc, uAspect } );
		this.blurOut = mat( BLUR_OUT, { tSrc: { value: this.soft[ 1 ].texture }, uTexel: texel } );
		this.edge = mat( EDGE, { tFlat: { value: this.flat.texture }, tNoise, uRes, uTime, uGrain, uFade } );

	}

	/** antialiasing can be changed while running */
	setSamples( n ) { if ( this.hdr.samples !== n ) { this.hdr.samples = n; this.hdr.dispose(); } }

	setSize( w, h ) { // device pixels

		this.hdr.setSize( w, h ); this.flat.setSize( w, h );
		this.uniforms.uRes.value.set( w, h ); this.uniforms.uAspect.value = w / h;
		let a = w, b = h;
		for ( const m of this.mips ) { a = Math.max( 2, Math.round( a / 2 ) ); b = Math.max( 2, Math.round( b / 2 ) ); m.setSize( a, b ); }
		const k = Math.min( 0.5, 600 / h ), sw = Math.max( 2, Math.round( w * k ) ), sh = Math.max( 2, Math.round( h * k ) );
		for ( const m of this.soft ) m.setSize( sw, sh );
		this.blurIn.uniforms.uTexel.value.set( 1 / sw, 1 / sh );
		const disc = 0.030 * Math.min( 1, w / h * 1.1 );
		this.uniforms.uDisc.value.set( disc, 2 / ( sh * disc ) );

	}

	/** builds the passes that the first pictures do not need: the lens blur */
	warm() {

		const r = this.renderer, old = r.getRenderTarget(), [ a, b ] = this.soft;
		const ready = [ [ this.blurIn, a ], [ this.blurDisc, b ], [ this.blurOut, a ], [ this.finalDof, this.flat ] ].map( ( [ m, t ] ) => {

			this.quad.material = m;
			r.setRenderTarget( t );
			return r.compileAsync( this.scene, this.camera );

		} );
		r.setRenderTarget( old );
		return ready;

	}

	pass( material, target ) {

		this.quad.material = material;
		this.renderer.setRenderTarget( target );
		this.renderer.render( this.scene, this.camera );

	}

	/** dof: { focus: metres, strength } or null */
	render( scene, camera, t, { dof = null } = {} ) {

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
		if ( dof ) {

			u.uDof.value.set( dof.focus, dof.strength, camera.near, camera.far );
			this.pass( this.blurIn, this.soft[ 0 ] ); this.pass( this.blurDisc, this.soft[ 1 ] ); this.pass( this.blurOut, this.soft[ 0 ] );

		}

		this.pass( dof ? this.finalDof : this.final, this.flat );
		this.pass( this.edge, null );
		r.autoClear = auto;

	}

}
