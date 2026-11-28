from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

if __package__:
    from .mongodb_service import MongoDBService, MongoDBServiceError
else:
    from mongodb_service import MongoDBService, MongoDBServiceError

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
ROOT_DIR = (
    PROJECT_ROOT
    if (PROJECT_ROOT / "backend").is_dir() and (PROJECT_ROOT / "src").is_dir()
    else BACKEND_DIR
)


def load_catalog_records(catalog: Any) -> list[dict[str, Any]]:
    if not isinstance(catalog, dict):
        raise ValueError("Catalog input must be a JSON object.")

    records: list[dict[str, Any]] = []
    for collection_name, record_type in (("species", "species"), ("stories", "story")):
        entries = catalog.get(collection_name)
        if not isinstance(entries, list):
            raise ValueError(f"Catalog input has no valid '{collection_name}' list.")
        records.extend(
            {**entry, "recordType": record_type}
            for entry in entries
            if isinstance(entry, dict)
        )
    return records


def main() -> int:
    load_dotenv(ROOT_DIR / ".env")
    load_dotenv(ROOT_DIR / ".env.local", override=True)

    service = MongoDBService.from_environment()
    if not service.is_configured:
        print("MONGODB_URI is not configured in the project-root .env file.")
        return 1

    try:
        catalog = json.load(sys.stdin)
        inserted, updated = service.seed_catalog(load_catalog_records(catalog))
    except (MongoDBServiceError, ValueError, json.JSONDecodeError) as err:
        print(f"Species catalog seeding failed: {err}")
        return 1

    print(f"Species catalog synced: {inserted} inserted, {updated} updated.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
