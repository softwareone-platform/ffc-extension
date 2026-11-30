import pytest
from pytest_mock import MockerFixture
from sqlalchemy.ext.asyncio import AsyncSession
from typer.testing import CliRunner

from app.cli import app
from app.commands.create_admin_account import create_admin_account
from app.conf import Settings
from app.db.constants import APP_ACTOR_ID
from app.db.handlers import AccountHandler
from app.db.models import Account
from app.enums import AccountStatus, AccountType
from tests.types import ActivityLogFetcher, ModelFactory


async def test_create_admin_account(
    test_settings: Settings,
    db_session: AsyncSession,
    capsys: pytest.CaptureFixture,
):
    await create_admin_account(
        test_settings,
        "ACC-1234-5678",
    )
    captured = capsys.readouterr()
    assert "The Admin Account has been created" in captured.out.replace("\n", "")
    account_handler = AccountHandler(db_session)
    assert (
        await account_handler.count(
            where_clauses=[
                Account.type == AccountType.ADMIN,
                Account.status == AccountStatus.ACTIVE,
                Account.external_id == "ACC-1234-5678",
            ]
        )
        == 1
    )


async def test_create_admin_account_exist(
    test_settings: Settings,
    db_session: AsyncSession,
    capsys: pytest.CaptureFixture,
):
    account_handler = AccountHandler(db_session)
    await account_handler.create(
        Account(
            name="SWO",
            type=AccountType.ADMIN,
            status=AccountStatus.ACTIVE,
            external_id="ACC-1234-5678",
        )
    )
    await db_session.commit()
    await create_admin_account(
        test_settings,
        "ACC-1234-5678",
    )
    captured = capsys.readouterr()
    assert "The Admin Account already exist" in captured.out.replace("\n", "")
    assert (
        await account_handler.count(
            where_clauses=[
                Account.type == AccountType.ADMIN,
                Account.status == AccountStatus.ACTIVE,
            ]
        )
        == 1
    )


def test_create_admin_account_command(
    mocker: MockerFixture,
    test_settings: Settings,
):
    mocker.patch("app.cli.get_settings", return_value=test_settings)
    mock_create_coro = mocker.MagicMock()
    mock_create_admin_account = mocker.MagicMock(return_value=mock_create_coro)

    mocker.patch(
        "app.commands.create_admin_account.create_admin_account",
        mock_create_admin_account,
    )
    mock_run = mocker.patch("app.commands.create_admin_account.asyncio.run")
    runner = CliRunner()

    # Run the command
    result = runner.invoke(
        app,
        ["create-admin-account", "ACC-1234-5678"],
    )
    assert result.exit_code == 0
    mock_run.assert_called_once_with(mock_create_coro)

    mock_create_admin_account.assert_called_once_with(
        test_settings,
        "ACC-1234-5678",
    )


async def test_create_admin_account_records_an_activity(
    test_settings: Settings,
    db_session: AsyncSession,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """Creating the Admin account writes an entry done by the application, with the
    account's id in the message and its change record."""
    await create_admin_account(test_settings, "ACC-1234-5678")

    account = await AccountHandler(db_session).first(
        where_clauses=[Account.type == AccountType.ADMIN]
    )
    assert account is not None
    (entry,) = await fetch_activity_logs()
    assert entry.action == "account.created"
    assert entry.message == f"Admin account 'SoftwareOne' ({account.id}) created."
    assert entry.recorded_by_id == APP_ACTOR_ID
    assert [(change.object_type, change.object_id) for change in entry.changes] == [
        ("accounts", account.id)
    ]
    assert entry.changes[0].before is None
    assert entry.changes[0].after["external_id"] == "ACC-1234-5678"


async def test_create_admin_account_records_nothing_when_it_exists(
    test_settings: Settings,
    account_factory: ModelFactory[Account],
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """When the Admin account already exists nothing is created and no entry is written."""
    await account_factory(type=AccountType.ADMIN)

    await create_admin_account(test_settings, "ACC-1234-5678")

    assert await fetch_activity_logs() == []
