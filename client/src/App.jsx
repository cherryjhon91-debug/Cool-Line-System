import React, { lazy, Suspense, useState } from 'react';
import { Routes, Route } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import Home from './pages/Home';

// Route-level code splitting keeps the homepage light.
const RepairService = lazy(() => import('./pages/RepairService'));
const Shop = lazy(() => import('./pages/Shop'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const BookRepair = lazy(() => import('./pages/Booking').then(m => ({ default: m.BookRepair })));
const TrackBooking = lazy(() => import('./pages/Booking').then(m => ({ default: m.TrackBooking })));
const Login = lazy(() => import('./pages/Auth').then(m => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Auth').then(m => ({ default: m.Register })));
const Account = lazy(() => import('./pages/Account'));
const Cart = lazy(() => import('./pages/Commerce').then(m => ({ default: m.Cart })));
const Checkout = lazy(() => import('./pages/Commerce').then(m => ({ default: m.Checkout })));
const OrderConfirmation = lazy(() => import('./pages/Commerce').then(m => ({ default: m.OrderConfirmation })));
const About = lazy(() => import('./pages/Info').then(m => ({ default: m.About })));
const Contact = lazy(() => import('./pages/Info').then(m => ({ default: m.Contact })));
const Privacy = lazy(() => import('./pages/Info').then(m => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Info').then(m => ({ default: m.Terms })));
const ImageCredits = lazy(() => import('./pages/Info').then(m => ({ default: m.ImageCredits })));
const NotFound = lazy(() => import('./pages/Info').then(m => ({ default: m.NotFound })));
const TechJobs = lazy(() => import('./pages/Technician').then(m => ({ default: m.TechJobs })));
const TechJob = lazy(() => import('./pages/Technician').then(m => ({ default: m.TechJob })));
const Admin = lazy(() => import('./admin/Admin'));

function Gate({ children }) {
  const { site, siteError, reloadSite } = useApp();
  const [retrying, setRetrying] = useState(false);
  const retry = () => { setRetrying(true); reloadSite().finally(() => setRetrying(false)); };
  if (siteError) return <div className="boot-error"><h1>Cool Line System</h1><p>We could not reach the server. Please try again in a moment.</p>
    <button className="btn btn-primary" onClick={retry} disabled={retrying}>{retrying ? 'Trying…' : 'Try again'}</button><small>{siteError}</small></div>;
  if (!site) return <div className="boot"><Spinner label="" /></div>;
  return children;
}

const Page = ({ children }) => <Suspense fallback={<div className="container section"><Spinner /></div>}>{children}</Suspense>;

export default function App() {
  return <AppProvider><Gate>
    <Routes>
      <Route path="/admin/:module?/:id?" element={<Page><Admin /></Page>} />
      <Route path="/technician" element={<Page><TechJobs /></Page>} />
      <Route path="/technician/jobs/:id" element={<Page><TechJob /></Page>} />
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="repair/:type" element={<Page><RepairService /></Page>} />
        <Route path="pre-owned" element={<Page><Shop /></Page>} />
        <Route path="pre-owned/:category" element={<Page><Shop /></Page>} />
        <Route path="product/:slug" element={<Page><ProductDetail /></Page>} />
        <Route path="book-repair" element={<Page><BookRepair /></Page>} />
        <Route path="track-booking" element={<Page><TrackBooking /></Page>} />
        <Route path="about" element={<Page><About /></Page>} />
        <Route path="contact" element={<Page><Contact /></Page>} />
        <Route path="login" element={<Page><Login /></Page>} />
        <Route path="staff-login" element={<Page><Login staff /></Page>} />
        <Route path="register" element={<Page><Register /></Page>} />
        <Route path="account/:tab?" element={<Page><Account /></Page>} />
        <Route path="account/orders/:ref" element={<Page><Account /></Page>} />
        <Route path="cart" element={<Page><Cart /></Page>} />
        <Route path="checkout" element={<Page><Checkout /></Page>} />
        <Route path="order-confirmation/:ref" element={<Page><OrderConfirmation /></Page>} />
        <Route path="privacy-policy" element={<Page><Privacy /></Page>} />
        <Route path="terms" element={<Page><Terms /></Page>} />
        <Route path="image-credits" element={<Page><ImageCredits /></Page>} />
        <Route path="*" element={<Page><NotFound /></Page>} />
      </Route>
    </Routes>
  </Gate></AppProvider>;
}
