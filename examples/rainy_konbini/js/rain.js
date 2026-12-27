// Rain: streaks near the camera, a curtain further out, splashes, drips from the eave and the umbrella, steam in the shop.
// Every drop is lit by the baked light of the place it falls through, seen against what is behind it.
import * as THREE from 'three';
import { giChunk } from './gi.js';

const COUNT = { low: [ 1500, 220 ], medium: [ 3200, 420 ], high: [ 5200, 700 ] };
const ROOF = [ - 8.32, 8.32, - 12, 1.29, 3.98 ]; // minX maxX minZ maxZ y
const EAVE = { z: 1.29, y: 3.0, n: 84 }, DRIPS = 24;

const common = /* glsl */`
	${ giChunk }
	uniform vec3 uCam; uniform float uTime, uLevel, uGain; uniform vec4 uUmb; uniform vec2 uPixel;
	bool sheltered( vec3 p ) {
		if ( p.x > ${ ROOF[ 0 ].toFixed( 2 ) } && p.x < ${ ROOF[ 1 ].toFixed( 2 ) } && p.z > ${ ROOF[ 2 ].toFixed( 2 ) } && p.z < ${ ROOF[ 3 ].toFixed( 2 ) } && p.y < ${ ROOF[ 4 ].toFixed( 2 ) } ) return true;
		return uUmb.w > 0.0 && p.y < uUmb.y && distance( p.xz, uUmb.xz ) < uUmb.w;
	}
	float hash1( float n ) { return fract( sin( n ) * 43758.5453 ); }
	/** light that reaches the eye through a drop: what comes from behind it, and a little from above */
	vec3 dropLight( vec3 p ) {
		vec3 v = normalize( p - uCam );
		return ( giCubeOut( p, v ).rgb * 0.75 + giCubeOut( p, vec3( 0.0, 1.0, 0.0 ) ).rgb * 0.35 ) * uGiOut + giCubeOut( p, vec3( 0.0, 1.0, 0.0 ) ).a * uFlash * 0.4 + vec3( 0.010, 0.0125, 0.0155 );
	}
`;

const quad = ( n, seeds ) => {

	const g = new THREE.InstancedBufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - 1, 0, 0, 1, 0, 0, 1, 1, 0, - 1, 1, 0 ], 3 ) );
	g.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
	g.setAttribute( 'aSeed', new THREE.InstancedBufferAttribute( seeds, 4 ) );
	g.instanceCount = n;
	g.boundingSphere = new THREE.Sphere( new THREE.Vector3(), 1e5 );
	return g;

};

const rand = n => Float32Array.from( { length: n * 4 }, Math.random );

export class Rain {

	constructor( scene, { quality = 'high', gi, T } ) {

		const [ nStreak, nSplash ] = COUNT[ quality ];
		this.max = { streak: nStreak, splash: nSplash };
		this.group = new THREE.Group(); this.group.name = 'rain';
		scene.add( this.group );
		const u = this.uniforms = {
			...gi.uniforms, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uLevel: { value: 1 }, uGain: { value: 1 }, uUmb: { value: new THREE.Vector4( 0, 0, 0, 0 ) },
			uPixel: { value: new THREE.Vector2( 0.001, 0 ) }, uWind: { value: new THREE.Vector2( - 0.9, 0.35 ) }, tNoise: { value: T.noise },
			uDrip: { value: Array.from( { length: DRIPS }, () => new THREE.Vector4( 0, - 1, 0, - 10 ) ) }
		};
		const add = ( name, geo, vertexShader, fragmentShader, o = {} ) => {

			const m = new THREE.Mesh( geo, new THREE.ShaderMaterial( { uniforms: u, vertexShader: common + vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o } ) );
			m.name = 'rain:' + name; m.frustumCulled = false; m.renderOrder = 10; m.layers.set( 2 ); m.userData.bake = { skip: true };
			this.group.add( m );
			return m;

		};

		const line = /* glsl */`
			varying vec3 vC; varying vec2 vUv;
			void main() { float a = ( 1.0 - vUv.x * vUv.x ) * smoothstep( 0.0, 0.25, vUv.y ) * smoothstep( 1.0, 0.55, vUv.y ); gl_FragColor = vec4( vC * a, 1.0 ); }`;

		// ---- streaks around the camera
		this.streaks = add( 'streaks', quad( nStreak, rand( nStreak ) ), /* glsl */`
			attribute vec4 aSeed; uniform vec2 uWind; varying vec3 vC; varying vec2 vUv;
			void main() {
				vec3 box = vec3( 19.0, 10.0, 19.0 );
				vec3 vel = vec3( uWind.x, -8.6, uWind.y ) * ( 0.86 + 0.28 * aSeed.w );
				vec3 p = mod( aSeed.xyz * box + vel * uTime - uCam + box * 0.5, box ) - box * 0.5 + uCam;
				vec3 d = normalize( vel );
				float dist = distance( p, uCam ), len = 0.15 + 0.16 * aSeed.w;
				vUv = vec2( position.x, position.y );
				vC = vec3( 0.0 );
				gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
				if ( p.y < 0.0 || fract( aSeed.w * 91.7 ) > uLevel || sheltered( p ) ) return;
				float w = 0.0007 + 0.0005 * aSeed.w, px = uPixel.x * dist, ww = max( w, px * 0.62 );
				float fade = smoothstep( 0.5, 1.7, dist ) * smoothstep( 9.6, 6.5, dist );
				if ( fade <= 0.0 ) return;
				vC = dropLight( p ) * uGain * fade * ( w / ww ) * ( 1.0 + 1.3 * fract( aSeed.w * 37.0 ) );
				vec3 side = normalize( cross( d, p - uCam ) );
				gl_Position = projectionMatrix * viewMatrix * vec4( p - d * len * position.y + side * ww * position.x, 1.0 );
			}`, line );

		// ---- further out single drops cannot be told apart: scrolling streaks on two cylinders
		const cyl = new THREE.CylinderGeometry( 1, 1, 1, 48, 1, true );
		for ( const [ r, h, sx, a ] of [ [ 12, 16, 26, 0.5 ], [ 23, 24, 34, 0.42 ] ] ) {

			const m = add( 'curtain', cyl, /* glsl */`
				uniform vec3 uSize; varying vec3 vP; varying vec2 vT; varying vec3 vC;
				void main() {
					vP = vec3( uCam.x, 0.0, uCam.z ) + position * vec3( uSize.x, uSize.y, uSize.x ) + vec3( 0.0, uSize.y * 0.5 - 1.0, 0.0 );
					vT = vec2( uv.x, uv.y );
					vC = dropLight( vec3( vP.x, min( vP.y, 7.0 ), vP.z ) );
					gl_Position = projectionMatrix * viewMatrix * vec4( vP, 1.0 );
				}`, /* glsl */`
				uniform sampler2D tNoise; uniform float uTime, uLevel, uGain; uniform vec3 uSize; uniform vec2 uCurtain; varying vec3 vP; varying vec2 vT; varying vec3 vC;
				void main() {
					if ( vP.x > ${ ROOF[ 0 ].toFixed( 2 ) } && vP.x < ${ ROOF[ 1 ].toFixed( 2 ) } && vP.z > -12.0 && vP.z < 1.29 && vP.y < 3.98 ) discard;
					vec2 p = vec2( vT.x * uCurtain.x, vP.y * 0.045 );
					float a = texture2D( tNoise, vec2( p.x, p.y + uTime * 0.41 + floor( p.x * 256.0 ) * 0.37 ) ).b;
					float b = texture2D( tNoise, vec2( p.x * 1.7 + 0.31, p.y * 0.8 + uTime * 0.36 + floor( p.x * 435.0 ) * 0.61 ) ).a;
					float s = smoothstep( 0.80, 1.0, a ) + smoothstep( 0.84, 1.0, b );
					float veil = 0.55 + 0.9 * texture2D( tNoise, vec2( vT.x * 3.0 + uTime * 0.012, vP.y * 0.03 + uTime * 0.05 ) ).r;
					gl_FragColor = vec4( vC * s * veil * uCurtain.y * uLevel * uGain * smoothstep( 0.0, 0.6, vP.y ), 1.0 );
				}` );
			m.material.uniforms = { ...u, uSize: { value: new THREE.Vector3( r, h, r ) }, uCurtain: { value: new THREE.Vector2( sx, a ) } };

		}

		// ---- where they land
		this.splashes = add( 'splashes', quad( nSplash, rand( nSplash ) ), /* glsl */`
			attribute vec4 aSeed; varying vec3 vC; varying vec3 vUv; varying vec3 vS;
			void main() {
				float life = 0.22 + 0.12 * aSeed.z, k = uTime / life + aSeed.w * 13.0, n = floor( k ), a = k - n;
				vec2 r = vec2( hash1( n * 1.31 + aSeed.x * 71.0 ), hash1( n * 2.17 + aSeed.y * 53.0 ) ) - 0.5;
				vec2 c = floor( uCam.xz / 15.0 + 0.5 - r ) * 15.0 + r * 15.0; // stays put while the camera moves
				vec3 p = vec3( c.x, 0.004, c.y );
				float z = p.z;
				p.y += 0.12 * ( z > 8.85 && z < 11.93 ? 1.0 : z > 22.07 ? 1.0 : 0.0 );
				vUv = vec3( position.xy, a ); vC = vec3( 0.0 );
				gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
				float dist = distance( p, uCam );
				if ( hash1( aSeed.w * 17.0 ) > uLevel || sheltered( p ) || z > 25.7 ) return;
				float s = 0.022 + 0.026 * aSeed.z * aSeed.z, fade = smoothstep( 8.6, 5.0, dist );
				if ( fade <= 0.0 ) return;
				vS = vec3( r * 40.0, uPixel.x * dist / s * 0.55 );
				vC = ( dropLight( p + vec3( 0.0, 0.3, 0.0 ) ) * 1.7 ) * fade * uGain;
				vec4 v = viewMatrix * vec4( p, 1.0 );
				v.xy += vec2( position.x, position.y * 1.5 ) * s;
				gl_Position = projectionMatrix * v;
			}`, /* glsl */`
			varying vec3 vC; varying vec3 vUv; varying vec3 vS;
			void main() {
				float a = vUv.z, v = 0.0;
				for ( int i = 0; i < 7; i ++ ) { // no two alike: every droplet has its own way, height and size
					vec2 h = fract( sin( vec2( float( i ) * 12.98 + vS.x, float( i ) * 37.71 + vS.y ) ) * 4375.85 );
					float x = h.x * 2.0 - 1.0, up = 1.1 + 2.3 * h.y * ( 1.0 - 0.45 * abs( x ) ), t = a * ( 0.8 + 0.5 * h.y );
					vec2 q = vec2( x * ( 0.10 + 0.80 * t ), up * t - 3.1 * t * t ), w = normalize( vec2( x * 0.8, up - 6.2 * t ) ), d = vUv.xy - q;
					float s = 0.040 + 0.075 * h.x * h.y, r = max( s, vS.z );
					v += step( 0.0, q.y ) * smoothstep( 1.0, 0.15, length( vec2( dot( d, w ) * 0.6, dot( d, vec2( - w.y, w.x ) ) ) ) / r ) * s * s / ( r * r );
				}
				v += 0.7 * smoothstep( 0.26, 0.0, length( vUv.xy * vec2( 1.0, 1.4 ) ) ) * smoothstep( 0.28, 0.0, a );
				gl_FragColor = vec4( vC * v * ( 1.0 - a * a ), 1.0 );
			}` );

		// ---- water running off the edge of the eave
		this.eave = add( 'eave', quad( EAVE.n, rand( EAVE.n ) ), /* glsl */`
			attribute vec4 aSeed; varying vec3 vC; varying vec2 vUv;
			void main() {
				float T = 0.78, k = uTime / ( T + 0.5 * aSeed.y ) + aSeed.z * 9.0, n = floor( k ), t = ( k - n ) * ( T + 0.5 * aSeed.y );
				float y = ${ EAVE.y.toFixed( 2 ) } - 4.9 * t * t, sp = 9.8 * t;
				vec3 p = vec3( ( aSeed.x * 2.0 - 1.0 ) * 8.28 + 0.02 * hash1( n ), y, ${ EAVE.z.toFixed( 2 ) } );
				vUv = position.xy; vC = vec3( 0.0 ); gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
				if ( y < 0.0 || hash1( n + aSeed.x * 31.0 ) > 0.55 + 0.4 * uLevel ) return;
				float dist = distance( p, uCam ), w = 0.0022, ww = max( w, uPixel.x * dist * 0.7 ), len = 0.012 + sp * 0.018;
				vC = dropLight( p ) * 2.6 * ( w / ww ) * uGain;
				vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), p - uCam ) );
				gl_Position = projectionMatrix * viewMatrix * vec4( p + vec3( 0.0, len * position.y, 0.0 ) + side * ww * position.x, 1.0 );
			}`, line );

		// ---- drops that let go of the umbrella: ( x, y, z, start time )
		this.drips = add( 'drips', quad( DRIPS, Float32Array.from( { length: DRIPS * 4 }, ( _, i ) => i >> 2 ) ), /* glsl */`
			attribute vec4 aSeed; uniform vec4 uDrip[ ${ DRIPS } ]; varying vec3 vC; varying vec2 vUv;
			void main() {
				vec4 d = uDrip[ int( aSeed.x + 0.5 ) ];
				float t = uTime - d.w, y = d.y - 4.9 * t * t;
				vUv = position.xy; vC = vec3( 0.0 ); gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
				if ( t < 0.0 || y < 0.0 || t > 1.2 ) return;
				vec3 p = vec3( d.x, y, d.z );
				float dist = distance( p, uCam ), w = 0.0024, ww = max( w, uPixel.x * dist * 0.7 );
				vC = dropLight( p ) * 2.4 * ( w / ww ) * uGain;
				vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), p - uCam ) );
				gl_Position = projectionMatrix * viewMatrix * vec4( p + vec3( 0.0, ( 0.012 + t * 0.17 ) * position.y, 0.0 ) + side * ww * position.x, 1.0 );
			}`, line );
		this.nextDrip = 0; this.dripClock = 0;

	}

	/** thin the rain out on slow machines: k 0..1 */
	setDensity( k ) { this.streaks.geometry.instanceCount = Math.round( this.max.streak * k ); this.splashes.geometry.instanceCount = Math.round( this.max.splash * k ); }

	/** cover: { center, radius, open }, points: where the umbrella drips from */
	update( dt, camera, viewHeight, { level = 1, gain = 1, cover = null, points = null, dripRate = 7 } = {} ) {

		const u = this.uniforms;
		u.uTime.value = ( u.uTime.value + dt ) % 3600;
		u.uCam.value.setFromMatrixPosition( camera.matrixWorld );
		u.uLevel.value = level; u.uGain.value = gain;
		u.uPixel.value.x = 2 / ( camera.projectionMatrix.elements[ 5 ] * viewHeight );
		if ( cover && cover.open > 0.5 ) u.uUmb.value.set( cover.center.x, cover.center.y, cover.center.z, cover.radius ); else u.uUmb.value.w = 0;
		if ( points && points.length && cover?.open > 0.5 && level > 0.05 ) {

			this.dripClock += dt * dripRate * level;
			while ( this.dripClock > 1 ) {

				this.dripClock -= 1;
				const p = points[ Math.floor( Math.random() * points.length ) ];
				u.uDrip.value[ this.nextDrip ].set( p.x, p.y, p.z, u.uTime.value );
				this.nextDrip = ( this.nextDrip + 1 ) % DRIPS;

			}

		}

	}

}

/** Water thrown up by feet and tyres. Drops fly on the GPU; the CPU only says where and when. */
export class Splash {

	constructor( scene, rain, count = 420 ) {

		this.n = count; this.next = 0; this.rain = rain;
		const g = quad( count, rand( count ) );
		this.from = new THREE.InstancedBufferAttribute( new Float32Array( count * 4 ).fill( - 99 ), 4 ).setUsage( THREE.DynamicDrawUsage );
		this.vel = new THREE.InstancedBufferAttribute( new Float32Array( count * 4 ), 4 ).setUsage( THREE.DynamicDrawUsage );
		g.setAttribute( 'aFrom', this.from ); g.setAttribute( 'aVel', this.vel );
		this.mesh = new THREE.Mesh( g, new THREE.ShaderMaterial( { uniforms: rain.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
			vertexShader: common + `attribute vec4 aFrom, aVel; varying vec3 vC; varying vec2 vUv;
				void main() {
					float t = uTime - aFrom.w; vec3 v = aVel.xyz - vec3( 0.0, 9.8 * t, 0.0 ), p = aFrom.xyz + aVel.xyz * t - vec3( 0.0, 4.9 * t * t, 0.0 );
					vUv = vec2( position.x, position.y * 2.0 - 1.0 ); vC = vec3( 0.0 ); gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
					if ( t < 0.0 || t > 0.9 || p.y < aFrom.y - 0.02 ) return;
					float dist = distance( p, uCam ), s = aVel.w, ww = max( s, uPixel.x * dist * 0.6 );
					vC = dropLight( p + vec3( 0.0, 0.2, 0.0 ) ) * 5.5 * min( 1.0, s * s / ( ww * ww ) * 3.0 ) * smoothstep( 0.9, 0.5, t );
					vec3 d = normalize( v + vec3( 0.0, 1e-3, 0.0 ) ), side = normalize( cross( d, p - uCam ) );
					gl_Position = projectionMatrix * viewMatrix * vec4( p + d * vUv.y * ( ww + length( v ) * 0.007 ) + side * position.x * ww, 1.0 );
				}`,
			// water is clear: a drop is little more than its rim and the light it turns upside down
			fragmentShader: `varying vec3 vC; varying vec2 vUv; void main() { float r = dot( vUv, vUv ); if ( r >= 1.0 ) discard;
				float rim = smoothstep( 0.3, 0.8, r ) * smoothstep( 1.0, 0.8, r ), hi = smoothstep( 0.5, 0.0, distance( vUv, vec2( - 0.25, - 0.3 ) ) ); gl_FragColor = vec4( vC * ( 0.07 + 0.30 * rim + 0.85 * hi ), 1.0 ); }` } ) );
		this.mesh.name = 'rain:splash';
		// the sheet a sole presses out of the water: a crown that opens, tears into points and falls back
		const S = 48, N = 14, at = [], idx = [], c = new THREE.InstancedBufferGeometry();
		for ( let i = 0; i <= S; i ++ ) for ( let j = 0; j < 3; j ++ ) at.push( i / S, j / 2, 0 );
		for ( let i = 0; i < S; i ++ ) for ( let j = 0; j < 2; j ++ ) { const a = i * 3 + j, b = a + 3; idx.push( a, b, a + 1, b, b + 1, a + 1 ); }
		c.setAttribute( 'position', new THREE.Float32BufferAttribute( at, 3 ) ); c.setIndex( idx ); c.instanceCount = N;
		this.crowns = N; this.nextCrown = 0;
		this.cFrom = new THREE.InstancedBufferAttribute( new Float32Array( N * 4 ).fill( - 99 ), 4 ).setUsage( THREE.DynamicDrawUsage );
		this.cPush = new THREE.InstancedBufferAttribute( new Float32Array( N * 4 ), 4 ).setUsage( THREE.DynamicDrawUsage );
		c.setAttribute( 'aFrom', this.cFrom ); c.setAttribute( 'aPush', this.cPush );
		this.crown = new THREE.Mesh( c, new THREE.ShaderMaterial( { uniforms: rain.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
			vertexShader: common + `attribute vec4 aFrom, aPush; varying vec3 vC, vP; // aPush: x, z, strength, seed
				void main() {
					float s = aPush.z, t = uTime - aFrom.w, k = t / ( 0.13 + 0.15 * s ), a = position.x * 6.2831853;
					vC = vec3( 0.0 ); vP = vec3( 0.0 ); gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
					if ( k < 0.0 || k > 1.0 ) return;
					float tooth = 0.52 + 0.30 * sin( a * 17.0 + aPush.w * 40.0 + 1.6 * sin( a * 5.0 + aPush.w * 9.0 ) ) + 0.18 * sin( a * 6.0 - aPush.w * 23.0 );
					float ahead = 1.0 + 0.55 * dot( vec2( cos( a ), sin( a ) ), aPush.xy ), r = ( 0.050 + 0.15 * s ) * ( 0.40 + 0.75 * sqrt( k ) ) * ahead;
					float h = ( 0.020 + 0.105 * s ) * 4.0 * k * ( 1.0 - k ) * mix( 1.0, tooth, smoothstep( 0.0, 0.35, k ) ) * ahead, v = position.y;
					vec3 p = aFrom.xyz + vec3( cos( a ), 0.0, sin( a ) ) * ( r + v * v * h * 1.1 ) + vec3( 0.0, v * h, 0.0 );
					vC = dropLight( p + vec3( 0.0, 0.2, 0.0 ) ) * 4.0 * pow( 1.0 - k, 1.3 ); vP = vec3( a, v, k );
					gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
				}`,
			fragmentShader: `varying vec3 vC, vP; void main() {
				float rib = 0.5 + 0.5 * sin( vP.x * 41.0 + 2.0 * sin( vP.x * 9.0 ) ), torn = smoothstep( 0.15, 0.75, 0.5 + 0.5 * sin( vP.x * 23.0 + 3.0 * sin( vP.x * 5.0 ) ) + 0.6 - vP.z );
				gl_FragColor = vec4( vC * torn * ( 0.02 + 0.08 * rib * vP.y + ( 0.10 + 0.34 * rib ) * smoothstep( 0.55, 1.0, vP.y ) ), 1.0 ); }` } ) );
		this.crown.name = 'rain:crown';
		for ( const m of [ this.mesh, this.crown ] ) { m.frustumCulled = false; m.renderOrder = 11; m.layers.set( 2 ); m.userData.bake = { skip: true }; rain.group.add( m ); }

	}

	/** x, y, z; strength 0..1; dx, dz: which way the foot pushes the water */
	burst( x, y, z, strength = 0.5, dx = 0, dz = 0 ) {

		const n = Math.round( 10 + 62 * strength ), t = this.rain.uniforms.uTime.value, j = this.nextCrown, l = Math.max( 1, Math.hypot( dx, dz ) );
		this.cFrom.setXYZW( j, x, y + 0.004, z, t ); this.cPush.setXYZW( j, dx / l, dz / l, strength, Math.random() );
		this.nextCrown = ( j + 1 ) % this.crowns; this.cFrom.needsUpdate = this.cPush.needsUpdate = true;
		for ( let i = 0; i < n; i ++ ) {

			const a = ( i + Math.random() ) / n * Math.PI * 2, out = ( 0.35 + 0.95 * Math.random() ) * ( 0.4 + 0.9 * strength ), up = ( 0.4 + 1.9 * Math.random() * Math.random() ) * ( 0.5 + 1.15 * strength ), k = this.next;
			this.from.setXYZW( k, x + Math.cos( a ) * 0.05, y + 0.004, z + Math.sin( a ) * 0.05, t );
			this.vel.setXYZW( k, Math.cos( a ) * out + dx * 0.4, up, Math.sin( a ) * out + dz * 0.4, 0.0016 + 0.0060 * Math.random() * Math.random() * ( 0.6 + strength ) );
			this.next = ( k + 1 ) % this.n;

		}

		this.from.needsUpdate = this.vel.needsUpdate = true;

	}

}

/** Warm vapour over the oden and the steamer */
export class Steam {

	constructor( scene, spots, { T } ) {

		const n = 7, N = spots.length * n, seeds = new Float32Array( N * 4 ), pos = new Float32Array( N * 4 );
		spots.forEach( ( s, i ) => { for ( let j = 0; j < n; j ++ ) { const o = ( i * n + j ) * 4; seeds.set( [ Math.random(), Math.random(), j / n, s.rate ], o ); pos.set( [ s.position.x, s.position.y, s.position.z, s.size ], o ); } } );
		const g = quad( N, seeds );
		g.setAttribute( 'aPos', new THREE.InstancedBufferAttribute( pos, 4 ) );
		this.uniforms = { uTime: { value: 0 }, tNoise: { value: T.noise } };
		this.mesh = new THREE.Mesh( g, new THREE.ShaderMaterial( { uniforms: this.uniforms, transparent: true, depthWrite: false,
			vertexShader: `attribute vec4 aSeed, aPos; uniform float uTime; varying vec2 vUv; varying float vA; varying float vS;
				void main() { float k = fract( uTime * 0.22 + aSeed.z ); vUv = position.xy; vS = aSeed.x * 7.0 + aSeed.z;
					vA = smoothstep( 0.0, 0.2, k ) * smoothstep( 1.0, 0.35, k ) * aSeed.w;
					vec3 p = aPos.xyz + vec3( ( aSeed.x - 0.5 ) * aPos.w * 0.5 + 0.03 * sin( uTime * 0.9 + aSeed.y * 9.0 + k * 3.0 ), k * 0.42, ( aSeed.y - 0.5 ) * aPos.w * 0.9 );
					vec4 v = viewMatrix * vec4( p, 1.0 ); v.xy += vec2( position.x, position.y * 2.0 - 1.0 ) * ( 0.05 + 0.13 * k ) * ( 0.7 + aPos.w ); gl_Position = projectionMatrix * v; }`,
			fragmentShader: `uniform sampler2D tNoise; uniform float uTime; varying vec2 vUv; varying float vA; varying float vS;
				void main() { vec2 q = vec2( vUv.x, vUv.y * 2.0 - 1.0 ); float r = 1.0 - dot( q, q ); if ( r <= 0.0 ) discard;
					float n = texture2D( tNoise, q * 0.11 + vS + vec2( 0.0, - uTime * 0.02 ) ).r; float a = r * r * smoothstep( 0.35, 0.8, n ) * vA * 0.30; gl_FragColor = vec4( vec3( 0.86, 0.80, 0.72 ), a ); }` } ) );
		this.mesh.name = 'steam'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.layers.set( 2 ); this.mesh.userData.bake = { skip: true };
		scene.add( this.mesh );

	}

	update( dt ) { this.uniforms.uTime.value = ( this.uniforms.uTime.value + dt ) % 3600; }

}
