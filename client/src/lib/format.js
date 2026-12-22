export const inr = n => n == null ? '—' : '₹' + Number(n).toLocaleString('en-IN');
export const APPLIANCES = {
  'washing-machine': { label: 'Washing Machine', plural: 'Washing Machines', category: 'washing-machines' },
  refrigerator: { label: 'Refrigerator', plural: 'Refrigerators', category: 'refrigerators' },
  'air-conditioner': { label: 'Air Conditioner', plural: 'Air Conditioners', category: 'air-conditioners' },
};
export const fmtDate = s => s ? new Date(s.includes('T') || s.length <= 10 ? s : s.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = s => s ? new Date(s.replace(' ', 'T') + (s.includes('Z') || s.length <= 10 ? '' : 'Z')).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
export const ageLabel = m => m == null ? null : m < 12 ? `${m} months` : `${Math.floor(m / 12)} yr${m >= 24 ? 's' : ''}${m % 12 ? ` ${m % 12} mo` : ''}`;
export const TIME_SLOTS = [['09:00-12:00', 'Morning · 9 AM – 12 PM'], ['12:00-15:00', 'Afternoon · 12 – 3 PM'], ['15:00-18:00', 'Evening · 3 – 6 PM'], ['18:00-20:00', 'Late · 6 – 8 PM']];
export const cx = (...a) => a.filter(Boolean).join(' ');
