// RC8.2: reuse the actual editor controls; no parallel draft or write path.
export function createClassicNote({editor,byId,dayVN,deadlineFrom,refreshDue,notice}) {
 let active=null;
 const rows=[['description','Miêu tả lỗi'],['mgContractor','Thầu phụ'],['mgEngineer','Kỹ sư phụ trách'],['mgRepeats','Số lần lặp lại'],['mgRepairDays','Thời gian cải thiện (ngày)']];
 const types=[['safety','An toàn'],['quality','Chất lượng']];
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 function unmount(){if(!active)return;const a=active;active=null;window.removeEventListener('resize',a.position);window.visualViewport?.removeEventListener('resize',a.position);window.visualViewport?.removeEventListener('scroll',a.position);a.observer?.disconnect();a.resizeObserver?.disconnect();a.abort.abort();for(const [node,anchor] of a.moved){anchor.replaceWith(node);}for(const [o,text] of a.severityLabels)o.textContent=text;byId('description').rows=a.rows;for(const [node,text] of a.textLabels)node.textContent=text;editor.style.removeProperty('--note-bottom');editor.style.removeProperty('--note-height');editor.classList.remove('quick-note-mode','classic-note-active');a.root.remove();}
 function mount(pin){unmount();const abort=new AbortController(),signal=abort.signal;const root=el('div','classic-note-body'),form=el('div','classic-note-form');const a={root,abort,moved:[],severityLabels:[],textLabels:[],rows:byId('description').rows};active=a;for(const [id,text] of [['editorTitle','Ghi chú cho ghim'],['save','Lưu'],['cancel','Hủy']]){const n=byId(id);a.textLabels.push([n,n.textContent]);n.textContent=text;}root.append(form);editor.querySelector('.editorHead').after(root);
 const move=(id,parent)=>{const n=byId(id),anchor=document.createComment('classic-note:'+id);n.before(anchor);a.moved.push([n,anchor]);parent.append(n);return n;};
 const typeRow=el('div','classic-note-types'),typeGroup=el('div','classic-note-type-group');
 const typeLabel=el('div','classic-note-type-label','Phân loại lỗi'),buttons=el('div','classic-note-type-buttons');
 typeGroup.append(typeLabel,buttons);typeRow.append(typeGroup);form.append(typeRow);
 const type=byId('mgIssueType'),refreshType=()=>{for(const b of buttons.children)b.setAttribute('aria-pressed',String(b.dataset.type===type.value));};
 for(const [value,text] of types){const b=el('button','',text);b.type='button';b.dataset.type=value;b.addEventListener('click',()=>{type.value=value;type.dispatchEvent(new Event('change',{bubbles:true}));refreshType();},{signal});buttons.append(b);}refreshType();

 const severity=byId('mgSeverity'),codes={low:'A',medium:'B',high:'C',critical:'D'},values={A:'low',B:'medium',C:'high',D:'critical'};
 const severityBox=el('label','classic-note-severity'),severityInput=el('input');
 severityInput.id='classicSeverity';severityInput.type='text';severityInput.maxLength=1;severityInput.autocapitalize='characters';severityInput.autocomplete='off';severityInput.placeholder='A/B/C/D';
 severityInput.value=codes[severity.value]||(!pin.version||!pin.description?'A':'');
 severityBox.append(el('span','classic-note-type-label','Mức độ lỗi'),severityInput);typeRow.append(severityBox);
 severityInput.addEventListener('input',()=>{severityInput.value=severityInput.value.toUpperCase().replace(/[^ABCD]/g,'');severity.value=values[severityInput.value]||'';severity.dispatchEvent(new Event('change',{bubbles:true}));},{signal});

 const fields=[severityInput];
 for(const [id,title] of rows){
  const row=el('div','classic-note-row'),label=el('label','',title);label.htmlFor=id;row.append(label);
  if(id==='mgEngineer'){
   const entry=el('div','classic-note-engineer'),picker=el('span','classic-note-engineer-picker');
   const input=move(id,entry);input.placeholder='Tên kỹ sư';
   move('mgEngineerList',entry);move('mgEngineerPick',picker);entry.append(picker);row.append(entry);fields.push(input);
  }else fields.push(move(id,row));
  form.append(row);
 }
 const desc=byId('description');desc.rows=1;desc.placeholder='Nhập nội dung lỗi';byId('mgContractor').placeholder='Tên thầu phụ';
 const repair=byId('mgRepairDays'),repeat=byId('mgRepeats'),deadline=byId('mgDeadline');const due=el('div','classic-note-due');const showDue=()=>{due.textContent=deadline.value?'Hạn khắc phục: '+deadline.value.split('-').reverse().join('/'):'Chưa đặt hạn khắc phục';};
 const found=pin.createdAt&&Number.isFinite(Date.parse(pin.createdAt))?dayVN(Date.parse(pin.createdAt)):dayVN();
 const updateDeadline=()=>{if(!repair.value){deadline.value='';}else if(repair.checkValidity()){deadline.value=deadlineFrom(found,Number(repair.value));}refreshDue();showDue();};
 // Old defaults only on a new pin, never silently modify a previously saved pin.
 repeat.placeholder=repair.placeholder='1';if(!pin.version||!pin.description){if(!repeat.value)repeat.value='1';if(!repair.value){repair.value='1';if(!deadline.value)updateDeadline();}if(!severity.value)severity.value='low';}
 repair.addEventListener('input',updateDeadline,{signal});showDue();
 const details=el('button','classic-note-details','Chi tiết · Ảnh · Lịch sử ›');details.type='button';details.addEventListener('click',()=>{unmount();byId('managementPanel').open=true;editor.scrollTop=0;editor.focus({preventScroll:true});},{signal});
 const message=el('div','classic-note-message');message.setAttribute('role','status');const tip=el('div','classic-note-tip','A = Nhẹ · B = Trung bình · C = Nặng · D = Nghiêm trọng');root.append(tip,details,message);
 if(notice){a.observer=new MutationObserver(()=>{message.textContent=notice.textContent;});a.observer.observe(notice,{childList:true,characterData:true,subtree:true});}
 editor.classList.add('quick-note-mode','classic-note-active');
 a.position=()=>{if(active!==a)return;const vv=window.visualViewport,h=vv?.height||window.innerHeight,top=vv?.offsetTop||0;editor.style.setProperty('--note-bottom',`${Math.max(4,window.innerHeight-top-h+4)}px`);editor.style.setProperty('--note-height',`${Math.max(80,h-8)}px`);const focused=document.activeElement;if(root.contains(focused)&&focused.matches('input,textarea,select')){const b=focused.getBoundingClientRect(),r=root.getBoundingClientRect();if(b.bottom>r.bottom-4)root.scrollTop+=b.bottom-r.bottom+6;else if(b.top<r.top+4)root.scrollTop+=b.top-r.top-6;}};
 window.addEventListener('resize',a.position,{signal});window.visualViewport?.addEventListener('resize',a.position,{signal});window.visualViewport?.addEventListener('scroll',a.position,{signal});
 root.addEventListener('focusin',()=>requestAnimationFrame(a.position),{signal});a.resizeObserver=new ResizeObserver(()=>requestAnimationFrame(a.position));a.resizeObserver.observe(root);
 fields.forEach((field,i)=>field.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.shiftKey||field.tagName==='SELECT')return;e.preventDefault();fields[i+1]?.focus({preventScroll:true});a.position();},{signal}));
 a.position();desc.focus({preventScroll:true});desc.setSelectionRange(desc.value.length,desc.value.length);requestAnimationFrame(a.position);
 }
 return {mount,unmount};
}
