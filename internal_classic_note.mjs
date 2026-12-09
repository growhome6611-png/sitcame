// RC8.2: reuse the actual editor controls; no parallel draft or write path.
export function createClassicNote({editor,byId,dayVN,deadlineFrom,refreshDue,notice}) {
 let active=null;
 const fieldIds=['description','mgContractor','mgRepeats','mgRepairDays','mgSeverity','state'];
 const titles=['Miêu tả lỗi','Thầu phụ','Số lần lặp lại','Thời gian cải thiện (ngày)','Mức độ lỗi','Trạng thái'];
 const types=[['safety','An toàn'],['quality','Chất lượng'],['progress','Tiến độ'],['unclassified','Chưa phân loại']];
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 function unmount(){if(!active)return;const a=active;active=null;window.removeEventListener('resize',a.position);window.visualViewport?.removeEventListener('resize',a.position);window.visualViewport?.removeEventListener('scroll',a.position);a.observer?.disconnect();a.abort.abort();for(const [node,anchor] of a.moved){anchor.replaceWith(node);}for(const [o,text] of a.severityLabels)o.textContent=text;byId('description').rows=a.rows;for(const [node,text] of a.textLabels)node.textContent=text;editor.style.removeProperty('--note-bottom');editor.style.removeProperty('--note-height');editor.classList.remove('quick-note-mode','classic-note-active');a.root.remove();}
 function mount(pin){unmount();const abort=new AbortController(),signal=abort.signal;const root=el('div','classic-note-body'),form=el('div','classic-note-form');const a={root,abort,moved:[],severityLabels:[],textLabels:[],rows:byId('description').rows};active=a;for(const [id,text] of [['editorTitle','Ghi chú cho ghim'],['save','Lưu và đồng bộ'],['cancel','Hủy']]){const n=byId(id);a.textLabels.push([n,n.textContent]);n.textContent=text;}root.append(form);editor.querySelector('.editorHead').after(root);
 const move=(id,parent)=>{const n=byId(id),anchor=document.createComment('classic-note:'+id);n.before(anchor);a.moved.push([n,anchor]);parent.append(n);return n;};
 const typeRow=el('div','classic-note-types'),typeLabel=el('div','classic-note-type-label','Phân loại lỗi'),buttons=el('div','classic-note-type-buttons');typeRow.append(typeLabel,buttons);form.append(typeRow);const type=byId('mgIssueType');const refreshType=()=>{for(const b of buttons.children)b.setAttribute('aria-pressed',String(b.dataset.type===type.value));};for(const [value,text] of types){const b=el('button','',text);b.type='button';b.dataset.type=value;b.addEventListener('click',()=>{type.value=value;type.dispatchEvent(new Event('change',{bubbles:true}));refreshType();},{signal});buttons.append(b);}refreshType();
 const fields=[];fieldIds.forEach((id,i)=>{const row=el('label','classic-note-row'),label=el('span','',titles[i]);row.htmlFor=id;row.append(label);const field=move(id,row);fields.push(field);form.append(row);});
 const desc=byId('description');desc.rows=2;const severity=byId('mgSeverity');const labels={'':'Chưa chọn',low:'A – Nhẹ',medium:'B – Trung bình',high:'C – Nặng',critical:'D – Nghiêm trọng'};for(const o of severity.options){a.severityLabels.push([o,o.textContent]);o.textContent=labels[o.value]??o.textContent;}
 const repair=byId('mgRepairDays'),repeat=byId('mgRepeats'),deadline=byId('mgDeadline');const due=el('div','classic-note-due');const showDue=()=>{due.textContent=deadline.value?'Hạn khắc phục: '+deadline.value.split('-').reverse().join('/'):'Chưa đặt hạn khắc phục';};
 const found=pin.createdAt&&Number.isFinite(Date.parse(pin.createdAt))?dayVN(Date.parse(pin.createdAt)):dayVN();
 const updateDeadline=()=>{if(!repair.value){deadline.value='';}else if(repair.checkValidity()){deadline.value=deadlineFrom(found,Number(repair.value));}refreshDue();showDue();};
 // Old defaults only on a new pin, never silently modify a previously saved pin.
 if(!pin.version){if(!repeat.value)repeat.value='1';if(!repair.value){repair.value='1';if(!deadline.value)updateDeadline();}if(!severity.value)severity.value='low';}
 repair.addEventListener('input',updateDeadline,{signal});showDue();
 const details=el('button','classic-note-details','Chi tiết · Ảnh · Lịch sử ›');details.type='button';details.addEventListener('click',()=>{unmount();byId('managementPanel').open=true;editor.scrollTop=0;editor.focus({preventScroll:true});},{signal});
 const message=el('div','classic-note-message');message.setAttribute('role','status');root.append(due,details,message);
 if(notice){a.observer=new MutationObserver(()=>{message.textContent=notice.textContent;});a.observer.observe(notice,{childList:true,characterData:true,subtree:true});}
 editor.classList.add('quick-note-mode','classic-note-active');
 a.position=()=>{if(active!==a)return;const vv=window.visualViewport,h=vv?.height||window.innerHeight,top=vv?.offsetTop||0;editor.style.setProperty('--note-bottom',`${Math.max(4,window.innerHeight-top-h+4)}px`);editor.style.setProperty('--note-height',`${Math.max(80,h-8)}px`);const focused=document.activeElement;if(root.contains(focused)&&focused.matches('input,textarea,select')){const b=focused.getBoundingClientRect(),r=root.getBoundingClientRect();if(b.bottom>r.bottom-4||b.top<r.top+4)focused.scrollIntoView({block:'nearest',inline:'nearest'});}};
 window.addEventListener('resize',a.position,{signal});window.visualViewport?.addEventListener('resize',a.position,{signal});window.visualViewport?.addEventListener('scroll',a.position,{signal});
 root.addEventListener('focusin',()=>requestAnimationFrame(a.position),{signal});
 fields.forEach((field,i)=>field.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.shiftKey||field.tagName==='SELECT')return;e.preventDefault();fields[i+1]?.focus({preventScroll:true});a.position();},{signal}));
 a.position();desc.focus({preventScroll:true});desc.setSelectionRange(desc.value.length,desc.value.length);requestAnimationFrame(a.position);
 }
 return {mount,unmount};
}
