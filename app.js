// Paws in Waiting: front end. Everything runs in the browser; there is no server.
import { longStayRisk } from './long_stay_scorer.js';

const WEEKLY_CARE_RM = 25;          // assumption, same as the notebook
const LONG_STAY_DAYS = 120;         // "not adopted within 100 days" counted as 120 days, a floor
const ADOPTED_MEAN_DAYS = 26;       // mean of the range midpoints for pets adopted within 100 days
const MATCH_PER_PET_RM = 50;        // demo: a business sponsor matches the first RM 50 per pet
const LEDGER_KEY = 'piw-ledger-v1';

// Same keyword rules as the notebook (section 3).
const KEYWORDS = {
  kw_spay_neuter: /neuter|spay|steril/i,
  kw_vet: /\bvet|medical|treatment|clinic/i,
  kw_urgent: /urgent|asap|need(s)? a home|moving/i,
  kw_toilet_trained: /toilet|litter.?trained|potty/i,
  kw_friendly: /friendly|playful|manja|affectionate|cute/i,
};

let model = null;
let labels = null;

// ---------- features: a line-for-line copy of features_from_form() in the notebook ----------

export function featuresFromForm(f) {
  const d = f.description || '';
  const chars = Array.from(d);                      // code points, like Python's len()
  const isUpper = (c) => c !== c.toLowerCase() && c === c.toUpperCase();
  const row = {
    dog: f.type === 1 ? 1 : 0,
    age_months: f.age,
    breed1: f.breed1,
    mixed_breed: f.breed1 === 307 ? 1 : 0,
    second_breed: f.breed2 > 0 ? 1 : 0,
    gender: f.gender,
    color1: f.color1,
    n_colors: [f.color1, f.color2, f.color3].filter((c) => c > 0).length,
    maturity_size: f.maturity,
    fur_length: f.fur,
    vaccinated: f.vaccinated,
    dewormed: f.dewormed,
    sterilized: f.sterilized,
    health: f.health,
    quantity: f.quantity,
    fee: f.fee,
    state: f.state,
    photos: f.photos,
    videos: f.videos,
    has_name: f.name ? 1 : 0,
    desc_chars: chars.length,
    desc_words: d.split(/\s+/).filter(Boolean).length,
    desc_upper_ratio: chars.filter(isUpper).length / Math.max(1, chars.length),
    desc_non_ascii: chars.filter((c) => c.codePointAt(0) > 127).length / Math.max(1, chars.length),
  };
  for (const [k, re] of Object.entries(KEYWORDS)) row[k] = re.test(d) ? 1 : 0;
  row.description = d;   // the scorer turns this into text_score
  return row;
}

export function scoreForm(f, m = model) {
  return longStayRisk(featuresFromForm(f), m);
}

// What the extra wait is likely to cost, from the calibrated probability.
function careGoal(p) {
  const expectedDays = p * LONG_STAY_DAYS + (1 - p) * ADOPTED_MEAN_DAYS;
  const weeks = Math.max(1, Math.round(expectedDays / 7));
  return { weeks, rm: weeks * WEEKLY_CARE_RM };
}

function riskBand(p) {
  if (p >= 0.5) return { label: 'High', cls: 'high' };
  if (p >= 0.3) return { label: 'Raised', cls: 'mid' };
  return { label: 'Low', cls: 'low' };
}

const pct = (p) => `${Math.round(p * 100)}%`;
const inTen = (p) => Math.max(0, Math.min(10, Math.round(p * 10)));

// ---------- session checks (same rules as the notebook's abuse filter) ----------

const session = {
  events: [],
  failedPayments: 0,
  honeypot: false,
  started: performance.now(),
};

function logEvent() {
  session.events.push(performance.now());
  if (session.events.length > 200) session.events.shift();
  updateSessionStatus();
}

function sessionSignals() {
  const t = session.events;
  if (t.length < 4) return { perMin: 0, gapCv: 1, flagged: session.honeypot || session.failedPayments >= 2 };
  const spanMin = Math.max((t[t.length - 1] - t[0]) / 60000, 1 / 60);
  const gaps = t.slice(1).map((x, i) => x - t[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
  const perMin = t.length / spanMin;
  const gapCv = mean > 0 ? sd / mean : 0;
  const flagged = session.honeypot || perMin > 20 && t.length >= 10 || gapCv < 0.35 && t.length >= 10 || session.failedPayments >= 2;
  return { perMin, gapCv, flagged };
}

function updateSessionStatus() {
  const el = document.getElementById('session-status');
  if (!el) return;
  const s = sessionSignals();
  el.textContent = s.flagged
    ? 'This session is flagged: donations still go through, matched credit is held for review.'
    : 'This session passes the checks: matched credit applies.';
}

// ---------- ledger (per browser, demo only) ----------

function readLedger() {
  try {
    return JSON.parse(localStorage.getItem(LEDGER_KEY)) || {};
  } catch {
    return {};
  }
}

function writeLedger(ledger) {
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    /* storage can be blocked; the demo still works for this page view */
  }
}

let ledger = readLedger();

// ---------- demo pets (made up; no competition listing is shown on the site) ----------

const DEMO_PETS = [
  { id: 'bobo', name: 'Bobo', type: 1, age: 30, breed1: 307, breed2: 0, gender: 1, color1: 1, color2: 7, color3: 0, maturity: 2, fur: 1,
    vaccinated: 1, dewormed: 1, sterilized: 1, health: 1, quantity: 1, fee: 0, state: 41326, photos: 6, videos: 1,
    description: 'Bobo was found near a construction site. He is shy with strangers at first but very loyal once he knows you. Vaccinated and neutered.' },
  { id: 'kiki', name: 'Kiki', type: 2, age: 2, breed1: 265, breed2: 0, gender: 2, color1: 6, color2: 7, color3: 0, maturity: 2, fur: 1,
    vaccinated: 2, dewormed: 1, sterilized: 2, health: 1, quantity: 1, fee: 0, state: 41401, photos: 5, videos: 1,
    description: 'Playful and manja kitten, litter trained, loves to chase strings and sleep on laps. Looking for a loving indoor home.' },
  { id: 'tiger', name: 'Tiger', type: 2, age: 48, breed1: 299, breed2: 0, gender: 1, color1: 3, color2: 0, color3: 0, maturity: 2, fur: 1,
    vaccinated: 1, dewormed: 1, sterilized: 1, health: 2, quantity: 1, fee: 0, state: 41324, photos: 1, videos: 0,
    description: 'Older boy with a healed leg injury. Calm and quiet.' },
  { id: 'snow', name: 'Snow', type: 1, age: 6, breed1: 307, breed2: 0, gender: 2, color1: 7, color2: 0, color3: 0, maturity: 2, fur: 2,
    vaccinated: 1, dewormed: 1, sterilized: 2, health: 1, quantity: 1, fee: 0, state: 41326, photos: 5, videos: 1,
    description: 'Snow is a gentle, playful young dog who loves walks. Vaccinated and dewormed, friendly with other dogs and kids, toilet trained.' },
  { id: 'litter-ipoh', name: 'Three kittens from Ipoh', short: 'the kittens', type: 2, age: 1, breed1: 265, breed2: 0, gender: 3, color1: 2, color2: 1, color3: 0, maturity: 2, fur: 1,
    vaccinated: 2, dewormed: 2, sterilized: 2, health: 1, quantity: 3, fee: 0, state: 41330, photos: 6, videos: 1,
    description: 'Three cute kittens found in a box. Healthy, eating well, litter trained. Can be adopted together or separately.' },
  { id: 'hitam', name: 'Hitam', type: 1, age: 60, breed1: 307, breed2: 0, gender: 1, color1: 1, color2: 0, color3: 0, maturity: 3, fur: 1,
    vaccinated: 1, dewormed: 1, sterilized: 1, health: 1, quantity: 1, fee: 0, state: 41326, photos: 0, videos: 0,
    description: 'Adult male dog. Urgent, rescuer is moving.' },
  { id: 'mochi', name: 'Mochi', type: 2, age: 8, breed1: 266, breed2: 0, gender: 2, color1: 5, color2: 7, color3: 0, maturity: 2, fur: 2,
    vaccinated: 1, dewormed: 1, sterilized: 1, health: 1, quantity: 1, fee: 50, state: 41327, photos: 4, videos: 0,
    description: 'Sweet and gentle girl, spayed and vaccinated. Gets along with other cats. Toilet trained.' },
  { id: 'rocky', name: 'Rocky', type: 1, age: 5, breed1: 307, breed2: 0, gender: 1, color1: 2, color2: 3, color3: 0, maturity: 2, fur: 1,
    vaccinated: 2, dewormed: 1, sterilized: 2, health: 1, quantity: 1, fee: 0, state: 41336, photos: 3, videos: 0,
    description: 'Friendly young dog found at a petrol station. Dewormed, good with kids, learning to walk on a leash.' },
];

function raised(id) {
  return (ledger[id] && ledger[id].total) || 0;
}

function renderQueue() {
  const filter = document.getElementById('filter-type').value;
  const pets = DEMO_PETS
    .map((p) => ({ ...p, risk: scoreForm(p) }))
    .filter((p) => filter === 'all' || String(p.type) === filter)
    .sort((a, b) => b.risk - a.risk);

  const cards = document.getElementById('cards');
  cards.innerHTML = '';
  for (const p of pets) {
    const band = riskBand(p.risk);
    const goal = careGoal(p.risk);
    const got = raised(p.id);
    const share = Math.min(1, got / goal.rm);
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <div class="avatar ${p.type === 1 ? 'dog' : 'cat'}" aria-hidden="true">${p.name.slice(0, 1)}</div>
      <div class="card-body">
        <h3></h3>
        <p class="meta"></p>
        <p class="desc"></p>
        <p class="risk ${band.cls}"><strong>${band.label} wait risk:</strong>
          about ${inTen(p.risk)} in 10 pets like this are still waiting after 100 days.</p>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${goal.rm}" aria-valuenow="${got}"
             aria-label="Raised so far"><span style="width:${(share * 100).toFixed(0)}%"></span></div>
        <p class="small">RM ${got} of RM ${goal.rm} raised, about ${goal.weeks} weeks of care</p>
        <p class="small muted pledges"></p>
        <button class="btn primary sponsor"></button>
      </div>`;
    // user-facing text goes in with textContent, never as HTML
    card.querySelector('h3').textContent = p.name;
    card.querySelector('.meta').textContent =
      `${p.type === 1 ? 'Dog' : 'Cat'} · ${ageText(p.age)} · ${stateName(p.state)}`;
    card.querySelector('.desc').textContent = p.description;
    card.querySelector('.sponsor').textContent = `Sponsor ${p.short || p.name}`;
    const e = ledger[p.id] || {};
    const notes = [];
    if (e.monthly) notes.push(`${e.monthly} monthly sponsor${e.monthly === 1 ? '' : 's'}`);
    if (e.held) notes.push(`RM ${e.held} matched credit on hold for review`);
    card.querySelector('.pledges').textContent = notes.join(' · ');
    card.querySelector('.sponsor').addEventListener('click', () => openCheckout(p, goal));
    cards.appendChild(card);
  }
  document.getElementById('queue-count').textContent = `${pets.length} pets, riskiest first`;
}

function ageText(months) {
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`;
  const y = Math.floor(months / 12);
  return `${y} year${y === 1 ? '' : 's'}`;
}

function stateName(id) {
  const s = labels && labels.states.find((x) => x.id === id);
  return s ? s.name : 'Malaysia';
}

// ---------- checkout (sandbox) ----------

let checkoutPet = null;
let checkoutOpenedAt = 0;

function openCheckout(pet, goal) {
  checkoutPet = pet;
  checkoutOpenedAt = performance.now();
  const dlg = document.getElementById('checkout');
  document.getElementById('co-name').textContent = pet.name;
  document.getElementById('co-goal').textContent =
    `Goal: RM ${goal.rm} for about ${goal.weeks} weeks of food, litter and basic vet care.`;
  document.getElementById('co-error').hidden = true;
  document.getElementById('checkout-form').reset();
  dlg.returnValue = '';
  dlg.showModal();
}

function handleCheckout(ev) {
  const dlg = document.getElementById('checkout');
  if (dlg.returnValue !== 'pay' || !checkoutPet) return;
  const form = document.getElementById('checkout-form');
  const data = new FormData(form);
  const custom = Number(data.get('custom'));
  const amount = custom >= 5 && custom <= 1000 ? Math.round(custom) : Number(data.get('amount'));
  const err = document.getElementById('co-error');

  // Nobody picks an amount and confirms in under a second; count it like a failed attempt.
  if (performance.now() - checkoutOpenedAt < 800) {
    session.failedPayments += 1;
    updateSessionStatus();
    showCheckoutError(err, 'That was too fast to be a person. Please try again.');
    return;
  }
  if (data.get('decline')) {
    session.failedPayments += 1;
    updateSessionStatus();
    showCheckoutError(err, 'The (simulated) payment was declined. Nothing was charged.');
    return;
  }

  const signals = sessionSignals();
  const monthly = Boolean(data.get('monthly'));
  const entry = { total: 0, matched: 0, held: 0, gifts: 0, monthly: 0, ...ledger[checkoutPet.id] };
  entry.total += amount;
  entry.gifts += 1;
  if (monthly) entry.monthly += 1;
  const matchLeft = Math.max(0, MATCH_PER_PET_RM - entry.matched - entry.held);
  const match = Math.min(matchLeft, amount);
  if (signals.flagged) entry.held += match; else { entry.matched += match; entry.total += match; }
  ledger[checkoutPet.id] = entry;
  writeLedger(ledger);
  renderQueue();
  const repeat = monthly ? ' It repeats monthly until adoption (simulated).' : '';
  toast(signals.flagged
    ? `Thank you! RM ${amount} recorded (sandbox). Matched credit is on hold for this session.${repeat}`
    : `Thank you! RM ${amount} recorded (sandbox)${match ? `, plus RM ${match} matched by a sponsor` : ''}.${repeat}`);
}

function showCheckoutError(el, msg) {
  el.textContent = msg;
  el.hidden = false;
  document.getElementById('checkout').showModal();
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 5000);
}

// ---------- rescuer form ----------

function fillSelects() {
  const typeSel = document.querySelector('[name=type]');
  const fillBreeds = () => {
    const t = Number(typeSel.value);
    const list = labels.breeds.filter((b) => b.type === t).sort((a, b) => a.name.localeCompare(b.name));
    for (const [id, allowNone] of [['breed1', false], ['breed2', true]]) {
      const sel = document.getElementById(id);
      sel.innerHTML = '';
      if (allowNone) sel.add(new Option('None', '0'));
      sel.add(new Option('Mixed breed', '307', id === 'breed1', id === 'breed1'));
      for (const b of list) if (b.id !== 307) sel.add(new Option(b.name, String(b.id)));
    }
  };
  typeSel.addEventListener('change', fillBreeds);
  fillBreeds();

  for (const sel of document.querySelectorAll('.color-select')) {
    if (sel.dataset.allowNone === 'true') sel.add(new Option('None', '0'));
    for (const c of labels.colors) sel.add(new Option(c.name, String(c.id)));
  }
  const st = document.getElementById('state');
  for (const s of [...labels.states].sort((a, b) => a.name.localeCompare(b.name))) {
    st.add(new Option(s.name, String(s.id), s.id === 41326, s.id === 41326));
  }
}

const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

function readForm(form) {
  const d = new FormData(form);
  const num = (k) => Number(d.get(k));
  return {
    name: String(d.get('name') || '').trim(),
    type: num('type'),
    age: clampInt(d.get('age'), 0, 255, 6),
    breed1: num('breed1'),
    breed2: num('breed2'),
    gender: num('gender'),
    color1: num('color1'),
    color2: num('color2'),
    color3: num('color3'),
    maturity: num('maturity'),
    fur: num('fur'),
    vaccinated: num('vaccinated'),
    dewormed: num('dewormed'),
    sterilized: num('sterilized'),
    health: num('health'),
    quantity: clampInt(d.get('quantity'), 1, 20, 1),
    fee: clampInt(d.get('fee'), 0, 3000, 0),
    state: num('state'),
    photos: clampInt(d.get('photos'), 0, 30, 0),
    videos: clampInt(d.get('videos'), 0, 10, 0),
    description: String(d.get('description') || '').slice(0, 4000),
    history: num('history'),
    honeypot: String(d.get('website') || ''),
  };
}

// Small "what if" checks: change one thing the rescuer controls and re-score.
function suggestions(f, p) {
  const tips = [];
  const tryChange = (patch, text) => {
    const q = scoreForm({ ...f, ...patch });
    if (p - q >= 0.02) tips.push({ text, drop: p - q });
  };
  if (f.photos < 4) tryChange({ photos: 4 }, 'Add photos so there are at least four.');
  if (f.videos === 0) tryChange({ videos: 1 }, 'Add a short video.');
  if (!f.name) tryChange({ name: 'x' }, 'Give the pet a name.');
  if (f.description.split(/\s+/).filter(Boolean).length < 40) {
    tryChange({ description: `${f.description} Friendly and playful, toilet trained, vaccinated and dewormed, gets along with other pets.` },
      'Write a longer description: temperament, habits, health, who they get along with (only if true).');
  }
  if (f.fee > 0) tryChange({ fee: 0 }, 'Consider a lower adoption fee.');
  return tips.sort((a, b) => b.drop - a.drop).slice(0, 3);
}

function handleForm(ev) {
  ev.preventDefault();
  const form = ev.target;
  const f = readForm(form);
  const out = document.getElementById('result');
  out.hidden = false;
  out.innerHTML = '';

  if (f.honeypot) {
    session.honeypot = true;
    updateSessionStatus();
    out.textContent = 'Something went wrong. Please reload the page and try again.';
    return;
  }

  const p = scoreForm(f);
  const band = riskBand(p);
  const goal = careGoal(p);
  const needsLook = f.history === 0 || f.photos === 0;

  const head = document.createElement('h3');
  head.textContent = `${band.label} wait risk: ${pct(p)}`;
  head.className = `risk ${band.cls}`;
  const line = document.createElement('p');
  line.textContent = `About ${inTen(p)} in 10 listings like this one were still waiting for a home after 100 days.`;
  out.append(head, line);

  if (needsLook) {
    const note = document.createElement('p');
    note.className = 'note';
    note.textContent = f.history === 0
      ? 'First listing? The model tends to under-estimate the wait for first-time rescuers (their pets wait longer than it predicts), so a volunteer will review this listing before it joins the sponsor queue.'
      : 'Listings without photos are where the model is least reliable, so a volunteer will look at this one before it joins the sponsor queue.';
    out.append(note);
  }

  const tips = suggestions(f, p);
  if (tips.length) {
    const h = document.createElement('h4');
    h.textContent = 'What could shorten the wait';
    const ul = document.createElement('ul');
    for (const t of tips) {
      const li = document.createElement('li');
      li.textContent = `${t.text} (score drops by about ${Math.round(t.drop * 100)} points)`;
      ul.append(li);
    }
    const caveat = document.createElement('p');
    caveat.className = 'muted small';
    caveat.textContent = 'These are what the model associates with shorter waits in past listings, not guarantees.';
    out.append(h, ul, caveat);
  }

  if (p >= 0.3) {
    const box = document.createElement('div');
    box.className = 'sponsor-box';
    const h = document.createElement('h4');
    h.textContent = 'Eligible for a "sponsor my wait" card';
    const t = document.createElement('p');
    t.textContent = `Suggested goal: RM ${goal.rm}, about ${goal.weeks} weeks of care at RM ${WEEKLY_CARE_RM} a week. ` +
      'On PetFinder.my this would appear on the pet\'s page and in the sponsor queue above.';
    box.append(h, t);
    out.append(box);
  }
  out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---------- start ----------

async function loadJson(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

async function init() {
  try {
    [model, labels] = await Promise.all([loadJson('long_stay_model.json'), loadJson('labels.json')]);
  } catch (e) {
    const el = document.getElementById('load-error');
    el.textContent = `Could not load the model files (${e.message}). If you opened index.html directly from disk, serve the folder over HTTP instead.`;
    el.hidden = false;
    return;
  }
  fillSelects();
  renderQueue();
  updateSessionStatus();
  document.getElementById('filter-type').addEventListener('change', renderQueue);
  document.getElementById('pet-form').addEventListener('submit', handleForm);
  document.getElementById('checkout').addEventListener('close', handleCheckout);
  document.addEventListener('click', logEvent, { capture: true, passive: true });
}

if (typeof document !== 'undefined' && document.getElementById('pet-form')) init();
