import { useEffect, useMemo, useState } from 'react'
import { Award, BellRing, CalendarClock, ClipboardPlus, Edit3, Plus, RefreshCw, School, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invitationRedirectUrl } from '../lib/appUrl'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, DataTable, Empty, Field, FilterBar, FilterField, Loading, Modal, Notice, PageHeader, Panel } from '../components/UI'
import { formatDate, labelize } from '../lib/format'

const contains=(v,q)=>String(v||'').toLowerCase().includes(q.trim().toLowerCase())
const one=(v)=>Array.isArray(v)?v[0]:v
const phonePattern=/^\+?[0-9 ()-]+$/

function TrainerEditor({trainer,onClose,onSaved}){
  const [saving,setSaving]=useState(false),[error,setError]=useState('')
  const submit=async(e)=>{
    e.preventDefault();setSaving(true);setError('')
    const v=Object.fromEntries(new FormData(e.currentTarget))
    const phoneNumber=v.phone_number.trim(),phoneDigits=phoneNumber.replace(/\D/g,'')
    if(phoneNumber&&(!phonePattern.test(phoneNumber)||phoneDigits.length<7||phoneDigits.length>15)){
      setError('Phone number must contain 7-15 digits and may use a leading +, spaces, hyphens and parentheses.');setSaving(false);return
    }
    let redirectTo
    try{redirectTo=invitationRedirectUrl()}catch(redirectError){setError(redirectError.message);setSaving(false);return}
    const r=await supabase.functions.invoke('manage-trainer',{body:{
      trainer_id:trainer?.id,email:v.email,full_name:v.full_name,
      phone_number:phoneNumber||null,trainer_code:v.trainer_code,
      expertise:v.expertise.split(',').map(x=>x.trim()).filter(Boolean),
      qualifications:v.qualifications,availability_notes:v.availability_notes,
      joining_date:v.joining_date||null,status:v.status,redirect_to:redirectTo
    }})
    let responseError=r.data?.error||''
    if(!responseError&&r.error?.context?.clone){
      try{const errorBody=await r.error.context.clone().json();responseError=errorBody?.error||''}catch{responseError=''}
    }
    if(r.error||responseError)setError(responseError||r.error.message)
    else onSaved()
    setSaving(false)
  }
  return <Modal title={trainer?'Edit trainer':'Add trainer'} onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Full name"><input name="full_name" required defaultValue={trainer?.profiles?.full_name}/></Field>
      <Field label="Email"><input name="email" type="email" required defaultValue={trainer?.profiles?.email}/></Field>
      <Field label="Phone"><input name="phone_number" type="tel" inputMode="tel" autoComplete="tel" maxLength="20"
        pattern="\+?[0-9 ()-]{7,20}" title="Enter 7-15 digits; a leading +, spaces, hyphens and parentheses are allowed."
        defaultValue={trainer?.profiles?.phone_number}/></Field>
      <Field label="Trainer code"><input name="trainer_code" required defaultValue={trainer?.trainer_code}/></Field>
      <Field label="Status"><select name="status" defaultValue={trainer?.status||'active'}>
        {['invited','active','on_leave','inactive','archived'].map(x=><option key={x} value={x}>{labelize(x)}</option>)}
      </select></Field>
      <Field label="Joining date"><input name="joining_date" type="date" defaultValue={trainer?.joining_date||''}/></Field>
      <Field label="Expertise (comma separated)" span><input name="expertise" defaultValue={(trainer?.expertise||[]).join(', ')}/></Field>
      <Field label="Qualifications" span><textarea name="qualifications" defaultValue={trainer?.qualifications}/></Field>
      <Field label="Availability notes" span><textarea name="availability_notes" defaultValue={trainer?.availability_notes}/></Field>
      {error&&<div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving?'Saving...':'Save trainer'}</Button></div>
    </form>
  </Modal>
}

function TrainerSchools({trainer,schools,profileId,onClose,onSaved}){
  const active=(trainer.trainer_school_assignments||[]).filter(x=>x.status==='active'&&!x.ended_at).map(x=>x.school_id)
  const [selected,setSelected]=useState(active),[saving,setSaving]=useState(false),[error,setError]=useState('')
  const save=async()=>{
    setSaving(true)
    const rows=schools.map(s=>({trainer_id:trainer.id,school_id:s.id,
      status:selected.includes(s.id)?'active':'inactive',
      ended_at:selected.includes(s.id)?null:new Date().toISOString(),assigned_by:profileId}))
    const r=await supabase.from('trainer_school_assignments').upsert(rows,{onConflict:'trainer_id,school_id'})
    if(r.error)setError(r.error.message)
    else if(selected.length){
      const profileResult=await supabase.from('profiles').update({invited_role:null}).eq('id',trainer.profile_id)
      if(profileResult.error)setError(profileResult.error.message);else onSaved()
    }else onSaved()
    setSaving(false)
  }
  return <Modal title="Assign trainer to schools" subtitle={trainer.profiles?.full_name} onClose={onClose}>
    <div className="assignment-grid">{schools.map(s=><button type="button" key={s.id}
      className={'assignment-option '+(selected.includes(s.id)?'selected':'')}
      onClick={()=>setSelected(x=>x.includes(s.id)?x.filter(id=>id!==s.id):[...x,s.id])}>
      <span className="assignment-check">{selected.includes(s.id)?'?':''}</span>
      <span><strong>{s.name}</strong><small>{s.code}</small></span>
    </button>)}</div>
    {error&&<Notice tone="danger">{error}</Notice>}
    <div className="form-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button onClick={save} disabled={saving}>{saving?'Saving...':'Save assignments'}</Button></div>
  </Modal>
}

export function TrainersPage(){
  const {role,profileId,schools}=useAuth(),isSuper=role==='seedlore_super_admin'
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [search,setSearch]=useState(''),[status,setStatus]=useState('')
  const [editor,setEditor]=useState(null),[assigning,setAssigning]=useState(null)
  const load=async()=>{
    setLoading(true);setError('')
    const r=await supabase.from('trainers').select(
      '*,profiles!trainers_profile_id_fkey(full_name,email,phone_number,status),trainer_school_assignments(id,school_id,status,ended_at,schools(name,school_code))'
    ).order('trainer_code')
    if(r.error)setError(r.error.message);else setRows(r.data||[])
    setLoading(false)
  }
  useEffect(()=>{load()},[])
  const filtered=useMemo(()=>rows.filter(r=>(!status||r.status===status)&&(!search||
    [r.trainer_code,r.profiles?.full_name,r.profiles?.email,(r.expertise||[]).join(' ')].some(v=>contains(v,search)))),[rows,status,search])
  const remove=async r=>{
    if(!confirm('Remove this trainer? Trainers with history will be archived.'))return
    const x=await supabase.rpc('delete_or_archive_trainer',{p_trainer_id:r.id})
    if(x.error)setError(x.error.message);else load()
  }
  const cols=[
    {key:'trainer',label:'Trainer',render:r=><div className="primary-cell"><b>{r.profiles?.full_name}</b><small>{r.trainer_code} - {r.profiles?.email}</small></div>},
    {key:'status',label:'Status',render:r=><Badge>{r.status}</Badge>},
    {key:'expertise',label:'Expertise',render:r=>(r.expertise||[]).join(', ')||'-'},
    {key:'schools',label:'Schools',render:r=>(r.trainer_school_assignments||[]).filter(a=>a.status==='active'&&!a.ended_at).map(a=>a.schools?.school_code).join(', ')||'Not assigned'},
    {key:'actions',label:'Actions',render:r=><div className="row-actions">
      <Button variant="secondary" icon={School} onClick={()=>setAssigning(r)}>Assign</Button>
      {isSuper&&<><Button variant="secondary" icon={Edit3} onClick={()=>setEditor(r)}>Edit</Button>
        <Button variant="danger" icon={Trash2} onClick={()=>remove(r)}>Remove</Button></>}
    </div>}
  ]
  return <><PageHeader eyebrow="WORKFORCE" title="Trainers" description="Manage trainer profiles and authorized schools."
    actions={isSuper&&<Button icon={Plus} onClick={()=>setEditor({})}>Add trainer</Button>}/>
    <FilterBar count={filtered.length} onClear={()=>{setSearch('');setStatus('')}}>
      <FilterField label="Search" wide><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name, code, email or expertise"/></FilterField>
      <FilterField label="Status"><select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>
        {['invited','active','on_leave','inactive','archived'].map(x=><option key={x} value={x}>{labelize(x)}</option>)}</select></FilterField>
    </FilterBar>
    {error&&<Notice tone="danger">{error}</Notice>}
    <Panel>{loading?<Loading/>:<DataTable columns={cols} rows={filtered} emptyTitle="No trainers found"/>}</Panel>
    {editor&&<TrainerEditor trainer={editor.id?editor:null} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);load()}}/>}
    {assigning&&<TrainerSchools trainer={assigning} schools={schools} profileId={profileId}
      onClose={()=>setAssigning(null)} onSaved={()=>{setAssigning(null);load()}}/>}
  </>
}

function CertificateEditor({row,role,profileId,onClose,onSaved}){
  const old=one(row.student_certificates),isAdmin=['seedlore_super_admin','seedlore_admin'].includes(role)
  const [saving,setSaving]=useState(false),[error,setError]=useState('')
  const submit=async(e)=>{
    e.preventDefault();setSaving(true);setError('');const v=Object.fromEntries(new FormData(e.currentTarget))
    const payload={school_id:row.school_id,enrollment_id:row.id,status:v.status,
      eligibility_date:v.eligibility_date||null,completion_date:v.completion_date||null,
      attendance_percent:v.attendance_percent===''?null:Number(v.attendance_percent),notes:v.notes||null}
    if(isAdmin&&['issued','received'].includes(v.status)){
      Object.assign(payload,{certificate_number:v.certificate_number.trim(),issued_at:old?.issued_at||new Date().toISOString(),
        issued_by:old?.issued_by||profileId,delivery_method:v.delivery_method||null})
      if(v.status==='received')Object.assign(payload,{received_at:old?.received_at||new Date().toISOString(),received_confirmed_by:profileId})
    }
    const r=old?.id?await supabase.from('student_certificates').update(payload).eq('id',old.id):
      await supabase.from('student_certificates').insert(payload)
    if(r.error)setError(r.error.message);else onSaved();setSaving(false)
  }
  const statuses=isAdmin?['not_eligible','eligible','recommended','issued','received','withheld']:['not_eligible','eligible','recommended','withheld']
  return <Modal title="Update certificate" subtitle={row.students?.student_name+' - '+row.batches?.batch_code} onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Status"><select name="status" defaultValue={old?.status||'not_eligible'}>{statuses.map(x=><option key={x} value={x}>{labelize(x)}</option>)}</select></Field>
      <Field label="Attendance %"><input name="attendance_percent" type="number" min="0" max="100" step=".01" defaultValue={old?.attendance_percent??''}/></Field>
      <Field label="Eligibility date"><input name="eligibility_date" type="date" defaultValue={old?.eligibility_date||''}/></Field>
      <Field label="Completion date"><input name="completion_date" type="date" defaultValue={old?.completion_date||''}/></Field>
      {isAdmin&&<><Field label="Certificate number"><input name="certificate_number" defaultValue={old?.certificate_number||''}/></Field>
        <Field label="Delivery method"><input name="delivery_method" defaultValue={old?.delivery_method||''}/></Field></>}
      <Field label="Notes" span><textarea name="notes" defaultValue={old?.notes||''}/></Field>
      {error&&<div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving?'Saving...':isAdmin?'Save certificate':'Save recommendation'}</Button></div>
    </form>
  </Modal>
}

export function CertificatesPage(){
  const {schoolId,role,profileId}=useAuth()
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [editing,setEditing]=useState(null),[search,setSearch]=useState(''),[status,setStatus]=useState('')
  const canEdit=['seedlore_super_admin','seedlore_admin','seedlore_trainer'].includes(role)
  const load=async()=>{
    setLoading(true);setError('')
    const r=await supabase.rpc('school_student_outcomes',{p_school_id:schoolId})
    if(r.error)setError(r.error.message);else setRows((r.data||[]).map(x=>({
      ...x,students:{student_name:x.student_name},batches:{batch_code:x.batch_code,name:x.batch_name},
      student_certificates:x.certificate
    })))
    setLoading(false)
  }
  useEffect(()=>{if(schoolId)load();else setLoading(false)},[schoolId])
  const filtered=useMemo(()=>rows.filter(r=>{
    const c=one(r.student_certificates)
    return(!status||(c?.status||'not_eligible')===status)&&
      (!search||[r.students?.student_name,r.batches?.batch_code,c?.certificate_number].some(v=>contains(v,search)))
  }),[rows,status,search])
  const cols=[
    {key:'student',label:'Student',render:r=><div className="primary-cell"><b>{r.students?.student_name}</b><small>{r.batches?.batch_code}</small></div>},
    {key:'status',label:'Certificate',render:r=><Badge>{one(r.student_certificates)?.status||'not_eligible'}</Badge>},
    {key:'number',label:'Certificate no.',render:r=>one(r.student_certificates)?.certificate_number||'-'},
    {key:'issued',label:'Issued',render:r=>formatDate(one(r.student_certificates)?.issued_at)},
    {key:'received',label:'Received',render:r=>formatDate(one(r.student_certificates)?.received_at)},
    {key:'action',label:'Action',render:r=>canEdit?<Button variant="secondary" icon={Award} onClick={()=>setEditing(r)}>Update</Button>:'View only'}
  ]
  if(!schoolId)return <Empty title="Select a school" detail="Certificate records are scoped to the selected school."/>
  return <><PageHeader eyebrow="COMPLETION" title="Certificates" description="Track eligibility, issue and confirmed receipt for every enrolled student."/>
    <FilterBar count={filtered.length} onClear={()=>{setSearch('');setStatus('')}}>
      <FilterField label="Search" wide><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Student, batch or certificate number"/></FilterField>
      <FilterField label="Status"><select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>
        {['not_eligible','eligible','recommended','issued','received','withheld'].map(x=><option key={x} value={x}>{labelize(x)}</option>)}</select></FilterField>
    </FilterBar>
    {error&&<Notice tone="danger">{error}</Notice>}<Panel>{loading?<Loading/>:<DataTable columns={cols} rows={filtered} emptyTitle="No enrolled students found"/>}</Panel>
    {editing&&<CertificateEditor row={editing} role={role} profileId={profileId} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);load()}}/>}
  </>
}

function ObservationEditor({row,profileId,onClose,onSaved}){
  const [saving,setSaving]=useState(false),[error,setError]=useState('')
  const submit=async e=>{
    e.preventDefault();setSaving(true);setError('');const v=Object.fromEntries(new FormData(e.currentTarget))
    const r=await supabase.from('student_development_notes').insert({
      school_id:row.school_id,batch_id:row.batch_id,enrollment_id:row.id,
      author_trainer_profile_id:profileId,strengths:v.strengths||null,
      development_areas:v.development_areas||null,recommendation:v.recommendation||null,
      observation_date:v.observation_date,visibility:v.visibility
    })
    if(r.error)setError(r.error.message);else onSaved();setSaving(false)
  }
  return <Modal title="Add development observation" subtitle={row.students?.student_name+' - '+row.batches?.batch_code} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Observation date"><input name="observation_date" type="date" required defaultValue={new Date().toISOString().slice(0,10)}/></Field>
      <Field label="Visibility"><select name="visibility" defaultValue="school_staff"><option value="school_staff">School staff</option><option value="dashboard">Dashboard</option><option value="seedlore_only">Seedlore only</option></select></Field>
      <Field label="Strengths" span><textarea name="strengths"/></Field>
      <Field label="Development areas" span><textarea name="development_areas"/></Field>
      <Field label="Recommendation" span><textarea name="recommendation"/></Field>
      {error&&<div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving?'Saving...':'Add observation'}</Button></div>
    </form>
  </Modal>
}

export function DevelopmentPage(){
  const {schoolId,role,profileId}=useAuth()
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [editing,setEditing]=useState(null),[search,setSearch]=useState('')
  const canAddObservation=['seedlore_super_admin','seedlore_trainer'].includes(role)
  const load=async()=>{
    setLoading(true);setError('')
    const r=await supabase.rpc('school_student_outcomes',{p_school_id:schoolId})
    if(r.error)setError(r.error.message);else setRows((r.data||[]).map(x=>({
      ...x,students:{student_name:x.student_name},batches:{batch_code:x.batch_code},
      student_development_notes:(x.development_notes||[]).map(n=>({...n,profiles:{full_name:n.author_name}}))
    })))
    setLoading(false)
  }
  useEffect(()=>{if(schoolId)load();else setLoading(false)},[schoolId])
  const filtered=rows.filter(r=>!search||[r.students?.student_name,r.batches?.batch_code].some(v=>contains(v,search)))
  return <><PageHeader eyebrow="STUDENT INSIGHT" title="Strengths & development"
    description="Trainer observations shared with assigned teachers and school management."/>
    <FilterBar count={filtered.length} onClear={()=>setSearch('')}><FilterField label="Search" wide>
      <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Student or batch"/></FilterField></FilterBar>
    {error&&<Notice tone="danger">{error}</Notice>}
    {loading?<Loading/>:<div className="card-grid">{filtered.map(row=><Panel key={row.id}
      title={row.students?.student_name} subtitle={row.batches?.batch_code}
      action={canAddObservation&&<Button icon={ClipboardPlus} onClick={()=>setEditing(row)}>Add observation</Button>}>
      {(row.student_development_notes||[]).length?<div className="timeline-list">{row.student_development_notes.map(n=><article key={n.id}>
        <header><b>{formatDate(n.observation_date)}</b><Badge>{n.visibility}</Badge></header>
        {n.strengths&&<p><strong>Strengths:</strong> {n.strengths}</p>}
        {n.development_areas&&<p><strong>Development:</strong> {n.development_areas}</p>}
        {n.recommendation&&<p><strong>Recommendation:</strong> {n.recommendation}</p>}
        <small>By {n.profiles?.full_name||'Trainer'}</small>
      </article>)}</div>:<Empty title="No observations yet"/>}
    </Panel>)}</div>}
    {editing&&<ObservationEditor row={editing} profileId={profileId} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);load()}}/>}
  </>
}

export function ActionCenterPage(){
  const {schoolId}=useAuth()
  const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[severity,setSeverity]=useState('')
  const load=async()=>{
    if(!schoolId){setLoading(false);return}
    setLoading(true);setError('')
    const r=await supabase.rpc('school_action_center',{p_school_id:schoolId})
    if(r.error)setError(r.error.message);else setItems(r.data||[])
    setLoading(false)
  }
  useEffect(()=>{load()},[schoolId])
  const filtered=items.filter(i=>!severity||i.severity===severity)
  return <><PageHeader eyebrow="FOLLOW-UP" title="Action centre"
    description="A prioritized list of work requiring attention in the selected school."
    actions={<Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>}/>
    <FilterBar count={filtered.length} onClear={()=>setSeverity('')}><FilterField label="Severity">
      <select value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">All priorities</option>
        <option value="critical">Critical</option><option value="warning">Warning</option><option value="info">Info</option>
      </select></FilterField></FilterBar>
    {error&&<Notice tone="danger">{error}</Notice>}
    {loading?<Loading/>:<Panel>{filtered.length?<div className="action-list">{filtered.map((item,index)=>
      <button key={item.kind+item.entity_id+index} onClick={()=>{window.location.hash='#/'+item.route}}>
        <span className={'action-icon '+item.severity}><BellRing size={18}/></span>
        <span><b>{item.title}</b><small>{item.message}</small></span>
        <Badge>{item.severity}</Badge><time>{formatDate(item.created_at)}</time>
      </button>)}</div>:<Empty title="You are all caught up" detail="No open action items for the selected school."/>}</Panel>}
  </>
}

export function TrainerCalendarPage(){
  const {schoolId}=useAuth()
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [trainer,setTrainer]=useState(''),[date,setDate]=useState('')
  const load=async()=>{
    setLoading(true);setError('')
    const r=await supabase.from('sessions').select(
      'id,batch_id,session_number,topic,planned_starts_at,planned_duration_minutes,status,batches(batch_code,batch_trainers(trainer_profile_id,profiles!batch_trainers_trainer_profile_id_fkey(full_name)))'
    ).eq('school_id',schoolId).order('planned_starts_at')
    if(r.error)setError(r.error.message);else setRows(r.data||[])
    setLoading(false)
  }
  useEffect(()=>{if(schoolId)load();else setLoading(false)},[schoolId])
  const events=useMemo(()=>rows.flatMap(s=>(s.batches?.batch_trainers||[]).map(t=>({
    ...s,trainer_profile_id:t.trainer_profile_id,trainer_name:t.profiles?.full_name||'Trainer'
  }))),[rows])
  const conflicts=useMemo(()=>{
    const ids=new Set()
    events.forEach((a,i)=>events.slice(i+1).forEach(b=>{
      if(a.trainer_profile_id!==b.trainer_profile_id)return
      const startA=new Date(a.planned_starts_at),endA=new Date(startA.getTime()+a.planned_duration_minutes*60000)
      const startB=new Date(b.planned_starts_at),endB=new Date(startB.getTime()+b.planned_duration_minutes*60000)
      if(startA<endB&&startB<endA){ids.add(a.id+'|'+a.trainer_profile_id);ids.add(b.id+'|'+b.trainer_profile_id)}
    }))
    return ids
  },[events])
  const trainers=[...new Map(events.map(e=>[e.trainer_profile_id,e.trainer_name])).entries()]
  const filtered=events.filter(e=>(!trainer||e.trainer_profile_id===trainer)&&(!date||e.planned_starts_at.slice(0,10)===date))
  const cols=[
    {key:'time',label:'Date & time',render:r=><div className="primary-cell"><b>{new Date(r.planned_starts_at).toLocaleString()}</b><small>{r.planned_duration_minutes} minutes</small></div>},
    {key:'trainer',label:'Trainer',render:r=>r.trainer_name},{key:'batch',label:'Batch',render:r=>r.batches?.batch_code},
    {key:'session',label:'Session',render:r=>'#'+r.session_number+' - '+r.topic},
    {key:'status',label:'Status',render:r=><Badge>{r.status}</Badge>},
    {key:'conflict',label:'Conflict',render:r=>conflicts.has(r.id+'|'+r.trainer_profile_id)?<Badge tone="danger">overlap</Badge>:'-'}
  ]
  return <><PageHeader eyebrow="SCHEDULING" title="Trainer calendar"
    description="Review delivery schedules and identify overlapping trainer assignments."/>
    <FilterBar count={filtered.length} onClear={()=>{setTrainer('');setDate('')}}>
      <FilterField label="Trainer"><select value={trainer} onChange={e=>setTrainer(e.target.value)}><option value="">All trainers</option>
        {trainers.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></FilterField>
      <FilterField label="Date"><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></FilterField>
    </FilterBar>
    {error&&<Notice tone="danger">{error}</Notice>}
    <Panel>{loading?<Loading/>:<DataTable columns={cols} rows={filtered} emptyTitle="No scheduled trainer sessions"/>}</Panel>
  </>
}

