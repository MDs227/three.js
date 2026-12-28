// A photograph as the copier in the shop would print it: white margin, a line of type, and after the errand the receipt beside it.
import { t, tri } from './i18n.js';
import { ENDINGS, ITEMS } from './script.js';

const PAPER = '#f5f1e6', INK = '#23272e', RAIN = '#7d8791';
// the families ui.js loads
const GOTHIC = '"Tsuki Gothic", "Hiragino Sans", "Noto Sans TC", sans-serif', MINCHO = '"Tsuki Mincho", "Tsuki Chinese", "Hiragino Mincho ProN", serif', DOT = '"Tsuki Dot", "Tsuki Dot TC", "Tsuki Gothic", "Tsuki Chinese", monospace';

/** @returns {Promise<{ url: string, name: string, width: number, height: number }>} */
export async function makeCard( { picture, receipt = null } ) {

	const c = document.createElement( 'canvas' ), g = c.getContext( '2d' );
	const w = picture.naturalWidth || picture.width, h = picture.naturalHeight || picture.height;
	const W = 1600, margin = 48;
	const slip = receipt ? 430 : 0, pw = W - margin * 2 - ( slip ? slip + 40 : 0 ), ph = receipt ? Math.max( 760, Math.round( pw * h / w ) ) : Math.round( pw * h / w );
	c.width = W; c.height = ph + margin + 120;
	g.fillStyle = PAPER; g.fillRect( 0, 0, c.width, c.height );
	cover( g, picture, w, h, margin, margin, pw, ph, receipt ? 0.8 : 0.5 ); // the painted endings have their people on the right
	g.fillStyle = INK; g.textBaseline = 'alphabetic';
	g.font = `700 38px ${ MINCHO }`; g.fillText( '雨夜のコンビニ', margin, ph + margin + 70 );
	const x = margin + g.measureText( '雨夜のコンビニ' ).width + 26, now = new Date();
	g.font = `20px ${ GOTHIC }`; g.fillStyle = RAIN;
	g.fillText( `TSUKI MART   ${ now.getFullYear() }.${ String( now.getMonth() + 1 ).padStart( 2, '0' ) }.${ String( now.getDate() ).padStart( 2, '0' ) }`, x, ph + margin + 68 );
	if ( receipt ) print( g, receipt, W - margin - slip, margin, slip, ph );
	const blob = await new Promise( r => c.toBlob( r, 'image/jpeg', 0.92 ) );
	return { url: URL.createObjectURL( blob ), name: 'amayo-no-konbini.jpg', width: c.width, height: c.height };

}

function cover( g, img, w, h, x, y, W, H, focus ) {

	const k = Math.max( W / w, H / h ), sw = W / k, sh = H / k;
	g.drawImage( img, ( w - sw ) * focus, ( h - sh ) / 2, sw, sh, x, y, W, H );

}

function print( g, r, x, y, w, h ) {

	const right = x + w;
	let v = y + 34;
	const line = ( a, b, size = 24, font = DOT, color = INK ) => {

		g.font = `${ size }px ${ font }`; g.fillStyle = color; g.textAlign = 'left'; g.fillText( a, x, v );
		if ( b !== undefined ) { g.textAlign = 'right'; g.fillText( b, right, v ); }
		g.textAlign = 'left'; v += Math.round( size * 1.5 );

	};

	const rule = () => { g.strokeStyle = INK; g.setLineDash( [ 5, 6 ] ); g.lineWidth = 1.5; g.beginPath(); g.moveTo( x, v - 14 ); g.lineTo( right, v - 14 ); g.stroke(); g.setLineDash( [] ); v += 14; };
	line( 'TSUKI MART', undefined, 48 );
	line( `ツキマート ${ t( 'rc.branch' ) }`, undefined, 24 );
	v += 6; rule();
	for ( const id of r.items ) { const it = ITEMS[ id ]; if ( it ) line( tri( it.label )[ 0 ], `¥${ it.price }` ); }
	rule();
	v += 10; line( t( 'rc.total' ), `¥${ r.total }`, 40 ); v -= 6;
	rule();
	for ( const [ k, value ] of [ [ 'rc.time', `${ Math.floor( r.time / 60 ) }:${ String( Math.round( r.time ) % 60 ).padStart( 2, '0' ) }` ], [ 'rc.dist', `${ Math.round( r.distance ) } m` ], [ 'rc.splash', String( r.splashes ) ], [ 'rc.wet', `${ Math.round( r.wet * 100 ) } %` ] ] ) line( t( k ), value );
	rule();
	const e = ENDINGS[ r.ending ];
	v += 16;
	g.font = `700 34px ${ MINCHO }`; g.fillStyle = INK; g.fillText( tri( e.title )[ 0 ], x, v ); v += 46;
	g.font = `22px ${ GOTHIC }`;
	for ( const row of tri( e.text )[ 0 ].split( '\n' ) ) for ( const part of wrap( g, row, w ) ) { if ( v < y + h - 8 ) g.fillText( part, x, v ); v += 36; }
}

function wrap( g, text, w ) {

	const out = [];
	let row = '';
	const words = /[ぁ-龯]/.test( text ) ? [ ...text ] : text.match( /[^ ]* ?/g );
	for ( const c of words ) { if ( g.measureText( row + c ).width > w && row ) { out.push( row ); row = c; } else row += c; }
	if ( row ) out.push( row );
	return out;

}
