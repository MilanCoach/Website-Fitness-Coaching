const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const crcUpdate=(crc,bytes)=>{for(let i=0;i<bytes.length;i++)crc=table[(crc^bytes[i])&255]^(crc>>>8);return crc;};
const record=(size,values)=>{const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);for(const [at,value,length]of values)length===2?view.setUint16(at,value,true):view.setUint32(at,value>>>0,true);return bytes;};
export function zipFiles(files,read){
 const stream=new TransformStream(),writer=stream.writable.getWriter();
 const completion=(async()=>{
  const central=[];let offset=0;
  try{
   for(const [index,file]of files.entries()){
    const name=encoder.encode((String(index+1).padStart(2,'0')+'-'+file.name).replace(/[\\/\x00-\x1f]/g,'_')),start=offset;
    const header=record(30,[[0,0x04034b50,4],[4,20,2],[6,0x0808,2],[12,33,2],[26,name.length,2]]);await writer.write(header);await writer.write(name);offset+=header.length+name.length;
    const object=await read(file);if(!object)throw new Error('Document unavailable');const reader=object.body.getReader();let crc=0xffffffff,size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;crc=crcUpdate(crc,value);size+=value.length;await writer.write(value);offset+=value.length;}
    crc=(crc^0xffffffff)>>>0;const descriptor=record(16,[[0,0x08074b50,4],[4,crc,4],[8,size,4],[12,size,4]]);await writer.write(descriptor);offset+=16;
    const directory=record(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x0808,2],[14,33,2],[16,crc,4],[20,size,4],[24,size,4],[28,name.length,2],[42,start,4]]);central.push(directory,name);
   }
   const start=offset;for(const part of central){await writer.write(part);offset+=part.length;}
   await writer.write(record(22,[[0,0x06054b50,4],[8,files.length,2],[10,files.length,2],[12,offset-start,4],[16,start,4]]));await writer.close();
  }catch(error){await writer.abort(error).catch(()=>{});}
 })();
 return {body:stream.readable,completion};
}
