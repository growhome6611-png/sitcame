'use strict';
const crypto=require('node:crypto'),c=require('./internal_core.cjs');
const aliasPattern=/^[A-Z][A-Z0-9]{5,39}$/;
const fullPattern=/^(ST|NT|CT)-(?:[A-Z][A-Z0-9]{5,39}-)?[A-F0-9]{32}$/;
function aliasOf(v){if(v==null||v==='')return '';if(typeof v!=='string')c.fail('invalid_code_alias');const a=v.trim().toUpperCase();if(!aliasPattern.test(a))c.fail('invalid_code_alias');return a;}
function issue(prefix,b,now){if(aliasOf(b.alias))c.fail('automatic_code_only');if(b.days!=null&&b.days!==0)c.fail('permanent_code_only');return {alias:'',permanent:true,expiresAt:0,code:prefix+'-'+crypto.randomBytes(16).toString('hex').toUpperCase()};}
function expired(r,now){return r?.permanent!==true&&r.expiresAt<=now;}
async function reserve(t,db,entries){const list=entries.filter(x=>x.alias);if(new Set(list.map(x=>x.alias)).size!==list.length)c.fail('code_alias_used',409);const refs=list.map(x=>db.collection('sitecamV8CodeAliases').doc(x.alias));const snaps=await Promise.all(refs.map(r=>t.get(r)));for(let i=0;i<list.length;i++){const old=snaps[i].data();if(old&&old.owner!==list[i].owner)c.fail('code_alias_used',409);}return ()=>{for(let i=0;i<list.length;i++)t.set(refs[i],{owner:list[i].owner});};}
module.exports={aliasOf,issue,expired,reserve,fullPattern};
