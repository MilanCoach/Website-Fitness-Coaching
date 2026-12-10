import jpeg from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm';
import jpegEncoder from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm';
import png from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm';
import webp from '@jsquash/webp/codec/dec/webp_dec.wasm';
import {configureImageCodecs} from './uploads/codecs.js';
import worker from './worker.js';
import {domainRoute} from './domain-routing.js';
configureImageCodecs({jpeg,jpegEncoder,png,webp});
export default {...worker,async fetch(request,env,context){const response=domainRoute(request,env)||await worker.fetch(request,env,context);if(env.BILLING_ENVIRONMENT==='test'){const secured=new Response(response.body,response);secured.headers.set('X-Robots-Tag','noindex, nofollow');return secured;}return response;}};
