from __future__ import annotations

import io
import os
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from gridfs import GridFSBucket
from gridfs.errors import NoFile
from pymongo import MongoClient, ReplaceOne
from pymongo.errors import PyMongoError


class MongoDBServiceError(Exception):
    """Raised when a MongoDB persistence operation fails."""


class MongoDBService:
    def __init__(self, uri: str | None = None, database_name: str | None = None) -> None:
        self._uri = uri
        self._database_name = database_name or "wildguard"
        self._client: MongoClient[dict[str, Any]] | None = None
        self._database: Any = None

    @classmethod
    def from_environment(cls) -> MongoDBService:
        return cls(
            uri=os.getenv("MONGODB_URI"),
            database_name=os.getenv("MONGODB_DATABASE") or "wildguard",
        )

    @property
    def is_configured(self) -> bool:
        return bool(self._uri)

    def _get_database(self) -> Any:
        if not self.is_configured:
            raise MongoDBServiceError("MongoDB is not configured.")
        if self._database is None:
            try:
                self._client = MongoClient(
                    self._uri,
                    serverSelectionTimeoutMS=5000,
                    connectTimeoutMS=5000,
                )
                self._database = self._client[self._database_name]
            except PyMongoError as err:
                raise MongoDBServiceError("MongoDB connection could not be initialized.") from err
        return self._database

    def persist_detection(
        self,
        *,
        image_bytes: bytes,
        mime_type: str,
        source_type: str,
        detected_at: str,
        model_name: str,
        gemini_model: str,
        detection: dict[str, Any],
        location: dict[str, Any] | None,
    ) -> str:
        image_file_id = None
        image_bucket: GridFSBucket | None = None
        try:
            database = self._get_database()
            image_bucket = GridFSBucket(database, bucket_name="detection_images")
            image_file_id = image_bucket.upload_from_stream(
                f"wildlife-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}",
                io.BytesIO(image_bytes),
                metadata={
                    "mimeType": mime_type,
                    "sourceType": source_type,
                    "detectedAt": detected_at,
                },
            )
            document: dict[str, Any] = {
                "detectedAt": detected_at,
                "sourceType": source_type,
                "modelName": model_name,
                "geminiModel": gemini_model,
                "detection": detection,
                "image": {
                    "fileId": image_file_id,
                    "mimeType": mime_type,
                    "sizeBytes": len(image_bytes),
                },
                "createdAt": datetime.now(timezone.utc),
            }
            if location:
                document["location"] = {
                    "point": {
                        "type": "Point",
                        "coordinates": [location["longitude"], location["latitude"]],
                    },
                    "accuracyMeters": location["accuracyMeters"],
                    "capturedAt": location["capturedAt"],
                }

            result = database["detections"].insert_one(document)
            return str(result.inserted_id)
        except PyMongoError as err:
            if image_file_id is not None and image_bucket is not None:
                try:
                    image_bucket.delete(image_file_id)
                except PyMongoError as cleanup_error:
                    raise MongoDBServiceError(
                        "MongoDB could not save the detection and could not remove its image."
                    ) from cleanup_error
            raise MongoDBServiceError("MongoDB could not save the detection record.") from err

    def list_detections(
        self,
        *,
        limit: int,
        cursor: str | None = None,
    ) -> tuple[list[dict[str, Any]], str | None]:
        if not 1 <= limit <= 500:
            raise ValueError("Detection page size must be between 1 and 500.")

        query: dict[str, Any] = {}
        if cursor:
            try:
                query["_id"] = {"$lt": ObjectId(cursor)}
            except InvalidId as err:
                raise ValueError("Detection page cursor is invalid.") from err

        try:
            documents = list(
                self._get_database()["detections"]
                .find(query)
                .sort("_id", -1)
                .limit(limit)
            )
        except PyMongoError as err:
            raise MongoDBServiceError("MongoDB could not load detections.") from err

        entries: list[dict[str, Any]] = []
        for document in documents:
            detection_id = str(document["_id"])
            image = document.get("image")
            image_file_id = image.get("fileId") if isinstance(image, dict) else None
            image_payload = None
            if isinstance(image, dict):
                image_payload = {
                    "url": f"/api/wildlife/detections/{detection_id}/image",
                    "mimeType": image.get("mimeType"),
                    "sizeBytes": image.get("sizeBytes"),
                }

            location = document.get("location")
            location_payload = None
            if isinstance(location, dict):
                point = location.get("point")
                coordinates = point.get("coordinates") if isinstance(point, dict) else None
                if isinstance(coordinates, list) and len(coordinates) == 2:
                    location_payload = {
                        "latitude": coordinates[1],
                        "longitude": coordinates[0],
                        "accuracyMeters": location.get("accuracyMeters", 0),
                        "capturedAt": location.get("capturedAt", ""),
                    }

            entry: dict[str, Any] = {
                "id": detection_id,
                "detectedAt": document.get("detectedAt", ""),
                "sourceType": document.get("sourceType", "upload"),
                "modelName": document.get("modelName", ""),
                "geminiModel": document.get("geminiModel", ""),
                "detection": document.get("detection", {}),
                "location": location_payload,
                "image": image_payload,
            }
            if image_file_id is None:
                entry.pop("image")
            entries.append(entry)

        next_cursor = str(documents[-1]["_id"]) if len(documents) == limit else None
        return entries, next_cursor

    def get_detection_image(self, detection_id: str) -> tuple[bytes, str] | None:
        try:
            object_id = ObjectId(detection_id)
        except InvalidId:
            return None

        try:
            database = self._get_database()
            document = database["detections"].find_one(
                {"_id": object_id},
                {"image.fileId": 1},
            )
            if not document:
                return None
            image = document.get("image")
            file_id = image.get("fileId") if isinstance(image, dict) else None
            if not isinstance(file_id, ObjectId):
                return None
            grid_file = GridFSBucket(
                database,
                bucket_name="detection_images",
            ).open_download_stream(file_id)
            metadata = grid_file.metadata or {}
            mime_type = metadata.get("mimeType")
            return (
                grid_file.read(),
                mime_type if isinstance(mime_type, str) else "application/octet-stream",
            )
        except NoFile:
            return None
        except PyMongoError as err:
            raise MongoDBServiceError("MongoDB could not load the detection image.") from err

    def seed_catalog(self, records: list[dict[str, Any]]) -> tuple[int, int]:
        if not records:
            return 0, 0

        operations: list[ReplaceOne] = []
        for record in records:
            record_id = record.get("id")
            if not isinstance(record_id, str) or not record_id.strip():
                raise ValueError("Every catalog record must have a non-empty string id.")
            document = {**record, "_id": record_id}
            operations.append(
                ReplaceOne({"_id": record_id}, document, upsert=True)
            )

        try:
            result = self._get_database()["species_catalog"].bulk_write(
                operations,
                ordered=False,
            )
            return result.upserted_count, result.modified_count
        except PyMongoError as err:
            raise MongoDBServiceError("MongoDB could not seed the species catalog.") from err
