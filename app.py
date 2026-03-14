import re
import time
from collections import Counter
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (compatible; SEOAnalyzer/1.0; +https://seoanalyzer.example)"
    )
}
REQUEST_TIMEOUT = 15


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fetch(url: str) -> tuple[requests.Response | None, str | None]:
    """Fetch a URL and return (response, error_message)."""
    try:
        resp = requests.get(url, headers=HEADERS, timeout=REQUEST_TIMEOUT, allow_redirects=True)
        resp.raise_for_status()
        return resp, None
    except requests.exceptions.MissingSchema:
        return None, "Invalid URL – make sure to include http:// or https://"
    except requests.exceptions.ConnectionError:
        return None, "Could not connect to the URL. Check the address and try again."
    except requests.exceptions.Timeout:
        return None, "Request timed out. The site may be slow or unreachable."
    except requests.exceptions.HTTPError as exc:
        return None, f"HTTP error {exc.response.status_code}: {exc.response.reason}"
    except Exception as exc:  # noqa: BLE001
        return None, str(exc)


def _normalize_url(url: str) -> str:
    url = url.strip()
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    return url


# ---------------------------------------------------------------------------
# Analysis functions
# ---------------------------------------------------------------------------

def analyze_title(soup: BeautifulSoup) -> dict:
    tag = soup.find("title")
    title = tag.get_text(strip=True) if tag else ""
    length = len(title)
    issues = []
    score = 0

    if not title:
        issues.append("Missing <title> tag – every page needs a unique title.")
    elif length < 30:
        issues.append(f"Title is too short ({length} chars). Aim for 50–60 characters.")
        score = 5
    elif length > 60:
        issues.append(f"Title is too long ({length} chars). Keep it under 60 characters.")
        score = 7
    else:
        score = 10

    return {"title": title, "length": length, "score": score, "max_score": 10, "issues": issues}


def analyze_meta_description(soup: BeautifulSoup) -> dict:
    tag = soup.find("meta", attrs={"name": re.compile(r"^description$", re.I)})
    desc = tag.get("content", "").strip() if tag else ""
    length = len(desc)
    issues = []
    score = 0

    if not desc:
        issues.append("Missing meta description. Add one (150–160 chars) to improve CTR.")
    elif length < 70:
        issues.append(f"Meta description is too short ({length} chars). Aim for 150–160.")
        score = 4
    elif length > 160:
        issues.append(f"Meta description is too long ({length} chars). Keep under 160.")
        score = 6
    else:
        score = 10

    return {"description": desc, "length": length, "score": score, "max_score": 10, "issues": issues}


def analyze_headings(soup: BeautifulSoup) -> dict:
    headings = {}
    for level in range(1, 7):
        tags = soup.find_all(f"h{level}")
        headings[f"h{level}"] = [t.get_text(strip=True) for t in tags]

    h1_count = len(headings["h1"])
    issues = []
    score = 0

    if h1_count == 0:
        issues.append("No <h1> tag found. Every page should have exactly one H1.")
    elif h1_count > 1:
        issues.append(f"Multiple <h1> tags found ({h1_count}). Use only one H1 per page.")
        score = 5
    else:
        score = 10

    if not headings["h2"]:
        issues.append("No <h2> tags found. Use H2s to structure your content sections.")
    else:
        score = min(score + 5, 15)

    total_headings = sum(len(v) for v in headings.values())

    return {
        "headings": headings,
        "h1_count": h1_count,
        "total": total_headings,
        "score": score,
        "max_score": 15,
        "issues": issues,
    }


def analyze_images(soup: BeautifulSoup) -> dict:
    images = soup.find_all("img")
    total = len(images)
    missing_alt = [img.get("src", "") for img in images if not img.get("alt", "").strip()]
    issues = []
    score = 10

    if missing_alt:
        pct = round(len(missing_alt) / total * 100) if total else 0
        issues.append(
            f"{len(missing_alt)} of {total} images ({pct}%) are missing alt text."
        )
        score = max(0, 10 - round(len(missing_alt) / max(total, 1) * 10))

    return {
        "total": total,
        "missing_alt": len(missing_alt),
        "score": score,
        "max_score": 10,
        "issues": issues,
    }


def analyze_links(soup: BeautifulSoup, base_url: str) -> dict:
    parsed_base = urlparse(base_url)
    base_domain = parsed_base.netloc.lstrip("www.")

    internal, external, no_text = [], [], []
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        text = a.get_text(strip=True)
        if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
            continue
        abs_url = urljoin(base_url, href)
        parsed = urlparse(abs_url)
        link_domain = parsed.netloc.lstrip("www.")
        if link_domain == base_domain or not parsed.netloc:
            internal.append(abs_url)
        else:
            external.append(abs_url)
        if not text:
            no_text.append(abs_url)

    issues = []
    score = 15

    if len(internal) == 0:
        issues.append("No internal links found. Internal linking improves crawlability.")
        score -= 5
    if no_text:
        issues.append(f"{len(no_text)} link(s) have no anchor text – add descriptive text.")
        score -= min(5, len(no_text))

    score = max(0, score)

    return {
        "internal": len(internal),
        "external": len(external),
        "no_anchor_text": len(no_text),
        "score": score,
        "max_score": 15,
        "issues": issues,
    }


def analyze_content(soup: BeautifulSoup) -> dict:
    # Remove scripts/styles before extracting text
    for tag in soup(["script", "style", "nav", "footer", "header"]):
        tag.decompose()

    text = soup.get_text(separator=" ", strip=True)
    words = re.findall(r"\b[a-zA-Z]{2,}\b", text.lower())
    word_count = len(words)

    # Top keywords (ignore common stop words)
    stop_words = {
        "the", "a", "an", "and", "or", "but", "in", "on", "at", "to",
        "for", "of", "with", "by", "from", "is", "was", "are", "were",
        "it", "its", "this", "that", "as", "be", "has", "have", "had",
        "do", "did", "will", "would", "can", "could", "not", "no", "so",
        "if", "up", "out", "than", "then", "when", "what", "which", "who",
        "we", "you", "he", "she", "they", "my", "your", "our", "their",
        "all", "also", "more", "about", "into", "over", "after", "such",
        "just", "us", "been", "may", "how",
    }
    filtered = [w for w in words if w not in stop_words and len(w) > 3]
    top_keywords = Counter(filtered).most_common(10)

    issues = []
    score = 0

    if word_count < 300:
        issues.append(f"Content is thin ({word_count} words). Aim for at least 300 words.")
        score = 5
    elif word_count < 600:
        issues.append(f"Content could be richer ({word_count} words). 600+ words is ideal.")
        score = 15
    else:
        score = 20

    return {
        "word_count": word_count,
        "top_keywords": [{"word": w, "count": c} for w, c in top_keywords],
        "score": score,
        "max_score": 20,
        "issues": issues,
    }


def analyze_technical(soup: BeautifulSoup, resp: requests.Response) -> dict:
    issues = []
    score = 0

    # Canonical
    canonical = soup.find("link", rel="canonical")
    has_canonical = bool(canonical and canonical.get("href"))
    if not has_canonical:
        issues.append("No canonical URL tag found. Add one to prevent duplicate content.")
    else:
        score += 5

    # Viewport / mobile
    viewport = soup.find("meta", attrs={"name": re.compile(r"^viewport$", re.I)})
    has_viewport = bool(viewport)
    if not has_viewport:
        issues.append("No viewport meta tag. Add it for mobile-friendliness.")
    else:
        score += 5

    # Charset
    charset_tag = soup.find("meta", charset=True) or soup.find(
        "meta", attrs={"http-equiv": re.compile(r"content-type", re.I)}
    )
    has_charset = bool(charset_tag)
    if not has_charset:
        issues.append("No charset declaration found. Add <meta charset='UTF-8'>.")
    else:
        score += 5

    # HTTPS
    is_https = resp.url.startswith("https://")
    if not is_https:
        issues.append("Site is not served over HTTPS. Switch to HTTPS for security and SEO.")
    else:
        score += 5

    return {
        "has_canonical": has_canonical,
        "has_viewport": has_viewport,
        "has_charset": has_charset,
        "is_https": is_https,
        "score": score,
        "max_score": 20,
        "issues": issues,
    }


# ---------------------------------------------------------------------------
# Main analyzer
# ---------------------------------------------------------------------------

def analyze_url(url: str) -> dict:
    url = _normalize_url(url)
    start = time.time()
    resp, error = _fetch(url)
    load_time = round(time.time() - start, 2)

    if error:
        return {"success": False, "error": error, "url": url}

    soup = BeautifulSoup(resp.text, "lxml")

    title_data = analyze_title(soup)
    meta_data = analyze_meta_description(soup)
    headings_data = analyze_headings(soup)
    images_data = analyze_images(soup)
    links_data = analyze_links(soup, url)
    content_data = analyze_content(soup)
    technical_data = analyze_technical(soup, resp)

    # Aggregate score
    total_score = (
        title_data["score"]
        + meta_data["score"]
        + headings_data["score"]
        + images_data["score"]
        + links_data["score"]
        + content_data["score"]
        + technical_data["score"]
    )
    max_score = (
        title_data["max_score"]
        + meta_data["max_score"]
        + headings_data["max_score"]
        + images_data["max_score"]
        + links_data["max_score"]
        + content_data["max_score"]
        + technical_data["max_score"]
    )
    seo_score = round(total_score / max_score * 100)

    all_issues = (
        title_data["issues"]
        + meta_data["issues"]
        + headings_data["issues"]
        + images_data["issues"]
        + links_data["issues"]
        + content_data["issues"]
        + technical_data["issues"]
    )

    return {
        "success": True,
        "url": resp.url,
        "load_time": load_time,
        "seo_score": seo_score,
        "title": title_data,
        "meta_description": meta_data,
        "headings": headings_data,
        "images": images_data,
        "links": links_data,
        "content": content_data,
        "technical": technical_data,
        "issues": all_issues,
        "score_breakdown": {
            "Technical SEO": {
                "score": title_data["score"] + meta_data["score"] + technical_data["score"],
                "max": title_data["max_score"] + meta_data["max_score"] + technical_data["max_score"],
            },
            "Content Quality": {
                "score": headings_data["score"] + content_data["score"],
                "max": headings_data["max_score"] + content_data["max_score"],
            },
            "Link Analysis": {
                "score": links_data["score"],
                "max": links_data["max_score"],
            },
            "Media & Accessibility": {
                "score": images_data["score"],
                "max": images_data["max_score"],
            },
        },
    }


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/analyze", methods=["POST"])
def analyze():
    data = request.get_json(silent=True) or {}
    url = data.get("url", "").strip()
    if not url:
        return jsonify({"success": False, "error": "Please provide a URL."}), 400
    result = analyze_url(url)
    status = 200 if result["success"] else 422
    return jsonify(result), status


if __name__ == "__main__":
    app.run(debug=True, port=5000)
