// Digital catalogue for new sales. The server independently validates SKUs, price and format.
export const digitalCatalog = {
 "amsterdam:dual": {title:"AMSTERDAM",format:"WAV + MP3",cents:199},
 "blasted:dual": {title:"BLASTED",format:"WAV + MP3",cents:199},
 "wideopen:dual": {title:"WIDE OPEN",format:"WAV + MP3",cents:199},
 "inmyveins:dual": {title:"IN MY VEINS",format:"WAV + MP3",cents:199},
 "chemtrails:dual": {title:"CHEMTRAILS",format:"WAV + MP3",cents:199},
 "collection:2026-v2": {title:"2026 Collection",format:"WAV + MP3",cents:599}
} as const;
export type DigitalSku = keyof typeof digitalCatalog;
export function hasOverlap(skus: string[]) {return new Set(skus).size!==skus.length||(skus.includes("collection:2026-v2")&&skus.length>1);}
