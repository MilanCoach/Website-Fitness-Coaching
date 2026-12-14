import {createServer} from 'node:http';
import {connect} from 'node:net';
import {createHash,timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const MAX_BYTES=10*1024*1024;
export async function scanWithClamd(bytes,{host=process.env.CLAMD_HOST||'127.0.0.1',port=Number(process.env.CLAMD_PORT||3310)}={}){
 return new Promise((resolve,reject)=>{const socket=connect({host,port}),parts=[];let size=0;socket.setTimeout(45000);socket.on('error',reject);socket.once('end',()=>socket.destroy(new Error('Scanner closed before returning a verdict')));socket.once('close',()=>reject(new Error('Scanner closed before returning a verdict')));socket.on('timeout',()=>socket.destroy(new Error('Scanner timeout')));socket.on('data',data=>{size+=data.length;if(size>4096){socket.destroy(new Error('Invalid scanner response'));return;}parts.push(data);if(data.includes(0)){const answer=Buffer.concat(parts).toString('utf8').replace(/\0.*$/s,'').trim();socket.destroy();if(answer==='stream: OK')resolve(true);else if(/^stream: .+ FOUND$/.test(answer))resolve(false);else reject(new Error('Invalid scanner response'));}});socket.on('connect',async()=>{try{socket.write('zINSTREAM\0');for(let offset=0;offset<bytes.length;offset+=65536){const part=bytes.subarray(offset,offset+65536),length=Buffer.alloc(4);length.writeUInt32BE(part.length);if(!socket.write(Buffer.concat([length,part])))await new Promise(resolve=>socket.once('drain',resolve));}socket.write(Buffer.alloc(4));}catch(error){socket.destroy();reject(error);}});});
}
export function createScannerServer({token=process.env.NUTRITION_SCAN_TOKEN,scan=scanWithClamd}={}){
 if(typeof token!=='string'||token.length<32)throw new Error('Set a private NUTRITION_SCAN_TOKEN of at least 32 characters.');let active=0;
 return createServer(async(request,response)=>{const json=(status,value)=>{response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(value));};
  if(request.method!=='POST'||request.url!=='/scan')return json(404,{});const provided=request.headers.authorization||'',expected='Bearer '+token,hash=value=>createHash('sha256').update(value).digest();if(!timingSafeEqual(hash(provided),hash(expected)))return json(401,{});if(active>=2)return json(503,{});active++;
  try{const chunks=[];let length=0;for await(const chunk of request){length+=chunk.length;if(length>MAX_BYTES)return json(413,{});chunks.push(chunk);}const bytes=Buffer.concat(chunks);if(!bytes.length)return json(400,{});const sha256=createHash('sha256').update(bytes).digest('hex');if(request.headers['x-content-sha256']!==sha256)return json(400,{});const clean=await scan(bytes);return json(200,{clean,sha256});}catch{return json(503,{});}finally{active--;}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const server=createScannerServer();server.requestTimeout=65000;server.headersTimeout=10000;server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1');}
