import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Phone, Mail, MapPin, Clock, MessageCircle, Send, CheckCircle2, Wrench, Recycle, ShieldCheck, Compass } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, PageHero, Reveal, Eyebrow, Img, Field, useForm, FormError, Empty, useData } from '../components/ui';
import { post } from '../lib/api';
import { useAssets, pick, loadAssets } from '../lib/assets';

export function About() {
  const assets = useAssets();
  const banner = pick(assets, ['banners', 'technicians'], [['showroom'], ['store'], ['technician']]);
  const tech = pick(assets, ['technicians', 'repair-services'], [['technician'], []], [banner?.file]);
  const shop = pick(assets, ['banners', 'repair-services'], [['inspect'], ['showroom'], ['store']], [banner?.file, tech?.file]);
  return <>
    <Seo title="About Us | Cool Line System, Hyderabad" description="Cool Line System repairs washing machines, refrigerators and air conditioners and sells quality-checked pre-owned appliances in Hyderabad." />
    <PageHero eyebrow="ABOUT US" title="Repair. Restore. Resell." sub="Cool Line System is a Hyderabad appliance business focused on two things: fixing the appliances you already own, and giving good appliances a second life." image={banner?.file} alt={banner?.alt} />
    <section className="section"><div className="container two-col">
      <Reveal><Eyebrow>WHAT WE DO</Eyebrow><h2>Appliance care, <em>done properly.</em></h2>
        <p className="prose">We repair and service washing machines, refrigerators and air conditioners at customers' homes across our Hyderabad service area. Alongside repairs, we buy and sell pre-owned appliances. Each listing states its condition, inspection status and any warranty offered, so buyers know exactly what they are getting.</p>
        <p className="prose">We keep every job on record, from the first request to the final invoice. That covers status updates, technician notes, photographs and estimates, so you always know where your repair stands.</p>
      </Reveal>
      <Reveal delay={0.1} className="photo-stack">{tech && <Img src={tech.file} alt={tech.alt} className="photo-main" />}{shop && <Img src={shop.thumb || shop.file} alt={shop.alt} className="photo-sub" />}</Reveal>
    </div></section>
    <section className="section section-alt"><div className="container why-grid">
      {[[Wrench, 'Repair first', 'Fixing an appliance is often cheaper and greener than replacing it. We tell you honestly when a repair is worth it.'], [Recycle, 'Second life', 'Good pre-owned appliances keep working for years and keep e-waste out of landfill.'], [ShieldCheck, 'Clear information', 'Condition, age, inspection status and warranty terms are stated plainly on every listing.']]
        .map(([I, t, d], i) => <Reveal key={t} delay={i * 0.08} className="why-card"><span className="why-icon"><I size={22} /></span><h3>{t}</h3><p>{d}</p></Reveal>)}
    </div></section>
    <section className="section cta"><div className="container cta-inner"><Reveal><h2>Talk to <em>our team.</em></h2><div className="hero-cta center"><Link to="/book-repair" className="btn btn-primary btn-lg">Book a Repair</Link><Link to="/contact" className="btn btn-glass btn-lg">Contact Us</Link></div></Reveal></div></section>
  </>;
}

export function Contact() {
  const { settings, user } = useApp();
  const [sp] = useSearchParams();
  const c = settings.company || {};
  const wa = settings.whatsapp?.number;
  const f = useForm({ name: user?.name || '', phone: user?.phone || '', email: user?.email || '', subject: sp.get('subject') || '', message: '' });
  const [sent, setSent] = React.useState(null);
  const submit = e => { e.preventDefault(); f.run(async v => setSent(await post('/contact', v))).catch(() => {}); };
  return <>
    <Seo title="Contact Cool Line System | Appliance Repair Hyderabad" description="Call, WhatsApp or message Cool Line System for appliance repairs and pre-owned appliances in Hyderabad." />
    <PageHero compact eyebrow="CONTACT US" title="We're here to help." sub="Questions about a repair, a booking or a pre-owned appliance? Reach out — we usually reply within working hours." />
    <section className="section"><div className="container contact-layout">
      <div className="stack">
        <a className="card contact-card" href={`tel:${(c.phone || '').replace(/\s/g, '')}`}><Phone size={20} /><div><span>Call us</span><b>{c.phone}</b></div></a>
        {wa && <a className="card contact-card" href={`https://wa.me/${wa}?text=${encodeURIComponent(settings.whatsapp.message || '')}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} /><div><span>WhatsApp</span><b>Chat with us</b></div></a>}
        <a className="card contact-card" href={`mailto:${c.email}`}><Mail size={20} /><div><span>Email</span><b>{c.email}</b></div></a>
        <div className="card contact-card"><MapPin size={20} /><div><span>Address</span><b>{c.address}</b></div></div>
        {c.hours && <div className="card contact-card"><Clock size={20} /><div><span>Hours</span><b>{c.hours}</b></div></div>}
        {c.is_placeholder && <p className="demo-note">These are placeholder contact details until the business details are configured in the admin dashboard.</p>}
        {c.map_url && <iframe title="Map" className="map" src={c.map_url} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
      </div>
      <div className="card form-card">
        {sent ? <div className="success-card flat"><CheckCircle2 size={40} className="ok" /><h2>Message sent</h2><p>Reference <b>{sent.ref}</b>. We'll get back to you soon.</p></div> :
          <form onSubmit={submit} noValidate className="stack">
            <h2>Send a message</h2>
            <div className="grid-2"><Field label="Name" error={f.errors.name}><input {...f.bind('name')} autoComplete="name" /></Field>
              <Field label="Mobile" error={f.errors.phone}><input {...f.bind('phone')} inputMode="numeric" maxLength={10} /></Field></div>
            <Field label="Email" error={f.errors.email}><input {...f.bind('email')} type="email" /></Field>
            <Field label="Subject" error={f.errors.subject}><input {...f.bind('subject')} maxLength={120} /></Field>
            <Field label="Message" error={f.errors.message}><textarea rows={5} {...f.bind('message')} maxLength={2000} /></Field>
            <FormError error={f.errors._form} />
            <button className="btn btn-primary btn-lg" disabled={f.busy}><Send size={16} /> {f.busy ? 'Sending…' : 'Send message'}</button>
          </form>}
      </div>
    </div></section>
  </>;
}

function Legal({ title, children }) {
  const { settings } = useApp();
  return <><Seo title={`${title} | Cool Line System`} /><PageHero compact eyebrow="LEGAL" title={title} />
    <section className="section"><div className="container narrow prose legal">
      <p className="demo-note">This is a starting template written for this website's actual features. Have it reviewed by a qualified professional before launch.</p>
      {children}
      <p className="muted">Contact: {settings.company?.email} · {settings.company?.phone}</p>
    </div></section></>;
}

export const Privacy = () => <Legal title="Privacy Policy">
  <h2>What we collect</h2><p>When you book a repair, place an order, create an account or contact us, we collect the details you provide. These are your name, mobile number, email, service or delivery address, PIN code, appliance details, problem descriptions and any photos you upload. If you choose to attach your location to an address, we also store its coordinates.</p>
  <h2>How we use it</h2><p>We use your information to schedule and carry out repairs, deliver orders, contact you about bookings and orders, process payments, provide support and keep records required by law. Technicians see only the details needed for the jobs assigned to them.</p>
  <h2>Payments</h2><p>Online payments, when enabled, are processed by Razorpay. We do not store card or UPI credentials. We keep the payment reference and its status.</p>
  <h2>Cookies</h2><p>We use one essential, secure session cookie to keep you signed in. We do not use advertising cookies.</p>
  <h2>Sharing</h2><p>We do not sell your data. We share it only with service providers we use to run the service (such as payment, email or SMS providers, once configured) and when the law requires it.</p>
  <h2>Retention & your rights</h2><p>We keep records for as long as needed for service, warranty and legal purposes. You can ask us to access, correct or delete your personal data, subject to our legal obligations, as provided under India's Digital Personal Data Protection Act, 2023.</p>
</Legal>;

export const Terms = () => <Legal title="Terms and Conditions">
  <h2>Repair services</h2><p>A booking is a service request. We confirm the visit by phone. You receive an estimate after inspection, and no repair work begins without your approval. Inspection or visit charges, where applicable, are shown on our repair pages and confirmed before the visit.</p>
  <h2>Service area</h2><p>We accept bookings and deliveries only in the PIN codes listed as serviceable on our website.</p>
  <h2>Pre-owned appliances</h2><p>Pre-owned appliances are used goods. Each listing states its condition, inspection status and any warranty. A warranty applies only where it is explicitly stated on the listing and invoice, and only on its stated terms. Listings marked "DEMO" are sample content and are not for sale.</p>
  <h2>Orders & payment</h2><p>Prices are in Indian Rupees. An order is confirmed when our team accepts it. Cash on delivery is collected at handover. Online payments are processed by Razorpay. You may cancel an order before it is packed. Refunds for prepaid orders go back to the original payment method.</p>
  <h2>Liability</h2><p>Our liability for any service or product is limited to the amount you paid for it, to the extent the law permits.</p>
  <h2>Governing law</h2><p>These terms are governed by the laws of India. Courts in Hyderabad, Telangana have jurisdiction.</p>
</Legal>;

export function ImageCredits() {
  const { data } = useData(() => loadAssets(), []);
  return <><Seo title="Image Credits | Cool Line System" /><PageHero compact eyebrow="CREDITS" title="Image credits" sub="Photographs used on this website and their licences." />
    <section className="section"><div className="container credits">
      {(data || []).map(a => <div key={a.file} className="credit card"><Img src={a.thumb || a.file} alt={a.alt} /><div>
        <b>{a.subject}</b>
        {a.ai_generated ? <p className="muted">{a.source}</p> : <p className="muted">“{a.title}” by {a.author} — <a href={a.license_url} target="_blank" rel="noopener noreferrer">{a.license}</a> · <a href={a.source_url} target="_blank" rel="noopener noreferrer">source</a></p>}
      </div></div>)}
      <p className="fine">The 3D appliance models are simplified illustrations built for this website and are not any manufacturer's exact design.</p>
    </div></section></>;
}

export const NotFound = () => <section className="section"><Seo title="Page not found | Cool Line System" /><div className="container narrow"><h1 className="sr-only">Page not found</h1><Empty icon={Compass} title="Page not found"><Link to="/" className="btn btn-primary">Go home</Link></Empty></div></section>;
