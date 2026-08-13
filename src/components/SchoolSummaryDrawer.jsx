import { useEffect, useMemo, useState } from 'react'
import { BookOpenCheck, Building2, Mail, MapPin, Phone, RefreshCw, Users, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { labelize } from '../lib/format'

const contactValue = (value) => value || 'Not provided'

function ContactCard({ title, contact }) {
  return <article className="summary-contact-card">
    <h3>{title}</h3>
    <strong>{contactValue(contact?.name)}</strong>
    {contact?.designation && <small className="summary-contact-designation">{contact.designation}</small>}
    <span><Mail size={14}/>{contact?.email
      ? <a href={'mailto:' + contact.email}>{contact.email}</a>
      : 'Email not provided'}</span>
    <span><Phone size={14}/>{contact?.phone
      ? <a href={'tel:' + contact.phone}>{contact.phone}</a>
      : 'Phone not provided'}</span>
    {contact?.receives_notifications && <small className="summary-contact-notifications">Receives notifications</small>}
  </article>
}

export default function SchoolSummaryDrawer({ open, schoolId, onClose }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    if (!schoolId) return
    setLoading(true); setError('')
    const [summaryResult, contactsResult] = await Promise.all([
      supabase.rpc('school_quick_summary', { p_school_id: schoolId }),
      supabase.from('school_contacts')
        .select('id,full_name,designation,email,phone_number,receives_notifications')
        .eq('school_id', schoolId)
        .eq('is_active', true)
        .order('sort_order')
        .order('full_name'),
    ])
    const loadError = summaryResult.error || contactsResult.error
    if (loadError) setError(loadError.message)
    else setSummary({
      ...summaryResult.data,
      additional_school_contacts: (contactsResult.data || []).map((contact) => ({
        id: contact.id,
        name: contact.full_name,
        designation: contact.designation,
        email: contact.email,
        phone: contact.phone_number,
        receives_notifications: contact.receives_notifications,
      })),
    })
    setLoading(false)
  }

  useEffect(() => {
    if (open && schoolId) load()
    if (open && !schoolId) {
      setSummary(null)
      setError('Select a school to view its quick summary.')
    }
  }, [open, schoolId])

  useEffect(() => {
    if (!open) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open, onClose])

  const batches = summary?.batches || []
  const totalStudents = useMemo(
    () => batches.reduce((total, batch) => total + Number(batch.student_count || 0), 0),
    [batches],
  )

  if (!open) return null

  return <>
    <button className="summary-drawer-backdrop" type="button" aria-label="Close school summary" onClick={onClose}/>
    <aside className="summary-drawer" role="dialog" aria-modal="true" aria-labelledby="school-summary-title">
      <header>
        <div><span className="eyebrow">SELECTED SCHOOL</span><h2 id="school-summary-title">Quick summary</h2></div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close school summary"><X size={19}/></button>
      </header>

      <div className="summary-drawer-body">
        {loading ? <div className="summary-loading"><RefreshCw className="spin" size={22}/><span>Loading school summary...</span></div>
          : error ? <div className="summary-error"><p>{error}</p><button type="button" onClick={load}>Try again</button></div>
          : summary && <>
            <section className="summary-school-head">
              <div className="summary-school-icon"><Building2 size={22}/></div>
              <div><h3>{summary.school?.name}</h3><p>{summary.school?.code} · {labelize(summary.school?.status)}</p>
                <span><MapPin size={13}/>{summary.school?.location || 'Location not provided'}</span></div>
              <button type="button" onClick={load} title="Refresh summary" aria-label="Refresh school summary"><RefreshCw size={16}/></button>
            </section>

            <section className="summary-metrics" aria-label="School totals">
              <article><span>Active batches</span><strong>{summary.batch_counts?.active || 0}</strong></article>
              <article><span>Past batches</span><strong>{summary.batch_counts?.past || 0}</strong></article>
              <article><span>Planned batches</span><strong>{summary.batch_counts?.planned || 0}</strong></article>
              <article><span>Students</span><strong>{totalStudents}</strong></article>
              <article><span>Trainers</span><strong>{summary.trainers?.length || 0}</strong></article>
            </section>

            <section className="summary-section">
              <div className="summary-section-title"><BookOpenCheck size={16}/><h3>Courses</h3></div>
              {summary.courses?.length
                ? <div className="summary-course-list">{summary.courses.map((course) =>
                  <span key={course.id}>{course.name}<small>{course.code}</small></span>)}</div>
                : <p className="summary-empty">No courses are linked to this school’s batches.</p>}
            </section>

            <section className="summary-section">
              <div className="summary-section-title"><Users size={16}/><h3>Students per batch</h3></div>
              {batches.length ? <div className="summary-batch-list">{batches.map((batch) =>
                <article key={batch.id}>
                  <div><strong>{batch.code}</strong><span>{batch.name}</span><small>{batch.course}</small></div>
                  <div><b>{batch.student_count || 0}</b><span>students</span><small>{labelize(batch.status)}</small></div>
                </article>)}</div>
                : <p className="summary-empty">No batches are available for this school.</p>}
            </section>

            <section className="summary-section">
              <div className="summary-section-title"><Users size={16}/><h3>Associated Seedlore trainers</h3></div>
              {summary.trainers?.length
                ? <div className="summary-trainer-list">{summary.trainers.map((trainer) =>
                  <span key={trainer.id}><strong>{trainer.name}</strong><small>{trainer.code}</small></span>)}</div>
                : <p className="summary-empty">No active trainers are associated.</p>}
            </section>

            <section className="summary-contacts">
              <ContactCard title="Seedlore primary contact" contact={summary.seedlore_contact}/>
              {(summary.additional_seedlore_contacts || []).map((contact, index) =>
                <ContactCard key={'seedlore-' + index} title={'Additional Seedlore contact ' + (index + 1)} contact={contact}/>)}
              <ContactCard title="School primary contact" contact={summary.school_contact}/>
              {(summary.additional_school_contacts || []).map((contact, index) =>
                <ContactCard key={contact.id} title={'Additional school contact ' + (index + 1)} contact={contact}/>)}
            </section>
          </>}
      </div>
    </aside>
  </>
}
