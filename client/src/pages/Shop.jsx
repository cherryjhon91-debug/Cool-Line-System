import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, Search, X, PackageSearch } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, PageHero, Spinner, Empty, useData } from '../components/ui';
import { ProductCard } from '../components/Product';
import { get } from '../lib/api';
import { useAssets, pick } from '../lib/assets';
import { cx } from '../lib/format';

const CAT_COPY = {
  'washing-machines': { title: 'Pre-Owned Washing Machines in Hyderabad', sub: 'Front-load, top-load and semi-automatic washing machines with stated condition and inspection status.', img: ['washing-machines', [['front'], ['washing']]] },
  refrigerators: { title: 'Second-Hand Refrigerators in Hyderabad', sub: 'Single-door, double-door, side-by-side and French-door refrigerators.', img: ['banners', [['french'], ['refrigerator']]] },
  'air-conditioners': { title: 'Used ACs for Sale in Hyderabad', sub: 'Split, window and inverter air conditioners with indoor and outdoor units.', img: ['banners', [['split'], ['ac']]] },
};

export default function Shop() {
  const { category } = useParams();
  const { site } = useApp();
  const assets = useAssets();
  const [sp, setSp] = useSearchParams();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(sp.get('search') || '');
  const q = Object.fromEntries(sp.entries());
  const query = { ...q, category, limit: 24 };
  const { data, loading, error } = useData(() => get('/products', query), [category, sp.toString()]);
  const { data: facets } = useData(() => get('/products/facets', { category }), [category]);
  const cat = site?.categories?.find(c => c.slug === category);
  const copy = CAT_COPY[category] || { title: 'Pre-Owned Appliances in Hyderabad', sub: 'Quality-checked second-hand washing machines, refrigerators and air conditioners.', img: ['banners', [['showroom'], ['store'], ['dark']]] };
  const banner = pick(assets, copy.img[0], copy.img[1]) || pick(assets, 'hero', [[]]);

  const setParams = obj => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(obj)) { if (v === '' || v == null || (Array.isArray(v) && !v.length)) n.delete(k); else n.set(k, Array.isArray(v) ? v.join(',') : v); }
    n.delete('page'); setSp(n, { replace: true });
  };
  const setParam = (k, v) => setParams({ [k]: v });
  const listParam = k => (sp.get(k) || '').split(',').filter(Boolean);
  const toggle = (k, v) => { const l = listParam(k); setParam(k, l.includes(v) ? l.filter(x => x !== v) : [...l, v]); };
  const activeCount = ['brand', 'subtype', 'condition', 'location', 'min_price', 'max_price', 'min_capacity', 'max_capacity'].filter(k => sp.get(k)).length + (sp.get('availability') && sp.get('availability') !== 'available' ? 1 : 0);
  const capUnit = category === 'washing-machines' ? 'kg' : category === 'refrigerators' ? 'L' : category === 'air-conditioners' ? 'Ton' : '';

  const Check = ({ k, v, label }) => <label className="check"><input type="checkbox" checked={listParam(k).includes(v)} onChange={() => toggle(k, v)} /><span>{label || v}</span></label>;
  const filters = <div className="filters">
    <div className="filter-head"><h3>Filters</h3>{activeCount > 0 && <button className="link" onClick={() => { setSp(search ? { search } : {}, { replace: true }); }}>Clear all</button>}<button className="icon-btn show-sm" onClick={() => setDrawer(false)} aria-label="Close filters"><X /></button></div>
    {!category && <fieldset><legend>Category</legend>{site?.categories?.map(c => <Link key={c.slug} className="filter-link" to={`/pre-owned/${c.slug}`}>{c.name.replace('Pre-Owned ', '')}</Link>)}</fieldset>}
    <fieldset><legend>Availability</legend>
      {[['available', 'In stock'], ['all', 'Include sold & reserved'], ['sold', 'Sold only']].map(([v, l]) => <label key={v} className="check"><input type="radio" name="avail" checked={(sp.get('availability') || 'available') === v} onChange={() => setParam('availability', v === 'available' ? '' : v)} /><span>{l}</span></label>)}
    </fieldset>
    <fieldset><legend>Price (₹)</legend><div className="range-row">
      <input key={'mn'+(sp.get('min_price')||'')} type="number" inputMode="numeric" placeholder={facets?.min_price ? `Min ${facets.min_price}` : 'Min'} defaultValue={sp.get('min_price') || ''} onBlur={e => setParam('min_price', e.target.value)} aria-label="Minimum price" />
      <span>–</span><input key={'mx'+(sp.get('max_price')||'')} type="number" inputMode="numeric" placeholder={facets?.max_price ? `Max ${facets.max_price}` : 'Max'} defaultValue={sp.get('max_price') || ''} onBlur={e => setParam('max_price', e.target.value)} aria-label="Maximum price" /></div>
      <div className="chip-row tight">{[[0, 10000], [10000, 20000], [20000, 40000], [40000, '']].map(([a, b]) => <button key={a} className="chip-btn" onClick={() => setParams({ min_price: a || '', max_price: b })}>{b ? `₹${a / 1000}k–${b / 1000}k` : `₹${a / 1000}k+`}</button>)}</div>
    </fieldset>
    {facets?.subtypes?.length > 0 && <fieldset><legend>Appliance type</legend>{facets.subtypes.map(v => <Check key={v} k="subtype" v={v} />)}</fieldset>}
    {facets?.brands?.length > 0 && <fieldset><legend>Brand</legend>{facets.brands.map(v => <Check key={v} k="brand" v={v} />)}</fieldset>}
    {category && <fieldset><legend>Capacity ({capUnit})</legend><div className="range-row">
      <input type="number" step="0.5" placeholder="Min" defaultValue={sp.get('min_capacity') || ''} onBlur={e => setParam('min_capacity', e.target.value)} aria-label="Minimum capacity" /><span>–</span>
      <input type="number" step="0.5" placeholder="Max" defaultValue={sp.get('max_capacity') || ''} onBlur={e => setParam('max_capacity', e.target.value)} aria-label="Maximum capacity" /></div></fieldset>}
    <fieldset><legend>Condition</legend>{(facets?.conditions || []).map(v => <Check key={v} k="condition" v={v} />)}</fieldset>
    {facets?.locations?.length > 0 && <fieldset><legend>Location</legend>{facets.locations.map(v => <Check key={v} k="location" v={v} />)}</fieldset>}
  </div>;

  const pages = data?.pages || 1, page = Number(sp.get('page') || 1);
  return <>
    <Seo title={`${copy.title} | Cool Line System`} description={copy.sub} image={banner?.file} />
    <PageHero compact eyebrow="PRE-OWNED APPLIANCES" title={copy.title} sub={copy.sub} image={banner?.file} alt={banner?.alt} />
    <section className="section shop">
      <div className="container">
        <div className="cat-tabs">
          <Link to="/pre-owned" className={cx(!category && 'active')}>All</Link>
          {site?.categories?.map(c => <Link key={c.slug} to={`/pre-owned/${c.slug}`} className={cx(category === c.slug && 'active')}>{c.name.replace('Pre-Owned ', '')}</Link>)}
        </div>
        <div className="shop-toolbar">
          <form className="search-box" onSubmit={e => { e.preventDefault(); setParam('search', search.trim()); }}>
            <Search size={17} /><input placeholder="Search brand, model or type…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search products" />
            {search && <button type="button" onClick={() => { setSearch(''); setParam('search', ''); }} aria-label="Clear search"><X size={15} /></button>}
          </form>
          <button className="btn btn-ghost show-sm" onClick={() => setDrawer(true)}><SlidersHorizontal size={16} /> Filters{activeCount ? ` (${activeCount})` : ''}</button>
          <select value={sp.get('sort') || ''} onChange={e => setParam('sort', e.target.value)} aria-label="Sort">
            <option value="">Recommended</option><option value="newest">Newest first</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option>
          </select>
        </div>
        <div className="shop-layout">
          <aside className={cx('filter-panel', drawer && 'open')}>{filters}</aside>
          {drawer && <div className="drawer-shade" onClick={() => setDrawer(false)} />}
          <div>
            <div className="result-line">{loading ? 'Loading…' : `${data?.total ?? 0} appliance${data?.total === 1 ? '' : 's'}`}{cat && <span> in {cat.name}</span>}</div>
            {data?.items?.some(p => p.is_demo) && <p className="demo-note">Listings marked <b>DEMO</b> are sample content to demonstrate the store. They are not real stock, and their photos are representative images.</p>}
            {error ? <Empty icon={PackageSearch} title="Could not load products">{error.message}</Empty>
              : loading ? <Spinner /> : data.items.length === 0 ? <Empty icon={PackageSearch} title="No appliances match these filters">Try removing a filter, or <Link to="/contact">tell us what you are looking for</Link>.</Empty>
                : <div className="product-grid">{data.items.map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}</div>}
            {pages > 1 && <div className="pager">{Array.from({ length: pages }).map((_, i) => <button key={i} className={cx(page === i + 1 && 'active')} onClick={() => { const n = new URLSearchParams(sp); n.set('page', i + 1); setSp(n); window.scrollTo({ top: 300, behavior: 'smooth' }); }}>{i + 1}</button>)}</div>}
          </div>
        </div>
      </div>
    </section>
  </>;
}
