import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertCircle, ArrowUpRight, BookOpenCheck, CalendarCheck2, Clock3,
  GraduationCap, Layers3, Printer, RefreshCw, School2, TrendingUp, UserCheck, Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, Empty, FilterBar, FilterField, Loading, PageHeader, Panel, Progress } from '../components/UI'
import { compactNumber, formatDate, percent } from '../lib/format'

function StatCard({ icon: Icon, label, value, detail, tone = 'blue' }) {
  return <div className={'stat-card ' + tone}>
    <div className="stat-icon"><Icon size={21}/></div>
    <div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>
  </div>
}

function MiniRing({ value, label, color = '#2876e8' }) {
  const safe = Math.max(0, Math.min(100, Number(value || 0)))
  return <div className="ring-item">
    <div className="ring" style={{ background: 'conic-gradient(' + color + ' ' + safe + '%, #e8edf5 0)' }}>
      <div><strong>{safe.toFixed(0)}%</strong></div>
    </div>
    <span>{label}</span>
  </div>
}

export default function DashboardPage() {
  const { schoolId, schools, isGlobalAdmin } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [grade, setGrade] = useState('')
  const [batchId, setBatchId] = useState('')
  const [academicPeriodId, setAcademicPeriodId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [academicPeriods, setAcademicPeriods] = useState([])
  const [batchOptions, setBatchOptions] = useState([])
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null)

  const load = async ({ batch = batchId, updateBatchOptions = !batch, manual = false } = {}) => {
    if (!schoolId) return
    setLoading(true); setError('')
    try {
      const result = await supabase.rpc('school_dashboard', {
        p_school_id: schoolId,
        p_academic_period_id: academicPeriodId || null,
        p_grade: grade ? Number(grade) : null,
        p_batch_id: batch || null,
        p_date_from: dateFrom || null,
        p_date_to: dateTo || null,
      })
      if (result.error) setError(result.error.message)
      else {
        setData(result.data)
        if (updateBatchOptions) setBatchOptions(result.data?.batches || [])
        if (manual) setLastRefreshedAt(new Date())
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Dashboard refresh failed.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setAcademicPeriodId('')
    setBatchId('')
    setBatchOptions([])
    if (!schoolId) { setAcademicPeriods([]); return }
    supabase.from('academic_periods').select('id,academic_year,term_name,starts_on,ends_on,is_current')
      .eq('school_id', schoolId).order('starts_on', { ascending: false })
      .then(({ data: periods, error: periodError }) => {
        if (periodError) setError(periodError.message)
        else setAcademicPeriods(periods || [])
      })
  }, [schoolId])
  useEffect(() => { setBatchId(''); load({ batch: '', updateBatchOptions: true }) }, [schoolId, grade, academicPeriodId, dateFrom, dateTo])
  useEffect(() => { if (batchId) load({ batch: batchId, updateBatchOptions: false }) }, [batchId])

  const summary = data?.summary || {}
  const batches = data?.batches || []
  const dashboardSessions = useMemo(() =>
    [...(data?.sessions || [])].sort((a,b) => new Date(a.planned_starts_at) - new Date(b.planned_starts_at)),
  [data])
  const printFilters = [
    academicPeriodId && `Period: ${academicPeriods.find(p=>p.id===academicPeriodId)?.academic_year || 'Selected period'}`,
    grade && `Class: ${grade}`,
    batchId && `Batch: ${batchOptions.find(b=>b.id===batchId)?.code || 'Selected batch'}`,
    dateFrom && `From: ${formatDate(dateFrom)}`,
    dateTo && `To: ${formatDate(dateTo)}`,
  ].filter(Boolean)
  const clearFilters = () => { setGrade(''); setBatchId(''); setAcademicPeriodId(''); setDateFrom(''); setDateTo('') }

  if (!schoolId) return <Empty title={isGlobalAdmin ? 'No active schools available' : 'No active school membership'}
    detail={isGlobalAdmin ? 'Create the first school from the Schools menu, then return to the dashboard.' : 'Ask an Admin to assign this account to a school.'} />
  if (loading && !data) return <Loading label="Building school progress overview..." />

  return <div className="dashboard-print">
    <div className="print-only print-report-head"><b>Seedlore Schools Portal</b>
      <h1>{data?.school?.name} - progress dashboard</h1>
      <p>{printFilters.length ? `Active filters: ${printFilters.join(' | ')}` : 'Scope: All dashboard data'}</p>
      <small>Generated {new Date().toLocaleString()}</small>
    </div>
    <PageHeader eyebrow="SCHOOL PROGRESS OVERVIEW" title={data?.school?.name || schools.find((s) => s.id === schoolId)?.name || 'Dashboard'}
      description={'Program delivery, participation and learning progress in one operational view.' + (lastRefreshedAt ? ` Last refreshed at ${lastRefreshedAt.toLocaleTimeString()}.` : '')}
      actions={<><Button variant="secondary" icon={Printer} onClick={()=>window.print()}>Download PDF</Button>
        <Button variant="secondary" icon={RefreshCw} onClick={() => load({ manual: true })} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </Button></>} />
    {error && <div className="notice danger"><AlertCircle size={18}/>{error}</div>}
    <FilterBar count={batches.length} onClear={clearFilters}>
      <FilterField label="Academic period"><select value={academicPeriodId} onChange={(event) => setAcademicPeriodId(event.target.value)}><option value="">All periods</option>{academicPeriods.map((period) => <option key={period.id} value={period.id}>{period.academic_year} - {period.term_name}{period.is_current ? ' (current)' : ''}</option>)}</select></FilterField>
      <FilterField label="Grade"><select value={grade} onChange={(event) => setGrade(event.target.value)}><option value="">All grades</option>{[1,2,3,4,5,6,7,8,9,10,11,12].map((item) => <option key={item} value={item}>Class {item}</option>)}</select></FilterField>
      <FilterField label="Batch"><select value={batchId} onChange={(event) => setBatchId(event.target.value)}><option value="">All batches</option>{batchOptions.map((batch) => <option key={batch.id} value={batch.id}>{batch.code}</option>)}</select></FilterField>
      <FilterField label="From"><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)}/></FilterField>
      <FilterField label="To"><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)}/></FilterField>
    </FilterBar>

    <div className="stats-grid">
      <StatCard icon={Layers3} label="Active batches" value={compactNumber(summary.active_batches)} detail={(summary.planned_batches || 0) + ' upcoming'} />
      <StatCard icon={Users} label="Enrolled students" value={compactNumber(summary.enrolled_students)} detail={(summary.total_capacity || 0) + ' total capacity'} tone="violet" />
      <StatCard icon={CalendarCheck2} label="Sessions delivered" value={compactNumber(summary.completed_sessions)} detail={(summary.planned_sessions || 0) + ' planned'} tone="green" />
      <StatCard icon={Clock3} label="Delivery hours" value={summary.delivered_hours || 0} detail={(summary.planned_hours || 0) + ' planned hours'} tone="orange" />
    </div>

    <div className="dashboard-row split-wide">
      <Panel title="Batch overview" subtitle="Live delivery status across participating grades"
        action={<span className="panel-link">{batches.length} batches <ArrowUpRight size={15}/></span>}>
        {batches.length ? <div className="batch-list">{batches.map((batch) =>
          <div className="batch-row" key={batch.id}>
            <div className="batch-identity"><div className="batch-grade">{batch.grades?.join(', ') || batch.grade}</div>
              <div><strong>{batch.code}</strong><span>{batch.course}</span></div></div>
            <Badge>{batch.status}</Badge>
            <div className="batch-metric"><span>Students</span><b>{batch.enrolled}/{batch.capacity}</b></div>
            <div className="batch-progress"><Progress value={batch.session_progress_percent} label="Sessions" /></div>
            <div className="batch-score"><strong>{percent(batch.attendance_percent)}</strong><span>attendance</span></div>
          </div>)}</div> : <Empty title="No batches for these filters"/>}
      </Panel>
      <Panel title="Course progress" subtitle="Learning health across active cohorts">
        <div className="rings">
          <MiniRing value={summary.attendance_percent} label="Attendance" color="#2876e8"/>
          <MiniRing value={summary.project_completion_percent} label="Projects" color="#18a873"/>
          <MiniRing value={summary.planned_sessions ? 100 * summary.completed_sessions / summary.planned_sessions : 0} label="Sessions" color="#7c5ce7"/>
        </div>
        <div className="health-list">
          <div><span><UserCheck size={16}/> Attendance recorded</span><b>{percent(summary.attendance_percent)}</b></div>
          <div><span><BookOpenCheck size={16}/> Projects completed</span><b>{percent(summary.project_completion_percent)}</b></div>
          <div><span><TrendingUp size={16}/> Participating grades</span><b>{summary.participating_grades?.join(', ') || '--'}</b></div>
        </div>
      </Panel>
    </div>

    <div className="dashboard-row split-even">
      <Panel title="Session-wise progress" subtitle={`All ${dashboardSessions.length} planned and completed sessions`}>
        {dashboardSessions.length ? <div className="session-list dashboard-session-list">{dashboardSessions.map((session) =>
          <div key={session.id} className="session-row">
            <div className={'session-index ' + session.status}>{session.session_number}</div>
            <div><strong>{session.topic}</strong><span>{session.batch_code} | {formatDate(session.planned_starts_at, true)}</span></div>
            <Badge>{session.status}</Badge>
          </div>)}</div> : <Empty title="No sessions found"/>}
      </Panel>
      <Panel title="Student progress" subtitle="Batch-level attendance and project completion">
        <div className="student-progress-list">{batches.slice(0,6).map((batch) =>
          <div key={batch.id}>
            <div className="progress-title"><div><strong>{batch.code}</strong><span>{batch.enrolled} students</span></div>
              <b>{percent(batch.project_completion_percent)}</b></div>
            <Progress value={batch.project_completion_percent} tone="green"/>
            <div className="inline-metrics"><span>Attendance {percent(batch.attendance_percent)}</span><span>{batch.completed_sessions}/{batch.planned_sessions} sessions</span></div>
          </div>)}</div>
      </Panel>
    </div>

    <div className="dashboard-row split-wide reverse">
      <Panel title="Project tracker" subtitle="Required project progress by batch">
        {data?.project_tracker?.length ? <div className="project-table">
          <div className="project-table-head"><span>Project</span><span>Not started</span><span>In progress</span><span>Completed</span></div>
          {data.project_tracker.slice(0,8).map((item) => <div className="project-table-row" key={item.batch_id + item.project_id}>
            <div><strong>{item.project}</strong><small>{item.batch_code}</small></div>
            <span>{item.not_started}</span><span className="warning-text">{item.in_progress}</span><span className="success-text">{item.completed}</span>
          </div>)}</div> : <Empty title="No project activity"/>}
      </Panel>
      <Panel title="Alerts & action items" subtitle="Items needing attention">
        {(data?.alerts?.length || data?.trainer_notes?.length) ? <div className="alert-list">
          {(data.alerts || []).map((alert) => <div key={alert.id} className={'alert-card ' + alert.severity}>
            <div className="alert-icon"><AlertCircle size={18}/></div><div><strong>{alert.title}</strong><p>{alert.message}</p><small>{formatDate(alert.created_at)}</small></div>
          </div>)}
          {(data.trainer_notes || []).slice(0,3).map((note) => <div key={note.id} className="alert-card note">
            <div className="alert-icon"><Activity size={18}/></div><div><strong>{note.title}</strong><p>{note.note}</p><small>{formatDate(note.created_at)}</small></div>
          </div>)}
        </div> : <Empty title="All clear" detail="There are no unresolved alerts or dashboard notes."/>}
      </Panel>
    </div>
  </div>
}

