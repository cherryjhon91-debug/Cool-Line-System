import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Search, Printer, ChevronLeft, UserCheck, Phone, Plus, Pencil, Undo2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Field, useForm, FormError, Modal, Spinner, Empty, useData, Badge, DemoBadge, StatusTimeline, Img } from '../components/ui';
import { get, post, put, patch } from '../lib/api';
import { inr, fmtDate, fmtDateTime, APPLIANCES, cx } from '../lib/format';
import { ORDER_STEPS } from '../pages/Commerce';
import { Control, coerce, yes } from './kit';

const payTone = s => (s === 'paid' ? 'green' : s === 'failed' ? 'red' : 'grey');

// ---- Orders -------------------------------------------------------------------
export function Orders() {
  const { id } = useParams();
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const { data, loading } = useData(() => get('/admin/orders', { status }), [status]);
  if (id) return <OrderDetail id={id} />;
  return <div className="stack">
    <div className="row"><select value={status} onChange={e => setStatus(e.target.value)}><option value="">All orders</option>{ORDER_STEPS.map(s => <option key={s.code}>{s.code}</option>)}</select></div>
    {loading ? <Spinner /> : !data.length ? <Empty title="No orders yet" /> : <div className="card table-wrap"><table className="table hover">
      <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
      <tbody>{data.map(o => <tr key={o.id} onClick={() => nav(`/admin/orders/${o.id}`)}><td><b>{o.ref}</b> {o.is_demo ? <DemoBadge text="DEMO" /> : null}</td><td>{fmtDate(o.created_at)}</td><td>{o.customer_name}<br /><small className="muted">{o.customer_phone}</small></td><td>{inr(o.total)}</td><td><Badge tone={payTone(o.payment_status)}>{o.payment_method} · {o.payment_status}</Badge></td><td><Badge>{o.status}</Badge></td></tr>)}</tbody></table></div>}
  </div>;
}

function OrderDetail({ id }) {
  const { toast } = useApp();
  const { data: o, loading, reload } = useData(() => get(`/admin/orders/${id}`), [id]);
  const f = useForm({ status: '', note: '', cod_collected: false });
  if (loading) return <Spinner />;
  const a = o.shipping_address;
  return <div className="stack">
    <Link to="/admin/orders" className="link-arrow back"><ChevronLeft size={16} /> Orders</Link>
    <div className="row-between"><h2>{o.ref} {o.is_demo ? <DemoBadge text="DEMO ORDER" /> : null}</h2><a className="btn btn-ghost btn-sm" href={`/api/admin/orders/${o.id}/invoice`} target="_blank" rel="noopener noreferrer"><Printer size={14} /> Invoice</a></div>
    <div className="admin-two">
      <div className="stack">
        <div className="card">{o.items.map(i => <div key={i.product_id} className="review-line"><Img src={i.image} alt="" /><span>{i.name} × {i.qty}</span><b>{inr(i.price * i.qty)}</b></div>)}
          <div className="price-line"><span>Subtotal</span><b>{inr(o.subtotal)}</b></div>{o.discount > 0 && <div className="price-line"><span>Discount ({o.coupon_code})</span><b>−{inr(o.discount)}</b></div>}<div className="price-line"><span>Delivery</span><b>{inr(o.delivery_fee)}</b></div><div className="price-line total"><span>Total</span><b>{inr(o.total)}</b></div></div>
        <div className="card"><h3>Customer</h3><p><b>{o.customer_name}</b> · <a href={`tel:${o.customer_phone}`}>{o.customer_phone}</a> · {o.customer_email}</p><p className="muted">Ship to: {a.name}, {a.phone}<br />{a.line1} {a.line2} {a.landmark && `(near ${a.landmark})`}<br />{a.area} {a.city} {a.pincode}</p>{a.lat && <a href={`https://www.google.com/maps?q=${a.lat},${a.lng}`} target="_blank" rel="noopener noreferrer">Open location in Maps</a>}{o.notes && <p>Notes: {o.notes}</p>}</div>
        <div className="card"><h3>Payments</h3>{o.payments.length ? o.payments.map((p, i) => <div key={i} className="price-line"><span>{p.provider} {p.provider_payment_id || ''} <small className="muted">{fmtDateTime(p.created_at)}</small>{p.failure_reason && <small className="muted"> — {p.failure_reason}</small>}</span><Badge tone={payTone(p.status)}>{p.status} {inr(p.amount)}</Badge></div>) : <p className="muted">No payment records yet{o.payment_method === 'cod' ? ' (cash on delivery)' : ''}.</p>}</div>
      </div>
      <div className="stack">
        {o.status !== 'Cancelled' && <form className="card" onSubmit={e => { e.preventDefault(); f.run(async v => { await post(`/admin/orders/${o.id}/status`, v); toast('Order updated', 'success'); f.setValues({ status: '', note: '', cod_collected: false }); reload(); }).catch(() => {}); }}>
          <h3>Update order</h3>
          <Field label="Status"><select {...f.bind('status')}><option value="">Choose…</option>{o.statuses.map(s => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Note (sent to customer)"><input {...f.bind('note')} maxLength={300} /></Field>
          {f.values.status === 'Delivered' && o.payment_method === 'cod' && o.payment_status !== 'paid' && <label className="check"><input type="checkbox" {...f.bind('cod_collected', { type: 'checkbox' })} /><span>Cash/UPI of {inr(o.total)} collected on delivery</span></label>}
          {f.values.status === 'Cancelled' && <p className="fine">Cancelling returns stock to inventory{o.payment_status === 'paid' ? ' and marks the payment as refund pending' : ''}.</p>}
          <FormError error={f.errors._form} /><div className="row-end"><button className="btn btn-primary btn-sm" disabled={!f.values.status || f.busy}>Update</button></div>
        </form>}
        <div className="card"><h3>Timeline</h3><StatusTimeline steps={ORDER_STEPS} current={o.status} history={o.history} /></div>
      </div>
    </div>
  </div>;
}

// ---- Bookings -----------------------------------------------------------------
export function Bookings() {
  const { id } = useParams();
  const nav = useNavigate();
  const [q, setQ] = useState({ status: '', type: '', search: '' });
  const { data, loading } = useData(() => get('/admin/bookings', q), [q.status, q.type, q.search]);
  const { data: statuses } = useData(() => get('/booking-statuses'), []);
  if (id) return <BookingDetail id={id} statuses={statuses || []} />;
  const label = c => statuses?.find(s => s.code === c)?.label || c;
  return <div className="stack">
    <div className="row">
      <div className="search-box sm"><Search size={15} /><input placeholder="Ref, name or phone" onKeyDown={e => e.key === 'Enter' && setQ(s => ({ ...s, search: e.target.value }))} /></div>
      <select value={q.status} onChange={e => setQ(s => ({ ...s, status: e.target.value }))}><option value="">All statuses</option>{statuses?.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}</select>
      <select value={q.type} onChange={e => setQ(s => ({ ...s, type: e.target.value }))}><option value="">All appliances</option>{Object.entries(APPLIANCES).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</select>
    </div>
    {loading ? <Spinner /> : !data.length ? <Empty title="No bookings found" /> : <div className="card table-wrap"><table className="table hover">
      <thead><tr><th>Ref</th><th>Received</th><th>Customer</th><th>Appliance</th><th>PIN</th><th>Preferred</th><th>Technician</th><th>Status</th></tr></thead>
      <tbody>{data.map(b => <tr key={b.id} onClick={() => nav(`/admin/bookings/${b.id}`)}><td><b>{b.ref}</b></td><td>{fmtDateTime(b.created_at)}</td><td>{b.name}<br /><small className="muted">{b.phone}</small></td><td>{APPLIANCES[b.appliance_type]?.label}</td><td>{b.pincode}</td><td>{b.preferred_date ? fmtDate(b.preferred_date) : '—'}</td><td>{b.technician_name || <span className="muted">Unassigned</span>}</td><td><Badge tone={b.status === 'new' ? 'blue' : b.status === 'completed' ? 'green' : 'grey'}>{label(b.status)}</Badge></td></tr>)}</tbody></table></div>}
  </div>;
}

function BookingDetail({ id, statuses }) {
  const { toast } = useApp();
  const { data: b, loading, reload } = useData(() => get(`/admin/bookings/${id}`), [id]);
  const { data: techs } = useData(() => get('/admin/technicians'), []);
  const [tech, setTech] = useState('');
  const st = useForm({ status: '', note: '', final_amount: '', payment_status: '', payment_mode: '' });
  const note = useForm({ note: '' });
  if (loading) return <Spinner />;
  const assign = async () => { try { await post(`/admin/bookings/${b.id}/assign`, { technician_id: Number(tech) }); toast('Technician assigned', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } };
  const estStatus = async (eid, status) => { await post(`/admin/estimates/${eid}/status`, { status }); toast(`Estimate ${status}`); reload(); };
  return <div className="stack">
    <Link to="/admin/bookings" className="link-arrow back"><ChevronLeft size={16} /> Bookings</Link>
    <div className="row-between"><h2>{b.ref}</h2><Badge>{b.status_label}</Badge></div>
    <div className="admin-two">
      <div className="stack">
        <div className="card"><h3>Request</h3>
          <p><b>{b.name}</b> · <a href={`tel:${b.phone}`}><Phone size={13} /> {b.phone}</a>{b.email && ` · ${b.email}`}</p>
          <p>{b.appliance_label} {b.brand} {b.model}</p><p className="prose">{b.problem}</p>
          <p className="muted">{b.address}, {b.pincode}<br />Preferred: {b.preferred_date ? fmtDate(b.preferred_date) : 'any day'} {b.preferred_time || ''}</p>
          {b.photo_url && <a href={b.photo_url} target="_blank" rel="noopener noreferrer"><Img src={b.photo_url} alt="Customer photo" className="job-photo" /></a>}
        </div>
        <div className="card"><h3>Notes</h3>{b.notes.map(n => <div key={n.id} className="note"><Badge tone="grey">{n.kind}</Badge> <small className="muted">{n.author} · {fmtDateTime(n.created_at)}</small><p>{n.note}</p></div>)}
          <form onSubmit={e => { e.preventDefault(); note.run(async v => { await post(`/admin/bookings/${b.id}/notes`, { ...v, kind: 'internal' }); note.setValues({ note: '' }); reload(); }).catch(() => {}); }} className="row"><input {...note.bind('note')} placeholder="Internal note (not shown to customer or technician)" /><button className="btn btn-ghost btn-sm">Add</button></form></div>
        {b.photos.length > 0 && <div className="card"><h3>Repair photos</h3><div className="photo-grid">{b.photos.map(p => <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer"><Img src={p.url} alt="Repair" /></a>)}</div></div>}
        {b.estimates.map(e => <div key={e.id} className="card estimate"><div className="row-between"><h4>Estimate · {fmtDate(e.created_at)}</h4><Badge tone={e.status === 'approved' ? 'green' : e.status === 'rejected' ? 'red' : 'grey'}>{e.status}</Badge></div>
          {e.items.map((i, k) => <div key={k} className="price-line"><span>{i.description}</span><b>{inr(i.amount)}</b></div>)}<div className="price-line"><span>Labour</span><b>{inr(e.labour)}</b></div><div className="price-line total"><span>Total</span><b>{inr(e.total)}</b></div>
          {e.status === 'shared' && <div className="row-end"><button className="btn btn-ghost btn-sm" onClick={() => estStatus(e.id, 'rejected')}>Customer rejected</button><button className="btn btn-primary btn-sm" onClick={() => estStatus(e.id, 'approved')}>Customer approved</button></div>}</div>)}
      </div>
      <div className="stack">
        <div className="card"><h3><UserCheck size={16} /> Technician</h3>
          <p>{b.technician ? <>Assigned: <b>{b.technician.name}</b> ({b.technician.phone})</> : 'Not assigned'}</p>
          <div className="row"><select value={tech} onChange={e => setTech(e.target.value)}><option value="">Choose technician…</option>{techs?.filter(t => t.is_active).map(t => <option key={t.id} value={t.id}>{t.name} · {t.open_jobs} open{!t.is_available ? ' (unavailable)' : ''}{t.skills.includes(b.appliance_type) ? '' : ' · no skill match'}</option>)}</select><button className="btn btn-primary btn-sm" disabled={!tech} onClick={assign}>{b.technician ? 'Reassign' : 'Assign'}</button></div>
          {b.assignments.length > 1 && <small className="muted">History: {b.assignments.map(a => `${a.technician_name} (${fmtDate(a.assigned_at)})`).join(', ')}</small>}
        </div>
        <form className="card" onSubmit={e => { e.preventDefault(); st.run(async v => { await post(`/admin/bookings/${b.id}/status`, { ...v, final_amount: v.final_amount === '' ? null : Number(v.final_amount), payment_status: v.payment_status || undefined, payment_mode: v.payment_mode || null }); toast('Booking updated', 'success'); st.setValues({ status: '', note: '', final_amount: '', payment_status: '', payment_mode: '' }); reload(); }).catch(() => {}); }}>
          <h3>Update status & payment</h3>
          <Field label="Status"><select {...st.bind('status')}><option value="">Choose…</option>{statuses.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}</select></Field>
          <Field label="Note to customer"><input {...st.bind('note')} /></Field>
          <div className="grid-2"><Field label="Final amount (₹)"><input type="number" min="0" {...st.bind('final_amount')} placeholder={b.final_amount ?? ''} /></Field>
            <Field label="Payment"><select {...st.bind('payment_status')}><option value="">No change ({b.payment_status})</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="waived">Waived</option></select></Field></div>
          {st.values.payment_status === 'paid' && <Field label="Payment mode"><select {...st.bind('payment_mode')}><option value="cash">Cash</option><option value="upi-manual">UPI</option><option value="card">Card (POS)</option></select></Field>}
          <FormError error={st.errors._form} /><div className="row-end"><button className="btn btn-primary btn-sm" disabled={!st.values.status || st.busy}>Save</button></div>
        </form>
        <div className="card"><h3>Timeline</h3><StatusTimeline steps={b.statuses} current={b.status} history={b.history} /></div>
      </div>
    </div>
  </div>;
}

// ---- Payments -----------------------------------------------------------------
export function Payments() {
  const { toast } = useApp();
  const { data, loading, reload } = useData(() => get('/admin/payments'), []);
  const refund = async p => { if (!confirm(`Refund ${inr(p.amount)}?`)) return; try { await post(`/admin/payments/${p.id}/refund`, {}); toast('Refund recorded', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } };
  if (loading) return <Spinner />;
  if (!data.length) return <Empty title="No payments recorded yet" />;
  return <div className="card table-wrap"><table className="table"><thead><tr><th>Date</th><th>For</th><th>Provider</th><th>Reference</th><th>Amount</th><th>Status</th><th /></tr></thead>
    <tbody>{data.map(p => <tr key={p.id}><td>{fmtDateTime(p.created_at)}</td><td>{p.order_ref ? <Link to={`/admin/orders/${p.order_id}`}>{p.order_ref}</Link> : <Link to={`/admin/bookings/${p.booking_id}`}>{p.booking_ref}</Link>} {p.is_demo ? <DemoBadge text="DEMO" /> : null}</td><td>{p.provider}</td><td><small>{p.provider_payment_id || p.provider_order_id || '—'}</small></td><td>{inr(p.amount)}</td>
      <td><Badge tone={payTone(p.status)}>{p.status}</Badge>{p.failure_reason && <small className="muted"> {p.failure_reason}</small>}</td><td>{p.status === 'paid' && <button className="btn btn-ghost btn-xs" onClick={() => refund(p)}><Undo2 size={13} /> Refund</button>}</td></tr>)}</tbody></table></div>;
}

// ---- Customers ----------------------------------------------------------------
export function Customers() {
  const { toast } = useApp();
  const [search, setSearch] = useState('');
  const { data, loading, reload } = useData(() => get('/admin/customers', { search }), [search]);
  const [view, setView] = useState(null);
  const toggle = async c => { await patch(`/admin/customers/${c.id}`, { is_active: !c.is_active }); toast(c.is_active ? 'Account disabled' : 'Account enabled'); reload(); };
  return <div className="stack">
    <div className="search-box sm"><Search size={15} /><input placeholder="Name, email or phone" onKeyDown={e => e.key === 'Enter' && setSearch(e.target.value)} /></div>
    {loading ? <Spinner /> : !data.length ? <Empty title="No customers yet" /> : <div className="card table-wrap"><table className="table hover"><thead><tr><th>Name</th><th>Contact</th><th>Joined</th><th>Orders</th><th>Bookings</th><th>Active</th><th /></tr></thead>
      <tbody>{data.map(c => <tr key={c.id} onClick={async () => setView(await get(`/admin/customers/${c.id}`))}><td><b>{c.name}</b></td><td>{c.email}<br /><small className="muted">{c.phone}</small></td><td>{fmtDate(c.created_at)}</td><td>{c.orders}</td><td>{c.bookings}</td><td>{yes(c.is_active)}</td>
        <td><button className="btn btn-ghost btn-xs" onClick={e => { e.stopPropagation(); toggle(c); }}>{c.is_active ? 'Disable' : 'Enable'}</button></td></tr>)}</tbody></table></div>}
    <Modal open={!!view} onClose={() => setView(null)} title={view?.name || ''} wide>{view && <div className="stack">
      <p>{view.email} · {view.phone} · joined {fmtDate(view.created_at)}</p>
      <h4>Addresses</h4>{view.addresses.map(a => <p key={a.id} className="muted">{a.label}: {a.line1}, {a.area} {a.city} {a.pincode}</p>)}
      <h4>Orders</h4>{view.orders.map(o => <div key={o.id} className="price-line"><Link to={`/admin/orders/${o.id}`}>{o.ref}</Link><span>{o.status} · {inr(o.total)}</span></div>)}
      <h4>Bookings</h4>{view.bookings.map(b => <div key={b.id} className="price-line"><Link to={`/admin/bookings/${b.id}`}>{b.ref}</Link><span>{APPLIANCES[b.appliance_type]?.label} · {b.status}</span></div>)}
    </div>}</Modal>
  </div>;
}

// ---- Technicians & staff users ------------------------------------------------
const USER_FIELDS = [{ name: 'name', label: 'Full name' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Mobile' }, { name: 'password', label: 'Password', type: 'password', hint: 'Leave blank to keep current' }, { name: 'is_active', label: 'Active', type: 'checkbox' }];

export function Technicians() {
  const { toast, user } = useApp();
  const { data, loading, reload } = useData(() => get('/admin/technicians'), []);
  const [edit, setEdit] = useState(null);
  const f = useForm({});
  const canEdit = user.permissions.includes('*') || user.permissions.includes('users');
  const open = t => { setEdit(t || {}); f.setErrors({}); f.setValues(t ? { ...t, password: '', is_active: !!t.is_active, is_available: !!t.is_available, experience_years: t.experience_years ?? '' } : { name: '', email: '', phone: '', password: '', is_active: true, is_available: true, skills: ['washing-machine', 'refrigerator', 'air-conditioner'], experience_years: '' }); };
  const save = e => { e.preventDefault(); f.run(async v => { const body = { ...coerce(v, [...USER_FIELDS, { name: 'is_available', type: 'checkbox' }, { name: 'experience_years', type: 'number', optional: true }]), skills: v.skills }; if (edit.id) await put(`/admin/technicians/${edit.id}`, body); else await post('/admin/technicians', body); toast('Technician saved', 'success'); setEdit(null); reload(); }).catch(() => {}); };
  return <div className="stack">
    {canEdit && <div className="row-end"><button className="btn btn-primary btn-sm" onClick={() => open(null)}><Plus size={15} /> Add technician</button></div>}
    {loading ? <Spinner /> : !data.length ? <Empty title="No technicians yet" /> : <div className="card table-wrap"><table className="table"><thead><tr><th>Name</th><th>Contact</th><th>Skills</th><th>Open jobs</th><th>Completed</th><th>Available</th><th>Active</th><th /></tr></thead>
      <tbody>{data.map(t => <tr key={t.id}><td><b>{t.name}</b>{t.experience_years != null && <><br /><small className="muted">{t.experience_years} yrs exp.</small></>}</td><td>{t.email}<br /><small className="muted">{t.phone}</small></td><td>{t.skills.map(s => APPLIANCES[s]?.label).join(', ')}</td><td>{t.open_jobs}</td><td>{t.completed_jobs}</td><td>{yes(t.is_available)}</td><td>{yes(t.is_active)}</td><td>{canEdit && <button className="icon-btn" onClick={() => open(t)} aria-label="Edit"><Pencil size={14} /></button>}</td></tr>)}</tbody></table></div>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit technician' : 'New technician'}>
      <form onSubmit={save} className="stack"><div className="grid-2">{USER_FIELDS.map(fd => <Control key={fd.name} f={f} field={edit?.id ? fd : { ...fd, hint: fd.name === 'password' ? 'Initial password (8+ chars)' : fd.hint }} />)}
        <Control f={f} field={{ name: 'experience_years', label: 'Experience (years)', type: 'number' }} /><Control f={f} field={{ name: 'is_available', label: 'Available for new jobs', type: 'checkbox' }} /></div>
        <fieldset className="chip-row"><legend>Skills</legend>{Object.entries(APPLIANCES).map(([k, a]) => <label key={k} className="check"><input type="checkbox" checked={f.values.skills?.includes(k) || false} onChange={e => f.setValues(v => ({ ...v, skills: e.target.checked ? [...(v.skills || []), k] : v.skills.filter(x => x !== k) }))} /><span>{a.label}</span></label>)}</fieldset>
        <FormError error={f.errors._form} /><div className="row-end"><button className="btn btn-primary" disabled={f.busy}>Save</button></div></form>
    </Modal>
  </div>;
}

export function Users() {
  const { toast, user } = useApp();
  const { data, loading, reload } = useData(() => get('/admin/users'), []);
  const { data: roles, reload: reloadRoles } = useData(() => get('/admin/roles'), []);
  const [edit, setEdit] = useState(null);
  const f = useForm({});
  const open = u => { setEdit(u || {}); f.setErrors({}); f.setValues(u ? { ...u, password: '', is_active: !!u.is_active } : { name: '', email: '', phone: '', password: '', role: 'staff', is_active: true }); };
  const save = e => { e.preventDefault(); f.run(async v => { const body = { ...coerce(v, USER_FIELDS), role: v.role }; if (edit.id) await put(`/admin/users/${edit.id}`, body); else await post('/admin/users', body); toast('User saved', 'success'); setEdit(null); reload(); }).catch(() => {}); };
  const staff = roles?.roles.find(r => r.name === 'staff');
  const togglePerm = async p => { const next = staff.permissions.includes(p) ? staff.permissions.filter(x => x !== p) : [...staff.permissions, p]; try { await put('/admin/roles/staff', { permissions: next }); reloadRoles(); } catch (e) { toast(e.message, 'error'); } };
  return <div className="stack">
    <div className="row-end"><button className="btn btn-primary btn-sm" onClick={() => open(null)}><Plus size={15} /> Add staff account</button></div>
    {loading ? <Spinner /> : <div className="card table-wrap"><table className="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last login</th><th>Active</th><th /></tr></thead>
      <tbody>{data.map(u => <tr key={u.id}><td><b>{u.name}</b>{u.id === user.id && <Badge>YOU</Badge>}</td><td>{u.email}</td><td><Badge tone={u.role === 'admin' ? 'blue' : 'grey'}>{u.role}</Badge></td><td>{u.last_login_at ? fmtDateTime(u.last_login_at) : '—'}</td><td>{yes(u.is_active)}</td><td><button className="icon-btn" onClick={() => open(u)} aria-label="Edit"><Pencil size={14} /></button></td></tr>)}</tbody></table></div>}
    {staff && <div className="card"><h3>Staff role permissions</h3><p className="muted">Admin has full access. Technicians only use the technician portal and never see financial data. User management, settings and audit logs are admin-only.</p>
      <div className="perm-grid">{roles.permissions.filter(p => !['users', 'settings', 'audit'].includes(p)).map(p => <label key={p} className="check"><input type="checkbox" checked={staff.permissions.includes(p)} onChange={() => togglePerm(p)} /><span>{p.replace('_', ' ')}</span></label>)}</div></div>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit staff account' : 'New staff account'}>
      <form onSubmit={save} className="stack"><div className="grid-2">{USER_FIELDS.map(fd => <Control key={fd.name} f={f} field={fd} />)}<Control f={f} field={{ name: 'role', label: 'Role', type: 'select', options: [['staff', 'Staff'], ['admin', 'Admin']] }} /></div>
        <FormError error={f.errors._form} /><div className="row-end"><button className="btn btn-primary" disabled={f.busy}>Save</button></div></form>
    </Modal>
  </div>;
}
