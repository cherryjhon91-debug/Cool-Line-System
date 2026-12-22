import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { HardHat, LogOut, Phone, MapPin, Navigation, Camera, ClipboardList, Receipt, CheckCircle2, ChevronLeft, Plus, Trash2, Clock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Spinner, Empty, Field, useForm, FormError, StatusTimeline, Badge, Img, useData } from '../components/ui';
import { Toasts } from '../components/Layout';
import { api, get, post } from '../lib/api';
import { inr, fmtDate, fmtDateTime, cx } from '../lib/format';

function Shell({ children }) {
  const { user, logout } = useApp();
  return <div className="portal">
    <header className="portal-head"><Link to="/technician" className="brand small"><HardHat size={20} /> <span>Technician Portal</span></Link><div className="row"><span className="muted hide-sm">{user?.name}</span><button className="btn btn-ghost btn-sm" onClick={logout}><LogOut size={15} /> Logout</button></div></header>
    <main className="portal-main">{children}</main><Toasts />
  </div>;
}

function Guard({ children }) {
  const { user } = useApp();
  const nav = useNavigate();
  useEffect(() => { if (user === null) nav('/staff-login?next=/technician', { replace: true }); }, [user]); // eslint-disable-line
  if (user === undefined) return <Spinner />;
  if (!user) return null;
  if (user.role !== 'technician') return <Shell><Empty icon={HardHat} title="Technician access only">You are signed in as {user.role}. <Link to="/">Go home</Link></Empty></Shell>;
  return <Shell>{children}</Shell>;
}

export function TechJobs() {
  const [scope, setScope] = useState('active');
  const { data, loading } = useData(() => get('/technician/jobs', { scope: scope === 'history' ? 'history' : undefined }), [scope]);
  return <Guard><Seo title="My Jobs | Technician Portal" />
    <div className="row-between"><h1 className="page-title">My jobs</h1><div className="seg"><button className={cx(scope === 'active' && 'active')} onClick={() => setScope('active')}>Assigned</button><button className={cx(scope === 'history' && 'active')} onClick={() => setScope('history')}>History</button></div></div>
    {loading ? <Spinner /> : !data.length ? <Empty icon={ClipboardList} title={scope === 'history' ? 'No completed jobs yet' : 'No jobs assigned right now'} /> :
      <div className="job-list">{data.map(j => <Link key={j.id} to={`/technician/jobs/${j.id}`} className="card job-card">
        <div className="row-between"><b>{j.ref}</b><Badge>{j.status_label}</Badge></div>
        <span>{j.appliance_label}{j.brand ? ` · ${j.brand}` : ''}</span>
        <span className="muted"><MapPin size={13} /> {j.pincode} · {j.customer_name}</span>
        <span className="muted"><Clock size={13} /> {j.preferred_date ? fmtDate(j.preferred_date) : 'Any day'}{j.preferred_time ? ` · ${j.preferred_time}` : ''}</span>
      </Link>)}</div>}
  </Guard>;
}

export function TechJob() {
  const { id } = useParams();
  const { toast } = useApp();
  const { data: job, loading, setData, error } = useData(() => get(`/technician/jobs/${id}`), [id]);
  const { data: statuses } = useData(() => get('/technician/statuses'), []);
  const st = useForm({ status: '', note: '' });
  const note = useForm({ kind: 'inspection', note: '' });
  const [items, setItems] = useState([{ description: '', amount: '' }]);
  const est = useForm({ labour: '', notes: '' });
  const done = useForm({ work_summary: '', final_amount: '', payment_collected: false, payment_mode: 'not-collected' });
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  if (loading) return <Guard><Spinner /></Guard>;
  if (error) return <Guard><Empty title="Job not found">{error.message}</Empty></Guard>;
  const terminal = ['completed', 'cancelled'].includes(job.status);
  const ok = (msg, j) => { setData(j); toast(msg, 'success'); };
  const upload = async () => {
    if (!files.length) return;
    setUploading(true);
    try { const fd = new FormData(); [...files].forEach(f => fd.append('photos', f)); ok('Photos uploaded', await api(`/technician/jobs/${id}/photos`, { method: 'POST', body: fd })); setFiles([]); }
    catch (e) { toast(e.message, 'error'); } finally { setUploading(false); }
  };
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${job.address} ${job.pincode}`)}`;
  return <Guard><Seo title={`${job.ref} | Technician Portal`} />
    <Link to="/technician" className="link-arrow back"><ChevronLeft size={16} /> All jobs</Link>
    <div className="row-between"><h1 className="page-title">{job.ref}</h1><Badge>{job.status_label}</Badge></div>
    <div className="tech-grid">
      <div className="stack">
        <div className="card"><h3>Customer & location</h3>
          <p><b>{job.customer_name}</b></p>
          <div className="row"><a className="btn btn-primary btn-sm" href={`tel:${job.customer_phone}`}><Phone size={15} /> Call {job.customer_phone}</a><a className="btn btn-ghost btn-sm" href={maps} target="_blank" rel="noopener noreferrer"><Navigation size={15} /> Directions</a></div>
          <p className="muted"><MapPin size={14} /> {job.address}, {job.pincode}</p>
          <p className="muted"><Clock size={14} /> Preferred: {job.preferred_date ? fmtDate(job.preferred_date) : 'any day'} {job.preferred_time || ''}</p>
        </div>
        <div className="card"><h3>Appliance & problem</h3><p><b>{job.appliance_label}</b> {job.brand} {job.model}</p><p>{job.problem}</p>{job.photo_url && <a href={job.photo_url} target="_blank" rel="noopener noreferrer"><Img src={job.photo_url} alt="Customer's appliance photo" className="job-photo" /></a>}</div>
        {!terminal && <form className="card" onSubmit={e => { e.preventDefault(); st.run(async v => ok('Status updated', await post(`/technician/jobs/${id}/status`, v))).catch(() => {}); }}>
          <h3>Update status</h3>
          <div className="grid-2"><Field label="New status" error={st.errors.status}><select {...st.bind('status')}><option value="">Choose…</option>{statuses?.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}</select></Field>
            <Field label="Note for customer (optional)"><input {...st.bind('note')} maxLength={500} /></Field></div>
          <FormError error={st.errors._form} /><div className="row-end"><button className="btn btn-primary btn-sm" disabled={st.busy || !st.values.status}>Update</button></div>
        </form>}
        <div className="card"><h3><ClipboardList size={16} /> Inspection & work notes</h3>
          {job.notes.map(n => <div key={n.id} className="note"><Badge tone="grey">{n.kind}</Badge> <small className="muted">{n.author} · {fmtDateTime(n.created_at)}</small><p>{n.note}</p></div>)}
          {!terminal && <form onSubmit={e => { e.preventDefault(); note.run(async v => { ok('Note added', await post(`/technician/jobs/${id}/notes`, v)); note.setValues({ kind: v.kind, note: '' }); }).catch(() => {}); }}>
            <div className="grid-note"><select {...note.bind('kind')}><option value="inspection">Inspection</option><option value="work">Work done</option></select><textarea rows={2} {...note.bind('note')} placeholder="What did you find?" /></div>
            <FormError error={note.errors._form || note.errors.note} /><div className="row-end"><button className="btn btn-ghost btn-sm" disabled={note.busy}>Add note</button></div></form>}
        </div>
        <div className="card"><h3><Camera size={16} /> Repair photographs</h3>
          <div className="photo-grid">{job.photos.map(p => <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer"><Img src={p.url} alt={p.caption || 'Repair photo'} /></a>)}</div>
          {!terminal && <div className="row"><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => setFiles(e.target.files)} /><button className="btn btn-ghost btn-sm" onClick={upload} disabled={uploading || !files.length}>{uploading ? 'Uploading…' : 'Upload'}</button></div>}
        </div>
      </div>
      <div className="stack">
        {!terminal && <form className="card" onSubmit={e => { e.preventDefault(); est.run(async v => ok('Estimate shared', await post(`/technician/jobs/${id}/estimate`, { items: items.filter(i => i.description).map(i => ({ ...i, amount: Number(i.amount || 0) })), labour: Number(v.labour || 0), notes: v.notes }))).catch(() => {}); }}>
          <h3><Receipt size={16} /> Repair estimate</h3>
          {items.map((it, k) => <div key={k} className="est-row"><input placeholder="Part / item" value={it.description} onChange={e => setItems(a => a.map((x, j) => j === k ? { ...x, description: e.target.value } : x))} /><input type="number" min="0" placeholder="₹" value={it.amount} onChange={e => setItems(a => a.map((x, j) => j === k ? { ...x, amount: e.target.value } : x))} /><button type="button" className="icon-btn" onClick={() => setItems(a => a.filter((_, j) => j !== k))} aria-label="Remove line"><Trash2 size={14} /></button></div>)}
          <button type="button" className="link" onClick={() => setItems(a => [...a, { description: '', amount: '' }])}><Plus size={14} /> Add part</button>
          <div className="grid-2"><Field label="Labour (₹)" error={est.errors.labour}><input type="number" min="0" {...est.bind('labour')} /></Field><Field label="Notes"><input {...est.bind('notes')} /></Field></div>
          <div className="price-line total"><span>Estimate total</span><b>{inr(items.reduce((s, i) => s + Number(i.amount || 0), 0) + Number(est.values.labour || 0))}</b></div>
          <FormError error={est.errors._form} /><div className="row-end"><button className="btn btn-primary btn-sm" disabled={est.busy}>Share estimate</button></div>
        </form>}
        {job.estimates.map(e => <div key={e.id} className="card estimate"><div className="row-between"><h4>Estimate · {fmtDate(e.created_at)}</h4><Badge tone={e.status === 'approved' ? 'green' : 'grey'}>{e.status}</Badge></div>{e.items.map((i, k) => <div key={k} className="price-line"><span>{i.description}</span><b>{inr(i.amount)}</b></div>)}<div className="price-line"><span>Labour</span><b>{inr(e.labour)}</b></div><div className="price-line total"><span>Total</span><b>{inr(e.total)}</b></div></div>)}
        {!terminal && <form className="card" onSubmit={e => { e.preventDefault(); done.run(async v => ok('Job completed', await post(`/technician/jobs/${id}/complete`, { ...v, final_amount: Number(v.final_amount || 0), payment_mode: v.payment_collected ? v.payment_mode : 'not-collected' }))).catch(() => {}); }}>
          <h3><CheckCircle2 size={16} /> Record completed work</h3>
          <Field label="Work summary" error={done.errors.work_summary}><textarea rows={3} {...done.bind('work_summary')} /></Field>
          <Field label="Final amount (₹)" error={done.errors.final_amount}><input type="number" min="0" {...done.bind('final_amount')} /></Field>
          <label className="check"><input type="checkbox" {...done.bind('payment_collected', { type: 'checkbox' })} /><span>Payment collected from customer</span></label>
          {done.values.payment_collected && <Field label="Collected via"><select {...done.bind('payment_mode')}><option value="not-collected">Choose…</option><option value="cash">Cash</option><option value="upi-manual">UPI (to company account)</option></select></Field>}
          <FormError error={done.errors._form} /><div className="row-end"><button className="btn btn-primary" disabled={done.busy}>Mark as completed</button></div>
        </form>}
        {terminal && job.final_amount != null && <div className="card"><h3>Completed</h3><p>Final amount {inr(job.final_amount)} · payment {job.payment_status}</p></div>}
        <div className="card"><h3>Timeline</h3><StatusTimeline steps={job.history.map(h => ({ code: h.status, label: h.label })).filter((s, i, a) => a.findIndex(x => x.code === s.code) === i)} current={job.status} history={job.history} /></div>
      </div>
    </div>
  </Guard>;
}
