import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadBytes } from './assets.js';

// The taxi of 月見交通 that drives past in the rain, and the kei wagon parked in the lot.
// Models: tools/build_props.py → assets/taxi.glb, assets/kei.glb. +x is forward, the origin is on the ground.

const LANE = { near: 14.6, far: 19.4 }; // keep left: heading +x the left-hand side is −z
const CRUISE = 11, PASSING = 7.6; // m/s on the open road and next to somebody at the kerb
const NOSE = 2.4, WHEEL_R = 0.312, REAR = 1.27, TRACK = 0.73;
const START = 74, END = 80;

const RUNNING = 0.30, BRAKING = 1.25; // tail lamp emissive strength
const SPOT = 185;

const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
const approach = ( a, b, rate, dt ) => a + ( b - a ) * ( 1 - Math.exp( - rate * dt ) );

/** Things that only add light or shade: not mirrored, not baked. */
function effect( o, order = 5 ) {

	o.layers.set( 2 );
	o.userData.bake = { skip: true };
	o.renderOrder = order;
	return o;

}

// ---------------------------------------------------------------- models

// Pictures are decoded straight from the file: a sandboxed page may not fetch the blob URLs GLTFLoader would make.
const inlineImages = parser => ( {
	name: 'EXT_texture_webp',
	async loadTexture( index ) {

		const def = parser.json.textures[ index ];
		const image = parser.json.images[ def.extensions ? def.extensions.EXT_texture_webp.source : def.source ];
		const data = await parser.getDependency( 'bufferView', image.bufferView );
		const bitmap = await createImageBitmap( new Blob( [ data ], { type: image.mimeType } ), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } );
		const t = new THREE.Texture( bitmap );
		t.flipY = false;
		t.anisotropy = 8;
		t.needsUpdate = true;
		return t;

	}
} );

// How strongly each surface mirrors its surroundings: a hint for gi.patch( m, { spec: m.userData.spec } ), which dims
// reflections in dark places. Wet lacquer and glass should keep theirs.
const SPEC = { paint: 2.6, paint2: 1.8, glass: 3, chrome: 2, black: 1.6, plate: 1.2 };

async function parse( bytes ) {

	const buffer = ArrayBuffer.isView( bytes ) ? bytes.buffer.slice( bytes.byteOffset, bytes.byteOffset + bytes.byteLength ) : bytes;
	const root = ( await new GLTFLoader().register( inlineImages ).parseAsync( buffer, '' ) ).scene;
	const materials = new Set();
	root.traverse( o => {

		if ( ! o.isMesh ) return;
		materials.add( o.material );
		o.material.userData.spec = SPEC[ o.material.name ] || 1;
		o.castShadow = o.material.name !== 'glass';
		if ( o.material.name === 'glass' ) {

			o.material.depthWrite = false;
			o.renderOrder = 2;

		}

	} );
	return { root, materials: [ ...materials ] };

}

/** One mesh per material, in the space of root. A car that never moves needs no separate wheels. */
function mergeStatic( root ) {

	const sets = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
	root.updateMatrixWorld( true );
	const inverse = root.matrixWorld.clone().invert(), m = new THREE.Matrix4();
	root.traverse( o => {

		if ( o.isMesh ) sets.set( o.material, [ ...( sets.get( o.material ) || [] ), o ] );

	} );
	const group = new THREE.Group();
	for ( const [ material, meshes ] of sets ) {

		const n = meshes.reduce( ( s, o ) => s + o.geometry.attributes.position.count, 0 );
		const size = { position: 3, normal: 3, color: 3, uv: 2 }, out = {}, index = [];
		for ( const k in size ) if ( meshes[ 0 ].geometry.attributes[ k ] ) out[ k ] = new Float32Array( n * size[ k ] );
		let base = 0;
		for ( const o of meshes ) {

			const g = o.geometry;
			m.multiplyMatrices( inverse, o.matrixWorld );
			nm.getNormalMatrix( m );
			for ( const k in out ) {

				const a = g.attributes[ k ];
				for ( let i = 0; i < a.count; i ++ ) {

					v.set( a.getX( i ), a.getY( i ), size[ k ] > 2 ? a.getZ( i ) : 0 );
					if ( k === 'position' ) v.applyMatrix4( m );
					if ( k === 'normal' ) v.applyMatrix3( nm ).normalize();
					const j = ( base + i ) * size[ k ];
					out[ k ][ j ] = v.x;
					out[ k ][ j + 1 ] = v.y;
					if ( size[ k ] > 2 ) out[ k ][ j + 2 ] = v.z;

				}

			}

			for ( let i = 0; i < g.index.count; i ++ ) index.push( base + g.index.getX( i ) );
			base += g.attributes.position.count;

		}

		const g = new THREE.BufferGeometry();
		for ( const k in out ) g.setAttribute( k, new THREE.BufferAttribute( out[ k ], size[ k ] ) );
		g.setIndex( index );
		const mesh = new THREE.Mesh( g, material );
		mesh.name = material.name;
		mesh.castShadow = meshes[ 0 ].castShadow;
		mesh.renderOrder = meshes[ 0 ].renderOrder;
		group.add( mesh );

	}

	return group;

}

// ---------------------------------------------------------------- light and shade that is only painted

function picture( w, h, alpha ) {

	const d = new Uint8Array( w * h * 4 ).fill( 255 );
	for ( let y = 0; y < h; y ++ ) for ( let x = 0; x < w; x ++ ) d[ ( y * w + x ) * 4 + 3 ] = 255 * clamp( alpha( ( x + 0.5 ) / w * 2 - 1, ( y + 0.5 ) / h * 2 - 1 ), 0, 1 );
	const t = new THREE.DataTexture( d, w, h );
	t.minFilter = t.magFilter = THREE.LinearFilter;
	t.needsUpdate = true;
	return t;

}

const glowPicture = () => picture( 64, 64, ( x, y ) => {

	const r = Math.hypot( x, y );
	return Math.max( 0, Math.exp( - r * r * 5 ) * 0.6 + 0.4 / ( 1 + 60 * r * r ) - 0.0105 );

} );

const haloPicture = () => picture( 128, 128, ( x, y ) => {

	const r2 = x * x + y * y;
	return Math.max( 0, 0.30 * Math.exp( - r2 * 16 ) + 0.66 / ( 1 + 110 * r2 ) - 0.006 ) * clamp( ( 1 - r2 ) * 3, 0, 1 );

} );

/** Soft dark patch that ties a car to the ground. */
function contactShadow( length, width, opacity ) {

	const L = length + 0.9, W = width + 0.9;
	const map = picture( 96, 48, ( x, y ) => {

		const dx = Math.max( 0, Math.abs( x ) * L / 2 - length / 2 + 0.30 ), dy = Math.max( 0, Math.abs( y ) * W / 2 - width / 2 + 0.26 );
		const e = clamp( 1 - Math.hypot( dx, dy ) / 0.72, 0, 1 );
		return e * e * ( 3 - 2 * e );

	} );
	const m = new THREE.Mesh( new THREE.PlaneGeometry( L, W ).rotateX( - Math.PI / 2 ), new THREE.MeshBasicMaterial( { color: 0x000000, map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 } ) );
	m.name = 'contact shadow';
	m.position.y = 0.008;
	return effect( m, 1 );

}

/** The two head lamp beams, visible in the rain: open cones that are brightest where one looks along the light. */
function beams() {

	const parts = [];
	for ( const z of [ - 0.6, 0.6 ] ) parts.push( new THREE.CylinderGeometry( 1.25, 0.075, 9, 20, 6, true ).rotateZ( - Math.PI / 2 ).translate( 4.5, 0, 0 ).rotateZ( - 0.045 ).translate( 2.26, 0.71, z ) );
	const pos = parts.flatMap( g => [ ...g.attributes.position.array ] ), nor = parts.flatMap( g => [ ...g.attributes.normal.array ] );
	const n = parts[ 0 ].attributes.position.count, idx = parts.flatMap( ( g, k ) => [ ...g.index.array ].map( i => i + k * n ) );
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setIndex( idx );
	const material = new THREE.ShaderMaterial( {
		name: 'beams', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
		uniforms: { uColor: { value: new THREE.Color( 1.0, 0.88, 0.68 ) }, uGain: { value: 0 } },
		vertexShader: /* glsl */`
			varying float vU;
			varying vec3 vN, vV;
			void main() {
				vU = clamp( ( position.x - 2.26 ) / 9.0, 0.0, 1.0 );
				vec4 mv = modelViewMatrix * vec4( position, 1.0 );
				vN = normalMatrix * normal;
				vV = - mv.xyz;
				gl_Position = projectionMatrix * mv;
			}`,
		fragmentShader: /* glsl */`
			uniform vec3 uColor;
			uniform float uGain;
			varying float vU;
			varying vec3 vN, vV;
			void main() {
				float d = length( vV ), k = abs( dot( normalize( vN ), vV / d ) );
				float a = k * k * k * pow( 1.0 - vU, 2.0 ) / ( 0.06 + vU ) * smoothstep( 0.4, 2.5, d );
				gl_FragColor = vec4( uColor, a * uGain );
				#include <tonemapping_fragment>
				#include <colorspace_fragment>
			}`
	} );
	const mesh = new THREE.Mesh( g, material );
	mesh.name = 'beams';
	return effect( mesh, 7 );

}

/** Water thrown up by the rear tyres: one draw call of camera-facing quads, lit red by the tail lamps. */
class Spray {

	constructor( scene, count = 150 ) {

		this.n = count;
		this.p = Array.from( { length: count }, () => ( { life: 0, span: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, grow: 0, a: 0, wait: 0 } ) );
		this.next = 0;
		this.debt = 0;
		const g = new THREE.InstancedBufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - 1, - 1, 0, 1, - 1, 0, 1, 1, 0, - 1, 1, 0 ], 3 ) );
		g.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
		this.at = new THREE.InstancedBufferAttribute( new Float32Array( count * 4 ), 4 ).setUsage( THREE.DynamicDrawUsage );
		this.tint = new THREE.InstancedBufferAttribute( new Float32Array( count * 4 ), 4 ).setUsage( THREE.DynamicDrawUsage );
		g.setAttribute( 'at', this.at );
		g.setAttribute( 'tint', this.tint );
		g.instanceCount = 0;
		this.mesh = effect( new THREE.Mesh( g, new THREE.ShaderMaterial( {
			name: 'spray', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
			vertexShader: /* glsl */`
				attribute vec4 at, tint;
				varying vec2 p;
				varying vec4 c;
				void main() {
					p = position.xy;
					c = tint;
					vec4 mv = modelViewMatrix * vec4( at.xyz, 1.0 );
					c.a *= smoothstep( 0.3, 1.2, - mv.z );
					// mist is drawn out along the road, which makes a trail of single puffs
					vec2 road = ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xy;
					float l = length( road );
					road = l > 0.001 ? road / l : vec2( 1.0, 0.0 );
					vec2 o = position.xy * at.w;
					o.x *= 1.0 + 1.8 * l * step( 0.05, at.w );
					mv.xy += road * o.x + vec2( - road.y, road.x ) * o.y;
					gl_Position = projectionMatrix * mv;
				}`,
			fragmentShader: /* glsl */`
				varying vec2 p;
				varying vec4 c;
				void main() {
					float r = dot( p, p );
					if ( r > 1.0 ) discard;
					gl_FragColor = vec4( c.rgb, c.a * ( 1.0 - r ) * ( 1.0 - r ) );
					#include <tonemapping_fragment>
					#include <colorspace_fragment>
				}`
		} ) ), 8 );
		this.mesh.name = 'spray';
		this.mesh.frustumCulled = false;
		this.mesh.visible = false;
		scene.add( this.mesh );

	}

	/** car: position, dir; v: speed; brake: 0…1 */
	update( dt, x, z, dir, v, brake ) {

		this.debt += v > 2.5 ? dt * Math.min( 1, v / 9 ) * 190 : 0;
		while ( this.debt >= 1 ) {

			this.debt --;
			const q = this.p[ this.next = ( this.next + 1 ) % this.n ], side = Math.random() < 0.5 ? - 1 : 1, mist = Math.random() < 0.55;
			// spread over the time step, or the trail would come in puffs
			const age = Math.random() * dt;
			q.wait = dt - age;
			q.x = x - dir * ( REAR + 0.18 + Math.random() * 0.12 + v * age );
			q.z = z + side * ( TRACK + ( Math.random() - 0.5 ) * 0.2 );
			q.y = 0.05 + Math.random() * 0.10;
			// thrown backwards by the tyre, but still carried along by the car
			q.vx = dir * v * ( mist ? 0.45 : 0.30 - Math.random() * 0.30 );
			q.vz = side * ( 0.2 + Math.random() * ( mist ? 0.7 : 1.5 ) );
			q.vy = ( mist ? 0.5 : 0.9 ) + Math.random() * ( mist ? 0.6 : 1.7 );
			q.span = q.life = mist ? 0.55 + Math.random() * 0.5 : 0.22 + Math.random() * 0.28;
			q.size = mist ? 0.13 : 0.007 + Math.random() * 0.010;
			q.grow = mist ? 0.62 : 0;
			q.a = mist ? 0.019 : 0.34;

		}

		let k = 0;
		const A = this.at.array, C = this.tint.array;
		for ( const q of this.p ) {

			if ( q.life <= 0 ) continue;
			const h = Math.max( 0, dt - q.wait );
			q.wait = 0;
			q.life -= h;
			const drag = Math.exp( - ( q.grow ? 2.2 : 0.6 ) * h );
			q.vx *= drag;
			q.vz *= drag;
			q.vy = q.vy * drag - ( q.grow ? 0.8 : 9.8 ) * h;
			q.x += q.vx * h;
			q.y = Math.max( 0.01, q.y + q.vy * h );
			q.z += q.vz * h;
			q.size += q.grow * h;
			const u = clamp( q.life / q.span, 0, 1 ), behind = ( x - q.x ) * dir - 2.3;
			const red = ( 0.35 + 0.30 * brake ) * Math.exp( - Math.max( 0, behind ) * 0.55 ) * ( behind > - 0.25 ? 1 : 0.2 );
			A[ k * 4 ] = q.x; A[ k * 4 + 1 ] = Math.max( q.y, q.size * 0.9 ); A[ k * 4 + 2 ] = q.z; A[ k * 4 + 3 ] = q.size;
			C[ k * 4 ] = 0.40 + red * 0.55; C[ k * 4 + 1 ] = 0.50 - red * 0.43; C[ k * 4 + 2 ] = 0.62 - red * 0.56; C[ k * 4 + 3 ] = q.a * u * Math.min( 1, ( 1 - u ) * 8 );
			k ++;

		}

		this.mesh.geometry.instanceCount = k;
		this.mesh.visible = k > 0;
		this.at.needsUpdate = this.tint.needsUpdate = true;

	}

	clear() {

		for ( const q of this.p ) q.life = 0;
		this.mesh.visible = false;

	}

}

// ---------------------------------------------------------------- taxi

export class Taxi {

	/** Resolves when the car can drive. bytes: taxi.glb as ArrayBuffer or Uint8Array. */
	static async load( scene, sound, { bytes } = {} ) {

		const taxi = new Taxi( scene, sound, { taxi: bytes } );
		await taxi.ready;
		return taxi;

	}

	/** The model is parsed in the background ( `ready` ); until then no car comes. Without assets.taxi the file is fetched. */
	constructor( scene, sound, assets = {} ) {

		this.sound = sound;
		this.enabled = true; // false: no car comes by itself; call() still works
		this.onPass = null; // ( { direction, distance, speed } ) => {}, when it draws level with the player
		this.materials = []; // every MeshStandardMaterial of the car
		this.lamps = {}; // head, tail, roof: materials
		this.wheels = [];

		this.mesh = new THREE.Group();
		this.mesh.name = 'taxi';
		this.mesh.visible = false;
		this.chassis = new THREE.Group(); // everything that rides on the springs
		this.mesh.add( this.chassis );
		scene.add( this.mesh );

		// The only real light. It always stays in the scene, dark while no car is there: a changing number of lights
		// would make three.js compile every material again.
		this.spot = new THREE.SpotLight( 0xfff0d8, 0, 40, 0.50, 0.95, 1.5 );
		this.spot.name = 'taxi head lamps';
		scene.add( this.spot, this.spot.target );

		const glow = glowPicture(), halo = haloPicture();
		this.shadow = contactShadow( 4.7, 1.7, 0.72 );
		this.tailGlow = effect( new THREE.Mesh( new THREE.PlaneGeometry( 4.2, 3.4 ).rotateX( - Math.PI / 2 ), new THREE.MeshBasicMaterial( { map: glow, color: new THREE.Color( 1, 0.045, 0.02 ), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } ) ), 3 );
		this.tailGlow.name = 'tail glow';
		this.tailGlow.position.set( - 3.25, 0.014, 0 );
		this.mesh.add( this.shadow, this.tailGlow );
		this.beams = beams();
		this.chassis.add( this.beams );
		this.halos = [ - 0.592, 0.592 ].map( z => {

			const s = effect( new THREE.Sprite( new THREE.SpriteMaterial( { map: halo, color: new THREE.Color( 1, 0.9, 0.72 ), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } ) ), 9 );
			s.userData.lamp = new THREE.Vector3( 2.28, 0.714, z );
			this.chassis.add( s );
			return s;

		} );
		this.spray = new Spray( scene );

		this.active = false;
		this.timer = 6;
		this.queued = 0;
		this.dir = 1;
		this.x = 0;
		this.z = LANE.near;
		this.v = 0;
		this.a = 0;
		this.travelled = 0;
		this.pitch = 0;
		this.pitchV = 0;
		this.brake = 0;
		this.honked = false;
		this.passed = false;
		this.holding = false; // stopping, or standing, for somebody in the lane
		this._light = { position: new THREE.Vector3(), color: new THREE.Color( 1, 0.94, 0.82 ), intensity: 1.4, radius: 7 };
		this._right = new THREE.Vector3();
		this._q = new THREE.Quaternion();
		this._up = new THREE.Vector3( 0, 0, 1 );
		this.isReady = false;
		this.ready = this._build( assets.taxi );

	}

	async _build( bytes ) {

		const { root, materials } = await parse( bytes || await loadBytes( 'taxi.glb' ) );
		this.materials.push( ...materials );
		for ( const m of materials ) if ( m.name.startsWith( 'lamp_' ) ) this.lamps[ m.name.slice( 5 ) ] = m;
		for ( const k of [ 'wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR' ] ) {

			const w = root.getObjectByName( k );
			w.userData.rest = w.quaternion.clone();
			this.wheels.push( w );
			this.mesh.add( w );

		}

		this.chassis.add( root );
		this.isReady = true;

	}

	get position() {

		return this.mesh.position;

	}

	/** Sends one car right now, even while `enabled` is false. direction: 1 → +x in the near lane, − 1 → −x in the far
	 * lane. from: metres before x = 0 where it starts. If one is on the road already, the next follows after it (→ false). */
	call( direction = Math.random() < 0.5 ? 1 : - 1, { from = START } = {} ) {

		if ( this.active || ! this.isReady ) {

			this.queued = Math.sign( direction ) || 1;
			return false;

		}

		this.queued = 0;
		this.active = true;
		this.dir = direction < 0 ? - 1 : 1;
		this.z = this.dir > 0 ? LANE.near : LANE.far;
		this.x = - from * this.dir;
		this.v = CRUISE;
		this.a = this.pitch = this.pitchV = this.brake = 0;
		this.honked = this.passed = this.holding = false;
		this.mesh.visible = true;
		this.mesh.rotation.y = this.dir > 0 ? 0 : Math.PI;
		return true;

	}

	/** Light that travels with the car, for things that are lit by hand (rain). null while the road is empty. */
	lightInfo() {

		if ( ! this.active ) return null;
		this._light.position.set( this.x + this.dir * 4, 1, this.z );
		return this._light;

	}

	/** ( dt, t, playerPos, camera ); the older order ( dt, playerPos, camera ) works as well. */
	update( dt, t, playerPos, camera ) {

		if ( typeof t !== 'number' ) [ playerPos, camera ] = [ t, playerPos ];
		if ( ! this.active ) {

			if ( this.enabled ) this.timer -= dt;
			if ( this.queued ) this.call( this.queued );
			else if ( this.timer <= 0 ) this.call();
			if ( ! this.active ) {

				if ( this.spray.mesh.visible ) this.spray.update( dt, this.x, this.z, this.dir, 0, 0 );
				if ( this.sound ) this.sound.carPass( 0, 1e3, 0 );
				return;

			}

		}

		dt = Math.min( dt, 0.1 );

		// ---- driver: how fast may I go?
		const ahead = ( playerPos.x - this.x ) * this.dir, aside = Math.abs( playerPos.z - this.z ), street = playerPos.y < 0.5;
		let target = CRUISE;
		if ( street && aside < 4.6 && ahead > - 4 && ahead < 30 ) target = PASSING; // somebody at the kerb: ease off
		const inLane = street && aside < 1.8 && ahead > 0 && ahead < 26;
		let want = clamp( ( target - this.v ) * ( target < this.v ? 5 : 1.2 ), - 2.4, 2.2 );
		if ( inLane ) {

			// brake no harder than it takes to stop in front of her, and stay there until the lane is free
			const gap = Math.max( 0.02, ahead - NOSE - 1.6 ), need = this.v * this.v / ( 2 * gap );
			if ( need > 2.8 ) this.holding = true;
			else if ( gap > 9 ) this.holding = false;
			if ( this.holding ) want = this.v > 0 ? - clamp( need * 1.06, 1.6, 9.5 ) : 0;
			if ( ! this.honked && ahead < 15 ) {

				this.honked = true;
				if ( this.sound ) this.sound.horn( this._pan( camera ).pan );

			}

		} else this.holding = false;

		this.a = approach( this.a, want, want < this.a ? 14 : 3.5, dt );
		this.v = Math.max( 0, this.v + this.a * dt );
		if ( this.holding && this.v < 0.12 ) this.v = 0;
		if ( this.v === 0 && this.a < 0 ) this.a = approach( this.a, 0, 20, dt );
		// whoever jumps in front of the bumper is not run over
		if ( inLane && ahead - NOSE < 0.45 ) this.v = 0;
		this.x += this.v * this.dir * dt;
		this.travelled += this.v * dt;
		const now = ( playerPos.x - this.x ) * this.dir;
		if ( ! this.passed && now <= 0 ) {

			this.passed = true;
			if ( this.onPass && ahead > 0 ) this.onPass( { direction: this.dir, distance: aside, speed: this.v } );

		}

		// ---- body on its springs: dives under braking, settles with one small nod
		const w = 8.5, load = clamp( this.a * 0.0042, - 0.034, 0.012 );
		const steps = Math.max( 1, Math.ceil( dt / 0.02 ) );
		for ( let i = 0, h = dt / steps; i < steps; i ++ ) {

			this.pitchV += ( w * w * ( load - this.pitch ) - 2 * 0.38 * w * this.pitchV ) * h;
			this.pitch += this.pitchV * h;

		}

		const road = Math.min( 1, this.v / 8 ), s = this.travelled;
		this.mesh.position.set( this.x, 0, this.z );
		this.chassis.rotation.set( ( Math.sin( s * 0.9 ) + Math.sin( s * 2.3 + 1 ) * 0.5 ) * 0.0016 * road, 0, this.pitch );
		this.chassis.position.y = Math.sin( s * 1.7 ) * 0.003 * road - Math.abs( this.pitch ) * 0.25;
		this._q.setFromAxisAngle( this._up, - ( this.travelled / WHEEL_R ) % ( Math.PI * 2 ) );
		for ( const o of this.wheels ) o.quaternion.copy( o.userData.rest ).premultiply( this._q );

		// ---- lamps
		const braking = this.a < - 0.9 || this.v < 0.3;
		this.brake = approach( this.brake, braking ? 1 : 0, 22, dt );
		if ( this.lamps.tail ) this.lamps.tail.emissiveIntensity = RUNNING + ( BRAKING - RUNNING ) * this.brake;
		const away = Math.abs( this.x ), there = clamp( ( END - away ) / 14, 0, 1 );
		this.tailGlow.material.opacity = ( 0.07 + 0.10 * this.brake ) * there;
		const c = Math.cos( this.pitch ), si = Math.sin( this.pitch );
		this.spot.intensity = SPOT * there;
		this.spot.position.set( this.x + this.dir * 2.42, 0.72 + si * 2.3, this.z );
		this.spot.target.position.set( this.x + this.dir * 2.42 + this.dir * 11.6 * c, 0.72 + si * 2.3 - 1.22 + si * 11.6, this.z );
		this._glare( camera, there );

		this.spray.update( dt, this.x, this.z, this.dir, this.v, this.brake );

		if ( this.sound && camera ) {

			const { pan, distance } = this._pan( camera );
			this.sound.carPass( pan, distance, this.v );

		}

		if ( this.x * this.dir > END ) this._leave();

	}

	/** Halo of the lamps, for whoever looks into them. */
	_glare( camera, there ) {

		const gain = this.beams.material.uniforms.uGain;
		gain.value = 0.0105 * there;
		if ( ! camera ) return;
		const dx = camera.position.x - ( this.x + this.dir * 2.4 ), dz = camera.position.z - this.z, dy = camera.position.y - 0.7;
		const d = Math.hypot( dx, dy, dz ), face = clamp( dx * this.dir / Math.max( d, 0.01 ), 0, 1 );
		const k = there * Math.exp( - d * d * 0.00016 ) * ( 0.05 + 0.95 * Math.pow( face, 1.6 ) );
		gain.value *= 1 - 0.85 * face * face; // looking into the lamps the halo takes over
		for ( const s of this.halos ) {

			// a little towards the camera, so that it stays centred on the lamp without being cut by the bodywork
			s.position.copy( s.userData.lamp );
			s.position.x += dx * this.dir / d * 0.4;
			s.position.y += dy / d * 0.4;
			s.position.z += dz * this.dir / d * 0.4;
			s.material.opacity = 0.62 * k;
			s.scale.setScalar( 0.55 + 0.75 * k + 0.02 * d );

		}

	}

	_pan( camera ) {

		if ( ! camera ) return { pan: 0, distance: 1e3 };
		const dx = this.x - camera.position.x, dz = this.z - camera.position.z, distance = Math.hypot( dx, dz );
		this._right.set( 1, 0, 0 ).applyQuaternion( camera.quaternion );
		return { pan: ( dx * this._right.x + dz * this._right.z ) / Math.max( 1, distance ), distance };

	}

	_leave() {

		this.active = false;
		this.mesh.visible = false;
		this.spot.intensity = 0;
		this.timer = 14 + Math.random() * 14;

	}

}

// ---------------------------------------------------------------- kei wagon

/** Parks the kei wagon with its centre at x, z; yaw 0 looks towards +x. Resolves to the Group, which carries `materials`
 * and `size` ( length, width, height in metres ). One mesh per material, named after it; the lamps are off. */
export async function placeKeiCar( scene, bytes, { x = 0, z = 0, yaw = 0, y = 0 } = {} ) {

	const { root, materials } = await parse( bytes || await loadBytes( 'kei.glb' ) );
	const car = mergeStatic( root );
	car.name = 'kei car';
	car.materials = materials;
	car.size = { length: 3.4, width: 1.48, height: 1.75 };
	car.shadow = contactShadow( 3.4, 1.48, 0.78 );
	car.add( car.shadow );
	car.position.set( x, y, z );
	car.rotation.y = yaw;
	scene.add( car );
	return car;

}
