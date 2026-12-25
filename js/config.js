export const firebaseConfig = {
  apiKey: "AIzaSyCJwnTPMvlFth2qFEtcOfaILIpfp0LiTFE",
  authDomain: "captaincon-2027-planner.firebaseapp.com",
  projectId: "captaincon-2027-planner",
  storageBucket: "captaincon-2027-planner.firebasestorage.app",
  messagingSenderId: "621427864996",
  appId: "1:621427864996:web:afa281f8b40c9c52387d31"
};

export const DEFAULT_CAPTAINCON = {
  id: 'captaincon-2027',
  name: 'CaptainCon 2027',
  startDate: '2027-02-05',
  endDate: '2027-02-07',
  days: ['Friday', 'Saturday', 'Sunday'],
  startHour: 9,
  endHour: 24,
  hasDefaultEvents: true
};

export const EMPTY_FALLBACK_CON = {
  id: '',
  name: '',
  days: ['Friday', 'Saturday', 'Sunday'],
  startHour: 9,
  endHour: 24
};

export const USERS = ['scott', 'sean', 'laura', 'dave'];

export const USER_META = {
  scott: { label: 'Scott', short: 'Sc', pill: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  sean: { label: 'Sean', short: 'S', pill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  laura: { label: 'Laura', short: 'L', pill: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  dave: { label: 'Dave', short: 'D', pill: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
};

export const BADGE_COLOR_OPTIONS = [
  { id: 'purple', label: 'Purple', hex: '#a855f7', pill: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981', pill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  { id: 'sky', label: 'Sky', hex: '#0ea5e9', pill: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b', pill: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { id: 'rose', label: 'Rose', hex: '#f43f5e', pill: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
  { id: 'cyan', label: 'Cyan', hex: '#06b6d4', pill: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' },
  { id: 'lime', label: 'Lime', hex: '#84cc16', pill: 'bg-lime-500/20 text-lime-300 border-lime-500/40' },
  { id: 'orange', label: 'Orange', hex: '#f97316', pill: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
  { id: 'pink', label: 'Pink', hex: '#ec4899', pill: 'bg-pink-500/20 text-pink-300 border-pink-500/40' },
  { id: 'teal', label: 'Teal', hex: '#14b8a6', pill: 'bg-teal-500/20 text-teal-300 border-teal-500/40' },
  { id: 'violet', label: 'Violet', hex: '#8b5cf6', pill: 'bg-violet-500/20 text-violet-300 border-violet-500/40' },
  { id: 'yellow', label: 'Yellow', hex: '#eab308', pill: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40' },
  { id: 'fuchsia', label: 'Fuchsia', hex: '#d946ef', pill: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40' }
];

export const MEMBER_BADGE_PALETTE = BADGE_COLOR_OPTIONS.slice(4).map(c => c.pill);

export const CORE_EVENT_TYPES = ['RPG', 'Class', 'Demo', 'Game', 'Event'];

export const TYPE_STYLES = {
  RPG: { bar: 'bg-indigo-600/85 hover:bg-indigo-500 border-indigo-400/70', badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40', tag: 'bg-indigo-600 text-white' },
  Class: { bar: 'bg-rose-600/85 hover:bg-rose-500 border-rose-400/70', badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40', tag: 'bg-rose-600 text-white' },
  Demo: { bar: 'bg-teal-600/85 hover:bg-teal-500 border-teal-400/70', badge: 'bg-teal-500/20 text-teal-300 border-teal-500/40', tag: 'bg-teal-600 text-white' },
  Game: { bar: 'bg-amber-600/85 hover:bg-amber-500 border-amber-400/70', badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40', tag: 'bg-amber-600 text-white' },
  Event: { bar: 'bg-lime-600/85 hover:bg-lime-500 border-lime-400/70', badge: 'bg-lime-500/20 text-lime-300 border-lime-500/40', tag: 'bg-lime-600 text-white' }
};

export const CUSTOM_PALETTE = [
  { bar: 'bg-fuchsia-600/85 hover:bg-fuchsia-500 border-fuchsia-400/70', badge: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40', tag: 'bg-fuchsia-600 text-white' },
  { bar: 'bg-cyan-600/85 hover:bg-cyan-500 border-cyan-400/70', badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40', tag: 'bg-cyan-600 text-white' },
  { bar: 'bg-orange-600/85 hover:bg-orange-500 border-orange-400/70', badge: 'bg-orange-500/20 text-orange-300 border-orange-500/40', tag: 'bg-orange-600 text-white' },
  { bar: 'bg-emerald-600/85 hover:bg-emerald-500 border-emerald-400/70', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', tag: 'bg-emerald-600 text-white' }
];

export const RAW_EVENTS = [
  { id: 'cc-1', type: 'RPG', name: 'Call of Cthulhu: The Necropolis', cost: '$0', supplies: 'NA', sean: 'High', laura: '', dave: '', scott: '', slots: { Friday: ['1:00 PM - 5:00 PM'] }, links: ['https://tabletop.events/conventions/captaincon-2027'] },
  { id: 'cc-2', type: 'RPG', name: 'Mothership: Another Bug Hunt', cost: '$0', supplies: 'Dice', sean: 'High', laura: 'Medium', dave: '', scott: '', slots: { Friday: ['7:00 PM - 11:00 PM'] }, links: ['https://tabletop.events/conventions/captaincon-2027'] },
  { id: 'cc-3', type: 'Class', name: 'Speed Painting Monsters', cost: '$20', supplies: 'Brushes', sean: '', laura: 'High', dave: '', scott: '', slots: { Friday: ['10:00 AM - 12:00 PM'] }, links: ['https://tabletop.events/conventions/captaincon-2027'] },
  { id: 'cc-4', type: 'Demo', name: 'Trench Crusade Open Demo', cost: '$0', supplies: 'NA', sean: 'Medium', laura: '', dave: '', scott: '', slots: { Friday: ['12:00 PM - 4:00 PM'], Saturday: ['10:00 AM - 2:00 PM'] }, links: [] },
  { id: 'cc-5', type: 'Game', name: 'Blood on the Clocktower', cost: '$5', supplies: 'NA', sean: 'High', laura: 'High', dave: '', scott: '', slots: { Friday: ['8:00 PM - 11:00 PM'], Saturday: ['8:00 PM - 11:00 PM'] }, links: [] },
  { id: 'cc-6', type: 'RPG', name: 'Vaesen: A Wicked Secret', cost: '$0', supplies: 'NA', sean: 'Medium', laura: 'High', dave: '', scott: '', slots: { Saturday: ['9:00 AM - 1:00 PM'] }, links: [] },
  { id: 'cc-7', type: 'RPG', name: 'Dragonbane: Riddermound', cost: '$0', supplies: 'Dice', sean: 'High', laura: 'Medium', dave: '', scott: '', slots: { Saturday: ['2:00 PM - 6:00 PM'] }, links: [] },
  { id: 'cc-8', type: 'Class', name: 'Airbrushing Basics', cost: '$25', supplies: 'NA', sean: '', laura: 'High', dave: '', scott: '', slots: { Saturday: ['1:00 PM - 3:00 PM'] }, links: [] },
  { id: 'cc-9', type: 'Game', name: 'Nemesis Lockdown', cost: '$0', supplies: 'NA', sean: 'High', laura: '', dave: '', scott: '', slots: { Sunday: ['10:00 AM - 2:00 PM'] }, links: [] },
  { id: 'cc-10', type: 'Demo', name: 'Cyberpunk Combat Zone Demo', cost: '$0', supplies: 'NA', sean: 'Medium', laura: 'Medium', dave: '', scott: '', slots: { Sunday: ['11:00 AM - 3:00 PM'] }, links: [] }
];

export const NON_MEMBER_EVENT_FIELDS = new Set([
  'id', 'type', 'name', 'slots', 'cost', 'supplies', 'location',
  'ticketStatus', 'notes', 'links', 'sessions', 'totalSlots',
  'createdBy', 'createdByEmail', 'createdByKey',
  'eventNumber', 'tteSlug', 'tteGroupKey', 'slotDetails',
  'hostNames', 'description', 'ageRange',
  'maxTickets', 'soldCount', 'waitCount', 'startsRaw', 'startDateUtc',
  'durationMinutes', 'moreInfoUrl', 'room', 'space', 'dateCreated',
  'dateUpdated', 'viewUri', 'system', 'experience', 'canceledInImport',
  'importedAt'
]);

export const INTEREST_LEVEL_ORDER = ['High', 'Medium', 'Low'];

export const INTEREST_LEVEL_STYLES = {
  High: { label: 'High', pill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', heading: 'text-emerald-300' },
  Medium: { label: 'Medium', pill: 'bg-amber-500/20 text-amber-300 border-amber-500/40', heading: 'text-amber-300' },
  Low: { label: 'Low', pill: 'bg-sky-500/20 text-sky-300 border-sky-500/40', heading: 'text-sky-300' }
};

export const INTEREST_LEVEL_SCORE = { High: 3, Medium: 2, Low: 1 };

export const SESSION_CON_STORAGE_KEY = 'convPlanner_sessionConId';
export const SESSION_DAY_STORAGE_KEY = 'convPlanner_sessionDay';

export const TTE_STANDARD_HEADERS = [
  'Event Name', 'Event Number', 'Event Type', 'Host Names', 'Description',
  'Price', 'Age Range', 'Max Tickets', 'Sold Count', 'Wait Count',
  'Starts', 'Start Date (UTC)', 'Duration (minutes)', 'More Info',
  'Room', 'Space', 'Date Created', 'Date Updated', 'View URI'
];

export const TTE_REQUIRED_HEADERS = [
  'Event Name', 'Event Number', 'Event Type', 'Starts', 'Start Date (UTC)', 'Duration (minutes)'
];

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
