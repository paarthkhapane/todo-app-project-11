/* Task 4: projects, attachments, CSV tools and Kanban. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const safeRead = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; } };
  const safeWrite = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} };
  let projects = safeRead('flowtask_task4_projects', []);
  let attachmentMeta = safeRead('flowtask_task4_attachments', []);
  let selectedCsv = null;
  let selectedFiles = [];
  let currentTab = 'projects';
  const taskList = () => window.FlowTask?.getTasks?.() || [];
  const token = () => window.FlowAuth?.getToken?.() || localStorage.getItem('flowtask_token') || '';
  const api = (url, options={}) => fetch(url, { ...options, headers: { ...(options.headers||{}), Authorization: `Bearer ${token()}`, ...(options.body ? {'Content-Type':'application/json'} : {}) } });
  const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const showTab = (tab) => {
    currentTab = tab;
    document.querySelectorAll('[data-task4-tab]').forEach(el => { const active = el.dataset.task4Tab === tab; el.classList.toggle('active', active); if(el.matches('button')) el.setAttribute('aria-selected', String(active)); });
    document.querySelectorAll('[data-panel]').forEach(el => { el.hidden = el.dataset.panel !== tab; el.classList.toggle('active', !el.hidden); });
    $('task4-title').textContent = ({projects:'Project Management',attachments:'Task Attachments',csv:'CSV Import / Export',kanban:'Kanban Board'})[tab];
    if(tab==='attachments') renderAttachmentControls(); if(tab==='kanban') renderKanban();
  };
  document.querySelectorAll('[data-task4-tab]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); showTab(el.dataset.task4Tab); }));

  function renderProjects(){
    const grid=$('project-grid'); if(!grid) return; grid.hidden=false; const detail=$('project-details'); if(detail)detail.hidden=true;
    if(!projects.length){grid.innerHTML='<div class="task4-empty">No projects yet. Create your first project to get organized.</div>';return;}
    grid.innerHTML=projects.map(p=>{const assigned=taskList().filter(t=>String(p.id)===String(safeRead('flowtask_task4_task_project',{})[t.id])).length;const all=taskList().filter(t=>String(p.id)===String(safeRead('flowtask_task4_task_project',{})[t.id]));const done=all.filter(t=>t.status==='completed').length;const percent=all.length?Math.round(done/all.length*100):0;return `<article class="task4-project-card"><h4>${escapeHtml(p.name)}</h4><p class="muted">${escapeHtml(p.description||'No description added.')}</p><div class="task4-project-meta"><span>${assigned} tasks</span><span>${p.date?escapeHtml(p.date):'No target date'}</span></div><div class="task4-progress"><span style="width:${percent}%"></span></div><div class="task4-project-meta"><span>Progress</span><strong>${percent}%</strong></div><button class="btn btn-secondary" data-view-project="${p.id}" type="button">View details</button><label class="small" for="project-task-${p.id}">Add existing task</label><select class="input" id="project-task-${p.id}" data-assign-project="${p.id}"><option value="">Choose task…</option>${taskList().map(t=>`<option value="${t.id}" ${String(safeRead('flowtask_task4_task_project',{})[t.id])===String(p.id)?'selected':''}>${escapeHtml(t.title)}</option>`).join('')}</select><button class="btn btn-secondary" data-delete-project="${p.id}" type="button" style="margin-top:10px">Delete project</button></article>`;}).join('');
  }

  function renderProjectDetails(projectId){
    const panel=$('project-details'); if(!panel)return;
    const project=projects.find(p=>String(p.id)===String(projectId)); if(!project)return;
    const mapping=safeRead('flowtask_task4_task_project',{});
    const tasks=taskList().filter(t=>String(mapping[t.id])===String(project.id));
    const done=tasks.filter(t=>t.status==='completed').length;
    const percent=tasks.length?Math.round(done/tasks.length*100):0;
    panel.hidden=false;
    $('project-grid').hidden=true;
    panel.innerHTML=`<div class="task4-project-detail-head"><div><p class="eyebrow">PROJECT DETAILS</p><h3>${escapeHtml(project.name)}</h3><p class="muted">${escapeHtml(project.description||'No description added.')}</p></div><button class="btn btn-secondary" id="back-to-projects" type="button">← Back to projects</button></div>
      <div class="task4-detail-stats"><div><strong>${tasks.length}</strong><span>Tasks</span></div><div><strong>${done}</strong><span>Completed</span></div><div><strong>${percent}%</strong><span>Progress</span></div><div><strong>${escapeHtml(project.date||'—')}</strong><span>Target date</span></div></div>
      <div class="task4-progress"><span style="width:${percent}%"></span></div><h4>Project tasks</h4>
      ${tasks.length?`<div class="task4-detail-task-list">${tasks.map(t=>`<article><div><strong>${escapeHtml(t.title)}</strong><small>${escapeHtml(t.description||'No description')}</small></div><span class="task4-status-pill status-${escapeHtml(t.status||'pending')}">${escapeHtml((t.status||'pending').replace('_',' '))}</span></article>`).join('')}</div>`:'<div class="task4-empty">No tasks assigned to this project yet. Assign existing tasks from the project card.</div>'}`;
    $('back-to-projects')?.addEventListener('click',()=>{panel.hidden=true;$('project-grid').hidden=false;});
  }
  $('project-grid')?.addEventListener('click',e=>{
    const view=e.target.closest('[data-view-project]');
    if(view){renderProjectDetails(view.dataset.viewProject);return;}
  });
  $('create-project-btn')?.addEventListener('click',()=>{$('project-form').hidden=false;$('project-name').focus();});
  $('cancel-project')?.addEventListener('click',()=>{$('project-form').reset();$('project-form').hidden=true;});
  $('project-form')?.addEventListener('submit',e=>{e.preventDefault();const name=$('project-name').value.trim();if(!name)return;projects.push({id:Date.now(),name,description:$('project-description').value.trim(),date:$('project-date').value,createdAt:new Date().toISOString()});safeWrite('flowtask_task4_projects',projects);$('project-form').reset();$('project-form').hidden=true;renderProjects();});
  $('project-grid')?.addEventListener('change',e=>{const id=e.target.dataset.assignProject;if(!id)return;const mapping=safeRead('flowtask_task4_task_project',{});if(e.target.value)mapping[e.target.value]=id;else Object.keys(mapping).forEach(k=>{if(mapping[k]===id)delete mapping[k]});safeWrite('flowtask_task4_task_project',mapping);renderProjects();});
  $('project-grid')?.addEventListener('click',e=>{const id=e.target.dataset.deleteProject;if(!id)return;if(!confirm('Delete this project? Tasks will remain in My Tasks.'))return;projects=projects.filter(p=>String(p.id)!==String(id));safeWrite('flowtask_task4_projects',projects);const mapping=safeRead('flowtask_task4_task_project',{});Object.keys(mapping).forEach(k=>{if(String(mapping[k])===String(id))delete mapping[k]});safeWrite('flowtask_task4_task_project',mapping);renderProjects();});

  function renderAttachmentControls(){const tasks=taskList();$('attachment-task').innerHTML='<option value="">Select a task</option>'+tasks.map(t=>`<option value="${t.id}">${escapeHtml(t.title)}</option>`).join('');$('attachment-project').innerHTML='<option value="">No project</option>'+projects.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');renderAttachments();renderProjectAttachmentManager();}
  function renderAttachments(){const taskId=$('attachment-task').value;const list=$('attachment-list');if(!taskId){list.innerHTML='<div class="task4-empty">Select a task to view its attachments.</div>';return;}const items=attachmentMeta.filter(a=>String(a.taskId)===String(taskId));list.innerHTML=items.length?items.map(a=>`<div class="task4-attachment"><span><strong>${escapeHtml(a.name)}</strong><br><small>${(a.size/1024).toFixed(1)} KB · ${escapeHtml(a.type||'File')} · ${new Date(a.added).toLocaleDateString()}</small></span><span>${a.objectUrl?`<a href="${a.objectUrl}" target="_blank" rel="noopener" download="${escapeHtml(a.name)}">Preview / Download</a>`:'<small>Metadata only after refresh</small>'} <button class="btn btn-secondary" data-remove-attachment="${a.id}" type="button">Remove</button></span></div>`).join(''):'<div class="task4-empty">No attachments for this task yet.</div>';}
  $('attachment-task')?.addEventListener('change',()=>{selectedFiles=[];$('attachment-files').value='';renderAttachments();});
  $('attachment-files')?.addEventListener('change',e=>{selectedFiles=Array.from(e.target.files||[]);const taskId=$('attachment-task').value;if(!taskId){$('attachment-feedback').textContent='Please choose a task first.';return;}const existing=attachmentMeta.filter(a=>String(a.taskId)===String(taskId)).reduce((n,a)=>n+a.size,0);const incoming=selectedFiles.reduce((n,f)=>n+f.size,0);const projectId=$('attachment-project').value;const projectTotal=attachmentMeta.filter(a=>String(a.projectId)===String(projectId)).reduce((n,a)=>n+a.size,0);if(existing+incoming>10*1024*1024){selectedFiles=[];e.target.value='';$('attachment-feedback').textContent='Task attachment limit is 10 MB combined. Reduce the selected files.';return;}if(projectId&&projectTotal+incoming>50*1024*1024){selectedFiles=[];e.target.value='';$('attachment-feedback').textContent='Project attachment limit is 50 MB combined.';return;}$('attachment-feedback').textContent=`${selectedFiles.length} file(s) selected · ${(incoming/1024/1024).toFixed(2)} MB. Click the upload area again after selecting to add more is not needed — files are queued for this preview.`;selectedFiles.forEach(file=>{attachmentMeta.push({id:Date.now()+Math.random(),taskId,projectId:projectId||null,name:file.name,size:file.size,type:file.type,added:new Date().toISOString(),objectUrl:URL.createObjectURL(file)});});safeWrite('flowtask_task4_attachments',attachmentMeta);renderAttachments();});
  const dropzone=document.querySelector('.task4-dropzone');
  if(dropzone){['dragenter','dragover'].forEach(type=>dropzone.addEventListener(type,e=>{e.preventDefault();dropzone.classList.add('is-dragging');}));['dragleave','drop'].forEach(type=>dropzone.addEventListener(type,e=>{e.preventDefault();dropzone.classList.remove('is-dragging');}));dropzone.addEventListener('drop',e=>{const input=$('attachment-files');if(!input)return;const transfer=e.dataTransfer;if(!transfer?.files?.length)return;const dt=new DataTransfer();Array.from(transfer.files).forEach(f=>dt.items.add(f));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));});}
  $('attachment-list')?.addEventListener('click',e=>{const id=e.target.dataset.removeAttachment;if(!id)return;attachmentMeta=attachmentMeta.filter(a=>String(a.id)!==String(id));safeWrite('flowtask_task4_attachments',attachmentMeta);renderAttachments();});


  // Separate project-level attachment manager (browser preview only until backend APIs exist).
  let projectAttachmentMeta=safeRead('flowtask_task4_project_attachments',[]);
  function renderProjectAttachmentManager(){
    const select=$('project-attachment-select'), list=$('project-attachment-list'); if(!select||!list)return;
    const previous=select.value;
    select.innerHTML='<option value="">Select a project</option>'+projects.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
    if(projects.some(p=>String(p.id)===String(previous)))select.value=previous;
    const pid=select.value;
    if(!pid){list.innerHTML='<div class="task4-empty">Select a project to view its files.</div>';return;}
    const items=projectAttachmentMeta.filter(a=>String(a.projectId)===String(pid));
    list.innerHTML=items.length?items.map(a=>`<div class="task4-attachment"><span><strong>${escapeHtml(a.name)}</strong><br><small>${(a.size/1024).toFixed(1)} KB · ${escapeHtml(a.type||'File')} · ${new Date(a.added).toLocaleDateString()}</small></span><span>${a.objectUrl?`<a href="${a.objectUrl}" target="_blank" rel="noopener" download="${escapeHtml(a.name)}">Preview / Download</a>`:'<small>Preview unavailable after refresh</small>'} <button class="btn btn-secondary" data-remove-project-attachment="${a.id}" type="button">Remove</button></span></div>`).join(''):'<div class="task4-empty">No project attachments yet.</div>';
  }
  $('project-attachment-select')?.addEventListener('change',()=>{if($('project-attachment-files'))$('project-attachment-files').value='';renderProjectAttachmentManager();});
  $('project-attachment-files')?.addEventListener('change',e=>{
    const pid=$('project-attachment-select').value, files=Array.from(e.target.files||[]);
    if(!pid){$('project-attachment-feedback').textContent='Choose a project first.';e.target.value='';return;}
    const existing=projectAttachmentMeta.filter(a=>String(a.projectId)===String(pid)).reduce((n,a)=>n+a.size,0);
    const incoming=files.reduce((n,f)=>n+f.size,0);
    if(existing+incoming>50*1024*1024){$('project-attachment-feedback').textContent='Project limit is 50 MB combined. Remove files or choose smaller files.';e.target.value='';return;}
    files.forEach(file=>projectAttachmentMeta.push({id:Date.now()+Math.random(),projectId:pid,name:file.name,size:file.size,type:file.type,added:new Date().toISOString(),objectUrl:URL.createObjectURL(file)}));
    safeWrite('flowtask_task4_project_attachments',projectAttachmentMeta);
    $('project-attachment-feedback').textContent=`Added ${files.length} file(s) to this project preview.`;
    e.target.value='';renderProjectAttachmentManager();
  });
  $('project-attachment-list')?.addEventListener('click',e=>{
    const id=e.target.dataset.removeProjectAttachment;if(!id)return;
    projectAttachmentMeta=projectAttachmentMeta.filter(a=>String(a.id)!==String(id));
    safeWrite('flowtask_task4_project_attachments',projectAttachmentMeta);renderProjectAttachmentManager();
  });
  const projectDropzone=document.querySelector('.task4-project-dropzone');
  if(projectDropzone){
    ['dragenter','dragover'].forEach(type=>projectDropzone.addEventListener(type,e=>{e.preventDefault();projectDropzone.classList.add('is-dragging');}));
    ['dragleave','drop'].forEach(type=>projectDropzone.addEventListener(type,e=>{e.preventDefault();projectDropzone.classList.remove('is-dragging');}));
    projectDropzone.addEventListener('drop',e=>{
      const input=$('project-attachment-files'), files=e.dataTransfer?.files;if(!input||!files?.length)return;
      const dt=new DataTransfer();Array.from(files).forEach(f=>dt.items.add(f));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    });
  }
  function csvCell(v){const s=String(v??'');return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;}
  $('export-csv-btn')?.addEventListener('click',()=>{const rows=[['title','description','priority','status','due_date'],...taskList().map(t=>[t.title,t.description,t.priority,t.status,t.due_date])];const csv=rows.map(r=>r.map(csvCell).join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='flowtask-tasks.csv';a.click();URL.revokeObjectURL(a.href);$('csv-summary').textContent=`Exported ${rows.length-1} task(s).`;});
  $('csv-file')?.addEventListener('change',e=>{selectedCsv=e.target.files?.[0]||null;$('csv-file-name').textContent=selectedCsv?.name||'No file selected';$('import-csv-btn').disabled=!selectedCsv;});
  function parseCsv(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'&&quoted&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=!quoted;else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=c;}row.push(cell);if(row.some(x=>x.trim()))rows.push(row);return rows;}
  $('import-csv-btn')?.addEventListener('click',async()=>{if(!selectedCsv)return;try{const rows=parseCsv(await selectedCsv.text());if(rows.length<2)throw new Error('CSV must contain a header and at least one task row.');const headers=rows[0].map(h=>h.trim().toLowerCase());if(!headers.includes('title'))throw new Error('CSV must include a title column.');const valid=[],errors=[];rows.slice(1).forEach((r,i)=>{const item={};headers.forEach((h,j)=>item[h]=(r[j]||'').trim());if(!item.title)errors.push(`Row ${i+2}: title is required`);else if(item.priority&&!['low','medium','high'].includes(item.priority.toLowerCase()))errors.push(`Row ${i+2}: invalid priority`);else if(item.status&&!['pending','in_progress','completed'].includes(item.status.toLowerCase()))errors.push(`Row ${i+2}: invalid status`);else valid.push({title:item.title,description:item.description||'',priority:(item.priority||'medium').toLowerCase(),status:(item.status||'pending').toLowerCase(),due_date:item.due_date||null});});if(!valid.length)throw new Error(errors.join('; ')||'No valid task rows found.');let imported=0;for(const item of valid){const res=await api('/api/tasks',{method:'POST',body:JSON.stringify(item)});if(res.ok)imported++;else{const data=await res.json().catch(()=>({}));errors.push(`${item.title}: ${data.error||'Import failed'}`);}}await window.FlowTask?.fetchTasks?.();$('csv-summary').textContent=`Imported ${imported} of ${valid.length} valid task(s). ${errors.length?errors.join(' · '):'No validation errors.'}`;}catch(err){$('csv-summary').textContent=err.message||'Unable to read this CSV file.';}});

  const columns=[['pending','To Do'],['in_progress','In Progress'],['completed','Completed']];
  function renderKanban(){const board=$('kanban-board');if(!board)return;const tasks=taskList();board.innerHTML=columns.map(([status,label])=>{const items=tasks.filter(t=>(t.status||'pending')===status);return `<section class="task4-column" data-drop-status="${status}"><div class="task4-column-head"><span>${label}</span><span class="task4-count">${items.length}</span></div>${items.map(t=>`<article class="task4-kanban-card" draggable="true" data-kanban-task="${t.id}"><strong>${escapeHtml(t.title)}</strong><small>${escapeHtml(t.due_date?String(t.due_date).slice(0,10):'No due date')}</small><br><span class="task4-priority">${escapeHtml(t.priority||'medium')}</span></article>`).join('')||'<p class="muted small">Drop tasks here</p>'}</section>`;}).join('');}
  let draggedTask=null;
  $('kanban-board')?.addEventListener('dragstart',e=>{const card=e.target.closest('[data-kanban-task]');if(card){draggedTask=card.dataset.kanbanTask;e.dataTransfer.setData('text/plain',draggedTask);e.dataTransfer.effectAllowed='move';}});
  $('kanban-board')?.addEventListener('dragover',e=>{if(e.target.closest('[data-drop-status]')){e.preventDefault();e.dataTransfer.dropEffect='move';}});
  $('kanban-board')?.addEventListener('drop',async e=>{const column=e.target.closest('[data-drop-status]');if(!column)return;e.preventDefault();const id=draggedTask||e.dataTransfer.getData('text/plain');const task=taskList().find(t=>String(t.id)===String(id));if(!task||task.status===column.dataset.dropStatus)return;try{const res=await api(`/api/tasks/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify({status:column.dataset.dropStatus})});if(!res.ok){const data=await res.json().catch(()=>({}));throw new Error(data.error||'Unable to update task status');}await window.FlowTask?.fetchTasks?.();renderKanban();}catch(err){alert(err.message);}});
  $('refresh-kanban')?.addEventListener('click',async()=>{await window.FlowTask?.fetchTasks?.();renderKanban();});

  // Keep feature views synchronized when the existing dashboard loads or refreshes tasks.
  const taskContainer=$('task-container');if(taskContainer&&window.MutationObserver){new MutationObserver(()=>{renderProjects();if(currentTab==='kanban')renderKanban();if(currentTab==='attachments')renderAttachmentControls();}).observe(taskContainer,{childList:true,subtree:true});}
  renderProjects();showTab('projects');
});
