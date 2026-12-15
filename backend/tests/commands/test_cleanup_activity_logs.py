import logging
from datetime import UTC, datetime, timedelta

import pytest
import time_machine
from pydantic import ValidationError
from pytest_mock import MockerFixture
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from typer.testing import CliRunner

from app.cli import app
from app.commands import cleanup_activity_logs
from app.conf import Settings
from app.db.constants import APP_ACTOR_ID
from app.db.models import ActivityLog, ActivityNote, ChangeRecord
from app.enums import ActivityStatus, NoteType
from tests.types import ActivityLogFetcher, ModelFactory

NOW = datetime(2026, 11, 13, 10, 0, tzinfo=UTC)
DEFAULT_CUTOFF = NOW - timedelta(days=730)
ABANDON_THRESHOLD = NOW - timedelta(days=90)
PURGED_ACTION = "activity_log.purged"


async def get_remaining_activity_log_ids(db_session: AsyncSession) -> set[str]:
    """Return the ids of the entries still in the database, without the purge summaries."""
    query = select(ActivityLog.id).where(ActivityLog.action != PURGED_ACTION)
    return set((await db_session.scalars(query)).all())


async def reload_entry(db_session: AsyncSession, entry: ActivityLog) -> ActivityLog:
    """Return the entry as it is in the database now, with its notes."""
    query = (
        select(ActivityLog)
        .where(ActivityLog.id == entry.id)
        .options(selectinload(ActivityLog.notes))
        .execution_options(populate_existing=True)
    )
    return (await db_session.scalars(query)).one()


# -- settings --


def test_activity_log_retention_defaults_to_two_years(test_settings: Settings) -> None:
    """The activity log retention period defaults to 730 days."""
    assert test_settings.activity_log_retention_days == 730


def test_operation_abandon_threshold_defaults_to_ninety_days(test_settings: Settings) -> None:
    """Operations in progress are abandoned after 90 days without activity by default."""
    assert test_settings.activity_operation_abandon_after_days == 90


@pytest.mark.parametrize("retention_days", [0, 30, 364])
def test_settings_reject_a_retention_below_one_year(retention_days: int) -> None:
    """Settings with a retention period below 365 days fail validation."""
    with pytest.raises(ValidationError, match="greater than or equal to 365"):
        Settings(activity_log_retention_days=retention_days)


@pytest.mark.parametrize("retention_days", [365, 1000])
def test_settings_accept_a_retention_of_one_year_or_more(retention_days: int) -> None:
    """Settings with a retention period of 365 days or more are valid."""
    settings = Settings(activity_log_retention_days=retention_days)

    assert settings.activity_log_retention_days == retention_days


def test_settings_reject_an_abandon_threshold_below_one_day() -> None:
    """Settings with an abandon threshold below one day fail validation."""
    with pytest.raises(ValidationError, match="greater than or equal to 1"):
        Settings(activity_operation_abandon_after_days=0)


# -- purge --


@time_machine.travel(NOW, tick=False)
async def test_main_deletes_entries_older_than_default_retention(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """Entries older than the default 730 days retention are deleted, newer ones are kept."""
    just_outside = await activity_log_factory(recorded_at=DEFAULT_CUTOFF - timedelta(seconds=1))
    very_old = await activity_log_factory(recorded_at=NOW - timedelta(days=2000))
    at_cutoff = await activity_log_factory(recorded_at=DEFAULT_CUTOFF)
    just_inside = await activity_log_factory(recorded_at=DEFAULT_CUTOFF + timedelta(seconds=1))
    recent = await activity_log_factory(recorded_at=NOW)

    await cleanup_activity_logs.main(test_settings)

    remaining = await get_remaining_activity_log_ids(db_session)
    assert remaining == {at_cutoff.id, just_inside.id, recent.id}
    assert just_outside.id not in remaining
    assert very_old.id not in remaining


@time_machine.travel(NOW, tick=False)
async def test_main_deletes_entries_older_than_custom_retention(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """A custom retention period overrides the default when selecting entries to delete."""
    settings = test_settings.model_copy(update={"activity_log_retention_days": 400})
    cutoff = NOW - timedelta(days=400)
    await activity_log_factory(recorded_at=cutoff - timedelta(seconds=1))
    just_inside = await activity_log_factory(recorded_at=cutoff + timedelta(seconds=1))
    recent = await activity_log_factory(recorded_at=NOW)

    await cleanup_activity_logs.main(settings)

    assert await get_remaining_activity_log_ids(db_session) == {just_inside.id, recent.id}


@time_machine.travel(NOW, tick=False)
async def test_main_cascades_deletion_to_change_records(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    change_record_factory: ModelFactory[ChangeRecord],
) -> None:
    """Change records of deleted entries are removed, those of kept entries are untouched."""
    old_log = await activity_log_factory(recorded_at=NOW - timedelta(days=800))
    await change_record_factory(activity_log=old_log)
    await change_record_factory(activity_log=old_log)
    recent_log = await activity_log_factory(recorded_at=NOW - timedelta(days=10))
    kept_record = await change_record_factory(activity_log=recent_log)

    await cleanup_activity_logs.main(test_settings)

    remaining_records = (await db_session.scalars(select(ChangeRecord.id))).all()
    assert remaining_records == [kept_record.id]


@time_machine.travel(NOW, tick=False)
async def test_main_deletes_in_batches(
    db_session: AsyncSession,
    test_settings: Settings,
    caplog: pytest.LogCaptureFixture,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """Expired entries are deleted in batches no larger than the configured batch size."""
    settings = test_settings.model_copy(update={"activity_log_cleanup_batch_size": 2})
    for days in range(800, 805):
        await activity_log_factory(recorded_at=NOW - timedelta(days=days))
    recent = await activity_log_factory(recorded_at=NOW)

    with caplog.at_level(logging.DEBUG, logger=cleanup_activity_logs.__name__):
        await cleanup_activity_logs.main(settings)

    batch_messages = [m for m in caplog.messages if m.startswith("Deleted a batch")]
    assert batch_messages == [
        "Deleted a batch of 2 activity log entries",
        "Deleted a batch of 2 activity log entries",
        "Deleted a batch of 1 activity log entries",
    ]
    assert await get_remaining_activity_log_ids(db_session) == {recent.id}


@time_machine.travel(NOW, tick=False)
async def test_main_logs_number_of_deleted_entries(
    test_settings: Settings,
    caplog: pytest.LogCaptureFixture,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """Each run logs the cutoff and the total number of deleted entries."""
    await activity_log_factory(recorded_at=NOW - timedelta(days=800))
    await activity_log_factory(recorded_at=NOW - timedelta(days=900))

    with caplog.at_level(logging.INFO, logger=cleanup_activity_logs.__name__):
        await cleanup_activity_logs.main(test_settings)

    assert caplog.messages == [
        "0 operations with no activity for more than 90 days have been abandoned",
        "Deleting activity log entries older than 2024-11-13T10:00:00+00:00 "
        "(retention period: 730 days)",
        "2 activity log entries older than 2024-11-13T10:00:00+00:00 have been deleted",
    ]


@time_machine.travel(NOW, tick=False)
async def test_main_logs_zero_when_nothing_to_delete(
    test_settings: Settings,
    caplog: pytest.LogCaptureFixture,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """A run with no expired entries logs that zero entries were deleted."""
    await activity_log_factory(recorded_at=NOW)

    with caplog.at_level(logging.INFO, logger=cleanup_activity_logs.__name__):
        await cleanup_activity_logs.main(test_settings)

    assert caplog.messages[-1] == (
        "0 activity log entries older than 2024-11-13T10:00:00+00:00 have been deleted"
    )


@time_machine.travel(NOW, tick=False)
async def test_main_logs_and_reraises_on_error(
    mocker: MockerFixture,
    db_session: AsyncSession,
    test_settings: Settings,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A failing batch is logged with the entries deleted so far and the error is re-raised."""
    settings = test_settings.model_copy(update={"activity_log_cleanup_batch_size": 2})
    mocker.patch(
        "app.commands.cleanup_activity_logs.delete_batch",
        side_effect=[2, RuntimeError("database unavailable")],
    )

    with (
        caplog.at_level(logging.INFO, logger=cleanup_activity_logs.__name__),
        pytest.raises(RuntimeError, match="database unavailable"),
    ):
        await cleanup_activity_logs.main(settings)

    assert caplog.records[-1].levelno == logging.ERROR
    assert caplog.messages[-1] == (
        "Failed to delete activity log entries older than 2024-11-13T10:00:00+00:00, "
        "2 entries were deleted before the failure"
    )


@time_machine.travel(NOW, tick=False)
async def test_main_deletes_the_notes_of_deleted_entries(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    activity_note_factory: ModelFactory[ActivityNote],
) -> None:
    """Notes of deleted entries are removed, those of kept entries are untouched."""
    old_log = await activity_log_factory(recorded_at=NOW - timedelta(days=800))
    await activity_note_factory(activity_log=old_log)
    recent_log = await activity_log_factory(recorded_at=NOW - timedelta(days=10))
    kept_note = await activity_note_factory(activity_log=recent_log)

    await cleanup_activity_logs.main(test_settings)

    remaining_notes = (await db_session.scalars(select(ActivityNote.id))).all()
    assert remaining_notes == [kept_note.id]


@time_machine.travel(NOW, tick=False)
@pytest.mark.parametrize("status", [ActivityStatus.COMPLETED, ActivityStatus.ABANDONED])
async def test_main_keeps_closed_entries_within_the_retention(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    status: ActivityStatus,
) -> None:
    """A completed or abandoned entry is deleted by the retention only, whatever its age."""
    expired = await activity_log_factory(status=status, recorded_at=NOW - timedelta(days=731))
    kept = await activity_log_factory(status=status, recorded_at=NOW - timedelta(days=729))

    await cleanup_activity_logs.main(test_settings)

    assert await get_remaining_activity_log_ids(db_session) == {kept.id}
    assert expired.id != kept.id


# -- purge summary --


@time_machine.travel(NOW, tick=False)
async def test_main_records_one_summary_entry_for_the_purge(
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A run that deletes entries writes one completed entry of the application with the count."""
    await activity_log_factory(recorded_at=NOW - timedelta(days=800))
    await activity_log_factory(recorded_at=NOW - timedelta(days=900))
    await activity_log_factory(recorded_at=NOW)

    await cleanup_activity_logs.main(test_settings)

    (summary,) = await fetch_activity_logs(PURGED_ACTION)
    assert summary.message == (
        "2 activity log entries older than 2024-11-13 deleted (retention 730 days)."
    )
    assert summary.recorded_by_id == APP_ACTOR_ID
    assert summary.recorded_at == NOW
    assert summary.status == ActivityStatus.COMPLETED
    assert summary.changes == []


@time_machine.travel(NOW, tick=False)
async def test_main_records_no_summary_entry_when_nothing_is_deleted(
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A run that deletes nothing writes no summary entry."""
    await activity_log_factory(recorded_at=DEFAULT_CUTOFF)

    await cleanup_activity_logs.main(test_settings)

    assert await fetch_activity_logs(PURGED_ACTION) == []


@time_machine.travel(NOW, tick=False)
@pytest.mark.parametrize("expired_entries", [1, 2, 3, 4])
async def test_main_records_one_summary_entry_whatever_the_number_of_batches(
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    fetch_activity_logs: ActivityLogFetcher,
    expired_entries: int,
) -> None:
    """The summary entry counts every batch, also when the last batch is exactly full."""
    settings = test_settings.model_copy(update={"activity_log_cleanup_batch_size": 2})
    for days in range(expired_entries):
        await activity_log_factory(recorded_at=NOW - timedelta(days=800 + days))

    await cleanup_activity_logs.main(settings)

    (summary,) = await fetch_activity_logs(PURGED_ACTION)
    assert summary.message.startswith(f"{expired_entries} activity log entries older than")
    assert await fetch_activity_logs() == [summary]


@time_machine.travel(NOW, tick=False)
async def test_main_records_the_entries_deleted_before_a_failure(
    mocker: MockerFixture,
    test_settings: Settings,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A run that fails after deleting entries still writes the summary entry for them."""
    mocker.patch(
        "app.commands.cleanup_activity_logs.delete_batch",
        side_effect=[1000, RuntimeError("database unavailable")],
    )

    with pytest.raises(RuntimeError, match="database unavailable"):
        await cleanup_activity_logs.main(test_settings)

    (summary,) = await fetch_activity_logs(PURGED_ACTION)
    assert summary.message == (
        "1000 activity log entries older than 2024-11-13 deleted (retention 730 days)."
    )


# -- abandon stale operations --


@time_machine.travel(NOW, tick=False)
async def test_main_abandons_an_operation_with_no_activity_past_the_threshold(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """An operation in progress with no activity for more than 90 days becomes abandoned,
    updated by the application, with a note saying why."""
    stale = await activity_log_factory(
        status=ActivityStatus.IN_PROGRESS,
        recorded_at=ABANDON_THRESHOLD - timedelta(seconds=1),
    )

    await cleanup_activity_logs.main(test_settings)

    entry = await reload_entry(db_session, stale)
    assert entry.status == ActivityStatus.ABANDONED
    assert entry.recorded_by_id == APP_ACTOR_ID
    assert entry.recorded_at == NOW
    (note,) = entry.notes
    assert note.message == "Abandoned: no new attempt within 90 days."
    assert note.type == NoteType.ERROR
    assert note.recorded_by_id == APP_ACTOR_ID
    assert note.recorded_at == NOW


@time_machine.travel(NOW, tick=False)
@pytest.mark.parametrize("age", [timedelta(0), timedelta(days=89, hours=23), timedelta(days=90)])
async def test_main_leaves_an_operation_with_activity_within_the_threshold(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    age: timedelta,
) -> None:
    """An operation in progress updated 90 days ago or less is left as it is."""
    recorded_at = NOW - age
    recent = await activity_log_factory(status=ActivityStatus.IN_PROGRESS, recorded_at=recorded_at)
    recorded_by_id = recent.recorded_by_id

    await cleanup_activity_logs.main(test_settings)

    entry = await reload_entry(db_session, recent)
    assert entry.status == ActivityStatus.IN_PROGRESS
    assert entry.recorded_by_id == recorded_by_id
    assert entry.recorded_at == recorded_at
    assert entry.notes == []


@time_machine.travel(NOW, tick=False)
async def test_main_leaves_a_stale_operation_with_a_recent_note(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    activity_note_factory: ModelFactory[ActivityNote],
) -> None:
    """An operation whose last note is within the threshold is left in progress."""
    noted = await activity_log_factory(
        status=ActivityStatus.IN_PROGRESS, recorded_at=NOW - timedelta(days=200)
    )
    await activity_note_factory(activity_log=noted, recorded_at=NOW - timedelta(days=150))
    kept_note = await activity_note_factory(activity_log=noted, recorded_at=ABANDON_THRESHOLD)

    await cleanup_activity_logs.main(test_settings)

    entry = await reload_entry(db_session, noted)
    assert entry.status == ActivityStatus.IN_PROGRESS
    assert entry.notes[-1].id == kept_note.id
    assert len(entry.notes) == 2


@time_machine.travel(NOW, tick=False)
async def test_main_abandons_a_stale_operation_whose_notes_are_all_past_the_threshold(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    activity_note_factory: ModelFactory[ActivityNote],
) -> None:
    """An operation whose most recent note is older than the threshold becomes abandoned."""
    stale = await activity_log_factory(
        status=ActivityStatus.IN_PROGRESS, recorded_at=NOW - timedelta(days=200)
    )
    await activity_note_factory(activity_log=stale, recorded_at=NOW - timedelta(days=150))
    await activity_note_factory(
        activity_log=stale, recorded_at=ABANDON_THRESHOLD - timedelta(seconds=1)
    )

    await cleanup_activity_logs.main(test_settings)

    entry = await reload_entry(db_session, stale)
    assert entry.status == ActivityStatus.ABANDONED
    assert [note.message for note in entry.notes][-1] == (
        "Abandoned: no new attempt within 90 days."
    )
    assert len(entry.notes) == 3


@time_machine.travel(NOW, tick=False)
@pytest.mark.parametrize("status", [ActivityStatus.COMPLETED, ActivityStatus.ABANDONED])
async def test_main_does_not_abandon_a_closed_entry(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    status: ActivityStatus,
) -> None:
    """A completed or already abandoned entry is not touched, however old it is."""
    recorded_at = NOW - timedelta(days=300)
    closed = await activity_log_factory(status=status, recorded_at=recorded_at)

    await cleanup_activity_logs.main(test_settings)

    entry = await reload_entry(db_session, closed)
    assert entry.status == status
    assert entry.recorded_at == recorded_at
    assert entry.notes == []


@time_machine.travel(NOW, tick=False)
async def test_main_abandons_after_the_configured_number_of_days(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """A custom abandon threshold selects the operations and is quoted in the note."""
    settings = test_settings.model_copy(update={"activity_operation_abandon_after_days": 7})
    stale = await activity_log_factory(
        status=ActivityStatus.IN_PROGRESS, recorded_at=NOW - timedelta(days=8)
    )
    recent = await activity_log_factory(
        status=ActivityStatus.IN_PROGRESS, recorded_at=NOW - timedelta(days=6)
    )

    await cleanup_activity_logs.main(settings)

    abandoned = await reload_entry(db_session, stale)
    assert abandoned.status == ActivityStatus.ABANDONED
    assert [note.message for note in abandoned.notes] == [
        "Abandoned: no new attempt within 7 days."
    ]
    assert (await reload_entry(db_session, recent)).status == ActivityStatus.IN_PROGRESS


@time_machine.travel(NOW, tick=False)
async def test_main_does_not_purge_an_operation_it_has_just_abandoned(
    db_session: AsyncSession,
    test_settings: Settings,
    activity_log_factory: ModelFactory[ActivityLog],
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """An operation older than the retention is abandoned first, so it is kept by the purge
    of the same run and deleted only once the retention has passed again."""
    forgotten = await activity_log_factory(
        status=ActivityStatus.IN_PROGRESS, recorded_at=NOW - timedelta(days=800)
    )

    await cleanup_activity_logs.main(test_settings)

    assert await get_remaining_activity_log_ids(db_session) == {forgotten.id}
    assert await fetch_activity_logs(PURGED_ACTION) == []


@time_machine.travel(NOW, tick=False)
async def test_main_logs_the_number_of_abandoned_operations(
    test_settings: Settings,
    caplog: pytest.LogCaptureFixture,
    activity_log_factory: ModelFactory[ActivityLog],
) -> None:
    """Each run logs how many operations were abandoned."""
    for days in (100, 200):
        await activity_log_factory(
            status=ActivityStatus.IN_PROGRESS, recorded_at=NOW - timedelta(days=days)
        )
    await activity_log_factory(status=ActivityStatus.IN_PROGRESS, recorded_at=NOW)

    with caplog.at_level(logging.INFO, logger=cleanup_activity_logs.__name__):
        await cleanup_activity_logs.main(test_settings)

    assert caplog.messages[0] == (
        "2 operations with no activity for more than 90 days have been abandoned"
    )


# -- command --


def test_command_runs_main_with_settings(mocker: MockerFixture, test_settings: Settings) -> None:
    """The `cleanup-activity-logs` CLI command runs `main` with the application settings."""
    mock_main_coro = mocker.MagicMock()
    mock_main = mocker.MagicMock(return_value=mock_main_coro)
    mocker.patch("app.commands.cleanup_activity_logs.main", mock_main)
    mock_run = mocker.patch("app.commands.cleanup_activity_logs.asyncio.run")

    result = CliRunner().invoke(app, ["cleanup-activity-logs"])

    assert result.exit_code == 0
    mock_run.assert_called_once_with(mock_main_coro)
    mock_main.assert_called_once_with(test_settings)
