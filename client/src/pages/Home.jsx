import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform, AnimatePresence } from 'framer-motion';
import { ArrowUpRight, ArrowRight, Wrench, BadgeIndianRupee, ShieldCheck, CalendarCheck, Headphones, Award, Shirt, Snowflake, Wind, MapPin, Search, Quote, Star, CheckCircle2, ClipboardList, MessageSquareText, Hammer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Img, Reveal, Eyebrow, Spinner, Badge, useData, Parallax } from '../components/ui';
import { ProductCard } from '../components/Product';
import { get } from '../lib/api';
import { useAssets, pick } from '../lib/assets';
import { cx } from '../lib/format';


/** Cursor-following glow on the hero. */
function spotlight(e) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

/** One-time cinematic intro per session. */
function Intro({ onDone }) {
  useEffect(() => { const t = setTimeout(onDone, 2100); return () => clearTimeout(t); }, [onDone]);
  return <motion.div className="intro" initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.7 } }} onClick={onDone}>
    <motion.div className="intro-line" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.1, ease: [0.65, 0, 0.35, 1] }} />
    <motion.div className="intro-word" initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.32em' }} transition={{ duration: 1.3, delay: 0.25 }}>COOL LINE SYSTEM</motion.div>
    <motion.small initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ delay: 0.9 }}>REPAIR · RESTORE · RESELL</motion.small>
  </motion.div>;
}

function Hero() {
  const { settings } = useApp();
  const h = settings.hero || {};
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 160]);
  const scale = useTransform(scrollYProgress, [0, 1], [1.04, 1.18]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const words = (h.headline || 'Expert Appliance Care. Smarter Living.').split(' ');
  return <section ref={ref} className="hero" onPointerMove={spotlight}>
    <motion.div className="hero-media" style={{ y, scale }}>
      <Img src={h.image || '/assets/hero/hero-showroom-warm-generated.webp'} alt="A side-by-side refrigerator, a wall-mounted split air conditioner and a front-load washing machine in a dark showroom with warm amber backlighting" eager fetchPriority="high" />
    </motion.div>
    <div className="hero-shade" />
    <div className="hero-aurora" aria-hidden><i /><i /><i /></div>
    <div className="hero-grid-lines" aria-hidden />
    <div className="hero-spot" aria-hidden />
    <motion.div className="container hero-content" style={{ opacity: fade }}>
      <Eyebrow>HYDERABAD · TELANGANA</Eyebrow>
      <h1 aria-label={h.headline}>{words.map((w, i) => <motion.span key={i} aria-hidden initial={{ opacity: 0, y: 40, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        transition={{ duration: 0.8, delay: 0.15 + i * 0.08, ease: [0.22, 1, 0.36, 1] }} className={cx(i >= words.length - 2 && 'accent')}>{w}</motion.span>)}</h1>
      <motion.p className="lead" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.7 }}>{h.subtext}</motion.p>
      <motion.div className="hero-cta" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.7 }}>
        <Link to="/book-repair" className="btn btn-primary btn-lg">Book a Repair <ArrowUpRight size={18} /></Link>
        <Link to="/pre-owned" className="btn btn-glass btn-lg">Explore Pre-Owned Appliances <ArrowRight size={18} /></Link>
      </motion.div>
      <motion.div className="hero-tags" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }}>
        <span><Shirt size={15} /> Washing machines</span><span><Snowflake size={15} /> Refrigerators</span><span><Wind size={15} /> Air conditioners</span>
      </motion.div>
    </motion.div>
    <div className="hero-scroll" aria-hidden><span>SCROLL</span><i /></div>
  </section>;
}

function Services({ assets }) {
  const cards = [
    { to: '/repair/washing-machine', icon: Shirt, title: 'Washing Machine Repair', text: 'Front-load, top-load and semi-automatic machines — drum, motor, drainage, PCB and spin faults diagnosed at your home.', img: pick(assets, ['repair-services', 'washing-machines', 'banners'], [['washing', 'repair'], ['front-load'], ['washing']]) },
    { to: '/repair/refrigerator', icon: Snowflake, title: 'Refrigerator Repair', text: 'Not cooling, frost build-up, gas leaks, compressor and thermostat issues across single, double-door and side-by-side models.', img: pick(assets, ['refrigerators', 'repair-services', 'banners'], [['single-door'], ['double-door'], ['refrigerator']]) },
    { to: '/repair/air-conditioner', icon: Wind, title: 'Air Conditioner Repair', text: 'Split and window AC servicing, gas top-up, installation, uninstallation and cooling problems — indoor and outdoor units.', img: pick(assets, ['banners', 'air-conditioners'], [['ac-split-system'], ['modern split ac indoor'], ['split ac indoor']]) },
  ];
  return <section className="section" id="services">
    <div className="container">
      <Reveal className="section-head"><div><Eyebrow>OUR SERVICES</Eyebrow><h2>Repairs done right, <em>at your doorstep.</em></h2></div>
        <p>Book online in under two minutes. A technician reviews your request, calls to confirm, and arrives with the right tools to diagnose the problem.</p></Reveal>
      <div className="service-grid">
        {cards.map((c, i) => <Reveal key={c.to} delay={i * 0.1} className="service-card">
          <Link to={c.to} className="service-media"><Wipe delay={i * 0.12}>{c.img && c.img.height > c.img.width
            ? <><img src={c.img.thumb || c.img.file} alt="" aria-hidden className="media-backdrop" /><Img src={c.img.file} alt={c.img.alt || c.title} className="contain" /></>
            : <Img src={c.img?.file} alt={c.img?.alt || c.title} />}</Wipe><span className="service-icon"><c.icon size={20} /></span></Link>
          <div className="service-body"><span className="kicker">0{i + 1} / REPAIR</span><h3>{c.title}</h3><p>{c.text}</p>
            <Link to={c.to} className="link-arrow">Explore Service <ArrowUpRight size={16} /></Link></div>
        </Reveal>)}
      </div>
    </div>
  </section>;
}

function Categories({ assets }) {
  const { site } = useApp();
  // Live availability per category, straight from the inventory API.
  const { data: stock } = useData(() => get('/products', { availability: 'available', limit: 60 }), []);
  const counts = {};
  for (const p of stock?.items || []) { const k = p.category?.slug; if (!k) continue; counts[k] = counts[k] || { n: 0, demo: 0 }; counts[k].n++; if (p.is_demo) counts[k].demo++; }
  const pics = { 'washing-machines': pick(assets, 'washing-machines', [['front'], ['washing']]), refrigerators: pick(assets, 'refrigerators', [['double'], ['side'], ['refrigerator']]), 'air-conditioners': pick(assets, 'air-conditioners', [['split', 'indoor'], ['split']]) };
  return <section className="section section-alt">
    <div className="container">
      <Reveal className="section-head"><div><Eyebrow>PRE-OWNED APPLIANCES</Eyebrow><h2>Quality-checked. <em>Honestly priced.</em></h2></div>
        <p>Every listing states its condition, age where known, inspection status and any warranty — so you know exactly what you are buying.</p></Reveal>
      <div className="category-grid">
        {(site?.categories || []).map((c, i) => <Reveal key={c.slug} delay={i * 0.1}>
          <Link to={`/pre-owned/${c.slug}`} className="category-tile">
            <Wipe delay={i * 0.12} className="category-wipe"><Img src={c.image || pics[c.slug]?.file} alt={pics[c.slug]?.alt || c.name} /></Wipe>
            {counts[c.slug]?.n > 0 && <span className="stock-pill"><i /> <b><CountUp to={counts[c.slug].n} /></b> {counts[c.slug].demo === counts[c.slug].n ? 'demo listings' : 'available now'}</span>}
            <div className="category-shade" />
            <div className="category-text"><h3>{c.name.replace('Pre-Owned ', '')}</h3><p>{c.description}</p><span className="link-arrow">Shop now <ArrowUpRight size={16} /></span></div>
          </Link>
        </Reveal>)}
      </div>
    </div>
  </section>;
}

/** Photo unveils with a wipe as it scrolls into view. */
function Wipe({ children, delay = 0, className }) {
  return <motion.div className={cx('wipe', className)} initial={{ clipPath: 'inset(0 0 100% 0)' }} whileInView={{ clipPath: 'inset(0 0 0% 0)' }}
    viewport={{ once: true, margin: '-60px' }} transition={{ duration: 1.1, delay, ease: [0.65, 0, 0.35, 1] }}>{children}</motion.div>;
}

/** Number that counts up once when it first becomes visible. */
function CountUp({ to, duration = 1.2 }) {
  const ref = useRef(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let raf;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = t => { const k = Math.min(1, (t - t0) / (duration * 1000)); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, duration]);
  return <span ref={ref}>{n}</span>;
}

const WHY = [
  [Wrench, 'Experienced Technicians', 'Hands-on technicians who work on washing machines, refrigerators and ACs every day.'],
  [BadgeIndianRupee, 'Transparent Pricing', 'You get an estimate before any repair begins. No work starts without your approval.'],
  [ShieldCheck, 'Quality-Checked Appliances', 'Pre-owned units list their inspection status and condition grade clearly.'],
  [CalendarCheck, 'Convenient Booking', 'Book online, choose a preferred date and time slot, and track progress with your reference number.'],
  [Headphones, 'Customer Support', 'Reach us by phone, WhatsApp or the contact form for help with any booking or order.'],
  [Award, 'Reliable Service', 'Every job is recorded — notes, photos and status updates — so nothing gets lost.'],
];
function Why() {
  return <section className="section">
    <div className="container">
      <Reveal className="section-head center"><div><Eyebrow>WHY COOL LINE SYSTEM</Eyebrow><h2>Built on <em>care and clarity.</em></h2></div></Reveal>
      <div className="why-grid">{WHY.map(([I, t, d], i) => <Reveal key={t} delay={(i % 3) * 0.08} className="why-card"><span className="why-icon"><I size={22} /></span><h3>{t}</h3><p>{d}</p></Reveal>)}</div>
    </div>
  </section>;
}

const STEPS = [[Search, 'Select your appliance', 'Washing machine, refrigerator or air conditioner.'], [MessageSquareText, 'Describe your problem', 'Tell us what is happening — add a photo if you can.'], [CalendarCheck, 'Book a service', 'Pick a preferred date and time slot and get a reference number.'], [Headphones, 'Technician contacts you', 'We confirm the visit and assign a technician.'], [Hammer, 'Repair and payment', 'Approve the estimate, we fix it, and you pay after the work is done.']];
function HowItWorks() {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 75%', 'end 85%'] });
  const fill = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const [lit, setLit] = useState(-1);
  useEffect(() => fill.on('change', v => setLit(v <= 0.02 ? -1 : Math.min(STEPS.length - 1, Math.floor(v * (STEPS.length - 1) + 0.3)))), [fill]);
  return <section className="section section-alt how" ref={ref}>
    <div className="container">
      <Reveal className="section-head"><div><Eyebrow>HOW IT WORKS</Eyebrow><h2>From problem to <em>peace of mind.</em></h2></div><Link to="/book-repair" className="btn btn-primary">Start a booking <ArrowUpRight size={16} /></Link></Reveal>
      <div className="steps-wrap"><span className="steps-track" aria-hidden><motion.i style={{ scaleX: fill }} className="h" /><motion.i style={{ scaleY: fill }} className="v" /></span><ol className="steps">
        {STEPS.map(([I, t, d], i) => <Reveal as="li" key={t} delay={i * 0.08} className={cx(i <= lit && 'lit')}><span className="step-dot" aria-hidden /><span className="step-num">{String(i + 1).padStart(2, '0')}</span><I size={22} /><h3>{t}</h3><p>{d}</p></Reveal>)}</ol></div>
    </div>
  </section>;
}

function Featured() {
  const { data, loading } = useData(() => get('/products', { featured: 1, limit: 8 }), []);
  if (!loading && !data?.items?.length) return null;
  return <section className="section">
    <div className="container">
      <Reveal className="section-head"><div><Eyebrow>FEATURED PRODUCTS</Eyebrow><h2>Selected <em>pre-owned picks.</em></h2></div><Link to="/pre-owned" className="link-arrow">View all appliances <ArrowRight size={16} /></Link></Reveal>
      {data?.items?.some(p => p.is_demo) && <p className="demo-note">Listings marked <b>DEMO</b> are sample content to show how the store works — they are not real stock.</p>}
      {loading ? <Spinner /> : <div className="product-grid">{data.items.map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}</div>}
    </div>
  </section>;
}

function Testimonials() {
  const { data } = useData(() => get('/testimonials'), []);
  if (!data?.length) return null;
  return <section className="section section-alt">
    <div className="container">
      <Reveal className="section-head center"><div><Eyebrow>CUSTOMER TESTIMONIALS</Eyebrow><h2>What customers <em>say.</em></h2></div></Reveal>
      {data.some(t => t.is_demo) && <p className="demo-note center">Reviews marked <b>SAMPLE</b> are placeholders for layout only and are not from real customers.</p>}
      <div className="testimonial-grid">{data.slice(0, 6).map((t, i) => <Reveal key={t.id} delay={i * 0.08} className="testimonial">
        <Quote size={26} className="q" />
        {t.is_demo && <Badge tone="demo">SAMPLE</Badge>}
        <div className="stars" aria-label={`${t.rating} out of 5`}>{Array.from({ length: 5 }).map((_, k) => <Star key={k} size={15} fill={k < t.rating ? 'currentColor' : 'none'} />)}</div>
        {t.title && <h3>{t.title}</h3>}<p>{t.comment}</p><span className="who">— {t.author_name}</span>
      </Reveal>)}</div>
    </div>
  </section>;
}

function ServiceArea({ banner }) {
  const { data: areas } = useData(() => get('/service-areas'), []);
  const [pin, setPin] = useState('');
  const [result, setResult] = useState(null);
  const check = async e => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) return setResult({ error: 'Enter a 6-digit PIN code' });
    try { setResult(await get(`/service-areas/check/${pin}`)); } catch (err) { setResult({ error: err.message }); }
  };
  return <Parallax src={banner?.file || '/assets/banners/ac-split-system-generated.webp'} alt={banner?.alt || 'Appliances'} className="service-area">
    <div className="container area-inner">
      <Reveal><Eyebrow>SERVICE AREA</Eyebrow><h2>Serving <em>Hyderabad,</em> Telangana.</h2>
        <p>We currently serve the PIN codes listed below. Check yours before booking — we only accept visits in areas we can reliably cover.</p>
        <form className="pin-check" onSubmit={check}>
          <MapPin size={18} /><input inputMode="numeric" maxLength={6} placeholder="Enter your PIN code" value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setResult(null); }} aria-label="PIN code" />
          <button className="btn btn-primary btn-sm">Check</button>
        </form>
        <AnimatePresence>{result && <motion.div className={cx('pin-result', result.serviceable ? 'ok' : 'no')} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          {result.error ? result.error : result.serviceable ? <><CheckCircle2 size={16} /> Great — we serve {result.area.area} ({result.area.pincode}). <Link to={`/book-repair?pincode=${pin}`}>Book now →</Link></> : <>Sorry, {pin} is not in our service area yet. <Link to="/contact">Contact us</Link> to ask.</>}
        </motion.div>}</AnimatePresence>
      </Reveal>
      <Reveal delay={0.15} className="area-list">{(areas || []).map(a => <span key={a.pincode}>{a.area}<small>{a.pincode}</small></span>)}</Reveal>
    </div>
  </Parallax>;
}

export default function Home() {
  const { settings } = useApp();
  const assets = useAssets();
  const [intro, setIntro] = useState(() => !sessionStorage.getItem('cls-intro') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const done = () => { sessionStorage.setItem('cls-intro', '1'); setIntro(false); };
  const sections = settings.home_sections || {};
  const c = settings.company || {};
  // LocalBusiness structured data only when the admin has verified the business details.
  const jsonLd = settings.business_verified && !c.is_placeholder ? { '@context': 'https://schema.org', '@type': 'HomeAndConstructionBusiness', name: c.name, telephone: c.phone, email: c.email, address: { '@type': 'PostalAddress', streetAddress: c.address, addressLocality: 'Hyderabad', addressRegion: 'Telangana', addressCountry: 'IN' }, areaServed: 'Hyderabad', url: location.origin } : null;
  return <>
    <Seo title="Cool Line System | Appliance Repair & Pre-Owned Appliances in Hyderabad" description="Washing machine, refrigerator and AC repair at home in Hyderabad, plus quality-checked pre-owned appliances." jsonLd={jsonLd} />
    <AnimatePresence>{intro && <Intro onDone={done} />}</AnimatePresence>
    <Hero />
    <Services assets={assets} />
    <Categories assets={assets} />
    <Why />
    <HowItWorks />
    {sections.featured !== false && <Featured />}
    {sections.testimonials !== false && <Testimonials />}
    {sections.service_area !== false && <ServiceArea banner={pick(assets, 'banners', [['showroom'], ['store'], ['dark']])} />}
    <section className="section cta">
      <div className="container cta-inner"><Reveal><Eyebrow>NEED HELP TODAY?</Eyebrow><h2>Let's get your home <em>running cool.</em></h2>
        <div className="hero-cta center"><Link to="/book-repair" className="btn btn-primary btn-lg">Book a Repair <ArrowUpRight size={18} /></Link><Link to="/contact" className="btn btn-glass btn-lg">Contact Us</Link></div></Reveal></div>
    </section>
  </>;
}
