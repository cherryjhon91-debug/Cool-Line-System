import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { LayoutDashboard, Package, FolderTree, Boxes, ShoppingCart, Wrench, HardHat, Users as UsersIcon, CreditCard, MapPin, Star, TicketPercent, BarChart3, FileText, Images, Bell, LifeBuoy, ShieldCheck, Settings as SettingsIcon, ScrollText, LogOut, Menu, X, ExternalLink, CheckCircle2, XCircle, Upload, IndianRupee } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Spinner, Empty, Field, useForm, FormError, useData, Badge, Img, CardTables } from '../components/ui';
import { Toasts, Logo } from '../components/Layout';
import { api, get, post, put, patch, del } from '../lib/api';
import { inr, fmtDate, fmtDateTime, APPLIANCES, cx } from '../lib/format';
import { Crud, yes, money, BarChart } from './kit';
import Products from './Products';
import { Orders, Bookings, Payments, Customers, Technicians, Users } from './Operations';

// ---- dashboard ------------------------------------------------------------------
function Stat({ label, value, to, tone }) { const C = to ? Link : 'div'; return <C to={to} className={cx('stat', tone && `stat-${tone}`)}><span>{label}</span><b>{value}</b></C>; }

function Dashboard() {
  const { data: d, loading } = useData(() => get('/admin/dashboard'), []);
  if (loading) return <Spinner />;
  const I = d.integrations;
  return <div className="stack">
    <div className="stat-grid">
      <Stat label="Total orders" value={d.total_orders} to="/admin/orders" />
      {d.total_revenue != null && <Stat label="Total revenue (received)" value={inr(d.total_revenue)} to="/admin/payments" tone="blue" />}
      <Stat label="Repair bookings" value={d.total_bookings} to="/admin/bookings" />
      <Stat label="Pending bookings" value={d.pending_bookings} to="/admin/bookings" tone={d.pending_bookings ? 'warn' : undefined} />
      <Stat label="Completed repairs" value={d.completed_repairs} />
      <Stat label="Active products" value={d.active_products} to="/admin/products" />
      <Stat label="Sold products" value={d.sold_products} />
      <Stat label="Registered customers" value={d.customers} to="/admin/customers" />
      <Stat label="Active technicians" value={d.active_technicians} to="/admin/technicians" />
      <Stat label="Open support requests" value={d.open_support} to="/admin/support" />
    </div>
    {(d.demo_products > 0 || d.demo_revenue > 0) && <p className="demo-note">{d.demo_products} demo listing(s) are in the catalogue. Demo orders are excluded from revenue{d.demo_revenue ? ` (${inr(d.demo_revenue)} of demo/test payments excluded)` : ''}. Delete or hide demo listings before launch.</p>}
    <div className="admin-two">
      <div className="card"><div className="row-between"><h3>Latest bookings</h3><Link to="/admin/bookings">View all</Link></div>
        {d.recent_bookings.length ? d.recent_bookings.map(b => <Link key={b.id} to={`/admin/bookings/${b.id}`} className="price-line"><span><b>{b.ref}</b> · {b.name} · {APPLIANCES[b.appliance_type]?.label}</span><Badge tone={b.status === 'new' ? 'blue' : 'grey'}>{b.status}</Badge></Link>) : <p className="muted">No bookings yet.</p>}</div>
      <div className="card"><div className="row-between"><h3>Latest orders</h3><Link to="/admin/orders">View all</Link></div>
        {d.recent_orders.length ? d.recent_orders.map(o => <Link key={o.id} to={`/admin/orders/${o.id}`} className="price-line"><span><b>{o.ref}</b> · {inr(o.total)} {o.is_demo ? <Badge tone="demo">DEMO</Badge> : null}</span><Badge>{o.status}</Badge></Link>) : <p className="muted">No orders yet.</p>}</div>
    </div>
    <div className="card"><h3>Integrations</h3><div className="integrations">
      {[['Razorpay payments', I.razorpay], ['Razorpay webhook', I.razorpayWebhook], ['Email (SMTP)', I.email], ['SMS / OTP provider', I.sms], ['WhatsApp Business API', I.whatsappApi], ['Google Maps API', I.maps]].map(([n, on]) =>
        <span key={n} className={cx('integ', on ? 'on' : 'off')}>{on ? <CheckCircle2 size={15} /> : <XCircle size={15} />} {n}: {on ? 'configured' : 'not configured'}</span>)}
    </div><p className="fine">Configure these with environment variables on the server (see README). Nothing is reported as sent or paid unless the provider is configured.</p></div>
  </div>;
}

// ---- reports ------------------------------------------------------------------
function Reports() {
  const [months, setMonths] = useState(6);
  const { data: r, loading } = useData(() => get('/admin/reports', { months }), [months]);
  return <div className="stack">
    <div className="row"><select value={months} onChange={e => setMonths(Number(e.target.value))}>{[3, 6, 12, 24].map(m => <option key={m} value={m}>Last {m} months</option>)}</select><span className="muted">Demo orders are excluded from sales figures.</span></div>
    {loading ? <Spinner /> : <>
      <div className="admin-two">
        <div className="card"><h3>Sales — paid amount by month</h3><BarChart data={r.sales_by_month} x="month" y="paid" format={inr} label="Paid" /></div>
        <div className="card"><h3>Orders by month</h3><BarChart data={r.sales_by_month} x="month" y="orders" label="Orders" /></div>
      </div>
      <div className="card table-wrap"><h3>Sales table</h3><table className="table"><thead><tr><th>Month</th><th>Orders</th><th>Gross</th><th>Paid</th></tr></thead><tbody>{r.sales_by_month.map(m => <tr key={m.month}><td>{m.month}</td><td>{m.orders}</td><td>{inr(m.gross)}</td><td>{inr(m.paid)}</td></tr>)}</tbody></table>
        <h4>By category</h4><table className="table"><thead><tr><th>Category</th><th>Units</th><th>Amount</th></tr></thead><tbody>{r.sales_by_category.map(c => <tr key={c.category}><td>{c.category}</td><td>{c.units}</td><td>{inr(c.amount)}</td></tr>)}</tbody></table></div>
      <div className="admin-two">
        <div className="card"><h3>Repair bookings by month</h3><BarChart data={r.bookings_by_month} x="month" y="bookings" label="Bookings" /></div>
        <div className="card"><h3>Service revenue collected by month</h3><BarChart data={r.bookings_by_month} x="month" y="service_revenue" format={inr} label="Collected" /></div>
      </div>
      <div className="card table-wrap"><h3>Service report</h3><table className="table"><thead><tr><th>Month</th><th>Bookings</th><th>Completed</th><th>Cancelled</th><th>Collected</th></tr></thead><tbody>{r.bookings_by_month.map(m => <tr key={m.month}><td>{m.month}</td><td>{m.bookings}</td><td>{m.completed}</td><td>{m.cancelled}</td><td>{inr(m.service_revenue)}</td></tr>)}</tbody></table>
        <h4>By appliance</h4><table className="table"><thead><tr><th>Appliance</th><th>Bookings</th><th>Completed</th></tr></thead><tbody>{r.bookings_by_appliance.map(a => <tr key={a.appliance_type}><td>{APPLIANCES[a.appliance_type]?.label}</td><td>{a.bookings}</td><td>{a.completed}</td></tr>)}</tbody></table>
        <h4>Technician performance</h4><table className="table"><thead><tr><th>Technician</th><th>Assigned</th><th>Completed</th></tr></thead><tbody>{r.technician_performance.map(t => <tr key={t.name}><td>{t.name}</td><td>{t.assigned}</td><td>{t.completed || 0}</td></tr>)}</tbody></table></div>
    </>}
  </div>;
}

// ---- website content ----------------------------------------------------------
function SettingForm({ k, value, fields, title, onSaved, transform = v => v }) {
  const { toast, reloadSite } = useApp();
  const f = useForm(value || {});
  useEffect(() => f.setValues(value || {}), [value]); // eslint-disable-line
  return <form className="card" onSubmit={e => { e.preventDefault(); f.run(async v => { await put(`/admin/settings/${k}`, transform(v)); toast(`${title} saved`, 'success'); reloadSite(); onSaved?.(); }).catch(() => {}); }}>
    <h3>{title}</h3><div className="grid-2">{fields.map(([name, label, type, hint]) => type === 'checkbox'
      ? <label key={name} className="check"><input type="checkbox" {...f.bind(name, { type: 'checkbox' })} /><span>{label}</span></label>
      : <Field key={name} label={label} hint={hint} error={f.errors[name]} className={type === 'textarea' ? 'span-2' : undefined}>{type === 'textarea' ? <textarea rows={3} {...f.bind(name)} /> : <input type={type || 'text'} {...f.bind(name)} />}</Field>)}</div>
    <FormError error={f.errors._form} /><div className="row-end"><button className="btn btn-primary btn-sm" disabled={f.busy}>Save</button></div>
  </form>;
}

function Content() {
  const { data, loading, reload } = useData(() => get('/admin/settings'), []);
  const [tab, setTab] = useState('company');
  if (loading) return <Spinner />;
  const v = data.values;
  return <div className="stack">
    <div className="seg">{[['company', 'Company & contact'], ['hero', 'Homepage'], ['banners', 'Banners'], ['seo', 'SEO']].map(([k, l]) => <button key={k} className={cx(tab === k && 'active')} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'company' && <>
      <SettingForm k="company" title="Company details" value={v.company} onSaved={reload} transform={x => ({ ...x, is_placeholder: !!x.is_placeholder })}
        fields={[['name', 'Business name'], ['tagline', 'Tagline'], ['phone', 'Phone'], ['email', 'Email', 'email'], ['address', 'Address', 'textarea'], ['hours', 'Working hours'], ['gstin', 'GSTIN (enables tax invoices)'], ['map_url', 'Google Maps embed URL', 'text', 'Maps → Share → Embed a map → copy the src URL'], ['is_placeholder', 'These are still placeholder details', 'checkbox']]} />
      <SettingForm k="whatsapp" title="WhatsApp enquiries" value={v.whatsapp} onSaved={reload} fields={[['number', 'WhatsApp number with country code', 'text', 'e.g. 919876543210 — leave blank to hide WhatsApp buttons'], ['message', 'Default message']]} />
      <SettingForm k="social" title="Social media links" value={v.social} onSaved={reload} fields={[['instagram', 'Instagram URL'], ['facebook', 'Facebook URL'], ['youtube', 'YouTube URL'], ['x', 'X / Twitter URL']]} />
      {data.can_edit_settings && <SettingForm k="business_verified" title="Search engine business data" value={{ verified: v.business_verified }} transform={x => ({ value: !!x.verified })} onSaved={reload}
        fields={[['verified', 'Business details above are verified — publish LocalBusiness structured data', 'checkbox']]} />}
    </>}
    {tab === 'hero' && <>
      <SettingForm k="hero" title="Homepage hero" value={v.hero} onSaved={reload} fields={[['headline', 'Headline'], ['image', 'Hero image path', 'text', 'Pick a path from Image Management, e.g. /assets/hero/…'], ['subtext', 'Supporting text', 'textarea']]} />
      <SettingForm k="home_sections" title="Homepage sections" value={v.home_sections} onSaved={reload} transform={x => ({ featured: !!x.featured, testimonials: !!x.testimonials, service_area: !!x.service_area })}
        fields={[['featured', 'Show featured products', 'checkbox'], ['testimonials', 'Show testimonials', 'checkbox'], ['service_area', 'Show service area section', 'checkbox']]} />
    </>}
    {tab === 'banners' && <Crud title="Banners" endpoint="/admin/banners" intro="Promotional banners shown on the site." columns={[['title', 'Title'], ['placement', 'Placement'], ['image', 'Image', v => <Img src={v} alt="" className="thumb" />], ['is_active', 'Active', yes]]}
      fields={[{ name: 'title', label: 'Title' }, { name: 'subtitle', label: 'Subtitle' }, { name: 'image', label: 'Image path' }, { name: 'link', label: 'Link' }, { name: 'placement', label: 'Placement' }, { name: 'sort', label: 'Order', type: 'number' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]} defaults={{ placement: 'home', sort: 0 }} />}
    {tab === 'seo' && <Crud title="SEO pages" endpoint="/admin/seo" keyField="path" intro="Override the title and meta description of any page by its path." columns={[['path', 'Path'], ['title', 'Title'], ['description', 'Description']]}
      fields={[{ name: 'path', label: 'Path', hint: 'e.g. /repair/air-conditioner' }, { name: 'title', label: 'Title (≤70)' }, { name: 'description', label: 'Meta description (≤170)', type: 'textarea', wide: true }, { name: 'og_image', label: 'Share image path' }]} />}
  </div>;
}

function Media() {
  const { toast } = useApp();
  const { data, loading, reload } = useData(() => get('/admin/media'), []);
  const [busy, setBusy] = useState(false);
  const upload = async files => { setBusy(true); try { const fd = new FormData(); [...files].forEach(f => fd.append('files', f)); await api('/admin/media', { method: 'POST', body: fd }); toast('Uploaded', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const copy = u => { navigator.clipboard?.writeText(u); toast('Path copied'); };
  if (loading) return <Spinner />;
  return <div className="stack">
    <div className="row-between"><p className="muted">Uploads are validated and converted to optimised WebP. Click an image to copy its path.</p><label className="btn btn-primary btn-sm"><Upload size={15} /> {busy ? 'Uploading…' : 'Upload images'}<input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={e => upload(e.target.files)} /></label></div>
    <h3>Uploaded</h3>{data.uploads.length ? <div className="image-grid">{data.uploads.map(m => <button key={m.id} className="image-tile pick" onClick={() => copy(m.url)}><Img src={m.thumb_url} alt={m.original_name || ''} /><small>{m.folder} · {m.width}×{m.height}</small></button>)}</div> : <p className="muted">No uploads yet.</p>}
    <h3>Site image library</h3><div className="image-grid">{data.library.map(a => <button key={a.file} className="image-tile pick" onClick={() => copy(a.file)} title={a.subject}><Img src={a.thumb || a.file} alt={a.alt} /><small>{a.file.split('/').slice(2, 3)} · {a.ai_generated ? 'supplied' : a.license}</small></button>)}</div>
  </div>;
}

function Notifications() {
  const { data, loading, reload } = useData(() => get('/admin/notifications'), []);
  if (loading) return <Spinner />;
  return <div className="stack"><div className="row-end"><button className="btn btn-ghost btn-sm" onClick={async () => { await post('/admin/notifications/read'); reload(); }}>Mark all read</button></div>
    {!data.length ? <Empty icon={Bell} title="No notifications" /> : <div className="card"><ul className="notif-list">{data.map(n => <li key={n.id} className={cx(!n.read_at && 'unread')}>{n.link ? <Link to={n.link}><b>{n.title}</b></Link> : <b>{n.title}</b>}{n.body && <p>{n.body}</p>}<small>{fmtDateTime(n.created_at)} · via {JSON.parse(n.channels).join(', ')}</small></li>)}</ul></div>}</div>;
}

function Support() {
  const { toast } = useApp();
  const { data, loading, reload } = useData(() => get('/admin/support'), []);
  const [reply, setReply] = useState({});
  if (loading) return <Spinner />;
  if (!data.length) return <Empty icon={LifeBuoy} title="No support requests" />;
  const save = async (s, status) => { await patch(`/admin/support/${s.id}`, { status, reply: reply[s.id] || undefined }); toast('Updated', 'success'); reload(); };
  return <div className="stack">{data.map(s => <div key={s.id} className="card"><div className="row-between"><b>{s.subject}</b><Badge tone={s.status === 'open' ? 'blue' : 'grey'}>{s.status}</Badge></div>
    <small className="muted">{s.ref} · {s.name} · {s.phone || ''} {s.email || ''} · {fmtDateTime(s.created_at)}</small><p>{s.message}</p>
    {s.reply && <div className="reply"><b>Reply</b><p>{s.reply}</p></div>}
    <div className="row"><input placeholder="Reply (sent to customer's account / email)" value={reply[s.id] || ''} onChange={e => setReply(r => ({ ...r, [s.id]: e.target.value }))} /><button className="btn btn-primary btn-sm" onClick={() => save(s, 'answered')}>Reply</button><button className="btn btn-ghost btn-sm" onClick={() => save(s, 'closed')}>Close</button></div></div>)}</div>;
}

function Reviews() {
  const { toast } = useApp();
  const { data, loading, reload } = useData(() => get('/admin/reviews'), []);
  const f = useForm({ author_name: '', rating: 5, title: '', comment: '' });
  const set = async (r, status) => { await patch(`/admin/reviews/${r.id}`, { status }); reload(); };
  return <div className="stack">
    {loading ? <Spinner /> : <div className="card table-wrap"><table className="table"><thead><tr><th>Author</th><th>For</th><th>Rating</th><th>Review</th><th>Status</th><th /></tr></thead>
      <tbody>{data.map(r => <tr key={r.id}><td>{r.author_name} {r.is_demo ? <Badge tone="demo">SAMPLE</Badge> : null}</td><td>{r.product_name || 'Site testimonial'}</td><td>{r.rating}★</td><td className="wrap">{r.title && <b>{r.title}<br /></b>}{r.comment}</td><td><Badge tone={r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'blue'}>{r.status}</Badge></td>
        <td className="actions">{r.status !== 'approved' && <button className="btn btn-ghost btn-xs" onClick={() => set(r, 'approved')}>Approve</button>}{r.status !== 'rejected' && <button className="btn btn-ghost btn-xs" onClick={() => set(r, 'rejected')}>Reject</button>}<button className="btn btn-ghost btn-xs" onClick={async () => { if (confirm('Delete review?')) { await del(`/admin/reviews/${r.id}`); reload(); } }}>Delete</button></td></tr>)}</tbody></table></div>}
    <form className="card" onSubmit={e => { e.preventDefault(); f.run(async v => { await post('/admin/testimonials', { ...v, rating: Number(v.rating) }); toast('Testimonial added', 'success'); f.setValues({ author_name: '', rating: 5, title: '', comment: '' }); reload(); }).catch(() => {}); }}>
      <h3>Add a genuine customer testimonial</h3><p className="muted">Only add feedback a real customer gave you (e.g. by phone or WhatsApp), with their permission. Delete the sample reviews once real ones exist.</p>
      <div className="grid-2"><Field label="Customer name (as they agreed to be shown)" error={f.errors.author_name}><input {...f.bind('author_name')} /></Field><Field label="Rating"><select {...f.bind('rating')}>{[5, 4, 3, 2, 1].map(n => <option key={n}>{n}</option>)}</select></Field>
        <Field label="Title"><input {...f.bind('title')} /></Field><Field label="Testimonial" error={f.errors.comment} className="span-2"><textarea rows={3} {...f.bind('comment')} /></Field></div>
      <FormError error={f.errors._form} /><div className="row-end"><button className="btn btn-primary btn-sm" disabled={f.busy}>Add testimonial</button></div></form>
  </div>;
}

function Settings() {
  const { data, loading, reload } = useData(() => get('/admin/settings'), []);
  const [tab, setTab] = useState('charges');
  if (loading) return <Spinner />;
  const v = data.values;
  return <div className="stack">
    <div className="seg">{[['charges', 'Repair charges'], ['statuses', 'Booking statuses'], ['store', 'Store & delivery']].map(([k, l]) => <button key={k} className={cx(tab === k && 'active')} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'charges' && <Crud title="Repair charges" endpoint="/admin/repair-charges" intro="Shown on the repair service pages. Leave the price blank to show 'Quoted after inspection'."
      columns={[['appliance_type', 'Appliance', t => APPLIANCES[t]?.label], ['service', 'Service'], ['price_from', 'From', money], ['is_active', 'Active', yes]]}
      fields={[{ name: 'appliance_type', label: 'Appliance', type: 'select', options: Object.entries(APPLIANCES).map(([k, a]) => [k, a.label]) }, { name: 'service', label: 'Service' }, { name: 'price_from', label: 'Price from (₹)', type: 'number', optional: true }, { name: 'notes', label: 'Notes' }, { name: 'sort', label: 'Order', type: 'number' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]} defaults={{ appliance_type: 'washing-machine', sort: 0 }} />}
    {tab === 'statuses' && <Crud title="Booking statuses" endpoint="/admin/booking-statuses" intro="Customise the booking workflow. Codes 'new', 'technician_assigned', 'estimate_shared', 'completed' and 'cancelled' are used by automation — keep them."
      columns={[['sort', '#'], ['label', 'Label'], ['code', 'Code'], ['technician_can_set', 'Technician can set', yes], ['is_terminal', 'Final', yes], ['is_active', 'Active', yes]]}
      fields={[{ name: 'label', label: 'Label' }, { name: 'code', label: 'Code (a-z, _)' }, { name: 'sort', label: 'Order', type: 'number' }, { name: 'technician_can_set', label: 'Technicians can set this status', type: 'checkbox' }, { name: 'is_terminal', label: 'Final status (job closed)', type: 'checkbox' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]} />}
    {tab === 'store' && <>
      <SettingForm k="delivery" title="Delivery" value={{ ...v.delivery, free_above: v.delivery?.free_above ?? '' }} onSaved={reload} transform={x => ({ fee: Number(x.fee || 0), free_above: x.free_above === '' || x.free_above == null ? null : Number(x.free_above), info: x.info })}
        fields={[['fee', 'Delivery fee (₹)', 'number'], ['free_above', 'Free delivery above (₹, blank = never)', 'number'], ['info', 'Delivery information shown to customers', 'textarea']]} />
      <SettingForm k="payment_note" title="Checkout note" value={{ note: v.payment_note }} transform={x => ({ value: x.note || '' })} onSaved={reload} fields={[['note', 'Note shown under payment methods', 'textarea']]} />
      <SettingForm k="allow_demo_orders" title="Demo mode" value={{ allow: v.allow_demo_orders }} transform={x => ({ value: !!x.allow })} onSaved={reload} fields={[['allow', 'Allow test orders of DEMO listings (development only; always blocked in production)', 'checkbox']]} />
    </>}
  </div>;
}

function Audit() {
  const { data, loading } = useData(() => get('/admin/audit'), []);
  if (loading) return <Spinner />;
  return <div className="card table-wrap"><table className="table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Details</th><th>IP</th></tr></thead>
    <tbody>{data.map(a => <tr key={a.id}><td>{fmtDateTime(a.created_at)}</td><td>{a.actor_name || '—'} <small className="muted">{a.actor_role}</small></td><td>{a.action}</td><td>{a.entity} #{a.entity_id}</td><td className="wrap"><small>{a.details}</small></td><td><small>{a.ip}</small></td></tr>)}</tbody></table></div>;
}

const CategoriesMod = () => <Crud title="Categories" endpoint="/admin/categories" columns={[['name', 'Name'], ['slug', 'URL slug'], ['appliance_type', 'Appliance', t => APPLIANCES[t]?.label], ['is_active', 'Active', yes]]}
  fields={[{ name: 'name', label: 'Name' }, { name: 'slug', label: 'URL slug' }, { name: 'appliance_type', label: 'Appliance', type: 'select', options: Object.entries(APPLIANCES).map(([k, a]) => [k, a.label]) }, { name: 'image', label: 'Image path (optional)' }, { name: 'description', label: 'Description', type: 'textarea', wide: true }, { name: 'sort', label: 'Order', type: 'number' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]} defaults={{ appliance_type: 'washing-machine', sort: 0 }} />;
const AreasMod = () => <Crud title="Service areas" endpoint="/admin/service-areas" intro="Bookings and deliveries are accepted only for active PIN codes listed here." columns={[['pincode', 'PIN code'], ['area', 'Area'], ['city', 'City'], ['is_active', 'Active', yes]]}
  fields={[{ name: 'pincode', label: 'PIN code' }, { name: 'area', label: 'Area' }, { name: 'city', label: 'City' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]} defaults={{ city: 'Hyderabad' }} />;
const CouponsMod = () => <Crud title="Coupons" endpoint="/admin/coupons" columns={[['code', 'Code'], ['type', 'Type'], ['value', 'Value', (v, r) => r.type === 'percent' ? `${v}%` : inr(v)], ['min_order', 'Min order', money], ['used_count', 'Used', (v, r) => `${v}${r.usage_limit ? ` / ${r.usage_limit}` : ''}`], ['ends_at', 'Ends', v => (v ? fmtDate(v) : '—')], ['is_active', 'Active', yes]]}
  fields={[{ name: 'code', label: 'Code' }, { name: 'type', label: 'Type', type: 'select', options: [['percent', 'Percentage'], ['flat', 'Flat ₹']] }, { name: 'value', label: 'Value', type: 'number' }, { name: 'min_order', label: 'Minimum order (₹)', type: 'number' }, { name: 'max_discount', label: 'Max discount (₹)', type: 'number', optional: true }, { name: 'usage_limit', label: 'Usage limit', type: 'number', optional: true }, { name: 'starts_at', label: 'Starts', type: 'date' }, { name: 'ends_at', label: 'Ends', type: 'date' }, { name: 'description', label: 'Description', wide: true }, { name: 'is_active', label: 'Active', type: 'checkbox' }]} defaults={{ type: 'percent', min_order: 0 }} />;

export const MODULES = [
  ['dashboard', 'Dashboard', LayoutDashboard, Dashboard, 'dashboard'],
  ['products', 'Products', Package, () => <Products />, 'products'],
  ['categories', 'Categories', FolderTree, CategoriesMod, 'categories'],
  ['inventory', 'Inventory', Boxes, () => <Products inventoryMode />, 'products'],
  ['orders', 'Orders', ShoppingCart, Orders, 'orders'],
  ['bookings', 'Repair Bookings', Wrench, Bookings, 'bookings'],
  ['technicians', 'Technicians', HardHat, Technicians, 'technicians'],
  ['customers', 'Customers', UsersIcon, Customers, 'customers'],
  ['payments', 'Payments', CreditCard, Payments, 'payments'],
  ['service-areas', 'Service Areas', MapPin, AreasMod, 'service_areas'],
  ['reviews', 'Reviews', Star, Reviews, 'reviews'],
  ['coupons', 'Coupons & Offers', TicketPercent, CouponsMod, 'coupons'],
  ['reports', 'Reports', BarChart3, Reports, 'reports'],
  ['content', 'Website Content', FileText, Content, 'content'],
  ['media', 'Image Management', Images, Media, 'media'],
  ['notifications', 'Notifications', Bell, Notifications, 'notifications'],
  ['support', 'Support Requests', LifeBuoy, Support, 'support'],
  ['users', 'User Roles', ShieldCheck, Users, 'users'],
  ['settings', 'Settings', SettingsIcon, Settings, 'settings'],
  ['audit', 'Audit Log', ScrollText, Audit, 'audit'],
];

export default function Admin() {
  const { user, logout } = useApp();
  const { module = 'dashboard' } = useParams();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (user === null) nav('/staff-login?next=/admin', { replace: true }); }, [user]); // eslint-disable-line
  useEffect(() => setOpen(false), [module]);
  if (user === undefined) return <Spinner />;
  if (!user) return null;
  if (!['admin', 'staff'].includes(user.role)) return <div className="container section"><Empty icon={ShieldCheck} title="Staff access only"><Link to="/">Go home</Link></Empty></div>;
  const can = p => user.permissions.includes('*') || user.permissions.includes(p);
  const mods = MODULES.filter(m => can(m[4]));
  const cur = mods.find(m => m[0] === module);
  const View = cur?.[3];
  return <div className="admin">
    <Seo title={`${cur?.[1] || 'Admin'} | Cool Line Admin`} />
    <aside className={cx('admin-side', open && 'open')}>
      <div className="admin-brand"><Logo small /><button className="icon-btn show-md" onClick={() => setOpen(false)} aria-label="Close menu"><X /></button></div>
      <nav>{mods.map(([k, l, I]) => <NavLink key={k} to={`/admin/${k}`} className={() => cx(module === k && 'active')}><I size={16} /> {l}</NavLink>)}</nav>
      <div className="admin-me"><span className="avatar">{user.name[0]}</span><div><b>{user.name}</b><small>{user.role}</small></div><button className="icon-btn" onClick={logout} aria-label="Logout"><LogOut size={16} /></button></div>
    </aside>
    {open && <div className="drawer-shade" onClick={() => setOpen(false)} />}
    <div className="admin-main">
      <header className="admin-top"><button className="icon-btn show-md" onClick={() => setOpen(true)} aria-label="Menu"><Menu /></button><h1>{cur?.[1] || 'Not available'}</h1><Link to="/" target="_blank" className="btn btn-ghost btn-sm"><ExternalLink size={14} /> View site</Link></header>
      <CardTables className="admin-body">{View ? <View /> : <Empty title="You don't have access to this module" />}</CardTables>
    </div>
    <Toasts />
  </div>;
}
