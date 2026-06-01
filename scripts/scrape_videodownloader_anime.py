"""
Batch scrape anime catalogue entries from https://videodownloader.site/?q=Anime
and store the extracted metadata in MongoDB Atlas.

Install dependencies:
    pip install requests beautifulsoup4 pymongo python-dotenv

Environment variables:
    MONGODB_URI                         Required unless DRY_RUN=true
    MONGODB_DB                          Defaults to "loopstream"
    MONGODB_VIDEOS_COLLECTION           Defaults to "videos"
    VIDEODOWNLOADER_SEARCH_URL          Defaults to the Anime search URL
    VIDEODOWNLOADER_TIMEOUT_SECONDS     Defaults to 20
    VIDEODOWNLOADER_REQUEST_DELAY       Defaults to 1.0 seconds
    VIDEODOWNLOADER_MAX_PAGES           Optional safety limit; 0 means unlimited
    DRY_RUN                             Set to true to print results without MongoDB writes
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from typing import Iterable
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from pymongo import MongoClient, UpdateOne
from pymongo.errors import BulkWriteError, PyMongoError

try:
    from dotenv import load_dotenv
except ImportError:  # python-dotenv is optional, but useful for local .env files.
    load_dotenv = None


BASE_URL = "https://videodownloader.site"
DEFAULT_SEARCH_URL = f"{BASE_URL}/?q=Anime"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/125.0 Safari/537.36 LoopStreamBatchScraper/1.0"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

LINK_PATTERN = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)
MEDIA_PATTERN = re.compile(
    r"(\.mp4(?:\?|$)|\.m3u8(?:\?|$)|/embed/|/download/|/watch/|/e/)",
    re.IGNORECASE,
)
EPISODE_PATTERN = re.compile(r"\b(\d{1,5})\s*(?:episodes?|eps?)\b", re.IGNORECASE)


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger("videodownloader-anime-scraper")


def env_bool(name: str, default: bool = False) -> bool:
    """Read common truthy/falsy environment values."""
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "y", "on"}


def clean_text(value: str | None) -> str:
    """Collapse whitespace and trim a text value."""
    return re.sub(r"\s+", " ", value or "").strip()


def normalize_url(url: str | None, base_url: str = BASE_URL) -> str:
    """Convert relative URLs to absolute URLs and strip fragments."""
    if not url:
        return ""
    if re.match(r"^(mailto:|tel:|javascript:)", url.strip(), re.IGNORECASE):
        return ""
    absolute_url = urljoin(base_url, url.strip())
    parsed = urlparse(absolute_url)
    return parsed._replace(fragment="").geturl()


def load_local_env() -> None:
    """Load .env.local and .env when python-dotenv is installed."""
    if load_dotenv is None:
        return
    load_dotenv(".env.local")
    load_dotenv(".env")


def create_session() -> requests.Session:
    """Create a reusable HTTP session with browser-like headers."""
    session = requests.Session()
    session.headers.update(HEADERS)
    return session


def fetch_soup(session: requests.Session, url: str, timeout: int) -> BeautifulSoup | None:
    """Fetch one HTML page and return a BeautifulSoup parser, handling failures."""
    try:
        response = session.get(url, timeout=timeout)
        response.raise_for_status()
    except requests.RequestException as error:
        logger.warning("Skipping broken or timed-out page %s: %s", url, error)
        return None

    content_type = response.headers.get("content-type", "")
    if "html" not in content_type.lower():
        logger.warning("Skipping non-HTML response %s (%s)", url, content_type)
        return None

    return BeautifulSoup(response.text, "html.parser")


def get_meta_content(soup: BeautifulSoup, *selectors: str) -> str:
    """Read the first matching meta/link content value."""
    for selector in selectors:
        tag = soup.select_one(selector)
        if not tag:
            continue
        value = tag.get("content") or tag.get("href")
        if value:
            return clean_text(value)
    return ""


def parse_json_ld_objects(soup: BeautifulSoup) -> list[dict]:
    """Collect JSON-LD dictionaries when present on detail pages."""
    objects: list[dict] = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            payload = json.loads(script.string or "")
        except json.JSONDecodeError:
            continue

        if isinstance(payload, dict):
            objects.append(payload)
        elif isinstance(payload, list):
            objects.extend(item for item in payload if isinstance(item, dict))
    return objects


def extract_title(soup: BeautifulSoup) -> str:
    """Extract a catalogue title from common detail-page locations."""
    title = get_meta_content(
        soup,
        'meta[property="og:title"]',
        'meta[name="twitter:title"]',
    )
    if not title:
        heading = soup.select_one("h1, .title, [class*='title']")
        title = clean_text(heading.get_text(" ")) if heading else ""
    if not title and soup.title:
        title = clean_text(soup.title.get_text(" "))
    return re.sub(r"\s*[-|]\s*(OmniSave|Video Downloader).*$", "", title, flags=re.IGNORECASE)


def extract_cover(soup: BeautifulSoup, page_url: str) -> str:
    """Extract the best cover/poster image URL."""
    cover = get_meta_content(
        soup,
        'meta[property="og:image"]',
        'meta[name="twitter:image"]',
        'link[rel="image_src"]',
    )
    if cover:
        return normalize_url(cover, page_url)

    for img in soup.select("img[src], img[data-src], img[data-original]"):
        src = img.get("data-src") or img.get("data-original") or img.get("src")
        alt = clean_text(img.get("alt"))
        classes = " ".join(img.get("class", []))
        if re.search(r"(cover|poster|thumbnail|thumb|anime)", f"{alt} {classes}", re.IGNORECASE):
            return normalize_url(src, page_url)

    first_img = soup.select_one("img[src], img[data-src], img[data-original]")
    if first_img:
        return normalize_url(
            first_img.get("data-src") or first_img.get("data-original") or first_img.get("src"),
            page_url,
        )
    return ""


def extract_description(soup: BeautifulSoup) -> str:
    """Extract a human-readable description or synopsis."""
    description = get_meta_content(
        soup,
        'meta[property="og:description"]',
        'meta[name="description"]',
        'meta[name="twitter:description"]',
    )
    if description:
        return description

    for selector in (
        ".description",
        ".synopsis",
        "[class*='description']",
        "[class*='synopsis']",
        "article p",
        "main p",
        "p",
    ):
        tag = soup.select_one(selector)
        text = clean_text(tag.get_text(" ")) if tag else ""
        if len(text) >= 40:
            return text
    return ""


def extract_episode_count(soup: BeautifulSoup) -> int | None:
    """Extract episode count from visible text or JSON-LD metadata."""
    for data in parse_json_ld_objects(soup):
        for key in ("numberOfEpisodes", "episodeNumber", "episodes"):
            value = data.get(key)
            if isinstance(value, int):
                return value
            if isinstance(value, str) and value.isdigit():
                return int(value)
            if isinstance(value, list):
                return len(value)

    page_text = clean_text(soup.get_text(" "))
    match = EPISODE_PATTERN.search(page_text)
    return int(match.group(1)) if match else None


def extract_embed_links(soup: BeautifulSoup, page_url: str) -> list[str]:
    """Collect MP4, iframe, video source, download, and embed URLs."""
    links: set[str] = set()

    for tag in soup.select("iframe[src], video[src], source[src], embed[src]"):
        src = normalize_url(tag.get("src"), page_url)
        if src:
            links.add(src)

    for anchor in soup.select("a[href]"):
        href = normalize_url(anchor.get("href"), page_url)
        label = clean_text(anchor.get_text(" "))
        if href and (MEDIA_PATTERN.search(href) or re.search(r"(download|embed|mp4|watch)", label, re.IGNORECASE)):
            links.add(href)

    for script in soup.select("script"):
        text = script.string or script.get_text(" ") or ""
        for match in LINK_PATTERN.findall(text):
            cleaned = normalize_url(match.rstrip("\\/);,"), page_url)
            if cleaned and MEDIA_PATTERN.search(cleaned):
                links.add(cleaned)

    return sorted(links)


def looks_like_catalogue_link(url: str) -> bool:
    """Filter out utility/navigation links and keep likely result/detail links."""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return False
    if parsed.netloc and parsed.netloc != urlparse(BASE_URL).netloc:
        return False
    if parsed.fragment:
        return False
    if parsed.path in {"", "/"} and not parsed.query:
        return False

    query = parse_qs(parsed.query)
    if "q" in query or "page" in query:
        return False

    blocked = (
        "/en",
        "/ar",
        "/es",
        "/fr",
        "/de",
        "/hi",
        "/id",
        "/pt",
        "/ru",
        "/download",
        "privacy",
        "terms",
        "dmca",
        "disclaimer",
        "contact",
        "telegram",
        "login",
        "signup",
    )
    return not any(part in parsed.path.lower() for part in blocked)


def extract_result_links(soup: BeautifulSoup, page_url: str) -> list[str]:
    """Find anime detail links from a search result page."""
    links: set[str] = set()

    result_selectors = (
        ".result a[href]",
        ".results a[href]",
        ".card a[href]",
        ".grid a[href]",
        "article a[href]",
        "main a[href]",
    )
    for selector in result_selectors:
        for anchor in soup.select(selector):
            href = normalize_url(anchor.get("href"), page_url)
            if href and looks_like_catalogue_link(href):
                links.add(href)

    if not links:
        for anchor in soup.select("a[href]"):
            href = normalize_url(anchor.get("href"), page_url)
            if href and looks_like_catalogue_link(href):
                links.add(href)

    return sorted(links)


def extract_next_page_links(soup: BeautifulSoup, page_url: str) -> list[str]:
    """Find pagination links, including numbered pages and next buttons."""
    links: set[str] = set()

    for anchor in soup.select("a[href]"):
        href = normalize_url(anchor.get("href"), page_url)
        text = clean_text(anchor.get_text(" ")).lower()
        rel = " ".join(anchor.get("rel", [])).lower()
        classes = " ".join(anchor.get("class", [])).lower()
        parsed = urlparse(href)
        query = parse_qs(parsed.query)

        is_page_link = (
            "page" in query
            or "next" in rel
            or "next" in text
            or "pagination" in classes
            or re.fullmatch(r"\d+", text or "")
        )
        if href and is_page_link and parsed.netloc == urlparse(BASE_URL).netloc:
            links.add(href)

    return sorted(links)


def scrape_entry(session: requests.Session, url: str, timeout: int) -> dict | None:
    """Scrape one anime detail page into the requested MongoDB document shape."""
    soup = fetch_soup(session, url, timeout)
    if soup is None:
        return None

    title = extract_title(soup)
    embed_links = extract_embed_links(soup, url)
    if not title:
        logger.warning("Skipping entry without a title: %s", url)
        return None

    document = {
        "title": title,
        "episodes": extract_episode_count(soup),
        "cover": extract_cover(soup, url),
        "description": extract_description(soup),
        "embed_links": embed_links,
        "source_url": url,
        "source": "videodownloader.site",
        "scraped_at": datetime.now(timezone.utc),
    }

    if not embed_links:
        logger.warning("Entry has no MP4/embed/download links yet: %s", url)

    return document


def scrape_videodownloader_anime() -> list[dict]:
    """Crawl the Anime search results, follow pagination, and scrape each entry."""
    search_url = os.getenv("VIDEODOWNLOADER_SEARCH_URL", DEFAULT_SEARCH_URL)
    timeout = int(os.getenv("VIDEODOWNLOADER_TIMEOUT_SECONDS", "20"))
    delay = float(os.getenv("VIDEODOWNLOADER_REQUEST_DELAY", "1.0"))
    max_pages = int(os.getenv("VIDEODOWNLOADER_MAX_PAGES", "0"))

    session = create_session()
    pending_pages = [search_url]
    seen_pages: set[str] = set()
    seen_entries: set[str] = set()
    scraped_entries: list[dict] = []

    while pending_pages:
        page_url = pending_pages.pop(0)
        if page_url in seen_pages:
            continue
        if max_pages and len(seen_pages) >= max_pages:
            logger.info("Stopping at VIDEODOWNLOADER_MAX_PAGES=%s", max_pages)
            break

        logger.info("Crawling result page: %s", page_url)
        seen_pages.add(page_url)
        soup = fetch_soup(session, page_url, timeout)
        if soup is None:
            continue

        for entry_url in extract_result_links(soup, page_url):
            if entry_url in seen_entries:
                continue
            seen_entries.add(entry_url)
            logger.info("Scraping entry: %s", entry_url)
            entry = scrape_entry(session, entry_url, timeout)
            if entry:
                scraped_entries.append(entry)
            time.sleep(delay)

        for next_url in extract_next_page_links(soup, page_url):
            if next_url not in seen_pages and next_url not in pending_pages:
                pending_pages.append(next_url)

        time.sleep(delay)

    logger.info("Scraped %s entries from %s result pages.", len(scraped_entries), len(seen_pages))
    return scraped_entries


def store_in_mongodb(data: Iterable[dict]) -> int:
    """Upsert scraped anime documents into MongoDB Atlas."""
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
        # Upsert by source URL when available; otherwise fall back to title.
        filter_query = {"source_url": document["source_url"]} if document.get("source_url") else {"title": document["title"]}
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
            collection.create_index("source_url", unique=True, sparse=True)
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
    """Print a compact JSON preview without writing to MongoDB."""
    serializable = []
    for document in documents:
        preview = dict(document)
        if isinstance(preview.get("scraped_at"), datetime):
            preview["scraped_at"] = preview["scraped_at"].isoformat()
        serializable.append(preview)
    print(json.dumps(serializable, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    load_local_env()

    try:
        anime_data = scrape_videodownloader_anime()
        if env_bool("DRY_RUN"):
            print_dry_run(anime_data)
        else:
            written_count = store_in_mongodb(anime_data)
            logger.info("Batch job finished. Documents written or updated: %s", written_count)
    except Exception as error:
        logger.exception("Batch job failed: %s", error)
        raise
