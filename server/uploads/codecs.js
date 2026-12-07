import decodeJPEG,{init as initJPEG} from '@jsquash/jpeg/decode.js';
import encodeJPEG,{init as initJPEGEncoder} from '@jsquash/jpeg/encode.js';
import decodePNG,{init as initPNG} from '@jsquash/png/decode.js';
import decodeWebP,{init as initWebP} from '@jsquash/webp/decode.js';
let modules,encoderReady;const ready=new Map();
export function configureImageCodecs(value){modules=value;}
export async function decodeImage(format,bytes){
 if(!modules)throw new Error('Image codecs unavailable');
 const table={jpeg:[initJPEG,decodeJPEG],png:[initPNG,decodePNG],webp:[initWebP,decodeWebP]},codec=table[format];if(!codec)throw new Error('Unsupported codec');
 if(!ready.has(format))ready.set(format,Promise.resolve(codec[0](modules[format])));await ready.get(format);
 return codec[1](bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
}
export async function encodeImage(image){
 if(!modules)throw new Error('Image codecs unavailable');encoderReady||=Promise.resolve(initJPEGEncoder(modules.jpegEncoder));await encoderReady;
 for(let i=0;i<image.data.length;i+=4){const alpha=image.data[i+3]/255;for(let channel=0;channel<3;channel++)image.data[i+channel]=Math.round(image.data[i+channel]*alpha+255*(1-alpha));image.data[i+3]=255;}
 return new Uint8Array(await encodeJPEG(image,{quality:90,progressive:false,optimize_coding:true,trellis_multipass:false}));
}
