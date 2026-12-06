/** Declarative suggestions; source selection remains explicit and deterministic. */
export const presets={
 travel_cinematic:{colorGrading:{preset:'warm_cinematic',intensity:.6},audio:{ambientVolume:.8,musicVolume:.25,normalize:true},transition:{type:'crossfade',duration:.5},suggestedClipSeconds:6,fit:'cover'},
 travel_dynamic:{colorGrading:{preset:'natural',intensity:.3},audio:{ambientVolume:.7,musicVolume:.35,normalize:true},transition:{type:'cut',duration:0},suggestedClipSeconds:2,fit:'cover'},
 documentary:{colorGrading:{preset:'none',intensity:0},audio:{ambientVolume:1,musicVolume:.15,normalize:true},transition:{type:'cut',duration:0},suggestedClipSeconds:8,fit:'contain'},
 photo_dump:{colorGrading:{preset:'natural',intensity:.1},width:1080,height:1350,fit:'contain',quality:90},
 minimal:{colorGrading:{preset:'none',intensity:0},audio:{ambientVolume:1,musicVolume:0,normalize:false},transition:{type:'cut',duration:0},suggestedClipSeconds:6,fit:'contain'}
} as const;
export function getPresets(){return presets;}
