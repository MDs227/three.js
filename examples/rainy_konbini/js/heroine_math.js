// Small numeric helpers for the heroine modules.

export const TAU = Math.PI * 2, RAD = Math.PI / 180;
export const clamp = ( x, a, b ) => x < a ? a : x > b ? b : x;
export const lerp = ( a, b, t ) => a + ( b - a ) * t;
export const smooth = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); };
export const smoother = x => { const t = clamp( x, 0, 1 ); return t * t * t * ( t * ( 6 * t - 15 ) + 10 ); };
export const wrap = a => a - TAU * Math.round( a / TAU );
/** frame-rate independent approach factor */
export const ease = ( rate, h ) => 1 - Math.exp( - rate * h );

export function mulberry( seed ) {

	return () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul( seed ^ seed >>> 15, 1 | seed ); t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t; return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296; };

}

/** damped spring, stable for any step (implicit in both terms) */
export class Spring {

	constructor( w, z, x = 0 ) { this.w = w; this.z = z; this.x = x; this.v = 0; }
	step( target, h ) {

		const w2 = this.w * this.w, d = 1 / ( 1 + 2 * this.z * this.w * h + w2 * h * h );
		this.v = ( this.v + h * w2 * ( target - this.x ) ) * d;
		this.x += this.v * h;
		return this.x;

	}
	set( x ) { this.x = x; this.v = 0; }

}
