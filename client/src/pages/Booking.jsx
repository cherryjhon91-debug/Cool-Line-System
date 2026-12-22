import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shirt, Snowflake, Wind, Upload, CheckCircle2, Copy, Search, ArrowUpRight, MapPin, User as UserIcon, Wrench } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, PageHero, Field, useForm, FormError, StatusTimeline, Spinner, Reveal, Eyebrow } from '../components/ui';
import { api, get } from '../lib/api';
import { useAssets, pick } from '../lib/assets';
import { APPLIANCES, TIME_SLOTS, inr, fmtDate, cx } from '../lib/format';

const ICONS = { 'washing-machine': Shirt, refrigerator: Snowflake, 'air-conditioner': Wind };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function BookRepair() {
  const { user } = useApp();
  const assets = useAssets();
  const [sp] = useSearchParams();
  const f = useForm({ name: '', phone: '', email: '', appliance_type: sp.get('appliance') || '', brand: '', model: '', problem: '', address: '', pincode: sp.get('pincode') || '', preferred_date: '', preferred_time: '' });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [pinState, setPinState] = useState(null);
  const [done, setDone] = useState(null);
  useEffect(() => { if (user?.role === 'customer') f.setValues(v => ({ ...v, name: v.name || user.name, phone: v.phone || user.phone || '', email: v.email || user.email || '' })); /* eslint-disable-next-line */ }, [user]);
  useEffect(() => {
    const pin = f.values.pincode;
    if (!/^\d{6}$/.test(pin)) { setPinState(null); return; }
    let on = true; get(`/service-areas/check/${pin}`).then(r => on && setPinState(r)).catch(() => {});
    return () => { on = false; };
  }, [f.values.pincode]);
  const onPhoto = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { f.setErrors(x => ({ ...x, photo: 'Use a JPG, PNG or WebP image' })); return; }
    if (file.size > 8 * 1024 * 1024) { f.setErrors(x => ({ ...x, photo: 'Image must be under 8 MB' })); return; }
    setPhoto(file); setPreview(URL.createObjectURL(file)); f.setErrors(x => ({ ...x, photo: undefined }));
  };
  const submit = e => {
    e.preventDefault();
    const v = f.values, errs = {};
    if (!v.appliance_type) errs.appliance_type = 'Choose an appliance';
    if (!/^[6-9]\d{9}$/.test(v.phone)) errs.phone = 'Enter a valid 10-digit mobile number';
    if (v.problem.trim().length < 10) errs.problem = 'Please describe the problem in a few words';
    if (!/^\d{6}$/.test(v.pincode)) errs.pincode = 'Enter a 6-digit PIN code';
    else if (pinState && !pinState.serviceable) errs.pincode = 'This PIN code is outside our service area';
    if (Object.keys(errs).length) { f.setErrors({ ...errs, _form: 'Please fix the highlighted fields' }); return; }
    f.run(async vals => {
      const fd = new FormData();
      Object.entries(vals).forEach(([k, val]) => fd.append(k, val));
      if (photo) fd.append('photo', photo);
      const r = await api('/bookings', { method: 'POST', body: fd });
      setDone({ ...r, phone: vals.phone });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }).catch(() => {});
  };
  const banner = pick(assets, ['technicians', 'repair-services'], [['technician'], []]);

  if (done) return <>
    <Seo title="Booking received | Cool Line System" />
    <section className="section"><div className="container narrow">
      <motion.div className="success-card" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
        <CheckCircle2 size={48} className="ok" />
        <h1>Booking received</h1>
        <p>Your service request has been recorded. Our team will review it and contact you on <b>{done.phone}</b> to confirm the visit.</p>
        <div className="ref-box"><span>Booking reference</span><b>{done.ref}</b><button className="icon-btn" onClick={() => navigator.clipboard?.writeText(done.ref)} aria-label="Copy reference"><Copy size={16} /></button></div>
        <p className="muted">Save this reference. You can track progress any time with it and your mobile number.</p>
        <div className="hero-cta center"><Link className="btn btn-primary" to={`/track-booking?ref=${done.ref}&phone=${done.phone}`}>Track this booking</Link><Link className="btn btn-ghost" to="/">Back to home</Link></div>
        {!user && <p className="muted">Want all your bookings in one place? <Link to="/register">Create an account</Link> with the same mobile number.</p>}
      </motion.div>
    </div></section>
  </>;

  const v = f.values, e = f.errors;
  return <>
    <Seo title="Book an Appliance Repair in Hyderabad | Cool Line System" description="Book a technician for washing machine, refrigerator or AC repair in Hyderabad." />
    <PageHero compact eyebrow="BOOK A REPAIR" title="Book a technician." sub="Tell us about the appliance and the problem. We'll confirm your visit by phone." image={banner?.file} alt={banner?.alt} />
    <section className="section">
      <div className="container booking-layout">
        <form className="card form-card" onSubmit={submit} noValidate>
          <h2 className="form-step"><span>1</span> Select your appliance</h2>
          <div className="appliance-pick" role="radiogroup" aria-label="Appliance type">
            {Object.entries(APPLIANCES).map(([k, a]) => { const I = ICONS[k]; return <button type="button" key={k} role="radio" aria-checked={v.appliance_type === k} className={cx(v.appliance_type === k && 'active')} onClick={() => f.setValues(s => ({ ...s, appliance_type: k }))}><I size={26} /><span>{a.label}</span></button>; })}
          </div>
          {e.appliance_type && <span className="field-error">{e.appliance_type}</span>}
          <div className="grid-2">
            <Field label="Brand" error={e.brand}><input {...f.bind('brand')} placeholder="e.g. LG, Samsung, Whirlpool" maxLength={60} /></Field>
            <Field label="Model" error={e.model} hint="Usually on a sticker at the back or inside the door"><input {...f.bind('model')} placeholder="Optional" maxLength={60} /></Field>
          </div>

          <h2 className="form-step"><span>2</span> Describe the problem</h2>
          <Field label="Problem description" required error={e.problem}><textarea {...f.bind('problem')} rows={4} maxLength={1500} placeholder="e.g. Machine stops mid-cycle and shows error E4. Water is not draining." /></Field>
          <Field label="Appliance photograph (optional)" error={e.photo} hint="JPG, PNG or WebP up to 8 MB">
            <div className="upload">
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} id="photo" />
              <label htmlFor="photo" className="upload-btn"><Upload size={16} /> {photo ? 'Change photo' : 'Upload a photo'}</label>
              {preview && <img src={preview} alt="Selected appliance" className="upload-preview" />}
            </div>
          </Field>

          <h2 className="form-step"><span>3</span> Your details & visit</h2>
          <div className="grid-2">
            <Field label="Customer name" required error={e.name}><input {...f.bind('name')} autoComplete="name" maxLength={80} /></Field>
            <Field label="Mobile number" required error={e.phone}><input {...f.bind('phone')} inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="10-digit mobile" /></Field>
            <Field label="Email (optional)" error={e.email} className="span-2"><input {...f.bind('email')} type="email" autoComplete="email" maxLength={120} /></Field>
          </div>
          <Field label="Service address" required error={e.address}><textarea {...f.bind('address')} rows={2} maxLength={400} autoComplete="street-address" placeholder="House / flat no., street, area, landmark" /></Field>
          <div className="grid-3">
            <Field label="PIN code" required error={e.pincode} hint={pinState ? (pinState.serviceable ? `✓ We serve ${pinState.area.area}` : '✗ Outside our service area') : 'Hyderabad PIN codes'}>
              <input {...f.bind('pincode')} inputMode="numeric" maxLength={6} className={cx(pinState && (pinState.serviceable ? 'valid' : 'invalid'))} /></Field>
            <Field label="Preferred date" error={e.preferred_date}><input {...f.bind('preferred_date')} type="date" min={today()} /></Field>
            <Field label="Preferred time" error={e.preferred_time}><select {...f.bind('preferred_time')}><option value="">Any time</option>{TIME_SLOTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          </div>
          <FormError error={e._form} />
          <button className="btn btn-primary btn-lg full" disabled={f.busy}>{f.busy ? 'Submitting…' : 'Submit Booking'} <ArrowUpRight size={18} /></button>
          <p className="fine">By booking you agree to our <Link to="/terms">terms</Link>. Your details are used only to coordinate this service — see our <Link to="/privacy-policy">privacy policy</Link>.</p>
        </form>
        <aside className="booking-aside">
          <div className="card"><h3>What happens next</h3>
            <ol className="mini-steps"><li>We review your request</li><li>A technician is assigned</li><li>We call to confirm the appointment</li><li>Inspection and estimate before any repair</li><li>Repair, then payment</li></ol></div>
          <div className="card"><h3><MapPin size={16} /> Service area</h3><p className="muted">We currently cover selected Hyderabad PIN codes. Enter yours to check instantly.</p></div>
          <div className="card"><h3><Search size={16} /> Already booked?</h3><p className="muted">Track your booking with the reference number.</p><Link to="/track-booking" className="link-arrow">Track a booking →</Link></div>
        </aside>
      </div>
    </section>
  </>;
}

export function BookingSummary({ b }) {
  return <div className="booking-summary">
    <div className="bs-head"><div><span className="muted">Reference</span><h3>{b.ref}</h3></div><span className="badge badge-blue">{b.status_label}</span></div>
    <div className="bs-grid">
      <div><span>Appliance</span><b>{b.appliance_label}{b.brand ? ` · ${b.brand}` : ''}{b.model ? ` ${b.model}` : ''}</b></div>
      <div><span>Preferred visit</span><b>{b.preferred_date ? fmtDate(b.preferred_date) : 'Any day'}{b.preferred_time ? ` · ${b.preferred_time}` : ''}</b></div>
      <div><span>Technician</span><b>{b.technician ? <><UserIcon size={13} /> {b.technician.name}</> : 'Not yet assigned'}</b></div>
      <div><span>Payment</span><b>{b.final_amount != null ? `${inr(b.final_amount)} · ${b.payment_status}` : b.payment_status}</b></div>
    </div>
    <p className="bs-problem"><Wrench size={14} /> {b.problem}</p>
    {b.estimate && <div className="estimate"><h4>Estimate ({b.estimate.status})</h4>
      {b.estimate.items.map((it, i) => <div key={i} className="price-line"><span>{it.description}</span><b>{inr(it.amount)}</b></div>)}
      <div className="price-line"><span>Labour</span><b>{inr(b.estimate.labour)}</b></div><div className="price-line total"><span>Total</span><b>{inr(b.estimate.total)}</b></div>
      {b.estimate.notes && <p className="muted">{b.estimate.notes}</p>}</div>}
    <StatusTimeline steps={b.statuses} current={b.status} history={b.history} />
  </div>;
}

export function TrackBooking() {
  const [sp, setSp] = useSearchParams();
  const f = useForm({ ref: sp.get('ref') || '', phone: sp.get('phone') || '' });
  const [result, setResult] = useState(null);
  const lookup = vals => f.run(async v => { const r = await get('/bookings/track', { ref: v.ref.trim().toUpperCase(), phone: v.phone.trim() }); setResult(r); setSp({ ref: r.ref }, { replace: true }); }).catch(() => setResult(null));
  useEffect(() => { if (sp.get('ref') && sp.get('phone')) lookup(); /* eslint-disable-next-line */ }, []);
  return <>
    <Seo title="Track Your Repair Booking | Cool Line System" description="Track the status of your appliance repair booking." />
    <PageHero compact eyebrow="BOOKING TRACKER" title="Track your booking." sub="Enter your booking reference and the mobile number used to book." />
    <section className="section"><div className="container narrow">
      <form className="card track-form" onSubmit={e => { e.preventDefault(); lookup(); }}>
        <Field label="Booking reference" error={f.errors.ref}><input {...f.bind('ref')} placeholder="CLS-R-XXXXXX" maxLength={20} style={{ textTransform: 'uppercase' }} /></Field>
        <Field label="Mobile number" error={f.errors.phone}><input {...f.bind('phone')} inputMode="numeric" maxLength={10} /></Field>
        <button className="btn btn-primary" disabled={f.busy}><Search size={16} /> {f.busy ? 'Searching…' : 'Track'}</button>
      </form>
      <FormError error={f.errors._form} />
      {f.busy && !result && <Spinner />}
      {result && <Reveal className="card"><BookingSummary b={result} /></Reveal>}
    </div></section>
  </>;
}
