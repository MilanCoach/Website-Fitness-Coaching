import {readFile} from 'node:fs/promises';
import {configureImageCodecs} from '../server/uploads/codecs.js';
const paths={jpeg:'@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm',jpegEncoder:'@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm',png:'@jsquash/png/codec/pkg/squoosh_png_bg.wasm',webp:'@jsquash/webp/codec/dec/webp_dec.wasm'};
export async function initialiseNodeImageCodecs(){const entries=await Promise.all(Object.entries(paths).map(async([name,path])=>[name,await WebAssembly.compile(await readFile(new URL('../node_modules/'+path,import.meta.url)))]));configureImageCodecs(Object.fromEntries(entries));}
