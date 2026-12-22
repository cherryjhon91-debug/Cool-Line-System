import React from 'react';
import { Link, useParams, Navigate } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, AlertTriangle, IndianRupee, Wrench } from 'lucide-react';
import { Seo, PageHero, Reveal, Eyebrow, Img, Spinner, useData } from '../components/ui';
import { get } from '../lib/api';
import { useAssets, pick } from '../lib/assets';
import { inr } from '../lib/format';


export const SERVICES = {
  'washing-machine': {
    title: 'Washing Machine Repair in Hyderabad', short: 'Washing Machine Repair',
    sub: 'Front-load, top-load, semi-automatic and fully automatic washing machines — diagnosed and repaired at your home.',
    types: ['Front-load', 'Top-load', 'Fully automatic', 'Semi-automatic / twin-tub', 'Washer-dryer combos'],
    problems: ['Drum not spinning or making loud noise', 'Water not draining / drain error codes', 'Water not filling or leaking', 'Excessive vibration during spin', 'Door not opening or locking', 'Machine not powering on / PCB faults', 'Bad smell or detergent residue'],
    banner: [['washing', 'repair'], ['washing', 'front'], ['washing']], folders: ['repair-services', 'washing-machines', 'banners'],
    gallery: [['washing-machines', [['drum'], ['motor'], ['internal']]], ['washing-machines', [['top'], ['top-load']]], ['washing-machines', [['twin'], ['semi']]]],
  },
  refrigerator: {
    title: 'Refrigerator Repair in Hyderabad', short: 'Refrigerator Repair',
    sub: 'Single-door, double-door, side-by-side and French-door refrigerators — cooling problems fixed by experienced technicians.',
    types: ['Single-door (direct cool)', 'Double-door (frost free)', 'Side-by-side', 'French-door', 'Bottom-mount freezer'],
    problems: ['Not cooling or cooling too little', 'Ice build-up in the freezer', 'Water leaking inside or under the fridge', 'Compressor not starting / clicking sound', 'Fridge too noisy', 'Door gasket damaged', 'Thermostat or defrost timer faults'],
    banner: [['refrigerator', 'repair'], ['french'], ['refrigerator']], folders: ['repair-services', 'banners', 'refrigerators'],
    gallery: [['refrigerators', [['compressor'], ['coil'], ['internal']]], ['refrigerators', [['side'], ['double']]], ['refrigerators', [['single'], ['interior']]]],
  },
  'air-conditioner': {
    title: 'AC Repair & Service in Hyderabad', short: 'AC Repair & Service',
    sub: 'Split, window and inverter AC servicing, gas top-up, installation and repair — indoor and outdoor units.',
    types: ['Split AC', 'Window AC', 'Inverter AC', 'Indoor units', 'Outdoor compressor units'],
    problems: ['AC not cooling or weak airflow', 'Water dripping from indoor unit', 'Outdoor unit not starting', 'Strange noise or smell', 'Remote / display / error codes', 'Gas leakage and top-up', 'Installation and uninstallation'],
    banner: [['ac', 'install'], ['ac', 'servic'], ['split']], folders: ['repair-services', 'banners', 'air-conditioners'],
    gallery: [['air-conditioners', [['outdoor'], ['condenser']]], ['air-conditioners', [['window']]], ['air-conditioners', [['evaporator'], ['internal'], ['fan']]]],
  },
};

export default function RepairService() {
  const { type } = useParams();
  const s = SERVICES[type];
  const assets = useAssets();
  const { data: charges, loading } = useData(() => get('/repair-charges', { type }), [type]);
  if (!s) return <Navigate to="/repair/washing-machine" replace />;
  const banner = pick(assets, s.folders, s.banner);
  const tech = pick(assets, ['technicians', 'repair-services'], [[type.split('-')[0]], ['technician'], []], [banner?.file]);
  const gallery = s.gallery.map(([f, g]) => pick(assets, f, g)).filter(Boolean);
  return <>
    <Seo title={`${s.title} | Cool Line System`} description={s.sub} image={banner?.file} />
    <PageHero eyebrow="REPAIR SERVICES" title={s.title} sub={s.sub} image={banner?.file} alt={banner?.alt}>
      <div className="hero-cta"><Link to={`/book-repair?appliance=${type}`} className="btn btn-primary btn-lg">Book {s.short} <ArrowUpRight size={18} /></Link><Link to="/track-booking" className="btn btn-glass btn-lg">Track a booking</Link></div>
    </PageHero>

    <section className="section">
      <div className="container two-col">
        <Reveal><Eyebrow>COMMON PROBLEMS WE FIX</Eyebrow><h2>Tell us the symptom. <em>We find the cause.</em></h2>
          <ul className="check-list">{s.problems.map(p => <li key={p}><AlertTriangle size={16} />{p}</li>)}</ul>
          <h3 className="mt">Types we service</h3>
          <div className="chip-row">{s.types.map(t => <span key={t} className="chip"><CheckCircle2 size={14} /> {t}</span>)}</div>
        </Reveal>
        <Reveal delay={0.1} className="photo-stack">
          {tech && <Img src={tech.file} alt={tech.alt} className="photo-main" />}
          {gallery.slice(0, 2).map(g => <Img key={g.file} src={g.thumb || g.file} alt={g.alt} className="photo-sub" />)}
        </Reveal>
      </div>
    </section>

    <section className="section">
      <div className="container">
        <Reveal className="section-head"><div><Eyebrow>PRICING</Eyebrow><h2>Transparent <em>service charges.</em></h2></div>
          <p>You always receive an estimate before any repair begins. Parts and labour are confirmed after inspection.</p></Reveal>
        {loading ? <Spinner /> : <div className="price-table">
          {charges?.map(c => <div key={c.id} className="price-line"><span><Wrench size={15} /> {c.service}</span><b>{c.price_from != null ? <>from {inr(c.price_from)}</> : <span className="muted">{c.notes || 'Quoted after inspection'}</span>}</b></div>)}
        </div>}
        <p className="fine"><IndianRupee size={13} /> Prices are set and updated by Cool Line System. Final cost depends on the fault and parts required.</p>
      </div>
    </section>

    {gallery.length > 0 && <section className="section section-alt">
      <div className="container"><Reveal className="section-head"><div><Eyebrow>WHAT WE WORK ON</Eyebrow><h2>From the drum <em>to the compressor.</em></h2></div></Reveal>
        <div className="mosaic">{gallery.map((g, i) => <Reveal key={g.file} delay={i * 0.08} className="mosaic-item"><Img src={g.file} alt={g.alt} /><span>{g.subject}</span></Reveal>)}</div>
      </div>
    </section>}

    <section className="section cta"><div className="container cta-inner"><Reveal><h2>Ready to book your <em>{s.short.toLowerCase()}?</em></h2>
      <div className="hero-cta center"><Link to={`/book-repair?appliance=${type}`} className="btn btn-primary btn-lg">Book a Repair <ArrowUpRight size={18} /></Link></div></Reveal></div></section>
  </>;
}
