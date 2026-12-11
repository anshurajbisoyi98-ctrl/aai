/**
 * SYNTHETIC SEED DATA ONLY (MASTER_PROMPT Principle 9). No real patients, staff or devices.
 * Names are obviously synthetic. Never use the origin case's real name anywhere.
 *
 * Test credentials below exist only for local development and demos; the loader refuses
 * to run when NODE_ENV=production.
 */

export interface SeedDepartment {
  code: string;
  name: string;
  kind: 'OPD' | 'EMERGENCY' | 'RADIOLOGY' | 'WARD' | 'ICU';
  dailyCapacity: number;
  reservePct: number;
  closeTime: string;
}

export const departments: SeedDepartment[] = [
  {
    code: 'SONC-OPD',
    name: 'Surgical Oncology OPD',
    kind: 'OPD',
    dailyCapacity: 100,
    reservePct: 20,
    closeTime: '16:00',
  },
  {
    code: 'MED-OPD',
    name: 'General Medicine OPD',
    kind: 'OPD',
    dailyCapacity: 400,
    reservePct: 20,
    closeTime: '16:00',
  },
  {
    code: 'ED',
    name: 'Emergency',
    kind: 'EMERGENCY',
    dailyCapacity: 0,
    reservePct: 0,
    closeTime: '23:59',
  },
  {
    code: 'RAD',
    name: 'Radiology',
    kind: 'RADIOLOGY',
    dailyCapacity: 60,
    reservePct: 20,
    closeTime: '17:00',
  },
  {
    code: 'SURG-WARD',
    name: 'Surgical Ward',
    kind: 'WARD',
    dailyCapacity: 0,
    reservePct: 0,
    closeTime: '23:59',
  },
  {
    code: 'ICU',
    name: 'Intensive Care Unit',
    kind: 'ICU',
    dailyCapacity: 0,
    reservePct: 0,
    closeTime: '23:59',
  },
];

export interface SeedStaff {
  staffCode: string;
  name: string;
  loginRole:
    | 'CLERK'
    | 'TRIAGE_NURSE'
    | 'NURSE'
    | 'DOCTOR'
    | 'WARD_INCHARGE'
    | 'ADMINISTRATOR'
    | 'MEDICAL_SUPERINTENDENT'
    | 'IT'
    | 'SYSADMIN';
  department: string | null;
  /** Dev-only test PIN. */
  pin?: string;
  /** Dev-only test password (full login roles). */
  password?: string;
  /** Duty roles held at seed time (department = own department unless given). */
  duty?: { role: string; department?: string }[];
}

export const DEV_PASSWORD = 'synthetic-dev-password';

export const staff: SeedStaff[] = [
  {
    staffCode: 'C101',
    name: 'Clerk One (synthetic)',
    loginRole: 'CLERK',
    department: 'SONC-OPD',
    pin: '1111',
  },
  {
    staffCode: 'C102',
    name: 'Clerk Two (synthetic)',
    loginRole: 'CLERK',
    department: 'ED',
    pin: '1112',
  },
  {
    staffCode: 'N201',
    name: 'Triage Nurse OPD (synthetic)',
    loginRole: 'TRIAGE_NURSE',
    department: 'SONC-OPD',
    pin: '2221',
    duty: [{ role: 'TRIAGE_LEAD' }],
  },
  {
    staffCode: 'N202',
    name: 'Triage Nurse ED (synthetic)',
    loginRole: 'TRIAGE_NURSE',
    department: 'ED',
    pin: '2222',
    duty: [{ role: 'TRIAGE_LEAD' }],
  },
  {
    staffCode: 'N203',
    name: 'Ward Nurse (synthetic)',
    loginRole: 'NURSE',
    department: 'SURG-WARD',
    pin: '2223',
    duty: [{ role: 'WARD_NURSE' }],
  },
  {
    staffCode: 'D301',
    name: 'Casualty Medical Officer (synthetic)',
    loginRole: 'DOCTOR',
    department: 'ED',
    pin: '3331',
    duty: [{ role: 'CASUALTY_MO' }],
  },
  {
    staffCode: 'D302',
    name: 'Oncology Resident (synthetic)',
    loginRole: 'DOCTOR',
    department: 'SONC-OPD',
    pin: '3332',
    duty: [{ role: 'DEPT_DUTY_INCHARGE' }],
  },
  {
    staffCode: 'D303',
    name: 'Head of Surgical Oncology (synthetic)',
    loginRole: 'DOCTOR',
    department: 'SONC-OPD',
    pin: '3333',
    duty: [{ role: 'DEPARTMENT_HEAD' }],
  },
  {
    staffCode: 'W401',
    name: 'Ward In-charge (synthetic)',
    loginRole: 'WARD_INCHARGE',
    department: 'SURG-WARD',
    pin: '4441',
    duty: [{ role: 'HEAD_NURSE' }],
  },
  {
    staffCode: 'M501',
    name: 'Duty Medical Superintendent (synthetic)',
    loginRole: 'MEDICAL_SUPERINTENDENT',
    department: null,
    pin: '5551',
    password: DEV_PASSWORD,
    duty: [{ role: 'DUTY_MS', department: 'ED' }],
  },
  {
    staffCode: 'A601',
    name: 'Duty Administrator (synthetic)',
    loginRole: 'ADMINISTRATOR',
    department: null,
    password: DEV_PASSWORD,
    duty: [{ role: 'DUTY_ADMIN', department: 'ED' }],
  },
  {
    staffCode: 'I701',
    name: 'IT On Call (synthetic)',
    loginRole: 'IT',
    department: null,
    password: DEV_PASSWORD,
    duty: [{ role: 'IT_ON_CALL', department: 'ED' }],
  },
  {
    staffCode: 'S801',
    name: 'System Administrator (synthetic)',
    loginRole: 'SYSADMIN',
    department: null,
    password: DEV_PASSWORD,
  },
];

export interface SeedDevice {
  label: string;
  location: string;
  department: string;
  tokenBlockStart: number;
  tokenBlockEnd: number;
  /** Dev-only fixed secret so the local web app can be paired without the admin screen. */
  devSecret: string;
}

export const devices: SeedDevice[] = [
  {
    label: 'SONC counter 1',
    location: 'Surgical Oncology OPD counter 1',
    department: 'SONC-OPD',
    tokenBlockStart: 1001,
    tokenBlockEnd: 1999,
    devSecret: 'dev-secret-sonc-counter-1',
  },
  {
    label: 'SONC triage 1',
    location: 'Surgical Oncology OPD triage desk',
    department: 'SONC-OPD',
    tokenBlockStart: 2001,
    tokenBlockEnd: 2999,
    devSecret: 'dev-secret-sonc-triage-1',
  },
  {
    label: 'ED counter 1',
    location: 'Emergency registration',
    department: 'ED',
    tokenBlockStart: 3001,
    tokenBlockEnd: 3999,
    devSecret: 'dev-secret-ed-counter-1',
  },
  {
    label: 'ED triage 1',
    location: 'Emergency triage bay',
    department: 'ED',
    tokenBlockStart: 4001,
    tokenBlockEnd: 4999,
    devSecret: 'dev-secret-ed-triage-1',
  },
];

export const rooms = [
  { department: 'SONC-OPD', label: 'Room 12', qrCode: 'ROOM-SONC-12' },
  { department: 'SONC-OPD', label: 'Room 14', qrCode: 'ROOM-SONC-14' },
  { department: 'ED', label: 'Resus 1', qrCode: 'ROOM-ED-R1' },
];

export interface SeedBed {
  ward: string;
  label: string;
  kind: string;
  status: 'OCCUPIED' | 'VACANT' | 'CLEANING' | 'RESERVED' | 'OUT_OF_SERVICE';
}

/** One vacant surgical bed, so the M5 "declined while a bed is vacant" mismatch can be shown. */
export const beds: SeedBed[] = [
  ...Array.from({ length: 12 }, (_, i): SeedBed => ({
    ward: 'SURG-WARD',
    label: `SW-${i + 1}`,
    kind: 'GENERAL_SURGICAL',
    status: i < 11 ? 'OCCUPIED' : 'VACANT',
  })),
  ...Array.from({ length: 4 }, (_, i): SeedBed => ({
    ward: 'ICU',
    label: `ICU-${i + 1}`,
    kind: 'ICU',
    status: 'OCCUPIED',
  })),
];

export interface SeedPatient {
  key: string;
  uhid: string;
  name: string;
  yearOfBirth: number;
  sex: 'F' | 'M' | 'O';
  preferredLanguage: 'or' | 'hi' | 'en';
  activeCancerTreatment?: boolean;
  /** Days since surgery, if post-op. */
  surgeryDaysAgo?: number;
  organFailure?: boolean;
  /** Labs, hours ago. */
  labs?: {
    code: 'NA' | 'LACTATE';
    value: number;
    unit: string;
    hoursAgo: number;
    source?: 'LIS' | 'MANUAL';
  }[];
  sosReferral?: { from: string; to: string; note: string };
  /** Doctor-ordered review in this department today. */
  reviewDueToday?: string;
}

export const patients: SeedPatient[] = [
  {
    // The origin case, synthetic (Section 10 setup). Not the real patient's name or data.
    key: 'origin',
    uhid: 'SYN-0000001',
    name: 'Origin Case (synthetic)',
    yearOfBirth: 1946,
    sex: 'F',
    preferredLanguage: 'or',
    activeCancerTreatment: true,
    labs: [
      { code: 'NA', value: 126, unit: 'mmol/L', hoursAgo: 6 },
      { code: 'LACTATE', value: 3.1, unit: 'mmol/L', hoursAgo: 6 },
    ],
    sosReferral: {
      from: 'SONC-OPD',
      to: 'SURG-WARD',
      note: 'SOS admission: suspected subacute intestinal obstruction.',
    },
  },
  {
    key: 'second-sos',
    uhid: 'SYN-0000002',
    name: 'Second SOS Patient (synthetic)',
    yearOfBirth: 1958,
    sex: 'M',
    preferredLanguage: 'hi',
    activeCancerTreatment: true,
    sosReferral: {
      from: 'SONC-OPD',
      to: 'SURG-WARD',
      note: 'SOS admission: post-chemotherapy fever.',
    },
  },
  {
    key: 'routine-chemo',
    uhid: 'SYN-0000003',
    name: 'Routine Chemotherapy Patient (synthetic)',
    yearOfBirth: 1970,
    sex: 'F',
    preferredLanguage: 'or',
    activeCancerTreatment: true,
  },
  {
    key: 'continuity-due',
    uhid: 'SYN-0000004',
    name: 'Continuity Review Patient (synthetic)',
    yearOfBirth: 1965,
    sex: 'M',
    preferredLanguage: 'en',
    surgeryDaysAgo: 12,
    reviewDueToday: 'SONC-OPD',
  },
  {
    key: 'well-adult',
    uhid: 'SYN-0000005',
    name: 'Well Adult (synthetic)',
    yearOfBirth: 1992,
    sex: 'O',
    preferredLanguage: 'hi',
  },
];

/** Extra synthetic general-pool patients, so the Surgical Oncology general pool can be filled in demos. */
export const fillerPatientCount = 80;
