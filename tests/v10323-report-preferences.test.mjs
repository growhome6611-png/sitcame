import test from 'node:test';
import assert from 'node:assert/strict';
import {createReportPreferences,REPORT_DEFAULTS} from '../internal_report_preferences.mjs';

const memory=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const member=(uid='one')=>({uid,role:'member'});
const project=(id,name)=>({id,memberName:name});

test('new accounts get independent copies of the current report defaults',()=>{
 const store=createReportPreferences({storage:memory()});
 const a=store.load({uid:'one',projectId:'p'});assert.deepEqual(a,REPORT_DEFAULTS);
 a.layout='landscape';assert.equal(store.load({uid:'one',projectId:'p'}).layout,'classic');
 assert.deepEqual(store.load(),REPORT_DEFAULTS);assert.equal(store.save({uid:''},{layout:'landscape'}),false);
});
test('all report options survive an app reload while author overrides are not saved',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 const selected={layout:'landscape',quality:'print',issueType:'safety',sort:'contractor',includeStats:false,scope:'page',state:'progress',contractor:'name:nhà thầu a'};
 assert.equal(store.save({uid:'one',projectId:'p'},{...selected,author:'Manual author',reportAuthor:'Another author'}),true);
 assert.deepEqual(createReportPreferences({storage}).load({uid:'one',projectId:'p'}),selected);
 assert(![...storage.data.values()].some(value=>value.includes('Manual author')||value.includes('Another author')));
});
test('global presentation options follow the account, contractor filters stay in the project',()=>{
 const store=createReportPreferences({storage:memory()});
 store.save({uid:'one',projectId:'a'},{layout:'contractor',contractor:'name:a'});
 assert.equal(store.load({uid:'one',projectId:'b'}).layout,'contractor');
 assert.equal(store.load({uid:'one',projectId:'b'}).contractor,'');
 store.save({uid:'one',projectId:'b'},{quality:'print',contractor:'unassigned'});
 assert.equal(store.load({uid:'one',projectId:'a'}).contractor,'name:a');
 assert.equal(store.load({uid:'one',projectId:'a'}).quality,'print');
 assert.deepEqual(store.load({uid:'two',projectId:'a'}),REPORT_DEFAULTS);
});
test('contractor choices are validated against current option values without erasing saved filter prematurely',()=>{
 const store=createReportPreferences({storage:memory()});
 store.save({uid:'one',projectId:'p'},{contractor:'name:a'});
 assert.equal(store.load({uid:'one',projectId:'p',contractorValues:['','name:b','unassigned']}).contractor,'');
 assert.equal(store.load({uid:'one',projectId:'p',contractorValues:['','name:a']}).contractor,'name:a');
 assert.equal(store.load({uid:'one',projectId:'p'}).contractor,'name:a');
});
test('malformed, oversized and foreign-account stored records use safe defaults',()=>{
 const storage=memory(),store=createReportPreferences({storage});store.save({uid:'one',projectId:'p'},{layout:'landscape'});
 const prefs=[...storage.data.keys()].find(k=>k.includes('_prefs:'));
 for(const raw of ['not json','[]','null','x'.repeat(4097),JSON.stringify({v:1,uid:'two',projectId:'',values:{layout:'landscape'}}),JSON.stringify({v:99,uid:'one',projectId:'',values:{layout:'landscape'}})]){
  storage.data.set(prefs,raw);assert.deepEqual(store.load({uid:'one'}),REPORT_DEFAULTS);
 }
});
test('unsupported option values and truthy nonboolean statistics are not persisted',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 store.save({uid:'one',projectId:'p'},{layout:'javascript:evil',quality:'large',issueType:'progress',sort:'name',scope:'company',state:'deleted',includeStats:'false',contractor:'unknown'});
 assert.deepEqual(store.load({uid:'one',projectId:'p'}),REPORT_DEFAULTS);
 store.save({uid:'one',projectId:'p'},{contractor:'name:'+('a'.repeat(300))});assert.equal(store.load({uid:'one',projectId:'p'}).contractor,'');
});
test('partial updates preserve other options and refresh external changes',()=>{
 const storage=memory(),first=createReportPreferences({storage}),second=createReportPreferences({storage});
 first.save({uid:'one',projectId:'p'},{layout:'landscape',contractor:'unassigned'});
 second.save({uid:'one',projectId:'p'},{quality:'print'});
 assert.equal(first.load({uid:'one',projectId:'p'}).quality,'print');
 assert.equal(first.load({uid:'one',projectId:'p'}).layout,'landscape');
 assert.equal(first.load({uid:'one',projectId:'p'}).contractor,'unassigned');
});
test('disabled or full storage does not stop exporting and reports that settings are not durable',()=>{
 for(const storage of [null,{getItem(){throw Error('denied');},setItem(){throw Error('quota');}},{getItem:()=>null,setItem(){}}]){
  const store=createReportPreferences({storage});
  assert.equal(store.save({uid:'one',projectId:'p'},{layout:'landscape',contractor:'unassigned'}),false);
  assert.equal(store.load({uid:'one',projectId:'p'}).layout,'landscape');
  assert.equal(store.load({uid:'one',projectId:'p'}).contractor,'unassigned');
  assert.equal(store.load({uid:'two',projectId:'p'}).layout,'classic');
  assert.equal(createReportPreferences({storage}).load({uid:'one',projectId:'p'}).layout,'classic');
 }
});
test('registered member names override provider or cached account names, in Chinese and Vietnamese',()=>{
 const store=createReportPreferences({storage:memory()});
 store.rememberName({uid:'one',name:'Old account name'});
 assert.equal(store.resolveAuthor({session:member(),user:{uid:'one',displayName:'Google name'},joinedRows:[project('p','张三 / Phạm Hồng Tiến')],projectId:'p'}),'张三 / Phạm Hồng Tiến');
 assert.equal(store.resolveAuthor({session:member(),joinedRows:[project('p','  Nguyễn  Văn A  ')],projectId:'p'}),'Nguyễn Văn A');
});
test('company names and administrator Google profile names resolve from the matching identity',()=>{
 const store=createReportPreferences({storage:memory()});
 assert.equal(store.resolveAuthor({session:{...member(),companyIdentity:true,company:{name:'Company manager'}},user:{uid:'one',displayName:'Provider'},joinedRows:[project('p','Project name')],projectId:'p'}),'Company manager');
 assert.equal(store.resolveAuthor({session:{uid:'admin',role:'admin',email:'admin@example.com'},user:{uid:'admin',displayName:'Administrator'},joinedRows:[project('p','Member name')],projectId:'p'}),'Administrator');
 assert.equal(store.resolveAuthor({session:{...member(),companyIdentity:true,company:null},projectId:'p'}),'');
});
test('cold offline sessions recover the last confirmed name for the same account and project',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 store.resolveAuthor({session:member(),joinedRows:[project('a','Name in A')],projectId:'a'});
 store.resolveAuthor({session:member(),joinedRows:[project('b','Name in B')],projectId:'b'});
 const reopened=createReportPreferences({storage});
 assert.equal(reopened.resolveAuthor({session:member(),joinedRows:[{id:'a',projectRole:'engineer'}],projectId:'a'}),'Name in A');
 assert.equal(reopened.resolveAuthor({session:member(),joinedRows:[{id:'b'}],projectId:'b'}),'Name in B');
 assert.equal(reopened.resolveAuthor({session:member(),projectId:'c'}),'');
 assert.equal(reopened.resolveAuthor({session:member('two'),projectId:'a'}),'');
});
test('current registered updates win over an old cached project name',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 store.resolveAuthor({session:member(),joinedRows:[project('p','Old name')],projectId:'p'});
 assert.equal(store.resolveAuthor({session:member(),joinedRows:[project('p','Updated name')],projectId:'p'}),'Updated name');
 assert.equal(createReportPreferences({storage}).resolveAuthor({session:member(),projectId:'p'}),'Updated name');
});
test('an explicitly removed registered member name clears the old project fallback',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 store.rememberName({uid:'one',projectId:'p',name:'Old name'});
 assert.equal(store.resolveAuthor({session:member(),joinedRows:[project('p','')],projectId:'p'}),'');
 assert.equal(createReportPreferences({storage}).resolveAuthor({session:member(),projectId:'p'}),'');
 assert.equal(store.rememberName({uid:'one',projectId:'bad\nproject',name:'Project name'}),false);
 assert.equal(store.resolveAuthor({session:member(),projectId:'elsewhere'}),'');
});
test('provider name caches independently for administrator offline reopen',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 const session={uid:'admin',role:'admin'};
 store.resolveAuthor({session,user:{uid:'admin',displayName:'Người quản trị'},projectId:'a'});
 assert.equal(createReportPreferences({storage}).resolveAuthor({session,projectId:'b'}),'Người quản trị');
});
test('legacy shared display name, mismatched user, email and UID are never used as report author',()=>{
 const storage=memory();storage.setItem('sitecam_v8_display_name','A previous account');
 const store=createReportPreferences({storage});
 assert.equal(store.resolveAuthor({session:{...member(),email:'one@example.com'},user:{uid:'two',displayName:'Other person'},projectId:'p'}),'');
 for(const bad of ['one','one@example.com','\u0000Name','x'.repeat(101)]){
  assert.equal(store.rememberName({uid:'one',projectId:'p',name:bad}),false);
  assert.equal(store.resolveAuthor({session:member(),joinedRows:[project('p',bad)],projectId:'p'}),'');
 }
 assert.equal(store.resolveAuthor({user:{uid:'one',displayName:'Name'}}),'');
});
test('identity envelopes are account checked and author resolution can be read-only',()=>{
 const storage=memory(),store=createReportPreferences({storage});
 assert.equal(store.resolveAuthor({session:member(),joinedRows:[project('p','Read only name')],projectId:'p',remember:false}),'Read only name');
 assert.equal(storage.data.size,0);
 store.rememberName({uid:'one',projectId:'p',name:'Name'});
 const k=[...storage.data.keys()][0],v=JSON.parse(storage.data.get(k));v.uid='two';storage.data.set(k,JSON.stringify(v));
 assert.equal(store.resolveAuthor({session:member(),projectId:'p'}),'');
});
test('encoded scope keys cannot collide for ambiguous delimiters',()=>{
 const store=createReportPreferences({storage:memory()});
 store.save({uid:'a:b',projectId:'c'},{contractor:'name:first'});
 store.save({uid:'a',projectId:'b:c'},{contractor:'name:second'});
 assert.equal(store.load({uid:'a:b',projectId:'c'}).contractor,'name:first');
 assert.equal(store.load({uid:'a',projectId:'b:c'}).contractor,'name:second');
});
test('repeated author resolution avoids redundant storage writes and persists changed names once',()=>{
 const storage=memory(),setItem=storage.setItem;let writes=0;
 storage.setItem=(key,value)=>{writes++;setItem(key,value);};
 const store=createReportPreferences({storage}),context={session:member(),user:{uid:'one',displayName:'Provider name'},joinedRows:[project('p','Registered name')],projectId:'p'};
 assert.equal(store.resolveAuthor(context),'Registered name');assert.equal(writes,2);
 for(let i=0;i<20;i++)assert.equal(store.resolveAuthor(context),'Registered name');
 assert.equal(writes,2);
 context.joinedRows=[project('p','Updated name')];assert.equal(store.resolveAuthor(context),'Updated name');assert.equal(writes,3);
 assert.equal(store.rememberName({uid:'one',projectId:'p',name:'Updated name'}),true);assert.equal(writes,3);
});
test('same-name write failures remain nondurable and retry until storage becomes available',()=>{
 const storage=memory(),setItem=storage.setItem;let writes=0,full=true;
 storage.setItem=(key,value)=>{writes++;if(full)throw Error('quota');setItem(key,value);};
 const store=createReportPreferences({storage}),identity={uid:'one',projectId:'p',name:'Registered name'};
 assert.equal(store.rememberName(identity),false);assert.equal(writes,1);
 assert.equal(store.resolveAuthor({session:member(),projectId:'p'}),'Registered name');
 assert.equal(store.rememberName(identity),false);assert.equal(writes,2);
 full=false;
 assert.equal(store.rememberName(identity),true);assert.equal(writes,3);
 assert.equal(store.rememberName(identity),true);assert.equal(writes,3);
 assert.equal(createReportPreferences({storage}).resolveAuthor({session:member(),projectId:'p'}),'Registered name');
});
