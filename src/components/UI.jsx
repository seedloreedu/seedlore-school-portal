import { AlertTriangle, CheckCircle2, Inbox, LoaderCircle, X } from 'lucide-react'
import { labelize, toneFor } from '../lib/format'

export function Button({ children, variant = 'primary', icon: Icon, className = '', ...props }) {
  return <button className={'button ' + variant + ' ' + className} {...props}>
    {Icon && <Icon size={16} />}{children}
  </button>
}

export function Badge({ children, tone }) {
  return <span className={'badge ' + (tone || toneFor(children))}><span />{labelize(children)}</span>
}

export function Panel({ title, subtitle, action, children, className = '' }) {
  return <section className={'panel ' + className}>
    {(title || action) && <header className="panel-head">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}
    </header>}
    <div className="panel-body">{children}</div>
  </section>
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return <div className="page-header">
    <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>
}

export function Loading({ label = 'Loading portal data...' }) {
  return <div className="state"><LoaderCircle className="spin" size={28}/><strong>{label}</strong></div>
}

export function Empty({ title = 'Nothing here yet', detail = 'Records will appear here when they are added.' }) {
  return <div className="empty"><Inbox size={30}/><strong>{title}</strong><p>{detail}</p></div>
}

export function Notice({ children, tone = 'info' }) {
  const Icon = tone === 'success' ? CheckCircle2 : AlertTriangle
  return <div className={'notice ' + tone}><Icon size={18}/><span>{children}</span></div>
}

export function Progress({ value = 0, tone = 'blue', label }) {
  const safe = Math.max(0, Math.min(100, Number(value || 0)))
  return <div className="progress-wrap">
    {label && <div className="progress-label"><span>{label}</span><b>{safe.toFixed(0)}%</b></div>}
    <div className="progress"><span className={tone} style={{ width: safe + '%' }} /></div>
  </div>
}

export function Modal({ title, subtitle, onClose, children, wide = false }) {
  return <div className="modal-backdrop" onMouseDown={onClose}>
    <div className={'modal ' + (wide ? 'wide' : '')} onMouseDown={(e) => e.stopPropagation()}>
      <header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button className="icon-button" onClick={onClose}><X size={19}/></button>
      </header>
      <div className="modal-content">{children}</div>
    </div>
  </div>
}

export function Field({ label, children, span = false, hint }) {
  return <label className={'field ' + (span ? 'span' : '')}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
}

export function FilterBar({ children, count, onClear }) {
  return <div className="filter-bar"><div className="filter-controls">{children}</div><div className="filter-summary">
    {typeof count === 'number' && <span>{count} result{count === 1 ? '' : 's'}</span>}
    {onClear && <button type="button" className="filter-clear" onClick={onClear}><X size={13}/>Clear filters</button>}
  </div></div>
}

export function FilterField({ label, children, wide = false }) {
  return <label className={'filter-field ' + (wide ? 'wide' : '')}><span>{label}</span>{children}</label>
}

export function DataTable({ columns, rows, emptyTitle, onRow }) {
  if (!rows?.length) return <Empty title={emptyTitle} />
  return <div className="table-scroll"><table><thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={row.id || index} onClick={() => onRow?.(row)} className={onRow ? 'clickable' : ''}>
      {columns.map((c) => <td key={c.key}>{c.render ? c.render(row) : row[c.key]}</td>)}
    </tr>)}</tbody></table></div>
}
