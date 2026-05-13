# SEO Analyzer
testwebhook
A single-page web application that audits any webpage's SEO health and produces an actionable score with detailed recommendations.

## Screenshot Description

The app opens with a dark-themed hero section containing the branded "SEO Analyzer" logo, a short tagline, and a wide pill-shaped search bar. After entering a URL and clicking **Analyze**, an animated progress bar fills while the backend crawls the page.

Results appear as:
- A **doughnut gauge** showing the overall SEO score (0–100) color-coded green / yellow / red.
- Four **breakdown cards** (Technical SEO, Content Quality, Link Analysis, Media & Accessibility) each with a mini progress bar.
- Detail panels for: page title & meta description, heading hierarchy (indented H1–H6 tree), top keyword frequency bars, link counts bar chart, image alt-text doughnut chart.
- A bottom **Recommendations** panel listing all issues as warning cards.

## Setup

### 1. Create and activate a virtual environment (recommended)

```bash
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
```

### 3. Run the development server

```bash
python app.py
```

Open your browser at **http://127.0.0.1:5000**.

### 4. Analyze a site

Enter any public URL (e.g. `https://example.com`) and click **Analyze**.

## Project Structure

```
seo-analyzer-skill/
├── app.py               # Flask backend — fetching, parsing, scoring
├── requirements.txt     # Python dependencies
├── templates/
│   └── index.html       # Jinja2 template (single-page UI)
├── static/
│   ├── style.css        # Dark-themed, responsive CSS
│   └── script.js        # Chart.js rendering + fetch logic
├── .gitignore
└── README.md
```

## SEO Scoring Breakdown (100 points total)

| Category | Max pts | What is checked |
|---|---|---|
| Title tag | 10 | Present, 30–60 chars |
| Meta description | 10 | Present, 70–160 chars |
| Technical | 20 | HTTPS, canonical, viewport, charset |
| Headings | 15 | Single H1, H2 structure |
| Content quality | 20 | Word count (300+ / 600+) |
| Link analysis | 15 | Internal links present, anchor text |
| Images | 10 | Alt text coverage |

## Dependencies

| Package | Purpose |
|---|---|
| Flask | Web framework |
| requests | HTTP fetching |
| beautifulsoup4 + lxml | HTML parsing |
| Chart.js (CDN) | Score gauge and charts |

## Notes

- The analyzer respects a 15-second request timeout.
- JavaScript-rendered content (SPAs) may show lower word counts — a full headless-browser audit is outside this tool's scope.
- No API keys or accounts required.
