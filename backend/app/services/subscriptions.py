"""
What a Marketplace subscription does to the entitlements of an affiliate account.

Shared by the subscription event (`app.events.subscriptions.processing`) and the
`sync-subscriptions` job, so both apply the same rules and record the same activities.
Each caller keeps its own checks (which entitlements the subscription is bound to, whether
its datasource id is valid) and its own reporting.
"""

import enum
from dataclasses import dataclass
from typing import Any

from app.activity import system_activity_recorder
from app.api_clients.mpt import MPTClient
from app.db.handlers import EntitlementHandler
from app.db.models import Account, Entitlement
from app.enums import EntitlementStatus
from app.services.constants import (
    EXPIRED_SUBSCRIPTION_STATUS,
    TERMINATED_SUBSCRIPTION_STATUS,
)
from app.services.utils import get_datasource_id


class EntitlementOutcome(enum.StrEnum):
    CREATED = "created"
    MOVED = "moved"
    DELETED = "deleted"
    TERMINATED = "terminated"


@dataclass
class EntitlementChange:
    """What a subscription did to one of its entitlements."""

    entitlement: Entitlement
    outcome: EntitlementOutcome
    replacement_id: str | None = None  # the subscription the entitlement was moved to

    @property
    def summary(self) -> str:
        if self.outcome == EntitlementOutcome.MOVED:
            return (
                f"The entitlement {self.entitlement.id} was moved to the subscription "
                f"{self.replacement_id}."
            )
        return f"The entitlement {self.entitlement.id} was {self.outcome}."


async def get_live_subscription(
    client: MPTClient,
    account: Account,
    datasource_id: str,
) -> dict[str, Any] | None:
    """
    Return a marketplace subscription for the datasource that has not ended, if any.

    A subscription can be replaced by a new one for the same datasource (e.g. split billing or
    a change of client, buyer or licensee): the entitlement must follow the live one instead
    of being terminated with the old one.
    """
    query = (
        "and("
        f"eq(externalIds.vendor,{datasource_id}),"
        f"out(status,({TERMINATED_SUBSCRIPTION_STATUS},{EXPIRED_SUBSCRIPTION_STATUS})),"
        f"in(product.id,({account.products}))"
        ")"
    )
    return await client.get_first(
        "commerce/subscriptions",
        query=query,
        select=["id", "name", "status", "externalIds"],
    )


async def apply_active_subscription(
    entitlement_handler: EntitlementHandler,
    account: Account,
    subscription: dict[str, Any],
) -> EntitlementChange:
    """Issue the entitlement of an active subscription that has none yet."""
    datasource_id = get_datasource_id(subscription)
    async with system_activity_recorder(
        entitlement_handler.session,
        "entitlement.created",
        f"Entitlement '{subscription['name']}' created for subscription {subscription['id']}.",
    ) as recorder:
        entitlement = await entitlement_handler.create(
            Entitlement(
                name=subscription["name"],
                affiliate_external_id=subscription["id"],
                datasource_id=datasource_id,
                status=EntitlementStatus.NEW,
                owner=account,
            )
        )
        # The id is generated when the entitlement is saved.
        recorder.message = (
            f"Entitlement '{entitlement.name}' ({entitlement.id}) created for subscription "
            f"{subscription['id']} of '{account.name}' ({account.id}), datasource "
            f"{datasource_id}."
        )
    return EntitlementChange(entitlement, EntitlementOutcome.CREATED)


async def apply_inactive_subscription(
    client: MPTClient,
    entitlement_handler: EntitlementHandler,
    account: Account,
    subscription_id: str,
    entitlements: list[Entitlement],
) -> list[EntitlementChange]:
    """
    Apply the end of a subscription to the entitlements bound to it, which share its
    datasource: drop the ones that were never redeemed, terminate the ones in use.

    When another live subscription covers the same datasource, the entitlements are kept
    and moved to it instead.
    """
    if not entitlements:
        return []
    replacement = await get_live_subscription(client, account, entitlements[0].datasource_id)
    changes = []
    for entitlement in entitlements:
        label = f"Entitlement '{entitlement.name}' ({entitlement.id})"
        if replacement is not None:
            await _move(entitlement_handler, entitlement, replacement["id"])
            changes.append(
                EntitlementChange(entitlement, EntitlementOutcome.MOVED, replacement["id"])
            )
        elif entitlement.status == EntitlementStatus.NEW:
            async with system_activity_recorder(
                entitlement_handler.session,
                "entitlement.deleted",
                f"{label} deleted: subscription {subscription_id} ended and it was never redeemed.",
            ):
                await entitlement_handler.delete(entitlement)
            changes.append(EntitlementChange(entitlement, EntitlementOutcome.DELETED))
        else:
            async with system_activity_recorder(
                entitlement_handler.session,
                "entitlement.terminated",
                f"{label} terminated: subscription {subscription_id} ended.",
            ):
                await entitlement_handler.terminate(entitlement)
            changes.append(EntitlementChange(entitlement, EntitlementOutcome.TERMINATED))
    return changes


async def _move(
    entitlement_handler: EntitlementHandler, entitlement: Entitlement, replacement_id: str
) -> None:
    data = {"affiliate_external_id": replacement_id}
    previous_id = entitlement.affiliate_external_id
    if previous_id == replacement_id:
        # Already bound to the live subscription: not a move, so nothing to record.
        await entitlement_handler.update(entitlement, data=data)
        return
    async with system_activity_recorder(
        entitlement_handler.session,
        "entitlement.moved",
        f"Entitlement '{entitlement.name}' ({entitlement.id}) moved from subscription "
        f"{previous_id} to {replacement_id}.",
    ):
        await entitlement_handler.update(entitlement, data=data)
