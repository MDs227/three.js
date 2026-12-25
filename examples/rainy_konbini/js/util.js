// Small numeric helpers.
export const TAU = Math.PI * 2;
export const clamp = ( v, a = 0, b = 1 ) => v < a ? a : v > b ? b : v;
export const lerp = ( a, b, t ) => a + ( b - a ) * t;
export const damp = ( a, b, k, dt ) => a + ( b - a ) * ( 1 - Math.exp( - k * dt ) );
export const wrap = a => { a = ( a + Math.PI ) % TAU; return ( a < 0 ? a + TAU : a ) - Math.PI; };
export const smooth = ( a, b, v ) => { const t = clamp( ( v - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); };
export const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow( - 2 * t + 2, 3 ) / 2;
export const easeOut = t => 1 - Math.pow( 1 - t, 3 );
export const pick = a => a[ Math.floor( Math.random() * a.length ) ];
