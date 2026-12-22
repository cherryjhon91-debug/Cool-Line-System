import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, Outlet } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X, ShoppingBag, User, ChevronDown, Wrench, Phone, Mail, MapPin, ArrowUpRight, Instagram, Facebook, Youtube, Twitter, MessageCircle, CalendarCheck, LayoutDashboard, HardHat } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { cx } from '../lib/format';

export function Logo({ small }) {
  return <Link to="/" className={cx('brand', small && 'small')} aria-label="Cool Line System home">
    <span className="brand-mark" aria-hidden>
      <svg viewBox="0 0 64 64"><path d="M32 12v40M14.7 22l34.6 20M14.7 42l34.6-20" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /><circle cx="32" cy="32" r="6" fill="currentColor" /></svg>
    </span>
    <span className="brand-text">COOL LINE <b>SYSTEM</b><small>REPAIR · RESTORE · RESELL</small></span>
  </Link>;
}

const REPAIR = [['/repair/washing-machine', 'Washing Machine Repair'], ['/repair/refrigerator', 'Refrigerator Repair'], ['/repair/air-conditioner', 'AC Repair & Service'], ['/track-booking', 'Track a Booking']];
const SHOP = [['/pre-owned', 'All Pre-Owned Appliances'], ['/pre-owned/washing-machines', 'Washing Machines'], ['/pre-owned/refrigerators', 'Refrigerators'], ['/pre-owned/air-conditioners', 'Air Conditioners']];

function Dropdown({ label, items, to }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return <div className={cx('nav-drop', open && 'open')} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
    <NavLink to={to} className="nav-link" onFocus={() => setOpen(true)}>{label} <ChevronDown size={14} /></NavLink>
    <AnimatePresence>{open && <motion.div className="nav-menu" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.18 }}>
      {items.map(([href, text]) => <Link key={href} to={href} onBlur={e => !e.currentTarget.parentElement.contains(e.relatedTarget) && setOpen(false)}>{text}<ArrowUpRight size={14} /></Link>)}
    </motion.div>}</AnimatePresence>
  </div>;
}

function Header() {
  const { user, cart } = useApp();
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMobile(false), [pathname]);
  useEffect(() => { const f = () => setScrolled(window.scrollY > 20); f(); window.addEventListener('scroll', f, { passive: true }); return () => window.removeEventListener('scroll', f); }, []);
  useEffect(() => { document.body.style.overflow = mobile ? 'hidden' : ''; }, [mobile]);
  // Cursor-follow glow on cards (CSS reads --mx / --my).
  useEffect(() => {
    const f = e => { const el = e.target.closest?.(".service-card, .product-card, .category-tile, .why-card"); if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); };
    document.addEventListener("pointermove", f, { passive: true }); return () => document.removeEventListener("pointermove", f);
  }, []);
  const accountLink = !user ? '/login' : user.role === 'customer' ? '/account' : user.role === 'technician' ? '/technician' : '/admin';
  const AccountIcon = user?.role === 'technician' ? HardHat : user && user.role !== 'customer' ? LayoutDashboard : User;
  return <header className={cx('site-header', scrolled && 'scrolled')}>
    <div className="container header-inner">
      <Logo />
      <nav className="main-nav" aria-label="Main">
        <NavLink to="/" end className="nav-link">Home</NavLink>
        <Dropdown label="Repair Services" items={REPAIR} to="/repair/washing-machine" />
        <Dropdown label="Pre-Owned Appliances" items={SHOP} to="/pre-owned" />
        <NavLink to="/about" className="nav-link">About Us</NavLink>
        <NavLink to="/contact" className="nav-link">Contact Us</NavLink>
      </nav>
      <div className="header-actions">
        <Link to={accountLink} className="icon-btn" aria-label={user ? 'My account' : 'Login'}><AccountIcon size={19} /><span className="hide-sm">{user ? user.name.split(' ')[0] : 'Login'}</span></Link>
        <Link to="/cart" className="icon-btn cart-btn" aria-label={`Cart, ${cart?.count || 0} items`}><ShoppingBag size={19} />{cart?.count > 0 && <i>{cart.count}</i>}</Link>
        <Link to="/book-repair" className="btn btn-primary btn-sm hide-md">Book a Service <ArrowUpRight size={15} /></Link>
        <button className="icon-btn menu-toggle" onClick={() => setMobile(m => !m)} aria-label="Menu" aria-expanded={mobile}>{mobile ? <X /> : <Menu />}</button>
      </div>
    </div>
    <AnimatePresence>{mobile && <motion.nav className="mobile-nav" aria-label="Mobile" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
      <NavLink to="/" end>Home</NavLink>
      <small>Repair Services</small>{REPAIR.map(([h, t]) => <NavLink key={h} to={h}>{t}</NavLink>)}
      <small>Pre-Owned Appliances</small>{SHOP.map(([h, t]) => <NavLink key={h} to={h}>{t}</NavLink>)}
      <small>Company</small><NavLink to="/about">About Us</NavLink><NavLink to="/contact">Contact Us</NavLink>
      <NavLink to={accountLink}>{user ? 'My Account' : 'Login / Register'}</NavLink>
      <Link to="/book-repair" className="btn btn-primary">Book a Service <ArrowUpRight size={16} /></Link>
    </motion.nav>}</AnimatePresence>
  </header>;
}

const SocialIcon = { instagram: Instagram, facebook: Facebook, youtube: Youtube, x: Twitter };

function Footer() {
  const { settings } = useApp();
  const c = settings.company || {};
  const socials = Object.entries(settings.social || {}).filter(([, v]) => v);
  return <footer className="site-footer">
    <div className="container footer-grid">
      <div className="footer-brand">
        <Logo />
        <p>{c.tagline || 'Repair · Restore · Resell'} — appliance repair and quality-checked pre-owned appliances in Hyderabad, Telangana.</p>
        {socials.length > 0 && <div className="socials">{socials.map(([k, v]) => { const I = SocialIcon[k] || ArrowUpRight; return <a key={k} href={v} target="_blank" rel="noopener noreferrer" aria-label={k}><I size={17} /></a>; })}</div>}
      </div>
      <div><h4>Repair Services</h4><Link to="/repair/washing-machine">Washing Machine Repair</Link><Link to="/repair/refrigerator">Refrigerator Repair</Link><Link to="/repair/air-conditioner">AC Repair & Service</Link><Link to="/book-repair">Book a Repair</Link><Link to="/track-booking">Track a Booking</Link></div>
      <div><h4>Pre-Owned</h4><Link to="/pre-owned/washing-machines">Washing Machines</Link><Link to="/pre-owned/refrigerators">Refrigerators</Link><Link to="/pre-owned/air-conditioners">Air Conditioners</Link><Link to="/cart">Cart</Link><Link to="/account">My Account</Link></div>
      <div className="footer-contact"><h4>Contact</h4>
        <a href={`tel:${(c.phone || '').replace(/\s/g, '')}`}><Phone size={15} /> {c.phone}</a>
        <a href={`mailto:${c.email}`}><Mail size={15} /> {c.email}</a>
        <span><MapPin size={15} /> {c.address}</span>
        {c.hours && <span><CalendarCheck size={15} /> {c.hours}</span>}
        {c.is_placeholder && <span className="placeholder-note">Placeholder contact details — update in Admin → Website Content.</span>}
      </div>
    </div>
    <div className="container footer-bottom">
      <span>© {new Date().getFullYear()} {c.name || 'Cool Line System'}. All rights reserved.</span>
      <nav><Link to="/privacy-policy">Privacy Policy</Link><Link to="/terms">Terms & Conditions</Link><Link to="/image-credits">Image Credits</Link><Link to="/staff-login">Staff Login</Link></nav>
    </div>
  </footer>;
}

function Toasts() {
  const { toasts } = useApp();
  return <div className="toasts" aria-live="polite">
    <AnimatePresence>{toasts.map(t => <motion.div key={t.id} className={cx('toast', `toast-${t.type}`)} initial={{ opacity: 0, y: 20, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }}>{t.message}</motion.div>)}</AnimatePresence>
  </div>;
}

function MobileBar() {
  const { settings } = useApp();
  const { pathname } = useLocation();
  if (pathname.startsWith('/book-repair') || pathname.startsWith('/checkout')) return null;
  const wa = settings.whatsapp?.number;
  return <div className="mobile-bar">
    <a href={`tel:${(settings.company?.phone || '').replace(/\s/g, '')}`} className="btn btn-ghost"><Phone size={16} /> Call</a>
    {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(settings.whatsapp.message || '')}`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost"><MessageCircle size={16} /> WhatsApp</a>}
    <Link to="/book-repair" className="btn btn-primary"><Wrench size={16} /> Book a Service</Link>
  </div>;
}

export default function Layout() {
  const location = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [location.pathname]);
  return <div className="site">
    <a href="#main" className="skip-link">Skip to content</a>
    <Header />
    <AnimatePresence mode="wait">
      <motion.main id="main" key={location.pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
        <Outlet />
      </motion.main>
    </AnimatePresence>
    <Footer />
    <MobileBar />
    <Toasts />
  </div>;
}

export { Toasts };
