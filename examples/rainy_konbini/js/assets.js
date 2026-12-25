import * as THREE from 'three';

// Asset access for both worlds:
//  - development: files are fetched from ./assets/
//  - single-file build: tools/build_single.mjs embeds them as <script type="text/plain" data-asset="name">base64</script>

const BASE = new URL( '../assets/', import.meta.url );
const cache = new Map();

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

export async function loadImage( name ) {

	const blob = new Blob( [ await loadBytes( name ) ], { type: MIME[ name.split( '.' ).pop() ] || 'application/octet-stream' } );
	return createImageBitmap( blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } );

}

/** Colour texture (sRGB) by default; pass { srgb:false } for data. flipY is baked in, so uv (0,0) is the bottom-left as usual. */
export async function loadTexture( name, { srgb = true, repeat = false, aniso = 8, mipmaps = true } = {} ) {

	const blob = new Blob( [ await loadBytes( name ) ], { type: MIME[ name.split( '.' ).pop() ] } );
	const bmp = await createImageBitmap( blob, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' } );
	const t = new THREE.Texture( bmp );
	t.flipY = false;
	t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	t.anisotropy = aniso;
	if ( repeat ) t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.generateMipmaps = mipmaps;
	t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
	t.needsUpdate = true;
	return t;

}

/** Inflate a deflate-raw payload (used for geometry and light data). */
export async function inflate( buffer ) {

	const s = new Blob( [ buffer ] ).stream().pipeThrough( new DecompressionStream( 'deflate-raw' ) );
	return new Response( s ).arrayBuffer();

}
