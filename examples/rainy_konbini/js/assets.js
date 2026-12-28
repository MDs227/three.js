import * as THREE from 'three';
import { inflateSync } from 'three/addons/libs/fflate.module.js';

// Asset access for both worlds:
//  - development: files are fetched from ./assets/
//  - single-file build: tools/build_single.mjs embeds them as <script type="text/plain" data-asset="name">base64</script>

const BASE = ( () => { try { return new URL( '../assets/', import.meta.url ); } catch ( e ) { return null; } } )(); // about:srcdoc has no base
const cache = new Map();

// WebKit before 17 ignores some createImageBitmap options: plain <img> elements there. A browser inside another app only names the version of iOS
const OLD_WEBKIT = ( () => { const ua = navigator.userAgent, m = / OS (\d+)_\d.* like Mac OS X/.exec( ua ) || /^(?!.*(?:chrome|android)).*version\/(\d+).*safari/i.exec( ua ); return !! m && + m[ 1 ] < 17; } )();

function embedded( name ) {

	const el = document.querySelector( `script[data-asset="${ name }"]` );
	if ( ! el ) return null;
	const bin = atob( el.textContent.trim() );
	const out = new Uint8Array( bin.length );
	for ( let i = 0; i < bin.length; i ++ ) out[ i ] = bin.charCodeAt( i );
	el.remove(); // free the text once decoded
	return out.buffer;

}

/** @returns {Promise<ArrayBuffer>} */
export function loadBytes( name ) {

	if ( ! cache.has( name ) ) cache.set( name, ( async () => {

		const e = embedded( name );
		if ( e ) return e;
		if ( ! BASE ) throw new Error( `asset ${ name } is missing` );
		const r = await fetch( new URL( name, BASE ) );
		if ( ! r.ok ) throw new Error( `asset ${ name }: HTTP ${ r.status }` );
		return r.arrayBuffer();

	} )() );
	return cache.get( name );

}

export async function loadText( name ) {

	return new TextDecoder().decode( await loadBytes( name ) );

}

const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };

async function element( blob ) {

	const url = URL.createObjectURL( blob ), img = new Image();
	img.src = url;
	try { await img.decode(); } finally { URL.revokeObjectURL( url ); }
	return img;

}

/** The picture as it is in the file: no colour conversion, transparency not multiplied in. */
export const decode = ( blob, options ) => OLD_WEBKIT ? element( blob ) : createImageBitmap( blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...options } );

export async function loadImage( name ) {

	return decode( new Blob( [ await loadBytes( name ) ], { type: MIME[ name.split( '.' ).pop() ] || 'application/octet-stream' } ) );

}

/** Colour texture (sRGB) by default; pass { srgb:false } for data. flipY is baked in, so uv (0,0) is the bottom-left as usual. */
export async function loadTexture( name, { srgb = true, repeat = false, aniso = 8, mipmaps = true } = {} ) {

	const blob = new Blob( [ await loadBytes( name ) ], { type: MIME[ name.split( '.' ).pop() ] } );
	const t = new THREE.Texture( await decode( blob, { imageOrientation: 'flipY' } ) );
	t.flipY = OLD_WEBKIT;
	t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	t.anisotropy = aniso;
	if ( repeat ) t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.generateMipmaps = mipmaps;
	t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
	t.needsUpdate = true;
	return t;

}

/** GLTFLoader plugin: pictures are decoded straight from the file, because a sandboxed page may not fetch the blob URLs the loader would make. */
export const gltfImages = parser => ( {
	name: 'EXT_texture_webp',
	async loadTexture( index ) {

		const def = parser.json.textures[ index ];
		const image = parser.json.images[ def.extensions ? def.extensions.EXT_texture_webp.source : def.source ];
		const blob = new Blob( [ await parser.getDependency( 'bufferView', image.bufferView ) ], { type: image.mimeType } );
		const t = new THREE.Texture( await decode( blob ) );
		t.flipY = false;
		t.anisotropy = 8;
		t.needsUpdate = true;
		return t;

	}
} );

/** Inflate a deflate-raw payload (used for geometry and light data). */
export async function inflate( buffer ) {

	let raw;
	try { raw = new DecompressionStream( 'deflate-raw' ); } catch ( e ) { return inflateSync( new Uint8Array( buffer ) ).buffer; } // iOS learnt it with 16.4
	return new Response( new Blob( [ buffer ] ).stream().pipeThrough( raw ) ).arrayBuffer();

}
