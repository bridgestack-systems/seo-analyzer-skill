/* ===== SEO Analyzer – Frontend Script ===== */

// Chart.js instances (kept so we can destroy before re-creating)
let linkChartInst = null;
let altChartInst  = null;
let gaugeChartInst = null;

// ---- DOM refs ----
const form        = document.getElementById('analyzeForm');
const urlInput    = document.getElementById('urlInput');
const analyzeBtn  = document.getElementById('analyzeBtn');
const btnText     = analyzeBtn.querySelector('.btn-text');
const btnSpinner  = analyzeBtn.querySelector('.btn-spinner');
const inputError  = document.getElementById('inputError');
const progressSec = document.getElementById('progressSection');
const progressBar = document.getElementById('progressBar');
const progressLbl = document.getElementById('progressLabel');
const resultsEl   = document.getElementById('results');

// ---- Helpers ----
function showError(msg) {
  inputError.textContent = msg;
  inputError.classList.remove('hidden');
}

function clearError() {
  inputError.classList.add('hidden');
  inputError.textContent = '';
}

function setLoading(on) {
  analyzeBtn.disabled = on;
  btnText.classList.toggle('hidden', on);
  btnSpinner.classList.toggle('hidden', !on);
}

// Simulate a progress bar while the request is in-flight
let progressTimer = null;
function startProgress() {
  progressSec.classList.remove('hidden');
  resultsEl.classList.add('hidden');
  progressBar.style.width = '0%';
  progressLbl.textContent = 'Fetching page…';
  let pct = 0;
  const steps = [
    { target: 25, label: 'Fetching page…' },
    { target: 55, label: 'Parsing HTML…' },
    { target: 75, label: 'Analysing headings & links…' },
    { target: 90, label: 'Calculating SEO score…' },
  ];
  let stepIdx = 0;
  progressTimer = setInterval(() => {
    const step = steps[stepIdx] || steps[steps.length - 1];
    if (pct < step.target) {
      pct = Math.min(pct + 1.2, step.target);
      progressBar.style.width = pct + '%';
      progressLbl.textContent = step.label;
    } else if (stepIdx < steps.length - 1) {
      stepIdx++;
    }
  }, 80);
}

function finishProgress() {
  clearInterval(progressTimer);
  progressBar.style.width = '100%';
  progressLbl.textContent = 'Done!';
  setTimeout(() => progressSec.classList.add('hidden'), 500);
}

// ---- Score colour utilities ----
function scoreClass(pct) {
  if (pct >= 75) return 'score-good';
  if (pct >= 45) return 'score-ok';
  return 'score-poor';
}
function barClass(pct) {
  if (pct >= 75) return 'bar-good';
  if (pct >= 45) return 'bar-ok';
  return 'bar-poor';
}
function gaugeColor(pct) {
  if (pct >= 75) return '#22c55e';
  if (pct >= 45) return '#eab308';
  return '#ef4444';
}

// ---- Render functions ----
function renderScore(data) {
  const score = data.seo_score;
  const pct   = score; // already 0-100

  // Animated number
  const numEl = document.getElementById('scoreNumber');
  let current = 0;
  const step  = Math.ceil(score / 60);
  const timer = setInterval(() => {
    current = Math.min(current + step, score);
    numEl.textContent = current;
    if (current >= score) clearInterval(timer);
  }, 20);

  // Rating label
  const ratingEl = document.getElementById('scoreRating');
  if (pct >= 75) { ratingEl.textContent = 'Good'; ratingEl.className = 'score-rating score-good'; }
  else if (pct >= 45) { ratingEl.textContent = 'Needs Work'; ratingEl.className = 'score-rating score-ok'; }
  else { ratingEl.textContent = 'Poor'; ratingEl.className = 'score-rating score-poor'; }

  // Gauge (doughnut)
  if (gaugeChartInst) gaugeChartInst.destroy();
  const ctx = document.getElementById('scoreGauge').getContext('2d');
  gaugeChartInst = new Chart(ctx, {
    type: 'doughnut',
    data: {
      datasets: [{
        data: [score, 100 - score],
        backgroundColor: [gaugeColor(pct), '#22263a'],
        borderWidth: 0,
        circumference: 270,
        rotation: 225,
      }],
    },
    options: {
      cutout: '78%',
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      animation: { duration: 800 },
    },
  });
}

function renderBreakdown(breakdown) {
  Object.entries(breakdown).forEach(([name, { score, max }]) => {
    const pct  = Math.round(score / max * 100);
    const key  = {
      'Technical SEO':          'technical',
      'Content Quality':        'content',
      'Link Analysis':          'links',
      'Media & Accessibility':  'media',
    }[name] || name.toLowerCase();

    const scoreEl = document.getElementById(`bd-${key}-score`);
    const barEl   = document.getElementById(`bd-${key}-bar`);
    if (scoreEl) { scoreEl.textContent = `${score}/${max}`; scoreEl.className = `bd-score ${scoreClass(pct)}`; }
    if (barEl)   { barEl.style.width = pct + '%'; barEl.className = `bd-bar ${barClass(pct)}`; }
  });
}

function renderTechnical(data) {
  // Title
  document.getElementById('titleText').textContent = data.title.title || '(none)';
  const tLen = document.getElementById('titleLen');
  tLen.textContent = `${data.title.length} chars`;
  tLen.style.color = data.title.length >= 30 && data.title.length <= 60 ? 'var(--green)' : 'var(--yellow)';

  // Meta description
  const desc = data.meta_description.description;
  document.getElementById('metaText').textContent = desc ? desc.slice(0, 120) + (desc.length > 120 ? '…' : '') : '(none)';
  const mLen = document.getElementById('metaLen');
  mLen.textContent = `${data.meta_description.length} chars`;
  mLen.style.color = data.meta_description.length >= 70 && data.meta_description.length <= 160 ? 'var(--green)' : 'var(--yellow)';

  // Technical checklist
  const list = document.getElementById('technicalChecklist');
  list.innerHTML = '';
  const checks = [
    { label: 'HTTPS',      pass: data.technical.is_https },
    { label: 'Canonical',  pass: data.technical.has_canonical },
    { label: 'Viewport',   pass: data.technical.has_viewport },
    { label: 'Charset',    pass: data.technical.has_charset },
  ];
  checks.forEach(({ label, pass }) => {
    const el = document.createElement('div');
    el.className = `check-item ${pass ? 'pass' : 'fail'}`;
    el.innerHTML = `${pass ? '✓' : '✗'} ${label}`;
    list.appendChild(el);
  });
}

function renderHeadings(headings) {
  const container = document.getElementById('headingsList');
  container.innerHTML = '';
  let found = false;
  for (let i = 1; i <= 6; i++) {
    const level = `h${i}`;
    const texts = headings[level] || [];
    texts.forEach(text => {
      found = true;
      const row = document.createElement('div');
      row.className = 'heading-row';
      row.style.paddingLeft = `${(i - 1) * 14}px`;
      row.innerHTML = `<span class="heading-tag">${level.toUpperCase()}</span><span class="heading-text">${escHtml(text)}</span>`;
      container.appendChild(row);
    });
  }
  if (!found) {
    const empty = document.createElement('p');
    empty.className = 'heading-empty';
    empty.textContent = 'No headings found on this page.';
    container.appendChild(empty);
  }
}

function renderContent(content) {
  document.getElementById('wordCount').textContent = content.word_count.toLocaleString();

  const kbars = document.getElementById('keywordBars');
  kbars.innerHTML = '';
  const maxCount = content.top_keywords[0]?.count || 1;
  content.top_keywords.forEach(({ word, count }) => {
    const pct = Math.round(count / maxCount * 100);
    const row = document.createElement('div');
    row.className = 'kw-row';
    row.innerHTML = `
      <span class="kw-word">${escHtml(word)}</span>
      <div class="kw-bar-wrap"><div class="kw-bar" style="width:${pct}%"></div></div>
      <span class="kw-count">${count}</span>`;
    kbars.appendChild(row);
  });
}

function renderLinks(links) {
  document.getElementById('internalLinks').textContent = links.internal;
  document.getElementById('externalLinks').textContent = links.external;
  document.getElementById('noAnchorLinks').textContent = links.no_anchor_text;

  if (linkChartInst) linkChartInst.destroy();
  const ctx = document.getElementById('linkChart').getContext('2d');
  linkChartInst = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Internal', 'External', 'No Anchor'],
      datasets: [{
        data: [links.internal, links.external, links.no_anchor_text],
        backgroundColor: ['#6c63ff', '#4ecdc4', '#ef4444'],
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: '#2e3250' }, ticks: { color: '#8b95b0' } },
        y: { grid: { color: '#2e3250' }, ticks: { color: '#8b95b0', precision: 0 } },
      },
    },
  });
}

function renderImages(images) {
  document.getElementById('totalImages').textContent = images.total;
  document.getElementById('missingAlt').textContent = images.missing_alt;

  if (altChartInst) altChartInst.destroy();
  const withAlt = images.total - images.missing_alt;
  const ctx = document.getElementById('altChart').getContext('2d');
  altChartInst = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['With alt text', 'Missing alt text'],
      datasets: [{
        data: [withAlt, images.missing_alt],
        backgroundColor: ['#22c55e', '#ef4444'],
        borderWidth: 0,
      }],
    },
    options: {
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: '#8b95b0', boxWidth: 14, padding: 16 },
        },
      },
    },
  });
}

function renderRecommendations(issues) {
  const list   = document.getElementById('recommendationsList');
  const noIss  = document.getElementById('noIssues');
  list.innerHTML = '';

  if (!issues.length) {
    noIss.classList.remove('hidden');
    list.classList.add('hidden');
    return;
  }

  noIss.classList.add('hidden');
  list.classList.remove('hidden');
  issues.forEach(msg => {
    const li = document.createElement('li');
    li.className = 'rec-item';
    li.innerHTML = `<span class="rec-icon">⚠</span><span>${escHtml(msg)}</span>`;
    list.appendChild(li);
  });
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---- Main render ----
function renderResults(data) {
  // Show the results section first
  resultsEl.classList.remove('hidden');

  // Url + load time
  const urlEl = document.getElementById('analyzedUrl');
  urlEl.textContent = data.url;
  urlEl.href = data.url;
  document.getElementById('loadTime').textContent = `${data.load_time}s load time`;

  renderScore(data);
  renderBreakdown(data.score_breakdown);
  renderTechnical(data);
  renderHeadings(data.headings.headings);
  renderContent(data.content);
  renderLinks(data.links);
  renderImages(data.images);
  renderRecommendations(data.issues);

  // Smooth scroll to results
  setTimeout(() => resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
}

// ---- Form submit ----
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();

  const url = urlInput.value.trim();
  if (!url) { showError('Please enter a URL to analyze.'); return; }

  setLoading(true);
  startProgress();

  try {
    const resp = await fetch('/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    const data = await resp.json();
    finishProgress();

    if (!data.success) {
      showError(data.error || 'Analysis failed. Please try again.');
    } else {
      renderResults(data);
    }
  } catch (err) {
    finishProgress();
    showError('Network error – could not reach the server. Is the Flask app running?');
  } finally {
    setLoading(false);
  }
});

// Allow pressing Enter inside the URL input (form already handles submit)
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') form.dispatchEvent(new Event('submit'));
});
