import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Upload, Image as ImageIcon, Search, Star, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Field, useForm, FormError, Modal, Spinner, Empty, useData, Badge, DemoBadge, Img } from '../components/ui';
import { api, get, post, put, patch, del } from '../lib/api';
import { inr, cx } from '../lib/format';
import { Control, coerce } from './kit';

const CONDITIONS = ['Like New', 'Excellent', 'Very Good', 'Good', 'Fair'];
const FIELDS = cats => [
  { name: 'name', label: 'Product name', wide: true },
  { name: 'category_id', label: 'Category', type: 'select', options: cats.map(c => [c.id, c.name]) },
  { name: 'brand', label: 'Brand' }, { name: 'model', label: 'Model number' },
  { name: 'subtype', label: 'Appliance type', placeholder: 'Front Load / Split AC / Double Door…' },
  { name: 'capacity_label', label: 'Capacity label', placeholder: '7 kg / 253 L / 1.5 Ton' }, { name: 'capacity_value', label: 'Capacity (number, for filters)', type: 'number', step: '0.1', optional: true },
  { name: 'price', label: 'Selling price (₹)', type: 'number' }, { name: 'reference_price', label: 'Reference new price (₹)', type: 'number', optional: true },
  { name: 'reference_price_verified', label: 'Reference price verified (shown publicly)', type: 'checkbox' },
  { name: 'condition', label: 'Condition', type: 'select', options: CONDITIONS },
  { name: 'energy_rating', label: 'Energy rating', placeholder: '3 Star' }, { name: 'energy_rating_verified', label: 'Energy rating verified (shown publicly)', type: 'checkbox' },
  { name: 'age_months', label: 'Age (months)', type: 'number', optional: true },
  { name: 'inspection_status', label: 'Inspection status', type: 'select', options: ['Pending', 'Passed', 'Needs Attention'] },
  { name: 'inspection_notes', label: 'Inspection notes', type: 'textarea', wide: true },
  { name: 'warranty_months', label: 'Warranty (months, blank = none)', type: 'number', optional: true }, { name: 'warranty_terms', label: 'Warranty terms', type: 'textarea' },
  { name: 'delivery_info', label: 'Delivery information', type: 'textarea' }, { name: 'location', label: 'Location' },
  { name: 'description', label: 'Description', type: 'textarea', rows: 4, wide: true },
  { name: 'stock', label: 'Stock', type: 'number' }, { name: 'sku', label: 'SKU' },
  { name: 'status', label: 'Status', type: 'select', options: ['available', 'reserved', 'sold', 'hidden'] },
  { name: 'is_featured', label: 'Featured on homepage', type: 'checkbox' }, { name: 'is_demo', label: 'Demo listing (not real stock)', type: 'checkbox' },
  { name: 'seo_title', label: 'SEO title', hint: 'Max 70 characters' }, { name: 'seo_description', label: 'SEO description', hint: 'Max 170 characters' },
];

function ProductForm({ product, cats, onDone }) {
  const { toast } = useApp();
  const fields = FIELDS(cats);
  const init = product ? Object.fromEntries(fields.map(fd => [fd.name, fd.name === 'category_id' ? product.category.id : fd.type === 'checkbox' ? !!product[fd.name] : product[fd.name] ?? '']))
    : { ...Object.fromEntries(fields.map(fd => [fd.name, fd.type === 'checkbox' ? false : ''])), category_id: cats[0]?.id, condition: 'Excellent', inspection_status: 'Pending', status: 'available', location: 'Hyderabad', stock: 1 };
  const f = useForm(init);
  const [specs, setSpecs] = useState(Object.entries(product?.specs || {}));
  const save = e => {
    e.preventDefault();
    f.run(async v => {
      const body = { ...coerce(v, fields), category_id: Number(v.category_id), specs: Object.fromEntries(specs.filter(([k]) => k.trim())) };
      const p = product ? await put(`/admin/products/${product.id}`, body) : await post('/admin/products', body);
      toast('Product saved', 'success'); onDone(p);
    }).catch(() => {});
  };
  return <form onSubmit={save} className="stack">
    <div className="grid-2">{fields.map(fd => <Control key={fd.name} f={f} field={fd} />)}</div>
    <div><h4>Specifications</h4>{specs.map(([k, v], i) => <div key={i} className="est-row"><input placeholder="Name" value={k} onChange={e => setSpecs(s => s.map((x, j) => j === i ? [e.target.value, x[1]] : x))} /><input placeholder="Value" value={v} onChange={e => setSpecs(s => s.map((x, j) => j === i ? [x[0], e.target.value] : x))} /><button type="button" className="icon-btn" onClick={() => setSpecs(s => s.filter((_, j) => j !== i))} aria-label="Remove"><X size={14} /></button></div>)}
      <button type="button" className="link" onClick={() => setSpecs(s => [...s, ['', '']])}><Plus size={14} /> Add specification</button></div>
    <FormError error={f.errors._form} />
    <div className="row-end"><button className="btn btn-primary" disabled={f.busy}>{product ? 'Save changes' : 'Create product'}</button></div>
  </form>;
}

function ImageManager({ product, onChange }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [lib, setLib] = useState(null);
  const upload = async files => {
    if (!files?.length) return;
    setBusy(true);
    try { const fd = new FormData(); [...files].forEach(f => fd.append('images', f)); onChange(await api(`/admin/products/${product.id}/images`, { method: 'POST', body: fd })); toast('Images uploaded', 'success'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const attach = async a => { try { onChange(await post(`/admin/products/${product.id}/images/link`, { url: a.url || a.file, thumb_url: a.thumb_url || a.thumb, alt: a.alt })); toast('Image attached', 'success'); } catch (e) { toast(e.message, 'error'); } };
  return <div className="stack">
    <div className="image-grid">{product.images.map((im, i) => <div key={im.id} className="image-tile"><Img src={im.thumb_url || im.url} alt={im.alt} />
      <div className="image-tile-actions">{i > 0 && <button className="icon-btn" title="Make primary" onClick={async () => onChange(await patch(`/admin/products/${product.id}/images/${im.id}`, { sort: -1 - i }))}><Star size={14} /></button>}
        <button className="icon-btn" title="Remove" onClick={async () => onChange(await del(`/admin/products/${product.id}/images/${im.id}`))}><Trash2 size={14} /></button></div></div>)}
      {!product.images.length && <p className="muted">No images yet — upload real photographs of this unit.</p>}</div>
    <div className="row">
      <label className="btn btn-primary btn-sm"><Upload size={15} /> {busy ? 'Uploading…' : 'Upload photos'}<input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={e => upload(e.target.files)} /></label>
      <button className="btn btn-ghost btn-sm" onClick={async () => setLib(await get('/admin/media'))}><ImageIcon size={15} /> Choose from library</button>
    </div>
    <p className="fine">Uploads are validated, re-encoded to WebP, resized to 1600px and stripped of metadata on the server.</p>
    {lib && <div className="image-grid small">{[...lib.uploads.map(u => ({ ...u, alt: u.original_name })), ...lib.library].map(a => <button key={a.url || a.file} className="image-tile pick" onClick={() => attach(a)} title={a.subject || a.original_name}><Img src={a.thumb_url || a.thumb || a.url || a.file} alt={a.alt || ''} /></button>)}</div>}
  </div>;
}

export default function Products({ inventoryMode }) {
  const { toast, site } = useApp();
  const [q, setQ] = useState({ search: '', status: '' });
  const { data, loading, reload, setData } = useData(() => get('/admin/products', q), [q.search, q.status]);
  const { data: cats } = useData(() => get('/admin/categories'), []);
  const [edit, setEdit] = useState(null);
  const [tab, setTab] = useState('details');
  const quick = async (p, body) => { try { const n = await patch(`/admin/products/${p.id}`, body); setData(data.map(x => x.id === p.id ? n : x)); toast('Updated', 'success'); } catch (e) { toast(e.message, 'error'); } };
  const remove = async p => { if (!confirm(`Delete ${p.name}?`)) return; const r = await del(`/admin/products/${p.id}`); toast(r.message || 'Deleted'); reload(); };
  return <div className="stack">
    <div className="row-between">
      <div className="row"><div className="search-box sm"><Search size={15} /><input placeholder="Search name, brand, model, SKU" onKeyDown={e => e.key === 'Enter' && setQ(s => ({ ...s, search: e.target.value }))} /></div>
        <select value={q.status} onChange={e => setQ(s => ({ ...s, status: e.target.value }))}><option value="">All statuses</option>{['available', 'reserved', 'sold', 'hidden'].map(s => <option key={s}>{s}</option>)}</select></div>
      {!inventoryMode && <button className="btn btn-primary btn-sm" onClick={() => { setEdit({}); setTab('details'); }}><Plus size={15} /> Add product</button>}
    </div>
    {loading ? <Spinner /> : !data.length ? <Empty title="No products" /> : <div className="card table-wrap"><table className="table">
      <thead><tr><th /><th>Product</th><th>Category</th>{inventoryMode ? <><th>SKU</th><th>Stock</th></> : <th>Condition</th>}<th>Price</th><th>Status</th><th /></tr></thead>
      <tbody>{data.map(p => <tr key={p.id}>
        <td><Img src={p.image?.thumb_url} alt="" className="thumb" /></td>
        <td><span className="cell-stack"><b>{p.name}</b><br /><small className="muted">{p.brand} {p.model}</small> {p.is_demo && <DemoBadge text="DEMO" />} {p.is_featured && <Badge>FEATURED</Badge>}</span></td>
        <td>{p.category.name.replace('Pre-Owned ', '')}</td>
        {inventoryMode ? <><td>{p.sku || '—'}</td><td><input className="inline-num" type="number" min="0" defaultValue={p.stock} onBlur={e => Number(e.target.value) !== p.stock && quick(p, { stock: Number(e.target.value) })} aria-label="Stock" /></td></> : <td>{p.condition}</td>}
        <td>{inventoryMode ? <input className="inline-num wide" type="number" min="1" defaultValue={p.price} onBlur={e => Number(e.target.value) !== p.price && quick(p, { price: Number(e.target.value) })} aria-label="Price" /> : inr(p.price)}</td>
        <td><select value={p.status} onChange={e => quick(p, { status: e.target.value })} className={cx('status-sel', p.status)}>{['available', 'reserved', 'sold', 'hidden'].map(s => <option key={s}>{s}</option>)}</select></td>
        <td className="actions">{!inventoryMode && <><button className="icon-btn" onClick={() => { setEdit(p); setTab('details'); }} aria-label="Edit"><Pencil size={14} /></button><button className="icon-btn" onClick={() => { setEdit(p); setTab('images'); }} aria-label="Images"><ImageIcon size={14} /></button><button className="icon-btn" onClick={() => remove(p)} aria-label="Delete"><Trash2 size={14} /></button></>}</td>
      </tr>)}</tbody></table></div>}
    <Modal open={!!edit} wide onClose={() => { setEdit(null); reload(); }} title={edit?.id ? `Edit: ${edit.name}` : 'New product'}>
      {edit?.id && <div className="seg"><button className={cx(tab === 'details' && 'active')} onClick={() => setTab('details')}>Details</button><button className={cx(tab === 'images' && 'active')} onClick={() => setTab('images')}>Images ({edit.images.length})</button></div>}
      {edit && cats && (tab === 'images' && edit.id ? <ImageManager product={edit} onChange={setEdit} /> : <ProductForm product={edit.id ? edit : null} cats={cats} onDone={p => { setEdit(p); setTab('images'); reload(); }} />)}
    </Modal>
  </div>;
}
