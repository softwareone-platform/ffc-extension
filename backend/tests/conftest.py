import copy
import inspect
import secrets
import tempfile
import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable, Generator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import httpx
import jwt
import pytest
from asgi_lifespan import LifespanManager
from faker import Faker
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response
from pytest_asyncio import is_async_test
from pytest_httpx import HTTPXMock
from pytest_mock import MockerFixture, MockType
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
)
from sqlalchemy.orm import selectinload

from app.api_clients.base import BaseAPIClient
from app.api_clients.ffc_api import FFCAPIClient
from app.api_clients.mpt import MPTClient, MPTExtensionAuth
from app.api_clients.optscale import OptscaleAuthClient, OptscaleClient
from app.auth.context import AuthenticationContext, auth_context
from app.billing.dataclasses import ProcessResultInfo
from app.billing.enum import ProcessResult
from app.conf import Settings, get_settings
from app.db.base import configure_db_engine, session_factory
from app.db.constants import APP_ACTOR_ID
from app.db.handlers import (
    ClientAccountHandler,
    EntitlementHandler,
    OrganizationHandler,
    TerminationFeedbackHandler,
)
from app.db.models import (
    Account,
    AccountUser,
    ActivityLog,
    ActivityNote,
    Actor,
    App,
    Base,
    ChangeRecord,
    ClientAccount,
    CloudProvider,
    DatasourceExpense,
    Entitlement,
    Organization,
    System,
    User,
)
from app.enums import (
    AccountIntegration,
    AccountStatus,
    AccountType,
    AccountUserStatus,
    ActivityStatus,
    ActorType,
    DatasourceType,
    EntitlementStatus,
    NoteType,
    OrganizationStatus,
    SystemStatus,
    UserStatus,
)
from app.events.accounts.processing import ClientAccountEventHandler
from app.events.orders.constants import (
    COMPLETED_TEMPLATE_TYPE,
    ORDER_TYPE_CHANGE,
    ORDER_TYPE_PURCHASE,
    ORDER_TYPE_TERMINATE,
    PROCESSING_TEMPLATE_TYPE,
    PURCHASE_EXISTING_TEMPLATE_NAME,
    PURCHASE_TEMPLATE_NAME,
    QUERYING_TEMPLATE_TYPE,
    TERMINATE_TEMPLATE_NAME,
)
from app.events.orders.processing import (
    OrderEventHandler,
    OrderProcessor,
)
from app.events.subscriptions.processing import SubscriptionEventHandler
from app.fastapi import setup_app
from app.parameters import set_is_new_user
from app.schemas.core import Details, Event, ExtensionContext, Object, Task
from app.services.constants import ACTIVE_SUBSCRIPTION_STATUS
from tests.db.models import ModelForTests, ParentModelForTests  # noqa: F401
from tests.types import (
    ActivityLogFetcher,
    AddAdminMocker,
    ModelFactory,
    MPTAccountFactory,
    MPTAccountMocker,
    MPTSubscriptionFactory,
    OrderFactory,
    OrderMocker,
    SubscriptionMocker,
)


@pytest.fixture(scope="session", autouse=True)
def skip_logging_setup() -> Generator:
    from unittest.mock import patch

    with patch("app.cli.setup_logging"):
        yield


@pytest.fixture
def mocked_extension_ctx(mocker: MockerFixture) -> ExtensionContext:
    return ExtensionContext(
        extension_id="EXT-0000-0000",
        instance_id="INS-0000-0000-0000",
        account_id="ACC-0000-0000",
        domain="ext.s1.test",
    )


@pytest.fixture(autouse=True)
def _clear_instance_external_id_cache() -> Generator[None]:
    """Clear the cached instance external id so per-test mocking does not leak."""
    from app.utils import get_instance_external_id

    get_instance_external_id.cache_clear()
    yield
    get_instance_external_id.cache_clear()


def pytest_collection_modifyitems(items):
    pytest_asyncio_tests = (item for item in items if is_async_test(item))
    session_scope_marker = pytest.mark.asyncio(loop_scope="session")
    for async_test in pytest_asyncio_tests:
        async_test.add_marker(session_scope_marker, append=False)


@pytest.fixture(scope="session")
def test_settings() -> Settings:
    settings = Settings()
    settings.optscale_cluster_secret = "test_cluster_secret"
    settings.optscale_rest_api_base_url = "https://opt-api.ffc.com"
    settings.optscale_auth_api_base_url = "https://opt-auth.ffc.com"
    settings.optscale_ffc_api_base_url = "https://opt-ffc-api.ffc.com"
    settings.opentelemetry_exporter = None
    settings.cli_rich_logging = False
    settings.msteams_notifications_webhook_url = "https://example.com/webhook"
    settings.max_parallel_tasks = 1
    settings.mpt_extension_id = "EXT-0000-0000"
    settings.mpt_product_id = "PRD-4141-4379"
    return settings


@pytest.fixture(scope="session", autouse=True)
def mock_get_settings(test_settings: Settings):
    from unittest.mock import patch

    with patch("app.conf._settings", test_settings):
        yield


@pytest.fixture(scope="session")
def db_engine(test_settings: Settings) -> AsyncEngine:
    return configure_db_engine(test_settings)


async def seed_app_actor(db_engine: AsyncEngine) -> None:
    """Insert the application actor that migration 9f033317274c seeds in real databases."""
    actors = Base.metadata.tables["actors"]
    apps = Base.metadata.tables["apps"]
    async with db_engine.begin() as conn:
        await conn.execute(
            pg_insert(actors)
            .values(
                id=APP_ACTOR_ID,
                name="FinOps for Cloud",
                type=ActorType.APP.value,
                external_id="ffc-extension",
            )
            .on_conflict_do_nothing()
        )
        await conn.execute(pg_insert(apps).values(id=APP_ACTOR_ID).on_conflict_do_nothing())


@pytest.fixture(scope="session", autouse=True)
async def setup_db_tables(db_engine: AsyncEngine) -> AsyncGenerator[None]:
    async with db_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_app_actor(db_engine)

    try:
        yield
    finally:
        async with db_engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)

        await db_engine.dispose()


@pytest.fixture
async def db_session(
    request: pytest.FixtureRequest,
    db_engine: AsyncEngine,
) -> AsyncGenerator[AsyncSession, None]:
    if request.node.get_closest_marker("transactional_db") is None:
        # --- DEFAULT: fast rollback mode ---
        # Single shared connection + savepoints, rolled back at the end.
        # Use nested transactions to avoid committing changes to the database, speeding up
        # the tests significantly and avoiding side effects between them.
        #
        # ref: https://docs.sqlalchemy.org/en/20/orm/session_transaction.html#joining-a-session-into-an-external-transaction-such-as-for-test-suites
        async with db_engine.connect() as conn:
            outer_transaction = await conn.begin()
            session_factory.configure(bind=conn, join_transaction_mode="create_savepoint")
            try:
                async with session_factory() as s:
                    yield s
            finally:
                await outer_transaction.rollback()
                # Always leave the factory bound to the engine for the next test.
                session_factory.configure(
                    bind=db_engine, join_transaction_mode="conditional_savepoint"
                )
    else:
        # --- transactional_db: real commits, TRUNCATE cleanup ---
        # Bind the factory to the ENGINE, so every session() (the test's AND each task's)
        # checks out its OWN connection from the pool and commits for real.
        session_factory.configure(bind=db_engine, join_transaction_mode="conditional_savepoint")
        try:
            async with session_factory() as s:
                yield s
        finally:
            # Drop every pooled connection first, so none can hold a lock TRUNCATE waits on.
            # lock_timeout turns any stray lock into a fast, loud error instead of a hang.
            await db_engine.dispose()
            tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
            async with db_engine.begin() as conn:
                await conn.exec_driver_sql("SET LOCAL lock_timeout = '5s'")
                await conn.exec_driver_sql(f"TRUNCATE {tables} RESTART IDENTITY CASCADE")
            await seed_app_actor(db_engine)


@pytest.fixture(scope="session")
def fastapi_app(test_settings: Settings) -> FastAPI:
    app = setup_app()
    app.dependency_overrides[get_settings] = lambda: test_settings
    return app


@pytest.fixture(scope="session")
async def app_lifespan_manager(fastapi_app: FastAPI) -> AsyncGenerator[LifespanManager, None]:
    async with LifespanManager(fastapi_app) as lifespan_manager:
        yield lifespan_manager


@pytest.fixture
async def api_client(
    app_lifespan_manager: LifespanManager,
) -> AsyncGenerator[AsyncClient]:
    async with AsyncClient(
        transport=ASGITransport(app=app_lifespan_manager.app),
        base_url="http://localhost/ops/v1",
    ) as client:
        yield client


@pytest.fixture
async def mpt_api_client(
    app_lifespan_manager: LifespanManager,
) -> AsyncGenerator[AsyncClient]:
    async with AsyncClient(
        transport=ASGITransport(app=app_lifespan_manager.app),
        base_url="http://localhost",
    ) as client:
        yield client


@pytest.fixture
def mpt_client(test_settings: Settings) -> MPTClient:
    """A `MPTClient` pinned to test settings, with its transport mocked."""
    client = MPTClient(auth=MPTExtensionAuth())
    client.settings = test_settings
    return client


@pytest.fixture
def ffc_api_client(test_settings: Settings) -> FFCAPIClient:
    """A `FFCAPIClient` pinned to test settings."""
    return FFCAPIClient(test_settings)


@pytest.fixture
def mpt_extension_client():
    """An `MPTClient` authenticated with the static extension token (no token refresh)."""
    from app.api_clients.mpt import MPTClient, MPTExtensionAuth

    return MPTClient(MPTExtensionAuth())


@pytest.fixture
def account_factory(faker: Faker, db_session: AsyncSession) -> ModelFactory[Account]:
    async def _account(
        name: str | None = None,
        type: str | None = None,
        integration: AccountIntegration | None = None,
        external_id: str | None = None,
        status: AccountStatus | None = None,
        created_by: Actor | None = None,
        updated_by: Actor | None = None,
        new_entitlements_count: int = 0,
        active_entitlements_count: int = 0,
        terminated_entitlements_count: int = 0,
        products: str | None = None,
    ) -> Account:
        account = Account(
            type=type or AccountType.AFFILIATE,
            name=name or "AWS",
            integration=integration,
            external_id=external_id or str(faker.uuid4()),
            status=status or AccountStatus.ACTIVE,
            created_by=created_by,
            updated_by=updated_by,
            new_entitlements_count=new_entitlements_count,
            active_entitlements_count=active_entitlements_count,
            terminated_entitlements_count=terminated_entitlements_count,
            products=products,
        )
        db_session.add(account)
        await db_session.commit()
        await db_session.refresh(account)
        return account

    return _account


@pytest.fixture
def entitlement_factory(
    faker: Faker,
    db_session: AsyncSession,
    account_factory: ModelFactory[Account],
) -> ModelFactory[Entitlement]:
    async def _entitlement(
        name: str | None = None,
        affiliate_external_id: str | None = None,
        datasource_id: str | None = None,
        linked_datasource_id: str | None = None,
        linked_datasource_type: DatasourceType | None = None,
        created_by: Actor | None = None,
        updated_by: Actor | None = None,
        owner: Account | None = None,
        status: EntitlementStatus | None = None,
        redeem_at: datetime | None = None,
        redeemed_at: datetime | None = None,
        redeemed_by: Organization | None = None,
        terminated_at: datetime | None = None,
        created_at: datetime | None = None,
    ) -> Entitlement:
        entitlement = Entitlement(
            name=name or "AWS",
            affiliate_external_id=affiliate_external_id or "ACC-1234-5678",
            datasource_id=datasource_id or faker.uuid4(),
            linked_datasource_id=linked_datasource_id,
            linked_datasource_type=linked_datasource_type,
            created_by=created_by,
            updated_by=updated_by,
            status=status or EntitlementStatus.NEW,
            owner=owner or await account_factory(),
            redeem_at=redeem_at,
            redeemed_at=redeemed_at,
            redeemed_by=redeemed_by,
            terminated_at=terminated_at,
        )
        if created_at is not None:
            entitlement.created_at = created_at
        db_session.add(entitlement)
        await db_session.commit()
        await db_session.refresh(entitlement)
        return entitlement

    return _entitlement


@pytest.fixture
def organization_factory(faker: Faker, db_session: AsyncSession) -> ModelFactory[Organization]:
    async def _organization(
        name: str | None = None,
        currency: str | None = None,
        billing_currency: str | None = None,
        operations_external_id: str | None = None,
        linked_organization_id: str | None = None,
        created_by: Actor | None = None,
        updated_by: Actor | None = None,
        terminated_at: datetime | None = None,
        status: OrganizationStatus = OrganizationStatus.ACTIVE,
        client_account: ClientAccount | None = None,
    ) -> Organization:
        organization = Organization(
            name=name or faker.company(),
            currency=currency or "EUR",
            billing_currency=billing_currency or "USD",
            operations_external_id=operations_external_id or "AGR-1234-5678-9012",
            linked_organization_id=linked_organization_id,
            created_by=created_by,
            updated_by=updated_by,
            status=status,
            terminated_at=terminated_at,
            client_account=client_account,
        )
        db_session.add(organization)
        await db_session.commit()
        await db_session.refresh(organization)
        return organization

    return _organization


@pytest.fixture
def client_account_factory(faker: Faker, db_session: AsyncSession) -> ModelFactory[ClientAccount]:
    async def _client_account(
        name: str | None = None,
        icon: str | None = None,
        external_id: str | None = None,
        created_by: Actor | None = None,
        updated_by: Actor | None = None,
        deleted_at: datetime | None = None,
    ) -> ClientAccount:
        client_account = ClientAccount(
            name=name or faker.company(),
            icon=icon,
            external_id=external_id or f"ACC-{faker.numerify('####-####')}",
            created_by=created_by,
            updated_by=updated_by,
            deleted_at=deleted_at,
        )
        db_session.add(client_account)
        await db_session.commit()
        await db_session.refresh(client_account)
        return client_account

    return _client_account


@pytest.fixture
def app_factory(faker: Faker, db_session: AsyncSession) -> ModelFactory[App]:
    async def _app(
        name: str | None = None,
        external_id: str | None = None,
        description: str | None = None,
    ) -> App:
        app = App(
            name=name or faker.company(),
            external_id=external_id or str(uuid.uuid4()),
            description=description,
        )
        db_session.add(app)
        await db_session.commit()
        await db_session.refresh(app)
        return app

    return _app


@pytest.fixture
def fetch_activity_logs(db_session: AsyncSession) -> ActivityLogFetcher:
    """Return a coroutine that loads every activity log with its change records."""

    async def _fetch(action: str | None = None) -> list[ActivityLog]:
        query = (
            select(ActivityLog)
            .options(selectinload(ActivityLog.changes))
            .order_by(ActivityLog.recorded_at, ActivityLog.id)
        )
        if action is not None:
            query = query.where(ActivityLog.action == action)
        return list((await db_session.scalars(query)).all())

    return _fetch


@pytest.fixture
def fetch_operation_entries(db_session: AsyncSession) -> ActivityLogFetcher:
    """Return a coroutine that loads the entries of an operation key, oldest first, with
    their change records and notes as they are in the database."""

    async def _fetch(key: str) -> list[ActivityLog]:
        query = (
            select(ActivityLog)
            .where(ActivityLog.operation_key == key)
            .options(selectinload(ActivityLog.changes), selectinload(ActivityLog.notes))
            .order_by(ActivityLog.recorded_at, ActivityLog.id)
            .execution_options(populate_existing=True)
        )
        return list((await db_session.scalars(query)).all())

    return _fetch


@pytest.fixture
def activity_log_factory(
    faker: Faker, db_session: AsyncSession, system_factory: ModelFactory[System]
) -> ModelFactory[ActivityLog]:
    async def _activity_log(
        recorded_by: Actor | None = None,
        action: str = "organization.updated",
        message: str | None = None,
        recorded_at: datetime | None = None,
        changes: list[ChangeRecord] | None = None,
        status: ActivityStatus | None = None,
        operation_key: str | None = None,
        notes: list[ActivityNote] | None = None,
    ) -> ActivityLog:
        activity_log = ActivityLog(
            recorded_by=recorded_by or await system_factory(),
            action=action,
            message=message or faker.sentence(),
            changes=changes or [],
            notes=notes or [],
            operation_key=operation_key,
        )
        if recorded_at is not None:
            activity_log.recorded_at = recorded_at
        if status is not None:
            activity_log.status = status
        db_session.add(activity_log)
        await db_session.commit()
        await db_session.refresh(activity_log)
        return activity_log

    return _activity_log


@pytest.fixture
def activity_note_factory(
    faker: Faker,
    db_session: AsyncSession,
    activity_log_factory: ModelFactory[ActivityLog],
    system_factory: ModelFactory[System],
) -> ModelFactory[ActivityNote]:
    async def _activity_note(
        activity_log: ActivityLog | None = None,
        recorded_by: Actor | None = None,
        message: str | None = None,
        recorded_at: datetime | None = None,
        type: NoteType | None = None,  # noqa: A002
    ) -> ActivityNote:
        activity_log = activity_log or await activity_log_factory()
        recorded_by = recorded_by or await system_factory()
        activity_note = ActivityNote(
            activity_log_id=activity_log.id,
            recorded_by_id=recorded_by.id,
            message=message or faker.sentence(),
        )
        if recorded_at is not None:
            activity_note.recorded_at = recorded_at
        if type is not None:
            activity_note.type = type
        db_session.add(activity_note)
        await db_session.commit()
        await db_session.refresh(activity_note)
        return activity_note

    return _activity_note


@pytest.fixture
def change_record_factory(
    faker: Faker,
    db_session: AsyncSession,
    activity_log_factory: ModelFactory[ActivityLog],
) -> ModelFactory[ChangeRecord]:
    async def _change_record(
        activity_log: ActivityLog | None = None,
        object_type: str = "organization",
        object_id: str | None = None,
        before: dict | None = None,
        after: dict | None = None,
        recorded_at: datetime | None = None,
    ) -> ChangeRecord:
        activity_log = activity_log or await activity_log_factory()
        change_record = ChangeRecord(
            activity_log_id=activity_log.id,
            object_type=object_type,
            object_id=object_id or f"FORG-{faker.numerify('####-####-####')}",
            before=before,
            after={"name": faker.company()} if after is None else after,
        )
        if recorded_at is not None:
            change_record.recorded_at = recorded_at
        db_session.add(change_record)
        await db_session.commit()
        await db_session.refresh(change_record)
        return change_record

    return _change_record


@pytest.fixture
async def build_test_organization(organization_factory):
    organization_data = await organization_factory(
        name="SoftwareOne (Test Environment)",
        currency="USD",
        billing_currency="EUR",
        operations_external_id="ACC-1234-5678",
        linked_organization_id="3d0fe384-b1cf-4929-ad5e-1aa544f93dd5",
        status=OrganizationStatus.ACTIVE,
    )
    organization_data.id = "FORG-4801-6958-2949"
    return organization_data


@pytest.fixture
def system_factory(
    faker: Faker, db_session: AsyncSession, account_factory: ModelFactory[Account]
) -> ModelFactory[System]:
    async def _system(
        name: str | None = None,
        external_id: str | None = None,
        owner: Account | None = None,
        status: SystemStatus = SystemStatus.ACTIVE,
    ) -> System:
        owner = owner or await account_factory()
        system = System(
            name=name or faker.company(),
            external_id=external_id or str(uuid.uuid4()),
            owner=owner or await account_factory(),
            status=status,
        )
        db_session.add(system)
        await db_session.commit()
        await db_session.refresh(system)
        return system

    return _system


@pytest.fixture
def accountuser_factory(db_session: AsyncSession):
    async def _accountuser(
        user_id: str,
        account_id: str,
        status: AccountUserStatus = AccountUserStatus.ACTIVE,
    ) -> AccountUser:
        account_user = AccountUser(
            user_id=user_id,
            account_id=account_id,
            status=status,
        )
        db_session.add(account_user)
        await db_session.commit()
        await db_session.refresh(account_user)
        return account_user

    return _accountuser


@pytest.fixture
def user_factory(
    faker: Faker, db_session: AsyncSession, account_factory: ModelFactory[Account]
) -> ModelFactory[User]:
    async def _user(
        name: str | None = None,
        email: str | None = None,
        external_id: str | None = None,
        status: UserStatus = UserStatus.ACTIVE,
        account: Account | None = None,
        accountuser_status: AccountUserStatus = AccountUserStatus.ACTIVE,
        icon: str | None = None,
    ) -> User:
        account = account or await account_factory()
        user = User(
            name=name or faker.name(),
            email=email or faker.email(),
            external_id=external_id or str(uuid.uuid4()),
            status=status,
            icon=icon,
        )

        db_session.add(user)
        account_user = AccountUser(
            user=user,
            account=account or await account_factory(),
            status=accountuser_status,
        )
        db_session.add(account_user)
        await db_session.commit()
        await db_session.refresh(user)
        return user

    return _user


@pytest.fixture
def jwt_token_factory() -> Callable[
    [str, str, str | None, str | None, datetime | None, datetime | None, datetime | None], str
]:
    def _jwt_token(
        account_id: str = "ACC-1111-2222",
        account_type: str = "Vendor",
        user_id: str | None = "USR-0000-1111",
        token_id: str | None = None,
        exp: datetime | None = None,
        nbf: datetime | None = None,
        iat: datetime | None = None,
    ) -> str:
        now = datetime.now(UTC)
        claims = {
            "https://claims.softwareone.com/accountId": account_id,
            "https://claims.softwareone.com/accountType": account_type,
            "https://claims.softwareone.com/userId": user_id,
            "https://claims.softwareone.com/apiTokenId": token_id,
            "https://claims.softwareone.com/installationId": "EXI-0000-1111-2222",
            "iat": iat or now,
            "nbf": nbf or now,
            "exp": exp or now + timedelta(minutes=5),
        }
        if account_id:
            claims["account_id"] = account_id

        return jwt.encode(
            claims,
            secrets.token_hex(16),
            algorithm="HS256",
        )

    return _jwt_token


@pytest.fixture
def system_jwt_token_factory(
    jwt_token_factory,
) -> Callable[[System], str]:
    def _system_jwt_token(system: System) -> str:
        now = datetime.now(UTC)

        return jwt_token_factory(
            account_id=str(system.owner.external_id),
            user_id=None,
            token_id=system.external_id,
            exp=now + timedelta(minutes=5),
            nbf=now,
            iat=now,
        )

    return _system_jwt_token


@pytest.fixture
def datasource_expense_factory(
    faker: Faker,
    db_session: AsyncSession,
    organization_factory: ModelFactory[Organization],
) -> ModelFactory[DatasourceExpense]:
    async def _datasource_expense(
        organization: Organization | None = None,
        year: int = 2025,
        month: int = 3,
        day: int = 1,
        total_expenses: Decimal = Decimal(34567.89),
        expenses: Decimal | None = None,
        datasource_id: str | None = None,
        linked_datasource_id: str | None = None,
        linked_datasource_type: DatasourceType | None = None,
        datasource_name: str | None = None,
        created_at: datetime | None = None,
        updated_at: datetime | None = None,
    ) -> DatasourceExpense:
        organization = organization or await organization_factory()

        datasource_expense = DatasourceExpense(
            organization=organization,
            datasource_id=datasource_id or faker.uuid4(),
            linked_datasource_id=linked_datasource_id or faker.uuid4(),
            linked_datasource_type=linked_datasource_type or DatasourceType.AWS_CNR,
            datasource_name=datasource_name or "Datasource Name",
            year=year,
            month=month,
            day=day,
            expenses=expenses,
            total_expenses=total_expenses,
            created_at=created_at or datetime.now(UTC) - timedelta(days=7),
            updated_at=updated_at or datetime.now(UTC) - timedelta(days=7),
        )
        db_session.add(datasource_expense)
        await db_session.commit()
        await db_session.refresh(datasource_expense)
        return datasource_expense

    return _datasource_expense


@pytest.fixture
def aws_cloud_provider_factory(db_session: AsyncSession) -> ModelFactory[CloudProvider]:
    async def _cloud_provider(
        account: Account,
        name: str = "AWS Test Provider",
        icon: str = "aws",
        datasource_id_format: str = r"^[0-9]{12}$",
    ) -> CloudProvider:
        provider = CloudProvider(
            account=account,
            name=name,
            icon=icon,
            datasource_id_format=datasource_id_format,
        )
        db_session.add(provider)
        await db_session.commit()
        await db_session.refresh(provider)
        await db_session.refresh(account)
        return provider

    return _cloud_provider


@pytest.fixture
def azure_cloud_provider_factory(db_session: AsyncSession) -> ModelFactory[CloudProvider]:
    async def _cloud_provider(
        account: Account,
        name: str = "Azure Test Provider",
        icon: str = "azure",
        datasource_id_format: str = (
            r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
        ),
    ) -> CloudProvider:
        provider = CloudProvider(
            account=account,
            name=name,
            icon=icon,
            datasource_id_format=datasource_id_format,
        )
        db_session.add(provider)
        await db_session.commit()
        await db_session.refresh(provider)
        await db_session.refresh(account)
        return provider

    return _cloud_provider


@pytest.fixture
def ffc_api_event_payload_factory(faker: Faker) -> Callable[..., dict[str, Any]]:
    """Build an organization event payload as returned by the FFC API, with overridable fields."""

    def _ffc_api_event_payload(**overrides: Any) -> dict[str, Any]:
        return {
            "id": faker.uuid4(),
            "time": "2026-10-01T10:00:00Z",
            "level": "ERROR",
            "evt_class": "report_import_failed",
            "object_id": faker.uuid4(),
            "object_type": "cloud_account",
            "object_name": "swotest02",
            "description": "Billing report import for swotest02 failed",
            "ack": False,
            "acknowledged": None,
            "acknowledged_by": None,
            "acknowledged_user": None,
            "resolution": None,
            "initiator_id": None,
            "initiator_name": None,
            **overrides,
        }

    return _ffc_api_event_payload


@pytest.fixture
def ffc_api_datasource_import_payload_factory(faker: Faker) -> Callable[..., dict[str, Any]]:
    """Build a datasource import payload as returned by the FFC API, with overridable fields."""

    def _ffc_api_datasource_import_payload(**overrides: Any) -> dict[str, Any]:
        return {
            "id": faker.uuid4(),
            "created_at": "2026-12-09T12:02:21Z",
            "updated_at": "2026-12-09T12:04:10Z",
            "state": "completed",
            "state_reason": None,
            **overrides,
        }

    return _ffc_api_datasource_import_payload


@pytest.fixture
async def aws_account(account_factory: ModelFactory[Account]) -> Account:
    return await account_factory(
        name="AWS", type=AccountType.AFFILIATE, external_id="ACC-2222-2222"
    )


@pytest.fixture
async def gcp_account(account_factory: ModelFactory[Account]) -> Account:
    return await account_factory(
        name="GCP",
        type=AccountType.AFFILIATE,
        external_id="ACC-1111-1111",
    )


@pytest.fixture
async def gcp_extension(system_factory: ModelFactory[System], gcp_account: Account) -> System:
    return await system_factory(external_id="TKN-1111-1111", owner=gcp_account)


@pytest.fixture
async def aws_extension(system_factory: ModelFactory[System], aws_account: Account) -> System:
    return await system_factory(external_id="TKN-2222-2222", owner=aws_account)


@pytest.fixture
async def admin_account(account_factory: ModelFactory[Account]) -> Account:
    return await account_factory(
        name="SoftwareOne", type=AccountType.ADMIN, external_id="ACC-0000-0000"
    )


@pytest.fixture
async def admin_user(user_factory: ModelFactory[User], admin_account: Account) -> User:
    return await user_factory(
        name="Root",
        account=admin_account,
        external_id="USR-0000-0000",
    )


@pytest.fixture
async def admin_user_token(admin_account: Account, admin_user: User, jwt_token_factory) -> str:
    now = datetime.now(UTC)
    return jwt_token_factory(
        account_id=str(admin_account.external_id),
        user_id=admin_user.external_id,
        token_id=None,
        exp=now + timedelta(minutes=5),
        nbf=now,
        iat=now,
    )


@pytest.fixture
async def affiliate_account(
    account_factory: ModelFactory[Account], ffc_extension: System
) -> Account:
    return await account_factory(
        name="Microsoft",
        type=AccountType.AFFILIATE,
        integration=AccountIntegration.MICROSOFT,
        created_by=ffc_extension,
        updated_by=ffc_extension,
        new_entitlements_count=10,
        active_entitlements_count=15,
        terminated_entitlements_count=50,
        external_id="ACC-3333-3333",
    )


@pytest.fixture
def gcp_jwt_token(system_jwt_token_factory: Callable[[System], str], gcp_extension: System) -> str:
    return system_jwt_token_factory(gcp_extension)


@pytest.fixture
async def ffc_extension(system_factory: ModelFactory[System], admin_account: Account) -> System:
    return await system_factory(external_id="TKN-0000-0000", owner=admin_account)


@pytest.fixture
async def ffc_extension_auth_context(
    ffc_extension: System, admin_account: Account
) -> AsyncGenerator[AuthenticationContext]:
    """Sets the auth context to the FFC extension system for the duration of the test."""
    context = AuthenticationContext(
        account=admin_account, actor_type=ActorType.SYSTEM, system=ffc_extension
    )
    token = auth_context.set(context)
    yield context
    auth_context.reset(token)


@pytest.fixture
async def actorless_auth_context(
    admin_account: Account,
) -> AsyncGenerator[AuthenticationContext]:
    """An authentication context with an account but no actor, for the duration of the test."""
    context = AuthenticationContext(account=admin_account)
    token = auth_context.set(context)
    yield context
    auth_context.reset(token)


@pytest.fixture
def ffc_jwt_token(system_jwt_token_factory: Callable[[System], str], ffc_extension: System) -> str:
    return system_jwt_token_factory(ffc_extension)


@pytest.fixture
async def entitlement_aws(
    entitlement_factory: ModelFactory[Entitlement], aws_extension: System
) -> Entitlement:
    return await entitlement_factory(
        name="AWS",
        owner=aws_extension.owner,
        created_by=aws_extension,
        updated_by=aws_extension,
    )


@pytest.fixture
async def entitlement_gcp(
    entitlement_factory: ModelFactory[Entitlement],
    gcp_extension: System,
) -> Entitlement:
    return await entitlement_factory(
        name="GCP",
        owner=gcp_extension.owner,
        created_by=gcp_extension,
        updated_by=gcp_extension,
    )


@pytest.fixture
async def entitlement_gcp_with_redeem_at(
    entitlement_factory: ModelFactory[Entitlement],
    gcp_extension: System,
) -> Entitlement:
    return await entitlement_factory(
        name="GCP",
        owner=gcp_extension.owner,
        created_by=gcp_extension,
        updated_by=gcp_extension,
        redeem_at=datetime.now(UTC) - timedelta(days=1),
    )


@pytest.fixture
def affiliate_client(api_client: AsyncClient, gcp_jwt_token: str) -> AsyncClient:
    api_client.headers["Authorization"] = f"Bearer {gcp_jwt_token}"
    return api_client


@pytest.fixture
def admin_client(api_client: AsyncClient, ffc_jwt_token: str) -> AsyncClient:
    api_client.headers["Authorization"] = f"Bearer {ffc_jwt_token}"
    return api_client


@pytest.fixture
async def apple_inc_organization(organization_factory: ModelFactory[Organization]) -> Organization:
    return await organization_factory(
        name="Apple Inc.",
        currency="USD",
        linked_organization_id=str(uuid.uuid4()),
    )


def assert_equal_or_raises[T](
    func: Callable[[], T],
    expected: T | type[Exception] | Exception,
) -> None:
    """Assert that an expression either returns a specific value or raises an exception.

    Especially useful when used with `pytest.mark.parametrize` to check different scenarios.

    Example Usage:

    ```python
    @pytest.mark.parametrize(
        ("numerator", "denominator", "expected"),
        [
            (5, 2, 2.5),
            (2, 2, 1.0),
            (1, 0, ZeroDivisionError("division by zero")),
            (1, "string", TypeError),
        ],
    )
    def test_division(numerator, denominator, expected):
        assert_equal_or_raises(lambda: numerator / denominator, expected)
    ```
    """

    if inspect.isclass(expected) and issubclass(expected, Exception):
        with pytest.raises(expected):
            func()
    elif isinstance(expected, Exception):
        with pytest.raises(expected.__class__, match=str(expected)):
            func()
    else:
        assert func() == expected


# ---------


@pytest.fixture
def order_parameters_factory():
    def _order_parameters():
        return [
            {
                "id": "PAR-7208-0459-0004",
                "externalId": "organizationName",
                "name": "Organization Name",
                "type": "SingleLineText",
                "phase": "Order",
                "displayValue": "ACME Inc",
                "value": "ACME Inc",
            },
            {
                "id": "PAR-7208-0459-0005",
                "externalId": "adminContact",
                "name": "Administrator",
                "type": "Contact",
                "phase": "Order",
                "displayValue": "PL NN pl@example.com",
                "value": {
                    "firstName": "PL",
                    "lastName": "NN",
                    "email": "pl@example.com",
                    "phone": None,
                },
            },
            {
                "id": "PAR-7208-0459-0006",
                "externalId": "currency",
                "name": "Currency",
                "type": "DropDown",
                "phase": "Order",
                "displayValue": "USD",
                "value": "USD",
            },
        ]

    return _order_parameters


@pytest.fixture
def fulfillment_parameters_factory():
    def _fulfillment_parameters():
        return [
            {
                "id": "PAR-7208-0459-0007",
                "externalId": "dueDate",
                "name": "Due Date",
                "type": "Date",
                "phase": "Fulfillment",
                "value": "2025-01-01",
            },
            {
                "id": "PAR-7208-0459-0008",
                "externalId": "isNewUser",
                "name": "Is New User?",
                "type": "Checkbox",
                "phase": "Fulfillment",
            },
            {
                "id": "PAR-7208-0459-0009",
                "externalId": "trialStartDate",
                "name": "Trial Start Date",
                "type": "Date",
                "phase": "Fulfillment",
                "value": "2025-01-01",
            },
            {
                "id": "PAR-7208-0459-0010",
                "externalId": "trialEndDate",
                "name": "Trial Start Date",
                "type": "Date",
                "phase": "Fulfillment",
                "value": "2025-01-31",
            },
            {
                "id": "PAR-7208-0459-0011",
                "externalId": "billedPercentage",
                "name": "Billed Percentage",
                "type": "SingleLineText",
                "phase": "Fulfillment",
                "displayValue": "4",
                "value": "4",
            },
        ]

    return _fulfillment_parameters


@pytest.fixture
def order_with_parameters(
    order_parameters_factory: Callable[[], list[dict]],
    fulfillment_parameters_factory: Callable[[], list[dict]],
) -> Callable[[], dict]:
    """Build an order payload carrying both ordering and fulfillment parameters."""

    def _order() -> dict:
        return {
            "id": "ORD-1234-5678",
            "parameters": {
                "ordering": order_parameters_factory(),
                "fulfillment": fulfillment_parameters_factory(),
            },
        }

    return _order


@pytest.fixture
def termination_parameters_factory() -> Callable[..., list[dict]]:
    """Build the termination feedback ordering parameters as the marketplace returns them."""

    def _parameters(reason: str | None = None, comments: str | None = None) -> list[dict]:
        return [
            {
                "id": "PAR-7390-4315-0014",
                "externalId": "terminationReason",
                "name": "Termination reason",
                "type": "DropDown",
                "phase": "Order",
                "scope": "Order",
                "multiple": False,
                "constraints": {"required": False, "hidden": False, "readonly": False},
                "options": {
                    "optionsList": [
                        {"label": "Missing features or functionality", "value": "missing_features"},
                        {
                            "label": "The product is too complex or difficult to use",
                            "value": "too_complex",
                        },
                        {"label": "Cost or pricing concerns", "value": "cost_or_pricing"},
                        {
                            "label": "Issues with data accuracy or reliability",
                            "value": "data_accuracy",
                        },
                        {
                            "label": "Switching to another tool or solution",
                            "value": "switching_tool",
                        },
                        {"label": "The project or need has ended", "value": "need_ended"},
                        {
                            "label": "Internal changes, such as reorganization or budget cuts",
                            "value": "internal_changes",
                        },
                        {"label": "Unsatisfactory support", "value": "unsatisfactory_support"},
                        {"label": "Other", "value": "other"},
                    ],
                    "defaultValue": None,
                },
                "displayValue": reason,
                "value": reason,
            },
            {
                "id": "PAR-7390-4315-0015",
                "externalId": "terminationComments",
                "name": "Additional comments",
                "type": "MultiLineText",
                "phase": "Order",
                "scope": "Order",
                "multiple": False,
                "constraints": {"required": False, "hidden": False, "readonly": False},
                "displayValue": comments,
                "value": comments,
            },
        ]

    return _parameters


@pytest.fixture
def order_with_termination_parameters(
    termination_parameters_factory: Callable[..., list[dict]],
) -> Callable[..., dict]:
    """Build an order payload carrying the termination feedback ordering parameters."""

    def _order(reason: str | None = None, comments: str | None = None) -> dict:
        return {
            "id": "ORD-1234-5678",
            "parameters": {
                "ordering": termination_parameters_factory(reason=reason, comments=comments),
                "fulfillment": [],
            },
        }

    return _order


@pytest.fixture
def lines_factory(agreement):
    agreement_id = agreement["id"].split("-", 1)[1]

    def _items(
        line_id=1,
        item_id=1,
        name="Awesome product",
        old_quantity=0,
        quantity=170,
        external_vendor_id="FINOPS-ITEM-00001",
        unit_purchase_price=1234.55,
    ):
        line = {
            "item": {
                "id": f"ITM-1234-1234-1234-{item_id:04d}",
                "name": name,
                "externalIds": {
                    "vendor": external_vendor_id,
                },
            },
            "oldQuantity": old_quantity,
            "quantity": quantity,
            "price": {
                "unitPP": unit_purchase_price,
            },
        }
        if line_id:
            line["id"] = f"ALI-{agreement_id}-{line_id:04d}"
        return [line]

    return _items


@pytest.fixture
def subscriptions_factory(lines_factory):
    def _subscriptions(
        subscription_id="SUB-1000-2000-3000",
        product_name="Awesome product",
        vendor_id="123-456-789",
        start_date=None,
        commitment_date=None,
        lines=None,
    ):
        start_date = start_date.isoformat() if start_date else datetime.now(UTC).isoformat()
        lines = lines_factory() if lines is None else lines
        return [
            {
                "id": subscription_id,
                "name": f"Subscription for {product_name}",
                "parameters": {"fulfillment": [{}]},
                "externalIds": {
                    "vendor": vendor_id,
                },
                "lines": lines,
                "startDate": start_date,
                "commitmentDate": commitment_date,
            }
        ]

    return _subscriptions


@pytest.fixture
def order_factory(
    agreement,
    listing,
    buyer,
    seller,
    licensee,
    template,
    order_parameters_factory,
    fulfillment_parameters_factory,
    lines_factory,
    subscriptions_factory,
) -> OrderFactory:
    def _auto_order_id() -> str:
        # 12-digit numeric suffix split as ORD-xxxx-xxxx-xxxx
        numeric = f"{uuid.uuid4().int % (10**12):012d}"
        return f"ORD-{numeric[:4]}-{numeric[4:8]}-{numeric[8:]}"

    def _order(
        *,
        order_id: str | None = None,
        order_type: str,
        status: str,
        product_id: str,
        product_name: str,
        lines: list[dict] | None = None,
        subscriptions: list[dict] | None = None,
        ordering_parameters: list[dict] | None = None,
        fulfillment_parameters: list[dict] | None = None,
        **overrides,
    ) -> dict[str, Any]:
        resolved_order_id = order_id or _auto_order_id()

        order_lines = lines if lines is not None else lines_factory()
        order_subscriptions = (
            subscriptions if subscriptions is not None else subscriptions_factory(lines=order_lines)
        )

        order = {
            "id": resolved_order_id,
            "revision": 1,
            "type": order_type,
            "status": status,
            "notes": "",
            "template": {
                "id": template["id"],
                "name": template["name"],
                "revision": 1,
            },
            "listing": {
                "id": listing["id"],
                "name": listing["id"],
                "revision": 1,
            },
            "authorization": {
                "id": "AUT-1234-5678",
                "name": "Test Authorisation",
                "revision": 1,
                "currency": "EUR",
            },
            "agreement": {
                "id": agreement["id"],
                "name": agreement["name"],
                "revision": 1,
                "status": "Provisioning",
            },
            "externalIds": {"client": ""},
            "price": {
                "defaultMarkup": 42.0,
                "SPxY": 0.0,
                "SPxM": 0.0,
                "PPxY": 0.0,
                "PPxM": 0.0,
                "currency": "USD",
                "markup": 0.0,
                "margin": 0.0,
                "defaultMarkupSource": {},
            },
            "lines": order_lines,
            "subscriptions": order_subscriptions,
            "assets": [],
            "parameters": {
                "ordering": ordering_parameters or order_parameters_factory(),
                "fulfillment": fulfillment_parameters or fulfillment_parameters_factory(),
            },
            "product": {
                "id": product_id,
                "name": product_name,
                "icon": f"/v1/catalog/products/{product_id}/icon",
                "revision": 1,
                "externalIds": {},
                "status": "Unpublished",
            },
            "client": agreement["client"],
            "licensee": licensee,
            "buyer": buyer,
            "seller": seller,
            "vendor": agreement["seller"],
            "termsAndConditions": [],
            "certificates": [],
            "audit": {
                "created": {
                    "at": "2024-04-12T06:46:47.182Z",
                    "by": {"id": "USR-2244-0626", "name": "Anton Hinz", "revision": 1},
                },
                "updated": {
                    "at": "2024-05-13T15:23:15.312Z",
                    "by": {"id": "USR-0000-0016", "name": "Astha Pruthi", "revision": 1},
                },
            },
        }

        if overrides:
            order.update(overrides)

        return order

    return _order


@pytest.fixture
def purchase_order(order_factory: OrderFactory) -> dict[str, Any]:
    """A fresh Purchase order in Processing status for the FinOps product."""
    return order_factory(
        order_type=ORDER_TYPE_PURCHASE,
        status="Processing",
        product_id="PRD-4141-4379",
        product_name="SoftwareOne FinOps for Cloud",
    )


@pytest.fixture()
def terminate_order(order_factory: OrderFactory) -> dict[str, Any]:
    """A Terminate order in Processing status for the FinOps product."""
    return order_factory(
        order_type=ORDER_TYPE_TERMINATE,
        status="Processing",
        product_id="PRD-4141-4379",
        product_name="SoftwareOne FinOps for Cloud",
    )


@pytest.fixture
def change_order(order_factory: OrderFactory) -> dict[str, Any]:
    return order_factory(
        order_type=ORDER_TYPE_CHANGE,
        status="Processing",
        product_id="PRD-4141-4379",
        product_name="SoftwareOne FinOps for Cloud",
    )


@pytest.fixture
def licensee(buyer):
    return {
        "id": "LCE-1111-2222-3333",
        "name": "FF Buyer good enough",
        "useBuyerAddress": True,
        "address": buyer["address"],
        "contact": buyer["contact"],
        "buyer": buyer,
        "account": {
            "id": "ACC-1234-1234",
            "name": "Client Account",
        },
    }


@pytest.fixture
def listing(buyer):
    return {
        "id": "LST-9401-9279",
        "href": "/listing/LST-9401-9279",
        "priceList": {
            "id": "PRC-9457-4272-3691",
            "href": "/v1/price-lists/PRC-9457-4272-3691",
            "currency": "USD",
        },
        "product": {
            "id": "PRD-1234-1234",
            "name": "Product Name",
        },
        "vendor": {
            "id": "ACC-1234-vendor-id",
            "name": "Vendor Name",
        },
    }


@pytest.fixture
def buyer():
    return {
        "id": "BUY-3731-7971",
        "href": "/accounts/buyers/BUY-3731-7971",
        "name": "A buyer",
        "icon": "/static/BUY-3731-7971/icon.png",
        "address": {
            "country": "US",
            "state": "CA",
            "city": "San Jose",
            "addressLine1": "3601 Lyon St",
            "addressLine2": "",
            "postCode": "94123",
        },
        "contact": {
            "firstName": "Cic",
            "lastName": "Faraone",
            "email": "francesco.faraone@softwareone.com",
            "phone": {
                "prefix": "+1",
                "number": "4082954078",
            },
        },
    }


@pytest.fixture
def seller():
    return {
        "id": "SEL-9121-8944",
        "href": "/accounts/sellers/SEL-9121-8944",
        "name": "SWO US",
        "icon": "/static/SEL-9121-8944/icon.png",
        "address": {
            "country": "US",
            "region": "CA",
            "city": "San Jose",
            "addressLine1": "3601 Lyon St",
            "addressLine2": "",
            "postCode": "94123",
        },
        "contact": {
            "firstName": "Francesco",
            "lastName": "Faraone",
            "email": "francesco.faraone@softwareone.com",
            "phone": {
                "prefix": "+1",
                "number": "4082954078",
            },
        },
    }


@pytest.fixture
def template():
    return {
        "id": "TPL-1234-1234-4321",
        "name": "Default Template",
    }


@pytest.fixture
def agreement(buyer, licensee, listing):
    return {
        "id": "AGR-2119-4550-8674-5962",
        "href": "/commerce/agreements/AGR-2119-4550-8674-5962",
        "icon": None,
        "name": "Product Name 1",
        "audit": {
            "created": {
                "at": "2023-12-14T18:02:16.9359",
                "by": {"id": "USR-0000-0001"},
            },
            "updated": None,
        },
        "subscriptions": [
            {
                "id": "SUB-1000-2000-3000",
                "status": "Active",
                "lines": [
                    {
                        "id": "ALI-0010",
                        "item": {
                            "id": "ITM-1234-1234-1234-0010",
                            "name": "Item 0010",
                            "externalIds": {
                                "vendor": "external-id1",
                            },
                        },
                        "quantity": 10,
                    }
                ],
            },
            {
                "id": "SUB-1234-5678",
                "status": "Terminated",
                "lines": [
                    {
                        "id": "ALI-0011",
                        "item": {
                            "id": "ITM-1234-1234-1234-0011",
                            "name": "Item 0011",
                            "externalIds": {
                                "vendor": "external-id2",
                            },
                        },
                        "quantity": 4,
                    }
                ],
            },
        ],
        "listing": listing,
        "licensee": licensee,
        "buyer": buyer,
        "seller": {
            "id": "SEL-9121-8944",
            "href": "/accounts/sellers/SEL-9121-8944",
            "name": "Software LN",
            "icon": "/static/SEL-9121-8944/icon.png",
            "address": {
                "country": "US",
            },
        },
        "client": {
            "id": "ACC-9121-8944",
            "href": "/accounts/sellers/ACC-9121-8944",
            "name": "Software LN",
            "icon": "/static/ACC-9121-8944/icon.png",
        },
        "product": {
            "id": "PRD-1111-1111",
        },
    }


@pytest.fixture
def expenses():
    org_id = "FORG-4801-6958-2949"

    def _create_datasource_expenses(
        id,
        datasource_id,
        linked_datasource_id,
        datasource_name,
        linked_datasource_type,
        expenses,
        total_expenses,
        year=2025,
        month=5,
        day=31,
        created_at="2025-05-31T09:00:10.000000Z",
        updated_at="2025-05-31T21:00:10.900386Z",
    ):
        return DatasourceExpense(
            id=id,
            datasource_id=datasource_id,
            linked_datasource_id=linked_datasource_id,
            datasource_name=datasource_name,
            linked_datasource_type=DatasourceType(linked_datasource_type),
            organization_id=org_id,
            year=year,
            month=month,
            day=day,
            expenses=Decimal(expenses),
            total_expenses=Decimal(total_expenses),
            created_at=datetime.fromisoformat(created_at.replace("Z", "+00:00")),
            updated_at=datetime.fromisoformat(updated_at.replace("Z", "+00:00")),
        )

    raw_expenses = [
        {
            "id": "FDSX-9720-0822-5699",
            "datasource_id": "2d2f328c-1407-4e5e-ba59-1cbad182940f",
            "linked_datasource_id": "947cbf94-afc3-4055-b96d-eff284c36a09",
            "datasource_name": "CHaaS (Production)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "5484.1464",
            "total_expenses": "5484.1464",
            "created_at": "2025-05-31T09:00:10.791181Z",
        },
        {
            "id": "FDSX-1412-2194-1623",
            "datasource_id": "6c73c89e-7e5b-43b5-a7c4-1b0cb260dafb",
            "linked_datasource_id": "1aa5f619-eab6-4d80-a11f-b2765c4a4795",
            "datasource_name": "CHaaS (QA)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "2244.3480",
            "total_expenses": "2244.3480",
            "created_at": "2025-05-31T09:00:10.895964Z",
        },
        {
            "id": "FDSX-7626-5167-0610",
            "datasource_id": "91819a1c-c7d3-4b89-bc9f-39f85bff4666",
            "linked_datasource_id": "d4321470-cfa8-4a67-adf5-c11faf491e14",
            "datasource_name": "CPA (Development and Test)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "36368.0435",
            "total_expenses": "36368.0435",
            "created_at": "2025-05-31T09:00:10.935998Z",
        },
        {
            "id": "FDSX-3900-5021-3406",
            "datasource_id": "01643997-4d64-4718-8114-15e488ce3f61",
            "linked_datasource_id": "100efd88-28fb-49f1-946b-edbf78ad4650",
            "datasource_name": "CPA (Infrastructure)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "12012.9029",
            "total_expenses": "12012.9029",
            "created_at": "2025-05-31T09:00:10.980464Z",
        },
        {
            "id": "FDSX-5514-3587-5985",
            "datasource_id": "b6689fdb-ac8c-4116-8136-c7a179cb5be6",
            "linked_datasource_id": "1812ae7a-890f-413a-a4e3-9a76c357cfb2",
            "datasource_name": "CPA (QA and Production)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "140492.1680",
            "total_expenses": "140492.1680",
            "created_at": "2025-05-31T09:00:11.020795Z",
        },
        {
            "id": "FDSX-9091-3723-8599",
            "datasource_id": "203689795269",
            "linked_datasource_id": "b9204d35-9508-423e-8c0e-493d7c89f123",
            "datasource_name": "Marketplace (Dev)",
            "linked_datasource_type": "aws_cnr",
            "expenses": "449.7770",
            "total_expenses": "449.7770",
            "created_at": "2025-05-31T09:00:11.061262Z",
        },
        {
            "id": "FDSX-3762-3669-2884",
            "datasource_id": "654035049067",
            "linked_datasource_id": "3f584d10-4293-4599-8ad5-413acc72fd45",
            "datasource_name": "Marketplace (Production)",
            "linked_datasource_type": "aws_cnr",
            "expenses": "763.9655",
            "total_expenses": "763.9655",
            "created_at": "2025-05-31T09:00:11.104151Z",
        },
        {
            "id": "FDSX-4432-7370-5890",
            "datasource_id": "563690021965",
            "linked_datasource_id": "fb0088de-2e3c-4ffe-b6e4-dc075503473d",
            "datasource_name": "Marketplace (Staging)",
            "linked_datasource_type": "aws_cnr",
            "expenses": "1.5603",
            "total_expenses": "1.5603",
            "created_at": "2025-05-31T09:00:11.142825Z",
        },
        {
            "id": "FDSX-5882-3175-6293",
            "datasource_id": "89b098bc-b400-4578-8058-8416b0c25f6b",
            "linked_datasource_id": "cb78a18a-6adc-4780-9402-d175086accdc",
            "datasource_name": "MPT Finops (Production)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "2866.7103",
            "total_expenses": "2866.7103",
            "created_at": "2025-05-31T09:00:11.402325Z",
        },
        {
            "id": "FDSX-5883-8914-3036",
            "datasource_id": "63f2c438-c0e1-4606-ac10-eb6aa149c6cb",
            "linked_datasource_id": "12fa3bce-5513-40c8-96d7-0be2fc47ebcf",
            "datasource_name": "MPT Finops (Staging)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "2948.0483",
            "total_expenses": "2948.0483",
            "created_at": "2025-05-31T09:00:11.602225Z",
        },
        {
            "id": "FDSX-5383-4251-5606",
            "datasource_id": "285102913731",
            "linked_datasource_id": "c86dfcec-08ba-4007-a617-8f53efbfba06",
            "datasource_name": "SoftwareOne AWS",
            "linked_datasource_type": "aws_cnr",
            "expenses": "147974.7328",
            "total_expenses": "147974.7328",
            "created_at": "2025-05-31T09:00:11.729544Z",
        },
        {
            "id": "FDSX-9914-5293-7158",
            "datasource_id": "996403779197",
            "linked_datasource_id": "2a3db41b-bcd9-48b1-824f-87acfb510f88",
            "datasource_name": "Marketplace (Test)",
            "linked_datasource_type": "aws_cnr",
            "expenses": "22.3045",
            "total_expenses": "22.3045",
            "created_at": "2025-05-31T09:00:11.185263Z",
        },
        {
            "id": "FDSX-8478-3286-4449",
            "datasource_id": "e30e2a6e-0712-48c3-8685-3298df063633",
            "linked_datasource_id": "b509e2e2-20a4-48eb-ac60-b291338feff4",
            "datasource_name": "MPT (Dev)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "3678.8134",
            "total_expenses": "3678.8134",
            "created_at": "2025-05-31T09:00:11.224685Z",
        },
        {
            "id": "FDSX-5166-9927-9966",
            "datasource_id": "ef415e11-361a-4f91-8b3c-23aeb9c8f2ac",
            "linked_datasource_id": "96e23b8d-854b-42d7-8b59-264e6f314b2d",
            "datasource_name": "MPT (Production)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "0.0004",
            "total_expenses": "0.0004",
            "created_at": "2025-05-31T09:00:11.264197Z",
        },
        {
            "id": "FDSX-3043-7639-0675",
            "datasource_id": "dea8e892-1212-42c9-afa0-3b87e7bfffd5",
            "linked_datasource_id": "a611abd8-9cde-4b17-ab54-31f9d43dc955",
            "datasource_name": "MPT (Test)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "2564.4489",
            "total_expenses": "2564.4489",
            "created_at": "2025-05-31T09:00:11.312828Z",
        },
        {
            "id": "FDSX-6912-0266-0891",
            "datasource_id": "a7e5cb3a-1b68-445b-9234-7cebea7a6458",
            "linked_datasource_id": "fe5d1e82-2b10-4786-8f44-0dfd7ac3144a",
            "datasource_name": "MPT Platform (Staging)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "0.0000",
            "total_expenses": "0.0000",
            "created_at": "2025-05-31T09:00:11.688224Z",
            "updated_at": "2025-05-31T09:00:11.688232Z",
        },
        {
            "id": "FDSX-3079-0267-3379",
            "datasource_id": "a37be38a-56e4-4fab-8e3c-e4738f50ad70",
            "linked_datasource_id": "29b2698f-6110-4a7c-88f7-58a14e4db6af",
            "datasource_name": "MPT Finops (Test)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "0.0000",
            "total_expenses": "0.0000",
            "created_at": "2025-05-31T09:00:11.644465Z",
            "updated_at": "2025-05-31T09:00:11.644473Z",
        },
        {
            "id": "FDSX-3452-5162-7796",
            "datasource_id": "6964b7a4-9ce4-4975-98d7-b9a2e3b0a48e",
            "linked_datasource_id": "0708f18c-b23a-4652-8fd1-5d95f89226a9",
            "datasource_name": "MPT Finops (Dev)",
            "linked_datasource_type": "azure_cnr",
            "expenses": "0.0000",
            "total_expenses": "0.0000",
            "created_at": "2025-05-31T09:00:11.356732Z",
            "updated_at": "2025-05-31T09:00:11.356739Z",
        },
    ]

    return [_create_datasource_expenses(**item) for item in raw_expenses]


@pytest.fixture
def daily_expenses():
    return {
        1: Decimal("1957.9254"),
        2: Decimal("3233.8422"),
        3: Decimal("3170.0376"),
        4: Decimal("4982.3398"),
        5: Decimal("3746.7108"),
        6: Decimal("2503.8501"),
        7: Decimal("2518.9622"),
        8: Decimal("1186.67"),
        9: Decimal("4132.4113"),
        10: Decimal("1544.0553"),
        11: Decimal("2981.121"),
        12: Decimal("1289.2675"),
        13: Decimal("2770.6942"),
        14: Decimal("1133.5218"),
        15: Decimal("1133.1845"),
        16: Decimal("4716.4833"),
        17: Decimal("3406.0789"),
        18: Decimal("2654.5862"),
        19: Decimal("3317.5269"),
        20: Decimal("4820.0637"),
        21: Decimal("3542.4266"),
        22: Decimal("3280.8039"),
        23: Decimal("4401.6766"),
        24: Decimal("4175.2924"),
        25: Decimal("2377.7552"),
        26: Decimal("4432.751"),
        27: Decimal("4777.9023"),
        28: Decimal("5126.0458"),
        29: Decimal("5226.0458"),
        30: Decimal("5326.0458"),
    }


@pytest.fixture
def create_journal_response():
    return {
        "$meta": {
            "omitted": ["processing"],
        },
        "id": "BJO-9000-4019",
        "name": "June 2025 Charges",
        "externalIds": {
            "vendor": "202506",
        },
        "status": "Draft",
        "vendor": {
            "id": "ACC-3102-8586",
            "type": "Vendor",
            "status": "Active",
            "name": "FinOps for Cloud",
            "icon": "/v1/accounts/accounts/ACC-3102-8586/icon",
        },
        "owner": {
            "id": "SEL-7032-1456",
            "externalId": "US",
            "name": "SoftwareONE Inc.",
            "icon": "/v1/accounts/sellers/SEL-7032-1456/icon",
        },
        "product": {
            "id": "PRD-2426-7318",
            "name": "FinOps for Cloud",
            "externalIds": {
                "operations": "adsasadsa",
            },
            "icon": "/v1/catalog/products/PRD-2426-7318/icon",
            "status": "Published",
        },
        "authorization": {
            "id": "AUT-5305-9928",
            "name": "asdasdsa",
            "currency": "USD",
        },
        "dueDate": "2025-07-01T00:00:00.000Z",
        "price": {
            "currency": "USD",
            "totalPP": 0.00000,
        },
        "upload": {
            "total": 0,
            "split": 0,
            "ready": 0,
            "error": 0,
        },
        "audit": {
            "created": {
                "at": "2025-06-10T17:04:53.802Z",
                "by": {
                    "id": "TKN-5645-5497",
                    "name": "Antonio Di Mariano",
                    "icon": "",
                },
            },
            "updated": {},
        },
    }


@pytest.fixture
def existing_journal_file_response():
    return {
        "$meta": {
            "pagination": {"offset": 0, "limit": 10, "total": 1},
            "omitted": ["processing", "audit"],
        },
        "data": [
            {
                "id": "BJO-9000-4019",
                "name": "June 2025 Charges",
                "externalIds": {
                    "vendor": "202506",
                },
                "status": "Draft",
                "vendor": {
                    "id": "ACC-3102-8586",
                    "type": "Vendor",
                    "status": "Active",
                    "name": "FinOps for Cloud",
                    "icon": "/v1/accounts/accounts/ACC-3102-8586/icon",
                },
                "owner": {
                    "id": "SEL-7032-1456",
                    "externalId": "US",
                    "name": "SoftwareONE Inc.",
                    "icon": "/v1/accounts/sellers/SEL-7032-1456/icon",
                },
                "product": {
                    "id": "PRD-2426-7318",
                    "name": "FinOps for Cloud",
                    "externalIds": {
                        "operations": "adsasadsa",
                    },
                    "icon": "/v1/catalog/products/PRD-2426-7318/icon",
                    "status": "Published",
                },
                "authorization": {
                    "id": "AUT-5305-9928",
                    "name": "asdasdsa",
                    "currency": "USD",
                },
                "dueDate": "2025-07-01T00:00:00.000Z",
                "price": {
                    "currency": "USD",
                    "totalPP": 0.00000,
                },
                "upload": {
                    "total": 0,
                    "split": 0,
                    "ready": 0,
                    "error": 0,
                },
            },
        ],
    }


# ---------------------------------------------------------------------------
# Shared agreement data builders
# ---------------------------------------------------------------------------

_AGREEMENT_ORDERING_PARAMS = [
    {
        "id": "PAR-7208-0459-0004",
        "externalId": "organizationName",
        "name": "Organization Name",
        "type": "SingleLineText",
        "phase": "Order",
        "displayValue": "Software One",
        "value": "Software One",
    },
    {
        "id": "PAR-7208-0459-0005",
        "externalId": "adminContact",
        "name": "Administrator",
        "type": "Contact",
        "phase": "Order",
        "displayValue": "JJ Adams jj@softwareone123.com",
        "value": {
            "firstName": "JJ",
            "lastName": "Adams",
            "email": "jj@softwareone123.com",
            "phone": None,
        },
    },
    {
        "id": "PAR-7208-0459-0006",
        "externalId": "currency",
        "name": "Currency",
        "type": "DropDown",
        "phase": "Order",
        "displayValue": "EUR",
        "value": "EUR",
    },
]

_AGREEMENT_BASE_FULFILLMENT_PARAMS = [
    {
        "id": "PAR-7208-0459-0007",
        "externalId": "dueDate",
        "name": "Due date",
        "type": "Date",
        "phase": "Fulfillment",
    },
    {
        "id": "PAR-7208-0459-0008",
        "externalId": "isNewUser",
        "name": "Is new user?",
        "type": "Checkbox",
        "phase": "Fulfillment",
    },
    {
        "id": "PAR-7208-0459-0011",
        "externalId": "billedPercentage",
        "name": "Billed percentage of monthly spend",
        "type": "SingleLineText",
        "phase": "Fulfillment",
        "displayValue": "4",
        "value": "4",
    },
]

_AGREEMENT_TRIAL_FULFILLMENT_PARAMS = [
    {
        "id": "PAR-7208-0459-0009",
        "externalId": "trialStartDate",
        "name": "Trial period start date",
        "type": "Date",
        "phase": "Fulfillment",
        "displayValue": "2025-06-01",
        "value": "2025-06-01",
    },
    {
        "id": "PAR-7208-0459-0010",
        "externalId": "trialEndDate",
        "name": "Trial period end date",
        "type": "Date",
        "phase": "Fulfillment",
        "displayValue": "2025-06-15",
        "value": "2025-06-15",
    },
]


def _build_agreement_data(include_trial: bool = True, **overrides) -> list[dict]:
    """
    Build a single-element agreement list used by billing test fixtures.

    Parameters:
        include_trial: when True the default fulfillment parameters include
            trialStartDate / trialEndDate entries (2025-06-01 → 2025-06-15).
        **overrides: keyword arguments are shallow-merged into the agreement
            dict via ``dict.update``, allowing callers to replace any top-level
            key (e.g. ``parameters``) without touching the rest of the data.
    """
    # Keep base params order: dueDate, isNewUser, [trial params,] billedPercentage
    fulfillment = (
        _AGREEMENT_BASE_FULFILLMENT_PARAMS[:2]
        + (_AGREEMENT_TRIAL_FULFILLMENT_PARAMS if include_trial else [])
        + _AGREEMENT_BASE_FULFILLMENT_PARAMS[2:]
    )

    data = [
        {
            "id": "AGR-4528-5004-9617",
            "status": "Active",
            "listing": {"id": "LST-9168-7963"},
            "authorization": {
                "id": "AUT-5305-9928",
                "name": "SoftwareOne FinOps for Cloud (USD)",
                "currency": "USD",
            },
            "vendor": {
                "id": "ACC-3805-2089",
                "type": "Vendor",
                "status": "Active",
                "name": "SoftwareOne Vendor",
                "icon": "/v1/accounts/accounts/ACC-3805-2089/icon",
            },
            "client": {
                "id": "ACC-5563-4382",
                "type": "Client",
                "status": "Active",
                "name": "Adastraflex 2.0",
                "icon": "/v1/accounts/accounts/ACC-5563-4382/icon",
            },
            "price": {"PPxY": 0.00000, "PPxM": 0.00000, "currency": "USD"},
            "template": {"id": "TPL-7208-0459-0006", "name": "Purchase"},
            "name": "SoftwareOne FinOps for Cloud for Adastraflex 2.0",
            "parameters": {
                "ordering": list(_AGREEMENT_ORDERING_PARAMS),
                "fulfillment": fulfillment,
            },
            "licensee": {"id": "LCE-1815-3571-9260", "name": "Pawels Licensee US"},
            "buyer": {"id": "BUY-6923-7488", "name": "Pawels Buyer"},
            "seller": {
                "id": "SEL-7282-9889",
                "externalId": "78ADB9DA-BC69-4CBF-BAA0-CDBC28619EF7",
                "name": "SoftwareOne, Inc.",
                "icon": "/v1/accounts/sellers/SEL-7282-9889/icon",
            },
            "product": {
                "id": "PRD-7208-0459",
                "name": "SoftwareOne FinOps for Cloud",
                "externalIds": {},
                "icon": "/v1/catalog/products/PRD-7208-0459/icon",
                "status": "Published",
            },
            "externalIds": {"client": "", "vendor": "FORG-1919-6513-6770"},
        }
    ]
    if overrides:
        data[0].update(overrides)
    return data


@pytest.fixture
def agreement_data_with_trial():
    def _factory(**overrides):
        return _build_agreement_data(include_trial=True, **overrides)

    return _factory


@pytest.fixture
def agreement_data_no_trial():
    def _factory(**overrides):
        return _build_agreement_data(include_trial=False, **overrides)

    return _factory


@pytest.fixture
def organization_data():
    return {
        "name": "SoftwareOne (Test Environment)",
        "currency": "USD",
        "billing_currency": "EUR",
        "operations_external_id": "ACC-1234-5678",
        "events": {
            "created": {
                "at": "2025-04-03T15:18:02.408803Z",
                "by": {
                    "id": "FUSR-6956-9254",
                    "type": "user",
                    "name": "FrancescoFaraone",
                },
            },
            "updated": {
                "at": "2025-04-22T13:32:00.599322Z",
                "by": {
                    "id": "FUSR-6956-9254",
                    "type": "user",
                    "name": "FrancescoFaraone",
                },
            },
        },
        "id": "FORG-4801-6958-2949",
        "linked_organization_id": "3d0fe384-b1cf-4929-ad5e-1aa544f93dd5",
        "status": "active",
    }


@pytest.fixture
def agreements():
    return {
        "$meta": {
            "pagination": {"offset": 0, "limit": 1000, "total": 1},
            "omitted": [
                "lines",
                "assets",
                "subscriptions",
                "split",
                "termsAndConditions",
                "certificates",
            ],
        },
        "data": [
            {
                "id": "AGR-4985-4034-6503",
                "status": "Active",
                "listing": {
                    "id": "LST-9168-7963",
                },
                "authorization": {
                    "id": "AUT-5305-9928",
                    "name": "SoftwareOne FinOps for Cloud (USD)",
                    "currency": "USD",
                },
                "vendor": {
                    "id": "ACC-3805-2089",
                    "type": "Vendor",
                    "status": "Active",
                    "name": "SoftwareOne Vendor",
                    "icon": "/v1/accounts/accounts/ACC-3805-2089/icon",
                },
                "client": {
                    "id": "ACC-5809-3083",
                    "type": "Client",
                    "status": "Active",
                    "name": "Area302 (Client)",
                    "icon": "/v1/accounts/accounts/ACC-5809-3083/icon",
                },
                "price": {
                    "PPxY": 0.00000,
                    "PPxM": 0.00000,
                    "currency": "USD",
                },
                "template": {
                    "id": "TPL-7208-0459-0003",
                    "name": "Default",
                },
                "name": "SoftwareOne FinOps for Cloud for Area302 (Client)",
                "parameters": {
                    "ordering": [
                        {
                            "id": "PAR-7208-0459-0004",
                            "externalId": "organizationName",
                            "name": "Organization Name",
                            "type": "SingleLineText",
                            "phase": "Order",
                            "displayValue": "PL Organization",
                            "value": "PL Organization",
                        },
                        {
                            "id": "PAR-7208-0459-0005",
                            "externalId": "adminContact",
                            "name": "Administrator",
                            "type": "Contact",
                            "phase": "Order",
                            "displayValue": "PL NNN pavel.lonkin@softwareone.com",
                            "value": {
                                "firstName": "PL",
                                "lastName": "NNN",
                                "email": "pavel.lonkin@softwareone.com",
                                "phone": None,
                            },
                        },
                        {
                            "id": "PAR-7208-0459-0006",
                            "externalId": "currency",
                            "name": "Currency",
                            "type": "DropDown",
                            "phase": "Order",
                            "displayValue": "EUR",
                            "value": "EUR",
                        },
                    ],
                    "fulfillment": [
                        {
                            "id": "PAR-7208-0459-0007",
                            "externalId": "dueDate",
                            "name": "Due Date",
                            "type": "Date",
                            "phase": "Fulfillment",
                        },
                    ],
                },
                "licensee": {
                    "id": "LCE-3603-9310-4566",
                    "name": "Adobe Licensee 302",
                },
                "buyer": {
                    "id": "BUY-0280-5606",
                    "name": "Rolls-Royce Corporation",
                    "icon": "/v1/accounts/buyers/BUY-0280-5606/icon",
                },
                "seller": {
                    "id": "SEL-7282-9889",
                    "externalId": "78ADB9DA-BC69-4CBF-BAA0-CDBC28619EF7",
                    "name": "SoftwareOne, Inc.",
                    "icon": "/v1/accounts/sellers/SEL-7282-9889/icon",
                },
                "product": {
                    "id": "PRD-7208-0459",
                    "name": "SoftwareOne FinOps for Cloud",
                    "externalIds": {},
                    "icon": "/v1/catalog/products/PRD-7208-0459/icon",
                    "status": "Published",
                },
                "externalIds": {
                    "client": "",
                    "vendor": "FORG-6649-3383-1832",
                },
            }
        ],
    }


@pytest.fixture
def currency_conversion(exchange_rates):
    return {
        "base_currency": "USD",
        "billing_currency": "EUR",
        "exchange_rate": Decimal("0.8636"),
        "exchange_rates": exchange_rates,
    }


@pytest.fixture
def exchange_rates():
    return {
        "result": "success",
        "documentation": "https://www.exchangerate-api.com/docs",
        "terms_of_use": "https://www.exchangerate-api.com/terms",
        "time_last_update_unix": 1749772801,
        "time_last_update_utc": "Fri, 13 Jun 2025 00:00:01 +0000",
        "time_next_update_unix": 1749859201,
        "time_next_update_utc": "Sat, 14 Jun 2025 00:00:01 +0000",
        "base_code": "USD",
        "conversion_rates": {
            "USD": 1,
            "AED": 3.6725,
            "AFN": 69.5472,
            "ALL": 85.1093,
            "AMD": 383.3873,
            "ANG": 1.7900,
            "AOA": 918.3743,
            "ARS": 1185.5000,
            "AUD": 1.5327,
            "AWG": 1.7900,
            "AZN": 1.6992,
            "BAM": 1.6892,
            "BBD": 2.0000,
            "BDT": 122.1719,
            "BGN": 1.6890,
            "BHD": 0.3760,
            "BIF": 2971.7492,
            "BMD": 1.0000,
            "BND": 1.2792,
            "BOB": 6.9152,
            "BRL": 5.5370,
            "BSD": 1.0000,
            "BTN": 85.5923,
            "BWP": 13.3716,
            "BYN": 3.2669,
            "BZD": 2.0000,
            "CAD": 1.3609,
            "CDF": 2886.4367,
            "CHF": 0.8117,
            "CLP": 933.6466,
            "CNY": 7.1775,
            "COP": 4186.1683,
            "CRC": 506.5810,
            "CUP": 24.0000,
            "CVE": 95.2338,
            "CZK": 21.3879,
            "DJF": 177.7210,
            "DKK": 6.4402,
            "DOP": 59.0220,
            "DZD": 130.8973,
            "EGP": 49.7557,
            "ERN": 15.0000,
            "ETB": 134.8766,
            "EUR": 0.8636,
            "FJD": 2.2443,
            "FKP": 0.7353,
            "FOK": 6.4410,
            "GBP": 0.7353,
            "GEL": 2.7292,
            "GGP": 0.7353,
            "GHS": 10.8065,
            "GIP": 0.7353,
            "GMD": 72.7261,
            "GNF": 8687.5475,
            "GTQ": 7.6750,
            "GYD": 209.2835,
            "HKD": 7.8497,
            "HNL": 26.0450,
            "HRK": 6.5074,
            "HTG": 130.9916,
            "HUF": 346.2904,
            "IDR": 16225.9113,
            "ILS": 3.5607,
            "IMP": 0.7353,
            "INR": 85.5933,
            "IQD": 1307.6716,
            "IRR": 41954.7543,
            "ISK": 124.3409,
            "JEP": 0.7353,
            "JMD": 159.2592,
            "JOD": 0.7090,
            "JPY": 143.5195,
            "KES": 129.0672,
            "KGS": 87.3928,
            "KHR": 4017.1102,
            "KID": 1.5329,
            "KMF": 424.9034,
            "KRW": 1354.9252,
            "KWD": 0.3058,
            "KYD": 0.8333,
            "KZT": 511.6331,
            "LAK": 21653.3424,
            "LBP": 89500.0000,
            "LKR": 298.6639,
            "LRD": 199.5512,
            "LSL": 17.7775,
            "LYD": 5.4592,
            "MAD": 9.0986,
            "MDL": 17.2013,
            "MGA": 4499.8917,
            "MKD": 53.8655,
            "MMK": 2095.7236,
            "MNT": 3569.2457,
            "MOP": 8.0852,
            "MRU": 39.6769,
            "MUR": 45.4594,
            "MVR": 15.4172,
            "MWK": 1738.8487,
            "MXN": 18.9026,
            "MYR": 4.2226,
            "MZN": 63.8810,
            "NAD": 17.7775,
            "NGN": 1536.0716,
            "NIO": 36.7269,
            "NOK": 9.9437,
            "NPR": 136.9476,
            "NZD": 1.6495,
            "OMR": 0.3845,
            "PAB": 1.0000,
            "PEN": 3.6211,
            "PGK": 4.1514,
            "PHP": 55.7289,
            "PKR": 282.2843,
            "PLN": 3.6835,
            "PYG": 8001.9463,
            "QAR": 3.6400,
            "RON": 4.3450,
            "RSD": 101.2894,
            "RUB": 79.8143,
            "RWF": 1436.0247,
            "SAR": 3.7500,
            "SBD": 8.5594,
            "SCR": 14.8355,
            "SDG": 510.8585,
            "SEK": 9.4431,
            "SGD": 1.2792,
            "SHP": 0.7353,
            "SLE": 22.3674,
            "SLL": 22367.3971,
            "SOS": 570.7579,
            "SRD": 37.3233,
            "SSP": 4634.0855,
            "STN": 21.1602,
            "SYP": 12892.7896,
            "SZL": 17.7775,
            "THB": 32.4006,
            "TJS": 10.0570,
            "TMT": 3.4978,
            "TND": 2.9285,
            "TOP": 2.3506,
            "TRY": 39.3856,
            "TTD": 6.7715,
            "TVD": 1.5329,
            "TWD": 29.3672,
            "TZS": 2582.2337,
            "UAH": 41.5300,
            "UGX": 3594.8408,
            "UYU": 41.2386,
            "UZS": 12703.3397,
            "VES": 101.0822,
            "VND": 26033.7896,
            "VUV": 119.0876,
            "WST": 2.7383,
            "XAF": 566.5378,
            "XCD": 2.7000,
            "XCG": 1.7900,
            "XDR": 0.7278,
            "XOF": 566.5378,
            "XPF": 103.0648,
            "YER": 243.0015,
            "ZAR": 17.7777,
            "ZMW": 24.8208,
            "ZWL": 6.9749,
        },
    }


class TestClientAuth(httpx.Auth):
    def auth_flow(self, request: httpx.Request) -> Generator[httpx.Request, httpx.Response, None]:
        request.headers["Authorization"] = "Bearer fake token"
        yield request


class FakeAPIClient(BaseAPIClient):
    @property
    def base_url(self) -> str:
        return "https://local.local/v1"

    @property
    def auth(self):
        return TestClientAuth()

    def get_pagination_meta(self, response):
        return response["meta"]["pagination"]

    def get_page_data(self, response):
        return response["data"]


@pytest.fixture
def process_result_success_payload():
    return [
        ProcessResultInfo(
            authorization_id="AUTH-1234-5678",
            journal_id="BJO-1234-5678",
            result=ProcessResult.JOURNAL_GENERATED,
            message=None,
        ),
    ]


@pytest.fixture
def process_result_with_warning():
    return [
        ProcessResultInfo(
            authorization_id="AUTH-1234-5678",
            journal_id="BJO-1234-5678",
            result=ProcessResult.JOURNAL_SKIPPED,
            message="Found the journal BJO-8604-8083 with status Review",
        ),
    ]


@pytest.fixture
def process_result_with_error():
    return [
        ProcessResultInfo(
            authorization_id="AUTH-1234-5678",
            journal_id="BJO-1234-5678",
            result=ProcessResult.ERROR,
            message="Error",
        ),
    ]


@pytest.fixture
def temp_charges_file():
    with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as f:
        yield f.name


@pytest.fixture
def _no_msteams_pacing(mocker):
    """Replace ``app.notifications.asyncio.sleep`` with an ``AsyncMock`` so
    chunked sends don't block on the inter-message pacing delay during tests.
    Opt-in: tests that observe sleep calls themselves must not pull this in.
    """
    return mocker.patch(
        "app.notifications.asyncio.sleep",
        new_callable=mocker.AsyncMock,
    )


# ---------------------------------------------------------------------------
# CLI commands
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def mock_cli_settings(mocker: MockerFixture, test_settings: Settings) -> None:
    mocker.patch("app.cli.get_settings", return_value=test_settings)


# ---------------------------------------------------------------------------
# Order events API
# ---------------------------------------------------------------------------


@pytest.fixture
def mock_owned_task(mocker: MockerFixture, mocked_extension_ctx) -> Callable[..., None]:
    """Return a helper that makes `get_task` report a given account as the task owner."""

    def _mock(account_id: str | None = None) -> None:
        from app.api_clients.mpt import MPTClient

        mocker.patch.object(
            MPTClient,
            "get_task",
            return_value={
                "parameters": {"accountId": account_id or mocked_extension_ctx.account_id}
            },
        )

    return _mock


@pytest.fixture
def event_factory() -> Callable[..., Event]:
    """Return a builder for an `status_changed` marketplace event."""

    def _event(
        *,
        object_id: str,
        object_name: str = "order",
        object_type: str = "Order",
        task_id: str = "TSK-0014-5578-6577-4688",
        event_id: str = "01ef68d7-3792-48cc-96cc-924599f6d490",
    ) -> Event:
        return Event(
            id=event_id,
            object=Object(id=object_id, name=object_name, object_type=object_type),
            details=Details(
                event_type="status_changed",
                enqueue_time=datetime(2026, 6, 10, 14, 50, 30, 609000, tzinfo=UTC),
                delivery_time=datetime(2026, 6, 10, 14, 51, 12, 681000, tzinfo=UTC),
            ),
            task=Task(id=task_id),
        )

    return _event


@pytest.fixture
def post_order_event(
    mpt_api_client: AsyncClient, ffc_jwt_token: str
) -> Callable[[Event], Awaitable[Response]]:
    """Return a helper that posts an event to the orders endpoint as the extension."""

    async def _post(event: Event) -> Response:
        return await mpt_api_client.post(
            "/events/commerce/orders",
            headers={"Authorization": f"Bearer {ffc_jwt_token}"},
            json=event.model_dump(mode="json", by_alias=True),
        )

    return _post


@pytest.fixture
def post_order_validation(
    mpt_api_client: AsyncClient, ffc_jwt_token: str
) -> Callable[[dict[str, Any]], Awaitable[Response]]:
    """Return a helper that posts a draft order to the order validation endpoint."""

    async def _post(order: dict[str, Any]) -> Response:
        return await mpt_api_client.post(
            "/events/commerce/orders/validate",
            headers={"Authorization": f"Bearer {ffc_jwt_token}"},
            json=order,
        )

    return _post


@pytest.fixture
def draft_termination_order_factory(
    order_factory: OrderFactory,
    termination_parameters_factory: Callable[..., list[dict]],
) -> Callable[..., dict[str, Any]]:
    """Build a draft Termination order carrying the termination feedback parameters."""

    def _order(reason: str | None = None, comments: str | None = None) -> dict[str, Any]:
        return order_factory(
            order_type=ORDER_TYPE_TERMINATE,
            status="Draft",
            product_id="PRD-4141-4379",
            product_name="SoftwareOne FinOps for Cloud",
            ordering_parameters=termination_parameters_factory(reason=reason, comments=comments),
        )

    return _order


@pytest.fixture
async def post_subscription_event(
    mpt_api_client: AsyncClient,
    system_jwt_token_factory: Callable[[System], str],
    system_factory: ModelFactory[System],
    subscription_account: Account,
) -> Callable[[Event], Awaitable[Response]]:
    """Return a helper that posts an event to the subscriptions endpoint as the affiliate."""
    subscription_system = await system_factory(
        external_id="TKN-3333-3333",
        owner=subscription_account,
    )
    token = system_jwt_token_factory(subscription_system)

    async def _post(event: Event) -> Response:
        return await mpt_api_client.post(
            "/events/commerce/subscriptions",
            headers={"Authorization": f"Bearer {token}"},
            json=event.model_dump(mode="json", by_alias=True),
        )

    return _post


# ---------------------------------------------------------------------------
# Fulfilment order processors
# ---------------------------------------------------------------------------

OrderProcessorBuilder = Callable[[dict[str, Any]], Awaitable[OrderProcessor]]


@pytest.fixture
def order_event_handler(
    test_settings: Settings,
    db_session: AsyncSession,
    mpt_client: MPTClient,
) -> OrderEventHandler:
    """Return a `OrderEventHandler` whose client yields the given order."""

    return OrderEventHandler(
        ffc_api_client=FFCAPIClient(test_settings),
        installation_client=mpt_client,
        ext_client=mpt_client,
        optscale_auth_client=OptscaleAuthClient(test_settings),
        optscale_client=OptscaleClient(test_settings),
        db_session=db_session,
        organization_repo=OrganizationHandler(db_session),
        entitlement_repo=EntitlementHandler(db_session),
        termination_feedback_repo=TerminationFeedbackHandler(db_session),
        client_account_repo=ClientAccountHandler(db_session),
        settings=test_settings,
    )


@pytest.fixture
def organization_provisioning_mocker(
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    purchase_order: dict[str, Any],
) -> Callable[..., None]:
    """
    Register the marketplace and OptScale responses `get_or_create_organization` needs
    for `purchase_order`; with `provision=False` the OptScale organization is not created.
    `vendor_id` is the organization the agreement is already linked to: without one, the
    agreement is linked, as many times as it is read.
    """

    def _mock(provision: bool = True, vendor_id: str | None = None) -> None:
        agreement_id = purchase_order["agreement"]["id"]
        agreement: dict[str, Any] = {
            "id": agreement_id,
            "authorization": {"id": "AUT-3727-1184", "currency": "USD"},
        }
        if vendor_id is not None:
            agreement["externalIds"] = {"vendor": vendor_id}
        httpx_mock.add_response(
            method="GET",
            url=f"{test_settings.mpt_api_base_url}/commerce/orders/{purchase_order['id']}",
            match_params={"select": "subscriptions.lines"},
            json=purchase_order,
        )
        httpx_mock.add_response(
            method="GET",
            url=f"{test_settings.mpt_api_base_url}/commerce/agreements/{agreement_id}",
            match_params={"select": "authorization,externalIds"},
            json=agreement,
            is_reusable=True,
        )
        if provision:
            httpx_mock.add_response(
                method="POST",
                url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations",
                json={"id": "OPT-ORG-0001"},
                status_code=201,
            )
        if vendor_id is None:
            httpx_mock.add_response(
                method="PUT",
                url=f"{test_settings.mpt_api_base_url}/commerce/agreements/{agreement_id}",
                json={"id": agreement_id},
                is_reusable=True,
            )

    return _mock


@pytest.fixture
def purchase_order_mocker(
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    purchase_order: dict[str, Any],
    product_templates: list[dict[str, Any]],
) -> OrderMocker:
    """
    Register the Marketplace and FinOps for Cloud responses of one processing of
    `purchase_order`, up to its completion.

    * `new_user`: the admin contact has no FinOps for Cloud user yet (`employee-id` is
      created, and sent a password reset); else it is the existing `employee-id`.
    * `provision`: the FinOps for Cloud organization `OPT-ORG-0001` is created; else the
      organization is already linked to it.
    * `agreement_update_status`: the status of the agreement update. On an error, the
      processing stops there and nothing after it is registered.
    * `reset_password_status`: the status of the password reset of a new user.
    """

    def _mock(
        *,
        new_user: bool = True,
        provision: bool = True,
        agreement_update_status: int = 200,
        reset_password_status: int = 200,
    ) -> None:
        mpt_url = test_settings.mpt_api_base_url
        order_id = purchase_order["id"]
        agreement_id = purchase_order["agreement"]["id"]
        processing_order = copy.deepcopy(purchase_order)
        processing_order["template"]["id"] = "TPL-0001"
        provisioned_order = set_is_new_user(processing_order, is_new=new_user)

        httpx_mock.add_response(
            method="GET",
            url=f"{mpt_url}/commerce/orders/{order_id}",
            match_params={"select": "subscriptions.lines"},
            json=purchase_order,
        )
        httpx_mock.add_response(
            method="GET",
            url=(
                f"{mpt_url}/catalog/products/{test_settings.mpt_product_id}/templates"
                f"?limit={test_settings.mpt_api_rows_per_page}&offset=0"
            ),
            json={
                "data": product_templates,
                "$meta": {"pagination": {"total": len(product_templates)}},
            },
        )
        httpx_mock.add_response(
            method="PUT",
            url=f"{mpt_url}/commerce/orders/{order_id}",
            match_json={"template": {"id": "TPL-0001"}},
            json=processing_order,
        )
        httpx_mock.add_response(
            method="PUT",
            url=f"{mpt_url}/commerce/orders/{order_id}",
            match_json={"parameters": provisioned_order["parameters"]},
            json=provisioned_order,
        )
        if new_user:
            httpx_mock.add_response(
                method="GET",
                url=f"{test_settings.optscale_auth_api_base_url}/user_existence",
                match_params={"email": "pl@example.com", "user_info": "true"},
                json={"exists": False},
            )
            httpx_mock.add_response(
                method="POST",
                url=f"{test_settings.optscale_ffc_api_base_url}/admin/users",
                json={"id": "employee-id", "email": "pl@example.com"},
            )
        else:
            httpx_mock.add_response(
                method="GET",
                url=f"{test_settings.optscale_auth_api_base_url}/user_existence",
                match_params={"email": "pl@example.com", "user_info": "true"},
                json={"exists": True, "user_info": {"id": "employee-id"}},
            )
        httpx_mock.add_response(
            method="GET",
            url=f"{mpt_url}/commerce/agreements/{agreement_id}",
            match_params={"select": "authorization,externalIds"},
            json={"id": agreement_id, "authorization": {"id": "AUT-3727-1184", "currency": "USD"}},
        )
        if provision:
            httpx_mock.add_response(
                method="POST",
                url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations",
                match_json={"name": "ACME Inc", "user_id": "employee-id", "currency": "USD"},
                json={"id": "OPT-ORG-0001"},
                status_code=201,
            )
        httpx_mock.add_response(
            method="PUT",
            url=f"{mpt_url}/commerce/agreements/{agreement_id}",
            json={"id": agreement_id},
            status_code=agreement_update_status,
        )
        if agreement_update_status >= 400:
            return
        httpx_mock.add_response(
            method="POST",
            url=f"{mpt_url}/commerce/orders/{order_id}/complete",
            match_json={
                "template": {"id": "TPL-0005" if new_user else "TPL-0006"},
                "parameters": {"fulfillment": [{"externalId": "dueDate", "value": None}]},
            },
            json=provisioned_order,
        )
        if new_user:
            httpx_mock.add_response(
                method="POST",
                url=f"{test_settings.optscale_rest_api_base_url}/restore_password",
                match_json={"email": "pl@example.com"},
                json={"email": "pl@example.com"},
                status_code=reset_password_status,
            )

    return _mock


@pytest.fixture
def termination_order_mocker(
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    terminate_order: dict[str, Any],
) -> OrderMocker:
    """
    Register the Marketplace and FinOps for Cloud responses of one processing of
    `terminate_order` for `organization`, the one its agreement is linked to.

    * `disabled`: the FinOps for Cloud organization is already suspended; else it is
      suspended.
    * `complete_status`: the status of the order completion in Marketplace.
    """

    def _mock(
        organization: Organization, *, disabled: bool = False, complete_status: int = 200
    ) -> None:
        mpt_url = test_settings.mpt_api_base_url
        order_id = terminate_order["id"]
        optscale_organization_url = (
            f"{test_settings.optscale_rest_api_base_url}"
            f"/organizations/{organization.linked_organization_id}"
        )
        httpx_mock.add_response(
            method="GET",
            url=f"{mpt_url}/commerce/orders/{order_id}",
            match_params={"select": "subscriptions.lines"},
            json=terminate_order,
        )
        httpx_mock.add_response(
            method="GET",
            url=f"{mpt_url}/commerce/agreements/{terminate_order['agreement']['id']}",
            json={"externalIds": {"client": "", "vendor": organization.id}},
        )
        httpx_mock.add_response(
            method="GET",
            url=optscale_organization_url,
            json={"id": organization.linked_organization_id, "disabled": disabled},
        )
        httpx_mock.add_response(
            method="GET",
            url=(
                f"{mpt_url}/catalog/products/{test_settings.mpt_product_id}/templates"
                f"?limit={test_settings.mpt_api_rows_per_page}&offset=0"
            ),
            json={
                "data": [
                    {
                        "id": "TPL-1234-5678-0001",
                        "type": COMPLETED_TEMPLATE_TYPE,
                        "name": TERMINATE_TEMPLATE_NAME,
                        "default": True,
                    }
                ],
                "$meta": {"pagination": {"total": 1}},
            },
        )
        if not disabled:
            httpx_mock.add_response(
                method="PATCH",
                url=optscale_organization_url,
                match_json={"disabled": True},
                json={"disabled": True},
            )
        httpx_mock.add_response(
            method="POST",
            url=f"{mpt_url}/commerce/orders/{order_id}/complete",
            match_json={
                "template": {"id": "TPL-1234-5678-0001"},
                "parameters": {"fulfillment": [{"externalId": "dueDate", "value": None}]},
            },
            json=terminate_order,
            status_code=complete_status,
        )

    return _mock


@pytest.fixture
async def organization_to_terminate(
    terminate_order: dict[str, Any],
    termination_parameters_factory: Callable[..., list[dict]],
    organization_factory: ModelFactory[Organization],
    entitlement_factory: ModelFactory[Entitlement],
) -> Organization:
    """The organization `terminate_order` terminates, with two active entitlements; the
    order carries a termination reason."""
    terminate_order["parameters"]["ordering"] = termination_parameters_factory(
        reason="cost_or_pricing"
    )
    organization = await organization_factory(
        name="ACME Inc",
        operations_external_id=terminate_order["agreement"]["id"],
        linked_organization_id="OPT-ORG-0001",
    )
    for _ in range(2):
        await entitlement_factory(status=EntitlementStatus.ACTIVE, redeemed_by=organization)
    return organization


@pytest.fixture
def product_templates() -> list[dict[str, Any]]:
    """The templates the marketplace returns for the purchase product."""
    return [
        {
            "id": "TPL-0001",
            "type": PROCESSING_TEMPLATE_TYPE,
            "name": PURCHASE_TEMPLATE_NAME,
            "default": False,
        },
        {"id": "TPL-0002", "type": PROCESSING_TEMPLATE_TYPE, "name": "Standard", "default": True},
        {"id": "TPL-0003", "type": QUERYING_TEMPLATE_TYPE, "name": None, "default": True},
        {"id": "TPL-0004", "type": COMPLETED_TEMPLATE_TYPE, "name": None, "default": False},
        {
            "id": "TPL-0005",
            "type": COMPLETED_TEMPLATE_TYPE,
            "name": PURCHASE_TEMPLATE_NAME,
            "default": False,
        },
        {
            "id": "TPL-0006",
            "type": COMPLETED_TEMPLATE_TYPE,
            "name": PURCHASE_EXISTING_TEMPLATE_NAME,
            "default": False,
        },
    ]


@pytest.fixture(autouse=True)
def mock_affiliate_products(mocker: MockerFixture) -> None:
    """`bootstrap` reads the affiliate products from the database, we don't want this."""
    mocker.patch("app.bootstrap.get_affiliate_products", return_value=["PRD-1111-1111"])


# ---------------------------------------------------------------------------
# Subscription event processing
# ---------------------------------------------------------------------------


@pytest.fixture
def mpt_subscription_factory() -> MPTSubscriptionFactory:
    """Return a builder for the subscription payload the marketplace returns."""

    def _subscription(
        subscription_id: str = "SUB-1234-5678",
        status: str = ACTIVE_SUBSCRIPTION_STATUS,
        product_id: str = "PRD-1111-1111",
        datasource_id: str | None = "ds0001234",
        name: str = "Subscription for FinOps for Cloud",
    ) -> dict[str, Any]:
        return {
            "id": subscription_id,
            "name": name,
            "status": status,
            "product": {"id": product_id},
            "externalIds": {"vendor": datasource_id} if datasource_id else {},
        }

    return _subscription


@pytest.fixture
def mock_live_subscription_lookup(
    httpx_mock: HTTPXMock, test_settings: Settings
) -> SubscriptionMocker:
    """Make the marketplace answer the live-subscription lookup for a datasource."""

    def _mock(
        subscriptions: list[dict[str, Any]],
        datasource_id: str = "ds0001234",
        products: str = "PRD-1111-1111,PRD-2222-2222",
    ) -> None:
        query = (
            f"and(eq(externalIds.vendor,{datasource_id}),out(status,(Terminated,Expired)),"
            f"in(product.id,({products})))"
        )
        httpx_mock.add_response(
            method="GET",
            url=(
                f"{test_settings.mpt_api_base_url}/commerce/subscriptions?{query}"
                "&select=id,name,status,externalIds&limit=1&offset=0"
            ),
            json={
                "data": subscriptions,
                "$meta": {"pagination": {"total": len(subscriptions), "limit": 1, "offset": 0}},
            },
        )

    return _mock


@pytest.fixture
async def subscription_account(account_factory: ModelFactory[Account]) -> Account:
    """An affiliate account entitled to the product the subscription fixtures use."""
    return await account_factory(
        name="Microsoft",
        type=AccountType.AFFILIATE,
        external_id="ACC-3333-3333",
        products="PRD-1111-1111,PRD-2222-2222",
    )


@pytest.fixture
def subscription_event_handler(
    db_session: AsyncSession,
    mpt_client: MPTClient,
    subscription_account: Account,
) -> SubscriptionEventHandler:
    """Return a `SubscriptionEventHandler` bound to the test session and an affiliate account."""
    return SubscriptionEventHandler(
        installation_client=mpt_client,
        ext_client=mpt_client,
        entitlement_repo=EntitlementHandler(db_session),
        account=subscription_account,
    )


# ---------------------------------------------------------------------------
# Client account event processing
# ---------------------------------------------------------------------------


@pytest.fixture
def mpt_account_factory() -> MPTAccountFactory:
    """Return a builder for the account payload the marketplace returns."""

    def _account(
        account_id: str = "ACC-4444-4444",
        name: str = "Contoso",
        icon: str | None = "/v1/accounts/accounts/ACC-4444-4444/icon",
        account_type: str = "Client",
    ) -> dict[str, Any]:
        return {"id": account_id, "name": name, "icon": icon, "type": account_type}

    return _account


@pytest.fixture
def mock_get_account(httpx_mock: HTTPXMock, test_settings: Settings) -> MPTAccountMocker:
    """Make the marketplace answer `get_account` with the given payload."""

    def _mock(account: dict[str, Any]) -> None:
        httpx_mock.add_response(
            method="GET",
            url=f"{test_settings.mpt_api_base_url}/accounts/accounts/{account['id']}",
            json=account,
        )

    return _mock


@pytest.fixture
def client_account_event_handler(
    db_session: AsyncSession,
    mpt_client: MPTClient,
) -> ClientAccountEventHandler:
    """Return a `ClientAccountEventHandler` bound to the test session."""
    return ClientAccountEventHandler(
        installation_client=mpt_client,
        ext_client=mpt_client,
        client_account_repo=ClientAccountHandler(db_session),
    )


@pytest.fixture
def post_client_account_event(
    mpt_api_client: AsyncClient, ffc_jwt_token: str
) -> Callable[[Event], Awaitable[Response]]:
    """Return a helper that posts an event to the client accounts endpoint as the extension."""

    async def _post(event: Event) -> Response:
        return await mpt_api_client.post(
            "/events/accounts/clients",
            headers={"Authorization": f"Bearer {ffc_jwt_token}"},
            json=event.model_dump(mode="json", by_alias=True),
        )

    return _post


# ---------------------------------------------------------------------------
# create-client-accounts-for-existing-organizations command
# ---------------------------------------------------------------------------


@pytest.fixture
def mock_installation_client(
    mocker: MockerFixture, mpt_client: MPTClient, mocked_extension_ctx: ExtensionContext
) -> MPTClient:
    """Make the backfill command resolve its installation client without an identity file."""
    mocker.patch.object(ExtensionContext, "from_identity_file", return_value=mocked_extension_ctx)
    mocker.patch(
        "app.commands.sync_orgs_client_account.get_installation_client",
        return_value=mpt_client,
    )
    return mpt_client


# ---------------------------------------------------------------------------
# sync-users command
# ---------------------------------------------------------------------------


@pytest.fixture
def mock_sync_users_installation_client(mocker: MockerFixture, mpt_client: MPTClient) -> MockType:
    """Make the sync-users command resolve its installation client to the test `MPTClient`."""
    return mocker.patch(
        "app.commands.sync_users.get_installation_client",
        return_value=mpt_client,
    )


@pytest.fixture
async def operations_account(account_factory: ModelFactory[Account]) -> Account:
    """The Operations account whose installation is used to sync users."""
    return await account_factory(type=AccountType.OPERATIONS, external_id="ACC-0000-OPS")


@pytest.fixture
async def add_admin_organization(organization_factory: ModelFactory[Organization]) -> Organization:
    """The organization that `add_admin_mocker` adds Peter Parker to as admin."""
    return await organization_factory(
        name="ACME CO", currency="EUR", linked_organization_id="1bf8f888-d88b-8d88-8e8f-88fefa8f888"
    )


@pytest.fixture
def add_admin_mocker(httpx_mock: HTTPXMock, test_settings: Settings) -> AddAdminMocker:
    """
    Mock, in order, the FinOps for Cloud calls that adding Peter Parker as admin of an
    organization makes. Each call answers the given status, and the calls after a failed
    one are not mocked. Returns the FinOps for Cloud id of the user.
    """
    user_id = "1bf6f063-d90b-4d45-8e7f-62fefa9f5471"

    def _mock(
        organization: Organization,
        *,
        email: str = "peter.parker@spiderman.com",
        user_exists: bool = True,
        create_user_status: int = 201,
        employee_status: int = 201,
        admin_role_status: int = 201,
        reset_password_status: int = 201,
    ) -> str:
        user = {"id": user_id, "email": email, "display_name": "Peter Parker"}
        httpx_mock.add_response(
            method="GET",
            url=f"{test_settings.optscale_auth_api_base_url}/user_existence",
            match_params={"email": email, "user_info": "true"},
            match_headers={"Secret": test_settings.optscale_cluster_secret},
            json={"exists": True, "user_info": user} if user_exists else {"exists": False},
        )
        if not user_exists:
            if create_user_status >= 400:
                httpx_mock.add_response(
                    method="POST",
                    url=f"{test_settings.optscale_ffc_api_base_url}/admin/users",
                    status_code=create_user_status,
                    text="Error",
                )
                return user_id
            httpx_mock.add_response(
                method="POST",
                url=f"{test_settings.optscale_ffc_api_base_url}/admin/users",
                status_code=create_user_status,
                json=user,
            )
        httpx_mock.add_response(
            method="POST",
            url=(
                f"{test_settings.optscale_rest_api_base_url}/organizations/"
                f"{organization.linked_organization_id}/employees"
            ),
            match_json={"name": "Peter Parker", "auth_user_id": user_id},
            status_code=employee_status,
            text="Error" if employee_status >= 400 else "",
        )
        # 409: the user is already an employee of the organization, which is tolerated.
        if employee_status >= 400 and employee_status != 409:
            return user_id
        httpx_mock.add_response(
            method="POST",
            url=f"{test_settings.optscale_auth_api_base_url}/users/{user_id}/assignment_register",
            status_code=admin_role_status,
            text="Error" if admin_role_status >= 400 else "",
        )
        if admin_role_status >= 400 or user_exists:
            return user_id
        httpx_mock.add_response(
            method="POST",
            url=f"{test_settings.optscale_rest_api_base_url}/restore_password",
            match_json={"email": email},
            status_code=reset_password_status,
            text="Error" if reset_password_status >= 400 else "",
        )
        return user_id

    return _mock
