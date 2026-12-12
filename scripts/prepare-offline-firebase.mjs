// Prepare pinned, public Firebase ESM modules on the deployment server.
// This avoids depending on the browser's incidental CDN cache after a cold start.
import {mkdir,writeFile} from 'node:fs/promises';
const version='11.10.0',base='https://www.gstatic.com/firebasejs/'+version+'/';
const names=['firebase-app.js','firebase-auth.js','firebase-firestore.js'];
const dest='sitecam-firebase';
await mkdir(dest,{recursive:true});
for(const name of names){
 const r=await fetch(base+name,{redirect:'error',signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw Error('Firebase asset unavailable: '+name+' '+r.status);
 let source=await r.text();
 if(source.length<100||source.length>5000000||!/javascript|ecmascript/i.test(r.headers.get('content-type')||''))throw Error('Invalid Firebase asset: '+name);
 // Convert only exact version-pinned SDK references to same-origin sibling files.
 source=source.replaceAll(base,'./');
 if(/https:\/\/www\.gstatic\.com\/firebasejs\//.test(source))throw Error('Unexpected Firebase SDK version: '+name);
 // The modular browser SDK may only import the known sibling modules.
 for(const m of source.matchAll(/(?:\bfrom\s*|\bimport\s*)["'](\.\/[^"']+)["']/g)){
  if(!names.includes(m[1].slice(2)))throw Error('Unexpected SDK dependency: '+m[1]);
 }
 await writeFile(dest+'/'+name,source);
}
console.log('Prepared Firebase browser SDK '+version);
