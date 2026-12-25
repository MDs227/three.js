// Written by tools/bake.py. value = ( byte / 255 )^3 * scale = irradiance / pi
export const GI_DATA = {
	"ceil": {"file": "gi_ceil.webp", "type": "map", "size": [192, 144], "x": [-7.8, 7.8], "z": [-11.8, -0.05], "scale": 0.63402},
	"floor": {"file": "gi_floor.webp", "type": "map", "size": [640, 480], "x": [-7.8, 7.8], "z": [-11.8, -0.05], "scale": 0.97003},
	"ground": {"file": "gi_ground.webp", "type": "map", "size": [1408, 848], "x": [-24, 24], "z": [-1, 27.5], "scale": 0.70162},
	"in": {"file": "gi_in.webp", "type": "volume", "n": [64, 12, 48], "lo": [-7.9, 0, -11.9], "hi": [7.9, 3, -0.05], "scale": 2.81857},
	"out": {"file": "gi_out.webp", "type": "volume", "n": [56, 12, 44], "lo": [-24, 0, -13], "hi": [24, 9, 27.5], "scale": 0.55009}
};
