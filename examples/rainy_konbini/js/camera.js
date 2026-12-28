// The camera: follows her at shoulder height, keeps out of shelves and walls, and does the film shots.
import * as THREE from 'three';
import { clamp, damp, ease, lerp, smooth, wrap } from './util.js';

const SHOP = { x0: - 7.62, x1: 7.62, z0: - 11.55, z1: - 0.32, y1: 2.72 };
const DOOR = [ 2.55, 4.45 ], PORCH = 4.6; // the camera may follow her through the open door, from this far out
const LIFTS = [ 0, 0.15, 0.3, 0.45, 0.6, 0.75 ], BOOMS = [ 1, 0.82, 0.66, 0.52, 0.42 ], SWING = [ 0.35, - 0.35, 0.7, - 0.7, 1.05, - 1.05, 1.4, - 1.4 ];
const TURN = 0.40; // how far the camera steps to her side when she stands before something
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3( 0, 1, 0 );

export class Rig {

	constructor( world, gi = null ) {

		this.world = world;
		this.see = gi && { box: gi.uniforms.uSee.value, k: gi.uniforms.uSeeK.value, racks: world.colliders.filter( c => c.fade ).map( c => ( { c, k: 0 } ) ) };
		this.aim = null; // what she stands in front of
		this.camera = new THREE.PerspectiveCamera( 45, 1, 0.08, 220 );
		this.camera.layers.enable( 2 );
		this.yaw = Math.PI; this.pitch = 0.16; this.zoom = 1; this.dist = 4; this.boom = 4;
		this.target = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.look = new THREE.Vector3();
		this.fov = 45; this.inside = 0; this.idle = 9; this.shotNow = null; this.blend = 0; this.from = null;
		this.shake = 0; this.calm = false; this.time = 0; this.portrait = 0;
		this.hand = 1; this.flip = 1; // which side of the picture is hers: 1 = left, - 1 = right; flip follows hand
		this.turn = 0; // another angle than TURN for this one thing, and then from further round
		this.lift = 0; // looks down more steeply where shelves are in the way
		this.view = { up: 0, len: 1 }; // the place it has chosen between the shelves
		this.swing = 0; // where to turn when there is no room behind her at all
		this.wasZ = 0; this.limZ = 99; // how far towards the street it may be
		this.photoView = null; // { fov, roll } while she takes photographs
		this.cutNow = false; // the picture jumped: eyes adapt at once
		this.shift = 0; this._shift = 0; // moves the picture sideways without turning the camera, 1 = half its width

	}

	resize( w, h ) {

		this.camera.aspect = w / h;
		this.portrait = smooth( 1.15, 0.6, w / h );
		this.camera.updateProjectionMatrix();

	}

	/** stand behind her */
	snap( p, { yaw = p.yaw, pitch = p.inside ? 0.11 : 0.16 } = {} ) {

		this.yaw = yaw; this.pitch = pitch; this.shotNow = null; this.blend = 0; this.from = null; this.idle = 9; this.cutNow = true;
		this.inside = p.inside ? 1 : 0; this.flip = this.hand;
		this.target.set( p.x, p.y + this._height(), p.z );
		this.boom = this._dist();
		this._place( p, 0 );

	}

	_height() { return lerp( 1.32, 1.36, this.inside ); }
	_dist() { return lerp( 4.1 * lerp( 1, 1.22, this.portrait ), 2.35 * lerp( 1, 1.15, this.portrait ), this.inside ) * this.zoom; }

	/** look: { x, y, zoom } from the input, moving: is she being steered */
	follow( dt, p, look, moving ) {

		this.time += dt;
		if ( Math.abs( look.x ) + Math.abs( look.y ) > 1e-4 ) this.idle = 0; else this.idle += dt;
		this.yaw = wrap( this.yaw + look.x );
		this.pitch = clamp( this.pitch + look.y, - 0.30, 0.95 );
		if ( look.zoom ) this.zoom = clamp( this.zoom * Math.exp( look.zoom * 0.09 ), 0.5, 1.7 );
		this.inside = damp( this.inside, p.inside ? 1 : 0, 4, dt );
		this.flip = damp( this.flip, this.hand, 2.2, dt );
		// drift behind her when nobody holds the camera: never against her when she runs towards it
		if ( moving && this.idle > 0.9 && p.speed > 0.6 ) {

			const d = wrap( p.yaw - this.yaw ), k = Math.max( 0, Math.cos( d * 0.5 ) ) * smooth( 0.9, 2.2, this.idle );
			this.yaw = wrap( this.yaw + d * ( 1 - Math.exp( - 0.95 * k * Math.min( 1, p.speed / 3 ) * dt ) ) );
			this.pitch = damp( this.pitch, lerp( 0.13, 0.11, this.inside ), 0.35 * k, dt );

		}

		// she stands before something: step to her side, or she hides it
		if ( this.aim && ! moving && p.speed < 0.4 && this.idle > 0.7 ) {

			const x = this.aim.x - p.x, z = this.aim.z - p.z, to = Math.hypot( x, z ) > 0.3 ? Math.atan2( x, z ) : p.yaw, d = wrap( to + ( this.turn || TURN ) * this.hand * ( 1 - 0.5 * this.portrait ) - this.yaw );
			if ( Math.abs( d ) < ( this.turn ? 2.4 : 1.5 ) ) this.yaw = wrap( this.yaw + d * ( 1 - Math.exp( - 1.6 * smooth( 0.7, 1.7, this.idle ) * dt ) ) );

		}

		_a.set( p.x, p.y + this._height(), p.z );
		// a little behind in a run, exact when she stands
		this.target.x = damp( this.target.x, _a.x, 13, dt ); this.target.z = damp( this.target.z, _a.z, 13, dt ); this.target.y = damp( this.target.y, _a.y, 9, dt );
		this._place( p, dt );

	}

	_side() { return lerp( 0.32, 0.40, this.inside ) * this.flip * ( 1 - this.portrait ); }

	/** a point beside her at shoulder height, seen from behind at this yaw */
	_pivot( yaw, out ) { const side = this._side(); return out.set( this.target.x - Math.cos( yaw ) * side, this.target.y, this.target.z + Math.sin( yaw ) * side ); }

	/**
	 * The best place between the shelves: as far and as level as it can be while she is seen from the waist up.
	 * → its cost, or Infinity if there is none; this.view gets the angle and the length
	 */
	_among( p, yaw, view = null ) {

		const want = this._dist(), o = this._pivot( yaw, _c ), sx = - Math.sin( yaw ), sz = - Math.cos( yaw ), waist = p.y + 0.98;
		let cost = Infinity;
		for ( const up of LIFTS ) for ( const len of BOOMS ) {

			const c = ( 1 - len ) * 1.0 + up * 0.85 - ( view && view.up === up && view.len === len ? 0.05 : 0 );
			if ( c >= cost ) continue;
			const a = this.pitch + up, h = Math.cos( a ) * want * len, x = o.x + sx * h, y = o.y + Math.sin( a ) * want * len, z = o.z + sz * h;
			if ( y > SHOP.y1 || y < 0.2 || x < SHOP.x0 || x > SHOP.x1 || z < SHOP.z0 || z > SHOP.z1 && ! this._doorway( o.x + sx * h * ( o.z / ( o.z - z ) ) ) ) continue;
			if ( ! this._sees( x, y, z, o.x, o.y, o.z ) || ! this._sees( x, y, z, this.target.x, waist, this.target.z ) ) continue;
			cost = c;
			if ( view ) { this._up = up; this._len = len; }

		}

		if ( view && cost < Infinity ) { view.up = this._up; view.len = this._len; }
		return cost;

	}

	/** nothing solid between two points */
	_sees( x, y, z, tx, ty, tz ) {

		const dx = tx - x, dy = ty - y, dz = tz - z;
		for ( const c of this.world.colliders ) {

			if ( c.off || c.fade || c.maxY < 0.98 || c.maxY > 90 && c.limit ) continue;
			let t0 = 0, t1 = 1;
			for ( let i = 0; i < 3 && t0 < t1; i ++ ) {

				const v = i === 0 ? x : i === 1 ? z : y, d = i === 0 ? dx : i === 1 ? dz : dy;
				const a = i === 0 ? c.minX - 0.05 : i === 1 ? c.minZ - 0.05 : - 1, b = i === 0 ? c.maxX + 0.05 : i === 1 ? c.maxZ + 0.05 : c.maxY + 0.02;
				if ( Math.abs( d ) < 1e-6 ) { if ( v < a || v > b ) t0 = 2; continue; }
				const p = ( a - v ) / d, q = ( b - v ) / d;
				t0 = Math.max( t0, Math.min( p, q ) ); t1 = Math.min( t1, Math.max( p, q ) );

			}

			if ( t0 < t1 ) return false;

		}

		return true;

	}

	_place( p, dt ) {

		const want = this._dist(), room = p.inside ? this._among( p, this.yaw, this.view ) : Infinity, found = room < Infinity;
		// no room behind her at all: turn until there is some along the aisle
		if ( p.inside && dt && ( ! found || this.swing ) && this.idle > 0.35 && p.speed < 0.5 ) {

			if ( ! this.swing ) { let best = Infinity; for ( const d of SWING ) { const c = this._among( p, this.yaw + d ) + Math.abs( d ) * 0.3; if ( c < best ) { best = c; this.swing = d; } } }
			const step = this.swing * ( 1 - Math.exp( - 2.4 * dt ) );
			this.yaw = wrap( this.yaw + step ); this.swing -= step;
			if ( Math.abs( this.swing ) < 0.02 ) this.swing = 0;

		} else this.swing = 0;

		this._pivot( this.yaw, _b );
		const up = found ? this.view.up : 0;
		this.lift = dt ? damp( this.lift, up, up > this.lift ? 5.5 : 2.4, dt ) : up;
		const a = this.pitch + this.lift, cp = Math.cos( a ), dx = - Math.sin( this.yaw ) * cp, dy = Math.sin( a ), dz = - Math.cos( this.yaw ) * cp;
		const free = found ? want * this.view.len : this._free( _b, dx, dy, dz, want, p.inside );
		// in at once, out slowly: nothing may come between her and the camera
		this.boom = free < this.boom ? damp( this.boom, free, found ? 6 : 22, dt || 1 ) : damp( this.boom, free, 3.2, dt || 1 );
		if ( ! dt ) this.boom = free;
		this.pos.set( _b.x + dx * this.boom, Math.max( 0.16 + p.y * 0.5, _b.y + dy * this.boom ), _b.z + dz * this.boom );
		if ( p.inside ) {

			this.pos.x = clamp( this.pos.x, SHOP.x0, SHOP.x1 );
			// she has left the door behind and it is still out there: it slips in after her, it does not jump
			const lim = this._doorway( this.pos.x ) ? PORCH : SHOP.z1;
			if ( lim < this.limZ ) this.limZ = Math.min( this.limZ, Math.max( lim, this.wasZ ) );
			this.limZ = ! dt ? lim : lim < this.limZ ? damp( this.limZ, lim, 7, dt ) : Math.min( lim, this.limZ + 3 * dt );
			this.pos.z = clamp( this.pos.z, SHOP.z0, this.limZ );
			this.pos.y = Math.min( this.pos.y, SHOP.y1 );

		} else this.limZ = 99;

		this.wasZ = this.pos.z;
		this.look.copy( _b );
		const run = smooth( 2.4, 5, p.speed );
		this.fov = damp( this.fov, lerp( 46, 58, this.inside ) + run * 6 + this.portrait * 9, 4, dt || 9 );
		this._apply( this.pos, this.look, this.fov, 0, dt, this.target );

	}

	/** shelves dissolve while they stand between the camera and her, or around the camera; bicycles only right before the camera ( fade = metres ) */
	_dissolve( dt, cam, at ) {

		const S = this.see;
		if ( ! S ) return;
		const dx = at.x - cam.x, dz = at.z - cam.z, l = Math.hypot( dx, dz ) || 1, rx = dz / l * 0.30, rz = - dx / l * 0.30;
		for ( const r of S.racks ) {

			const { minX, maxX, minZ, maxZ } = r.c, inX = cam.x > minX - 0.13 && cam.x < maxX + 0.13, inZ = cam.z > minZ - 0.13 && cam.z < maxZ + 0.13;
			let hit = inX && inZ;
			for ( let i = - 1; i < 2 && ! hit; i ++ ) {

				let t0 = 0, t1 = 0.96;
				for ( const [ v, d, a, b ] of [ [ cam.x, dx + rx * i, minX, maxX ], [ cam.z, dz + rz * i, minZ, maxZ ] ] ) {

					if ( Math.abs( d ) < 1e-6 ) { if ( v < a || v > b ) t0 = 2; continue; }
					const p = ( a - v ) / d, q = ( b - v ) / d;
					t0 = Math.max( t0, Math.min( p, q ) ); t1 = Math.min( t1, Math.max( p, q ) );

				}

				hit = t0 < t1;

			}

			if ( hit && r.c.fade !== true ) hit = Math.hypot( Math.max( minX - cam.x, 0, cam.x - maxX ), Math.max( minZ - cam.z, 0, cam.z - maxZ ) ) < r.c.fade;

			r.k = ! dt || this.cutNow ? + hit : damp( r.k, + hit, hit ? 11 : 6, dt );
			if ( r.k < 0.01 && ! hit ) r.k = 0;

		}

		S.racks.sort( ( a, b ) => b.k - a.k );
		for ( let i = 0; i < 2; i ++ ) { const r = S.racks[ i ]; if ( ! r ) break; S.box[ i ].set( r.c.minX - 0.02, r.c.maxX + 0.02, r.c.minZ - 0.05, r.c.maxZ + 0.05 ); S.k.setComponent( i, r.k > 0.985 ? 1 : r.k ); }

	}

	_doorway( x ) { const d = this.world.door; return !! d && d.open > 0.55 && x > DOOR[ 0 ] && x < DOOR[ 1 ]; }

	/** how far a camera can go back along a ray before it hits something */
	_free( o, dx, dy, dz, want, inside ) {

		const pad = 0.16;
		let best = want;
		if ( inside ) {

			const lim = ( v, d, a, b ) => { if ( d > 1e-5 ) best = Math.min( best, ( b - v ) / d ); else if ( d < - 1e-5 ) best = Math.min( best, ( a - v ) / d ); };
			const out = dz > 1e-5 && this._doorway( o.x - o.z / dz * dx );
			lim( o.x, dx, SHOP.x0, SHOP.x1 ); lim( o.z, dz, SHOP.z0, out ? PORCH : SHOP.z1 ); lim( o.y, dy, 0.2, SHOP.y1 );

		} else if ( dz < 0 && Math.abs( o.x ) < 8.6 && o.z > 0 && ! this._doorway( o.x - o.z / dz * dx ) ) {

			// under the eave and in front of the glass
			best = Math.min( best, Math.max( 0.6, ( 0.34 - o.z ) / dz ) );

		}

		if ( ! inside && dy > 0 && o.z < 1.5 && Math.abs( o.x ) < 8.6 ) best = Math.min( best, ( 2.82 - o.y ) / dy );
		for ( const c of this.world.colliders ) {

			if ( c.off || c.fade || c.maxY < 1.05 || c.maxY > 90 && c.limit ) continue;
			let t0 = 0, t1 = best;
			for ( const [ v, d, a, b ] of [ [ o.x, dx, c.minX - pad, c.maxX + pad ], [ o.z, dz, c.minZ - pad, c.maxZ + pad ], [ o.y, dy, - 1, c.maxY + 0.06 ] ] ) {

				if ( Math.abs( d ) < 1e-6 ) { if ( v < a || v > b ) t0 = 1e9; continue; }
				const p = ( a - v ) / d, q = ( b - v ) / d;
				t0 = Math.max( t0, Math.min( p, q ) ); t1 = Math.min( t1, Math.max( p, q ) );

			}

			if ( t0 < t1 && t0 > 0.02 ) best = Math.min( best, t0 );

		}

		return Math.max( 0.55, best );

	}

	/**
	 * Film shot. { pos, look, fov, roll } → optional `to` with the same keys, in `time` seconds.
	 * pos/look: [x,y,z] or a function returning a Vector3 (to stay on a person). `blend`: seconds to glide in from where the camera is.
	 */
	shot( s ) {

		const cam = this.camera;
		if ( ! s.blend ) this.cutNow = true;
		this.from = s.blend ? { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, time: s.blend, t: 0 } : null;
		this.shotNow = { fov: 40, roll: 0, time: 6, ease: 'inout', dof: null, ...s, t: 0 };

	}

	/** give the camera back to the player, gliding */
	release( p, blend = 1.1, o = {} ) {

		const cam = this.camera, from = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, time: blend, t: 0 };
		this.snap( p, o );
		this.from = blend > 0 ? from : null; this.cutNow = ! ( blend > 0 );

	}

	/** photo mode: a free orbit around her, nothing moves by itself */
	photo( dt, p, look ) {

		const P = this.photoView;
		if ( ! P ) return this.follow( dt, p, look, false );
		this.time += dt;
		this.yaw = wrap( this.yaw + look.x );
		this.pitch = clamp( this.pitch + look.y, - 0.42, 1.1 );
		if ( look.zoom ) this.zoom = clamp( this.zoom * Math.exp( look.zoom * 0.09 ), 0.28, 2.6 );
		_b.set( p.x, p.y + lerp( 1.12, 1.25, smooth( 0.9, 0.4, this.zoom ) ), p.z );
		const cp = Math.cos( this.pitch ), dx = - Math.sin( this.yaw ) * cp, dy = Math.sin( this.pitch ), dz = - Math.cos( this.yaw ) * cp;
		const free = this._free( _b, dx, dy, dz, 4 * this.zoom * lerp( 1, 0.62, p.inside ? 1 : 0 ), p.inside );
		this.boom = damp( this.boom, free, 12, dt );
		this.pos.set( _b.x + dx * this.boom, Math.max( 0.14 + p.y, _b.y + dy * this.boom ), _b.z + dz * this.boom );
		if ( p.inside ) { this.pos.x = clamp( this.pos.x, SHOP.x0, SHOP.x1 ); this.pos.z = clamp( this.pos.z, SHOP.z0, SHOP.z1 ); this.pos.y = Math.min( this.pos.y, SHOP.y1 ); }
		this.look.copy( _b );
		this.fov = damp( this.fov, P.fov, 10, dt );
		this._apply( this.pos, this.look, this.fov, P.roll * Math.PI / 180, dt );

	}

	get busy() { return !! this.shotNow; }

	film( dt ) {

		const s = this.shotNow;
		if ( ! s ) return;
		this.time += dt; s.t += dt;
		const k = clamp( s.t / s.time ), e = s.ease === 'linear' ? k : s.ease === 'out' ? 1 - ( 1 - k ) * ( 1 - k ) : ease( k ), T = s.to || {};
		const get = ( v, out ) => typeof v === 'function' ? out.copy( v( s.t ) ) : out.fromArray( v );
		get( s.pos, this.pos ); get( s.look, this.look );
		if ( T.pos ) this.pos.lerp( get( T.pos, _a ), e );
		if ( T.look ) this.look.lerp( get( T.look, _a ), e );
		// tall screens see the same subject from the same side: open the lens
		const f = lerp( s.fov, T.fov ?? s.fov, e ), wide = this.portrait > 0 ? 2 * Math.atan( Math.tan( f * Math.PI / 360 ) * lerp( 1, 1.75, this.portrait ) ) * 180 / Math.PI : f;
		this.fov = wide;
		this._apply( this.pos, this.look, wide, lerp( s.roll, T.roll ?? s.roll, e ), dt );

	}

	_apply( pos, look, fov, roll, dt, who = look ) {

		const cam = this.camera;
		_m.lookAt( pos, look, _up ); _q.setFromRotationMatrix( _m );
		if ( roll ) _q.multiply( new THREE.Quaternion().setFromAxisAngle( _a.set( 0, 0, 1 ), roll ) );
		if ( ! this.calm ) { // a hand holds this camera

			const t = this.time, k = 0.0011 + this.shake * 0.006;
			_q.multiply( new THREE.Quaternion().setFromEuler( new THREE.Euler( k * ( Math.sin( t * 0.83 ) + 0.6 * Math.sin( t * 1.71 + 1 ) ), k * ( Math.sin( t * 0.61 + 2 ) + 0.5 * Math.sin( t * 1.37 ) ), k * 0.5 * Math.sin( t * 0.47 ) ) ) );

		}

		this.shake = damp( this.shake, 0, 3, dt || 0 );
		cam.position.copy( pos ); cam.quaternion.copy( _q );
		if ( this.from ) {

			const F = this.from;
			F.t += dt;
			const k = ease( clamp( F.t / F.time ) );
			cam.position.lerpVectors( F.p, pos, k ); cam.quaternion.slerpQuaternions( F.q, _q, k ); fov = lerp( F.fov, fov, k );
			if ( F.t >= F.time ) this.from = null;

		}

		if ( Math.abs( cam.fov - fov ) > 0.01 ) { cam.fov = fov; cam.updateProjectionMatrix(); }
		this._shift = dt && ! this.cutNow ? damp( this._shift, this.shift, 3, dt ) : this.shift;
		cam.projectionMatrix.elements[ 8 ] = - this._shift; cam.projectionMatrixInverse.copy( cam.projectionMatrix ).invert();
		cam.updateMatrixWorld();
		this._dissolve( dt, cam.position, who );

	}

}
