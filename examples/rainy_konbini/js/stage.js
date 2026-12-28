// Everything that makes the picture: world, baked light, water, weather, camera film. The game puts actors on it.
import * as THREE from 'three';
import { GI } from './gi.js';
import { loadWorld } from './world.js';
import { Mirror, Wet } from './wet.js';
import { Sky, captureEnvironment } from './sky.js';
import { Rain, Splash, Steam } from './rain.js';
import { Post } from './post.js';

export const QUALITY = {
	low: { dpr: 1, mirror: 0.34, mirrorMax: 300, samples: 2, levels: 5 },
	medium: { dpr: 1.35, mirror: 0.45, mirrorMax: 480, samples: 4, levels: 6 },
	high: { dpr: 2, mirror: 0.5, mirrorMax: 720, samples: 4, levels: 6 }
};

const SKY = [ 0.014, 0.0175, 0.0225 ];
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _c = Array.from( { length: 6 }, () => new THREE.Color() );
const _key = new THREE.Color(), _avg = new THREE.Color(), _sky = new THREE.Color(), _gnd = new THREE.Color(), _rim = new THREE.Color();
const lum = c => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

export class Stage {

	static async load( { canvas, quality = 'high', onProgress = () => {} } ) {

		const s = new Stage();
		s.quality = quality; s.q = QUALITY[ quality ];
		const r = s.renderer = new THREE.WebGLRenderer( { canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false } );
		r.toneMapping = THREE.NoToneMapping;
		r.info.autoReset = false;
		s.scene = new THREE.Scene();
		s.scene.matrixWorldAutoUpdate = true;
		onProgress( 0.05, 'light' );
		s.gi = await GI.load();
		onProgress( 0.15, 'world' );
		s.world = await loadWorld( s.scene, { renderer: r, quality, gi: s.gi, onProgress: k => onProgress( 0.15 + k * 0.55, 'world' ) } );
		const w = s.world, T = w.textures, M = w.materials;
		s.sky = new Sky( s.scene, { T, flash: s.gi.uniforms.uFlash } );
		s.mirror = new Mirror( { scale: s.q.mirror, maxHeight: s.q.mirrorMax } );
		s.wet = new Wet( { T, mirror: s.mirror, quality } );
		for ( const [ m, kind ] of [ [ M.out.asphalt, 'asphalt' ], [ M.out.line, 'paint' ], [ M.out.road, 'paint' ], [ M.out.pave, 'pave' ], [ M.out.tactile, 'pave' ], [ M.out.curb, 'pave' ], [ M.in.floor, 'floor' ] ] ) s.wet.patch( m, kind );
		const ground = new Set( [ M.out.asphalt, M.out.line, M.out.road, M.out.pave, M.out.tactile, M.out.curb, M.in.floor ] );
		s.scene.traverse( o => { if ( o.isMesh && ground.has( o.material ) ) { o.layers.set( 2 ); o.renderOrder = 1; } } ); // last of the solid things: its shader is the dearest, so only what stays visible is drawn
		s.mirror.boost = [ [ M.L.lamp, 2.2 ], [ M.L.soffit, 1.8 ], [ M.L.fascia, 0.5 ], [ M.L.vending, 1.2 ], [ M.L.ceiling, 1.5 ] ];
		s.rain = new Rain( s.scene, { quality, gi: s.gi, T } );
		s.splash = new Splash( s.scene, s.rain, quality === 'low' ? 160 : 420 );
		s.steam = new Steam( s.scene, w.steam, { T } );
		s.post = new Post( r, { T, samples: s.q.samples, levels: s.q.levels } );
		s.time = 0; s.rainLevel = 1; s.flash = 0; s.reduceFlash = false; s._deep = false; s._twins = [];
		return s;

	}

	/** picture quality can change at any time; what is loaded stays loaded */
	setQuality( quality ) {

		if ( quality === this.quality ) return;
		this.quality = quality; this.q = QUALITY[ quality ];
		this.mirror.scale = this.q.mirror; this.mirror.maxHeight = this.q.mirrorMax;
		this.post.setSamples( this.q.samples ); this.wet.setQuality( quality );

	}

	/** Reflections of the place itself, taken once everything stands. */
	captureEnv() {

		const { renderer, scene, world } = this, M = world.materials;
		this.rain.group.visible = false;
		const inside = captureEnvironment( renderer, scene, new THREE.Vector3( 2.7, 1.5, - 3.4 ), 256 );
		const outside = captureEnvironment( renderer, scene, new THREE.Vector3( 0.6, 1.5, 5.2 ), 256 );
		this.rain.group.visible = true;
		for ( const m of M.all.out ) { m.envMap = outside; m.needsUpdate = true; }
		for ( const m of M.all.in ) { m.envMap = inside; m.needsUpdate = true; }
		for ( const m of M.glass ) { m.envMap = outside; m.needsUpdate = true; }
		this.env = { inside, outside };

	}

	resize( w, h, dpr = 1 ) {

		const k = Math.min( dpr, this.q.dpr ) * ( this.scale || 1 );
		this.renderer.setPixelRatio( k ); this.renderer.setSize( w, h, false );
		const W = Math.max( 2, Math.floor( w * k ) ), H = Math.max( 2, Math.floor( h * k ) );
		this.width = W; this.height = H;
		this.mirror.setSize( W, H ); this.post.setSize( W, H );

	}

	/** brief sheet lightning: strength 0..1 */
	lightning( strength ) { this.flash = Math.max( this.flash, strength * ( this.reduceFlash ? 0.18 : 1 ) ); }

	update( dt, player, { cover = null, points = null } = {} ) {

		this.time += dt;
		this.world.update( dt, this.time, player );
		this.sky.update( dt );
		this.steam.update( dt );
		this.flash *= Math.exp( - 7 * dt );
		if ( this.flash < 0.002 ) this.flash = 0;
		const f = this.flash * ( 0.75 + 0.25 * Math.sin( this.time * 61 ) );
		// the glow of the clouds is always there, lightning comes on top
		this.gi.uniforms.uFlash.value.set( SKY[ 0 ] + 0.34 * f, SKY[ 1 ] + 0.40 * f, SKY[ 2 ] + 0.50 * f );
		this._rain = { level: this.rainLevel, cover, points };
		this._dt = dt;

	}

	render( camera, { dof = null, mirror = true } = {} ) {

		const r = this.renderer;
		r.info.reset();
		this.sky.mesh.position.setFromMatrixPosition( camera.matrixWorld );
		this.wet.uniforms.uRainLevel.value = this.rainLevel;
		this.wet.update( this._dt || 0, r, this.scene, camera, mirror );
		this.rain.update( this._dt || 0, camera, this.height, this._rain );
		this._dt = 0;
		this._clear( !! dof );
		this.post.render( this.scene, camera, this.time, { dof } );

	}

	/**
	 * Builds all shaders now, for the target that they are drawn to, with those of the things that come later. Otherwise the
	 * picture stops for a moment when a taxi comes, when she buys a can, when the lens blur starts.
	 */
	async warm( camera, later = [] ) {

		const r = this.renderer;
		this._clear( true );
		this.scene.add( ...later );
		r.setRenderTarget( this.post.hdr );
		const ready = [ r.compileAsync( this.scene, camera ), ...this.post.warm() ];
		r.setRenderTarget( null );
		this.scene.remove( ...later );
		this._clear( false );
		await Promise.all( ready ).catch( () => {} );

	}

	/** The lens blur goes by depth, and clear vinyl leaves none: while it is on, the umbrella also draws into the depth. */
	_clear( on ) {

		if ( ! on && ! this._deep ) return;
		this._deep = on;
		this.scene.traverse( o => {

			if ( ! o.isMesh || o.material.name !== 'umbrellaVinyl' ) return;
			let t = o.userData.deep;
			if ( ! t ) {

				const a = o.material, m = new a.constructor();
				Object.assign( m, { name: 'umbrellaDepth', vertexShader: a.vertexShader, fragmentShader: a.fragmentShader, defines: a.defines, uniforms: a.uniforms, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, colorWrite: false, depthWrite: true } );
				t = o.userData.deep = new THREE.Mesh( o.geometry, m );
				t.frustumCulled = o.frustumCulled; t.renderOrder = o.renderOrder + 1; t.layers.mask = o.layers.mask;
				this._twins.push( [ o, t ] );

			}

			t.visible = on;

		} );
		for ( const [ o, t ] of this._twins.splice( 0 ) ) o.add( t );

	}

	/**
	 * Light for a drawn figure at a place, from the bake: what comes from above and below, the strongest side as key,
	 * and what stands behind the figure as seen by the camera as an edge light. `lift` keeps a figure readable in the dark.
	 */
	lightToon( light, position, camera, { height = 1.1, lift = 1, flash = 1 } = {} ) {

		const c = this.gi.sampleCube( _p.copy( position ).setY( position.y + height ), _c );
		const F = this.gi.uniforms.uFlash.value;
		for ( const q of c ) { q.r += F.x * flash; q.g += F.y * flash; q.b += F.z * flash; }
		c.forEach( ( q, i ) => light.uniforms.uCube.value[ i ].copy( q ) );
		// order: +x −x +y −y +z −z
		const X = lum( c[ 0 ] ) - lum( c[ 1 ] ), Y = lum( c[ 2 ] ) - lum( c[ 3 ] ), Z = lum( c[ 4 ] ) - lum( c[ 5 ] );
		_d.set( X, 0.45 * Math.abs( Y ) + 0.25 * Math.hypot( X, Z ) + 1e-4, Z ).normalize();
		const wx = _d.x * _d.x, wy = _d.y * _d.y, wz = _d.z * _d.z, a = c[ X > 0 ? 0 : 1 ], b = c[ 2 ], e = c[ Z > 0 ? 4 : 5 ];
		_key.setRGB( a.r * wx + b.r * wy + e.r * wz, a.g * wx + b.g * wy + e.g * wz, a.b * wx + b.b * wy + e.b * wz );
		_avg.setRGB( 0, 0, 0 );
		for ( const q of c ) { _avg.r += q.r / 6; _avg.g += q.g / 6; _avg.b += q.b / 6; }
		const m = 0.018 * lift;
		_sky.setRGB( _avg.r * 0.55 + c[ 2 ].r * 0.25 + m * 0.85, _avg.g * 0.55 + c[ 2 ].g * 0.25 + m, _avg.b * 0.55 + c[ 2 ].b * 0.25 + m * 1.25 );
		_gnd.setRGB( _avg.r * 0.45 + c[ 3 ].r * 0.35 + m * 0.75, _avg.g * 0.45 + c[ 3 ].g * 0.35 + m * 0.85, _avg.b * 0.45 + c[ 3 ].b * 0.35 + m );
		_key.r = Math.max( 0, _key.r * 1.15 - _avg.r * 0.35 ); _key.g = Math.max( 0, _key.g * 1.15 - _avg.g * 0.35 ); _key.b = Math.max( 0, _key.b * 1.15 - _avg.b * 0.35 );
		// edge light: what the figure hides from the camera
		_r.setFromMatrixPosition( camera.matrixWorld ).sub( _p ).multiplyScalar( - 1 ).setY( 0 ).normalize();
		const rx = _r.x * _r.x, rz = _r.z * _r.z, f = c[ _r.x > 0 ? 0 : 1 ], g = c[ _r.z > 0 ? 4 : 5 ];
		_rim.setRGB( f.r * rx + g.r * rz, f.g * rx + g.g * rz, f.b * rx + g.b * rz ).multiplyScalar( 1.6 );
		_rim.r += m; _rim.g += m * 1.15; _rim.b += m * 1.5;
		_r.y = 0.35;
		light.set( { ambientSky: _sky, ambientGround: _gnd, keyDir: _d, keyColor: _key, rimDir: _r, rimColor: _rim } );
		return light;

	}

}
