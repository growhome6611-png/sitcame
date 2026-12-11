import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorScratch} from '../internal_editor_scratch.mjs';
const scope={uid:'u',projectId:'p',drawingId:'d',pinId:'a'};
const row={description:'Loi chat luong',state:'open',version:2,page:1,x:.2,y:.5};
function fixture(){const m=new Map();let time=1;const storage={get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};return {m,storage,s:createEditorScratch({storage,clock:()=>time++})};}
test('restore text and location after reopening store',()=>{const {s,storage}=fixture();s.save(scope,row);assert.deepEqual(createEditorScratch({storage}).load(scope),{...row,at:1});});
test('scratch isolated by user project drawing and pin',()=>{const {s}=fixture();s.save(scope,row);for(const k of Object.keys(scope))assert.equal(s.load({...scope,[k]:'other'}),null);assert.equal(s.list('u','p','d').length,1);assert.equal(s.list('other','p','d').length,0);});
test('list most recent first',()=>{const {s}=fixture();s.save(scope,row);s.save({...scope,pinId:'b'},row);assert.deepEqual(s.list('u','p','d').map(r=>r.scope.pinId),['b','a']);});
test('remove only committed scratch record',()=>{const {s,m}=fixture();s.save(scope,row);s.save({...scope,pinId:'b'},row);m.set('queue','keep');s.remove(scope);assert.equal(s.load(scope),null);assert.ok(s.load({...scope,pinId:'b'}));assert.equal(m.get('queue'),'keep');});
test('reject invalid coordinates state and version',()=>{const {s,m}=fixture();for(const r of [{...row,x:2},{...row,y:NaN},{...row,state:'invalid'},{...row,version:-1},{...row,page:0}])assert.throws(()=>s.save(scope,r));assert.equal(m.size,0);});
test('corrupt scratch never restored',()=>{const {s,m}=fixture();s.save(scope,row);m.set([...m.keys()][0],'{');assert.equal(s.load(scope),null);assert.deepEqual(s.list('u','p','d'),[]);});
