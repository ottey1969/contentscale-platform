'use strict';
// The ContentScale Connect plugin as an installable zip (WordPress: Plugins → Add New → Upload Plugin), built from
// wordpress/contentscale-connect. Stored entries (no compression): small, and no extra dependency.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const DIR=path.join(__dirname,'..','wordpress','contentscale-connect');
const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const crc32=buf=>{if(typeof zlib.crc32==='function')return zlib.crc32(buf)>>>0;let c=0xffffffff;for(const b of buf)c=table[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0};
function buildPluginZip(dir=DIR){
 const files=fs.readdirSync(dir).filter(f=>/\.(php|js|txt|md)$/.test(f)).sort();
 const local=[],central=[];let offset=0;
 for(const file of files){
  const data=fs.readFileSync(path.join(dir,file)),name=Buffer.from('contentscale-connect/'+file),crc=crc32(data);
  const head=Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50,0);head.writeUInt16LE(20,4);head.writeUInt16LE(0x0800,6);head.writeUInt16LE(0,8);
  head.writeUInt16LE(0,10);head.writeUInt16LE(0x5b21,12);head.writeUInt32LE(crc,14);head.writeUInt32LE(data.length,18);
  head.writeUInt32LE(data.length,22);head.writeUInt16LE(name.length,26);head.writeUInt16LE(0,28);
  local.push(head,name,data);
  const entry=Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50,0);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(0x0800,8);
  entry.writeUInt16LE(0,10);entry.writeUInt16LE(0,12);entry.writeUInt16LE(0x5b21,14);entry.writeUInt32LE(crc,16);
  entry.writeUInt32LE(data.length,20);entry.writeUInt32LE(data.length,24);entry.writeUInt16LE(name.length,28);
  entry.writeUInt32LE(offset,42);
  central.push(entry,name);
  offset+=30+name.length+data.length;
 }
 const size=central.reduce((n,b)=>n+b.length,0),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);
 end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
let cached;
function registerPluginDownload(app){
 app.get('/wp-connect/contentscale-connect.zip',(req,res)=>{
  try{cached=cached||buildPluginZip()}catch{return res.status(503).type('text').send('Plugin unavailable')}
  res.set('Content-Type','application/zip');
  res.set('Content-Disposition','attachment; filename="contentscale-connect.zip"');
  res.set('Cache-Control','public, max-age=300');
  res.send(cached);
 });
}
module.exports={buildPluginZip,registerPluginDownload};
