import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { User, MapPin, Package, Wrench, Heart, CreditCard, LifeBuoy, Bell, LogOut, Plus, Pencil, Trash2, KeyRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Spinner, Empty, Field, useForm, FormError, useData, Badge, CardTables } from '../components/ui';
import { ProductCard } from '../components/Product';
import { AddressForm, OrderView } from './Commerce';
import { BookingSummary } from './Booking';
import { get, put, post, del } from '../lib/api';
import { inr, fmtDate, fmtDateTime, cx } from '../lib/format';

const TABS = [['profile', 'Profile', User], ['addresses', 'Saved Addresses', MapPin], ['orders', 'My Orders', Package], ['bookings', 'My Service Bookings', Wrench], ['wishlist', 'Wishlist', Heart], ['payments', 'Payment History', CreditCard], ['support', 'Support Requests', LifeBuoy], ['notifications', 'Notifications', Bell]];

function Profile() {
  const { toast, setUser, user } = useApp();
  const { data, loading } = useData(() => get('/account/profile'), []);
  const f = useForm({});
  const pw = useForm({ current: '', next: '' });
  useEffect(() => { if (data) f.setValues({ name: data.name, alt_phone: data.alt_phone || '', marketing_opt_in: !!data.marketing_opt_in }); }, [data]); // eslint-disable-line
  if (loading) return <Spinner />;
  return <div className="stack">
    <form className="card" onSubmit={e => { e.preventDefault(); f.run(async v => { await put('/account/profile', v); setUser({ ...user, name: v.name }); toast('Profile saved', 'success'); }).catch(() => {}); }}>
      <h3>Profile</h3>
      <div className="grid-2">
        <Field label="Full name" error={f.errors.name}><input {...f.bind('name')} /></Field>
        <Field label="Alternate phone" error={f.errors.alt_phone}><input {...f.bind('alt_phone')} inputMode="numeric" maxLength={10} /></Field>
        <Field label="Email" hint="Contact support to change"><input value={data.email || ''} disabled /></Field>
        <Field label="Mobile" hint="Contact support to change"><input value={data.phone || ''} disabled /></Field>
      </div>
      <label className="check"><input type="checkbox" {...f.bind('marketing_opt_in', { type: 'checkbox' })} /><span>Send me offers on pre-owned appliances</span></label>
      <FormError error={f.errors._form} />
      <div className="row-end"><button className="btn btn-primary" disabled={f.busy}>Save changes</button></div>
    </form>
    <form className="card" onSubmit={e => { e.preventDefault(); pw.run(async v => { await post('/auth/change-password', v); pw.setValues({ current: '', next: '' }); toast('Password changed', 'success'); }).catch(() => {}); }}>
      <h3><KeyRound size={16} /> Change password</h3>
      <div className="grid-2">
        <Field label="Current password" error={pw.errors.current}><input type="password" {...pw.bind('current')} autoComplete="current-password" /></Field>
        <Field label="New password" error={pw.errors.next} hint="8+ characters, a letter and a number"><input type="password" {...pw.bind('next')} autoComplete="new-password" /></Field>
      </div>
      <FormError error={pw.errors._form} />
      <div className="row-end"><button className="btn btn-ghost" disabled={pw.busy}>Update password</button></div>
    </form>
  </div>;
}

function Addresses() {
  const { data, loading, setData } = useData(() => get('/account/addresses'), []);
  const [editing, setEditing] = useState(null);
  if (loading) return <Spinner />;
  return <div className="stack">
    {editing ? <div className="card"><h3>{editing.id ? 'Edit address' : 'New address'}</h3><AddressForm initial={editing.id ? { ...editing, is_default: !!editing.is_default } : null} onSaved={l => { setData(l); setEditing(null); }} onCancel={() => setEditing(null)} /></div>
      : <button className="btn btn-primary btn-sm self-start" onClick={() => setEditing({})}><Plus size={15} /> Add address</button>}
    {!data.length && !editing && <Empty icon={MapPin} title="No saved addresses" />}
    <div className="address-grid">{data.map(a => <div key={a.id} className="card address-card">
      <div className="row-between"><b>{a.label}</b>{a.is_default ? <Badge>DEFAULT</Badge> : null}</div>
      <p>{a.name} · {a.phone}<br />{a.line1}{a.line2 && `, ${a.line2}`}<br />{a.area && `${a.area}, `}{a.city}, {a.state} {a.pincode}</p>
      {!a.serviceable && <span className="field-error">Outside current service area</span>}
      <div className="row-end"><button className="icon-btn" onClick={() => setEditing(a)} aria-label="Edit"><Pencil size={15} /></button><button className="icon-btn" onClick={async () => setData(await del(`/account/addresses/${a.id}`))} aria-label="Delete"><Trash2 size={15} /></button></div>
    </div>)}</div>
  </div>;
}

function Orders() {
  const { data, loading, reload } = useData(() => get('/account/orders'), []);
  if (loading) return <Spinner />;
  if (!data.length) return <Empty icon={Package} title="No orders yet"><Link to="/pre-owned" className="btn btn-primary">Shop pre-owned appliances</Link></Empty>;
  return <div className="stack">{data.map(o => <div key={o.id} className="card"><OrderView order={o} onChange={reload} /></div>)}</div>;
}

function Bookings() {
  const { data, loading } = useData(() => get('/account/bookings'), []);
  if (loading) return <Spinner />;
  if (!data.length) return <Empty icon={Wrench} title="No service bookings yet"><Link to="/book-repair" className="btn btn-primary">Book a repair</Link></Empty>;
  return <div className="stack">{data.map(b => <div key={b.ref} className="card"><BookingSummary b={b} /></div>)}</div>;
}

function Wishlist() {
  const { wishlist } = useApp();
  const { data, loading } = useData(() => get('/account/wishlist'), [wishlist.size]);
  if (loading) return <Spinner />;
  if (!data.length) return <Empty icon={Heart} title="Your wishlist is empty"><Link to="/pre-owned">Browse appliances</Link></Empty>;
  return <div className="product-grid">{data.map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}</div>;
}

function Payments() {
  const { data, loading } = useData(() => get('/account/payments'), []);
  if (loading) return <Spinner />;
  if (!data.length) return <Empty icon={CreditCard} title="No payments recorded" />;
  return <CardTables className="card table-wrap"><table className="table"><thead><tr><th>Date</th><th>For</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead>
    <tbody>{data.map((p, i) => <tr key={i}><td>{fmtDate(p.created_at)}</td><td>{p.order_ref || p.booking_ref}</td><td>{p.provider}</td><td>{inr(p.amount)}</td><td><Badge tone={p.status === 'paid' ? 'green' : p.status === 'failed' ? 'red' : 'grey'}>{p.status}</Badge>{p.failure_reason && <small className="muted"> {p.failure_reason}</small>}</td></tr>)}</tbody></table></CardTables>;
}

function Support() {
  const { toast } = useApp();
  const { data, loading, reload } = useData(() => get('/account/support'), []);
  const f = useForm({ subject: '', message: '' });
  return <div className="stack">
    <form className="card" onSubmit={e => { e.preventDefault(); f.run(async v => { const r = await post('/account/support', v); toast(`Request ${r.ref} submitted`, 'success'); f.setValues({ subject: '', message: '' }); reload(); }).catch(() => {}); }}>
      <h3>New support request</h3>
      <Field label="Subject" error={f.errors.subject}><input {...f.bind('subject')} maxLength={120} /></Field>
      <Field label="Message" error={f.errors.message}><textarea rows={4} {...f.bind('message')} maxLength={2000} /></Field>
      <FormError error={f.errors._form} /><div className="row-end"><button className="btn btn-primary" disabled={f.busy}>Submit</button></div>
    </form>
    {loading ? <Spinner /> : data.map(s => <div key={s.id} className="card"><div className="row-between"><b>{s.subject}</b><Badge tone={s.status === 'open' ? 'blue' : 'grey'}>{s.status}</Badge></div><small className="muted">{s.ref} · {fmtDate(s.created_at)}</small><p>{s.message}</p>{s.reply && <div className="reply"><b>Reply from Cool Line System</b><p>{s.reply}</p></div>}</div>)}
  </div>;
}

function Notifications() {
  const { data, loading } = useData(() => get('/account/notifications'), []);
  useEffect(() => { post('/account/notifications/read').catch(() => {}); }, []);
  if (loading) return <Spinner />;
  if (!data.length) return <Empty icon={Bell} title="No notifications" />;
  return <div className="card"><ul className="notif-list">{data.map(n => <li key={n.id} className={cx(!n.read_at && 'unread')}><b>{n.title}</b>{n.body && <p>{n.body}</p>}<small>{fmtDateTime(n.created_at)}</small></li>)}</ul></div>;
}

const VIEWS = { profile: Profile, addresses: Addresses, orders: Orders, bookings: Bookings, wishlist: Wishlist, payments: Payments, support: Support, notifications: Notifications };

export default function Account() {
  const { user, logout, requireLogin } = useApp();
  const { tab = 'profile' } = useParams();
  const nav = useNavigate();
  useEffect(() => { if (user === null) requireLogin(); else if (user && user.role !== 'customer') nav(user.role === 'technician' ? '/technician' : '/admin', { replace: true }); }, [user]); // eslint-disable-line
  if (!user) return <div className="container section"><Spinner /></div>;
  const View = VIEWS[tab] || Profile;
  const label = TABS.find(t => t[0] === tab)?.[1] || 'Profile';
  return <section className="section account"><Seo title={`${label} | My Account | Cool Line System`} />
    <div className="container account-layout">
      <aside className="account-nav card">
        <div className="account-user"><span className="avatar">{user.name[0]}</span><div><b>{user.name}</b><small>{user.email}</small></div></div>
        {TABS.map(([k, l, I]) => <NavLink key={k} to={`/account/${k}`} className={({ isActive }) => cx(isActive || (tab === k) ? 'active' : '')}><I size={16} /> {l}</NavLink>)}
        <button onClick={logout}><LogOut size={16} /> Logout</button>
      </aside>
      <div><h1 className="page-title">{label}</h1><View /></div>
    </div>
  </section>;
}
