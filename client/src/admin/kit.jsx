import React, { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Field, useForm, FormError, Modal, Spinner, Empty, useData, Badge } from '../components/ui';
import { get, post, put, del } from '../lib/api';
import { inr } from '../lib/format';

/** Render one form control from a field config. */
export function Control({ f, field }) {
  const { name, type = 'text', options, placeholder } = field;
  if (type === 'checkbox') return <label className="check"><input type="checkbox" {...f.bind(name, { type: 'checkbox' })} /><span>{field.label}</span></label>;
  const ctl = type === 'select' ? <select {...f.bind(name)}>{options.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>)}</select>
    : type === 'textarea' ? <textarea rows={field.rows || 3} {...f.bind(name)} placeholder={placeholder} />
      : <input type={type} {...f.bind(name)} placeholder={placeholder} step={field.step} />;
  return <Field label={field.label} error={f.errors[name]} hint={field.hint} className={field.wide ? 'span-2' : undefined}>{ctl}</Field>;
}

/** Normalise form values: numeric strings -> numbers, '' -> null for optional numbers. */
export function coerce(values, fields) {
  const out = { ...values };
  for (const fd of fields) {
    if (fd.type === 'number') out[fd.name] = out[fd.name] === '' || out[fd.name] == null ? (fd.optional ? null : 0) : Number(out[fd.name]);
    if (fd.type === 'checkbox') out[fd.name] = !!out[fd.name];
  }
  return out;
}

/** Generic CRUD table for configuration entities. */
export function Crud({ title, endpoint, columns, fields, keyField = 'id', defaults = {}, intro }) {
  const { toast } = useApp();
  const { data, loading, reload } = useData(() => get(endpoint), [endpoint]);
  const [editing, setEditing] = useState(null);
  const f = useForm({});
  const open = row => { setEditing(row || {}); f.setErrors({}); f.setValues(row ? Object.fromEntries(fields.map(fd => [fd.name, fd.type === 'checkbox' ? !!row[fd.name] : row[fd.name] ?? ''])) : { ...Object.fromEntries(fields.map(fd => [fd.name, fd.type === 'checkbox' ? true : ''])), ...defaults }); };
  const save = e => {
    e.preventDefault();
    f.run(async v => { const body = coerce(v, fields); if (editing[keyField] != null) await put(`${endpoint}/${encodeURIComponent(editing[keyField])}`, body); else await post(endpoint, body); toast('Saved', 'success'); setEditing(null); reload(); }).catch(() => {});
  };
  const remove = async row => { if (!confirm('Delete this record?')) return; try { await del(`${endpoint}/${encodeURIComponent(row[keyField])}`); toast('Deleted'); reload(); } catch (e) { toast(e.message, 'error'); } };
  return <div className="stack">
    <div className="row-between"><div>{intro && <p className="muted">{intro}</p>}</div><button className="btn btn-primary btn-sm" onClick={() => open(null)}><Plus size={15} /> Add</button></div>
    {loading ? <Spinner /> : !data?.length ? <Empty title={`No ${title.toLowerCase()} yet`} /> :
      <div className="card table-wrap"><table className="table"><thead><tr>{columns.map(c => <th key={c[0]}>{c[1]}</th>)}<th /></tr></thead>
        <tbody>{data.map(r => <tr key={r[keyField]}>{columns.map(([k, , fmt]) => <td key={k}>{fmt ? fmt(r[k], r) : String(r[k] ?? '—')}</td>)}
          <td className="actions"><button className="icon-btn" onClick={() => open(r)} aria-label="Edit"><Pencil size={14} /></button><button className="icon-btn" onClick={() => remove(r)} aria-label="Delete"><Trash2 size={14} /></button></td></tr>)}</tbody></table></div>}
    <Modal open={!!editing} onClose={() => setEditing(null)} title={`${editing?.[keyField] != null ? 'Edit' : 'Add'} ${title.replace(/s$/, '').toLowerCase()}`}>
      <form onSubmit={save} className="stack"><div className="grid-2">{fields.map(fd => <Control key={fd.name} f={f} field={fd} />)}</div>
        <FormError error={f.errors._form} /><div className="row-end"><button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={f.busy}>Save</button></div></form>
    </Modal>
  </div>;
}

export const yes = v => v ? <Badge tone="green">Yes</Badge> : <Badge tone="grey">No</Badge>;
export const money = v => v == null ? <span className="muted">—</span> : inr(v);

/**
 * Single-series bar chart (one hue, no legend). Each bar has a hover tooltip;
 * the caller renders the matching data table alongside.
 */
export function BarChart({ data, x, y, format = v => v, label }) {
  const max = Math.max(1, ...data.map(d => d[y] || 0));
  if (!data.length) return <p className="muted">No data for this period.</p>;
  return <figure className="bars" aria-label={label}>
    <div className="bars-plot">
      {[1, 0.5].map(g => <div key={g} className="bars-grid" style={{ bottom: `${g * 100}%` }}><span>{format(Math.round(max * g))}</span></div>)}
      {data.map(d => <div key={d[x]} className="bar-col" tabIndex={0}>
        <div className="bar" style={{ height: `${((d[y] || 0) / max) * 100}%` }} />
        <div className="bar-tip" role="tooltip"><b>{d[x]}</b><span>{label}: {format(d[y] || 0)}</span></div>
        <span className="bar-x">{d[x]}</span>
      </div>)}
    </div>
  </figure>;
}
