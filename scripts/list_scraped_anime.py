"""
List scraped anime entries stored in MongoDB Atlas.

Install dependencies:
    pip install pymongo python-dotenv

Environment variables:
    MONGODB_URI                    Required
    MONGODB_DB                     Defaults to "loopstream"
    MONGODB_VIDEOS_COLLECTION      Defaults to "videos"
    LIMIT                          Optional number of entries to show
    SEARCH                         Optional title keyword filter

CLI examples:
    python scripts/list_scraped_anime.py
    python scripts/list_scraped_anime.py --limit 10
    python scripts/list_scraped_anime.py --search naruto
"""

from __future__ import annotations

import argparse
import os
import re
import textwrap
from typing import Any

from pymongo import MongoClient
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None


def load_local_env() -> None:
    """Load local env files when python-dotenv is installed."""
    if load_dotenv is None:
        return
    load_dotenv(".env.local")
    load_dotenv(".env")
    load_dotenv("../.env.local")
    load_dotenv("../.env")


def shorten(value: str | None, max_length: int = 200) -> str:
    """Shorten long descriptions for readable terminal output."""
    text = re.sub(r"\s+", " ", value or "").strip()
    return textwrap.shorten(text, width=max_length, placeholder="...") if text else "N/A"


def count_embed_links(document: dict[str, Any]) -> int:
    """Count embed links across supported scraper document shapes."""
    if isinstance(document.get("embed_links"), list):
        return len([link for link in document["embed_links"] if link])

    episodes = document.get("episodes")
    if isinstance(episodes, list):
        return len([episode for episode in episodes if isinstance(episode, dict) and episode.get("embed")])

    embed_url = document.get("embedUrl") or document.get("embed")
    mirrors = document.get("mirrors") if isinstance(document.get("mirrors"), dict) else {}
    mirror_count = len([link for link in mirrors.values() if link])
    return (1 if embed_url else 0) + mirror_count


def get_episode_count(document: dict[str, Any]) -> int | str:
    """Return a numeric episode count when available."""
    episodes = document.get("episodes")
    if isinstance(episodes, int):
        return episodes
    if isinstance(episodes, list):
        return len(episodes)
    return "N/A"


def get_cover_url(document: dict[str, Any]) -> str:
    """Read the cover URL from scraper and app catalogue field names."""
    return (
        document.get("cover")
        or document.get("posterUrl")
        or document.get("bannerUrl")
        or document.get("coverUrl")
        or "N/A"
    )


def list_scraped_anime(limit: int | None = None, search: str | None = None) -> list[dict[str, Any]]:
    """Connect to MongoDB Atlas and return scraped anime entries."""
    mongo_uri = os.getenv("MONGODB_URI")
    if not mongo_uri:
        raise RuntimeError("Missing MONGODB_URI. Set it in .env.local, .env, or your shell.")

    db_name = os.getenv("MONGODB_DB", "loopstream")
    collection_name = os.getenv("MONGODB_VIDEOS_COLLECTION", "videos")

    query: dict[str, Any] = {}
    if search:
        query["title"] = {"$regex": re.escape(search), "$options": "i"}

    with MongoClient(mongo_uri, serverSelectionTimeoutMS=10000) as client:
        client.admin.command("ping")
        cursor = client[db_name][collection_name].find(query).sort("title", 1)
        if limit:
            cursor = cursor.limit(limit)
        return list(cursor)


def print_entries(entries: list[dict[str, Any]]) -> None:
    """Print entries in a human-readable format."""
    if not entries:
        print("No anime entries found.")
        return

    print(f"Found {len(entries)} anime entr{'y' if len(entries) == 1 else 'ies'}.\n")
    for index, document in enumerate(entries, start=1):
        title = document.get("title") or "Untitled"
        print(f"{index}. {title}")
        print(f"   Episode count: {get_episode_count(document)}")
        print(f"   Cover URL: {get_cover_url(document)}")
        print(f"   Description: {shorten(document.get('description') or document.get('synopsis'))}")
        print(f"   Embed links: {count_embed_links(document)}")
        print()


def positive_int(value: str) -> int:
    """Argparse validator for positive integer limits."""
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("LIMIT must be greater than 0.")
    return number


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="List scraped anime entries from MongoDB Atlas.")
    parser.add_argument("--limit", "-l", type=positive_int, default=None, help="Restrict how many entries are shown.")
    parser.add_argument("--search", "-s", default=None, help="Filter entries by title keyword.")
    return parser.parse_args()


if __name__ == "__main__":
    load_local_env()
    args = parse_args()

    env_limit = os.getenv("LIMIT")
    env_search = os.getenv("SEARCH")
    limit = args.limit if args.limit is not None else positive_int(env_limit) if env_limit else None
    search = args.search if args.search is not None else env_search

    try:
        anime_entries = list_scraped_anime(limit=limit, search=search)
        print_entries(anime_entries)
    except ServerSelectionTimeoutError as error:
        print(f"Could not connect to MongoDB Atlas: {error}")
    except PyMongoError as error:
        print(f"MongoDB query failed: {error}")
    except Exception as error:
        print(f"Failed to list anime entries: {error}")
