import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api, get, post, del } from '../lib/api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [site, setSite] = useState(null);
  const [siteError, setSiteError] = useState(null);
  const [user, setUser] = useState(undefined); // undefined = loading
  const [cart, setCart] = useState(null);
  const [wishlist, setWishlist] = useState(new Set());
  const [toasts, setToasts] = useState([]);
  const navigate = useNavigate();
  const location = useLocation();

  const toast = useCallback((message, type = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4200);
  }, []);

  // Retries with back-off so a brief API restart or network blip doesn't strand the visitor.
  const loadSite = useCallback(async (attempts = 4) => {
    for (let i = 0; i < attempts; i++) {
      try { const s = await get('/site'); setSite(s); setSiteError(null); return s; }
      catch (e) {
        if (i === attempts - 1 || (e.status && e.status < 500)) { setSiteError(e.message); return; }
        await new Promise(r => setTimeout(r, 800 * 2 ** i));
      }
    }
  }, []);
  useEffect(() => { loadSite(); get('/auth/me').then(d => setUser(d.user)).catch(() => setUser(null)); }, [loadSite]);

  const refreshCart = useCallback(async () => {
    if (!user || user.role !== 'customer') { setCart(null); setWishlist(new Set()); return; }
    try {
      const [c, w] = await Promise.all([get('/account/cart'), get('/account/wishlist')]);
      setCart(c); setWishlist(new Set(w.map(p => p.id)));
    } catch { /* ignore */ }
  }, [user]);
  useEffect(() => { refreshCart(); }, [refreshCart]);

  const requireLogin = useCallback(msg => {
    toast(msg || 'Please sign in to continue', 'info');
    navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }, [navigate, location, toast]);

  const addToCart = useCallback(async (product, qty = 1, { silent } = {}) => {
    if (!user) return requireLogin('Sign in to add items to your cart');
    if (user.role !== 'customer') return toast('Staff accounts cannot place orders', 'error');
    try { setCart(await post('/account/cart/items', { product_id: product.id, qty })); if (!silent) toast(`${product.name} added to cart`, 'success'); return true; }
    catch (e) { toast(e.message, 'error'); return false; }
  }, [user, requireLogin, toast]);

  const toggleWishlist = useCallback(async product => {
    if (!user) return requireLogin('Sign in to save items to your wishlist');
    const has = wishlist.has(product.id);
    try {
      if (has) await del(`/account/wishlist/${product.id}`); else await post(`/account/wishlist/${product.id}`);
      setWishlist(s => { const n = new Set(s); has ? n.delete(product.id) : n.add(product.id); return n; });
      toast(has ? 'Removed from wishlist' : 'Saved to wishlist', 'success');
    } catch (e) { toast(e.message, 'error'); }
  }, [user, wishlist, requireLogin, toast]);

  const login = useCallback(async (identifier, password) => { const d = await post('/auth/login', { identifier, password }); setUser(d.user); return d.user; }, []);
  const register = useCallback(async body => { const d = await post('/auth/register', body); setUser(d.user); return d.user; }, []);
  const logout = useCallback(async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); setCart(null); navigate('/'); toast('Signed out'); }, [navigate, toast]);

  const settings = site?.settings || {};
  const value = useMemo(() => ({
    site, siteError, settings, user, setUser, cart, setCart, refreshCart, wishlist, toggleWishlist, addToCart, toast, toasts, login, register, logout, requireLogin, reloadSite: loadSite,
  }), [site, siteError, settings, user, cart, refreshCart, wishlist, toggleWishlist, addToCart, toast, toasts, login, register, logout, requireLogin, loadSite]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
