import React, { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ShoppingBag, Zap, Heart, MessageCircle, ShieldCheck, Truck, ClipboardCheck, MapPin, Star, AlertTriangle, ChevronRight, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Spinner, Empty, DemoBadge, Badge, Reveal, useData } from '../components/ui';
import { Gallery, ProductCard } from '../components/Product';
import { get } from '../lib/api';
import { inr, ageLabel, cx } from '../lib/format';

export default function ProductDetail() {
  const { slug } = useParams();
  const nav = useNavigate();
  const { addToCart, toggleWishlist, wishlist, settings } = useApp();
  const { data, loading, error } = useData(() => get(`/products/${slug}`), [slug]);
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="container section"><Spinner /></div>;
  if (error) return <div className="container section"><Empty icon={AlertTriangle} title="Product not found"><Link to="/pre-owned">Browse all appliances</Link></Empty></div>;
  const { product: p, related, reviews } = data;
  const available = p.status === 'available' && p.stock > 0;
  const wa = settings.whatsapp?.number;
  const waText = encodeURIComponent(`Hi Cool Line System, I'm interested in ${p.brand} ${p.name}${p.model ? ` (${p.model})` : ''} — ${location.href}`);
  const buyNow = async () => { setBusy(true); const ok = await addToCart(p, 1, { silent: true }); setBusy(false); if (ok) nav('/checkout'); };
  const jsonLd = !p.is_demo ? { '@context': 'https://schema.org', '@type': 'Product', name: `${p.brand} ${p.name}`, brand: { '@type': 'Brand', name: p.brand }, model: p.model, image: p.images.map(i => location.origin + i.url), itemCondition: 'https://schema.org/UsedCondition', offers: { '@type': 'Offer', priceCurrency: 'INR', price: p.price, availability: available ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' } } : null;
  const specRows = Object.entries(p.specs || {});
  return <>
    <Seo title={p.seo_title || `${p.brand} ${p.name} (Pre-Owned) | Cool Line System Hyderabad`} description={p.seo_description || `${p.condition} condition ${p.brand} ${p.name} for ${inr(p.price)} in ${p.location}.`} image={p.image?.url} jsonLd={jsonLd} />
    <div className="container crumbs"><Link to="/">Home</Link><ChevronRight size={13} /><Link to="/pre-owned">Pre-Owned</Link><ChevronRight size={13} /><Link to={`/pre-owned/${p.category.slug}`}>{p.category.name.replace('Pre-Owned ', '')}</Link><ChevronRight size={13} /><span>{p.name}</span></div>
    <section className="container pdp">
      <div className="pdp-gallery"><Gallery images={p.images} name={p.name} />
        {p.is_demo && <p className="demo-note"><b>DEMO LISTING.</b> Sample content to demonstrate the store — not real stock. Photos are representative images, not this unit.</p>}</div>
      <div className="pdp-info">
        <div className="pdp-badges">{p.is_demo && <DemoBadge />}<Badge>{p.subtype || p.category.name}</Badge>
          {!available && <Badge tone="grey">{p.status === 'sold' ? 'SOLD' : p.status === 'reserved' ? 'RESERVED' : 'OUT OF STOCK'}</Badge>}</div>
        <span className="pdp-brand">{p.brand}{p.model && <> · Model {p.model}</>}</span>
        <h1>{p.name}</h1>
        {p.rating && <div className="stars"><Star size={15} fill="currentColor" /> {p.rating.average} · {p.rating.count} review{p.rating.count > 1 ? 's' : ''}</div>}
        <div className="pdp-price"><b>{inr(p.price)}</b>{p.reference_price && <><del>{inr(p.reference_price)}</del><span className="save">{Math.round((1 - p.price / p.reference_price) * 100)}% below verified new price</span></>}</div>
        <div className="pdp-facts">
          <div><span>Condition</span><b className={cx('cond', `cond-${p.condition.replace(/\s/g, '').toLowerCase()}`)}><i />{p.condition}</b></div>
          {p.capacity_label && <div><span>Capacity</span><b>{p.capacity_label}</b></div>}
          {p.age_months != null && <div><span>Age</span><b>{ageLabel(p.age_months)}</b></div>}
          {p.energy_rating && <div><span>Energy rating</span><b>{p.energy_rating}</b></div>}
          <div><span>Availability</span><b>{available ? `In stock${p.stock > 1 ? ` (${p.stock})` : ''}` : 'Not available'}</b></div>
          <div><span>Location</span><b>{p.location}</b></div>
        </div>
        <div className="pdp-actions">
          <button className="btn btn-primary btn-lg" disabled={!available || busy} onClick={() => addToCart(p)}><ShoppingBag size={18} /> Add to Cart</button>
          <button className="btn btn-glass btn-lg" disabled={!available || busy} onClick={buyNow}><Zap size={18} /> Buy Now</button>
          <button className={cx('icon-btn big', wishlist.has(p.id) && 'on')} onClick={() => toggleWishlist(p)} aria-label="Wishlist"><Heart size={19} fill={wishlist.has(p.id) ? 'currentColor' : 'none'} /></button>
        </div>
        <div className="pdp-enquire">
          {wa ? <a className="btn btn-ghost" href={`https://wa.me/${wa}?text=${waText}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} /> Enquire on WhatsApp</a>
            : <a className="btn btn-ghost" href={`tel:${(settings.company?.phone || '').replace(/\s/g, '')}`}><Phone size={17} /> Call to enquire</a>}
          <Link className="btn btn-ghost" to={`/contact?subject=${encodeURIComponent(`Enquiry: ${p.brand} ${p.name}`)}`}>Send an enquiry</Link>
        </div>
        <div className="pdp-cards">
          <div className="info-card"><ClipboardCheck size={18} /><div><b>Inspection: {p.inspection_status}</b><p>{p.inspection_notes || (p.inspection_status === 'Passed' ? 'Checked by our technicians before listing.' : 'Inspection details will be added before sale.')}</p></div></div>
          <div className="info-card"><ShieldCheck size={18} /><div><b>{p.warranty_months ? `${p.warranty_months}-month warranty` : 'No warranty'}</b><p>{p.warranty_terms || (p.warranty_months ? 'Warranty terms are provided with the invoice.' : 'This unit is sold without a warranty.')}</p></div></div>
          <div className="info-card"><Truck size={18} /><div><b>Delivery</b><p>{p.delivery_info || settings.delivery?.info}</p></div></div>
        </div>
      </div>
    </section>

    <section className="container section pdp-details">
      <div>
        <h2>Description</h2><p className="prose">{p.description || 'No description yet.'}</p>
        <h2>Specifications</h2>
        <table className="spec-table"><tbody>
          {[['Brand', p.brand], ['Model', p.model], ['Type', p.subtype], ['Capacity', p.capacity_label], ['Condition', p.condition], ['Energy rating', p.energy_rating], ['Age', ageLabel(p.age_months)], ['Inspection status', p.inspection_status]]
            .concat(specRows.filter(([k]) => !['Brand', 'Model', 'Type', 'Capacity'].includes(k))).filter(([, v]) => v != null && v !== '').map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}
        </tbody></table>
      </div>
      <div>
        <h2>Reviews</h2>
        {reviews.length ? reviews.map(r => <div key={r.id} className="review"><div className="stars">{Array.from({ length: 5 }).map((_, k) => <Star key={k} size={13} fill={k < r.rating ? 'currentColor' : 'none'} />)}</div>{r.title && <b>{r.title}</b>}<p>{r.comment}</p><small>— {r.author_name}</small></div>)
          : <p className="muted">No reviews yet. Only customers who bought this product can review it.</p>}
        <div className="info-card"><MapPin size={18} /><div><b>See it in person</b><p>Want to inspect the appliance before buying? <Link to="/contact">Contact us</Link> to arrange a visit.</p></div></div>
      </div>
    </section>

    {related.length > 0 && <section className="section section-alt"><div className="container"><Reveal className="section-head"><h2>You may also <em>like</em></h2></Reveal>
      <div className="product-grid">{related.map((r, i) => <ProductCard key={r.id} p={r} index={i} />)}</div></div></section>}
  </>;
}
