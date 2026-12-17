'use strict';
const c=require('./internal_core.cjs');

const collection=db=>db.collection('sitecamV8Administrators');
function googleEmail(claims){
 if(claims.email_verified!==true||claims.firebase?.sign_in_provider!=='google.com')return '';
 try{return c.email(claims.email);}catch{return '';}
}
async function resolve(db,claims,ownerEmail){
 const email=googleEmail(claims);
 if(!email)return {email:'',owner:false,allowed:false};
 if(email===ownerEmail)return {email,owner:true,allowed:true};
 const row=(await collection(db).doc(email).get()).data();
 return {email,owner:false,allowed:row?.active===true&&row.email===email};
}
module.exports={collection,resolve};
