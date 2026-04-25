"""
BigQuery Service — learning analytics persistence.

Tables (auto-created on first use):
  learning_events     — every topic phase completion event (time-partitioned)
  session_summaries   — per-topic final scores and verdicts
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from google.cloud import bigquery

logger = logging.getLogger(__name__)

_DATASET = "neuropilot_analytics"

_EVENTS_SCHEMA = [
    bigquery.SchemaField("event_id", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("user_id", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("topic_id", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("phase", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("score", "FLOAT64", mode="NULLABLE"),
    bigquery.SchemaField("understanding_level", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("event_ts", "TIMESTAMP", mode="REQUIRED"),
]

_SUMMARIES_SCHEMA = [
    bigquery.SchemaField("user_id", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("topic_id", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("topic_title", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("final_score", "FLOAT64", mode="NULLABLE"),
    bigquery.SchemaField("verdict", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("strengths", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("gaps", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("completed_at", "TIMESTAMP", mode="REQUIRED"),
]


class BigQueryService:

    def __init__(self, project: str) -> None:
        self._client = bigquery.Client(project=project)
        self._project = project
        self._ensure_dataset()
        self._ensure_tables()
        logger.info("BigQueryService ready", extra={"project": project})

    def _ensure_dataset(self) -> None:
        dataset_ref = bigquery.Dataset(f"{self._project}.{_DATASET}")
        dataset_ref.location = "US"
        try:
            self._client.create_dataset(dataset_ref, exists_ok=True)
        except Exception as exc:
            logger.warning("BQ dataset ensure failed", extra={"error": str(exc)})

    def _ensure_tables(self) -> None:
        self._ensure_table(
            "learning_events",
            _EVENTS_SCHEMA,
            partition_field="event_ts",
        )
        self._ensure_table(
            "session_summaries",
            _SUMMARIES_SCHEMA,
            partition_field="completed_at",
        )

    def _ensure_table(
        self, table_name: str, schema: list, partition_field: str
    ) -> None:
        table_ref = f"{self._project}.{_DATASET}.{table_name}"
        table = bigquery.Table(table_ref, schema=schema)
        table.time_partitioning = bigquery.TimePartitioning(
            type_=bigquery.TimePartitioningType.DAY,
            field=partition_field,
        )
        try:
            self._client.create_table(table, exists_ok=True)
        except Exception as exc:
            logger.warning(
                "BQ table ensure failed",
                extra={"table": table_name, "error": str(exc)},
            )

    def stream_event(
        self,
        user_id: str,
        topic_id: str,
        phase: str,
        score: float | None = None,
        understanding_level: str | None = None,
    ) -> None:
        """Fire-and-forget streaming insert for a phase event."""
        import uuid

        row = {
            "event_id": str(uuid.uuid4()),
            "user_id": user_id,
            "topic_id": topic_id,
            "phase": phase,
            "score": score,
            "understanding_level": understanding_level,
            "event_ts": datetime.now(timezone.utc).isoformat(),
        }
        table_ref = f"{self._project}.{_DATASET}.learning_events"
        errors = self._client.insert_rows_json(table_ref, [row])
        if errors:
            logger.warning("BQ insert errors", extra={"errors": errors})

    def stream_summary(
        self,
        user_id: str,
        topic_id: str,
        topic_title: str,
        final_score: float,
        verdict: str,
        strengths: list[str],
        gaps: list[str],
    ) -> None:
        """Record topic completion summary."""
        import json

        row = {
            "user_id": user_id,
            "topic_id": topic_id,
            "topic_title": topic_title,
            "final_score": final_score,
            "verdict": verdict,
            "strengths": json.dumps(strengths),
            "gaps": json.dumps(gaps),
            "completed_at": datetime.now(timezone.utc).isoformat(),
        }
        table_ref = f"{self._project}.{_DATASET}.session_summaries"
        errors = self._client.insert_rows_json(table_ref, [row])
        if errors:
            logger.warning("BQ summary insert errors", extra={"errors": errors})

    def query_user_trend(self, user_id: str, days: int = 30) -> list[dict]:
        """Return daily average scores for a user over the last N days."""
        query = """
            SELECT
                DATE(event_ts) AS day,
                ROUND(AVG(score), 3) AS avg_score,
                COUNT(*) AS event_count
            FROM `{project}.{dataset}.learning_events`
            WHERE user_id = @user_id
              AND score IS NOT NULL
              AND event_ts >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @days DAY)
            GROUP BY day
            ORDER BY day
        """.format(project=self._project, dataset=_DATASET)

        job_config = bigquery.QueryJobConfig(
            query_parameters=[
                bigquery.ScalarQueryParameter("user_id", "STRING", user_id),
                bigquery.ScalarQueryParameter("days", "INT64", days),
            ]
        )
        try:
            rows = self._client.query(query, job_config=job_config).result()
            return [{"day": str(r.day), "avg_score": r.avg_score, "events": r.event_count} for r in rows]
        except Exception as exc:
            logger.warning("BQ trend query failed", extra={"error": str(exc)})
            return []

    def query_topic_leaderboard(self, topic_id: str, limit: int = 10) -> list[dict]:
        """Top scores for a given topic across all users."""
        query = """
            SELECT user_id, final_score, verdict, completed_at
            FROM `{project}.{dataset}.session_summaries`
            WHERE topic_id = @topic_id
            ORDER BY final_score DESC
            LIMIT @lim
        """.format(project=self._project, dataset=_DATASET)

        job_config = bigquery.QueryJobConfig(
            query_parameters=[
                bigquery.ScalarQueryParameter("topic_id", "STRING", topic_id),
                bigquery.ScalarQueryParameter("lim", "INT64", limit),
            ]
        )
        try:
            rows = self._client.query(query, job_config=job_config).result()
            return [
                {
                    "user_id": r.user_id,
                    "score": r.final_score,
                    "verdict": r.verdict,
                    "completed_at": str(r.completed_at),
                }
                for r in rows
            ]
        except Exception as exc:
            logger.warning("BQ leaderboard query failed", extra={"error": str(exc)})
            return []
