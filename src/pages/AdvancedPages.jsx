import { useEffect, useMemo, useState } from 'react'
import { Award, BellRing, CalendarClock, Check, ClipboardPlus, Edit3, Plus, Printer, RefreshCw, School, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invitationRedirectUrl } from '../lib/appUrl'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, DataTable, Empty, Field, FilterBar, FilterField, Loading, Modal, Notice, PageHeader, Panel } from '../components/UI'
import { formatDate, labelize } from '../lib/format'

const contains=(v,q)=>String(v||'').toLowerCase().includes(q.trim().toLowerCase())
const one=(v)=>Array.isArray(v)?v[0]:v
const phonePattern=/^\+?[0-9 ()-]+$/
const observationOptions={
  strengths:['Active participation','Curiosity','Creativity','Logical thinking','Problem-solving','Coding confidence',
    'Hands-on skills','Debugging ability','Teamwork','Communication','Persistence','Presentation skills'],
  development:['Focus and attention','Following instructions','Concept understanding','Logical sequencing','Coding accuracy',
    'Debugging approach','Hands-on assembly','Task completion','Time management','Team participation','Communication','Presentation skills'],
  recommendations:['Practise coding basics','Repeat hands-on activity','Provide guided debugging','Use step-by-step tasks',
    'Reinforce key concepts','Encourage peer collaboration','Assign team responsibility','Practise project explanation',
    'Provide presentation opportunities','Build speaking confidence','Provide additional practice','Provide an advanced challenge'],
}
const supportReasons=['Low attendance','Frequent late arrival','Low participation','Difficulty understanding concepts',
  'Coding difficulty','Debugging difficulty','Hands-on activity difficulty','Tasks frequently incomplete',
  'Needs continuous guidance','Low confidence','Communication difficulty','Presentation difficulty',
  'Teamwork difficulty','Safety-practice concern','Declining progress','School follow-up requested']
const attentionLevels={
  on_track:{label:'On track',tone:'success'},monitor:{label:'Monitor',tone:'warning'},
  support_needed:{label:'Support needed',tone:'warning'},priority:{label:'Priority follow-up',tone:'danger'},
  resolved:{label:'Resolved',tone:'success'},
}
const observationFeedback=(selections,note)=>{
  const detail=String(note||'').trim()
  if(!selections.length)return detail||null
  return detail?`${selections.join(', ')}. Additional feedback: ${detail}`:selections.join(', ')
}
const parseObservationFeedback=(value,options)=>{
  const raw=String(value||'').trim()
  if(!raw)return{selections:[],note:''}
  const marker='. Additional feedback: '
  const markerIndex=raw.indexOf(marker)
  const choiceText=markerIndex>=0?raw.slice(0,markerIndex):raw
  const explicitNote=markerIndex>=0?raw.slice(markerIndex+marker.length).trim():''
  const parts=choiceText.split(',').map((item)=>item.trim()).filter(Boolean)
  const selections=parts.filter((item)=>options.includes(item))
  if(!selections.length)return{selections:[],note:raw}
  const unmatched=parts.filter((item)=>!options.includes(item)).join(', ')
  return{selections,note:[unmatched,explicitNote].filter(Boolean).join('. ')}
}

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

function ObservationChoices({label,options,selected,onChange,maxSelections,hint}){
  const atLimit=Boolean(maxSelections)&&selected.length>=maxSelections
  const toggleChoice=(choice)=>onChange(selected.includes(choice)
    ? selected.filter((item)=>item!==choice)
    : [...selected,choice])
  return <section className="observation-choices span">
    <header><div><Check size={17}/><span><strong>{label}</strong><small>{hint||'Select any relevant attributes (optional)'}</small></span></div>
      <b>{selected.length}{maxSelections?`/${maxSelections}`:''} selected</b></header>
    <div className="observation-choice-grid" role="group" aria-label={label}>{options.map((choice)=>{
      const checked=selected.includes(choice)
      return <button key={choice} type="button" className={'observation-choice '+(checked?'selected':'')}
        aria-pressed={checked} disabled={atLimit&&!checked} onClick={()=>toggleChoice(choice)}>
        <span className="observation-choice-check">{checked&&<Check size={12}/>}</span>{choice}
      </button>
    })}</div>
  </section>
}

function SupportEditor({row,profileId,onClose,onSaved}){
  const current=row.latest_support
  const currentlyNeedsAttention=['monitor','support_needed','priority'].includes(current?.attention_level)
  const [needsAttention,setNeedsAttention]=useState(currentlyNeedsAttention)
  const [level,setLevel]=useState(currentlyNeedsAttention?current.attention_level:'monitor')
  const [reasons,setReasons]=useState(currentlyNeedsAttention?(current.reasons||[]):[])
  const [saving,setSaving]=useState(false),[error,setError]=useState('')
  const submit=async(e)=>{
    e.preventDefault();setSaving(true);setError('')
    const values=Object.fromEntries(new FormData(e.currentTarget))
    if(needsAttention&&!reasons.length){setError('Select at least one reason for additional attention.');setSaving(false);return}
    const attentionLevel=needsAttention?level:(currentlyNeedsAttention||current?.attention_level==='resolved'?'resolved':'on_track')
    const result=await supabase.from('student_support_updates').insert({
      school_id:row.school_id,batch_id:row.batch_id,enrollment_id:row.id,
      attention_level:attentionLevel,reasons:needsAttention?reasons:[],
      note:values.note.trim()||null,follow_up_date:needsAttention&&values.follow_up_date?values.follow_up_date:null,
      created_by:profileId,
    })
    if(result.error)setError(result.error.message);else onSaved()
    setSaving(false)
  }
  return <Modal title="Update student support status" subtitle={row.students?.student_name+' - '+row.batches?.batch_code} onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <label className="support-attention-toggle span"><input type="checkbox" checked={needsAttention}
        onChange={(event)=>setNeedsAttention(event.target.checked)}/><span><strong>Additional attention required</strong>
          <small>Turn this on to move the student from the default green on-track status.</small></span></label>
      {needsAttention&&<>
        <Field label="Attention level" span><select value={level} onChange={(event)=>setLevel(event.target.value)}>
          <option value="monitor">Monitor - amber</option><option value="support_needed">Additional support - orange</option>
          <option value="priority">Priority follow-up - red</option>
        </select></Field>
        <ObservationChoices label="Attention reasons" options={supportReasons} selected={reasons} onChange={setReasons}
          maxSelections={5} hint="Select up to 5 relevant reasons"/>
        <Field label="Follow-up date" span><input name="follow_up_date" type="date" defaultValue={current?.follow_up_date||''}/></Field>
      </>}
      <Field label={needsAttention?'Internal support note':'Resolution note'} hint="Optional; visible to authorized school staff" span>
        <textarea name="note" defaultValue="" placeholder={needsAttention?'Add relevant context or the planned support action...':'Explain why the concern is resolved or confirm the student is on track...'}/></Field>
      {error&&<div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving?'Saving...':'Save support status'}</Button></div>
    </form>
  </Modal>
}

function ObservationEditor({row,observation,profileId,onClose,onSaved}){
  const initialStrengths=parseObservationFeedback(observation?.strengths,observationOptions.strengths)
  const initialDevelopment=parseObservationFeedback(observation?.development_areas,observationOptions.development)
  const initialRecommendations=parseObservationFeedback(observation?.recommendation,observationOptions.recommendations)
  const [saving,setSaving]=useState(false),[error,setError]=useState('')
  const [strengths,setStrengths]=useState(initialStrengths.selections),[developmentAreas,setDevelopmentAreas]=useState(initialDevelopment.selections)
  const [recommendations,setRecommendations]=useState(initialRecommendations.selections)
  const submit=async e=>{
    e.preventDefault();setSaving(true);setError('');const v=Object.fromEntries(new FormData(e.currentTarget))
    const strengthFeedback=observationFeedback(strengths,v.strengths_note)
    const developmentFeedback=observationFeedback(developmentAreas,v.development_note)
    const recommendationFeedback=observationFeedback(recommendations,v.recommendation_note)
    if(!strengthFeedback&&!developmentFeedback&&!recommendationFeedback){
      setError('Add at least one selection or some free-text feedback before saving.');setSaving(false);return
    }
    const payload={strengths:strengthFeedback,
      development_areas:developmentFeedback,recommendation:recommendationFeedback,
      observation_date:v.observation_date,visibility:v.visibility
    }
    const r=observation
      ? await supabase.from('student_development_notes').update(payload).eq('id',observation.id)
      : await supabase.from('student_development_notes').insert({
        ...payload,school_id:row.school_id,batch_id:row.batch_id,enrollment_id:row.id,author_trainer_profile_id:profileId,
      })
    if(r.error)setError(r.error.message);else onSaved();setSaving(false)
  }
  return <Modal title={observation?'Edit development observation':'Add development observation'} subtitle={row.students?.student_name+' - '+row.batches?.batch_code} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Observation date"><input name="observation_date" type="date" required defaultValue={observation?.observation_date||new Date().toISOString().slice(0,10)}/></Field>
      <Field label="Visibility"><select name="visibility" defaultValue={observation?.visibility||'school_staff'}><option value="school_staff">School staff</option><option value="dashboard">Dashboard</option><option value="seedlore_only">Seedlore only</option></select></Field>
      <ObservationChoices label="Strengths" options={observationOptions.strengths} selected={strengths} onChange={setStrengths}/>
      <Field label="Additional strengths feedback" hint="Optional student-specific context" span><textarea name="strengths_note" defaultValue={initialStrengths.note} placeholder="Add details about the selected strengths..."/></Field>
      <ObservationChoices label="Development areas" options={observationOptions.development} selected={developmentAreas} onChange={setDevelopmentAreas}/>
      <Field label="Additional development feedback" hint="Optional student-specific context" span><textarea name="development_note" defaultValue={initialDevelopment.note} placeholder="Add details about the selected development areas..."/></Field>
      <ObservationChoices label="Recommendations" options={observationOptions.recommendations} selected={recommendations} onChange={setRecommendations}/>
      <Field label="Additional recommendation" hint="Optional student-specific context" span><textarea name="recommendation_note" defaultValue={initialRecommendations.note} placeholder="Add a specific next step or recommendation..."/></Field>
      {error&&<div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving?'Saving...':observation?'Save changes':'Add observation'}</Button></div>
    </form>
  </Modal>
}

export function DevelopmentPage(){
  const {schoolId,role,profileId,schools}=useAuth()
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [editing,setEditing]=useState(null),[supportEditing,setSupportEditing]=useState(null),[search,setSearch]=useState(''),[batchFilter,setBatchFilter]=useState('')
  const [clearingFeedback,setClearingFeedback]=useState('')
  const canAddObservation=['seedlore_super_admin','seedlore_trainer'].includes(role)
  const canDownloadBatchReport=['seedlore_super_admin','seedlore_admin','school_teacher'].includes(role)
  const load=async()=>{
    setLoading(true);setError('')
    const [outcomesResult,supportResult,notesResult]=await Promise.all([
      supabase.rpc('school_student_outcomes',{p_school_id:schoolId}),
      supabase.from('student_support_updates').select(
        'id,enrollment_id,attention_level,reasons,note,follow_up_date,created_at,profiles:profiles!student_support_updates_created_by_fkey(full_name)'
      ).eq('school_id',schoolId).order('created_at',{ascending:false}),
      supabase.from('student_development_notes').select(
        'id,enrollment_id,author_trainer_profile_id,strengths,development_areas,recommendation,observation_date,visibility,created_at,profiles:profiles!student_development_notes_author_trainer_profile_id_fkey(full_name)'
      ).eq('school_id',schoolId).is('archived_at',null).order('observation_date',{ascending:false}).order('created_at',{ascending:false}),
    ])
    if(outcomesResult.error)setError(outcomesResult.error.message);else{
      const latestSupport=new Map()
      ;(supportResult.data||[]).forEach((item)=>{if(!latestSupport.has(item.enrollment_id))latestSupport.set(item.enrollment_id,item)})
      const notesByEnrollment=new Map()
      ;(notesResult.data||[]).forEach((item)=>notesByEnrollment.set(item.enrollment_id,[...(notesByEnrollment.get(item.enrollment_id)||[]),item]))
      setRows((outcomesResult.data||[]).map(x=>({
        ...x,students:{student_name:x.student_name},batches:{batch_code:x.batch_code},latest_support:latestSupport.get(x.id)||null,
        student_development_notes:notesResult.error
          ?(x.development_notes||[]).map(n=>({...n,profiles:{full_name:n.author_name}}))
          :(notesByEnrollment.get(x.id)||[])
      })))
      if(supportResult.error)setError('Student support statuses could not be loaded: '+supportResult.error.message)
      else if(notesResult.error)setError('Observation editing details could not be loaded: '+notesResult.error.message)
    }
    setLoading(false)
  }
  useEffect(()=>{if(schoolId)load();else setLoading(false)},[schoolId])
  const clearFeedback=async(row)=>{
    const count=(row.student_development_notes||[]).length
    if(!count)return
    if(!confirm(`Permanently remove all ${count} development observation${count===1?'':'s'} for ${row.students?.student_name}? This cannot be undone.`))return
    setClearingFeedback(row.id);setError('')
    const result=await supabase.from('student_development_notes').delete().eq('enrollment_id',row.id)
    if(result.error)setError(result.error.message);else await load()
    setClearingFeedback('')
  }
  const batchOptions=[...new Map(rows.map((row)=>[row.batch_id,{id:row.batch_id,code:row.batch_code,name:row.batch_name}])).values()]
    .sort((a,b)=>a.code.localeCompare(b.code))
  const selectedBatch=batchOptions.find((batch)=>batch.id===batchFilter)
  const batchReportRows=batchFilter?rows.filter((row)=>row.batch_id===batchFilter):[]
  const filtered=rows.filter(r=>(!batchFilter||r.batch_id===batchFilter)
    &&(!search||[r.students?.student_name,r.batches?.batch_code].some(v=>contains(v,search))))
  const schoolName=schools.find((school)=>school.id===schoolId)?.name||'Selected school'
  return <div className="development-print"><div className="development-screen"><PageHeader eyebrow="STUDENT INSIGHT" title="Strengths & development"
    description="Trainer observations and student support status shared with assigned teachers and school management."
    actions={canDownloadBatchReport&&<Button variant="secondary" icon={Printer} disabled={!batchFilter||!batchReportRows.length}
      onClick={()=>window.print()}>Download batch PDF</Button>}/>
    <FilterBar count={filtered.length} onClear={()=>{setSearch('');setBatchFilter('')}}><FilterField label="Batch">
      <select value={batchFilter} onChange={(event)=>setBatchFilter(event.target.value)}><option value="">All batches</option>
        {batchOptions.map((batch)=><option key={batch.id} value={batch.id}>{batch.code} - {batch.name}</option>)}</select></FilterField>
      <FilterField label="Search" wide><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Student or batch"/></FilterField></FilterBar>
    {error&&<Notice tone="danger">{error}</Notice>}
    {loading?<Loading/>:<div className="card-grid">{filtered.map(row=>{
      const support=attentionLevels[row.latest_support?.attention_level||'on_track']||attentionLevels.on_track
      return <Panel key={row.id} className={'student-support-card support-'+(row.latest_support?.attention_level||'on_track')}
      title={row.students?.student_name} subtitle={row.batches?.batch_code}
      action={<div className="card-actions"><Badge tone={support.tone}>{support.label}</Badge>
        {canAddObservation&&<><Button variant="secondary" onClick={()=>setSupportEditing(row)}>Update support</Button>
          <Button icon={ClipboardPlus} onClick={()=>setEditing({row,observation:null})}>Add observation</Button></>}
        {role==='seedlore_super_admin'&&(row.student_development_notes||[]).length>0&&
          <Button variant="danger-table" icon={Trash2} disabled={clearingFeedback===row.id} onClick={()=>clearFeedback(row)}>
            {clearingFeedback===row.id?'Clearing...':'Clear feedback'}</Button>}
      </div>}>
      {row.latest_support&&<div className="student-support-summary">
        {row.latest_support.reasons?.length>0&&<p><strong>Attention reasons:</strong> {row.latest_support.reasons.join(', ')}</p>}
        {row.latest_support.note&&<p><strong>Support note:</strong> {row.latest_support.note}</p>}
        {row.latest_support.follow_up_date&&<p><strong>Follow-up:</strong> {formatDate(row.latest_support.follow_up_date)}</p>}
        <small>Updated {formatDate(row.latest_support.created_at)} by {row.latest_support.profiles?.full_name||'Seedlore team'}</small>
      </div>}
      {(row.student_development_notes||[]).length?<div className="timeline-list">{row.student_development_notes.map(n=><article key={n.id}>
        <header><b>{formatDate(n.observation_date)}</b><div className="row-actions"><Badge>{n.visibility}</Badge>
          {(role==='seedlore_super_admin'||(role==='seedlore_trainer'&&n.author_trainer_profile_id===profileId))&&
            <Button variant="table" icon={Edit3} onClick={()=>setEditing({row,observation:n})}>Edit</Button>}</div></header>
        {n.strengths&&<p><strong>Strengths:</strong> {n.strengths}</p>}
        {n.development_areas&&<p><strong>Development:</strong> {n.development_areas}</p>}
        {n.recommendation&&<p><strong>Recommendation:</strong> {n.recommendation}</p>}
        <small>By {n.profiles?.full_name||'Trainer'}</small>
      </article>)}</div>:<Empty title="No observations yet"/>}
    </Panel>})}</div>}
    {editing&&<ObservationEditor row={editing.row} observation={editing.observation} profileId={profileId}
      onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);load()}}/>}
    {supportEditing&&<SupportEditor row={supportEditing} profileId={profileId} onClose={()=>setSupportEditing(null)}
      onSaved={()=>{setSupportEditing(null);load()}}/>}
  </div>
  {batchFilter&&<section className="print-only development-batch-report">
    <header className="print-report-head"><b>Seedlore Schools Portal</b><h1>Student Insight Report</h1>
      <p>{schoolName} | {selectedBatch?.code} - {selectedBatch?.name}</p>
      <small>{batchReportRows.length} student{batchReportRows.length===1?'':'s'} | Generated {new Date().toLocaleString()}</small>
    </header>
    <div className="development-report-students">{batchReportRows.map((row)=>{
      const support=attentionLevels[row.latest_support?.attention_level||'on_track']||attentionLevels.on_track
      return <article key={row.id} className={'development-report-student support-'+(row.latest_support?.attention_level||'on_track')}>
        <header><div><h2>{row.students?.student_name}</h2><small>{row.batches?.batch_code}</small></div><strong>{support.label}</strong></header>
        {row.latest_support&&<section><h3>Support status</h3>
          {row.latest_support.reasons?.length>0&&<p><b>Reasons:</b> {row.latest_support.reasons.join(', ')}</p>}
          {row.latest_support.note&&<p><b>Note:</b> {row.latest_support.note}</p>}
          {row.latest_support.follow_up_date&&<p><b>Follow-up:</b> {formatDate(row.latest_support.follow_up_date)}</p>}
        </section>}
        {(row.student_development_notes||[]).length?<section><h3>Development observations</h3>
          {row.student_development_notes.map((note)=><div className="development-report-observation" key={note.id}>
            <h4>{formatDate(note.observation_date)} | By {note.profiles?.full_name||'Seedlore team'}</h4>
            {note.strengths&&<p><b>Strengths:</b> {note.strengths}</p>}
            {note.development_areas&&<p><b>Development areas:</b> {note.development_areas}</p>}
            {note.recommendation&&<p><b>Recommendations:</b> {note.recommendation}</p>}
          </div>)}</section>:<p className="development-report-empty">No development observations recorded.</p>}
      </article>
    })}</div>
  </section>}
  </div>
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

