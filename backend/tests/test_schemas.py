from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.db.models import (
    Account,
    ActivityLog,
    ActivityNote,
    Actor,
    ChangeRecord,
    Entitlement,
    Organization,
    System,
)
from app.enums import (
    AccountType,
    ActivityStatus,
    ActorType,
    EntitlementStatus,
    NoteType,
    OrganizationStatus,
    SystemStatus,
)
from app.schemas.activity_logs import ActivityLogDetailRead, ActivityLogRead, ActivityNoteRead
from app.schemas.core import (
    ActorRead,
    ActorReference,
    convert_model_to_schema,
    convert_schema_to_model,
)
from app.schemas.entitlements import EntitlementCreate, EntitlementRead, EntitlementUpdate
from app.schemas.organizations import (
    OrganizationBase,
    OrganizationCreate,
    OrganizationRead,
    OrganizationUpdate,
)
from app.schemas.systems import SystemCreate, SystemRead


def test_actor_read_convert_model_to_schema():
    test_actor = Actor(
        id="OPE-1234-5678",
        type=ActorType.USER,
    )
    actor_read = convert_model_to_schema(ActorRead, test_actor)

    assert actor_read.id == test_actor.id
    assert actor_read.type == test_actor.type


@pytest.mark.parametrize("icon", ["/v1/accounts/users/USR-1234-5678/icon", None])
def test_actor_reference_convert_model_to_schema_includes_icon(icon: str | None) -> None:
    """`ActorReference` exposes the actor's icon, or null when the actor has none."""
    test_actor = Actor(id="FUSR-1234-5678", type=ActorType.USER, name="Jane", icon=icon)

    actor_reference = convert_model_to_schema(ActorReference, test_actor)

    assert actor_reference.model_dump(mode="json") == {
        "id": "FUSR-1234-5678",
        "type": "user",
        "name": "Jane",
        "icon": icon,
    }


def test_system_create_convert_schema_to_model():
    data = {
        "name": "Test System",
        "external_id": "test-system",
        "description": "Test Description",
        "owner": {"id": "FACC-1234-5678"},
    }

    system_create = SystemCreate(**data)
    system = convert_schema_to_model(system_create, System)

    assert isinstance(system, System)
    assert system.name == data["name"]
    assert system.external_id == data["external_id"]
    assert system.description == data["description"]
    assert system.type == ActorType.SYSTEM


def test_system_read_convert_model_to_schema(gcp_extension: System):
    system = System(
        id="FTKN-1234-5678",
        name="Test System",
        external_id="test-system",
        description="Test Description",
        type=ActorType.SYSTEM,
        status=SystemStatus.ACTIVE,
        owner=Account(
            id="FACC-1234-5678",
            name="test",
            type=AccountType.AFFILIATE,
            external_id="ACC-0000-1234",
        ),
    )
    system.created_at = datetime.now(UTC)
    system.updated_at = datetime.now(UTC)
    system.created_by = gcp_extension
    system.updated_by = gcp_extension

    system_read = convert_model_to_schema(SystemRead, system)

    assert system_read.id == system.id
    assert system_read.name == system.name
    assert system_read.external_id == system.external_id
    assert system_read.description == system.description
    assert system_read.events.created.at == system.created_at
    assert system_read.events.updated.at == system.updated_at
    assert system_read.events.created.by is not None
    assert system_read.events.created.by.id == gcp_extension.id
    assert system_read.events.updated.by is not None
    assert system_read.events.updated.by.id == gcp_extension.id
    assert system_read.owner.id == system.owner.id


def test_entitlement_create_convert_schema_to_model():
    data = {
        "name": "AWS",
        "affiliate_external_id": "ACC-123",
        "datasource_id": "container-123",
    }

    entitlement_create = EntitlementCreate(**data)
    entitlement = convert_schema_to_model(entitlement_create, Entitlement)

    assert isinstance(entitlement, Entitlement)
    assert entitlement.name == data["name"]
    assert entitlement.affiliate_external_id == data["affiliate_external_id"]
    assert entitlement.datasource_id == data["datasource_id"]


def test_entitlement_create_datasource_name_with_whitespace():
    data = {
        "name": "AWS",
        "affiliate_external_id": "ACC-123",
        "datasource_id": "  container-123  ",
    }

    entitlement_create = EntitlementCreate(**data)
    entitlement = convert_schema_to_model(entitlement_create, Entitlement)
    assert isinstance(entitlement, Entitlement)
    assert entitlement.name == data["name"]
    assert entitlement.affiliate_external_id == data["affiliate_external_id"]
    assert entitlement.datasource_id != data["datasource_id"]
    assert entitlement.datasource_id == data["datasource_id"].strip()


@pytest.mark.parametrize("set_redeemed", [True, False])
@pytest.mark.parametrize("set_terminated", [True, False])
def test_entitlement_read_convert_model_to_schema(
    gcp_extension: System,
    affiliate_account: Account,
    set_terminated: bool,
    set_redeemed: bool,
):
    entitlement = Entitlement(
        id="FENT-1234-5678-9012",
        name="AWS",
        affiliate_external_id="ACC-123",
        datasource_id="container-123",
        status=EntitlementStatus.ACTIVE,
        owner=affiliate_account,
    )
    # Set timestamps and audit fields after creation
    entitlement.created_at = datetime.now(UTC)
    entitlement.updated_at = datetime.now(UTC)
    entitlement.created_by = gcp_extension
    entitlement.updated_by = gcp_extension

    if set_terminated:
        entitlement.terminated_at = datetime.now(UTC)
        entitlement.terminated_by = gcp_extension

    if set_redeemed:
        redeeemer_organization = Organization(
            id="FORG-1234-5678-9012",
            name="Test Org",
            currency="EUR",
            billing_currency="EUR",
            linked_organization_id="ORG-123",
            operations_external_id="FFC-123",
            status=OrganizationStatus.ACTIVE,
        )

        entitlement.redeemed_at = datetime.now(UTC)
        entitlement.redeemed_by = redeeemer_organization

    entitlement_read = convert_model_to_schema(EntitlementRead, entitlement)

    assert entitlement_read.id == entitlement.id
    assert entitlement_read.name == entitlement.name
    assert entitlement_read.affiliate_external_id == entitlement.affiliate_external_id
    assert entitlement_read.datasource_id == entitlement.datasource_id
    assert entitlement_read.status == entitlement.status
    assert entitlement_read.events.created.at == entitlement.created_at
    assert entitlement_read.events.updated.at == entitlement.updated_at
    assert entitlement_read.events.created.by is not None
    assert entitlement_read.events.created.by.id == gcp_extension.id
    assert entitlement_read.events.created.by.type == gcp_extension.type
    assert entitlement_read.events.created.by.name == gcp_extension.name
    assert entitlement_read.events.updated.by is not None
    assert entitlement_read.events.updated.by.id == gcp_extension.id
    assert entitlement_read.events.updated.by.type == gcp_extension.type
    assert entitlement_read.events.updated.by.name == gcp_extension.name

    if set_terminated:
        assert entitlement_read.events.terminated is not None

        assert entitlement_read.events.terminated.at == entitlement.terminated_at
        assert entitlement_read.events.terminated.by is not None
        assert entitlement_read.events.terminated.by.id == gcp_extension.id
        assert entitlement_read.events.terminated.by.type == gcp_extension.type
        assert entitlement_read.events.terminated.by.name == gcp_extension.name
    else:
        assert entitlement_read.events.terminated is None

    if set_redeemed:
        assert entitlement_read.events.redeemed is not None

        assert entitlement_read.events.redeemed.at == entitlement.redeemed_at
        assert entitlement_read.events.redeemed.by is not None
        assert entitlement_read.events.redeemed.by.id == redeeemer_organization.id
        assert entitlement_read.events.redeemed.by.name == redeeemer_organization.name
        assert (
            entitlement_read.events.redeemed.by.operations_external_id
            == redeeemer_organization.operations_external_id
        )
    else:
        assert entitlement_read.events.redeemed is None


def test_entitlement_update_partial():
    update_data = {
        "name": "Updated AWS",
    }

    entitlement_update = EntitlementUpdate(**update_data)
    data = entitlement_update.model_dump(exclude_unset=True)

    assert len(data) == 1
    assert data["name"] == update_data["name"]


def test_organization_create_convert_schema_to_model():
    data = {
        "name": "Test Org",
        "operations_external_id": "ORG-123",
        "user_id": "user-123",
        "currency": "USD",
        "billing_currency": "EUR",
    }

    org_create = OrganizationCreate(**data)
    organization = convert_schema_to_model(org_create, Organization)

    assert isinstance(organization, Organization)
    assert organization.name == data["name"]
    assert organization.operations_external_id == data["operations_external_id"]
    # These fields should not be in the ORM model
    assert not hasattr(organization, "user_id")


def test_organization_read_convert_model_to_schema(ffc_extension: System):
    organization = Organization(
        id="FORG-1234-5678-9012",
        name="Test Org",
        currency="EUR",
        billing_currency="EUR",
        operations_external_id="ORG-123",
        linked_organization_id="FFC-123",
        status=OrganizationStatus.ACTIVE,
    )
    # Set timestamps and audit fields after creation
    organization.created_at = datetime.now(UTC)
    organization.updated_at = datetime.now(UTC)
    organization.created_by = ffc_extension
    organization.updated_by = ffc_extension

    org_read = convert_model_to_schema(OrganizationRead, organization)

    assert org_read.id == organization.id
    assert org_read.name == organization.name
    assert org_read.currency == organization.currency
    assert org_read.operations_external_id == organization.operations_external_id
    assert org_read.linked_organization_id == organization.linked_organization_id
    assert org_read.status == organization.status
    assert org_read.events.created.at == organization.created_at
    assert org_read.events.updated.at == organization.updated_at
    assert org_read.events.created.by is not None
    assert org_read.events.created.by.id == ffc_extension.id
    assert org_read.events.created.by.type == ffc_extension.type
    assert org_read.events.created.by.name == ffc_extension.name
    assert org_read.events.updated.by is not None
    assert org_read.events.updated.by.id == ffc_extension.id
    assert org_read.events.updated.by.type == ffc_extension.type
    assert org_read.events.updated.by.name == ffc_extension.name


@pytest.mark.parametrize(
    "status",
    [OrganizationStatus.TERMINATED, OrganizationStatus.DELETED],
    ids=["terminated", "deleted"],
)
def test_organization_read_deletable_at_is_exposed_once_terminated(
    ffc_extension: System, status: OrganizationStatus
):
    """`deletable_at` is computed from the termination event, whatever the current status is."""
    organization = Organization(
        id="FORG-1234-5678-9012",
        name="Test Org",
        currency="EUR",
        billing_currency="EUR",
        operations_external_id="ORG-123",
        linked_organization_id="FFC-123",
        status=status,
    )
    organization.created_at = datetime.now(UTC)
    organization.updated_at = datetime.now(UTC)
    organization.created_by = ffc_extension
    organization.updated_by = ffc_extension
    organization.terminated_at = datetime(2026, 7, 15, 13, 45, 12, tzinfo=UTC)
    organization.terminated_by = ffc_extension

    org_read = convert_model_to_schema(OrganizationRead, organization)

    assert org_read.deletable_at == datetime(2026, 9, 1, tzinfo=UTC)
    assert org_read.model_dump(mode="json")["deletable_at"] == "2026-09-01T00:00:00Z"


def test_organization_read_deletable_at_is_none_when_not_terminated(ffc_extension: System):
    """`deletable_at` is null as long as the organization has not been terminated."""
    organization = Organization(
        id="FORG-1234-5678-9012",
        name="Test Org",
        currency="EUR",
        billing_currency="EUR",
        operations_external_id="ORG-123",
        linked_organization_id="FFC-123",
        status=OrganizationStatus.ACTIVE,
    )
    organization.created_at = datetime.now(UTC)
    organization.updated_at = datetime.now(UTC)
    organization.created_by = ffc_extension
    organization.updated_by = ffc_extension

    org_read = convert_model_to_schema(OrganizationRead, organization)

    assert org_read.deletable_at is None
    assert org_read.model_dump(mode="json")["deletable_at"] is None


def test_organization_update_partial():
    update_data = {
        "name": "Updated Org",
        "operations_external_id": "FFC-456",
    }

    org_update = OrganizationUpdate(**update_data)
    data = org_update.model_dump(exclude_unset=True)

    assert len(data) == 2
    assert data["name"] == update_data["name"]
    assert data["operations_external_id"] == update_data["operations_external_id"]


@pytest.mark.parametrize("currency", ["XTS", "XXX", "XYZ"])
def test_organization_invalid_currencies(currency):
    with pytest.raises(ValidationError) as ce:
        OrganizationBase(
            name="My Org",
            currency=currency,
            billing_currency="USD",
            operations_external_id="EXT-ID",
        )
    errors = ce.value.errors()
    assert len(errors) == 1
    assert errors[0]["loc"] == ("currency",)
    assert str(errors[0]["ctx"]["error"]) == f"Invalid iso4217 currency code: {currency}."


@pytest.mark.parametrize(
    "currency",
    [
        "XAU",  # gold
        "XAG",  # silver
        "XPD",  # palladium
        "XPT",  # platinum
        "XBA",  # European Composite Unit (EURCO) (bond market unit)
        "XBB",  # European Monetary Unit (E.M.U.-6) (bond market unit)
        "XBC",  # European Unit of Account 9 (E.U.A.-9) (bond market unit)
        "XBD",  # European Unit of Account 17 (E.U.A.-17) (bond market unit)
        "XDR",  # Special drawing rights (International Monetary Fund)
        "XSU",  # Unified System for Regional Compensation (SUCRE)
        "XTS",  # reserved for testign
        "XXX",  # No currency
        "XUX",  # doesn't exist,
        "XYZ",  # also doesn't exit :)
    ],
)
def test_organization_invalid_billing_currencies(currency):
    with pytest.raises(ValidationError) as ce:
        OrganizationBase(
            name="My Org",
            currency="EUR",
            billing_currency=currency,
            operations_external_id="EXT-ID",
        )
    errors = ce.value.errors()
    assert len(errors) == 1
    assert errors[0]["loc"] == ("billing_currency",)
    assert str(errors[0]["ctx"]["error"]) == f"Invalid iso4217 currency code: {currency}."


def test_activity_log_read_convert_model_to_schema():
    actor = Actor(id="FUSR-1234-5678", name="Harry Potter", type=ActorType.USER)
    activity_log = ActivityLog(
        id="FLOG-1234-5678-9012",
        recorded_at=datetime(2026, 11, 10, 12, 0, tzinfo=UTC),
        recorded_by=actor,
        action="organization.updated",
        message="Renamed",
        status=ActivityStatus.IN_PROGRESS,
    )

    activity_log_read = convert_model_to_schema(ActivityLogRead, activity_log)

    assert activity_log_read.id == "FLOG-1234-5678-9012"
    assert activity_log_read.events.recorded.at == activity_log.recorded_at
    assert activity_log_read.events.recorded.by.id == "FUSR-1234-5678"
    assert activity_log_read.events.recorded.by.name == "Harry Potter"
    assert activity_log_read.action == "organization.updated"
    assert activity_log_read.message == "Renamed"
    assert activity_log_read.status == ActivityStatus.IN_PROGRESS
    assert "changes" not in ActivityLogRead.model_fields
    assert "operation_key" not in ActivityLogRead.model_fields
    assert "notes" not in ActivityLogRead.model_fields


def test_activity_log_detail_read_convert_model_to_schema():
    actor = Actor(id="FUSR-1234-5678", name="Harry Potter", type=ActorType.USER)
    change = ChangeRecord(
        object_type="organizations",
        object_id="FORG-1234-5678",
        before={"name": "Old"},
        after={"name": "New"},
        recorded_at=datetime(2026, 11, 10, 12, 5, tzinfo=UTC),
    )
    activity_log = ActivityLog(
        id="FLOG-1234-5678-9012",
        recorded_at=datetime(2026, 11, 10, 12, 0, tzinfo=UTC),
        recorded_by=actor,
        action="organization.updated",
        message="Renamed",
        status=ActivityStatus.IN_PROGRESS,
        operation_key="order:ORD-1234-5678-9012",
        notes=[
            ActivityNote(
                recorded_at=datetime(2026, 11, 10, 12, 1, tzinfo=UTC),
                recorded_by=Actor(id="FUSR-8765-4321", name="Ron Weasley", type=ActorType.USER),
                message="Waiting for the datasource.",
                type=NoteType.ERROR,
            )
        ],
        changes=[change],
    )

    activity_log_read = convert_model_to_schema(ActivityLogDetailRead, activity_log)

    assert activity_log_read.id == "FLOG-1234-5678-9012"
    assert activity_log_read.changes[0].object_type == "organizations"
    assert activity_log_read.changes[0].object_id == "FORG-1234-5678"
    assert activity_log_read.changes[0].before == {"name": "Old"}
    assert activity_log_read.changes[0].after == {"name": "New"}
    assert activity_log_read.changes[0].recorded_at == datetime(2026, 11, 10, 12, 5, tzinfo=UTC)
    assert activity_log_read.status == ActivityStatus.IN_PROGRESS
    assert activity_log_read.operation_key == "order:ORD-1234-5678-9012"
    assert len(activity_log_read.notes) == 1
    assert activity_log_read.notes[0].events.recorded.at == datetime(
        2026, 11, 10, 12, 1, tzinfo=UTC
    )
    assert activity_log_read.notes[0].events.recorded.by.id == "FUSR-8765-4321"
    assert activity_log_read.notes[0].events.recorded.by.name == "Ron Weasley"
    assert activity_log_read.notes[0].events.recorded.by.type == ActorType.USER
    assert set(ActivityNoteRead.model_fields) == {"events", "message", "type"}
    assert activity_log_read.notes[0].message == "Waiting for the datasource."
    assert activity_log_read.notes[0].type == NoteType.ERROR


def test_activity_log_detail_read_without_changes():
    actor = Actor(id="FUSR-1234-5678", name="Harry Potter", type=ActorType.USER)
    activity_log = ActivityLog(
        id="FLOG-1234-5678-9012",
        recorded_at=datetime(2026, 11, 10, 12, 0, tzinfo=UTC),
        recorded_by=actor,
        action="organization.updated",
        message="",
        status=ActivityStatus.COMPLETED,
        notes=[],
        changes=[],
    )

    activity_log_read = convert_model_to_schema(ActivityLogDetailRead, activity_log)

    assert activity_log_read.changes == []
    assert activity_log_read.notes == []
    assert activity_log_read.operation_key is None
    assert activity_log_read.message == ""


@pytest.mark.parametrize("value", ["warning", "ERROR", ""])
def test_activity_note_read_rejects_an_unknown_type(value: str) -> None:
    """`ActivityNoteRead` only accepts the types `info` and `error`."""
    events = {
        "recorded": {
            "at": datetime(2026, 11, 10, 12, 1, tzinfo=UTC),
            "by": {"id": "FUSR-8765-4321", "name": "Ron Weasley", "type": "user"},
        }
    }

    with pytest.raises(ValidationError, match="Input should be 'info' or 'error'"):
        ActivityNoteRead(events=events, message="Waiting for the datasource.", type=value)
