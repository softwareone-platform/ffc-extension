import asyncio

import typer
from rich import print

from app.activity import system_activity_recorder
from app.conf import Settings
from app.db.base import session_factory
from app.db.handlers import AccountHandler
from app.db.models import Account
from app.enums import AccountStatus, AccountType


async def create_admin_account(settings: Settings, external_id: str):
    async with session_factory.begin() as session:
        account_handler = AccountHandler(session)
        instance = await account_handler.first(
            where_clauses=[
                Account.type == AccountType.ADMIN,
                Account.status != AccountStatus.DELETED,
            ]
        )
        if instance:
            print(
                "[orange3]The Admin Account already exist: [/orange3]"
                f"[blue]{instance.id} - {instance.name}[/blue]."
            )
            return

        account = Account(
            name="SoftwareOne",
            type=AccountType.ADMIN,
            status=AccountStatus.ACTIVE,
            external_id=external_id,
        )
        async with system_activity_recorder(
            session, "account.created", f"Admin account '{account.name}' created."
        ) as recorder:
            account = await account_handler.create(account)
            # The id is generated when the account is saved.
            recorder.message = f"Admin account '{account.name}' ({account.id}) created."
        print(
            "[green]The Admin Account has been created: [/green]"
            f"[blue]{account.id} - {account.name}[/blue]."
        )


def command(
    ctx: typer.Context,
    external_id: str = typer.Argument(..., help="Operation Account external ID"),
):
    """
    Create the SoftwareOne Operations Account.
    """
    asyncio.run(create_admin_account(ctx.obj, external_id))
