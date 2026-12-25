// Where she goes: walking, running, sliding along things, getting wet.
import { clamp, damp, wrap } from './util.js';

const R = 0.28;
export const SPEED = { walk: 1.45, run: 3.1, sprint: 5.0, inside: 1.75 };

export class Player {

	constructor( world ) {

		this.world = world;
		this.x = 0; this.z = 0; this.y = 0; this.yaw = Math.PI; // yaw 0 looks towards +z
		this.vx = 0; this.vz = 0; this.speed = 0; this.turn = 0;
		this.wet = 0; this.wetSum = 0; this.wetTime = 0; this.distance = 0; this.umbrella = 1; this.want = true;
		this.face = null; // yaw to turn to while standing
		this.path = null; // scripted walk: { x, z, speed, yaw, done }

	}

	place( x, z, yaw ) {

		this.x = x; this.z = z; this.yaw = yaw; this.vx = this.vz = this.speed = this.turn = 0;
		this.y = this.world.groundHeight( x, z ); this.path = null; this.face = null;
		this.jumped = true; // hair and clothes start from rest

	}

	get inside() { return this.world.isInside( this.x, this.z ); }
	get covered() { return this.inside || this.world.underEave( this.x, this.z ); }

	/** walk somewhere on her own → Promise */
	walkTo( x, z, { speed = SPEED.walk, yaw = null, near = 0.06, limit = 9 } = {} ) {

		this.path?.done( false );
		return new Promise( done => { this.path = { x, z, speed, yaw, near, left: limit, done }; } );

	}

	stop() { const p = this.path; this.path = null; p?.done( false ); }

	/** wish: { x, z } direction in the world with length 0..1, sprint */
	update( dt, wish, sprint, hasUmbrella, rain ) {

		const inside = this.inside;
		let wx = wish.x, wz = wish.z, top = inside ? SPEED.inside : sprint ? SPEED.sprint : SPEED.run;
		const P = this.path;
		if ( P ) {

			const dx = P.x - this.x, dz = P.z - this.z, d = Math.hypot( dx, dz );
			P.left -= dt;
			if ( d < P.near || P.left < 0 ) { this.path = null; if ( P.yaw !== null ) this.face = P.yaw; P.done( true ); wx = wz = 0; }
			else { const k = Math.min( 1, d / ( 0.12 + P.speed * 0.16 ) ); wx = dx / d * k; wz = dz / d * k; top = P.speed; }

		}

		const m = Math.hypot( wx, wz );
		let target = 0;
		if ( m > 0.02 ) {

			// a small tilt of the stick walks, a full one runs
			target = P ? top * m : inside ? top * m : m < 0.55 ? SPEED.walk * m / 0.55 : SPEED.walk + ( top - SPEED.walk ) * ( m - 0.55 ) / 0.45;
			if ( ! P ) this.face = null;

		}

		// she speeds up quicker than she stops when she runs, and leans into turns
		const ax = m > 0.02 ? wx / m * target : 0, az = m > 0.02 ? wz / m * target : 0;
		const rate = target > this.speed ? 7.5 : 9.5;
		this.vx = damp( this.vx, ax, rate, dt ); this.vz = damp( this.vz, az, rate, dt );
		const ox = this.x, oz = this.z;
		this._slide( this.vx * dt, this.vz * dt );
		const mx = this.x - ox, mz = this.z - oz, moved = Math.hypot( mx, mz );
		if ( dt > 0 ) {

			const v = moved / dt;
			// what a wall takes away is gone
			if ( v < Math.hypot( this.vx, this.vz ) * 0.6 ) { this.vx = damp( this.vx, mx / dt, 18, dt ); this.vz = damp( this.vz, mz / dt, 18, dt ); }
			this.speed = damp( this.speed, v, 16, dt );

		}

		this.distance += moved;
		let goal = this.yaw;
		if ( this.speed > 0.12 && m > 0.02 ) goal = Math.atan2( this.vx, this.vz ); else if ( this.face !== null ) goal = this.face;
		const d = wrap( goal - this.yaw ), limit = ( this.speed > 0.12 ? 9.5 - this.speed * 0.6 : 4.2 ) * dt, step = clamp( d * ( 1 - Math.exp( - 11 * dt ) ), - limit, limit );
		this.yaw = wrap( this.yaw + step );
		this.turn = dt > 0 ? damp( this.turn, step / dt, 10, dt ) : 0;
		const gy = this.world.groundHeight( this.x, this.z );
		this.y = damp( this.y, gy, 16, dt );

		// rain
		const open = hasUmbrella && this.umbrella > 0.6, cover = this.covered ? 1 : open ? 0.975 - 0.05 * Math.min( 1, this.speed / 5 ) : 0;
		if ( rain > 0.02 && ! this.covered ) this.wet += ( 1 - cover ) * rain * 0.075 * dt;
		this.wet = clamp( this.wet - ( this.inside ? 0.004 : 0 ) * dt, 0, 1 );
		this.wetSum = Math.max( this.wetSum, this.wet );

	}

	_slide( dx, dz ) {

		const n = Math.max( 1, Math.ceil( Math.hypot( dx, dz ) / 0.12 ) );
		for ( let i = 0; i < n; i ++ ) {

			this.x += dx / n; this.z += dz / n;
			for ( let pass = 0; pass < 2; pass ++ ) for ( const c of this.world.colliders ) {

				if ( c.off || c.maxY < 0.13 ) continue;
				const qx = clamp( this.x, c.minX, c.maxX ), qz = clamp( this.z, c.minZ, c.maxZ ), ex = this.x - qx, ez = this.z - qz, d2 = ex * ex + ez * ez;
				if ( d2 >= R * R ) continue;
				if ( d2 > 1e-9 ) { const d = Math.sqrt( d2 ), k = ( R - d ) / d; this.x += ex * k; this.z += ez * k; continue; }
				// centre inside the box: leave through the nearest side
				const l = this.x - c.minX + R, r = c.maxX + R - this.x, b = this.z - c.minZ + R, f = c.maxZ + R - this.z, s = Math.min( l, r, b, f );
				if ( s === l ) this.x -= l; else if ( s === r ) this.x += r; else if ( s === b ) this.z -= b; else this.z += f;

			}

		}

	}

}
