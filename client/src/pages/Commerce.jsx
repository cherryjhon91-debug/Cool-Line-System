import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, Tag, ArrowRight, MapPin, CreditCard, Banknote, CheckCircle2, AlertTriangle, Lock, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Img, Empty, Spinner, Field, useForm, FormError, StatusTimeline, DemoBadge, useData } from '../components/ui';
import { get, post, patch, del, api } from '../lib/api';
import { inr, cx, fmtDate } from '../lib/format';

function Summary({ cart, children }) {
  return <aside className="card order-summary">
    <h3>Order summary</h3>
    <div className="price-line"><span>Subtotal ({cart.count} item{cart.count === 1 ? '' : 's'})</span><b>{inr(cart.subtotal)}</b></div>
    {cart.discount > 0 && <div className="price-line ok"><span>Discount {cart.coupon && `(${cart.coupon.code})`}</span><b>−{inr(cart.discount)}</b></div>}
    <div className="price-line"><span>Delivery</span><b>{cart.delivery_fee ? inr(cart.delivery_fee) : 'Free'}</b></div>
    <div className="price-line total"><span>Total</span><b>{inr(cart.total)}</b></div>
    {children}
  </aside>;
}

export function Cart() {
  const { user, cart, setCart, toast, requireLogin } = useApp();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [couponErr, setCouponErr] = useState('');
  useEffect(() => { if (user === null) requireLogin('Sign in to view your cart'); }, [user]); // eslint-disable-line
  if (!user || !cart) return <div className="container section"><Spinner /></div>;
  const update = async (id, qty) => { try { setCart(await patch(`/account/cart/items/${id}`, { qty })); } catch (e) { toast(e.message, 'error'); } };
  const remove = async id => { setCart(await del(`/account/cart/items/${id}`)); toast('Removed from cart'); };
  const applyCoupon = async c => { setCouponErr(''); try { setCart(await post('/account/cart/coupon', { code: c })); if (c) toast('Coupon applied', 'success'); } catch (e) { setCouponErr(e.message); } };
  const blocked = cart.items.some(i => i.problem);
  return <>
    <Seo title="Your Cart | Cool Line System" />
    <section className="section"><div className="container">
      <h1 className="page-title">Shopping cart</h1>
      {!cart.items.length ? <Empty icon={ShoppingBag} title="Your cart is empty"><Link to="/pre-owned" className="btn btn-primary">Explore pre-owned appliances</Link></Empty> :
        <div className="checkout-layout">
          <div className="cart-list">
            {cart.items.map(({ product: p, qty, line_total, problem }) => <div key={p.id} className={cx('cart-item card', problem && 'has-problem')}>
              <Link to={`/product/${p.slug}`} className="cart-thumb"><Img src={p.image?.thumb_url} alt={p.name} /></Link>
              <div className="cart-info">
                <span className="muted">{p.brand}{p.model && ` · ${p.model}`}</span>
                <Link to={`/product/${p.slug}`}><b>{p.name}</b></Link>
                <div className="chip-row tight">{p.is_demo && <DemoBadge />}<span className="chip">{p.condition}</span>{p.warranty_months ? <span className="chip">{p.warranty_months}-mo warranty</span> : null}</div>
                {problem && <span className="field-error"><AlertTriangle size={13} /> {problem}</span>}
              </div>
              <div className="qty">
                <button onClick={() => update(p.id, qty - 1)} disabled={qty <= 1} aria-label="Decrease quantity"><Minus size={14} /></button>
                <span>{qty}</span>
                <button onClick={() => update(p.id, qty + 1)} disabled={qty >= p.stock} aria-label="Increase quantity"><Plus size={14} /></button>
              </div>
              <b className="line-total">{inr(line_total)}</b>
              <button className="icon-btn" onClick={() => remove(p.id)} aria-label={`Remove ${p.name}`}><Trash2 size={16} /></button>
            </div>)}
          </div>
          <Summary cart={cart}>
            <form className="coupon" onSubmit={e => { e.preventDefault(); applyCoupon(code.trim()); }}>
              {cart.coupon ? <div className="price-line ok"><span><Tag size={14} /> {cart.coupon.code} applied</span><button type="button" className="link" onClick={() => applyCoupon('')}>Remove</button></div>
                : <><input placeholder="Coupon code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} aria-label="Coupon code" /><button className="btn btn-ghost btn-sm" disabled={!code}>Apply</button></>}
            </form>
            {(couponErr || cart.coupon_error) && <span className="field-error">{couponErr || cart.coupon_error}</span>}
            <button className="btn btn-primary btn-lg full" disabled={blocked} onClick={() => nav('/checkout')}>Proceed to checkout <ArrowRight size={17} /></button>
            {blocked && <p className="fine">Remove unavailable items to continue.</p>}
          </Summary>
        </div>}
    </div></section>
  </>;
}

export function AddressForm({ initial, onSaved, onCancel }) {
  const f = useForm(initial || { label: 'Home', name: '', phone: '', line1: '', line2: '', landmark: '', area: '', city: 'Hyderabad', state: 'Telangana', pincode: '', is_default: false });
  const [locating, setLocating] = useState(false);
  const submit = e => { e.preventDefault(); f.run(async v => { const list = initial?.id ? await api(`/account/addresses/${initial.id}`, { method: 'PUT', body: v }) : await post('/account/addresses', v); onSaved(list); }).catch(() => {}); };
  const useLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(p => { f.setValues(v => ({ ...v, lat: p.coords.latitude, lng: p.coords.longitude })); setLocating(false); }, () => setLocating(false), { timeout: 10000 });
  };
  const e = f.errors;
  return <form onSubmit={submit} className="address-form" noValidate>
    <div className="grid-3">
      <Field label="Label" error={e.label}><select {...f.bind('label')}><option>Home</option><option>Work</option><option>Other</option></select></Field>
      <Field label="Contact name" error={e.name}><input {...f.bind('name')} autoComplete="name" /></Field>
      <Field label="Phone" error={e.phone}><input {...f.bind('phone')} inputMode="numeric" maxLength={10} /></Field>
    </div>
    <Field label="Flat / house, building, street" error={e.line1}><input {...f.bind('line1')} autoComplete="address-line1" /></Field>
    <div className="grid-2">
      <Field label="Area / locality" error={e.area}><input {...f.bind('area')} /></Field>
      <Field label="Landmark" error={e.landmark}><input {...f.bind('landmark')} /></Field>
    </div>
    <div className="grid-3">
      <Field label="City" error={e.city}><input {...f.bind('city')} /></Field>
      <Field label="State" error={e.state}><input {...f.bind('state')} /></Field>
      <Field label="PIN code" error={e.pincode}><input {...f.bind('pincode')} inputMode="numeric" maxLength={6} autoComplete="postal-code" /></Field>
    </div>
    <div className="row-between">
      <label className="check"><input type="checkbox" {...f.bind('is_default', { type: 'checkbox' })} /><span>Make this my default address</span></label>
      <button type="button" className="link" onClick={useLocation}><MapPin size={14} /> {locating ? 'Locating…' : f.values.lat ? 'Location saved ✓' : 'Attach my current location'}</button>
    </div>
    <FormError error={e._form} />
    <div className="row-end">{onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}<button className="btn btn-primary" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save address'}</button></div>
  </form>;
}

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = resolve; s.onerror = () => reject(new Error('Could not load Razorpay')); document.body.appendChild(s);
  });
}

/** Opens Razorpay Checkout and reports the outcome to the server. Resolves 'paid' | 'failed' | 'dismissed'. */
export async function payWithRazorpay(rz, user) {
  await loadRazorpay();
  return new Promise(resolve => {
    const rzp = new window.Razorpay({
      key: rz.key_id, order_id: rz.order_id, amount: rz.amount, currency: rz.currency, name: 'Cool Line System', description: `Order ${rz.order_ref}`,
      prefill: { name: user.name, email: user.email, contact: user.phone }, theme: { color: '#1d8bff' },
      handler: async resp => { try { await post('/checkout/verify', resp); resolve('paid'); } catch { resolve('failed'); } },
      modal: { ondismiss: async () => { await post('/checkout/failed', { razorpay_order_id: rz.order_id, reason: 'Checkout closed by customer' }).catch(() => {}); resolve('dismissed'); } },
    });
    rzp.on('payment.failed', async r => { await post('/checkout/failed', { razorpay_order_id: rz.order_id, reason: r.error?.description, razorpay_payment_id: r.error?.metadata?.payment_id }).catch(() => {}); });
    rzp.open();
  });
}

export function Checkout() {
  const { user, cart, refreshCart, site, settings, requireLogin, toast } = useApp();
  const nav = useNavigate();
  const { data: addresses, setData: setAddresses, loading } = useData(() => (user ? get('/account/addresses') : Promise.resolve([])), [user]);
  const [addrId, setAddrId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [method, setMethod] = useState('cod');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const online = site?.integrations?.razorpay;
  useEffect(() => { if (user === null) requireLogin('Sign in to check out'); }, [user]); // eslint-disable-line
  useEffect(() => { if (addresses?.length && !addrId) setAddrId((addresses.find(a => a.is_default) || addresses[0]).id); }, [addresses]); // eslint-disable-line
  if (!user || !cart || loading) return <div className="container section"><Spinner /></div>;
  if (!cart.items.length) return <div className="container section"><Empty icon={ShoppingBag} title="Your cart is empty"><Link to="/pre-owned">Browse appliances</Link></Empty></div>;
  const addr = addresses?.find(a => a.id === addrId);
  const place = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await post('/checkout', { address_id: addrId, payment_method: method, notes });
      await refreshCart();
      if (r.razorpay) {
        const outcome = await payWithRazorpay(r.razorpay, user);
        toast(outcome === 'paid' ? 'Payment successful' : 'Payment not completed — you can retry from your order page', outcome === 'paid' ? 'success' : 'error');
      }
      nav(`/order-confirmation/${r.order.ref}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return <>
    <Seo title="Checkout | Cool Line System" />
    <section className="section"><div className="container">
      <h1 className="page-title"><Lock size={22} /> Checkout</h1>
      <div className="checkout-layout">
        <div className="stack">
          <div className="card">
            <h2 className="form-step"><span>1</span> Delivery address</h2>
            {addresses?.length > 0 && !adding && <div className="address-pick">{addresses.map(a => <label key={a.id} className={cx('address-opt', addrId === a.id && 'active', !a.serviceable && 'disabled')}>
              <input type="radio" name="addr" checked={addrId === a.id} onChange={() => setAddrId(a.id)} />
              <div><b>{a.label} · {a.name}</b><span>{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.area ? `${a.area}, ` : ''}{a.city} {a.pincode}</span><span>{a.phone}</span>
                {!a.serviceable && <span className="field-error">We don't deliver to {a.pincode} yet</span>}</div>
            </label>)}</div>}
            {adding || !addresses?.length ? <AddressForm onSaved={list => { setAddresses(list); setAdding(false); setAddrId(list[0].id); }} onCancel={addresses?.length ? () => setAdding(false) : null} />
              : <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}><Plus size={14} /> Add a new address</button>}
          </div>
          <div className="card">
            <h2 className="form-step"><span>2</span> Payment method</h2>
            <label className={cx('pay-opt', method === 'cod' && 'active')}><input type="radio" checked={method === 'cod'} onChange={() => setMethod('cod')} /><Banknote size={20} /><div><b>Cash / UPI on delivery</b><span>Pay when the appliance is delivered and checked.</span></div></label>
            <label className={cx('pay-opt', method === 'razorpay' && 'active', !online && 'disabled')}><input type="radio" checked={method === 'razorpay'} disabled={!online} onChange={() => setMethod('razorpay')} /><CreditCard size={20} /><div><b>Pay online (UPI, cards, netbanking)</b><span>{online ? 'Secure payment via Razorpay.' : 'Online payment is not enabled yet.'}</span></div></label>
            {settings.payment_note && <p className="fine">{settings.payment_note}</p>}
            <Field label="Delivery notes (optional)"><textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} placeholder="e.g. Call before arriving; 3rd floor, no lift" /></Field>
          </div>
          <div className="card"><h2 className="form-step"><span>3</span> Review items</h2>
            {cart.items.map(i => <div key={i.product.id} className="review-line"><Img src={i.product.image?.thumb_url} alt="" /><span>{i.product.name} × {i.qty}{i.product.is_demo && <> <DemoBadge text="DEMO" /></>}</span><b>{inr(i.line_total)}</b></div>)}
            {cart.items.some(i => i.product.is_demo) && <p className="demo-note">Your cart contains demo listings. This order will be recorded as a <b>demo/test order</b>, not a real sale.</p>}
          </div>
        </div>
        <Summary cart={cart}>
          {addr && <p className="fine"><MapPin size={13} /> Delivering to {addr.area || addr.city} {addr.pincode}</p>}
          {err && <FormError error={err} />}
          <button className="btn btn-primary btn-lg full" disabled={busy || !addr || !addr.serviceable} onClick={place}>{busy ? 'Placing order…' : method === 'cod' ? `Place order · ${inr(cart.total)}` : `Pay ${inr(cart.total)}`}</button>
          <p className="fine">By placing the order you agree to our <Link to="/terms">terms</Link>.</p>
        </Summary>
      </div>
    </div></section>
  </>;
}

export const ORDER_STEPS = ['Placed', 'Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled'].map(s => ({ code: s, label: s }));

export function OrderView({ order, onChange }) {
  const { user, toast } = useApp();
  const retry = async () => {
    try { const r = await post(`/checkout/${order.ref}/retry-payment`); const outcome = await payWithRazorpay(r.razorpay, user); toast(outcome === 'paid' ? 'Payment successful' : 'Payment not completed', outcome === 'paid' ? 'success' : 'error'); onChange?.(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const cancel = async () => { if (!confirm('Cancel this order?')) return; try { await post(`/account/orders/${order.ref}/cancel`); toast('Order cancelled'); onChange?.(); } catch (e) { toast(e.message, 'error'); } };
  const a = order.shipping_address;
  return <div className="order-view">
    <div className="bs-head"><div><span className="muted">Order</span><h3>{order.ref}</h3><span className="muted">{fmtDate(order.created_at)}</span></div>
      <div className="chip-row tight"><span className="badge badge-blue">{order.status}</span><span className={cx('badge', order.payment_status === 'paid' ? 'badge-green' : 'badge-grey')}>Payment: {order.payment_status}</span>{order.is_demo ? <DemoBadge text="DEMO ORDER" /> : null}</div></div>
    {order.items.map(i => <div key={i.product_id} className="review-line"><Img src={i.image} alt="" /><span>{i.name} × {i.qty}</span><b>{inr(i.price * i.qty)}</b></div>)}
    <div className="price-line total"><span>Total ({order.payment_method === 'cod' ? 'cash on delivery' : 'online'})</span><b>{inr(order.total)}</b></div>
    <p className="muted"><MapPin size={13} /> {a.name}, {a.line1}, {a.area} {a.city} {a.pincode}</p>
    <StatusTimeline steps={ORDER_STEPS} current={order.status} history={order.history} />
    <div className="row-end">
      <a className="btn btn-ghost btn-sm" href={`/api/account/orders/${order.ref}/invoice`} target="_blank" rel="noopener noreferrer"><Printer size={14} /> Invoice</a>
      {order.payment_method === 'razorpay' && ['pending', 'failed'].includes(order.payment_status) && order.status !== 'Cancelled' && <button className="btn btn-primary btn-sm" onClick={retry}>Complete payment</button>}
      {['Placed', 'Confirmed'].includes(order.status) && <button className="btn btn-ghost btn-sm" onClick={cancel}>Cancel order</button>}
    </div>
  </div>;
}

export function OrderConfirmation() {
  const { ref } = useParams();
  const { data, loading, error, reload } = useData(() => get(`/account/orders/${ref}`), [ref]);
  if (loading) return <div className="container section"><Spinner /></div>;
  if (error) return <div className="container section"><Empty icon={AlertTriangle} title="Order not found" /></div>;
  const paidOrCod = data.payment_method === 'cod' || data.payment_status === 'paid';
  return <section className="section"><div className="container narrow">
    <Seo title={`Order ${ref} | Cool Line System`} />
    <div className="success-card">
      {paidOrCod ? <CheckCircle2 size={48} className="ok" /> : <AlertTriangle size={48} className="warn" />}
      <h1>{paidOrCod ? 'Order placed' : 'Payment pending'}</h1>
      <p>{data.payment_method === 'cod' ? 'Thank you! Our team will call you to confirm delivery. Pay when the appliance is delivered.' : data.payment_status === 'paid' ? 'Payment received. Our team will call you to schedule delivery.' : 'Your order is saved but payment has not completed. You can retry below.'}</p>
      <div className="ref-box"><span>Order reference</span><b>{data.ref}</b></div>
    </div>
    <div className="card"><OrderView order={data} onChange={reload} /></div>
    <div className="hero-cta center"><Link className="btn btn-primary" to="/account/orders">My orders</Link><Link className="btn btn-ghost" to="/pre-owned">Continue shopping</Link></div>
  </div></section>;
}
