// Everything heard in the game is made here at load time: no recordings, no downloads.
//   kitchen()    the DSP. Self-contained on purpose: its source text is also what the worker runs
//   SCORE        the composition, written out note by note
//   SoundScape   graph, places, one-shots and the music player

export function kitchen( SR ) {

	const { PI, sin, cos, tan, exp, log, pow, sqrt, abs, asin, min, max, round, floor } = Math;
	const TAU = PI * 2;

	// ---- small tools

	let seed = 1;
	function rnd() { // mulberry32

		seed = seed + 0x6D2B79F5 | 0;
		let t = Math.imul( seed ^ seed >>> 15, 1 | seed );
		t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t;
		return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296;

	}

	const rr = ( a, b ) => a + ( b - a ) * rnd();
	const lr = ( a, b ) => a * pow( b / a, rnd() );
	const nz = () => rnd() * 2 - 1;
	const gauss = () => sqrt( - 2 * log( 1 - rnd() ) ) * cos( TAU * rnd() );
	const dB = v => pow( 10, v / 20 );
	const hz = m => 440 * pow( 2, ( m - 69 ) / 12 );
	const buf = s => new Float32Array( round( s * SR ) );
	const noise = s => {

		const x = buf( s );
		for ( let i = 0; i < x.length; i ++ ) x[ i ] = nz();
		return x;

	};

	const mul = ( x, g ) => {

		for ( let i = 0; i < x.length; i ++ ) x[ i ] *= g;
		return x;

	};

	const mix = ( out, x, g = 1, at = 0 ) => {

		for ( let i = 0, m = min( x.length, out.length - at ); i < m; i ++ ) out[ at + i ] += g * x[ i ];
		return out;

	};

	// Filters work in place. A loop is run through twice, the first lap only settles the state, so its end meets its start.
	function bq( x, type, f, q = 0.7071, gain = 0, loop = false ) {

		const w = TAU * min( f, SR * 0.47 ) / SR, c = cos( w ), al = sin( w ) / ( 2 * q ), A = pow( 10, gain / 40 );
		let b0, b1, b2, a0 = 1 + al, a1 = - 2 * c, a2 = 1 - al;
		if ( type === 'lp' ) b1 = 1 - c, b0 = b2 = b1 / 2;
		else if ( type === 'hp' ) b1 = - 1 - c, b0 = b2 = - b1 / 2;
		else if ( type === 'bp' ) b0 = al, b1 = 0, b2 = - al;
		else if ( type === 'pk' ) b0 = 1 + al * A, b1 = a1, b2 = 1 - al * A, a0 = 1 + al / A, a2 = 1 - al / A;
		else { // 'ls' and 'hs' shelves

			const s = type === 'ls' ? 1 : - 1, r = 2 * sqrt( A ) * al;
			b0 = A * ( A + 1 - s * ( A - 1 ) * c + r );
			b1 = s * 2 * A * ( A - 1 - s * ( A + 1 ) * c );
			b2 = A * ( A + 1 - s * ( A - 1 ) * c - r );
			a0 = A + 1 + s * ( A - 1 ) * c + r;
			a1 = - s * 2 * ( A - 1 + s * ( A + 1 ) * c );
			a2 = A + 1 + s * ( A - 1 ) * c - r;

		}

		b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
		const n = x.length;
		let z1 = 0, z2 = 0;
		for ( let lap = loop ? 0 : 1; lap < 2; lap ++ ) for ( let i = lap ? 0 : max( 0, n - SR ); i < n; i ++ ) {

			const v = x[ i ], y = b0 * v + z1;
			z1 = b1 * v - a1 * y + z2;
			z2 = b2 * v - a2 * y;
			if ( lap ) x[ i ] = y;

		}

		return x;

	}

	function lp1( x, f, loop = false, high = false ) {

		const k = 1 - exp( - TAU * f / SR ), n = x.length;
		let y = 0;
		for ( let lap = loop ? 0 : 1; lap < 2; lap ++ ) for ( let i = lap ? 0 : max( 0, n - SR ); i < n; i ++ ) {

			y += k * ( x[ i ] - y );
			if ( lap ) x[ i ] = high ? x[ i ] - y : y;

		}

		return x;

	}

	const hp1 = ( x, f, loop ) => lp1( x, f, loop, true );

	// white → pink, −3 dB per octave (Kellet)
	function pink( x, loop ) {

		let a = 0, b = 0, c = 0;
		const n = x.length;
		for ( let lap = loop ? 0 : 1; lap < 2; lap ++ ) for ( let i = lap ? 0 : max( 0, n - SR ); i < n; i ++ ) {

			const w = x[ i ];
			a = 0.99765 * a + w * 0.0990460;
			b = 0.96300 * b + w * 0.2965164;
			c = 0.57000 * c + w * 1.0526913;
			if ( lap ) x[ i ] = ( a + b + c + w * 0.1848 ) * 0.25;

		}

		return x;

	}

	// attack/decay in place
	function env( x, att, tau, hold = 0 ) {

		const a = max( 1, att * SR ), h = a + hold * SR, k = exp( - 1 / ( tau * SR ) );
		let g = 1;
		for ( let i = 0; i < x.length; i ++ ) {

			if ( i < a ) x[ i ] *= 0.5 - 0.5 * cos( PI * i / a );
			else if ( i > h ) x[ i ] *= ( g *= k );

		}

		return x;

	}

	// last few ms to zero, so no buffer ever ends on a step
	function tail( ch, s = 0.01 ) {

		for ( const x of ch ) for ( let i = 0, n = min( x.length, round( s * SR ) ); i < n; i ++ ) x[ x.length - 1 - i ] *= i / n;
		return ch;

	}

	// slow random curve around 1 that closes on itself
	function drift( n, rate, depth ) {

		const T = n / SR, m = max( 3, round( T * rate ) ), w = [];
		for ( let k = 1; k <= m; k ++ ) w.push( [ TAU * k / n, rnd() * TAU, gauss() / sqrt( m ) ] );
		return i => {

			let s = 0;
			for ( const [ f, p, a ] of w ) s += a * sin( f * i + p );
			return pow( 10, depth * s / 20 );

		};

	}

	function gainCurve( x, fn, step = 256 ) {

		for ( let i = 0, a = fn( 0 ); i < x.length; i += step ) {

			const b = fn( i + step );
			for ( let j = 0; j < step && i + j < x.length; j ++ ) x[ i + j ] *= a + ( b - a ) * j / step;
			a = b;

		}

		return x;

	}

	// damped sine, optionally with a pitch glide (fraction of f reached at t = tau)
	function ping( out, at, f, tau, amp, { glide = 0, phase = 0, att = 0, wrap = false } = {} ) {

		const n = min( round( tau * 7 * SR ), wrap ? out.length : out.length - at ), k = exp( - 1 / ( tau * SR ) ), w = TAU * f / SR, d = glide / ( tau * SR ), a = att * SR;
		let e = amp, p = phase;
		for ( let i = 0; i < n; i ++ ) {

			let q = at + i;
			if ( q >= out.length ) q -= out.length;
			out[ q ] += e * sin( p ) * ( i < a ? i / a : 1 );
			p += w * ( 1 + d * min( i, tau * SR * 2 ) );
			e *= k;

		}

		return out;

	}

	// Drip, gurgle, splash: an air bubble of radius r (mm) rings at about 3 kHz / r and rises as it shrinks (van den Doel 2005)
	function bubble( out, at, r, amp, rise, wrap = false ) {

		const d = 130 / r + 228 / pow( r, 1.5 );
		return ping( out, at, 3000 / r, 1 / d, amp, { glide: rise, att: 0.0004, wrap } );

	}

	// Add a mono grain to a stereo field the way two ears get it: the far ear hears it later and duller.
	// rate resamples the grain, so a small library never repeats itself at a fixed pitch.
	function place( L, R, g, at, amp, lat, { rate = 1, wrap = true } = {} ) {

		const n = L.length, s = abs( lat ), itd = round( ( asin( min( 1, s ) ) + s ) * 0.000255 * SR );
		const near = lat > 0 ? R : L, far = lat > 0 ? L : R;
		const k = 1 - exp( - TAU * ( 1100 + 15000 * ( 1 - s ) * ( 1 - s ) ) / SR ), fg = amp * ( 1 - 0.25 * s );
		let y = 0;
		for ( let i = 0, m = floor( ( g.length - 1 ) / rate ); i < m; i ++ ) {

			const u = i * rate, j = u | 0, v = g[ j ] + ( g[ j + 1 ] - g[ j ] ) * ( u - j );
			let p = at + i;
			if ( p >= n ) {

				if ( ! wrap ) return;
				p -= n;

			}

			near[ p ] += amp * v;
			y += k * ( v - y );
			p += itd;
			if ( p >= n ) {

				if ( ! wrap ) continue;
				p -= n;

			}

			far[ p ] += fg * y;

		}

	}

	// Loudness-ish level: RMS with the bottom two octaves taken out. win = 0 → whole buffer, else the loudest window.
	function level( ch, target, win = 0 ) {

		let best = 0;
		const n = ch[ 0 ].length, w = win ? min( n, round( win * SR ) ) : n, k = 1 - exp( - TAU * 130 / SR );
		const p = new Float64Array( n + 1 );
		for ( const x of ch ) {

			let y = 0, s = 0;
			for ( let i = 0; i < n; i ++ ) {

				y += k * ( x[ i ] - y );
				const v = x[ i ] - y;
				s += v * v / ch.length;
				p[ i + 1 ] += s;

			}

		}

		for ( let i = w; i <= n; i += max( 1, w >> 3 ) ) best = max( best, p[ i ] - p[ i - w ] );
		const g = dB( target ) / sqrt( best / w + 1e-20 );
		for ( const x of ch ) mul( x, g );
		return ch;

	}

	const bed = ch => ( { ch: level( ch, - 24 ) } );		// loops: −24 dB RMS
	const hit = ( ch, t = 0.01 ) => ( { ch: level( tail( ch, t ), - 20, 0.05 ) } );	// one-shots: loudest 50 ms at −20 dB

	// ---- rain

	// Marshall–Palmer drop sizes for a downpour, mm
	const dropSize = () => min( 5.5, 0.6 - log( 1 - rnd() ) / 1.9 );

	// One drop on wet asphalt: a click whose pitch falls with size, a breath of spray, sometimes a trapped bubble.
	function dropOnRoad( D, plip ) {

		const x = buf( 0.018 + 0.006 * D ), fc = min( 8500, 5200 * pow( D, - 0.6 ) * exp( gauss() * 0.35 ) ), tau = 0.0004 + 0.0005 * D;
		const a = noise( tau * 8 );
		bq( a, 'bp', fc, 0.5 );
		env( a, 0.00012, tau );
		mix( x, a, 1.7 );
		const s = noise( x.length / SR );
		bq( hp1( s, 900 ), 'bp', min( 8000, fc * 1.5 ), 0.5 );
		env( s, 0.0015, 0.0025 + 0.0014 * D );
		mix( x, s, 0.3, round( 0.0005 * SR ) );
		const b = noise( 0.02 );
		bq( b, 'bp', lr( 450, 1100 ), 0.6 );
		env( b, 0.0003, 0.0012 + 0.0006 * D );
		mix( x, b, 0.2 * D );
		if ( rnd() < plip ) bubble( x, round( rr( 0.002, 0.01 ) * SR ), lr( 0.5, 2.2 ), rr( 0.2, 0.8 ), rr( 0, 0.12 ) );
		hp1( x, 250 );
		return tail( [ x ], 0.004 )[ 0 ];

	}

	// Rain falling evenly on the ground around a standing listener. Nearby drops are rare and loud, far ones many and soft:
	// that 1/r spread of levels is what makes it sound like a place and not like noise.
	function* groundRain( T, perSecond, radius, near, plip, bias ) {

		const L = buf( T ), R = buf( T ), n = L.length, K = 180, lib = [];
		for ( let k = 0; k < K; k ++ ) {

			const D = dropSize() * bias, g = mul( dropOnRoad( D, plip ), pow( D, 1.1 ) );
			lib.push( [ g, lp1( g.slice(), 5200 ), lp1( g.slice(), 2600 ) ] );
			if ( k % 60 === 59 ) yield;

		}

		for ( let c = 0, m = round( T * perSecond ); c < m; c ++ ) {

			const rho = near + ( radius - near ) * sqrt( rnd() ), r = sqrt( rho * rho + 2.2 ), g = lib[ floor( rnd() * K ) ];
			place( L, R, g[ r < 3 ? 0 : r < 6 ? 1 : 2 ], floor( rnd() * n ), exp( gauss() * 0.3 ) / r, sin( rnd() * TAU ) * rho / r, { rate: lr( 0.72, 1.4 ) } );
			if ( ( c & 1023 ) === 0 ) yield;

		}

		return [ L, R ];

	}

	// One drop on the taut vinyl. Small ones tick (para-para), big ones give a round, heavily damped "tok" (botsu-botsu).
	function dropOnVinyl( D ) {

		const x = buf( 0.04 ), f = min( 2600, max( 400, 1900 * pow( D, - 0.8 ) * exp( gauss() * 0.3 ) ) ), t = min( 4, rr( 1.1, 1.6 ) + 0.5 * D ) / ( PI * f );
		ping( x, 0, f, t, 1, { glide: - 0.12, phase: rr( - 0.4, 0.4 ), att: 0.0002 } );
		ping( x, 0, f * rr( 1.5, 1.8 ), t * 0.65, 0.6, { glide: - 0.1, phase: rr( 0, 6 ) } );
		const c = noise( 0.02 );
		bq( c, 'bp', rr( 2000, 5200 ), 0.4 );
		env( c, 0.0001, 0.0008 + 0.0005 * D );
		mix( x, c, 0.5 );
		for ( let i = 0, m = floor( rnd() * 6 ); i < m; i ++ ) ping( x, round( rr( 0.002, 0.032 ) * SR ), lr( 1800, 6000 ), 0.0004, rr( 0.08, 0.35 ) );
		hp1( x, 260 );
		return tail( [ x ], 0.006 )[ 0 ];

	}

	function* canopyRain( T, perSecond, lo, hi ) {

		const L = buf( T ), R = buf( T ), n = L.length, K = 120, lib = [];
		for ( let k = 0; k < K; k ++ ) {

			let D;
			do D = dropSize() * 1.15; while ( D < lo || D > hi );
			lib.push( mul( dropOnVinyl( D ), pow( D, 1.1 ) ) );

		}

		yield;
		for ( let c = 0, m = round( T * perSecond ); c < m; c ++ ) {

			// the canopy is within reach on all sides: wide, never hard left or right
			place( L, R, lib[ floor( rnd() * K ) ], floor( rnd() * n ), exp( gauss() * 0.5 ), sin( rnd() * TAU ) * sqrt( rnd() ) * 0.85, { rate: lr( 0.75, 1.35 ) } );
			if ( ( c & 1023 ) === 0 ) yield;

		}

		// the hollow under the umbrella: a few reflections off vinyl and shoulders
		for ( const [ x, ds ] of [ [ L, [ 0.0017, 0.0031, 0.0049 ] ], [ R, [ 0.0021, 0.0036, 0.0044 ] ] ] ) {

			const dry = x.slice();
			ds.forEach( ( d, i ) => {

				for ( let k = 0, o = n - round( d * SR ), g = 0.3 / ( 1 + i * 0.6 ); k < n; k ++ ) x[ k ] += g * dry[ ( k + o ) % n ];

			} );
			bq( x, 'pk', 420, 0.6, 2, true );

		}

		return [ L, R ];

	}

	// Water running down a pipe and out at the kerb: a stream of bubbles inside a short resonant tube.
	function* trickle( T, perSecond, rLo, rHi, tube, splash ) {

		const x = buf( T ), n = x.length;
		const flow = drift( n, 1.6, 4 );
		for ( let i = 0, m = T * perSecond; i < m; i ++ ) {

			const at = floor( rnd() * n ), r = rLo * pow( rHi / rLo, pow( rnd(), 1.5 ) );
			bubble( x, at, r, flow( at ) * pow( r, 0.7 ) * pow( rnd(), 2 ), rnd() < 0.6 ? rr( 0, 0.1 ) : rr( 0.1, 0.35 ), true );
			if ( ( i & 255 ) === 0 ) yield;

		}

		if ( tube ) {

			const y = x.slice();
			for ( const k of [ 1, 3, 5 ] ) mix( x, bq( y.slice(), 'bp', tube * k, 5, 0, true ), 2.4 / k );

		}

		if ( splash ) {

			const s = noise( T );
			bq( s, 'bp', 2600, 0.45, 0, true );
			const f2 = drift( n, 6, 3 );
			gainCurve( s, i => flow( i ) * f2( i ) );
			mix( x, s, splash );

		}

		return [ x ];

	}

	// ---- one-shot building blocks

	const at = s => round( s * SR );

	// a burst of filtered noise; amp is its RMS at the top of the envelope, whatever the filter left of it
	function puff( out, t, f, q, att, tau, amp, { type = 'bp', hold = 0 } = {} ) {

		const x = noise( min( att + hold + tau * 7, out.length / SR - t ) );
		bq( x, type, f, q );
		let s = 0;
		for ( const v of x ) s += v * v;
		env( x, att, tau, hold );
		return mix( out, x, amp / sqrt( s / x.length + 1e-12 ), at( t ) );

	}

	// spray, crinkles, grit: tiny clicks with a few big ones among them, thinning out over dur
	function crackle( out, t, dur, count, lo, hi, amp, { curve = 1.6, len = 1 } = {} ) {

		for ( let i = 0; i < count; i ++ ) {

			const u = pow( rnd(), curve );
			ping( out, min( out.length - 1, at( t + dur * u ) ), lr( lo, hi ), lr( 0.0003, 0.0013 ) * len, amp * pow( rnd(), 2.5 ) * ( 1 - 0.6 * u ), { phase: rr( 0, 6 ) } );

		}

		return out;

	}

	function bubbles( out, t, dur, count, rLo, rHi, amp ) {

		for ( let i = 0; i < count; i ++ ) bubble( out, at( t + dur * pow( rnd(), 1.4 ) ), lr( rLo, rHi ), amp * rr( 0.2, 1 ), rr( 0, 0.2 ) );
		return out;

	}

	// points [ t, v ] on 0..1 → smooth curve
	const curve = pts => u => {

		let i = 0;
		while ( i < pts.length - 2 && u > pts[ i + 1 ][ 0 ] ) i ++;
		const [ a, va ] = pts[ i ], [ b, vb ] = pts[ i + 1 ], k = min( 1, max( 0, ( u - a ) / ( b - a ) ) );
		return va + ( vb - va ) * k * k * ( 3 - 2 * k );

	};

	// tone with a moving pitch and moving level: amps are the levels of its harmonics
	function sweep( out, t, dur, f, a, amps, rough = 0 ) {

		const n = min( at( dur ), out.length - at( t ) ), o = at( t );
		let p = rnd() * TAU, j = 0;
		for ( let i = 0; i < n; i ++ ) {

			const u = i / n;
			j += 0.02 * ( nz() - j );
			p += TAU * f( u ) * ( 1 + rough * j * 8 ) / SR;
			let v = 0;
			for ( let h = 0; h < amps.length; h ++ ) v += amps[ h ] * sin( p * ( h + 1 ) );
			out[ o + i ] += v * a( u );

		}

		return out;

	}

	// noise whose band and level move
	function whoosh( out, t, dur, f, a, q = 0.8 ) {

		const n = min( at( dur ), out.length - at( t ) ), o = at( t );
		let lo = 0, bp = 0;
		for ( let i = 0; i < n; i ++ ) {

			const u = i / n, k = 2 * sin( PI * min( 0.16, f( u ) / SR ) );
			lo += k * bp;
			bp += k * ( nz() - lo - bp / q );
			out[ o + i ] += bp * a( u ) * 1.6;

		}

		return out;

	}

	const bump = p => u => pow( sin( PI * u ), p );

	// steady hum: every partial fits the loop a whole number of times
	function hum( x, partials ) {

		const T = x.length / SR;
		for ( const [ f, a ] of partials ) {

			const w = TAU * round( f * T ) / x.length, p = rnd() * TAU;
			for ( let i = 0; i < x.length; i ++ ) x[ i ] += a * sin( w * i + p );

		}

		return x;

	}

	// A cat is a small larynx behind a mouth that opens and shuts: harmonics of a gliding pitch, shaped by
	// formants that follow the jaw. pitch in Hz and jaw 0..1 are curves over the call; vowel 0 = "i", 1 = "o".
	function mew( dur, pitch, jaw, vowel, { breath = 0.06, trill = 0, shake = 0.01, tilt = 1.15 } = {} ) {

		const n = at( dur ), x = new Float32Array( n + at( 0.02 ) ), H = 22, B = 64;
		const amp = new Float64Array( H ), prev = new Float64Array( H );
		let p = 0, j = 0, jj = 0, s1 = 0, s2 = 0;
		const f0 = curve( pitch ), open = curve( jaw ), v = curve( vowel );
		for ( let i = 0; i < n; i += B ) {

			const u = i / n, o = open( u ), w = v( u );
			jj += 0.25 * ( nz() - jj );
			j = jj * 0.02 + shake * u * sin( TAU * 8.3 * i / SR );
			const f = f0( u ) * ( 1 + j );
			const F = [ 620 + 820 * o, 3150 - 1500 * w + 250 * o, 4700 - 500 * w, 7200 ], W = [ 190 + 120 * o, 340, 520, 900 ];
			for ( let h = 0; h < H; h ++ ) {

				const q = f * ( h + 1 );
				let g = pow( h + 1, - tilt ) * ( q < SR * 0.45 ? 1 : 0 );
				for ( let k = 0; k < 4; k ++ ) g *= F[ k ] * F[ k ] / sqrt( pow( F[ k ] * F[ k ] - q * q, 2 ) + pow( q * W[ k ], 2 ) ) * ( k ? 1.15 : 1 );
				// lips almost closed: only the bottom gets out, through the nose
				amp[ h ] = g * ( 0.04 + 0.96 * pow( o, 1.3 ) ) / ( 1 + pow( q / ( 500 + 9000 * o * o ), 2 ) );

			}

			const tr = trill * max( 0, 1 - u * 1.9 );
			for ( let k = 0; k < B && i + k < n; k ++ ) {

				p += TAU * f / SR;
				let y = 0;
				for ( let h = 0; h < H; h ++ ) y += ( prev[ h ] + ( amp[ h ] - prev[ h ] ) * k / B ) * sin( p * ( h + 1 ) );
				const c = 0.12 + 0.2 * o;
				s1 += c * ( nz() - s1 - s2 );
				s2 += c * s1;
				y += breath * o * s1 * ( 1.2 + sin( p ) );
				if ( tr ) y *= 1 - tr * ( 0.5 + 0.5 * sin( TAU * 27 * ( i + k ) / SR ) );
				x[ i + k ] = y;

			}

			prev.set( amp );

		}

		// lungs: quick rise, slow fall
		for ( let i = 0; i < n; i ++ ) {

			const u = i / n;
			x[ i ] *= min( 1, u / 0.06 ) * min( 1, pow( ( 1 - u ) / 0.3, 1.4 ) );

		}

		return hp1( x, 260 );

	}

	// Thunder is one long crooked spark heard from many distances at once. Walk up the channel, let every piece
	// send its pulse, and let the air take the top off the far ones (after Ribner & Roy 1982).
	function* thunder( dist, T, top, rumble ) {

		const ch = [ buf( T ), buf( T ) ], M = 1500, step = 4200 / M;
		let px = dist, py = rr( - 400, 400 ), dx = 0, dy = 0;
		const pts = [];
		for ( let i = 0; i < M; i ++ ) {

			dx = dx * 0.985 + gauss() * 0.17;
			dy = dy * 0.985 + gauss() * 0.17;
			px += dx * step * 1.6;
			py += dy * step * 1.6;
			const z = i * step, r = sqrt( px * px + py * py + z * z );
			pts.push( [ r, dx * px / r + 0.3, py / r ] );

		}

		const r0 = pts.reduce( ( m, q ) => min( m, q[ 0 ] ), 1e9 );
		for ( const [ r, dir, side ] of pts ) {

			const t = ( r - r0 ) / 343, a = r0 / r * ( 0.4 + abs( dir ) ) * ( 0.6 + 0.8 * rnd() );
			for ( let e = 0; e < 3; e ++ ) { // straight, and twice off the town

				const q = at( t * ( 1 + e * 0.13 ) + e * rr( 0.12, 0.7 ) );
				if ( q >= ch[ 0 ].length ) continue;
				const g = a * pow( 0.42, e ) * ( rnd() < 0.5 ? - 1 : 1 ), s = side * 0.6 + rr( - 0.4, 0.4 );
				ch[ 0 ][ q ] += g * ( 1 - s );
				ch[ 1 ][ min( ch[ 0 ].length - 1, q + floor( rnd() * 40 ) ) ] += g * ( 1 + s );

			}

		}

		yield;
		for ( const x of ch ) {

			const body = bq( bq( x.slice(), 'lp', rumble, 0.6 ), 'lp', rumble * 1.8, 0.7 ), mid = bq( bq( x.slice(), 'bp', rumble * 3, 0.5 ), 'lp', top, 0.6 );
			// rolling echo: smear it with decaying noise
			let y = 0;
			for ( let i = 0; i < x.length; i ++ ) {

				y = max( y * exp( - 1 / ( 0.5 * SR ) ), abs( body[ i ] ) );
				x[ i ] = body[ i ] * 6 + mid[ i ] * 2.2 + nz() * y * 1.6;

			}

			bq( bq( x, 'lp', top, 0.5 ), 'hp', 28, 0.7 );
			for ( let i = 0, n = x.length, f = at( 2.5 ), a = at( 0.02 ); i < n; i ++ ) x[ i ] *= min( 1, i / a, ( n - i ) / f );
			yield;

		}

		return ch;

	}

	// stiff metal: a few inharmonic partials, each split in two so it shimmers
	function clink( out, t, f, amp, len = 1, set = [ 1, 1.48, 2.09, 2.83 ] ) {

		set.forEach( ( m, i ) => {

			const q = f * m * rr( 0.99, 1.01 ), a = amp * pow( 0.62, i ) * rr( 0.6, 1.2 );
			if ( q > SR * 0.4 ) return;
			ping( out, at( t ), q, 0.045 * len / ( 1 + i * 0.5 ), a, { phase: rr( 0, 6 ) } );
			ping( out, at( t ), q * 1.004, 0.06 * len / ( 1 + i * 0.5 ), a * 0.7, { phase: rr( 0, 6 ) } );

		} );
		return puff( out, t, min( 9000, f * 1.3 ), 0.7, 0.0001, 0.0009, amp * 0.8 );

	}

	const recipes = {

		// far wash: the whole town being rained on. Ears agree below 450 Hz and disagree above, as in any wide sound field
		wash: { n: 1, *make() {

			const T = 13.37, C = lp1( noise( T ), 450, true ), ch = [ 0, 1 ].map( () => mix( hp1( noise( T ), 450, true ), C ) );
			yield;
			const slow = drift( ch[ 0 ].length, 0.5, 0.9 );
			for ( const x of ch ) {

				pink( x, true );
				bq( x, 'hp', 140, 0.6, 0, true );
				bq( x, 'pk', 850, 0.5, 3, true );
				bq( x, 'lp', 4300, 0.55, 0, true );
				const own = drift( x.length, 2.2, 0.8 );
				gainCurve( x, i => slow( i ) * own( i ) );
				yield;

			}

			return bed( ch );

		} },

		// the ground around you, in a downpour and when it thins to single drops
		patter: { n: 1, *make() {

			const T = 15.11, ch = level( yield* groundRain( T, 2000, 8, 0.7, 0.08, 1 ), - 24 );
			// beyond eight metres single drops melt together
			const far = level( ch.map( () => bq( hp1( pink( noise( T ), true ), 700, true ), 'lp', 6500, 0.5, 0, true ) ), - 27 );
			yield;
			ch.forEach( ( x, c ) => bq( bq( mix( x, far[ c ] ), 'pk', 3300, 0.6, - 2.5, true ), 'hs', 8000, 0.7, - 3, true ) );
			return bed( ch );

		} },
		drops: { n: 1, *make() {

			const ch = yield* groundRain( 12.93, 80, 5, 0.6, 0.25, 1.4 );
			for ( const x of ch ) bq( x, 'hs', 6000, 0.7, - 4, true );
			return bed( ch );

		} },

		// on the umbrella: the steady drumming and the fat drops that stand out of it
		vinyl: { n: 1, *make() {

			return bed( yield* canopyRain( 9.83, 800, 0.6, 2.6 ) );

		} },
		tok: { n: 1, *make() {

			return bed( yield* canopyRain( 11.41, 16, 2.2, 5 ) );

		} },


		// ---- places (mono loops, panned live)

		// a line of drips along the eave: every drip point keeps its own pace over its own little puddle
		eave: { n: 1, *make() {

			const T = 11.73, x = buf( T ), n = x.length, lib = [];
			for ( let k = 0; k < 14; k ++ ) lib.push( dropOnRoad( rr( 3.4, 5 ), 0 ) );
			for ( let p = 0; p < 15; p ++ ) {

				const m = round( T / rr( 0.17, 0.55 ) ), o = rnd(), r = lr( 0.9, 2.8 ), a = rr( 0.35, 1 );
				for ( let k = 0; k < m; k ++ ) {

					const q = floor( ( ( k + o + gauss() * 0.12 ) / m + 1 ) % 1 * n ), g = lib[ floor( rnd() * 14 ) ], v = a * rr( 0.5, 1 );
					for ( let i = 0; i < g.length; i ++ ) x[ ( q + i ) % n ] += v * g[ i ];
					if ( rnd() < 0.55 ) bubble( x, ( q + at( rr( 0.004, 0.016 ) ) ) % n, r * rr( 0.8, 1.25 ), v * rr( 0.15, 0.5 ), rr( 0, 0.15 ), true );

				}

				yield;

			}

			return bed( [ bq( x, 'hs', 5000, 0.7, - 4, true ) ] );

		} },

		gutter: { n: 1, *make() {

			return bed( yield* trickle( 9.41, 170, 0.7, 5, 195, 0.28 ) );

		} },
		oden: { n: 1, *make() {

			const ch = yield* trickle( 9.7, 13, 3.4, 11, 0, 0 );
			return bed( [ bq( ch[ 0 ], 'lp', 1300, 0.7, 0, true ) ] );

		} },

		// drinks machine: transformer, a compressor turning a little slower than the mains, a fan
		vend: { n: 1, *make() {

			const x = buf( 8.02 ), f = 48.4;
			hum( x, [ [ 50, 0.3 ], [ 100, 1 ], [ 150, 0.2 ], [ 200, 0.55 ], [ 300, 0.32 ], [ 400, 0.16 ], [ 500, 0.07 ], [ 600, 0.06 ] ] );
			hum( x, [ [ f / 2, 0.15 ], [ f, 0.8 ], [ f * 1.5, 0.22 ], [ f * 2, 0.5 ], [ f * 3, 0.4 ], [ f * 4, 0.2 ], [ f * 5, 0.16 ], [ f * 7, 0.08 ] ] );
			mix( x, bq( pink( noise( 8.02 ), true ), 'bp', 420, 0.6, 0, true ), 1.6 );
			return bed( [ x ] );

		} },
		fridge: { n: 1, *make() {

			const x = buf( 10.06 );
			hum( x, [ [ 50, 0.12 ], [ 100, 0.4 ], [ 200, 0.22 ], [ 300, 0.1 ], [ 47.6, 0.3 ], [ 95.2, 0.22 ], [ 142.8, 0.14 ] ] );
			mix( x, bq( bq( pink( noise( 10.06 ), true ), 'lp', 950, 0.6, 0, true ), 'pk', 260, 0.8, 5, true ), 2.6 );
			return bed( [ x ] );

		} },
		lamp: { n: 1, *make() {

			const x = buf( 6.02 ), p = [];
			for ( let k = 1; k < 34; k ++ ) p.push( [ 100 * k, rr( 0.3, 1 ) * pow( k, - 0.55 ) * ( k & 1 ? 0.7 : 1 ) ] );
			hum( x, p );
			bq( x, 'bp', 900, 0.35, 0, true );
			return bed( [ gainCurve( x, drift( x.length, 9, 1.5 ) ) ] );

		} },

		// the shop breathing: ducts, tubes, nothing you would notice until it stops
		room: { n: 1, *make() {

			const T = 11.9, C = lp1( noise( T ), 300, true ), ch = [ 0, 1 ].map( () => bq( bq( pink( mix( hp1( noise( T ), 300, true ), C ), true ), 'lp', 1100, 0.5, 0, true ), 'hp', 70, 0.7, 0, true ) );
			yield;
			for ( const x of ch ) hum( x, [ [ 1200, 0.004 ], [ 1800, 0.004 ], [ 2400, 0.003 ], [ 3600, 0.002 ], [ 100, 0.02 ], [ 200, 0.012 ] ] );
			return bed( ch );

		} },

		// the ring road, too far to hear any single car
		town: { n: 1, *make() {

			const T = 17.3, ch = [ buf( T ), buf( T ) ], n = ch[ 0 ].length;
			for ( let k = 0; k < 6; k ++ ) {

				const m = at( rr( 5, 10 ) ), x = bq( bq( noise( m / SR ), 'bp', lr( 150, 420 ), 0.5 ), 'lp', 900, 0.6 ), o = floor( rnd() * n ), p = rr( 0.15, 0.85 ), a = rr( 0.4, 1 );
				for ( let i = 0; i < m; i ++ ) {

					const v = x[ i ] * a * pow( sin( PI * i / m ), 2 ), q = ( o + i ) % n;
					ch[ 0 ][ q ] += v * sqrt( 1 - p );
					ch[ 1 ][ q ] += v * sqrt( p );

				}

				yield;

			}

			const low = lp1( lp1( noise( T ), 90, true ), 160, true );
			return bed( ch.map( x => mix( x, low, 1.1 ) ) );

		} },
		// the last train, a long way off
		train: { n: 1, *make() {

			const T = 15, x = buf( T );
			for ( let t = 0.6; t < 14; t += 1.24 ) for ( const [ o, a ] of [ [ 0, 1 ], [ 0.115, 0.8 ], [ 0.3, 0.9 ], [ 0.415, 0.75 ] ] ) {

				ping( x, at( t + o + gauss() * 0.004 ), rr( 150, 175 ), 0.03, a );
				puff( x, t + o, 420, 0.8, 0.002, 0.018, a * 0.4 );

			}

			mix( x, bq( noise( T ), 'bp', 210, 0.6 ), 0.7 );
			mix( x, bq( noise( T ), 'bp', 700, 0.5 ), 0.12 );
			bq( bq( x, 'lp', 620, 0.6 ), 'lp', 800, 0.6 );
			gainCurve( x, i => pow( sin( PI * min( 1, i / x.length ) ), 1.6 ) );
			return bed( [ x ] );

		} },

		// a car on a wet road, taken apart: tyres and engine
		tyres: { n: 1, *make() {

			const T = 9.13, x = bq( hp1( noise( T ), 500, true ), 'lp', 5200, 0.5, 0, true );
			bq( x, 'pk', 1300, 0.6, 5, true );
			const f = drift( x.length, 14, 2.2 ), g = drift( x.length, 3, 1.6 );
			gainCurve( x, i => f( i ) * g( i ), 64 );
			yield;
			mix( x, bq( noise( T ), 'bp', 240, 0.5, 0, true ), 0.9 );
			return bed( [ x ] );

		} },
		engine: { n: 1, *make() {

			const x = buf( 4.07 ), p = [];
			for ( let k = 1; k < 22; k ++ ) p.push( [ 31 * k, ( k % 2 ? 0.22 : 1 ) * pow( k, - 0.9 ) * rr( 0.6, 1.2 ) ] );
			hum( x, p );
			mix( x, bq( noise( 4.07 ), 'bp', 500, 0.5, 0, true ), 0.25 );
			return bed( [ x ] );

		} },

		// ---- her steps

		stepWet: { n: 8, *make() {

			const x = buf( 0.34 ), w = rr( 0.9, 1.12 ), t = rr( 0.085, 0.115 );
			ping( x, 0, 92 * w, 0.015, 0.9, { glide: - 0.25, att: 0.002 } );
			ping( x, at( 0.001 ), 250 * w, 0.006, 0.5, { glide: - 0.2 } );
			puff( x, 0, 1500 * w, 0.5, 0.0015, 0.011, 0.5 );		// the sole slaps a film of water
			puff( x, 0.004, 4000, 0.5, 0.006, 0.027, 0.14 );
			crackle( x, 0.008, 0.17, 50, 1500, 6500, 0.32 );
			bubbles( x, 0.01, 0.12, 6, 0.6, 2.2, 0.14 );
			puff( x, t, 1900 * w, 0.6, 0.006, 0.014, 0.2 );			// and lets go of it
			crackle( x, t, 0.11, 18, 1800, 6000, 0.16 );
			return hit( [ x ], 0.03 );

		} },
		stepPuddle: { n: 6, *make() {

			const x = buf( 0.7 ), w = rr( 0.88, 1.14 );
			ping( x, 0, 82 * w, 0.018, 0.7, { glide: - 0.25, att: 0.002 } );
			puff( x, 0, 700 * w, 0.5, 0.002, 0.022, 0.6 );
			puff( x, 0.006, 2100 * w, 0.4, 0.008, 0.05, 0.42 );
			puff( x, 0.02, 4800, 0.5, 0.02, 0.09, 0.1 );
			bubbles( x, 0.012, 0.2, 24, 1.1, 6.5, 0.3 );
			crackle( x, 0.05, 0.5, 130, 1300, 6500, 0.4, { curve: 1.1 } );
			bubbles( x, 0.12, 0.42, 16, 0.6, 1.8, 0.12 );
			return hit( [ x ], 0.05 );

		} },
		stepFloor: { n: 7, *make() {

			const x = buf( 0.22 ), w = rr( 0.92, 1.1 ), t = rr( 0.07, 0.1 );
			puff( x, 0, 1900 * w, 0.7, 0.0004, 0.0022, 0.8 );
			ping( x, 0, 158 * w, 0.013, 0.6, { glide: - 0.1 } );
			ping( x, 0, 410 * w, 0.006, 0.35 );
			ping( x, 0, 760 * w, 0.0035, 0.28 );
			puff( x, t, 1300 * w, 0.6, 0.001, 0.004, 0.24 );
			ping( x, at( t ), 215 * w, 0.008, 0.18 );
			puff( x, t + 0.004, 2800, 0.5, 0.012, 0.016, 0.03 );
			return hit( [ x ] );

		} },
		stepMat: { n: 5, *make() {

			const x = buf( 0.24 ), w = rr( 0.9, 1.1 );
			ping( x, 0, 105 * w, 0.014, 0.8, { glide: - 0.2, att: 0.002 } );
			puff( x, 0, 480 * w, 0.5, 0.002, 0.011, 0.5 );
			puff( x, 0.004, 2300, 0.5, 0.008, 0.028, 0.12 );
			puff( x, rr( 0.08, 0.1 ), 700, 0.5, 0.008, 0.018, 0.14 );
			return hit( [ x ] );

		} },
		// wet rubber on tile: stick, slip
		squeak: { n: 6, *make() {

			const d = rr( 0.045, 0.1 ), x = buf( d + 0.05 ), a = rr( 850, 1350 ), b = a * rr( 1.15, 1.6 );
			sweep( x, 0, d, curve( [ [ 0, a ], [ 0.7, b ], [ 1, b * 0.94 ] ] ), bump( 1.4 ), [ 1, 0.45, 0.3, 0.12, 0.06 ], 0.02 );
			puff( x, 0, 2600, 0.6, 0.004, 0.016, 0.3 );
			return hit( [ x ] );

		} },
		splash: { n: 3, *make() {

			const x = buf( 1.25 );
			puff( x, 0, 520, 0.45, 0.004, 0.045, 0.7 );
			puff( x, 0.01, 1900, 0.4, 0.015, 0.09, 0.5 );
			puff( x, 0.03, 4600, 0.5, 0.03, 0.16, 0.14 );
			bubbles( x, 0.02, 0.4, 44, 1, 8, 0.3 );
			crackle( x, 0.1, 0.95, 260, 1200, 6500, 0.42, { curve: 1.2 } );
			bubbles( x, 0.25, 0.8, 30, 0.6, 1.9, 0.13 );
			return hit( [ x ], 0.1 );

		} },

		// ---- things

		umbOpen: { n: 1, *make() {

			const L = buf( 0.95 ), R = buf( 0.95 ), x = buf( 0.95 );
			puff( x, 0, 2600, 1, 0.0004, 0.003, 0.3 );					// thumb on the button
			whoosh( x, 0.012, 0.09, curve( [ [ 0, 900 ], [ 1, 2600 ] ] ), bump( 1 ), 1.2 );
			ping( x, at( 0.1 ), 96, 0.04, 1.2, { glide: - 0.35, att: 0.004 } );	// the canopy catches the air
			puff( x, 0.098, 520, 0.5, 0.004, 0.034, 0.9 );
			puff( x, 0.1, 1900, 0.45, 0.003, 0.03, 0.42 );
			clink( x, 0.106, 2900, 0.1, 0.5 );							// runner locks
			for ( const t of [ 0.17, 0.235, 0.31 ] ) puff( x, t, 900, 0.5, 0.008, 0.02, 0.6 * exp( - t * 7 ) );
			mix( L, x );
			mix( R, x );
			for ( const c of [ L, R ] ) crackle( crackle( c, 0.11, 0.4, 90, 900, 5200, 0.32 ), 0.25, 0.65, 26, 1500, 5000, 0.13 );
			return hit( [ L, R ], 0.1 );

		} },
		umbClose: { n: 1, *make() {

			const L = buf( 0.95 ), R = buf( 0.95 ), x = buf( 0.95 );
			puff( x, 0, 2300, 1, 0.0004, 0.003, 0.3 );
			whoosh( x, 0.05, 0.42, curve( [ [ 0, 700 ], [ 0.6, 1500 ], [ 1, 1000 ] ] ), curve( [ [ 0, 0 ], [ 0.25, 0.5 ], [ 0.7, 0.4 ], [ 1, 0 ] ] ), 0.7 );
			puff( x, 0.45, 420, 0.6, 0.004, 0.02, 0.6 );
			clink( x, 0.47, 2500, 0.12, 0.5 );
			mix( L, x );
			mix( R, x );
			for ( const c of [ L, R ] ) crackle( crackle( c, 0.06, 0.5, 150, 1000, 5600, 0.32, { curve: 0.9 } ), 0.5, 0.4, 20, 1400, 4200, 0.16 );
			return hit( [ L, R ], 0.1 );

		} },

		doorOpen: { n: 1, *make() {

			const x = buf( 1.5 ), go = curve( [ [ 0, 0 ], [ 0.22, 1 ], [ 0.7, 0.85 ], [ 1, 0 ] ] );
			puff( x, 0, 1500, 0.8, 0.0006, 0.004, 0.4 );					// latch
			ping( x, 0, 190, 0.012, 0.4 );
			puff( x, 0.03, 900, 0.4, 0.02, 0.05, 0.3 );						// the seal lets go
			whoosh( x, 0.05, 1.12, u => 320 + 420 * go( u ), u => 0.55 * go( u ), 0.6 );
			sweep( x, 0.05, 1.1, u => 60 + 210 * go( u ), u => 0.1 * go( u ), [ 1, 0.7, 0.5, 0.35, 0.3, 0.2 ], 0.01 );
			sweep( x, 0.05, 1.1, u => 420 + 900 * go( u ), u => 0.022 * go( u ), [ 1, 0.2 ], 0.004 );
			crackle( x, 0.08, 0.95, 70, 700, 3200, 0.1, { curve: 1 } );
			ping( x, at( 1.14 ), 88, 0.03, 0.5, { att: 0.002 } );			// buffer
			puff( x, 1.14, 420, 0.6, 0.002, 0.016, 0.3 );
			return hit( [ x ], 0.05 );

		} },
		doorShut: { n: 1, *make() {

			const x = buf( 1.7 ), go = curve( [ [ 0, 0 ], [ 0.3, 0.8 ], [ 0.75, 0.6 ], [ 1, 0.15 ] ] );
			whoosh( x, 0, 1.25, u => 280 + 380 * go( u ), u => 0.5 * go( u ), 0.6 );
			sweep( x, 0, 1.22, u => 55 + 190 * go( u ), u => 0.09 * go( u ), [ 1, 0.7, 0.5, 0.35, 0.3, 0.2 ], 0.01 );
			sweep( x, 0, 1.2, u => 380 + 800 * go( u ), u => 0.018 * go( u ), [ 1, 0.2 ], 0.004 );
			crackle( x, 0.05, 1.1, 60, 700, 3000, 0.09, { curve: 1 } );
			ping( x, at( 1.24 ), 78, 0.05, 1, { glide: - 0.15, att: 0.004 } );	// rubber meets rubber, and the street is gone
			puff( x, 1.235, 300, 0.5, 0.006, 0.035, 0.6 );
			puff( x, 1.25, 1100, 0.5, 0.01, 0.04, 0.12 );
			return hit( [ x ], 0.05 );

		} },

		// the glass door of the drinks: a magnet strip lets go with a small gasp, cold air comes out, the bottles touch
		fridgeOpen: { n: 1, *make() {

			const x = buf( 0.95 );
			puff( x, 0, 520, 0.9, 0.003, 0.022, 0.5 );
			ping( x, 0, 128, 0.02, 0.8, { glide: 0.2, att: 0.002 } );
			crackle( x, 0.008, 0.08, 34, 500, 2200, 0.22 );
			whoosh( x, 0.03, 0.7, curve( [ [ 0, 260 ], [ 0.35, 720 ], [ 1, 420 ] ] ), curve( [ [ 0, 0 ], [ 0.2, 0.3 ], [ 1, 0 ] ] ), 0.6 );
			for ( const t of [ 0.05, 0.1, 0.19 ] ) clink( x, t + rr( 0, 0.02 ), lr( 2500, 3900 ), rr( 0.04, 0.08 ), 0.35 );
			return hit( [ x ], 0.08 );

		} },
		// it swings to by itself, half a second, and the strip catches it
		fridgeShut: { n: 1, *make() {

			const x = buf( 0.95 ), T = 0.5;
			whoosh( x, 0, T, curve( [ [ 0, 280 ], [ 1, 680 ] ] ), curve( [ [ 0, 0 ], [ 0.6, 0.16 ], [ 1, 0.26 ] ] ), 0.6 );
			ping( x, at( T ), 92, 0.036, 1, { glide: - 0.12, att: 0.003 } );
			puff( x, T - 0.004, 380, 0.6, 0.002, 0.02, 0.55 );
			ping( x, at( T ), 610, 0.012, 0.16 );							// the pane
			puff( x, T + 0.012, 1500, 0.6, 0.004, 0.018, 0.1 );
			for ( const t of [ 0.012, 0.05, 0.11 ] ) clink( x, T + t + rr( 0, 0.012 ), lr( 2500, 3900 ), rr( 0.05, 0.1 ), 0.4 );
			return hit( [ x ], 0.05 );

		} },
		// two knocks on a hollow door
		knock: { n: 2, *make() {

			const x = buf( 0.7 ), w = rr( 0.96, 1.04 );
			for ( const [ t, a ] of [ [ 0, 1 ], [ rr( 0.19, 0.22 ), 0.8 ] ] ) {

				puff( x, t, 1500, 0.6, 0.0005, 0.003, 0.35 * a );
				for ( const [ f, tau, g ] of [ [ 168, 0.036, 1 ], [ 262, 0.027, 0.6 ], [ 415, 0.018, 0.42 ], [ 730, 0.01, 0.25 ], [ 1240, 0.005, 0.15 ] ] ) ping( x, at( t ), f * w * rr( 0.99, 1.01 ), tau, g * a );

			}

			return hit( [ x ], 0.05 );

		} },

		wrap: { n: 3, *make() {

			const x = buf( 0.5 );
			for ( const t of [ 0, rr( 0.09, 0.14 ), rr( 0.2, 0.28 ) ] ) crackle( x, t, 0.16, 70, 1700, 7500, rr( 0.5, 1 ), { len: 0.8 } );
			puff( x, 0, 3600, 0.4, 0.03, 0.05, 0.12 );
			ping( x, at( 0.01 ), 260, 0.008, 0.25 );
			return hit( [ x ], 0.04 );

		} },
		bottle: { n: 2, *make() {

			const x = buf( 0.55 ), w = rr( 0.94, 1.06 );
			ping( x, 0, 340 * w, 0.02, 0.8, { glide: - 0.05 } );
			ping( x, 0, 890 * w, 0.009, 0.4 );
			ping( x, 0, 1740 * w, 0.005, 0.25 );
			puff( x, 0, 2400, 0.6, 0.0006, 0.004, 0.3 );
			crackle( x, 0.04, 0.12, 22, 1200, 4200, 0.3 );
			bubbles( x, 0.09, 0.32, 16, 2.6, 8, 0.2 );						// tea moving inside
			return hit( [ x ], 0.05 );

		} },
		cup: { n: 2, *make() {

			const x = buf( 0.3 ), w = rr( 0.94, 1.06 );
			ping( x, 0, 520 * w, 0.011, 0.7 );
			ping( x, 0, 1180 * w, 0.006, 0.4 );
			puff( x, 0, 1700, 0.6, 0.0006, 0.004, 0.35 );
			ping( x, at( 0.07 ), 610 * w, 0.008, 0.25 );
			crackle( x, 0.05, 0.12, 16, 1500, 5000, 0.2 );
			return hit( [ x ], 0.04 );

		} },
		can: { n: 2, *make() {

			const x = buf( 0.4 ), w = rr( 0.95, 1.05 );
			clink( x, 0, 2150 * w, 0.4, 0.7, [ 1, 1.62, 2.38, 3.1 ] );
			ping( x, 0, 430 * w, 0.012, 0.5 );
			puff( x, 0, 1500, 0.6, 0.0006, 0.005, 0.3 );
			clink( x, 0.085, 2150 * w, 0.14, 0.5, [ 1, 1.62, 2.38 ] );
			return hit( [ x ], 0.05 );

		} },

		beep: { n: 1, *make() {

			const x = buf( 0.12 );
			sweep( x, 0, 0.088, () => 2093, u => min( 1, u * 30, ( 1 - u ) * 24 ), [ 1, 0.05, 0.16, 0.01, 0.04 ] );
			bq( x, 'pk', 2100, 2, 3 );
			return hit( [ x ] );

		} },
		drawer: { n: 1, *make() {

			const x = buf( 0.95 );
			puff( x, 0, 1700, 0.8, 0.0004, 0.004, 0.7 );
			ping( x, 0, 230, 0.014, 0.6 );
			whoosh( x, 0.02, 0.24, curve( [ [ 0, 500 ], [ 1, 1100 ] ] ), curve( [ [ 0, 0 ], [ 0.3, 0.6 ], [ 1, 0.5 ] ] ), 0.8 );
			crackle( x, 0.03, 0.22, 60, 900, 4200, 0.35, { curve: 0.9 } );
			ping( x, at( 0.255 ), 118, 0.03, 1, { glide: - 0.1 } );
			puff( x, 0.255, 900, 0.5, 0.001, 0.012, 0.7 );
			for ( let i = 0; i < 9; i ++ ) clink( x, 0.262 + 0.2 * pow( rnd(), 1.5 ), lr( 4300, 7600 ), 0.16 * rr( 0.3, 1 ), 0.7 );	// the change jumps
			return hit( [ x ], 0.08 );

		} },
		coin: { n: 6, *make() {

			const x = buf( 0.55 ), f = [ 4700, 5200, 5900, 6500, 4300, 7100 ][ floor( rnd() * 6 ) ] * rr( 0.97, 1.03 );
			let t = 0, g = rr( 0.055, 0.09 ), a = 1;
			for ( let k = 0; k < 5; k ++ ) {

				clink( x, t, f, 0.5 * a, 1.1 );
				ping( x, at( t ), rr( 700, 950 ), 0.005, 0.35 * a );				// the plastic tray under it
				t += g;
				g *= 0.62;
				a *= 0.5;

			}

			return hit( [ bq( x, 'hs', 7500, 0.7, - 5 ) ], 0.08 );

		} },
		key: { n: 2, *make() {

			const x = buf( 0.16 );
			ping( x, 0, 210, 0.008, 0.4 );
			puff( x, 0, 1200, 0.6, 0.001, 0.004, 0.18 );
			sweep( x, 0.012, 0.07, () => 1318.5, u => 0.5 * min( 1, u * 18, ( 1 - u ) * 8 ), [ 1, 0.1, 0.12 ] );
			return hit( [ x ] );

		} },
		// thermal printer: one line of dots after another
		feed: { n: 1, *make() {

			const T = 1.96, x = buf( T ), m = 22;
			for ( let k = 0; k < m; k ++ ) {

				const t = k * T / m, d = T / m * rr( 0.55, 0.86 );
				sweep( x, t, d, () => 342, bump( 0.35 ), [ 0.4, 0.5, 0.3, 0.34, 0.2, 0.2, 0.12, 0.1 ], 0.004 );
				puff( x, t, 3100, 0.7, 0.004, 0.02, 0.35, { hold: d - 0.02 } );

			}

			bq( bq( x, 'hp', 400, 0.7, 0, true ), 'lp', 5600, 0.6, 0, true );
			return bed( [ x ] );

		} },
		cut: { n: 1, *make() {

			const x = buf( 0.3 );
			whoosh( x, 0, 0.05, () => 2400, bump( 1 ), 1 );
			puff( x, 0.045, 2100, 0.7, 0.0005, 0.006, 0.8 );
			ping( x, at( 0.045 ), 330, 0.01, 0.5 );
			crackle( x, 0.05, 0.18, 26, 1800, 6500, 0.3 );
			return hit( [ x ], 0.03 );

		} },
		paper: { n: 3, *make() {

			const x = buf( 0.42 );
			whoosh( x, 0, 0.3, curve( [ [ 0, 1600 ], [ 0.5, 3600 ], [ 1, 2200 ] ] ), curve( [ [ 0, 0 ], [ 0.2, 0.5 ], [ 0.5, 0.2 ], [ 0.75, 0.42 ], [ 1, 0 ] ] ), 0.6 );
			crackle( x, 0.02, 0.34, 80, 1500, 7000, 0.42, { curve: 0.9 } );
			return hit( [ x ], 0.04 );

		} },
		page: { n: 3, *make() {

			const x = buf( 0.5 ), d = rr( 0.26, 0.34 );
			whoosh( x, 0, d, curve( [ [ 0, 900 ], [ 0.6, 2600 ], [ 1, 3400 ] ] ), curve( [ [ 0, 0 ], [ 0.65, 0.55 ], [ 1, 0.1 ] ] ), 0.6 );
			crackle( x, 0, d, 40, 1300, 6000, 0.25, { curve: 0.7 } );
			puff( x, d - 0.02, 750, 0.5, 0.004, 0.014, 0.34 );
			puff( x, d - 0.015, 3000, 0.5, 0.004, 0.02, 0.12 );
			return hit( [ x ], 0.05 );

		} },

		// coins, button, relay, and a can falling the length of the machine
		vending: { n: 1, *make() {

			const x = buf( 2.6 );
			for ( const t of [ 0, 0.21, 0.4 ] ) {

				clink( x, t, lr( 4400, 6200 ), 0.2, 0.8 );
				puff( x, t + 0.05, 1500, 0.7, 0.001, 0.006, 0.12 );
				puff( x, t + 0.09, 1100, 0.7, 0.001, 0.006, 0.1 );

			}

			puff( x, 0.72, 1300, 0.7, 0.0008, 0.004, 0.2 );
			sweep( x, 0.735, 0.1, () => 1568, u => 0.15 * min( 1, u * 20, ( 1 - u ) * 8 ), [ 1, 0.1, 0.1 ] );
			puff( x, 0.98, 700, 0.8, 0.0008, 0.008, 0.45 );
			sweep( x, 1, 0.16, () => 118, bump( 0.6 ), [ 0.12, 0.1, 0.08, 0.07, 0.05 ], 0.01 );
			for ( const [ t, a ] of [ [ 1.19, 0.4 ], [ 1.3, 0.55 ], [ 1.46, 1.3 ], [ 1.57, 0.45 ], [ 1.64, 0.22 ], [ 1.69, 0.12 ] ] ) {

				for ( const [ f, d, g ] of [ [ 104, 0.05, 1 ], [ 187, 0.04, 0.7 ], [ 271, 0.035, 0.6 ], [ 412, 0.03, 0.4 ], [ 655, 0.02, 0.3 ] ] ) ping( x, at( t ), f * rr( 0.97, 1.03 ), d, a * g );
				puff( x, t, 1300, 0.5, 0.0006, 0.009, a * 0.5 );
				clink( x, t, 1850, a * 0.1, 0.6, [ 1, 1.62, 2.4 ] );

			}

			return hit( [ x ], 0.2 );

		} },
		// kashu — tab, hiss, tab again
		canOpen: { n: 1, *make() {

			const x = buf( 0.75 );
			clink( x, 0, 2500, 0.2, 0.4, [ 1, 1.6, 2.4 ] );
			puff( x, 0.115, 2400, 0.6, 0.0004, 0.005, 1 );
			ping( x, at( 0.115 ), 620, 0.007, 0.5 );
			whoosh( x, 0.118, 0.34, curve( [ [ 0, 5200 ], [ 1, 3400 ] ] ), u => 0.55 * exp( - u * 6 ), 0.7 );
			puff( x, 0.25, 1700, 0.7, 0.002, 0.012, 0.28 );
			clink( x, 0.33, 2100, 0.1, 0.5, [ 1, 1.6, 2.4 ] );
			crackle( x, 0.13, 0.4, 40, 2500, 7000, 0.14 );
			return hit( [ x ], 0.05 );

		} },

		// ---- the cat

		mewCall: { n: 3, *make( i ) {

			const k = [ 1, 1.07, 0.95 ][ i ], d = [ 0.78, 0.62, 0.92 ][ i ];
			return hit( [ mew( d, [ [ 0, 560 * k ], [ 0.16, 760 * k ], [ 0.4, 850 * k ], [ 0.72, 720 * k ], [ 1, 520 * k ] ],
				[ [ 0, 0.02 ], [ 0.12, 0.12 ], [ 0.36, 0.95 ], [ 0.62, 0.8 ], [ 1, 0.1 ] ], [ [ 0, 0 ], [ 0.3, 0.15 ], [ 0.55, 0.55 ], [ 1, 1 ] ], { shake: 0.02 } ) ], 0.03 );

		} },
		mewSoft: { n: 3, *make( i ) {

			const k = [ 1, 1.08, 0.94 ][ i ], d = [ 0.36, 0.3, 0.44 ][ i ];
			return hit( [ mew( d, [ [ 0, 600 * k ], [ 0.3, 740 * k ], [ 0.6, 700 * k ], [ 1, 560 * k ] ],
				[ [ 0, 0.02 ], [ 0.2, 0.15 ], [ 0.5, 0.55 ], [ 1, 0.05 ] ], [ [ 0, 0 ], [ 0.6, 0.35 ], [ 1, 0.8 ] ], { breath: 0.12, tilt: 1.5 } ) ], 0.03 );

		} },
		mewHappy: { n: 2, *make( i ) {

			const k = [ 1, 1.1 ][ i ];
			return hit( [ mew( 0.5, [ [ 0, 430 * k ], [ 0.4, 560 * k ], [ 0.75, 860 * k ], [ 1, 940 * k ] ],
				[ [ 0, 0.1 ], [ 0.45, 0.25 ], [ 0.75, 0.75 ], [ 1, 0.3 ] ], [ [ 0, 0.4 ], [ 0.7, 0.2 ], [ 1, 0 ] ], { trill: 0.85, breath: 0.08 } ) ], 0.03 );

		} },
		purr: { n: 1, *make() {

			const T = 5.9, x = buf( T ), n = x.length;
			for ( let t = 0; t < T; ) {

				const u = t / T * 2 % 1, out = u < 0.56, v = out ? u / 0.56 : ( u - 0.56 ) / 0.44, a = pow( sin( PI * v ), 0.45 ) * ( out ? 1 : 0.6 ) * rr( 0.8, 1.1 ), q = floor( t * SR );
				ping( x, q, rr( 74, 84 ), 0.009, a, { wrap: true } );
				ping( x, q, rr( 190, 240 ), 0.0055, a * 0.75, { wrap: true, phase: 1 } );
				ping( x, q, rr( 430, 520 ), 0.003, a * 0.35, { wrap: true, phase: 2 } );
				const g = env( bq( noise( 0.03 ), 'bp', out ? 1150 : 1500, 0.6 ), 0.002, 0.006 );
				for ( let i = 0; i < g.length; i ++ ) x[ ( q + i ) % n ] += g[ i ] * a * 0.9;
				t += 1 / ( out ? 26.2 : 23.8 ) * rr( 0.985, 1.015 );

			}

			return bed( [ x ] );

		} },
		eat: { n: 1, *make() {

			const T = 7.7, x = buf( T );
			let t = 0.1;
			while ( t < T - 1.2 ) {

				for ( let k = floor( rr( 4, 8 ) ); k -- && t < T - 0.5; t += rr( 0.24, 0.33 ) ) {

					const a = rr( 0.5, 1 );
					puff( x, t, rr( 1300, 2100 ), 0.8, 0.004, 0.007, 0.3 * a );
					bubbles( x, t, 0.05, 4, 0.8, 2.6, 0.4 * a );
					ping( x, at( t ), rr( 170, 220 ), 0.008, 0.25 * a );
					crackle( x, t + 0.05, 0.06, 6, 1500, 4500, 0.2 * a );

				}

				if ( rnd() < 0.5 ) clink( x, t - 0.1, 2300, 0.05, 0.4, [ 1, 1.6, 2.4 ] );
				t += rr( 0.45, 0.9 );

			}

			return bed( [ x ] );

		} },

		// ---- phone, paper interface

		phone: { n: 1, *make() {

			const x = buf( 1.5 );
			for ( const t of [ 0, 0.3 ] ) sweep( x, t, 0.2, () => 163, bump( 0.4 ), [ 0.5, 0.5, 0.3, 0.2, 0.12, 0.08 ], 0.012 );
			for ( const [ t, f, a ] of [ [ 0.62, 1046.5, 0.8 ], [ 0.76, 1568, 1 ] ] ) {

				ping( x, at( t ), f, 0.16, a * 0.8, { att: 0.002 } );
				ping( x, at( t ), f * 3.94, 0.03, a * 0.12 );
				puff( x, t, 1500, 0.7, 0.0005, 0.003, a * 0.12 );

			}

			return hit( [ x ], 0.1 );

		} },
		tick: { n: 3, *make() {

			const x = buf( 0.06 ), w = rr( 0.94, 1.07 );
			ping( x, 0, 1750 * w, 0.0022, 0.7 );
			ping( x, 0, 720 * w, 0.004, 0.6 );
			puff( x, 0, 2600, 0.6, 0.0003, 0.0012, 0.3 );
			return hit( [ x ] );

		} },
		slideIn: { n: 1, *make() {

			const x = buf( 0.3 );
			whoosh( x, 0, 0.2, curve( [ [ 0, 1000 ], [ 1, 2700 ] ] ), bump( 1.2 ), 0.7 );
			puff( x, 0.185, 800, 0.6, 0.001, 0.006, 0.25 );
			return hit( [ x ], 0.03 );

		} },
		slideOut: { n: 1, *make() {

			const x = buf( 0.26 );
			whoosh( x, 0, 0.18, curve( [ [ 0, 2500 ], [ 1, 900 ] ] ), curve( [ [ 0, 0 ], [ 0.25, 1 ], [ 1, 0 ] ] ), 0.7 );
			return hit( [ x ], 0.03 );

		} },
		type: { n: 5, *make() {

			const x = buf( 0.035 ), w = rr( 0.86, 1.16 );
			ping( x, 0, 1250 * w, 0.0018, 0.6 );
			puff( x, 0, 2300 * w, 0.6, 0.0003, 0.0012, 0.4 );
			return hit( [ x ], 0.006 );

		} },
		stamp: { n: 1, *make() {

			const x = buf( 0.4 );
			ping( x, 0, 112, 0.026, 1, { glide: - 0.2, att: 0.002 } );
			puff( x, 0, 520, 0.6, 0.001, 0.01, 0.6 );
			puff( x, 0, 1900, 0.6, 0.0008, 0.005, 0.25 );
			puff( x, 0.12, 2600, 0.7, 0.006, 0.012, 0.1 );					// the rubber peels off the card
			return hit( [ x ], 0.05 );

		} },
		dots: { n: 2, *make() {

			const x = buf( 0.12 );
			sweep( x, 0, 0.055, () => 380, bump( 0.4 ), [ 0.4, 0.5, 0.3, 0.3, 0.2, 0.2 ], 0.01 );
			puff( x, 0, 3100, 0.7, 0.002, 0.014, 0.4, { hold: 0.03 } );
			return hit( [ bq( x, 'hp', 420, 0.7 ) ] );

		} },
		error: { n: 1, *make() {

			const x = buf( 0.4 );
			for ( const t of [ 0, 0.15 ] ) sweep( x, t, 0.11, () => 233.1, bump( 0.5 ), [ 1, 0.3, 0.3, 0.1, 0.12 ] );
			return hit( [ bq( x, 'lp', 1500, 0.7 ) ] );

		} },

		// ---- sky and road

		thunderFar: { n: 2, *make() {

			return hit( yield* thunder( 5200, 13, 420, 95 ), 0.4 );

		} },
		thunderNear: { n: 1, *make() {

			return hit( yield* thunder( 1100, 11, 2600, 170 ), 0.4 );

		} },
		horn: { n: 1, *make() {

			const x = buf( 0.5 ), a = u => min( 1, u * 22 ) * min( 1, ( 1 - u ) * 12 ), h = [ 0.6, 0.8, 0.9, 1, 0.8, 0.6, 0.5, 0.3, 0.25, 0.15 ];
			sweep( x, 0, 0.42, u => 415.3 - 9 * exp( - u * 30 ), a, h, 0.002 );
			sweep( x, 0, 0.42, u => 523.3 - 12 * exp( - u * 30 ), a, h, 0.002 );
			return hit( [ bq( bq( x, 'lp', 3000, 0.6 ), 'hp', 350, 0.7 ) ], 0.03 );

		} },

		// ---- instruments (notes are picked a few semitones apart and repitched live)

		// felt upright: two slightly detuned strings, stiff partials, the hammer's thud
		piano: { n: 11, *make( i ) {

			const m = 57 + i * 3, f = hz( m ), T = 3.2 - i * 0.12, x = buf( T );
			for ( let k = 1; k <= 9; k ++ ) {

				const q = f * k * sqrt( 1 + 0.0004 * k * k );
				if ( q > SR * 0.42 || q > 5200 ) break;
				const a = pow( k, - 1.7 ) * ( k === 1 ? 1 : 0.9 ), tau = ( 0.95 - i * 0.05 ) / ( 1 + 0.55 * ( k - 1 ) );
				ping( x, 0, q * 0.9994, tau, a * 0.6, { att: 0.006, phase: rr( 0, 0.3 ) } );
				ping( x, 0, q * 1.0007, tau * 0.55, a * 0.5, { att: 0.006, phase: rr( 0, 0.3 ) } );

			}

			const h = env( bq( noise( 0.03 ), 'lp', min( 2400, f * 4 ), 0.7 ), 0.002, 0.005 );
			mix( x, h, 0.22 );
			bq( x, 'lp', 3400, 0.6 );
			return { ch: level( tail( [ x ], 0.3 ), - 17, 0.2 ) };

		} },
		// music box tine
		bell: { n: 5, *make( i ) {

			const f = hz( 69 + i * 6 ), x = buf( 2.2 );
			for ( const [ r, a, tau ] of [ [ 1, 1, 0.6 ], [ 1.0021, 0.35, 0.45 ], [ 2, 0.1, 0.25 ], [ 3.01, 0.07, 0.14 ], [ 5.43, 0.09, 0.05 ], [ 8.9, 0.04, 0.02 ] ] ) {

				if ( f * r < SR * 0.42 ) ping( x, 0, f * r, tau, a, { att: 0.0015 } );

			}

			puff( x, 0, 3200, 1, 0.0004, 0.0015, 0.12 );
			return { ch: level( tail( [ x ], 0.3 ), - 17, 0.2 ) };

		} },
		// upright bass, plucked
		bass: { n: 5, *make( i ) {

			const f = hz( 36 + i * 4 ), x = buf( 2.4 );
			for ( let k = 1; k <= 7; k ++ ) ping( x, 0, f * k, 0.8 / ( 1 + 0.8 * ( k - 1 ) ), pow( k, - 1.4 ) * ( k === 2 ? 1.4 : 1 ), { att: 0.012 } );
			puff( x, 0, 700, 0.7, 0.002, 0.008, 0.15 );
			return { ch: level( tail( [ x ], 0.3 ), - 17, 0.2 ) };

		} },
		// brush on a snare head: a swell of hiss
		brush: { n: 3, *make() {

			const x = buf( 0.3 );
			puff( x, 0, rr( 2400, 3200 ), 0.5, 0.03, 0.06, 1 );
			puff( x, 0, 900, 0.6, 0.015, 0.03, 0.35 );
			return { ch: level( tail( [ x ], 0.05 ), - 20, 0.05 ) };

		} },
	};

	return { recipes, *cook( name, i = 0 ) {

		seed = 7 + i * 7919;
		for ( let k = 0; k < name.length; k ++ ) seed = Math.imul( seed, 31 ) + name.charCodeAt( k ) | 0;
		return yield* recipes[ name ].make( i );

	} };

}

// sample rates per recipe: dull sounds are stored small (the whole set stays under 40 MB)
const RATE = {
	wash: 22050, eave: 22050, gutter: 22050, tyres: 22050, eat: 22050, piano: 22050, bell: 22050, brush: 22050,
	purr: 16000, thunderNear: 11025,
	oden: 8000, vend: 8000, fridge: 8000, lamp: 8000, room: 8000, town: 8000, train: 8000, engine: 8000, thunderFar: 8000, bass: 8000
};

// render order: what is heard first is made first
const FIRST = [ 'wash', 'patter', 'tick', 'vinyl', 'tok', 'town', 'piano', 'bell', 'bass', 'brush', 'phone', 'slideIn', 'slideOut', 'type',
	'stepWet', 'stepPuddle', 'eave', 'gutter', 'drops', 'umbOpen', 'umbClose' ];

// ---- the composition ------------------------------------------------------------
// D major. The motif is a step and a third falling (B A F#). Harmony walks IV iii vi ii IV V9sus ii-V I.
// A bar: m = melody [beat, midi, beats], p = pad voicing, b = bass note; chords are voiced so the parts move by step.

const bar = ( p, b, m, p2, b2 ) => ( { p, b, m, p2, b2 } );
const THEME = [
	bar( [ 59, 62, 66 ], 43, [ [ 0, 71, 1.5 ], [ 1.5, 69, 0.5 ], [ 2, 66, 2 ] ] ),
	bar( [ 57, 61, 64 ], 42, [ [ 0, 69, 1.5 ], [ 1.5, 71, 0.5 ], [ 2, 73, 2 ] ] ),
	bar( [ 57, 61, 62 ], 47, [ [ 0, 74, 1.5 ], [ 1.5, 73, 0.5 ], [ 2, 69, 1 ], [ 3, 66, 1 ] ] ),
	bar( [ 55, 59, 62 ], 40, [ [ 0, 67, 3 ] ] ),
	bar( [ 54, 59, 62 ], 43, [ [ 0, 71, 1.5 ], [ 1.5, 69, 0.5 ], [ 2, 66, 1 ], [ 3, 69, 1 ] ] ),
	bar( [ 55, 59, 62 ], 45, [ [ 0, 74, 1.5 ], [ 1.5, 76, 0.5 ], [ 2, 73, 2 ] ] ),
	bar( [ 55, 59, 62 ], 40, [ [ 0, 71, 1 ], [ 1, 67, 1 ], [ 2, 69, 1 ], [ 3, 61, 1 ] ], [ 55, 57, 61 ], 45 ),
	bar( [ 54, 57, 64 ], 38, [ [ 0, 62, 1 ], [ 1, 64, 3 ] ] )
];
const HOME = bar( [ 54, 57, 64 ], 38, [ [ 0, 62, 4 ] ] );
// the run climbs: the motif one step higher each bar over a rising bass
const CLIMB = [
	bar( [ 55, 59, 62 ], 40, [ [ 0, 71, 1.5 ], [ 1.5, 69, 0.5 ], [ 2, 66, 1 ], [ 3, 71, 1 ] ] ),
	bar( [ 57, 61, 64 ], 42, [ [ 0, 73, 1.5 ], [ 1.5, 71, 0.5 ], [ 2, 69, 1 ], [ 3, 73, 1 ] ] ),
	bar( [ 59, 62, 66 ], 43, [ [ 0, 74, 1.5 ], [ 1.5, 73, 0.5 ], [ 2, 71, 1 ], [ 3, 74, 1 ] ] ),
	bar( [ 59, 61, 64 ], 45, [ [ 0, 76, 1.5 ], [ 1.5, 74, 0.5 ], [ 2, 73, 1 ], [ 3, 76, 1 ] ] )
];
const PEAK = [
	bar( [ 59, 62, 66 ], 43, [ [ 0, 83, 1.5 ], [ 1.5, 81, 0.5 ], [ 2, 78, 2 ] ] ),
	bar( [ 57, 61, 64 ], 42, [ [ 0, 81, 1.5 ], [ 1.5, 83, 0.5 ], [ 2, 85, 2 ] ] ),
	bar( [ 59, 62, 66 ], 47, [ [ 0, 86, 1.5 ], [ 1.5, 85, 0.5 ], [ 2, 81, 1 ], [ 3, 78, 1 ] ] ),
	bar( [ 59, 62, 67 ], 45, [ [ 0, 79, 2 ], [ 2, 81, 1 ], [ 3, 85, 1 ] ] )
];

// events: [ beat, instrument, midi, beats, velocity ]
function arrange( bars, f ) {

	const ev = [];
	bars.forEach( ( B, i ) => {

		if ( B ) f( B, i * 4, i, ( beat, inst, midi, len, vel ) => ev.push( [ i * 4 + beat, inst, midi, len, vel ] ) );

	} );
	ev.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	return ev;

}

function padBar( B, add, vel ) {

	const n = B.p2 ? 2 : 4;
	for ( const m of B.p ) add( 0, 'pad', m, n, vel );
	if ( B.p2 ) for ( const m of B.p2 ) add( 2, 'pad', m, 2, vel );

}

function score() {

	const S = ( bpm, bars, f, loop = 0 ) => ( { bpm, beats: bars.length * 4, loop, ev: arrange( bars, f ) } );
	const title = [ ...THEME, null, null ];
	const street = [ THEME[ 0 ], null, THEME[ 3 ], null, THEME[ 2 ], null, THEME[ 7 ], null ];
	const run = [ ...THEME.slice( 0, 8 ), ...CLIMB, ...PEAK ];
	const ending = [ ...THEME.slice( 0, 7 ), HOME, HOME ];
	return {
		title: S( 63, title, ( B, t, i, add ) => {

			padBar( B, add, 0.5 );
			if ( i % 2 === 0 ) add( 0, 'bass', B.b, 3.5, 0.4 );
			for ( const [ b, m, l ] of B.m ) add( b, 'piano', m, l, b ? 0.62 : 0.75 );

		} ),
		street: S( 60, street, ( B, t, i, add ) => {

			for ( const m of B.p ) add( 0, 'pad', m, 8, 0.55 );
			if ( i === 0 ) for ( const [ b, m, l ] of B.m ) add( b, 'piano', m, l, 0.4 );
			if ( i === 4 ) add( 2, 'piano', 73, 2, 0.35 ), add( 3.5, 'piano', 69, 2, 0.3 );
			if ( i === 6 ) add( 1, 'piano', 76, 3, 0.3 );

		} ),
		shop: S( 100, THEME, ( B, t, i, add ) => {

			for ( const [ b, m, l ] of B.m ) add( b, 'bell', m + 12, l, 0.7 ), add( b, 'piano', m, l, 0.5 );
			for ( const b of [ 0, 2 ] ) add( b, 'bass', ( b && B.b2 || B.b ) + 12, 1, 0.7 );
			for ( const b of [ 1, 2.5, 3 ] ) for ( const m of ( b > 1 && B.p2 || B.p ) ) add( b, 'piano', m + 12, 0.4, 0.25 );
			for ( let b = 0; b < 4; b ++ ) add( b + 0.5, 'brush', 0, 0.4, b & 1 ? 0.35 : 0.2 );

		} ),
		cat: S( 72, [ THEME[ 0 ], THEME[ 1 ], THEME[ 2 ], THEME[ 3 ], THEME[ 4 ], THEME[ 5 ], THEME[ 6 ], THEME[ 7 ] ], ( B, t, i, add ) => {

			for ( const [ b, m, l ] of B.m ) add( b, 'bell', m + 12, l, 0.85 );
			// broken chord under the tune, one tine at a time
			[ 0, 1, 2, 1 ].forEach( ( k, j ) => add( j + 0.5, 'bell', ( j > 1 && B.p2 || B.p )[ k ] + 12, 1, 0.22 ) );
			padBar( B, add, 0.18 );

		} ),
		run: S( 76, run, ( B, t, i, add ) => {

			const g = Math.min( 1, 0.45 + i * 0.05 ), peak = i >= 12;
			padBar( B, add, g );
			if ( peak ) for ( const m of B.p ) add( 0, 'pad', m + 12, 4, 0.55 );
			for ( const [ b, m, l ] of B.m ) {

				add( b, 'piano', m, l, 0.55 + 0.4 * g );
				if ( peak ) add( b, 'piano', m - 12, l, 0.55 ), add( b, 'bell', m, l, 0.35 );

			}

			for ( let b = 0; b < 4; b += i < 4 ? 2 : 1 ) add( b, 'bass', B.b2 && b >= 2 ? B.b2 : B.b, i < 4 ? 2 : 1, ( b ? 0.55 : 0.8 ) * g );
			// broken chords in eighths carry the running
			if ( i >= 4 ) for ( let k = 0; k < 8; k ++ ) add( k / 2, 'piano', ( k >= 4 && B.p2 || B.p )[ [ 0, 1, 2, 1 ][ k % 4 ] ] + 12, 0.5, 0.2 + 0.15 * g );
			if ( i >= 2 ) for ( let k = 0; k < 8; k ++ ) add( k / 2, 'brush', 0, 0.3, ( k % 4 === 2 ? 0.8 : k & 1 ? 0.25 : 0.4 ) * g );

		}, 48 ),
		ending: S( 58, ending, ( B, t, i, add ) => {

			if ( i === 8 ) return;
			const last = i === 7;
			padBar( last ? { p: [ 54, 57, 61, 64 ] } : B, ( b, inst, m, l, v ) => add( b, inst, m, last ? 8 : l, v ), 0.75 );
			add( 0, 'bass', B.b, last ? 8 : 3.5, 0.6 );
			if ( last ) {

				// the tune comes home, and the chord is rolled
				add( 0, 'piano', 62, 8, 0.8 );
				[ 66, 69, 73, 76 ].forEach( ( m, k ) => add( 1 + k * 0.45, 'piano', m, 6, 0.45 ) );
				add( 4, 'bell', 86, 4, 0.3 );
				return;

			}

			for ( const [ b, m, l ] of B.m ) add( b, 'piano', m, l, 0.8 ), i >= 4 && add( b, 'bell', m + 12, l, 0.25 );
			for ( const m of B.p ) add( 2, 'piano', m, 2, 0.22 );

		}, - 1 )
	};

}

// ---- playing it -----------------------------------------------------------------

const STATES = [ 'off', 'title', 'street', 'shop', 'cat', 'run', 'ending' ];
const clamp = ( v, a = 0, b = 1 ) => Math.min( b, Math.max( a, + v || 0 ) );
const INST = { piano: [ 57, 3, 0.44 ], bell: [ 69, 6, 0.27 ], bass: [ 36, 4, 0.36 ], brush: [ 0, 1, 0.09 ] };

export class SoundScape {

	// context: render into a given (offline) context; worker: false forces main-thread rendering
	constructor( { context = null, worker = true } = {} ) {

		this.ctx = null;
		this.ready = null;
		this._ext = context;
		this._useWorker = worker;
		this._buf = {};
		this._vol = { master: 1, music: 1, sfx: 1, ambience: 1 };
		this._state = 'off';
		this._fade = 2;
		this._loops = {};
		this._last = new Map();
		this._paused = false;
		this._musicAt = - 1e9;
		this._hold = { purr: false, eat: false };
		this._env = { x: 3, z: 4, yaw: 0, inside: 0, door: 0, cold: 0, eave: 0, umb: 0, rain: 1 };
		this._car = { d: 1e3, t: 0 };

	}

	start() {

		if ( this.ctx ) {

			// a later tap must not undo a deliberate suspend(), only wake a context the browser stopped
			if ( ! this._paused ) this.resume();
			return Promise.resolve();

		}

		try {

			const AC = typeof window !== 'undefined' && ( window.AudioContext || window.webkitAudioContext );
			const ctx = this._ext || ( AC ? new AC() : null );
			if ( ! ctx ) return Promise.resolve();
			this.ctx = ctx;
			this._graph();
			this.ready = this._cook().catch( e => console.warn( 'sound: render failed', e ) );
			if ( ! this._ext ) {

				const r = ctx.resume();
				if ( r ) r.catch( () => {} );
				this._timer = setInterval( () => this._sequence(), 120 );

			}

		} catch ( e ) {

			console.warn( 'sound: unavailable', e );
			this.ctx = null;

		}

		return Promise.resolve();

	}

	/** the browser holds the sound back: nobody has tapped yet, or a call had the speaker */
	get suspended() { return !! this.ctx && ! this._ext && ! this._paused && this.ctx.state !== 'running'; }

	suspend() {

		this._paused = true;
		if ( this.ctx && ! this._ext ) this.ctx.suspend().catch( () => {} );

	}

	resume() {

		this._paused = false;
		if ( this.ctx && ! this._ext ) this.ctx.resume().catch( () => {} );

	}

	/** a menu is open: weather and music go on behind it */
	duck( on ) {

		if ( this.ctx ) this._set( this._back.gain, on ? 0.32 : 1, on ? 0.16 : 0.4 );

	}

	volumes( v = {} ) {

		for ( const k in this._vol ) if ( v[ k ] !== undefined ) this._vol[ k ] = clamp( v[ k ] );
		if ( ! this.ctx ) return;
		for ( const k in this._vol ) this._set( this._bus[ k ].gain, this._vol[ k ], 0.05 );

	}

	// ---- graph

	_graph() {

		const c = this.ctx;
		const gain = ( dest, v = 1 ) => {

			const g = c.createGain();
			g.gain.value = v;
			if ( dest ) g.connect( dest );
			return g;

		};

		const filter = ( dest, type, f, q = 0.5 ) => {

			const b = c.createBiquadFilter();
			b.type = type;
			b.frequency.value = f;
			b.Q.value = q;
			b.connect( dest );
			return b;

		};

		this._gain = gain;
		this._filter = filter;

		// soft limiter: straight up to -5 dBFS, then bends and never passes -1.8 dBFS
		const clip = c.createWaveShaper(), curve = new Float32Array( 4097 ), K = 0.56, TOP = 0.81;
		for ( let i = 0; i < curve.length; i ++ ) {

			const v = ( i / 2048 - 1 ) * 2, a = Math.abs( v );
			curve[ i ] = Math.sign( v ) * ( a < K ? a : K + ( TOP - K ) * Math.tanh( ( a - K ) / ( TOP - K ) ) );

		}

		clip.curve = curve;
		clip.connect( c.destination );
		const pre = gain( clip, 0.5 );

		const master = gain( pre, this._vol.master );
		const bus = this._bus = { master };
		// fixed trims set the balance; the volume sliders sit above them
		const TRIM = { music: 1.8, sfx: 1.7, ambience: 0.47 };
		this._back = gain( master );		// weather and music, which step back while a menu is open
		for ( const k in TRIM ) bus[ k ] = gain( gain( k === 'sfx' ? master : this._back, TRIM[ k ] ), this._vol[ k ] );

		// two small rooms from generated impulse responses
		const room = ( seconds, tau, lp, early, out = bus.sfx ) => {

			const n = Math.round( seconds * c.sampleRate ), b = c.createBuffer( 2, n, c.sampleRate );
			let s = 12345;
			const rnd = () => ( s = ( s * 48271 ) % 2147483647 ) / 2147483647;
			for ( let ch = 0; ch < 2; ch ++ ) {

				const d = b.getChannelData( ch ), k = 1 - Math.exp( - 6.283 * lp / c.sampleRate );
				let y = 0;
				for ( let i = 0; i < n; i ++ ) {

					y += k * ( rnd() * 2 - 1 - y );
					d[ i ] = y * Math.exp( - i / ( tau * c.sampleRate ) );

				}

				for ( const t of early ) d[ Math.round( ( t + ch * 0.0007 ) * c.sampleRate ) ] += 0.6;

			}

			const v = c.createConvolver();
			v.buffer = b;
			v.connect( out );
			const send = gain( null, 0 );
			send.to = v;
			return send;

		};

		// the music gets its own soft hall, which is also what makes it wide
		this._mus = gain( bus.music );
		const hall = this._hall = room( 1.2, 0.32, 2800, [], bus.music );
		hall.gain.value = 0.5;
		this._mus.connect( hall );
		this._shopSend = room( 0.35, 0.07, 6500, [ 0.0071, 0.0113, 0.0179 ] );
		this._streetSend = room( 0.25, 0.05, 1800, [ 0.031 ] );
		this._streetSend.gain.value = 0.18;
		this._fx = gain( bus.sfx );
		this._fx.connect( this._shopSend );
		this._fx.connect( this._streetSend );
		this._patch( this._streetSend, true );
		this._ui = gain( bus.sfx );		// interface sounds stay dry

		// weather: everything under the open sky goes through the walls when she is indoors
		this._wallG = gain( bus.ambience );
		this._wall = filter( this._wallG, 'lowpass', 18000 );
		this._sky = gain( this._wall );
		this._dip = filter( this._sky, 'peaking', 3200, 0.7 );	// keeps the rain from getting hard
		this._dip.gain.value = - 2.5;

		// the ceiling speaker
		this._speakerG = gain( bus.music, 0.1 );
		const lp = filter( this._speakerG, 'lowpass', 3500, 0.7 );
		this._speaker = filter( filter( lp, 'highpass', 320, 0.7 ), 'peaking', 1500, 1 );
		this._speaker.gain.value = 4;

		// pad: a soft reed-ish wave
		this._wave = c.createPeriodicWave( new Float32Array( [ 0, 0, 0, 0, 0, 0, 0 ] ), new Float32Array( [ 0, 1, 0.32, 0.16, 0.06, 0.04, 0.02 ] ) );
		this._pad = filter( this._mus, 'lowpass', 1400 );
		this._song = score();
		this._play = null;
		this._leaving = [];

	}

	// an unconnected convolver costs nothing
	_patch( send, on ) {

		if ( !! send.on === on ) return;
		send.on = on;
		if ( on ) send.connect( send.to );
		else send.disconnect();

	}

	// ---- rendering the buffers (worker if possible, otherwise in slices on this thread)

	_jobs() {

		const K = kitchen( 8000 ), names = Object.keys( K.recipes );
		names.sort( ( a, b ) => ( FIRST.indexOf( a ) + 1 || 99 ) - ( FIRST.indexOf( b ) + 1 || 99 ) );
		const jobs = [];
		for ( const n of names ) for ( let i = 0; i < K.recipes[ n ].n; i ++ ) jobs.push( [ n, i, RATE[ n ] || 32000 ] );
		return jobs;

	}

	_store( name, i, sr, ch ) {

		const b = this.ctx.createBuffer( ch.length, ch[ 0 ].length, sr );
		ch.forEach( ( x, c ) => b.getChannelData( c ).set( x ) );
		( this._buf[ name ] || ( this._buf[ name ] = [] ) )[ i ] = b;
		this.bytes = ( this.bytes || 0 ) + ch.length * ch[ 0 ].length * 4;
		this._startLoop( name );

	}

	_cook() {

		const jobs = this._jobs();
		const t0 = performance.now();
		const done = () => this.cookTime = performance.now() - t0;
		let next = 0;

		const inline = () => new Promise( ( resolve, reject ) => {

			this.thread = 'main';
			const kitchens = {};
			let gen = null, job = null;
			const slice = () => {

				try {

					const end = performance.now() + 12;
					while ( performance.now() < end ) {

						if ( ! gen ) {

							if ( next >= jobs.length ) return done(), resolve();
							job = jobs[ next ];
							const k = kitchens[ job[ 2 ] ] || ( kitchens[ job[ 2 ] ] = kitchen( job[ 2 ] ) );
							gen = k.cook( job[ 0 ], job[ 1 ] );

						}

						const r = gen.next();
						if ( r.done ) {

							this._store( job[ 0 ], job[ 1 ], job[ 2 ], r.value.ch );
							gen = null;
							next ++;

						}

					}

					setTimeout( slice, 4 );

				} catch ( e ) {

					reject( e );

				}

			};

			setTimeout( slice, 0 );

		} );

		if ( ! this._useWorker ) return inline();

		return new Promise( ( resolve, reject ) => {

			let worker = null, url = null, watchdog = 0, over = false;
			const quit = () => {

				clearTimeout( watchdog );
				if ( worker ) worker.terminate();
				if ( url ) URL.revokeObjectURL( url );

			};

			const fallback = () => {

				if ( over ) return;
				over = true;
				quit();
				inline().then( resolve, reject );

			};

			try {

				const src = `const kitchen = ${ kitchen.toString() };
const kitchens = {};
onmessage = e => {
	for ( const [ name, i, sr ] of e.data ) {
		const g = ( kitchens[ sr ] || ( kitchens[ sr ] = kitchen( sr ) ) ).cook( name, i );
		let r;
		do r = g.next(); while ( ! r.done );
		postMessage( { name, i, sr, ch: r.value.ch }, r.value.ch.map( x => x.buffer ) );
	}
};`;
				url = URL.createObjectURL( new Blob( [ src ], { type: 'text/javascript' } ) );
				worker = new Worker( url );
				const arm = () => {

					clearTimeout( watchdog );
					watchdog = setTimeout( fallback, 5000 );

				};

				worker.onerror = e => {

					e.preventDefault();
					fallback();

				};

				worker.onmessage = e => {

					if ( over ) return;
					const d = e.data;
					this.thread = 'worker';
					this._store( d.name, d.i, d.sr, d.ch );
					next ++;
					if ( next < jobs.length ) return arm();
					over = true;
					quit();
					done();
					resolve();

				};

				arm();
				worker.postMessage( jobs );

			} catch ( e ) {

				fallback();

			}

		} );

	}

	// ---- beds and places

	// name → [ destination, panned ]
	_startLoop( name ) {

		const spec = {
			wash: [ '_dip' ], patter: [ '_dip' ], drops: [ '_dip' ], town: [ '_sky' ],
			eave: [ '_sky', 1 ], gutter: [ '_sky', 2 ], lamp: [ '_sky', 1 ], vend: [ '_sky', 1 ], tyres: [ '_sky', 1 ], engine: [ '_sky', 1 ],
			vinyl: [ 'ambience' ], tok: [ 'ambience' ], room: [ 'ambience' ], fridge: [ 'ambience', 1 ], oden: [ 'ambience', 1 ],
			purr: [ '_fx' ], eat: [ '_fx' ]
		}[ name ];
		if ( ! spec || ! this._buf[ name ] || ! this._buf[ name ][ 0 ] ) return;
		// the sparse layers run twice, the copy slower, so their loop cannot be picked out
		const c = this.ctx, dest = this[ spec[ 0 ] ] || this._bus[ spec[ 0 ] ], twice = name === 'tok' || name === 'drops', n = spec[ 1 ] === 2 || twice ? 2 : 1;
		for ( let k = 0; k < n; k ++ ) {

			const id = k ? name + k : name, buffer = this._buf[ name ][ 0 ];
			const src = c.createBufferSource(), g = this._gain( null, 0 );
			src.buffer = buffer;
			src.loop = true;
			if ( twice && k ) src.playbackRate.value = 0.83;
			src.connect( g );
			let pan = null;
			if ( spec[ 1 ] && c.createStereoPanner ) {

				pan = c.createStereoPanner();
				g.connect( pan );
				pan.connect( dest );

			} else g.connect( dest );

			src.start( 0, ( 0.13 + 0.47 * k ) * buffer.duration );
			this._loops[ id ] = { src, g, pan, on: true, silent: Infinity };

		}

		this._mix( true );

	}

	_set( param, v, tc = 0.12 ) {

		const last = this._last.get( param );
		if ( last !== undefined && Math.abs( last - v ) <= 0.004 * Math.abs( v ) + 1e-5 ) return;
		this._last.set( param, v );
		param.setTargetAtTime( v, this.ctx.currentTime, tc );

	}

	// loudness and direction of a source seen from the listener: [ gain, pan ]
	_at( x, z, ref, fall = 1.4 ) {

		const e = this._env, dx = x - e.x, dz = z - e.z, d = Math.hypot( dx, dz );
		const pan = ( dx * Math.cos( e.yaw ) - dz * Math.sin( e.yaw ) ) / Math.max( 1.2, d );
		return [ Math.pow( ref / Math.max( ref, d ), fall ), clamp( pan * 0.85, - 1, 1 ) ];

	}

	_loop( id, gain, pan, tc ) {

		const l = this._loops[ id ];
		if ( ! l ) return;
		if ( id === 'tok' || id === 'drops' ) this._loop( id + '1', gain *= 0.72, pan, tc );
		// a bed nobody can hear is taken out of the graph
		const now = this.ctx.currentTime;
		if ( gain > 0.001 ) {

			l.silent = Infinity;
			if ( ! l.on ) l.src.connect( l.g ), l.on = true;

		} else if ( l.silent === Infinity ) l.silent = now;
		else if ( l.on && now - l.silent > 2 ) l.src.disconnect(), l.on = false;

		this._set( l.g.gain, gain, tc );
		if ( pan !== undefined && l.pan ) this._set( l.pan.pan, pan );

	}

	_mix( force ) {

		if ( force ) this._last.clear(), this.volumes();
		const e = this._env, out = 1 - e.inside, r = e.rain, open = out * ( 1 - 0.85 * e.eave );
		const canopy = e.umb * open * Math.min( 1, r * 1.3 );

		// indoors the sky is muffled; the door lets it back in
		this._set( this._wall.frequency, e.inside ? 420 * Math.pow( 12, e.door ) : 18000, 0.1 );
		this._set( this._wallG.gain, e.inside ? 0.58 + 0.3 * e.door : 1, 0.1 );
		this._patch( this._shopSend, !! e.inside );
		this._patch( this._streetSend, ! e.inside );
		this._set( this._shopSend.gain, 0.45 * e.inside, 0.1 );
		this._set( this._streetSend.gain, 0.18 * out, 0.1 );
		this._set( this._speakerG.gain, e.inside ? 0.85 : 0.08 + 0.3 * e.door, 0.15 );

		const heavy = Math.min( 1, r * 1.6 );
		this._loop( 'wash', 0.3 * Math.pow( r, 0.8 ) + 0.02, undefined, 0.6 );
		this._loop( 'patter', 0.36 * heavy * r * ( 1 - 0.45 * e.eave ) * ( 1 - 0.25 * canopy ), undefined, 0.6 );
		this._loop( 'drops', 0.3 * Math.min( 1, r * 4 ) * ( 1.2 - 0.7 * r ) * ( 1 - 0.4 * e.eave ), undefined, 0.6 );
		this._loop( 'vinyl', 0.27 * canopy * Math.min( 1, r * 1.3 ) );
		this._loop( 'tok', 0.26 * canopy );
		this._loop( 'town', 0.13 );

		// the eave is a line, so take the closest point of it
		const ex = clamp( e.x, - 7.6, 7.6 ), [ eg, ep ] = this._at( ex, 1.25, 1.2, 1.1 );
		this._loop( 'eave', 0.4 * eg * Math.min( 1, 0.3 + r ), ep );
		[ - 7.7, 7.7 ].forEach( ( x, k ) => {

			const [ g, p ] = this._at( x, 0.3, 1.3 );
			this._loop( k ? 'gutter1' : 'gutter', 0.34 * g * Math.min( 1, 0.25 + r ), p );

		} );
		const place = ( id, x, z, ref, v, inner ) => {

			const [ g, p ] = this._at( x, z, ref );
			// through the shop wall
			this._loop( id, v * g * ( inner ? e.inside + out * ( 0.04 + 0.25 * e.door ) : 1 ), p );

		};

		place( 'vend', - 5.8, 1.2, 1, 0.2 );
		place( 'lamp', - 5, 10.4, 1.5, 0.05 );
		place( 'fridge', - 2.8, - 10.9, 1.5, 0.22 + 0.2 * e.cold, true );
		place( 'oden', 5.15, - 8.7, 0.8, 0.22, true );
		this._loop( 'room', 0.09 * e.inside );
		this._loop( 'purr', this._hold.purr ? 0.3 : 0, undefined, 0.5 );
		this._loop( 'eat', this._hold.eat ? 0.3 : 0, undefined, 0.15 );

		if ( this.ctx.currentTime - this._car.t > 0.6 ) this._loop( 'tyres', 0 ), this._loop( 'engine', 0 );

	}

	update( dt, s = {} ) {

		if ( ! this.ctx || this._paused ) return;
		const e = this._env;
		for ( const k of [ 'x', 'z', 'yaw' ] ) if ( Number.isFinite( s[ k ] ) ) e[ k ] = s[ k ];
		if ( s.inside !== undefined ) e.inside = s.inside ? 1 : 0;
		if ( s.doorOpen !== undefined ) e.door = clamp( s.doorOpen );
		if ( s.fridgeOpen !== undefined ) e.cold = clamp( s.fridgeOpen );
		if ( s.underEave !== undefined ) e.eave = s.underEave ? 1 : 0;
		if ( s.umbrellaOpen !== undefined ) e.umb = clamp( s.umbrellaOpen );
		if ( s.rainLevel !== undefined ) e.rain = clamp( s.rainLevel );
		this._mix();
		// the last train, now and then
		const now = this.ctx.currentTime;
		if ( this._train === undefined ) this._train = now + 25;
		if ( now > this._train ) {

			this._train = now + 60 + 60 * Math.random();
			this._one( 'train', { gain: 0.3, pan: - 0.5, dest: this._sky } );

		}

		this._sequence();

	}

	// ---- one-shots

	_one( name, { gain = 1, rate = 1, pan = 0, delay = 0, dest = this._fx, i } = {} ) {

		const list = this.ctx && ! this._paused && this._buf[ name ];
		if ( ! list ) return null;
		const have = list.filter( Boolean );
		if ( ! have.length ) return null;
		// never the same take twice running
		let k = i;
		if ( k === undefined ) {

			const prev = this._prev || ( this._prev = {} );
			k = Math.floor( Math.random() * have.length );
			if ( k === prev[ name ] ) k = ( k + 1 ) % have.length;
			prev[ name ] = k;

		}

		const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
		src.buffer = have[ k % have.length ];
		src.playbackRate.value = rate;
		g.gain.value = gain;
		src.connect( g );
		if ( pan && c.createStereoPanner ) {

			const p = c.createStereoPanner();
			p.pan.value = clamp( pan, - 1, 1 );
			g.connect( p );
			p.connect( dest );

		} else g.connect( dest );

		src.start( c.currentTime + Math.max( 0, delay ) );
		src.amp = g;
		return src;

	}

	footstep( { side = 0, surface, strength = 0.7, wetness, inside, wet } = {} ) {

		surface = surface || ( inside ? 'floor' : wet === false ? 'mat' : 'wet' );
		const s = clamp( strength ), w = clamp( wetness === undefined ? 1 : wetness );
		const pan = side === 'left' || side < 0 ? - 0.14 : side === 'right' || side > 0 ? 0.14 : 0;
		const rate = 0.93 + 0.14 * Math.random();
		const [ name, g ] = { puddle: [ 'stepPuddle', 0.62 ], floor: [ 'stepFloor', 0.4 ], mat: [ 'stepMat', 0.4 ] }[ surface ] || [ 'stepWet', 0.62 ];
		this._one( name, { gain: g * ( 0.45 + 0.55 * s ), rate, pan } );
		if ( surface === 'floor' && w > 0.25 && Math.random() < 0.55 * w ) this._one( 'squeak', { gain: 0.1 * w * ( 0.5 + s ), rate, pan, delay: 0.04 } );

	}

	splash( strength = 1 ) {

		const s = clamp( strength );
		this._one( 'splash', { gain: 0.25 + 0.4 * s, rate: 1.12 - 0.2 * s } );

	}

	umbrella( open ) {

		this._one( open ? 'umbOpen' : 'umbClose', { gain: 0.55 } );

	}

	// our own three notes: up a fifth-less step and settle (E B C#)
	chime() {

		[ [ 88, 0 ], [ 83, 0.21 ], [ 85, 0.42 ] ].forEach( ( [ m, t ], k ) => this._note( 'bell', m, k === 2 ? 0.8 : 0.62, t, this._fx ) );

	}

	doorSlide( open ) {

		this._one( open ? 'doorOpen' : 'doorShut', { gain: 0.45 } );

	}

	fridge( open ) {

		this._one( open ? 'fridgeOpen' : 'fridgeShut', { gain: 0.36 } );

	}

	knock() {

		this._one( 'knock', { gain: 0.34 } );

	}

	pickup( kind = 'wrap' ) {

		this._one( [ 'wrap', 'bottle', 'cup', 'can' ].includes( kind ) ? kind : 'wrap', { gain: 0.4 } );

	}

	_many( name, n, gap, gain, jitter = 0, dest ) {

		n = Math.round( clamp( n, 1, 24 ) );
		for ( let k = 0; k < n; k ++ ) this._one( name, { gain, delay: k * gap + Math.random() * jitter, rate: 1 + ( Math.random() - 0.5 ) * jitter, dest } );

	}

	beep( n = 1 ) {

		this._many( 'beep', n, 0.14, 0.2 );

	}

	cash() {

		this._one( 'drawer', { gain: 0.42 } );

	}

	coins( n = 3 ) {

		this._many( 'coin', n, 0.13, 0.3, 0.05 );

	}

	atmKeys( n = 4 ) {

		this._many( 'key', n, 0.19, 0.3, 0.04 );

	}

	printer( seconds = 2 ) {

		const s = clamp( seconds, 0.3, 12 ), src = this._one( 'feed', { gain: 0.25 } );
		if ( ! src ) return;
		src.loop = true;
		const end = this.ctx.currentTime + s;
		src.amp.gain.setTargetAtTime( 0, end - 0.04, 0.008 );
		src.stop( end );
		this._one( 'cut', { gain: 0.3, delay: s + 0.05 } );

	}

	paper() {

		this._one( 'paper', { gain: 0.32 } );

	}

	vendingBuy() {

		const [ g, p ] = this._at( - 5.8, 1.2, 1.8 );
		this._one( 'vending', { gain: 0.6 * Math.max( 0.3, g ), pan: p } );

	}

	canOpen() {

		this._one( 'canOpen', { gain: 0.45 } );

	}

	page() {

		this._one( 'page', { gain: 0.28, dest: this._ui } );

	}

	meow( kind = 'call' ) {

		const name = { soft: 'mewSoft', happy: 'mewHappy' }[ kind ] || 'mewCall';
		this._one( name, { gain: name === 'mewCall' ? 0.34 : 0.26, rate: 0.96 + 0.08 * Math.random() } );

	}

	purr( on = true ) {

		this._hold.purr = !! on;
		if ( this.ctx ) this._mix();

	}

	eat( on = true ) {

		this._hold.eat = !! on;
		if ( this.ctx ) this._mix();

	}

	phone( on = true ) {

		if ( on !== false ) this._one( 'phone', { gain: 0.34, dest: this._ui } );

	}

	ui( name = 'tick' ) {

		const map = { tick: [ 'tick', 0.14 ], open: [ 'slideIn', 0.2 ], close: [ 'slideOut', 0.18 ], type: [ 'type', 0.1 ], stamp: [ 'stamp', 0.4 ], print: [ 'dots', 0.16 ], phone: [ 'phone', 0.34 ], error: [ 'error', 0.16 ] };
		const [ n, g ] = map[ name ] || map.tick;
		this._one( n, { gain: g, dest: this._ui } );

	}

	thunder( delaySeconds = 2, distance01 = 0.7 ) {

		const d = clamp( distance01 );
		this._one( d < 0.35 ? 'thunderNear' : 'thunderFar', { gain: 0.9 - 0.5 * d, delay: delaySeconds, pan: ( Math.random() - 0.5 ) * 0.6, dest: this._sky } );

	}

	// called every frame while a car is about; pan -1..1, metres, m/s. Also accepts one object.
	carPass( pan = 0, distance = 1e3, speed = 0 ) {

		if ( typeof pan === 'object' && pan ) ( { pan = 0, distance = 1e3, speed = 0 } = pan );
		if ( ! this.ctx || this._paused ) return;
		const car = this._car, now = this.ctx.currentTime, dt = now - car.t;
		const closing = dt > 0 && dt < 0.3 ? clamp( ( car.d - distance ) / dt, - 14, 14 ) : 0;
		car.d = distance;
		car.t = now;
		const v = clamp( speed / 10 ), near = distance > 70 ? 0 : 1 / ( 1 + Math.pow( distance / 6, 1.6 ) );
		this._loop( 'tyres', 1.4 * near * v, clamp( pan, - 1, 1 ), 0.08 );
		this._loop( 'engine', 0.4 * near * ( 0.4 + 0.6 * v ), clamp( pan, - 1, 1 ), 0.08 );
		const doppler = 1 + closing / 343;
		for ( const [ id, r ] of [ [ 'tyres', 0.8 + 0.25 * v ], [ 'engine', 0.75 + 0.45 * v ] ] ) {

			const l = this._loops[ id ];
			if ( l ) this._set( l.src.playbackRate, r * doppler, 0.1 );

		}

	}

	horn( pan = 0 ) {

		this._one( 'horn', { gain: 0.34, pan } );

	}

	// ---- music

	// a note on a sampled instrument: nearest take, repitched
	_note( inst, midi, vel, delay, dest, release = 0 ) {

		const list = this.ctx && ! this._paused && this._buf[ inst ];
		if ( ! list ) return;
		const [ base, step, g ] = INST[ inst ];
		let i = step > 1 ? Math.round( ( midi - base ) / step ) : Math.floor( Math.random() * 3 );
		i = Math.max( 0, i );
		while ( i > 0 && ! list[ i ] ) i --;
		if ( ! list[ i ] ) return;
		const c = this.ctx, t = c.currentTime + Math.max( 0, delay ), src = c.createBufferSource(), amp = c.createGain();
		src.buffer = list[ i ];
		if ( step > 1 ) src.playbackRate.value = Math.pow( 2, ( midi - base - i * step ) / 12 );
		amp.gain.value = g * vel * vel * 1.3;
		src.connect( amp );
		if ( c.createStereoPanner && inst !== 'bass' ) {

			// low to the left, high to the right, as at a keyboard
			const p = c.createStereoPanner();
			p.pan.value = clamp( ( midi - 68 ) / 45 + ( inst === 'brush' ? 1.2 : 0 ), - 0.45, 0.45 );
			amp.connect( p );
			p.connect( dest );

		} else amp.connect( dest );

		src.start( t );
		if ( release ) {

			// damper
			amp.gain.setValueAtTime( amp.gain.value, t + release );
			amp.gain.setTargetAtTime( 0, t + release, 0.18 );
			src.stop( t + release + 1.2 );

		}

	}

	_padNote( midi, vel, delay, len, dest ) {

		const c = this.ctx, t = c.currentTime + Math.max( 0, delay ), amp = c.createGain(), f = 440 * Math.pow( 2, ( midi - 69 ) / 12 );
		const a = Math.min( 1.1, len * 0.3 );
		amp.gain.setValueAtTime( 0, t );
		amp.gain.linearRampToValueAtTime( 0.019 * vel, t + a );
		amp.gain.setValueAtTime( 0.019 * vel, t + len );
		amp.gain.setTargetAtTime( 0, t + len, 0.45 );
		for ( const cents of [ - 3.5, 3.5 ] ) {

			const o = c.createOscillator();
			o.setPeriodicWave( this._wave );
			o.frequency.value = f;
			o.detune.value = cents;
			o.connect( amp );
			o.start( t );
			o.stop( t + len + 2.5 );

		}

		amp.connect( dest );

	}

	music( state = 'off', { fade = 2.5 } = {} ) {

		if ( ! STATES.includes( state ) ) return;
		this._state = state;
		this._fade = clamp( fade, 0.05, 20 );
		this._sequence();

	}

	// schedule what falls inside the next 0.7 s; a new state comes in on the old one's next bar line
	_sequence() {

		const c = this.ctx;
		if ( c && this._hall ) {

			if ( this._state !== 'off' ) this._musicAt = c.currentTime;
			this._patch( this._hall, c.currentTime - this._musicAt < 6 );

		}

		if ( ! c || this._paused || ! this._song || ! this._buf.bass || ! this._buf.bass[ 4 ] ) return;
		const now = c.currentTime, ahead = now + 0.7;
		let p = this._play;
		if ( this._state !== ( p ? p.state : 'off' ) ) {

			let at = now + 0.08;
			if ( p ) {

				const barLen = 240 / p.song.bpm;
				const next = p.t0 + Math.ceil( ( at - p.t0 ) / barLen ) * barLen;
				if ( next - now < 4.5 ) at = next;
				p.until = at;
				for ( const g of [ p.out, p.pad ] ) g.gain.setTargetAtTime( 0, at, this._fade / 4 );
				p.dead = at + this._fade * 1.5;
				this._leaving.push( p );

			}

			p = this._play = null;
			if ( this._state !== 'off' ) {

				const out = this._gain( null, 0 ), shop = this._state === 'shop';
				out.connect( shop ? this._speaker : this._mus );
				const pad = this._gain( null, 0 );
				pad.connect( shop ? this._speaker : this._pad );
				const up = { run: 0.6, ending: 0.9 }[ this._state ] || 1;
				for ( const g of [ out, pad ] ) {

					g.gain.setValueAtTime( 0, at );
					g.gain.linearRampToValueAtTime( up, at + Math.min( 1.5, this._fade * 0.5 ) );

				}

				p = this._play = { state: this._state, song: this._song[ this._state ], out, pad, t0: at, i: 0, offset: 0, until: Infinity };

			}

		}

		this._leaving = this._leaving.filter( q => {

			this._feed( q, Math.min( ahead, q.until ) );
			if ( now < q.dead ) return true;
			q.out.disconnect();
			q.pad.disconnect();
			return false;

		} );
		if ( p ) this._feed( p, ahead );

	}

	_feed( p, ahead ) {

		const { song } = p, beat = 60 / song.bpm, now = this.ctx.currentTime;
		for ( let guard = 0; guard < 400; guard ++ ) {

			if ( p.i >= song.ev.length ) {

				if ( song.loop < 0 ) return;
				p.offset += song.beats - song.loop;
				p.i = song.ev.findIndex( v => v[ 0 ] >= song.loop );

			}

			const [ b, inst, midi, len, vel ] = song.ev[ p.i ];
			const t = p.t0 + ( p.offset + b ) * beat;
			if ( t >= ahead || t >= p.until ) return;
			p.i ++;
			if ( t < now - 0.2 ) continue;	// fell behind (a stalled tab): drop, do not bunch up
			const human = inst === 'pad' ? 0 : ( Math.random() - 0.5 ) * 0.012;
			const delay = t - now + human;
			if ( inst === 'pad' ) this._padNote( midi, vel, delay, len * beat, p.pad );
			else this._note( inst, midi, vel * ( 0.94 + 0.12 * Math.random() ), delay, p.out, inst === 'piano' ? len * beat + 0.15 : 0 );

		}

	}

}
