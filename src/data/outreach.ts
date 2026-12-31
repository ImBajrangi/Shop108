export interface OutreachScript {
  id: string;
  label: string;
  audience: string;
  channel: string;
  whereToFind: string;
  message: string;
}

export const OUTREACH_SCRIPTS: OutreachScript[] = [
  {
    id: 'supplier',
    label: 'Supplier RFQ',
    audience: 'IndiaMART TrustSEAL Suppliers',
    channel: 'IndiaMART / WhatsApp',
    whereToFind: 'Search "fabric resistance band set 3 pack" — filter TrustSEAL (Meerut / Jalandhar / Delhi / Surat)',
    message: `Namaste Sir, I am launching my own D2C/B2B brand for 3-pack Non-Slip Fabric Hip Resistance Bands (Light, Medium, Heavy) with carry pouch.
Please share your best wholesale rate with GST bill for:
1. Sample order (1 set) — price + courier
2. Trial order (100–150 sets) and repeat order (500 sets)
3. Specs: All 3 bands 8 cm wide, cotton-polyester blend, inner latex anti-slip grip strips (no rolling)?
4. Custom logo cost (woven label on band + print on drawstring pouch)
5. Dispatch time and payment terms.`,
  },
  {
    id: 'gym',
    label: 'Gym / Pilates',
    audience: 'Gyms, Pilates & Yoga Studios',
    channel: 'WhatsApp / Instagram DM',
    whereToFind: 'Google Maps ("pilates studio", "women gym"), Justdial, Instagram #pilatesindia',
    message: `Hello Sir/Ma'am, we supply custom-branded 3-pack Non-Slip Fabric Resistance Band Sets (your studio's own logo on the pouch — great for member welcome kits or reception sales).
8 cm wide with inner anti-slip grip strips (zero rolling on leggings).
• 50 sets: ₹349/set | 100 sets: ₹319/set (GST bill available, 50/50 payment)
Shall I send you our clean 1-page catalogue & sample video?`,
  },
  {
    id: 'physio',
    label: 'Physio Clinic',
    audience: 'Physiotherapy & Rehab Clinics',
    channel: 'WhatsApp / Walk-in',
    whereToFind: 'Google Maps & Practo ("physiotherapy clinic near me")',
    message: `Hello Doctor, we supply clinic-branded recovery essentials — Non-Slip Fabric Resistance Bands, Silicone Grip Rehab Rings, and Mobility Peanut Balls.
Custom clinic logo packaging available from 50 sets (GST billing, pan-India dispatch in 5–7 days).
Happy to drop off or courier 1 sample kit for your team to test.`,
  },
  {
    id: 'corporate',
    label: 'Corporate HR',
    audience: 'HR, Wellness & Gifting Heads',
    channel: 'LinkedIn / Email',
    whereToFind: 'LinkedIn: "HR Manager", "Employee Wellness", "Admin Head" (Bengaluru, Gurugram, Noida, Pune, Mumbai)',
    message: `Hi [Name], we supply custom-logo Employee Wellness Kits (3-pack fabric resistance bands, recovery rollers, grip kits) for onboarding boxes, Women's Day, and Yoga Day challenges.
Bulk pricing starts at ₹299/set (MOQ 100–250 sets) with GST invoicing and pan-India delivery.
Happy to share our digital lookbook & sample if you have an upcoming wellness initiative.`,
  },
];
