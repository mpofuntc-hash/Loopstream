"""
Batch scrape the MovieBox animated series catalogue and store entries in MongoDB.

Install dependencies:
    pip install requests beautifulsoup4 pymongo python-dotenv

Environment variables:
    MONGODB_URI                    Required unless DRY_RUN=true
    MONGODB_DB                     Defaults to "loopstream"
    MONGODB_VIDEOS_COLLECTION      Defaults to "videos"
    MOVIEBOX_CATALOGUE_URL         Defaults to https://moviebox.ph/web/animated-series
    MOVIEBOX_TIMEOUT_SECONDS       Defaults to 20
    MOVIEBOX_REQUEST_DELAY         Defaults to 1.0 seconds
    MOVIEBOX_MAX_PAGES             Optional page safety limit; 0 means unlimited
    DRY_RUN                        Set to true to print results without MongoDB writes

Only scrape and store catalogue data you are legally allowed to use.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from typing import Iterable
from urllib.parse import parse_qs, urlencode, urljoin, urlparse, urlunparse

import requests
from bs4 import BeautifulSoup, Tag
from pymongo import MongoClient, UpdateOne
from pymongo.errors import BulkWriteError, PyMongoError

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None


BASE_URL = "https://moviebox.ph"
DEFAULT_CATALOGUE_URL = f"{BASE_URL}/web/animated-series"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/125.0 Safari/537.36 LoopStreamMovieBoxScraper/1.0"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

DETAIL_PATH_PATTERN = re.compile(r"/(?:movie)?detail/", re.IGNORECASE)
EPISODE_PATTERN = re.compile(r"\b(?:episode|ep\.?|e)\s*0*(\d{1,5})\b", re.IGNORECASE)
EMBED_PROVIDER_PATTERN = re.compile(
    r"(mixdrop|doodstream|dood\.|vidcloud|vidsrc|streamtape|filemoon|mp4upload|/embed/|/e/)",
    re.IGNORECASE,
)
MEDIA_FILE_PATTERN = re.compile(r"\.(?:mp4|m3u8)(?:\?|$)", re.IGNORECASE)
URL_PATTERN = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("moviebox-animated-series-scraper")


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "y", "on"}


def load_local_env() -> None:
    """Load local env files when python-dotenv is available."""
    if load_dotenv is None:
        return
    load_dotenv("../.env.local")
    load_dotenv("../.env")
    load_dotenv(".env.local")
    load_dotenv(".env")


def clean_text(value: str | None) -> str:
    """Collapse repeated whitespace from extracted text."""
    return re.sub(r"\s+", " ", value or "").strip()


def normalize_url(url: str | None, base_url: str = BASE_URL) -> str:
    """Convert relative URLs to absolute HTTP(S) URLs."""
    if not url:
        return ""
    raw = url.strip()
    if re.match(r"^(mailto:|tel:|javascript:|data:)", raw, re.IGNORECASE):
        return ""
    absolute = urljoin(base_url, raw)
    parsed = urlparse(absolute)
    if parsed.scheme not in {"http", "https"}:
        return ""
    return parsed._replace(fragment="").geturl()


def create_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(HEADERS)
    return session


def fetch_soup(session: requests.Session, url: str, timeout: int) -> BeautifulSoup | None:
    """Fetch a page and return BeautifulSoup, swallowing recoverable network failures."""
    try:
        response = session.get(url, timeout=timeout)
        response.raise_for_status()
    except requests.RequestException as error:
        logger.warning("Skipping broken or timed-out URL %s: %s", url, error)
        return None

    content_type = response.headers.get("content-type", "")
    if "html" not in content_type.lower():
        logger.warning("Skipping non-HTML response %s (%s)", url, content_type)
        return None

    return BeautifulSoup(response.text, "html.parser")


def get_meta_content(soup: BeautifulSoup, *selectors: str) -> str:
    """Read common OpenGraph/Twitter/meta values."""
    for selector in selectors:
        tag = soup.select_one(selector)
        if not tag:
            continue
        value = tag.get("content") or tag.get("href")
        if value:
            return clean_text(value)
    return ""


def closest_card(anchor: Tag) -> Tag:
    """Find the nearest likely catalogue card around an entry link."""
    for parent in anchor.parents:
        if not isinstance(parent, Tag):
            continue
        if parent.name in {"article", "li"}:
            return parent
        classes = " ".join(parent.get("class", []))
        if re.search(r"(card|item|grid|poster|movie|show|list)", classes, re.IGNORECASE):
            return parent
    return anchor


def extract_title_from_card(card: Tag, anchor: Tag) -> str:
    """Extract a series title from card headings, image alt text, or link text."""
    for selector in ("h1", "h2", "h3", "h4", "[class*='title']", "[class*='name']"):
        tag = card.select_one(selector)
        text = clean_text(tag.get_text(" ")) if tag else ""
        if text:
            return strip_rating_year_prefix(text)

    img = card.select_one("img[alt]")
    alt = clean_text(img.get("alt")) if img else ""
    if alt and not alt.lower().startswith("image:"):
        return strip_rating_year_prefix(alt)

    return strip_rating_year_prefix(clean_text(anchor.get_text(" ")))


def strip_rating_year_prefix(value: str) -> str:
    """Remove catalogue prefixes such as '9.0 1999 One Piece' when present."""
    return re.sub(r"^(?:\d(?:\.\d)?\s+)?(?:19|20)\d{2}\s+", "", value).strip()


def extract_cover_from_card(card: Tag, page_url: str) -> str:
    """Extract the best poster/cover URL from a catalogue card."""
    img = card.select_one("img[src], img[data-src], img[data-original], img[srcset]")
    if not img:
        return ""
    src = img.get("data-src") or img.get("data-original") or img.get("src")
    if not src and img.get("srcset"):
        src = img.get("srcset", "").split(",")[0].strip().split(" ")[0]
    return normalize_url(src, page_url)


def extract_description_from_card(card: Tag) -> str:
    """Extract a short description from card text, if the catalogue exposes one."""
    for selector in ("[class*='description']", "[class*='overview']", "[class*='summary']", "p"):
        tag = card.select_one(selector)
        text = clean_text(tag.get_text(" ")) if tag else ""
        if len(text) >= 30:
            return text
    return ""


def is_series_detail_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.netloc == urlparse(BASE_URL).netloc and bool(DETAIL_PATH_PATTERN.search(parsed.path))


def extract_catalogue_entries(soup: BeautifulSoup, page_url: str) -> list[dict]:
    """Extract visible catalogue entries from one catalogue page."""
    entries: dict[str, dict] = {}
    for anchor in soup.select("a[href]"):
        detail_url = normalize_url(anchor.get("href"), page_url)
        if not detail_url or not is_series_detail_url(detail_url):
            continue

        card = closest_card(anchor)
        title = extract_title_from_card(card, anchor)
        if not title:
            logger.warning("Skipping catalogue card without title: %s", detail_url)
            continue

        entries[detail_url] = {
            "title": title,
            "cover": extract_cover_from_card(card, page_url),
            "description": extract_description_from_card(card),
            "detail_url": detail_url,
        }

    return list(entries.values())


def extract_next_page_links(soup: BeautifulSoup, page_url: str) -> list[str]:
    """Find classic pagination links when the page exposes them."""
    links: set[str] = set()
    for anchor in soup.select("a[href], button[href]"):
        href = normalize_url(anchor.get("href"), page_url)
        if not href:
            continue
        text = clean_text(anchor.get_text(" ")).lower()
        rel = " ".join(anchor.get("rel", [])).lower()
        classes = " ".join(anchor.get("class", [])).lower()
        query = parse_qs(urlparse(href).query)
        if (
            "page" in query
            or "next" in text
            or "more" in text
            or "next" in rel
            or "pagination" in classes
            or re.fullmatch(r"\d+", text or "")
        ):
            links.add(href)
    return sorted(links)


def increment_page_url(url: str, page_number: int) -> str:
    """Build a ?page=N fallback URL for sites with hidden page loading."""
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    query["page"] = [str(page_number)]
    encoded = urlencode(query, doseq=True)
    return urlunparse(parsed._replace(query=encoded))


def extract_title(soup: BeautifulSoup) -> str:
    title = get_meta_content(soup, 'meta[property="og:title"]', 'meta[name="twitter:title"]')
    if not title:
        heading = soup.select_one("h1, [class*='title'], [class*='name']")
        title = clean_text(heading.get_text(" ")) if heading else ""
    if not title and soup.title:
        title = clean_text(soup.title.get_text(" "))
    return re.sub(r"\s*[-|]\s*MovieBox.*$", "", title, flags=re.IGNORECASE).strip()


def extract_cover(soup: BeautifulSoup, page_url: str) -> str:
    cover = get_meta_content(soup, 'meta[property="og:image"]', 'meta[name="twitter:image"]')
    if cover:
        return normalize_url(cover, page_url)

    img = soup.select_one("img[src], img[data-src], img[data-original], img[srcset]")
    if not img:
        return ""
    src = img.get("data-src") or img.get("data-original") or img.get("src")
    if not src and img.get("srcset"):
        src = img.get("srcset", "").split(",")[0].strip().split(" ")[0]
    return normalize_url(src, page_url)


def extract_description(soup: BeautifulSoup) -> str:
    description = get_meta_content(
        soup,
        'meta[property="og:description"]',
        'meta[name="description"]',
        'meta[name="twitter:description"]',
    )
    if description:
        return description

    for selector in ("[class*='description']", "[class*='overview']", "[class*='summary']", "article p", "main p", "p"):
        tag = soup.select_one(selector)
        text = clean_text(tag.get_text(" ")) if tag else ""
        if len(text) >= 40:
            return text
    return ""


def episode_number_from_text(text: str, fallback: int) -> int:
    """Extract an episode number or use the link order as a fallback."""
    match = EPISODE_PATTERN.search(text)
    if match:
        return int(match.group(1))
    digits = re.findall(r"\b\d{1,5}\b", text)
    return int(digits[0]) if digits else fallback


def extract_embed_urls(soup: BeautifulSoup, page_url: str) -> list[str]:
    """Collect iframe/video/embed provider URLs from markup and inline scripts."""
    embeds: set[str] = set()

    for tag in soup.select("iframe[src], embed[src], video[src], source[src]"):
        src = normalize_url(tag.get("src"), page_url)
        if src and is_embed_url(src):
            embeds.add(src)

    for anchor in soup.select("a[href]"):
        href = normalize_url(anchor.get("href"), page_url)
        label = clean_text(anchor.get_text(" "))
        if href and is_embed_url(href) and re.search(r"(watch|play|embed|server|download|stream)", label or href, re.IGNORECASE):
            embeds.add(href)

    for script in soup.select("script"):
        text = script.string or script.get_text(" ") or ""
        for match in URL_PATTERN.findall(text):
            cleaned = normalize_url(match.rstrip("\\/);,]}'\""), page_url)
            if cleaned and is_embed_url(cleaned):
                embeds.add(cleaned)

    return sorted(embeds)


def is_embed_url(url: str) -> bool:
    """Keep provider/media URLs and ignore MovieBox navigation links."""
    parsed = urlparse(url)
    if MEDIA_FILE_PATTERN.search(parsed.path):
        return True
    if parsed.netloc == urlparse(BASE_URL).netloc:
        return False
    return bool(EMBED_PROVIDER_PATTERN.search(url))


def extract_episode_links(soup: BeautifulSoup, page_url: str) -> list[tuple[int, str, str]]:
    """Find episode detail/watch links when MovieBox exposes separate episode pages."""
    episode_links: dict[str, tuple[int, str, str]] = {}
    selectors = (
        "a[href*='episode']",
        "a[href*='watch']",
        "a[href*='play']",
        "a[href*='season']",
        "[class*='episode'] a[href]",
    )

    order = 1
    for selector in selectors:
        for anchor in soup.select(selector):
            href = normalize_url(anchor.get("href"), page_url)
            if not href or not href.startswith(BASE_URL):
                continue
            text = clean_text(anchor.get_text(" "))
            ep = episode_number_from_text(text or href, order)
            episode_links[href] = (ep, href, text)
            order += 1

    return sorted(episode_links.values(), key=lambda item: item[0])


def scrape_series_detail(url: str) -> dict | None:
    """Visit one series detail page and extract metadata plus episode embeds."""
    timeout = int(os.getenv("MOVIEBOX_TIMEOUT_SECONDS", "20"))
    delay = float(os.getenv("MOVIEBOX_REQUEST_DELAY", "1.0"))
    session = create_session()
    soup = fetch_soup(session, url, timeout)
    if soup is None:
        return None

    title = extract_title(soup)
    if not title:
        logger.warning("Skipping detail page without a title: %s", url)
        return None

    episodes: list[dict] = []
    episode_links = extract_episode_links(soup, url)

    if episode_links:
        seen_eps: set[tuple[int, str]] = set()
        for fallback_index, (ep, episode_url, _) in enumerate(episode_links, start=1):
            episode_soup = fetch_soup(session, episode_url, timeout)
            if episode_soup is None:
                continue
            embeds = extract_embed_urls(episode_soup, episode_url)
            for embed in embeds or [""]:
                key = (ep or fallback_index, embed)
                if key in seen_eps:
                    continue
                seen_eps.add(key)
                episodes.append({"ep": ep or fallback_index, "embed": embed})
            time.sleep(delay)
    else:
        # Some pages expose the playable iframe directly on the series page.
        for index, embed in enumerate(extract_embed_urls(soup, url), start=1):
            episodes.append({"ep": index, "embed": embed})

    return {
        "title": title,
        "cover": extract_cover(soup, url),
        "description": extract_description(soup),
        "detail_url": url,
        "episodes": episodes,
        "source": "moviebox.ph",
        "scraped_at": datetime.now(timezone.utc),
    }


def scrape_moviebox_catalogue() -> list[dict]:
    """Crawl catalogue pages, visit each series detail page, and return documents."""
    catalogue_url = os.getenv("MOVIEBOX_CATALOGUE_URL", DEFAULT_CATALOGUE_URL)
    timeout = int(os.getenv("MOVIEBOX_TIMEOUT_SECONDS", "20"))
    delay = float(os.getenv("MOVIEBOX_REQUEST_DELAY", "1.0"))
    max_pages = int(os.getenv("MOVIEBOX_MAX_PAGES", "0"))

    session = create_session()
    pending_pages = [catalogue_url]
    seen_pages: set[str] = set()
    seen_series: set[str] = set()
    results: list[dict] = []
    fallback_page_number = 2

    while pending_pages:
        page_url = pending_pages.pop(0)
        if page_url in seen_pages:
            continue
        if max_pages and len(seen_pages) >= max_pages:
            logger.info("Stopping at MOVIEBOX_MAX_PAGES=%s", max_pages)
            break

        logger.info("Crawling catalogue page: %s", page_url)
        seen_pages.add(page_url)
        soup = fetch_soup(session, page_url, timeout)
        if soup is None:
            continue

        page_entries = extract_catalogue_entries(soup, page_url)
        logger.info("Found %s visible series entries.", len(page_entries))

        for entry in page_entries:
            detail_url = entry["detail_url"]
            if detail_url in seen_series:
                continue
            seen_series.add(detail_url)
            logger.info("Scraping series detail: %s", detail_url)
            detail = scrape_series_detail(detail_url)
            if detail:
                detail["cover"] = detail.get("cover") or entry.get("cover", "")
                detail["description"] = detail.get("description") or entry.get("description", "")
                results.append(detail)
            time.sleep(delay)

        for next_url in extract_next_page_links(soup, page_url):
            if next_url not in seen_pages and next_url not in pending_pages:
                pending_pages.append(next_url)

        # If there is a load-more button but no link, try conventional ?page=N URLs.
        has_load_more = bool(soup.find(string=re.compile(r"see more|load more", re.IGNORECASE)))
        if has_load_more and not pending_pages and (not max_pages or len(seen_pages) < max_pages):
            fallback_url = increment_page_url(catalogue_url, fallback_page_number)
            fallback_page_number += 1
            if fallback_url not in seen_pages:
                pending_pages.append(fallback_url)

        time.sleep(delay)

    logger.info("Scraped %s series from %s catalogue pages.", len(results), len(seen_pages))
    return results


def store_in_mongodb(data: Iterable[dict]) -> int:
    """Upsert scraped MovieBox series documents into MongoDB Atlas."""
    documents = [document for document in data if document.get("title")]
    if not documents:
        logger.info("No valid documents to insert.")
        return 0

    mongo_uri = os.getenv("MONGODB_URI")
    if not mongo_uri:
        raise RuntimeError("Missing MONGODB_URI. Set it in .env.local, .env, or the shell.")

    db_name = os.getenv("MONGODB_DB", "loopstream")
    collection_name = os.getenv("MONGODB_VIDEOS_COLLECTION", "videos")

    operations = []
    for document in documents:
        filter_query = {"detail_url": document["detail_url"]} if document.get("detail_url") else {"title": document["title"]}
        operations.append(
            UpdateOne(
                filter_query,
                {
                    "$set": document,
                    "$setOnInsert": {"created_at": datetime.now(timezone.utc), "views": 0},
                },
                upsert=True,
            )
        )

    try:
        with MongoClient(mongo_uri, serverSelectionTimeoutMS=10000) as client:
            collection = client[db_name][collection_name]
            collection.create_index("detail_url", unique=True, sparse=True)
            collection.create_index("title")
            result = collection.bulk_write(operations, ordered=False)
            count = result.upserted_count + result.modified_count
            logger.info(
                "MongoDB write complete: %s upserted, %s modified, %s matched.",
                result.upserted_count,
                result.modified_count,
                result.matched_count,
            )
            return count
    except BulkWriteError as error:
        logger.error("Bulk write failed: %s", error.details)
        raise
    except PyMongoError as error:
        logger.error("MongoDB error: %s", error)
        raise


def print_dry_run(documents: list[dict]) -> None:
    """Print JSON safely when DRY_RUN=true."""
    serializable = []
    for document in documents:
        preview = dict(document)
        if isinstance(preview.get("scraped_at"), datetime):
            preview["scraped_at"] = preview["scraped_at"].isoformat()
        serializable.append(preview)
    print(json.dumps(serializable, indent=2, ensure_ascii=True))


if __name__ == "__main__":
    load_local_env()

    try:
        scraped_data = scrape_moviebox_catalogue()
        if env_bool("DRY_RUN"):
            print_dry_run(scraped_data)
        else:
            written_count = store_in_mongodb(scraped_data)
            logger.info("Batch job finished. Documents written or updated: %s", written_count)
    except Exception as error:
        logger.exception("Batch job failed: %s", error)
        raise
