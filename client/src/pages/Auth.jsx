import React, { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn, UserPlus, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Seo, Field, useForm, FormError } from '../components/ui';
import { useAssets, pick } from '../lib/assets';
import { Img } from '../components/ui';

const homeFor = u => (u.role === 'customer' ? '/account' : u.role === 'technician' ? '/technician' : '/admin');
const safeNext = n => (n && n.startsWith('/') && !n.startsWith('//') ? n : null);

function AuthShell({ title, sub, children }) {
  const assets = useAssets();
  const img = pick(assets, ['banners', 'hero'], [['french'], ['dark'], []]);
  return <section className="auth">
    <div className="auth-media"><Img src={img?.file} alt={img?.alt || ''} /><div className="auth-shade" /><div className="auth-quote"><ShieldCheck size={20} /><p>Your bookings, orders and wishlist — in one secure account.</p></div></div>
    <div className="auth-panel"><div className="auth-box"><h1>{title}</h1><p className="muted">{sub}</p>{children}</div></div>
  </section>;
}

export function Login({ staff }) {
  const { login, user } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const f = useForm({ identifier: '', password: '' });
  useEffect(() => { if (user) nav(safeNext(sp.get('next')) || homeFor(user), { replace: true }); }, [user]); // eslint-disable-line
  const submit = e => { e.preventDefault(); f.run(v => login(v.identifier.trim(), v.password)).catch(() => {}); };
  return <AuthShell title={staff ? 'Staff & technician login' : 'Welcome back'} sub={staff ? 'Sign in with the account created by your administrator.' : 'Sign in to manage bookings, orders and your wishlist.'}>
    <Seo title={`${staff ? 'Staff Login' : 'Login'} | Cool Line System`} />
    <form onSubmit={submit} className="stack" noValidate>
      <Field label="Email or mobile number" error={f.errors.identifier}><input {...f.bind('identifier')} autoComplete="username" required autoFocus /></Field>
      <Field label="Password" error={f.errors.password}><input {...f.bind('password')} type="password" autoComplete="current-password" required /></Field>
      <FormError error={f.errors._form} />
      <button type="submit" className="btn btn-primary btn-lg full" disabled={f.busy}><LogIn size={17} /> {f.busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    {!staff && <p className="muted center">New here? <Link to={`/register${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next'))}` : ''}`}>Create an account</Link></p>}
    <p className="fine center">Forgot your password? <Link to="/contact?subject=Password%20reset">Contact support</Link> — self-service reset will be enabled once an email/SMS provider is configured.</p>
  </AuthShell>;
}

export function Register() {
  const { register, user } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const f = useForm({ name: '', email: '', phone: '', password: '', confirm: '' });
  useEffect(() => { if (user) nav(safeNext(sp.get('next')) || homeFor(user), { replace: true }); }, [user]); // eslint-disable-line
  const submit = e => {
    e.preventDefault();
    if (f.values.password !== f.values.confirm) return f.setErrors({ confirm: 'Passwords do not match' });
    const { confirm, ...body } = f.values;
    f.run(() => register({ ...body, name: body.name.trim(), email: body.email.trim(), phone: body.phone.trim() })).catch(() => {});
  };
  return <AuthShell title="Create your account" sub="Track repairs, buy pre-owned appliances and save your addresses.">
    <Seo title="Register | Cool Line System" />
    <form onSubmit={submit} className="stack" noValidate>
      <Field label="Full name" error={f.errors.name}><input {...f.bind('name')} autoComplete="name" required /></Field>
      <div className="grid-2">
        <Field label="Email" error={f.errors.email}><input {...f.bind('email')} type="email" autoComplete="email" required /></Field>
        <Field label="Mobile number" error={f.errors.phone}><input {...f.bind('phone')} inputMode="numeric" maxLength={10} autoComplete="tel-national" required /></Field>
      </div>
      <Field label="Password" error={f.errors.password} hint="At least 8 characters with a letter and a number"><input {...f.bind('password')} type="password" autoComplete="new-password" required /></Field>
      <Field label="Confirm password" error={f.errors.confirm}><input {...f.bind('confirm')} type="password" autoComplete="new-password" required /></Field>
      <FormError error={f.errors._form} />
      <button type="submit" className="btn btn-primary btn-lg full" disabled={f.busy}><UserPlus size={17} /> {f.busy ? 'Creating account…' : 'Create account'}</button>
      <p className="fine">By creating an account you agree to our <Link to="/terms">Terms</Link> and <Link to="/privacy-policy">Privacy Policy</Link>. Mobile OTP verification will be added when an SMS provider is configured.</p>
    </form>
    <p className="muted center">Already have an account? <Link to="/login">Sign in</Link></p>
  </AuthShell>;
}
