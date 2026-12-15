import asyncio
import logging
from datetime import UTC, datetime, timedelta
from typing import cast

import typer
from sqlalchemy import CursorResult, delete, func, select, update

from app.conf import Settings
from app.db.base import session_factory
from app.db.constants import APP_ACTOR_ID
from app.db.models import ActivityLog, ActivityNote
from app.enums import ActivityStatus, NoteType
from app.telemetry import capture_telemetry_cli_command

logger = logging.getLogger(__name__)

PURGED_ACTION = "activity_log.purged"


async def abandon_stale_operations(abandon_after_days: int) -> int:
    """
    Close as abandoned the operations still in progress that nobody touched for
    `abandon_after_days`, and return how many were closed.

    The last activity of an operation is the most recent of its own update and its notes.
    """
    now = datetime.now(UTC)
    threshold = now - timedelta(days=abandon_after_days)
    last_note_at = (
        select(func.max(ActivityNote.recorded_at))
        .where(ActivityNote.activity_log_id == ActivityLog.id)
        .correlate(ActivityLog)
        .scalar_subquery()
    )
    # One transaction: an operation is never left abandoned without the note explaining it.
    async with session_factory.begin() as session:
        abandoned_ids = (
            await session.scalars(
                update(ActivityLog)
                .where(
                    ActivityLog.status == ActivityStatus.IN_PROGRESS.value,
                    ActivityLog.recorded_at < threshold,
                    func.coalesce(last_note_at, ActivityLog.recorded_at) < threshold,
                )
                .values(
                    status=ActivityStatus.ABANDONED.value,
                    recorded_at=now,
                    recorded_by_id=APP_ACTOR_ID,
                )
                .returning(ActivityLog.id)
                .execution_options(synchronize_session=False)
            )
        ).all()
        session.add_all(
            ActivityNote(
                activity_log_id=entry_id,
                recorded_at=now,
                recorded_by_id=APP_ACTOR_ID,
                message=f"Abandoned: no new attempt within {abandon_after_days} days.",
                type=NoteType.ERROR,
            )
            for entry_id in abandoned_ids
        )
    return len(abandoned_ids)


async def delete_batch(cutoff: datetime, batch_size: int) -> int:
    # Each batch runs in its own short transaction to avoid holding long locks.
    # Change records and notes are removed by the database-level ON DELETE CASCADE.
    batch_ids = (
        select(ActivityLog.id)
        .where(ActivityLog.recorded_at < cutoff)
        .order_by(ActivityLog.recorded_at)
        .limit(batch_size)
        .scalar_subquery()
    )
    async with session_factory.begin() as session:
        result = cast(
            CursorResult,
            await session.execute(
                delete(ActivityLog)
                .where(ActivityLog.id.in_(batch_ids))
                .execution_options(synchronize_session=False)
            ),
        )
    return result.rowcount


async def record_purge(deleted: int, cutoff: datetime, retention_days: int) -> None:
    """Leave a trace of the purge in the activity log itself."""
    async with session_factory.begin() as session:
        session.add(
            ActivityLog(
                recorded_by_id=APP_ACTOR_ID,
                action=PURGED_ACTION,
                message=(
                    f"{deleted} activity log entries older than {cutoff:%Y-%m-%d} deleted "
                    f"(retention {retention_days} days)."
                ),
            )
        )


@capture_telemetry_cli_command(__name__, "Cleanup Activity Logs")
async def main(settings: Settings) -> None:
    retention_days = settings.activity_log_retention_days
    batch_size = settings.activity_log_cleanup_batch_size
    abandon_after_days = settings.activity_operation_abandon_after_days
    cutoff = datetime.now(UTC) - timedelta(days=retention_days)

    abandoned = await abandon_stale_operations(abandon_after_days)
    logger.info(
        "%d operations with no activity for more than %d days have been abandoned",
        abandoned,
        abandon_after_days,
    )

    logger.info(
        "Deleting activity log entries older than %s (retention period: %d days)",
        cutoff.isoformat(),
        retention_days,
    )

    total_deleted = 0
    try:
        while True:
            deleted = await delete_batch(cutoff, batch_size)
            total_deleted += deleted
            if deleted:
                logger.debug("Deleted a batch of %d activity log entries", deleted)
            if deleted < batch_size:
                break
    except Exception:
        logger.exception(
            "Failed to delete activity log entries older than %s, "
            "%d entries were deleted before the failure",
            cutoff.isoformat(),
            total_deleted,
        )
        raise
    finally:
        # Also after a failure: the batches deleted before it are gone for good.
        if total_deleted:
            await record_purge(total_deleted, cutoff, retention_days)

    logger.info(
        "%d activity log entries older than %s have been deleted",
        total_deleted,
        cutoff.isoformat(),
    )


def command(ctx: typer.Context) -> None:
    """
    Abandon the operations nobody finished, then delete activity log entries (with
    their change records and notes) older than the configured retention period.
    """
    asyncio.run(main(ctx.obj))
