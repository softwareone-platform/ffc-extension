import logging
import re
from typing import Any

import httpx
import pytest
from pytest_httpx import HTTPXMock
from pytest_mock import MockerFixture
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api_clients.mpt import MPTClient
from app.conf import Settings
from app.db.constants import APP_ACTOR_ID
from app.db.handlers import EntitlementHandler
from app.db.models import Account, CloudProvider, Entitlement
from app.enums import AccountType, EntitlementStatus
from app.events.exceptions import HandlerHTTPError
from app.events.processing import ProcessingStatus
from app.events.subscriptions.exceptions import SubscriptionNotFoundError
from app.events.subscriptions.processing import SubscriptionEventHandler, SubscriptionProcessor
from app.schemas.core import ExtensionContext
from app.services.constants import (
    ACTIVE_SUBSCRIPTION_STATUS,
    EXPIRED_SUBSCRIPTION_STATUS,
    TERMINATED_SUBSCRIPTION_STATUS,
)
from tests.types import (
    ActivityLogFetcher,
    ModelFactory,
    MPTSubscriptionFactory,
    SubscriptionMocker,
)

SUBSCRIPTION_ID = "SUB-1234-5678"
DATASOURCE_ID = "ds0001234"
TASK_ID = "TSK-0014-5578-6577-4688"
REPLACEMENT_ID = "SUB-8765-4321"


@pytest.fixture
def mock_get_subscription(httpx_mock: HTTPXMock, test_settings: Settings) -> SubscriptionMocker:
    """Make the marketplace answer `get_subscription` with the given payload."""

    def _mock(subscription: dict[str, Any], subscription_id: str = SUBSCRIPTION_ID) -> None:
        httpx_mock.add_response(
            method="GET",
            url=f"{test_settings.mpt_api_base_url}/commerce/subscriptions/{subscription_id}",
            json=subscription,
        )

    return _mock


async def get_entitlements(db_session: AsyncSession, owner: Account) -> list[Entitlement]:
    """Every entitlement the account owns, oldest first."""
    result = await db_session.execute(
        select(Entitlement).where(Entitlement.owner == owner).order_by(Entitlement.created_at.asc())
    )
    return list(result.scalars().all())


# -- get_processor --


async def test_get_processor_for_subscription_event(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
) -> None:
    """`get_processor` fetches the subscription and hands it to the processor."""
    subscription = mpt_subscription_factory()
    mock_get_subscription(subscription)

    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    assert isinstance(processor, SubscriptionProcessor)
    assert processor.subscription == subscription
    assert processor.account is subscription_account
    assert processor.object_id == SUBSCRIPTION_ID
    assert processor.entitlement_repo.session is db_session


async def test_get_processor_raises_when_the_marketplace_returns_no_subscription(
    subscription_event_handler: SubscriptionEventHandler,
    mock_get_subscription: SubscriptionMocker,
) -> None:
    """An empty payload is an error that still closes the task."""
    mock_get_subscription({})

    with pytest.raises(SubscriptionNotFoundError) as exc_info:
        await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = exc_info.value.to_result()
    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Error"
    assert result.message == f"No subscription found for {SUBSCRIPTION_ID}."


async def test_get_processor_propagates_a_marketplace_failure(
    subscription_event_handler: SubscriptionEventHandler,
    httpx_mock: HTTPXMock,
    test_settings: Settings,
) -> None:
    """A marketplace error is not a domain error: the platform retries the event."""
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.mpt_api_base_url}/commerce/subscriptions/{SUBSCRIPTION_ID}",
        status_code=httpx.codes.NOT_FOUND,
        json={"errors": {"id": "Subscription not found"}},
    )

    with pytest.raises(HandlerHTTPError) as exc_info:
        await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = exc_info.value.to_result()
    assert result.status is ProcessingStatus.RESCHEDULE
    assert result.severity == "Error"


# -- claim_task --


async def test_claim_task_starts_the_task_without_an_ownership_check(
    subscription_event_handler: SubscriptionEventHandler,
    httpx_mock: HTTPXMock,
    test_settings: Settings,
    mocked_extension_ctx: ExtensionContext,
) -> None:
    """Subscription events carry no fulfilment ownership: the task is simply started."""
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.mpt_api_base_url}/system/tasks/{TASK_ID}/execute",
        json={"id": TASK_ID, "parameters": {"accountId": "ACC-9999-9999"}},
    )
    httpx_mock.add_response(
        method="PUT",
        url=f"{test_settings.mpt_api_base_url}/system/tasks/{TASK_ID}",
        json={"id": TASK_ID},
    )

    await subscription_event_handler.claim_task(mocked_extension_ctx, TASK_ID, SUBSCRIPTION_ID)
    assert [request.method for request in httpx_mock.get_requests()] == ["POST", "PUT"]


# -- validate --


async def test_process_completes_for_a_non_affiliate_account(
    mpt_client: MPTClient,
    mpt_subscription_factory: MPTSubscriptionFactory,
    account_factory: ModelFactory[Account],
    db_session: AsyncSession,
) -> None:
    """An operations account owns no entitlements: log an info and close the task."""
    account = await account_factory(
        type=AccountType.OPERATIONS,
        external_id="ACC-5555-5555",
        products="PRD-1111-1111",
    )
    processor = SubscriptionProcessor(
        installation_client=mpt_client,
        entitlement_repo=EntitlementHandler(db_session),
        account=account,
        subscription=mpt_subscription_factory(),
    )

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Info"
    assert result.message == f"The account {account.id} is not an affiliate account."
    assert await get_entitlements(db_session, account) == []


async def test_process_completes_fails_for_not_supported_product(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
) -> None:
    """A subscription for another vendor's product is logged as an error and closed."""
    mock_get_subscription(mpt_subscription_factory(product_id="PRD-9999-9999"))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Error"
    assert result.message == (
        f"The product PRD-9999-9999 is not enabled for the account {subscription_account.id}."
    )
    assert await get_entitlements(db_session, subscription_account) == []


async def test_validate_accepts_a_product_id_in_any_case(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
) -> None:
    """The product membership check is case-insensitive."""
    mock_get_subscription(mpt_subscription_factory(product_id="prd-1111-1111"))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    assert await processor.validate() is None


# -- active subscription --


async def test_active_subscription_creates_an_entitlement_when_none_exists(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A new entitlement is issued and bound to the subscription's datasource."""
    subscription = mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS)
    mock_get_subscription(subscription)
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    with caplog.at_level(logging.INFO):
        result = await processor.process()

    entitlements = await get_entitlements(db_session, subscription_account)
    assert len(entitlements) == 1
    created = entitlements[0]
    assert created.name == subscription["name"]
    assert created.affiliate_external_id == SUBSCRIPTION_ID
    assert created.datasource_id == DATASOURCE_ID
    assert created.status is EntitlementStatus.NEW
    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Info"
    assert result.message == f"The entitlement {created.id} was created."
    assert f"{SUBSCRIPTION_ID}: The entitlement {created.id} was created." in caplog.text


@pytest.mark.parametrize("status", [EntitlementStatus.NEW, EntitlementStatus.ACTIVE])
async def test_active_subscription_does_nothing_when_a_live_entitlement_exists(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    status: EntitlementStatus,
) -> None:
    """A new or active entitlement already covers the subscription."""
    existing = await entitlement_factory(
        owner=subscription_account, datasource_id=DATASOURCE_ID, status=status
    )
    mock_get_subscription(mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.message == f"The entitlement {existing.id} already exists."
    entitlements = await get_entitlements(db_session, subscription_account)
    assert [entitlement.id for entitlement in entitlements] == [existing.id]
    await db_session.refresh(existing)
    assert existing.status is status


@pytest.mark.parametrize("status", [EntitlementStatus.TERMINATED, EntitlementStatus.DELETED])
async def test_active_subscription_create_an_entitlement_if_no_live_exists(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    status: EntitlementStatus,
) -> None:
    """A terminated or deleted entitlement no longer covers the subscription: issue a new one."""
    stale = await entitlement_factory(
        owner=subscription_account, datasource_id=DATASOURCE_ID, status=status
    )
    mock_get_subscription(mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    entitlements = await get_entitlements(db_session, subscription_account)
    assert len(entitlements) == 2
    issued = next(item for item in entitlements if item.id != stale.id)
    assert issued.status is EntitlementStatus.NEW
    assert issued.datasource_id == DATASOURCE_ID
    assert result.message == f"The entitlement {issued.id} was created."


# -- inactive subscription --


@pytest.mark.parametrize(
    "subscription_status",
    [TERMINATED_SUBSCRIPTION_STATUS, EXPIRED_SUBSCRIPTION_STATUS],
)
async def test_inactive_subscription_does_nothing_when_no_entitlement_is_bound(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    subscription_status: str,
) -> None:
    """Nothing was ever issued for this datasource, so there is nothing to terminate."""
    mock_get_subscription(mpt_subscription_factory(status=subscription_status))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.message == f"No entitlement is bound to the subscription {SUBSCRIPTION_ID}."
    assert await get_entitlements(db_session, subscription_account) == []


@pytest.mark.parametrize(
    "subscription_status",
    [TERMINATED_SUBSCRIPTION_STATUS, EXPIRED_SUBSCRIPTION_STATUS],
)
async def test_inactive_subscription_deletes_not_redeemed_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    subscription_status: str,
) -> None:
    """A NEW entitlement was never redeemed, so it is dropped rather than terminated."""
    unredeemed = await entitlement_factory(
        owner=subscription_account, datasource_id=DATASOURCE_ID, status=EntitlementStatus.NEW
    )
    mock_get_subscription(mpt_subscription_factory(status=subscription_status))
    mock_live_subscription_lookup([])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    await db_session.refresh(unredeemed)
    assert unredeemed.status is EntitlementStatus.DELETED
    assert unredeemed.deleted_at is not None
    assert unredeemed.terminated_at is None
    assert result.status is ProcessingStatus.COMPLETE
    assert result.message == f"The entitlement {unredeemed.id} was deleted."


@pytest.mark.parametrize(
    "subscription_status",
    [TERMINATED_SUBSCRIPTION_STATUS, EXPIRED_SUBSCRIPTION_STATUS],
)
async def test_inactive_subscription_terminates_an_active_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    subscription_status: str,
) -> None:
    """An ACTIVE entitlement is in use, so it is terminated."""
    redeemed = await entitlement_factory(
        owner=subscription_account, datasource_id=DATASOURCE_ID, status=EntitlementStatus.ACTIVE
    )
    mock_get_subscription(mpt_subscription_factory(status=subscription_status))
    mock_live_subscription_lookup([])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    await db_session.refresh(redeemed)
    assert redeemed.status is EntitlementStatus.TERMINATED
    assert redeemed.terminated_at is not None
    assert result.status is ProcessingStatus.COMPLETE
    assert result.message == f"The entitlement {redeemed.id} was terminated."


@pytest.mark.parametrize(
    "subscription_status",
    [TERMINATED_SUBSCRIPTION_STATUS, EXPIRED_SUBSCRIPTION_STATUS],
)
@pytest.mark.parametrize("entitlement_status", [EntitlementStatus.NEW, EntitlementStatus.ACTIVE])
async def test_inactive_subscription_moves_the_entitlement_to_the_live_replacement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    subscription_status: str,
    entitlement_status: EntitlementStatus,
) -> None:
    """A live subscription for the same datasource keeps the entitlement and takes it over."""
    entitlement = await entitlement_factory(
        owner=subscription_account,
        datasource_id=DATASOURCE_ID,
        affiliate_external_id=SUBSCRIPTION_ID,
        status=entitlement_status,
    )
    mock_get_subscription(mpt_subscription_factory(status=subscription_status))
    mock_live_subscription_lookup([mpt_subscription_factory(subscription_id=REPLACEMENT_ID)])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    await db_session.refresh(entitlement)
    assert entitlement.status is entitlement_status
    assert entitlement.affiliate_external_id == REPLACEMENT_ID
    assert entitlement.terminated_at is None
    assert entitlement.deleted_at is None
    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Info"
    assert result.message == (
        f"The entitlement {entitlement.id} was moved to the subscription {REPLACEMENT_ID}."
    )


@pytest.mark.parametrize("status", [EntitlementStatus.TERMINATED, EntitlementStatus.DELETED])
async def test_terminated_subscription_does_nothing_when_with_stale_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    status: EntitlementStatus,
) -> None:
    """A row that is no longer live does not cover the subscription and is left alone."""
    existing = await entitlement_factory(
        owner=subscription_account, datasource_id=DATASOURCE_ID, status=status
    )
    mock_get_subscription(mpt_subscription_factory(status=TERMINATED_SUBSCRIPTION_STATUS))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    await db_session.refresh(existing)
    assert existing.status is status
    assert existing.terminated_at is None
    assert result.status is ProcessingStatus.COMPLETE
    assert result.message == f"No entitlement is bound to the subscription {SUBSCRIPTION_ID}."


# -- everything else --


async def test_unhandled_subscription_status_completes_with_a_warning(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
) -> None:
    """A status the flow does not cover closes the task instead of leaving it open."""
    mock_get_subscription(mpt_subscription_factory(status="Draft"))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Warning"
    assert result.message == "The subscription status Draft is not handled."
    assert await get_entitlements(db_session, subscription_account) == []


async def test_process_reschedules_on_an_unexpected_failure(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mocker: MockerFixture,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """An unexpected error retries the event and reports the traceback."""
    mock_get_subscription(mpt_subscription_factory())
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)
    mocker.patch.object(processor, "get_entitlement", side_effect=RuntimeError("boom"))

    with caplog.at_level(logging.ERROR):
        result = await processor.process()

    assert result.status is ProcessingStatus.RESCHEDULE
    assert result.severity == "Warning"
    assert result.message is not None
    assert f"processing the subscription {SUBSCRIPTION_ID}" in result.message
    assert "RuntimeError: boom" in result.message
    assert f"{SUBSCRIPTION_ID}: subscription processing failed." in caplog.text


# -- get_entitlement --


@pytest.mark.parametrize(
    "entitlement_status", [EntitlementStatus.TERMINATED, EntitlementStatus.DELETED]
)
async def test_get_entitlement_ignores_entitlements_that_are_not_live(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    entitlement_status: EntitlementStatus,
) -> None:
    """Terminated and deleted rows stay in the table but no longer cover the subscription."""
    await entitlement_factory(
        owner=subscription_account, datasource_id=DATASOURCE_ID, status=entitlement_status
    )
    mock_get_subscription(mpt_subscription_factory())
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    assert await processor.get_entitlement() is None


async def test_get_entitlement_ignores_another_account_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    account_factory: ModelFactory[Account],
) -> None:
    """Entitlements are scoped to their owner, even when the datasource id is shared."""
    other_owner = await account_factory(type=AccountType.AFFILIATE, external_id="ACC-4444-4444")
    await entitlement_factory(
        owner=other_owner, datasource_id=DATASOURCE_ID, status=EntitlementStatus.ACTIVE
    )
    mock_get_subscription(mpt_subscription_factory())
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    assert await processor.get_entitlement() is None


# -- datasource id format --
PROVIDER_CASES = [
    pytest.param("aws_cloud_provider_factory", "123456789012", "spiderman", id="aws"),
    pytest.param(
        "azure_cloud_provider_factory",
        "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9",
        "123456789012",
        id="azure",
    ),
]

REJECTED_ID_CASES = [
    *PROVIDER_CASES,
    pytest.param(
        "azure_cloud_provider_factory",
        "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9",
        "0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F9",
        id="azure-upper",
    ),
]


@pytest.mark.parametrize(("factory_name", "matching_id", "rejected_id"), REJECTED_ID_CASES)
async def test_active_subscription_rejects_a_datasource_id_the_provider_does_not_accept(
    request: pytest.FixtureRequest,
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    factory_name: str,
    matching_id: str,
    rejected_id: str,
) -> None:
    """An id that does not match the owner's provider format closes the task with an error."""
    cloud_provider_factory: ModelFactory[CloudProvider] = request.getfixturevalue(factory_name)
    await cloud_provider_factory(subscription_account)
    mock_get_subscription(
        mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS, datasource_id=rejected_id)
    )
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Error"
    assert result.message == f"The format of the datasource id {rejected_id} is not valid."
    assert await get_entitlements(db_session, subscription_account) == []


@pytest.mark.parametrize(("factory_name", "matching_id", "rejected_id"), PROVIDER_CASES)
async def test_active_subscription_creates_an_entitlement_when_the_id_matches_the_provider(
    request: pytest.FixtureRequest,
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    factory_name: str,
    matching_id: str,
    rejected_id: str,
) -> None:
    """An id matching the owner's provider format is accepted and an entitlement is issued."""
    cloud_provider_factory: ModelFactory[CloudProvider] = request.getfixturevalue(factory_name)
    await cloud_provider_factory(subscription_account)
    mock_get_subscription(
        mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS, datasource_id=matching_id)
    )
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    entitlements = await get_entitlements(db_session, subscription_account)
    assert len(entitlements) == 1
    assert entitlements[0].datasource_id == matching_id
    assert result.severity == "Info"
    assert result.message == f"The entitlement {entitlements[0].id} was created."


@pytest.mark.parametrize("external_ids", [{}, {"vendor": ""}], ids=["missing", "empty"])
async def test_active_subscription_rejects_a_missing_datasource_id(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    external_ids: dict[str, Any],
) -> None:
    """A subscription without a vendor external id is not valid: error logged, nothing created."""
    subscription = mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS)
    subscription["externalIds"] = external_ids
    mock_get_subscription(subscription)
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    result = await processor.process()

    assert result.status is ProcessingStatus.COMPLETE
    assert result.severity == "Error"
    assert "The value of the 'vendor.externalid' is emtpy." == result.message
    assert await get_entitlements(db_session, subscription_account) == []


# -- human readable primary keys --


@pytest.mark.parametrize(("factory_name", "matching_id", "rejected_id"), PROVIDER_CASES)
async def test_active_subscription_stores_the_entitlement_with_its_pk_prefix(
    request: pytest.FixtureRequest,
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    factory_name: str,
    matching_id: str,
    rejected_id: str,
) -> None:
    """The entitlement issued for a valid datasource id gets an `FENT-` primary key."""
    cloud_provider_factory: ModelFactory[CloudProvider] = request.getfixturevalue(factory_name)
    await cloud_provider_factory(subscription_account)
    mock_get_subscription(
        mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS, datasource_id=matching_id)
    )
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    entitlements = await get_entitlements(db_session, subscription_account)
    assert len(entitlements) == 1
    stored = entitlements[0]
    assert stored.id.startswith(f"{Entitlement.PK_PREFIX}-")
    assert re.fullmatch(Entitlement.build_id_regex(), stored.id)
    assert stored.datasource_id == matching_id


@pytest.mark.parametrize(
    "factory_name",
    ["aws_cloud_provider_factory", "azure_cloud_provider_factory"],
    ids=["aws", "azure"],
)
async def test_cloud_provider_is_stored_with_its_pk_prefix(
    request: pytest.FixtureRequest,
    subscription_account: Account,
    factory_name: str,
) -> None:
    """A persisted cloud provider gets an `FCLP-` primary key and is bound to its account."""
    cloud_provider_factory: ModelFactory[CloudProvider] = request.getfixturevalue(factory_name)

    provider = await cloud_provider_factory(subscription_account)

    assert provider.id.startswith(f"{CloudProvider.PK_PREFIX}-")
    assert re.fullmatch(CloudProvider.build_id_regex(), provider.id)
    assert subscription_account.cloud_provider is provider


# -- activity log --


async def test_active_subscription_records_the_created_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    subscription_account: Account,
    db_session: AsyncSession,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """Issuing an entitlement writes one `entitlement.created` entry done by the application,
    with the entitlement's change record."""
    subscription = mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS)
    mock_get_subscription(subscription)
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    (created,) = await get_entitlements(db_session, subscription_account)
    (entry,) = await fetch_activity_logs()
    assert entry.action == "entitlement.created"
    assert entry.message == (
        f"Entitlement '{subscription['name']}' ({created.id}) created for subscription "
        f"{SUBSCRIPTION_ID} of '{subscription_account.name}' ({subscription_account.id}), "
        f"datasource {DATASOURCE_ID}."
    )
    assert entry.recorded_by_id == APP_ACTOR_ID
    assert [(change.object_type, change.object_id) for change in entry.changes] == [
        ("entitlements", created.id)
    ]
    assert entry.changes[0].before is None
    assert entry.changes[0].after["affiliate_external_id"] == SUBSCRIPTION_ID


async def test_active_subscription_records_nothing_when_a_live_entitlement_exists(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """An active subscription already covered by an entitlement writes no entry."""
    await entitlement_factory(owner=subscription_account, datasource_id=DATASOURCE_ID)
    mock_get_subscription(mpt_subscription_factory(status=ACTIVE_SUBSCRIPTION_STATUS))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    assert await fetch_activity_logs() == []


async def test_inactive_subscription_records_nothing_when_no_entitlement_is_bound(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """An ended subscription with no entitlement writes no entry."""
    mock_get_subscription(mpt_subscription_factory(status=TERMINATED_SUBSCRIPTION_STATUS))
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    assert await fetch_activity_logs() == []


async def test_inactive_subscription_records_the_deleted_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """Dropping a never redeemed entitlement writes one `entitlement.deleted` entry."""
    unredeemed = await entitlement_factory(
        name="Unredeemed",
        owner=subscription_account,
        datasource_id=DATASOURCE_ID,
        status=EntitlementStatus.NEW,
    )
    mock_get_subscription(mpt_subscription_factory(status=TERMINATED_SUBSCRIPTION_STATUS))
    mock_live_subscription_lookup([])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    (entry,) = await fetch_activity_logs()
    assert entry.action == "entitlement.deleted"
    assert entry.message == (
        f"Entitlement 'Unredeemed' ({unredeemed.id}) deleted: subscription {SUBSCRIPTION_ID} "
        "ended and it was never redeemed."
    )
    assert entry.recorded_by_id == APP_ACTOR_ID
    assert [change.object_id for change in entry.changes] == [unredeemed.id]
    assert entry.changes[0].after["status"] == EntitlementStatus.DELETED


async def test_inactive_subscription_records_the_terminated_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """Terminating an entitlement in use writes one `entitlement.terminated` entry."""
    in_use = await entitlement_factory(
        name="In use",
        owner=subscription_account,
        datasource_id=DATASOURCE_ID,
        status=EntitlementStatus.ACTIVE,
    )
    mock_get_subscription(mpt_subscription_factory(status=TERMINATED_SUBSCRIPTION_STATUS))
    mock_live_subscription_lookup([])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    (entry,) = await fetch_activity_logs()
    assert entry.action == "entitlement.terminated"
    assert entry.message == (
        f"Entitlement 'In use' ({in_use.id}) terminated: subscription {SUBSCRIPTION_ID} ended."
    )
    assert entry.recorded_by_id == APP_ACTOR_ID
    assert [change.object_id for change in entry.changes] == [in_use.id]
    assert entry.changes[0].after["status"] == EntitlementStatus.TERMINATED


async def test_inactive_subscription_records_the_moved_entitlement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """Moving an entitlement to the live replacement writes one `entitlement.moved` entry."""
    entitlement = await entitlement_factory(
        name="Moved",
        owner=subscription_account,
        datasource_id=DATASOURCE_ID,
        affiliate_external_id=SUBSCRIPTION_ID,
    )
    mock_get_subscription(mpt_subscription_factory(status=TERMINATED_SUBSCRIPTION_STATUS))
    mock_live_subscription_lookup([mpt_subscription_factory(subscription_id=REPLACEMENT_ID)])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    (entry,) = await fetch_activity_logs()
    assert entry.action == "entitlement.moved"
    assert entry.message == (
        f"Entitlement 'Moved' ({entitlement.id}) moved from subscription {SUBSCRIPTION_ID} "
        f"to {REPLACEMENT_ID}."
    )
    assert entry.recorded_by_id == APP_ACTOR_ID
    assert [change.object_id for change in entry.changes] == [entitlement.id]
    assert entry.changes[0].before["affiliate_external_id"] == SUBSCRIPTION_ID
    assert entry.changes[0].after["affiliate_external_id"] == REPLACEMENT_ID


async def test_inactive_subscription_records_nothing_when_already_on_the_live_replacement(
    subscription_event_handler: SubscriptionEventHandler,
    mpt_subscription_factory: MPTSubscriptionFactory,
    mock_get_subscription: SubscriptionMocker,
    mock_live_subscription_lookup: SubscriptionMocker,
    entitlement_factory: ModelFactory[Entitlement],
    subscription_account: Account,
    db_session: AsyncSession,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """An entitlement already bound to the live subscription is not moved: no entry."""
    entitlement = await entitlement_factory(
        owner=subscription_account,
        datasource_id=DATASOURCE_ID,
        affiliate_external_id=REPLACEMENT_ID,
    )
    mock_get_subscription(mpt_subscription_factory(status=TERMINATED_SUBSCRIPTION_STATUS))
    mock_live_subscription_lookup([mpt_subscription_factory(subscription_id=REPLACEMENT_ID)])
    processor = await subscription_event_handler.get_processor(object_id=SUBSCRIPTION_ID)

    await processor.process()

    await db_session.refresh(entitlement)
    assert entitlement.affiliate_external_id == REPLACEMENT_ID
    assert await fetch_activity_logs() == []
