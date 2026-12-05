const assert=require('node:assert/strict');
const {editPin,applyPinEdit,noteDraft}=require('./flutter_bridge_core.js');const {diff}=require('./history_core.js');
const old={id:'p',note:'old',issueType:'safety',resolved:false};const content={drawing:{pins:[old]},photos:[{id:'a'}]};const edited=editPin(old,{...noteDraft(old),note:'new'},'2026-12-05T00:00:00Z');assert.equal(edited.issueType,'safety');assert.equal(applyPinEdit(content,old,edited).drawing.pins[0].issueType,'safety');assert.equal(content.drawing.pins[0].note,'old');assert.throws(()=>applyPinEdit(content,old,{...edited,issueType:'quality'}));
const next=structuredClone(content);next.drawing.pins[0].issueType='quality';console.log('PASS: Web note edit preserves category; write guard prevents unauthorized category edits.');
