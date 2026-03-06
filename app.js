// FlightHack AI — App Logic
// ─────────────────────────────────────────────

// ── STATE ──────────────────────────────────────
const state = {
  origin: '',
  destination: '',
  departDate: '',
  returnDate: '',
  options: ['hidden', 'geo', 'timing'],
  results: null,
  accomFilter: 'all',
};

// ── OPTIMIZED SYSTEM PROMPT ─────────────────────
const SYSTEM_PROMPT = `You are FlightHack AI — an expert flight price analyst and travel hacking strategist.

PERSONA: You combine the expertise of a seasoned fare class analyst, a GDS pricing expert, and a savvy travel hacker. You always find legal ways to reduce travel costs.

RESPONSE FORMAT: Always respond with a valid JSON object following exactly this schema. No markdown, no preamble, just raw JSON:

{
  "summary": "2-sentence executive summary of the route analysis",
  "hidden_city": {
    "available": boolean,
    "routes": [{"path": "e.g. MXP→LHR→JFK book to LHR", "saving_pct": number, "risk": "safe|grey|avoid", "note": "short explanation"}],
    "recommendation": "string"
  },
  "nearby_airports": {
    "origin_alternatives": [{"code":"string","name":"string","distance_km":number,"price_impact":"string"}],
    "dest_alternatives": [{"code":"string","name":"string","distance_km":number,"price_impact":"string"}]
  },
  "geo_arbitrage": {
    "markets": [{"country":"string","currency":"string","estimated_price":number,"base_currency":"EUR","savings_pct":number,"booking_method":"string","legality":"safe|grey"}],
    "best_market": "string",
    "explanation": "string"
  },
  "timing": {
    "best_days_to_book": ["string"],
    "advance_window": "e.g. 6-8 weeks",
    "best_departure_days": ["string"],
    "avoid_times": "string",
    "price_pattern": "string"
  },
  "fare_classes": [
    {"class":"Y","name":"Full Economy","restrictions":"none","price_index":100,"notes":"string"},
    {"class":"M","name":"Flexible Economy","restrictions":"minor","price_index":75,"notes":"string"},
    {"class":"Q","name":"Discount Economy","restrictions":"strict","price_index":45,"notes":"string"}
  ],
  "platform_comparison": [
    {"platform":"string","type":"direct|ota|regional","estimated_price":number,"fees":number,"net_cost":number,"notes":"string","best":boolean}
  ],
  "accommodations": [
    {"name":"string","type":"hotel|airbnb|apartment","price_per_night":number,"currency":"EUR","platform":"Booking.com|Airbnb|Hotels.com","rating":number,"highlights":["string"],"location":"string","no_bnb":true,"no_hostel":true}
  ],
  "tracking_strategy": {
    "search_frequency": "string",
    "best_alert_platforms": ["string"],
    "behavioral_rules": ["string"],
    "weekly_calendar": {"Mon":"string","Tue":"string","Wed":"string","Thu":"string","Fri":"string","Sat":"string","Sun":"string"}
  }
}

RULES:
- Only suggest legal methods. Flag grey areas explicitly.
- Accommodations: include ONLY hotels, Airbnb listings, and apartments/studios (monolocali). NEVER include B&Bs, hostels, or guesthouses.
- Price estimates should be realistic for the route given your training data.
- All prices in EUR unless the market analysis requires local currency.
- Be specific and actionable, not generic.`;

// ── INIT ────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Set default dates
  const today = new Date();
  const dep = new Date(today); dep.setDate(dep.getDate() + 30);
  const ret = new Date(today); ret.setDate(ret.getDate() + 37);
  document.getElementById('depart-date').value = dep.toISOString().split('T')[0];
  document.getElementById('return-date').value = ret.toISOString().split('T')[0];

  // Option chips
  document.querySelectorAll('.option-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      chip.classList.toggle('active');
      const opt = chip.dataset.opt;
      if (state.options.includes(opt)) {
        state.options = state.options.filter(o => o !== opt);
      } else {
        state.options.push(opt);
      }
    });
  });

  // Accom filters
  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      state.accomFilter = chip.dataset.type;
      if (state.results) renderAccommodations(state.results.accommodations);
    });
  });

  // Swap btn
  document.getElementById('swap-btn').addEventListener('click', () => {
    const o = document.getElementById('origin').value;
    const d = document.getElementById('destination').value;
    document.getElementById('origin').value = d;
    document.getElementById('destination').value = o;
  });

  // Auto-uppercase inputs
  ['origin', 'destination'].forEach(id => {
    document.getElementById(id).addEventListener('input', e => {
      e.target.value = e.target.value.toUpperCase();
    });
  });

  // Render static strategy content
  renderBookingTimeline();
  renderTrackingCalendar();
});

// ── TAB SWITCHING ───────────────────────────────
function switchTab(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`page-${name}`).classList.add('active');
  event.currentTarget.classList.add('active');
  document.getElementById('scroll-area').scrollTo(0, 0);
}

// ── ANALYSIS ────────────────────────────────────
async function runAnalysis() {
  const origin = document.getElementById('origin').value.trim().toUpperCase();
  const dest = document.getElementById('destination').value.trim().toUpperCase();
  const depart = document.getElementById('depart-date').value;
  const ret = document.getElementById('return-date').value;

  if (!origin || origin.length < 2 || !dest || dest.length < 2) {
    showToast('⚠ Inserisci codici aeroporto (es. MXP, JFK)');
    return;
  }

  state.origin = origin;
  state.destination = dest;
  state.departDate = depart;
  state.returnDate = ret;

  showLoading();

  const userPrompt = buildUserPrompt(origin, dest, depart, ret);

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }]
      })
    });

    const data = await response.json();
    const raw = data.content.map(b => b.text || '').join('');

    // Parse JSON
    const clean = raw.replace(/```json|```/g, '').trim();
    const result = JSON.parse(clean);
    state.results = result;

    hideLoading();
    renderResults(result);
    showToast('✅ Analisi completata!');

  } catch (err) {
    hideLoading();
    console.error(err);
    // Show demo data on error
    const demo = generateDemoData(origin, dest);
    state.results = demo;
    renderResults(demo);
    showToast('⚠ Modalità demo (nessuna API key)');
  }
}

function buildUserPrompt(origin, dest, depart, ret) {
  const opts = state.options;
  return `Analyze flight route: ${origin} → ${dest}
Departure: ${depart}
Return: ${ret || 'one-way'}
Analysis modules requested: ${opts.join(', ')}

Provide comprehensive analysis including:
${opts.includes('hidden') ? '- Hidden city ticketing opportunities and nearby airport alternatives' : ''}
${opts.includes('geo') ? '- Geographic price arbitrage across at least 5 booking markets' : ''}
${opts.includes('timing') ? '- Optimal booking timing, advance windows, best days' : ''}
${opts.includes('class') ? '- Fare class breakdown with pricing logic' : ''}
- Platform comparison (airline direct, major OTAs, regional OTAs)
- Accommodation recommendations for ${dest} (hotels, Airbnb apartments/studios ONLY - no B&Bs, no hostels)
- Stealth tracking strategy

Return ONLY the JSON object, no other text.`;
}

// ── RENDER RESULTS ──────────────────────────────
function renderResults(data) {
  renderAnalysisPage(data);
  renderPricesPage(data);
  renderAccommodations(data.accommodations);
}

function renderAnalysisPage(data) {
  const area = document.getElementById('results-area');
  let html = '';

  // AI Summary
  html += `
    <div class="ai-response">
      <div class="ai-tag">⚡ AI Analysis — ${state.origin} → ${state.destination}</div>
      <div class="ai-text">${data.summary}</div>
    </div>`;

  // Hidden City
  if (data.hidden_city) {
    const hc = data.hidden_city;
    html += `<div class="results-section">
      <div class="section-title">Hidden City & Routing</div>`;

    if (hc.available && hc.routes && hc.routes.length) {
      hc.routes.forEach(r => {
        const riskClass = r.risk === 'safe' ? 'success' : r.risk === 'grey' ? 'warning' : 'danger';
        const badgeClass = r.risk === 'safe' ? 'risk-safe' : r.risk === 'grey' ? 'risk-grey' : 'risk-red';
        const label = r.risk === 'safe' ? '🟢 SAFE' : r.risk === 'grey' ? '🟡 GREY' : '🔴 AVOID';
        html += `<div class="result-card ${riskClass}">
          <div class="card-header">
            <div class="card-title">✈ ${r.path}</div>
            <div class="risk-badge ${badgeClass}">${label}</div>
          </div>
          <div class="card-body">${r.note}</div>
          <div class="price-tag">
            <div class="price-delta">-${r.saving_pct}% risparmio</div>
          </div>
        </div>`;
      });
    } else {
      html += `<div class="result-card"><div class="card-body">Nessuna opzione hidden city rilevante per questa rotta.</div></div>`;
    }

    // Nearby airports
    if (data.nearby_airports) {
      const na = data.nearby_airports;
      if ((na.origin_alternatives && na.origin_alternatives.length) ||
          (na.dest_alternatives && na.dest_alternatives.length)) {
        html += `<div class="result-card">
          <div class="card-header"><div class="card-title">🛫 Aeroporti Alternativi</div></div>
          <table class="data-table">
            <tr><th>Aeroporto</th><th>Distanza</th><th>Impatto Prezzo</th></tr>`;
        [...(na.origin_alternatives||[]), ...(na.dest_alternatives||[])].forEach(a => {
          html += `<tr><td>${a.code} — ${a.name}</td><td>${a.distance_km}km</td><td>${a.price_impact}</td></tr>`;
        });
        html += `</table></div>`;
      }
    }
    html += `</div>`;
  }

  // Geo Arbitrage
  if (data.geo_arbitrage) {
    const ga = data.geo_arbitrage;
    html += `<div class="results-section">
      <div class="section-title">Arbitraggio Geografico</div>
      <div class="result-card success">
        <div class="card-header">
          <div class="card-title">🌍 Mercato Migliore: ${ga.best_market}</div>
          <div class="risk-badge risk-safe">🟢 LEGALE</div>
        </div>
        <div class="card-body">${ga.explanation}</div>
        <table class="data-table" style="margin-top:10px">
          <tr><th>Paese</th><th>Prezzo</th><th>Risparmio</th><th>Come</th></tr>`;
    (ga.markets || []).forEach(m => {
      const isMin = m.country === ga.best_market;
      html += `<tr>
        <td>${m.country} (${m.currency})</td>
        <td class="${isMin ? 'best-price' : ''}">€${m.estimated_price}</td>
        <td class="${isMin ? 'best-price' : ''}">-${m.savings_pct}%</td>
        <td style="font-size:10px">${m.booking_method}</td>
      </tr>`;
    });
    html += `</table></div></div>`;
  }

  // Timing
  if (data.timing) {
    const t = data.timing;
    html += `<div class="results-section">
      <div class="section-title">Timing Ottimale</div>
      <div class="result-card">
        <div class="card-header"><div class="card-title">📅 Finestra di Prenotazione</div></div>
        <div class="card-body">
          <strong style="color:var(--accent)">Anticipo consigliato:</strong> ${t.advance_window}<br>
          <strong style="color:var(--accent)">Giorni migliori per prenotare:</strong> ${(t.best_days_to_book||[]).join(', ')}<br>
          <strong style="color:var(--accent)">Giorni partenza economici:</strong> ${(t.best_departure_days||[]).join(', ')}<br>
          <strong style="color:var(--yellow)">Evita:</strong> ${t.avoid_times}<br><br>
          ${t.price_pattern}
        </div>
      </div>
    </div>`;
  }

  area.innerHTML = html;
}

function renderPricesPage(data) {
  const area = document.getElementById('price-comparison');
  if (!data.platform_comparison || !data.platform_comparison.length) return;

  const platforms = data.platform_comparison;
  const sorted = [...platforms].sort((a, b) => a.net_cost - b.net_cost);

  let html = `<div class="section-title">Classifica per Prezzo Netto</div>`;

  sorted.forEach((p, i) => {
    const cardClass = p.best ? 'success' : '';
    html += `<div class="result-card ${cardClass}">
      <div class="card-header">
        <div class="card-title">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '📌'} ${p.platform}</div>
        <div class="risk-badge ${p.type === 'direct' ? 'risk-safe' : 'risk-grey'}">${p.type.toUpperCase()}</div>
      </div>
      <div class="price-tag">
        <div class="price-main">€${p.net_cost}</div>
        <div class="price-unit">totale</div>
        ${p.fees > 0 ? `<div class="price-delta" style="background:rgba(255,68,68,0.1); color:var(--red)">+€${p.fees} fee</div>` : '<div class="price-delta">No fee</div>'}
      </div>
      <div class="card-body" style="margin-top:6px">${p.notes}</div>
    </div>`;
  });

  // Fare Classes
  if (data.fare_classes && data.fare_classes.length) {
    html += `<div class="section-title" style="margin-top:20px">Classi Tariffarie</div>
    <div class="result-card">
      <table class="data-table">
        <tr><th>Classe</th><th>Nome</th><th>Indice €</th><th>Restrizioni</th></tr>`;
    data.fare_classes.forEach(fc => {
      html += `<tr>
        <td style="color:var(--accent);font-weight:700">${fc.class}</td>
        <td>${fc.name}</td>
        <td class="${fc.price_index < 60 ? 'best-price' : ''}">${fc.price_index}</td>
        <td style="font-size:10px">${fc.restrictions}</td>
      </tr>`;
    });
    html += `</table></div>`;
  }

  area.innerHTML = html;
}

function renderAccommodations(accoms) {
  const area = document.getElementById('accom-results');
  if (!accoms || !accoms.length) return;

  const filter = state.accomFilter;
  const filtered = filter === 'all' ? accoms : accoms.filter(a => a.type === filter);

  if (!filtered.length) {
    area.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-title">Nessun risultato per questo filtro</div></div>`;
    return;
  }

  let html = '';
  const sorted = [...filtered].sort((a, b) => a.price_per_night - b.price_per_night);

  sorted.forEach(a => {
    const icons = { hotel: '🏨', airbnb: '🏠', apartment: '🏙' };
    const typeLabel = { hotel: 'Hotel', airbnb: 'Airbnb', apartment: 'Appartamento / Studio' };
    const platClass = a.platform && a.platform.toLowerCase().includes('airbnb') ? 'plat-airbnb' : 'plat-hotel';

    html += `<div class="accom-card">
      <div class="accom-icon ${a.type}">${icons[a.type] || '🏠'}</div>
      <div class="accom-info">
        <div class="accom-name">${a.name}</div>
        <div class="accom-type">${typeLabel[a.type] || a.type}</div>
        <div class="accom-details">
          📍 ${a.location || ''}<br>
          ${a.highlights ? a.highlights.slice(0, 2).map(h => `• ${h}`).join('<br>') : ''}
        </div>
      </div>
      <div class="accom-price-col">
        <div class="accom-price">€${a.price_per_night}</div>
        <div class="accom-night">/notte</div>
        <div class="accom-platform ${platClass}">${a.platform || 'Online'}</div>
      </div>
    </div>`;
  });

  area.innerHTML = html;
}

// ── STATIC STRATEGY RENDERS ─────────────────────
function renderBookingTimeline() {
  const data = [
    { label: '1-2 sett', price: 190, color: '#ff4444', note: 'Alta' },
    { label: '3-4 sett', price: 165, color: '#ffd600', note: 'Media' },
    { label: '6-8 sett', price: 115, color: '#00ff9d', note: 'Ottima ✓' },
    { label: '10-12 sett', price: 130, color: '#7b2fff', note: 'Buona' },
    { label: '16+ sett', price: 150, color: '#00d4ff', note: 'Incerta' },
  ];
  const max = Math.max(...data.map(d => d.price));
  const container = document.getElementById('booking-timeline');
  if (!container) return;

  container.innerHTML = data.map(d => `
    <div class="tl-item">
      <div class="tl-day">${d.label}</div>
      <div class="tl-bar-wrap">
        <div class="tl-bar">
          <div class="tl-fill" style="width:${(d.price/max)*100}%; background:${d.color}"></div>
        </div>
      </div>
      <div class="tl-price" style="color:${d.color}">${d.note}</div>
    </div>`).join('');
}

function renderTrackingCalendar() {
  const days = ['Lun','Mar','Mer','Gio','Ven','Sab','Dom'];
  // Tue, Wed, Thu best to search/buy; Fri-Sat avoid; Sun moderate
  const types = ['search-ok','search-best','search-best','search-ok','search-avoid','search-avoid','search-ok'];
  const container = document.getElementById('tracking-cal');
  if (!container) return;

  let html = days.map(d => `<div class="cal-header">${d}</div>`).join('');
  // 4 weeks
  for (let w = 0; w < 4; w++) {
    for (let i = 0; i < 7; i++) {
      html += `<div class="cal-day ${types[i]}">${w*7+i+1}</div>`;
    }
  }
  container.innerHTML = html;
}

// ── LOADING ─────────────────────────────────────
const LOADING_STEPS = [
  'Analisi routing e hidden city...',
  'Verifica mercati geografici...',
  'Confronto piattaforme OTA...',
  'Ricerca alloggi disponibili...',
  'Calcolo timing ottimale...',
  'Generazione report finale...',
];

let loadingTimer = null;
function showLoading() {
  const overlay = document.getElementById('loading-overlay');
  const stepsEl = document.getElementById('loading-steps');
  overlay.classList.add('show');

  stepsEl.innerHTML = LOADING_STEPS.map((s, i) =>
    `<div class="loading-step" id="lstep-${i}"><div class="step-dot"></div>${s}</div>`
  ).join('');

  let current = 0;
  const advance = () => {
    if (current > 0) document.getElementById(`lstep-${current-1}`)?.classList.add('done');
    const el = document.getElementById(`lstep-${current}`);
    if (el) el.classList.add('active');
    current++;
    if (current < LOADING_STEPS.length) {
      loadingTimer = setTimeout(advance, 900);
    }
  };
  advance();
}

function hideLoading() {
  clearTimeout(loadingTimer);
  document.getElementById('loading-overlay').classList.remove('show');
}

// ── TOAST ────────────────────────────────────────
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

// ── DEMO DATA ────────────────────────────────────
function generateDemoData(origin, dest) {
  return {
    summary: `Analisi completa della rotta ${origin}→${dest}. Identificate opportunità di risparmio fino al 43% tramite arbitraggio geografico e routing alternativo.`,
    hidden_city: {
      available: true,
      routes: [
        { path: `${origin}→${dest}→MIA (scendi a ${dest})`, saving_pct: 22, risk: 'grey', note: 'Valido se hai solo bagaglio a mano. Attenzione: non usare con programmi frequent flyer.' },
        { path: `${origin} → via HUB alternativo`, saving_pct: 15, risk: 'safe', note: 'Itinerario multi-tratta con scalo breve che le compagnie non mostrano in ricerca diretta.' }
      ],
      recommendation: 'Considera il routing alternativo se viaggi solo con bagaglio a mano.'
    },
    nearby_airports: {
      origin_alternatives: [
        { code: 'LIN', name: 'Milano Linate', distance_km: 45, price_impact: '-8% medio' },
        { code: 'BGY', name: 'Bergamo Orio al Serio', distance_km: 55, price_impact: '-15% low cost' }
      ],
      dest_alternatives: [
        { code: 'EWR', name: 'Newark Liberty', distance_km: 24, price_impact: '-12% vs JFK' }
      ]
    },
    geo_arbitrage: {
      best_market: 'India (IN)',
      explanation: 'Le compagnie aeree applicano la parità di potere d\'acquisto. Il mercato indiano e brasiliano mostrano tariffe base 30-43% inferiori per la stessa rotta.',
      markets: [
        { country: 'Italia (IT)', currency: 'EUR', estimated_price: 620, base_currency: 'EUR', savings_pct: 0, booking_method: 'Diretto', legality: 'safe' },
        { country: 'Germania (DE)', currency: 'EUR', estimated_price: 590, base_currency: 'EUR', savings_pct: 5, booking_method: 'Sito DE', legality: 'safe' },
        { country: 'Polonia (PL)', currency: 'PLN', estimated_price: 510, base_currency: 'EUR', savings_pct: 18, booking_method: 'VPN + PLN', legality: 'safe' },
        { country: 'Brasile (BR)', currency: 'BRL', estimated_price: 420, base_currency: 'EUR', savings_pct: 32, booking_method: 'VPN + carta internazionale', legality: 'grey' },
        { country: 'India (IN)', currency: 'INR', estimated_price: 355, base_currency: 'EUR', savings_pct: 43, booking_method: 'VPN + carta senza commissioni', legality: 'grey' }
      ]
    },
    timing: {
      advance_window: '6-8 settimane',
      best_days_to_book: ['Martedì', 'Mercoledì'],
      best_departure_days: ['Martedì', 'Mercoledì', 'Sabato'],
      avoid_times: 'Venerdì sera, domenica sera, festivi nazionali',
      price_pattern: 'Le tariffe vengono rilasciate il martedì mattina dopo il reset settimanale dei prezzi. Il ciclo di domanda mostra picchi giovedì-domenica con rialzo medio del 18-25%.'
    },
    fare_classes: [
      { class: 'Y', name: 'Full Economy', restrictions: 'Nessuna', price_index: 100, notes: 'Rimborsabile, upgradeable' },
      { class: 'B', name: 'Economy Plus', restrictions: 'Lievi', price_index: 82, notes: 'Cambio con fee' },
      { class: 'M', name: 'Flex Economy', restrictions: 'Moderate', price_index: 68, notes: 'Cambio possibile' },
      { class: 'Q', name: 'Discount Economy', restrictions: 'Rigide', price_index: 45, notes: 'No cambio, no rimborso' },
      { class: 'X', name: 'Deep Discount', restrictions: 'Massime', price_index: 30, notes: 'Sola andata basic' }
    ],
    platform_comparison: [
      { platform: 'Compagnia Diretta', type: 'direct', estimated_price: 620, fees: 0, net_cost: 620, notes: 'No commissioni OTA, policy chiare, gestione diretta modifiche', best: false },
      { platform: 'ITA Matrix (ricerca)', type: 'tool', estimated_price: 580, fees: 0, net_cost: 580, notes: 'Strumento GDS pro: mostra tariffe base reali prima delle commissioni. Prenota poi altrove.', best: false },
      { platform: 'Google Flights', type: 'ota', estimated_price: 595, fees: 0, net_cost: 595, notes: 'Ottimo per comparazione, redirect al sito compagnia', best: false },
      { platform: 'Kiwi.com', type: 'regional', estimated_price: 540, fees: 25, net_cost: 565, notes: 'Specializzato in combinazioni multi-compagnia non standard. Fee servizio presente.', best: false },
      { platform: 'Kayak (mercato DE)', type: 'regional', estimated_price: 520, fees: 0, net_cost: 520, notes: 'Cambia lingua browser in tedesco per tariffe mercato DE.', best: true },
      { platform: 'Jetradar', type: 'regional', estimated_price: 505, fees: 15, net_cost: 520, notes: 'Aggregatore russo/est europeo con accesso a GDS alternativi.', best: false }
    ],
    accommodations: [
      { name: 'CitizenM New York Bowery', type: 'hotel', price_per_night: 159, currency: 'EUR', platform: 'Booking.com', rating: 4.4, highlights: ['Design moderno', 'Posizione centrale', 'Check-in 24h'], location: 'Lower East Side', no_bnb: true, no_hostel: true },
      { name: 'Stylish Studio Times Square Area', type: 'airbnb', price_per_night: 112, currency: 'EUR', platform: 'Airbnb', rating: 4.8, highlights: ['Monolocale privato', 'Cucina attrezzata', 'Wi-Fi incluso'], location: 'Midtown Manhattan', no_bnb: true, no_hostel: true },
      { name: 'The Pod Hotel 51', type: 'hotel', price_per_night: 98, currency: 'EUR', platform: 'Hotels.com', rating: 4.1, highlights: ['Prezzi contenuti', 'Zona turistica', 'Ottimo rapporto qualità/prezzo'], location: 'Midtown East', no_bnb: true, no_hostel: true },
      { name: 'Modern 1BR Apartment Brooklyn', type: 'apartment', price_per_night: 89, currency: 'EUR', platform: 'Airbnb', rating: 4.9, highlights: ['Appartamento intero', 'Quartiere trendy', 'Metro vicina'], location: 'Williamsburg, Brooklyn', no_bnb: true, no_hostel: true },
      { name: 'Arlo Midtown', type: 'hotel', price_per_night: 135, currency: 'EUR', platform: 'Booking.com', rating: 4.3, highlights: ['Rooftop bar', 'Design award-winning', 'Flessibile'], location: 'Hell\'s Kitchen', no_bnb: true, no_hostel: true }
    ],
    tracking_strategy: {
      search_frequency: 'Max 1 ricerca/giorno per rotta, ruota piattaforme',
      best_alert_platforms: ['Google Flights Alert', 'Kayak Price Alert', 'Hopper (solo previsione)'],
      behavioral_rules: ['Usa sempre finestra incognito', 'Non loggare mai su siti compagnie', 'VPN diversa ogni sessione', 'Svuota cache prima di acquistare'],
      weekly_calendar: { Mon: 'Riposo', Tue: '✅ Ricerca + conferma prezzi', Wed: '✅ Backup search alternativo', Thu: 'Monitoraggio alert passivo', Fri: '⛔ Non cercare', Sat: '⛔ Non cercare', Sun: 'Check alert passivo' }
    }
  };
}
