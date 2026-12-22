import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart, ShoppingBag, ShieldCheck, ChevronLeft, ChevronRight, ZoomIn, X, BadgeCheck, MapPin } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Img, DemoBadge, Badge } from './ui';
import { inr, cx } from '../lib/format';

export function ProductCard({ p, index = 0 }) {
  const { addToCart, toggleWishlist, wishlist } = useApp();
  const saved = wishlist.has(p.id);
  const soldOut = p.status !== 'available' || p.stock < 1;
  return <motion.article className="product-card" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.55, delay: Math.min(index, 8) * 0.06 }}>
    <Link to={`/product/${p.slug}`} className="product-media" aria-label={p.name}>
      <Img src={p.image?.thumb_url || p.image?.url} alt={p.image?.alt || p.name} />
      <div className="product-flags">
        {p.is_demo && <DemoBadge />}
        {soldOut && <Badge tone="grey">{p.status === 'sold' ? 'SOLD' : p.status === 'reserved' ? 'RESERVED' : 'OUT OF STOCK'}</Badge>}
      </div>
    </Link>
    <button className={cx('wish-btn', saved && 'on')} onClick={() => toggleWishlist(p)} aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}><Heart size={17} fill={saved ? 'currentColor' : 'none'} /></button>
    <div className="product-body">
      <div className="product-meta"><span>{p.brand}{p.model ? ` · ${p.model}` : ''}</span><span className={cx('cond', `cond-${p.condition.replace(/\s/g, '').toLowerCase()}`)}><i />{p.condition}</span></div>
      <h3><Link to={`/product/${p.slug}`}>{p.name}</Link></h3>
      <div className="product-chips">{p.subtype && <span>{p.subtype}</span>}{p.capacity_label && <span>{p.capacity_label}</span>}{p.inspection_status === 'Passed' && <span className="ok"><BadgeCheck size={12} /> Inspected</span>}</div>
      <div className="price-row">
        <div><b>{inr(p.price)}</b>{p.reference_price && <del title="Verified reference price">{inr(p.reference_price)}</del>}</div>
        {p.reference_price && <span className="save">{Math.round((1 - p.price / p.reference_price) * 100)}% below new</span>}
      </div>
      <div className="product-foot">
        <span>{p.warranty_months ? <><ShieldCheck size={13} /> {p.warranty_months}-mo warranty</> : <><MapPin size={13} /> {p.location}</>}</span>
        <div className="product-actions">
          <Link to={`/product/${p.slug}`} className="btn btn-ghost btn-xs">View Details</Link>
          {!soldOut && <button className="btn btn-primary btn-xs" onClick={() => addToCart(p)} aria-label={`Add ${p.name} to cart`}><ShoppingBag size={14} /></button>}
        </div>
      </div>
    </div>
  </motion.article>;
}

/** Gallery with hover zoom (lens), thumbnails, keyboard nav and a full-screen lightbox. */
export function Gallery({ images, name }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(null);
  const [lightbox, setLightbox] = useState(false);
  const list = images?.length ? images : [null];
  const cur = list[i];
  const go = d => setI(x => (x + d + list.length) % list.length);
  useEffect(() => {
    if (!lightbox) return;
    const k = e => { if (e.key === 'Escape') setLightbox(false); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  });
  const onMove = e => {
    const r = e.currentTarget.getBoundingClientRect();
    setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };
  return <div className="gallery">
    <div className="gallery-main" onMouseMove={onMove} onMouseLeave={() => setZoom(null)} onClick={() => cur && setLightbox(true)}>
      <AnimatePresence mode="wait">
        <motion.div key={i} className="gallery-frame" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <Img src={cur?.url} alt={cur?.alt || name} eager style={zoom ? { transform: 'scale(2.1)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined} />
        </motion.div>
      </AnimatePresence>
      {cur && <span className="zoom-hint"><ZoomIn size={14} /> <span className="mouse">Hover to zoom · click to enlarge</span><span className="touch">Tap to enlarge</span></span>}
      {list.length > 1 && <><button className="gal-nav prev" onClick={e => { e.stopPropagation(); go(-1); }} aria-label="Previous image"><ChevronLeft /></button>
        <button className="gal-nav next" onClick={e => { e.stopPropagation(); go(1); }} aria-label="Next image"><ChevronRight /></button></>}
    </div>
    {list.length > 1 && <div className="thumbs" role="tablist">
      {list.map((im, k) => <button key={im?.id || k} className={cx(k === i && 'active')} onClick={() => setI(k)} role="tab" aria-selected={k === i} aria-label={`Image ${k + 1}`}><Img src={im?.thumb_url || im?.url} alt="" /></button>)}
    </div>}
    <AnimatePresence>{lightbox && <motion.div className="lightbox" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setLightbox(false)}>
      <button className="lb-close" aria-label="Close"><X /></button>
      <motion.img key={i} src={cur.url} alt={cur.alt || name} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={e => e.stopPropagation()} />
      {list.length > 1 && <><button className="gal-nav prev" onClick={e => { e.stopPropagation(); go(-1); }} aria-label="Previous"><ChevronLeft /></button><button className="gal-nav next" onClick={e => { e.stopPropagation(); go(1); }} aria-label="Next"><ChevronRight /></button></>}
      <span className="lb-count">{i + 1} / {list.length}</span>
    </motion.div>}</AnimatePresence>
  </div>;
}
