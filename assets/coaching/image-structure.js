export const MAX_IMAGE_PIXELS=4000000,MAX_IMAGE_DIMENSION=8192;
const bad=()=>{const error=new Error('malformed_image');error.code='malformed_image';throw error;};
const ascii=(bytes,start,length)=>String.fromCharCode(...bytes.slice(start,start+length));
const table=Uint32Array.from({length:256},(_,value)=>{for(let i=0;i<8;i++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
const crc=bytes=>{let value=0xffffffff;for(const byte of bytes)value=table[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;};
export function inspectImageStructure(bytes,format,limits={}){
 const maxPixels=limits.maxPixels||MAX_IMAGE_PIXELS,maxDimension=limits.maxDimension||MAX_IMAGE_DIMENSION;
 const dimensions=(format,width,height)=>{if(!width||!height||width>maxDimension||height>maxDimension||width*height>maxPixels){const error=new Error('image_dimensions_exceeded');error.code='image_dimensions_exceeded';throw error;}return {format,width,height};};
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(format==='jpeg'){
  if(bytes.length<20||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)bad();let offset=2,found;
  while(offset<bytes.length-2){if(bytes[offset++]!==255)bad();while(bytes[offset]===255)offset++;const marker=bytes[offset++];if(marker===218){if(!found)bad();return found;}if(marker===0||marker===216||marker===217||marker>=208&&marker<=215)bad();if(offset+2>bytes.length)bad();const length=view.getUint16(offset);if(length<2||offset+length>bytes.length)bad();if([192,193,194].includes(marker)){if(found||length<8||bytes[offset+2]!==8)bad();found=dimensions(format,view.getUint16(offset+5),view.getUint16(offset+3));}offset+=length;}
  bad();
 }
 if(format==='png'){
  if(bytes.length<45||[137,80,78,71,13,10,26,10].some((byte,index)=>bytes[index]!==byte))bad();let offset=8,found,hasData=false;
  while(offset+12<=bytes.length){const size=view.getUint32(offset),type=ascii(bytes,offset+4,4);if(size>bytes.length-offset-12)bad();if(crc(bytes.subarray(offset+4,offset+8+size))!==view.getUint32(offset+8+size))bad();
   if(type==='IHDR'){if(offset!==8||size!==13)bad();found=dimensions(format,view.getUint32(offset+8),view.getUint32(offset+12));if(bytes[offset+18]!==0||bytes[offset+19]!==0||bytes[offset+20]>1)bad();}else if(!found)bad();
   if(type==='acTL'||type==='fcTL'||type==='fdAT')bad();if(type==='IDAT')hasData=true;if(type==='IEND'){if(size||!hasData||offset+12!==bytes.length)bad();return found;}offset+=size+12;
  }bad();
 }
 if(format==='webp'){
  if(bytes.length<30||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,4)!=='WEBP'||view.getUint32(4,true)!==bytes.length-8)bad();let offset=12,found,hasImage=false;
  while(offset+8<=bytes.length){const type=ascii(bytes,offset,4),size=view.getUint32(offset+4,true),at=offset+8;if(size>bytes.length-at)bad();
   if(type==='VP8X'){if(size!==10||bytes[at]&2)bad();found=dimensions(format,1+bytes[at+4]+(bytes[at+5]<<8)+(bytes[at+6]<<16),1+bytes[at+7]+(bytes[at+8]<<8)+(bytes[at+9]<<16));}
   if(type==='ANIM'||type==='ANMF')bad();
   if(type==='VP8 '){if(size<10||bytes[at]&1||ascii(bytes,at+3,3)!=='\x9d\x01\x2a')bad();const actual=dimensions(format,view.getUint16(at+6,true)&16383,view.getUint16(at+8,true)&16383);if(found&&(found.width!==actual.width||found.height!==actual.height))bad();found=actual;hasImage=true;}
   if(type==='VP8L'){if(size<5||bytes[at]!==47)bad();const bits=view.getUint32(at+1,true),actual=dimensions(format,(bits&16383)+1,((bits>>>14)&16383)+1);if(found&&(found.width!==actual.width||found.height!==actual.height))bad();found=actual;hasImage=true;}
   offset=at+size+(size&1);
  }if(offset!==bytes.length||!found||!hasImage)bad();return found;
 }bad();
}
