// Small tiling surfaces drawn once on canvases. Everything with print on it comes from the picture atlases instead.
import * as THREE from 'three';
import { canvasTex, rng } from './world_util.js';

function speckle( c, w, h, n, a, r, seed = 1, dark = true ) {

	const R = rng( seed );
	for ( let i = 0; i < n; i ++ ) {

		const v = dark && R() < 0.6 ? 0 : 255;
		c.fillStyle = `rgba(${ v },${ v },${ v },${ a * R() })`;
		const s = r * ( 0.4 + R() );
		c.fillRect( R() * w, R() * h, s, s );

	}

}

/** soft dark runs below edges: what twenty years of rain do to a wall */
function streaks( c, w, h, n, a, seed = 2 ) {

	const R = rng( seed );
	for ( let i = 0; i < n; i ++ ) {

		const x = R() * w, y = R() * h * 0.6, l = h * ( 0.15 + 0.5 * R() ), s = 1 + R() * 5;
		for ( const o of [ 0, - h ] ) {

			const g = c.createLinearGradient( 0, y + o, 0, y + l + o );
			g.addColorStop( 0, `rgba(20,18,14,${ a * R() })` );
			g.addColorStop( 1, 'rgba(20,18,14,0)' );
			c.fillStyle = g;
			c.fillRect( x, y + o, s, l );

		}

	}

}

function blotches( c, w, h, n, a, seed = 3, col = '30,28,24' ) {

	const R = rng( seed );
	for ( let i = 0; i < n; i ++ ) {

		const x = R() * w, y = R() * h, r = w * ( 0.05 + 0.2 * R() ), k = a * R();
		for ( const ox of [ - w, 0, w ] ) for ( const oy of [ - h, 0, h ] ) {

			if ( x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h ) continue;
			const g = c.createRadialGradient( x + ox, y + oy, 0, x + ox, y + oy, r );
			g.addColorStop( 0, `rgba(${ col },${ k })` );
			g.addColorStop( 1, `rgba(${ col },0)` );
			c.fillStyle = g;
			c.fillRect( x + ox - r, y + oy - r, r * 2, r * 2 );

		}

	}

}

/** tiling noise, 256²: r broad fbm, g fine fbm, b and a white noise. Data, not colour. */
function noiseTexture() {

	const N = 256, R = rng( 77 ), d = new Uint8Array( N * N * 4 );
	const layer = ( f0, oct ) => {

		const out = new Float32Array( N * N );
		let amp = 1, sum = 0;
		for ( let o = 0; o < oct; o ++, amp *= 0.5 ) {

			const f = f0 << o, g = Float32Array.from( { length: f * f }, R );
			sum += amp;
			for ( let y = 0; y < N; y ++ ) {

				const v = y * f / N, j = Math.floor( v ), b = v - j, sy = b * b * ( 3 - 2 * b ), j1 = ( j + 1 ) % f;
				for ( let x = 0; x < N; x ++ ) {

					const u = x * f / N, i = Math.floor( u ), a = u - i, sx = a * a * ( 3 - 2 * a ), i1 = ( i + 1 ) % f;
					out[ y * N + x ] += amp * ( ( g[ j * f + i ] * ( 1 - sx ) + g[ j * f + i1 ] * sx ) * ( 1 - sy ) + ( g[ j1 * f + i ] * ( 1 - sx ) + g[ j1 * f + i1 ] * sx ) * sy );

				}

			}

		}

		return out.map( v => v / sum );

	};

	const a = layer( 5, 4 ), b = layer( 24, 3 );
	for ( let i = 0; i < N * N; i ++ ) {

		d[ i * 4 ] = 255 * Math.min( 1, Math.max( 0, ( a[ i ] - 0.5 ) * 1.7 + 0.5 ) );
		d[ i * 4 + 1 ] = 255 * Math.min( 1, Math.max( 0, ( b[ i ] - 0.5 ) * 1.5 + 0.5 ) );
		d[ i * 4 + 2 ] = 255 * R(); d[ i * 4 + 3 ] = 255 * R();

	}

	const t = new THREE.DataTexture( d, N, N );
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
	t.generateMipmaps = true; t.needsUpdate = true;
	return t;

}

/** the stones in the asphalt, 0.64 m, 512²: r how light, g and b two random numbers per stone ( 128 = binder ). Data, not colour. */
function stoneTexture() {

	const N = 512, R = rng( 41 ), d = new Uint8Array( N * N * 4 );
	for ( let i = 0; i < N * N; i ++ ) { d[ i * 4 ] = 34 + 26 * R(); d[ i * 4 + 1 ] = d[ i * 4 + 2 ] = 128; d[ i * 4 + 3 ] = 255; }
	// from sand to 14 mm chippings: [ grid, smallest and largest radius in pixels, how many of the places are taken ]
	for ( const [ n, r0, r1, share ] of [ [ 128, 0.7, 1.7, 0.72 ], [ 64, 1.7, 3.0, 0.66 ], [ 34, 3.0, 5.2, 0.62 ] ] ) {

		for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) {

			if ( R() > share ) continue;
			const x = ( i + R() ) * N / n, y = ( j + R() ) * N / n, r = r0 + ( r1 - r0 ) * R() * R(), sx = 0.78 + 0.44 * R(), a = R() * Math.PI, ca = Math.cos( a ), sa = Math.sin( a ), p1 = R() * 7, p2 = R() * 7;
			const light = 78 + 92 * R() + ( R() < 0.06 ? 70 : 0 ), g = 255 * R(), b = 255 * R(), m = Math.ceil( r * 1.4 );
			for ( let v = - m; v <= m; v ++ ) for ( let u = - m; u <= m; u ++ ) {

				const px = Math.round( x ) + u, py = Math.round( y ) + v, dx = px - x, dy = py - y, qx = ( dx * ca + dy * sa ) / sx, qy = ( dy * ca - dx * sa ) * sx, t = Math.atan2( qy, qx );
				const q = r * ( 1 + 0.13 * Math.sin( 3 * t + p1 ) + 0.09 * Math.sin( 5 * t + p2 ) ) - Math.hypot( qx, qy );
				if ( q < - 0.3 ) continue;
				const k = Math.min( 1, q + 0.8 ), o = ( ( py + N ) % N * N + ( px + N ) % N ) * 4;
				d[ o ] += ( light * ( 0.72 + 0.28 * Math.min( 1, q / r * 2.4 ) ) - d[ o ] ) * k; d[ o + 1 ] = g; d[ o + 2 ] = b;

			}

		}

	}

	const t = new THREE.DataTexture( d, N, N );
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
	t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
	return t;

}

const grey = v => `rgb(${ v },${ v },${ v })`;

export function makeTextures( renderer ) {

	const aniso = Math.min( 8, renderer.capabilities.getMaxAnisotropy() );
	const tex = ( w, h, f, o = {} ) => canvasTex( w, h, f, { repeat: true, aniso, ...o } );
	const T = {};

	T.noise = noiseTexture();
	T.stone = stoneTexture();

	// cast concrete, 2 m
	T.concrete = tex( 512, 512, ( c, w, h ) => {

		c.fillStyle = grey( 206 ); c.fillRect( 0, 0, w, h );
		blotches( c, w, h, 60, 0.05, 4 );
		streaks( c, w, h, 40, 0.09, 5 );
		speckle( c, w, h, 9000, 0.12, 2, 6 );

	} );

	// small white wall tiles 95 × 45 mm, running bond, 0.8 m
	T.tile = tex( 512, 512, ( c, w, h ) => {

		c.fillStyle = grey( 148 ); c.fillRect( 0, 0, w, h );
		const R = rng( 11 ), nx = 8, ny = 16, tw = w / nx, th = h / ny;
		for ( let j = 0; j < ny; j ++ ) for ( let i = - 1; i < nx; i ++ ) {

			const x = i * tw + ( j & 1 ? tw / 2 : 0 ), y = j * th, v = 232 + R() * 18;
			const g = c.createLinearGradient( 0, y, 0, y + th );
			g.addColorStop( 0, grey( Math.min( 255, v + 6 ) ) ); g.addColorStop( 0.8, grey( v ) ); g.addColorStop( 1, grey( v - 26 ) );
			c.fillStyle = g;
			c.fillRect( x + 1.5, y + 1.5, tw - 3, th - 3 );
			if ( i === - 1 ) { c.fillRect( x + w + 1.5, y + 1.5, tw - 3, th - 3 ); }

		}

		streaks( c, w, h, 26, 0.12, 12 );

	} );

	// concrete block wall 400 × 200 mm, 1.6 m
	T.block = tex( 512, 512, ( c, w, h ) => {

		c.fillStyle = grey( 120 ); c.fillRect( 0, 0, w, h );
		const R = rng( 21 ), tw = w / 4, th = h / 8;
		for ( let j = 0; j < 8; j ++ ) for ( let i = - 1; i < 4; i ++ ) {

			c.fillStyle = grey( 176 + R() * 26 );
			for ( const o of [ 0, w ] ) c.fillRect( i * tw + ( j & 1 ? tw / 2 : 0 ) + 2 + o, j * th + 2, tw - 4, th - 4 );

		}

		speckle( c, w, h, 14000, 0.2, 2.4, 22 );
		blotches( c, w, h, 24, 0.3, 23, '24,30,22' );
		streaks( c, w, h, 90, 0.34, 24 );

	} );

	// interlocking pavers 200 × 100 mm, 1.2 m
	T.pave = tex( 512, 512, ( c, w, h ) => {

		c.fillStyle = grey( 84 ); c.fillRect( 0, 0, w, h );
		const R = rng( 31 ), tw = w / 6, th = h / 12;
		for ( let j = 0; j < 12; j ++ ) for ( let i = - 1; i < 6; i ++ ) {

			const v = 128 + R() * 44;
			c.fillStyle = `rgb(${ v },${ v * 0.985 },${ v * 0.96 })`;
			for ( const o of [ 0, w ] ) c.fillRect( i * tw + ( j & 1 ? tw / 2 : 0 ) + 1.5 + o, j * th + 1.5, tw - 3, th - 3 );

		}

		speckle( c, w, h, 16000, 0.22, 2, 32 );
		blotches( c, w, h, 20, 0.24, 33 );

	} );

	T.tactile = tex( 128, 128, ( c, w, h ) => {

		c.fillStyle = '#b89a3c'; c.fillRect( 0, 0, w, h );
		speckle( c, w, h, 900, 0.18, 3, 41 );
		for ( let j = 0; j < 5; j ++ ) for ( let i = 0; i < 5; i ++ ) {

			const x = ( i + 0.5 ) * w / 5, y = ( j + 0.5 ) * h / 5;
			c.fillStyle = 'rgba(40,30,0,.5)'; c.beginPath(); c.arc( x + 1, y + 1.6, 7.4, 0, 7 ); c.fill();
			c.fillStyle = '#d3b456'; c.beginPath(); c.arc( x, y, 6.6, 0, 7 ); c.fill();

		}

		c.strokeStyle = 'rgba(30,24,0,.5)'; c.strokeRect( 0, 0, w, h );

	} );

	// roller shutter, 0.72 m high repeat
	T.shutter = tex( 32, 256, ( c, w, h ) => {

		for ( let j = 0; j < 8; j ++ ) {

			const y = j * h / 8, g = c.createLinearGradient( 0, y, 0, y + h / 8 );
			g.addColorStop( 0, grey( 96 ) ); g.addColorStop( 0.12, grey( 214 ) ); g.addColorStop( 0.7, grey( 186 ) ); g.addColorStop( 1, grey( 120 ) );
			c.fillStyle = g; c.fillRect( 0, y, w, h / 8 );

		}

	} );

	// polished shop floor: 600 mm tiles, fine terrazzo, 1.2 m
	T.floor = tex( 1024, 1024, ( c, w, h ) => {

		const R = rng( 51 );
		for ( let j = 0; j < 2; j ++ ) for ( let i = 0; i < 2; i ++ ) {

			const v = 226 + R() * 9;
			c.fillStyle = `rgb(${ v },${ v - 3 },${ v - 10 })`;
			c.fillRect( i * w / 2, j * h / 2, w / 2, h / 2 );

		}

		for ( let i = 0; i < 15000; i ++ ) {

			const v = [ 170, 190, 248, 205, 150 ][ Math.floor( R() * 5 ) ];
			c.fillStyle = `rgba(${ v },${ v - 4 },${ v - 14 },${ 0.2 + 0.4 * R() })`;
			const s = 1 + R() * 3.4;
			c.fillRect( R() * w, R() * h, s, s );

		}

		c.fillStyle = 'rgba(96,90,80,.55)';
		for ( const k of [ 0, 0.5 ] ) { c.fillRect( k * w - 1.5, 0, 3, h ); c.fillRect( 0, k * h - 1.5, w, 3 ); }

	} );

	// ceiling boards 0.45 × 0.9 m with a fine punch pattern, 0.9 m
	T.ceil = tex( 256, 256, ( c, w, h ) => {

		c.fillStyle = grey( 240 ); c.fillRect( 0, 0, w, h );
		const R = rng( 61 );
		c.fillStyle = 'rgba(90,90,90,.35)';
		for ( let i = 0; i < 1500; i ++ ) c.fillRect( R() * w, R() * h, 1.2, 1.2 );
		c.fillStyle = 'rgba(70,72,76,.55)';
		c.fillRect( 0, 0, w, 1.6 ); c.fillRect( 0, 0, 1.6, h ); c.fillRect( w / 2, 0, 1.6, h );

	} );

	// light oak laminate, 1 m, grain along u
	T.wood = tex( 512, 256, ( c, w, h ) => {

		c.fillStyle = 'rgb(214,190,156)'; c.fillRect( 0, 0, w, h );
		const R = rng( 71 );
		for ( let i = 0; i < 260; i ++ ) {

			const y = R() * h, a = 0.05 + 0.16 * R();
			c.strokeStyle = R() < 0.7 ? `rgba(120,84,50,${ a })` : `rgba(250,232,200,${ a })`;
			c.lineWidth = 0.6 + R() * 1.8;
			c.beginPath(); c.moveTo( 0, y );
			const k = R() * 5;
			for ( let x = 0; x <= w; x += 32 ) c.lineTo( x, y + Math.sin( x / w * Math.PI * 2 + k ) * 3 );
			c.stroke();

		}

	} );

	// soft round spot for contact shadows, glows and the like (white, falls off to black)
	T.soft = canvasTex( 128, 128, ( c, w ) => {

		const im = c.createImageData( w, w );
		for ( let y = 0; y < w; y ++ ) for ( let x = 0; x < w; x ++ ) {

			const r = Math.min( 1, Math.hypot( x - 63.5, y - 63.5 ) / 63 ), v = 255 * Math.pow( 1 - r * r, 2 );
			im.data.set( [ v, v, v, 255 ], ( y * w + x ) * 4 );

		}

		c.putImageData( im, 0, 0 );

	} );

	// drops on the shop window: rg = normal, b = body, a = coverage (drawn as many little lenses with short trails)
	T.drops = tex( 512, 512, ( c, w, h ) => {

		const im = c.createImageData( w, h ), d = im.data, R = rng( 81 );
		for ( let i = 0; i < d.length; i += 4 ) { d[ i ] = d[ i + 1 ] = 128; d[ i + 2 ] = 0; d[ i + 3 ] = 255; }
		const dot = ( cx, cy, rx, ry, k ) => {

			for ( let y = - Math.ceil( ry ); y <= ry; y ++ ) for ( let x = - Math.ceil( rx ); x <= rx; x ++ ) {

				const u = x / rx, v = y / ry, q = u * u + v * v;
				if ( q > 1 ) continue;
				const o = ( ( ( cy + y + h * 2 | 0 ) % h ) * w + ( cx + x + w * 2 | 0 ) % w ) * 4;
				d[ o ] = 128 + 120 * u * k; d[ o + 1 ] = 128 - 120 * v * k; d[ o + 2 ] = Math.max( d[ o + 2 ], 255 * Math.min( 1, ( 1 - q ) * 2.2 ) );

			}

		};

		for ( let i = 0; i < 900; i ++ ) dot( R() * w, R() * h, 0.8 + R() * 1.3, 0.8 + R() * 1.4, 0.8 );
		for ( let i = 0; i < 120; i ++ ) { const r = 1.8 + R() * 2.4; dot( R() * w, R() * h, r, r * 1.15, 1 ); }
		for ( let i = 0; i < 20; i ++ ) {

			let x = R() * w, y = R() * h;
			const n = 20 + R() * 70;
			for ( let k = 0; k < n; k ++ ) { x += ( R() - 0.5 ) * 0.9; dot( x, y + k * 1.6, 1.1, 1.3, 0.55 ); }
			dot( x, y + n * 1.6, 3.4, 4.4, 1 );

		}

		c.putImageData( im, 0, 0 );

	}, { srgb: false } );

	return T;

}
