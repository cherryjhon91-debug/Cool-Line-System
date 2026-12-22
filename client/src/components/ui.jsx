import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { Loader2, ImageOff, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { cx } from '../lib/format';

/** Per-page SEO: title, description, Open Graph, canonical and optional JSON-LD. Admin overrides win. */
export function Seo({ title, description, image, jsonLd }) {
  const { site } = useApp();
  const { pathname } = useLocation();
  const override = site?.seo?.find(s => s.path === pathname);
  const t = override?.title || title || 'Cool Line System';
  const d = override?.description || description || '';
  const img = override?.og_image || image || '/assets/hero/hero-showroom-warm-generated.webp';
  useEffect(() => {
    document.title = t;
    const set = (sel, attr, key, val) => {
      let el = document.head.querySelector(sel);
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
      el.setAttribute('content', val);
    };
    set('meta[name="description"]', 'name', 'description', d);
    set('meta[property="og:title"]', 'property', 'og:title', t);
    set('meta[property="og:description"]', 'property', 'og:description', d);
    set('meta[property="og:image"]', 'property', 'og:image', new URL(img, location.origin).href);
    set('meta[property="og:url"]', 'property', 'og:url', location.origin + pathname);
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
    link.href = location.origin + pathname;
    let script = document.getElementById('jsonld');
    if (jsonLd) {
      if (!script) { script = document.createElement('script'); script.type = 'application/ld+json'; script.id = 'jsonld'; document.head.appendChild(script); }
      script.textContent = JSON.stringify(jsonLd);
    } else script?.remove();
  }, [t, d, img, pathname, jsonLd]);
  return null;
}

/** Lazy image with blur-up and a non-broken fallback state. */
export function Img({ src, alt, className, eager, sizes, style, onLoad, fetchPriority, ...rest }) {
  const [state, setState] = useState('loading');
  const imgRef = useRef(null);
  // A cached/preloaded image can finish before React attaches onLoad, so check on mount too.
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete) setState(el.naturalWidth > 0 ? 'loaded' : 'error'); else setState('loading');
  }, [src]);
  if (!src || state === 'error') return <div className={cx('img-fallback', className)} style={style} role="img" aria-label={alt}><ImageOff size={22} /><span>Photo coming soon</span></div>;
  return <img ref={imgRef} src={src} alt={alt} className={cx('img', state === 'loaded' && 'is-loaded', className)} style={style} loading={eager ? 'eager' : 'lazy'} decoding="async" sizes={sizes}
    onLoad={e => { setState('loaded'); onLoad?.(e); }} onError={() => setState('error')} {...(fetchPriority ? { fetchpriority: fetchPriority } : {})} {...rest} />;
}

/** Scroll-triggered reveal. */
export function Reveal({ children, delay = 0, y = 28, className, as = 'div' }) {
  const M = motion[as];
  return <M className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}>{children}</M>;
}

/** Parallax image band */
export function Parallax({ src, alt, children, className, strength = 80 }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [-strength, strength]);
  return <section ref={ref} className={cx('parallax', className)}>
    <motion.div className="parallax-media" style={{ y }}><Img src={src} alt={alt} /></motion.div>
    <div className="parallax-shade" />
    <div className="parallax-content">{children}</div>
  </section>;
}

export const Spinner = ({ label = 'Loading…', inline }) => <div className={cx('spinner', inline && 'inline')} role="status"><Loader2 className="spin" size={inline ? 16 : 26} /><span>{label}</span></div>;
export const Empty = ({ icon: Icon, title, children }) => <div className="empty-state">{Icon && <Icon size={30} />}<h3>{title}</h3>{children && <div className="muted">{children}</div>}</div>;
export const Badge = ({ tone = 'blue', children, className }) => <span className={cx('badge', `badge-${tone}`, className)}>{children}</span>;
export const DemoBadge = ({ text = 'DEMO LISTING' }) => <span className="badge badge-demo" title="Sample content — not real stock">{text}</span>;

export function Eyebrow({ children }) { return <div className="eyebrow"><span />{children}</div>; }

export function PageHero({ eyebrow, title, sub, image, alt, children, compact }) {
  return <section className={cx('page-hero', compact && 'compact')}>
    {image && <div className="page-hero-media"><Img src={image} alt={alt || ''} eager /></div>}
    <div className="page-hero-shade" />
    <div className="container page-hero-inner">
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h1>{title}</h1>
        {sub && <p className="lead">{sub}</p>}
        {children}
      </motion.div>
    </div>
  </section>;
}

// ---- forms ---------------------------------------------------------------------
export function Field({ label, error, hint, children, className, required }) {
  return <label className={cx('field', error && 'has-error', className)}>
    <span className="field-label">{label}{required && <i aria-hidden> *</i>}</span>
    {children}
    {error ? <span className="field-error" role="alert">{Array.isArray(error) ? error[0] : error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
  </label>;
}

/** Form state helper with server-side field errors. */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const bind = (name, { type } = {}) => ({
    name, value: type === 'checkbox' ? undefined : (values[name] ?? ''), checked: type === 'checkbox' ? !!values[name] : undefined,
    onChange: e => { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setValues(s => ({ ...s, [name]: v })); if (errors[name]) setErrors(x => ({ ...x, [name]: undefined })); },
  });
  const run = useCallback(async fn => {
    setBusy(true); setErrors({});
    try { return await fn(values); }
    catch (e) { setErrors({ ...(e.details || {}), _form: e.message }); throw e; }
    finally { setBusy(false); }
  }, [values]);
  return { values, setValues, errors, setErrors, bind, busy, run };
}

export function FormError({ error }) { return error ? <div className="form-error" role="alert">{error}</div> : null; }

/** Simple async data hook */
export function useData(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const reload = useCallback(() => {
    setState(s => ({ ...s, loading: true }));
    return Promise.resolve(fn()).then(data => setState({ data, error: null, loading: false }), error => setState({ data: null, error, loading: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload, setData: data => setState(s => ({ ...s, data })) };
}

/** Booking / order progress timeline */
export function StatusTimeline({ steps, current, history = [] }) {
  const idx = steps.findIndex(s => s.code === current);
  const cancelled = current === 'cancelled' || current === 'Cancelled';
  return <ol className="timeline">
    {steps.filter(s => !(s.code === 'cancelled' || s.code === 'Cancelled') || cancelled).map((s, i) => {
      const done = cancelled ? s.code === current : i <= idx;
      const when = [...history].reverse().find(h => h.status === s.code);
      return <li key={s.code} className={cx(done && 'done', s.code === current && 'current', cancelled && s.code === current && 'cancelled')}>
        <span className="dot">{done && <Check size={12} />}</span>
        <div><b>{s.label}</b>{when && <small>{new Date(when.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{when.note ? ` — ${when.note}` : ''}</small>}</div>
      </li>;
    })}
  </ol>;
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-backdrop" onClick={onClose}>
    <motion.div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title} initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close">×</button></div>
      {children}
    </motion.div>
  </div>;
}

/** Wraps content whose .table elements should turn into labelled cards on phones:
 *  copies each column heading onto its cells as data-label (read by CSS). */
export function CardTables({ className, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const label = () => el.querySelectorAll('table.table').forEach(t => {
      const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
      t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { const l = heads[i] || ''; if (td.getAttribute('data-label') !== l) td.setAttribute('data-label', l); }));
    });
    label();
    const mo = new MutationObserver(label); mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
