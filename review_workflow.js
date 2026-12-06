/* Local rectification workflow. Actor is user-entered, not a verified identity. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SiteCamReview=api})(globalThis,()=>{'use strict';
const transitions={open:{start:'progress',submit:'review'},progress:{submit:'review'},review:{approve:'closed',reject:'progress'},closed:{reopen:'progress'}};
function transition(pin,action,actor,note,day,at=new Date().toISOString()){
 const target=transitions[pin.status||'open']?.[action];if(!target)throw Error('Invalid rectification transition');
 actor=String(actor||'').trim().slice(0,100);note=String(note||'').trim().slice(0,500);
 if(!actor)throw Error('Reviewer name required');if(['reject','reopen'].includes(action)&&!note)throw Error('Reason required');
 if(['submit','approve'].includes(action)&&!pin.afterName)throw Error('After photo required');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid date');
 return {status:target,resolvedAt:target==='closed'?day:'',reviewHistory:[...(Array.isArray(pin.reviewHistory)?pin.reviewHistory:[]),{action,actor,note,at}].slice(-30)};
}
return {transition};});
