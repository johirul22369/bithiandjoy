export function formatBDT(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `৳${safe.toLocaleString('en-BD')}`;
}

export function calcDiscountPercent(regular: number, discount: number): number {
  if (!regular || regular <= 0 || !discount || discount >= regular) return 0;
  return Math.round(((regular - discount) / regular) * 100);
}

export function effectivePrice(regular: number, discount: number): number {
  if (discount > 0 && discount < regular) return discount;
  return regular;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const BENGALI_TO_ASCII_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeEnglishDigits(raw: string): string {
  const ascii = raw.replace(/[০-৯]/g, (ch) => BENGALI_TO_ASCII_DIGITS[ch] ?? ch);
  const digits = ascii.replace(/[^\d]/g, '');
  return digits.replace(/^0+(?=\d)/, '');
}

export function normalizeBdMobile(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('8801') && digits.length === 13) return digits.slice(2);
  return digits;
}

export function isValidBdMobile(raw: string): boolean {
  return /^01[3-9]\d{8}$/.test(normalizeBdMobile(raw));
}

export function toInternationalWhatsApp(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('880')) return `+${digits}`;
  if (digits.startsWith('01')) return `+88${digits}`;
  return `+${digits}`;
}

export function toEmailBanDocId(email: string): string {
  const clean = email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  return clean ? `email_${clean}` : '';
}

export function formatDateTime(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return 'Recent';
}

export const BANGLADESH_DISTRICTS: string[] = [
  'Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Rangpur', 'Mymensingh',
  'Gazipur', 'Narayanganj', 'Cumilla', 'Cox\'s Bazar', 'Bogura', 'Jashore', 'Narsingdi', 'Savar',
  'Tangail', 'Faridpur', 'Brahmanbaria', 'Noakhali', 'Feni', 'Chandpur', 'Lakshmipur',
  'Dinajpur', 'Pabna', 'Sirajganj', 'Kushtia', 'Satkhira', 'Bagerhat', 'Natore', 'Naogaon',
  'Moulvibazar', 'Habiganj', 'Sunamganj', 'Jamalpur', 'Sherpur', 'Netrokona', 'Kishoreganj',
  'Manikganj', 'Munshiganj', 'Madaripur', 'Gopalganj', 'Shariatpur', 'Rajbari', 'Jhenaidah',
  'Magura', 'Narail', 'Chuadanga', 'Meherpur', 'Patuakhali', 'Bhola', 'Pirojpur', 'Jhalokati',
  'Barguna', 'Thakurgaon', 'Panchagarh', 'Nilphamari', 'Lalmonirhat', 'Kurigram', 'Gaibandha',
  'Joypurhat', 'Chapainawabganj', 'Rangamati', 'Bandarban', 'Khagrachhari',
];
