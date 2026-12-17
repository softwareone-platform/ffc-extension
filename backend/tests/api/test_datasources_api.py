import uuid
from collections.abc import Callable
from typing import Any

import pytest
import time_machine
from httpx import AsyncClient
from pytest_httpx import HTTPXMock

from app.conf import Settings
from app.db.models import Organization, System
from app.enums import DatasourceImportState, DatasourceType
from app.routers.organizations import is_force_import_allowed
from tests.types import ActivityLogFetcher, ModelFactory

# ==========================
# FFC API Mock responses
# ==========================


def schedule_imports_response_data(datasource_id: str) -> dict[str, Any]:
    """Optscale `POST /schedule_imports` response with one import scheduled for the datasource."""
    return {
        "report_imports": [
            {
                "id": str(uuid.uuid4()),
                "cloud_account_id": datasource_id,
                "state": "scheduled",
                "is_recalculation": False,
            }
        ]
    }


def ffc_api_aws_cnr_datasource_detail_response_data():
    return {
        "id": "5cded1eb-4d7e-4df9-b76f-fc33b5df9eb3",
        "name": "swotest02",
        "type": "aws_cnr",
        "account_id": "203589795269",
        "parent": None,
        "tags": [],
        "last_import_at": 1756684800,  # 2025-09-01T00:00:00Z
        "last_import_modified_at": 0,
        "last_import_attempt_at": 1756684800,
        "last_import_attempt_error": None,
        "cost": 99.88,
        "forecast": 1234.56,
        "resources": 5,
        "details": {
            "connected_at": "2025-08-01T00:00:00Z",
            "account_id": "203589795269",
            "account_type": "management_standalone",
            "authentication_type": "access_key",
            "access_key_id": "AKIAIOSFODNN7EXAMPLE",
            "export_type": "standard_data_export",
            "use_edp_discount": False,
            "export_name": "optscale-billing-export",
            "bucket_name": "optscale-billing-bucket",
            "bucket_prefix": "reports",
        },
        "billing": {
            "last_report_processed_at": "2025-09-01T00:00:00Z",
            "last_attempt_at": "2025-09-01T00:00:00Z",
            "last_report_updated_at": None,
            "status": "completed",
            "error": None,
        },
        "metrics": {
            "last_retrieval_at": None,
            "last_attempt_at": "2025-09-01T00:00:00Z",
            "status": "failed",
            "error": "Access denied",
        },
        "discovery": [
            {
                "resource_type": "instance",
                "enabled": True,
                "last_discovery_at": "2025-09-01T00:00:00Z",
                "last_error_at": None,
                "status": "completed",
                "error": None,
            },
        ],
    }


# =============================================
# Get all datasources within an organization
# =============================================


async def test_get_datasources_for_organization_success(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources?limit=50&offset=0",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "items": [
                {
                    "id": "6d55d940-ba4a-4e80-8493-57b3fdf5c331",
                    "name": "CPA (Development and Test)",
                    "type": "azure_cnr",
                    "account_id": "91819a1c-c7d3-4b89-bc9f-39f85bff4666",
                    "parent": {
                        "id": "48108421-7334-4a2c-ac7b-0160476dc790",
                        "name": "CPA (Development)",
                        "type": "azure_cnr",
                    },
                    "cost": 0,
                    "forecast": 1099.0,
                    "resources": 0,
                },
                {
                    "id": "48108421-7334-4a2c-ac7b-0160476dc790",
                    "name": "Test",
                    "type": "azure_tenant",
                    "account_id": "1dc9b339-fadb-432e-86df-423c38a0fcb8",
                    "cost": 0,
                    "forecast": 0.0,
                    "resources": 0,
                },
            ],
            "total": 2,
            "limit": 50,
            "offset": 0,
        },
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources",
    )

    assert response.status_code == 200
    data = response.json()

    assert data["total"] == 2

    azure_cnr = next(item for item in data["items"] if item["type"] == "azure_cnr")
    azure_tenant = next(item for item in data["items"] if item["type"] == "azure_tenant")

    assert azure_cnr["name"] == "CPA (Development and Test)"
    assert azure_cnr["type"] == DatasourceType.AZURE_CNR.value
    assert azure_cnr["parent"]["id"] == "48108421-7334-4a2c-ac7b-0160476dc790"
    assert azure_cnr["resources_charged_this_month"] == 0
    assert azure_cnr["expenses_so_far_this_month"] == pytest.approx(0.0)
    assert azure_cnr["expenses_forecast_this_month"] == pytest.approx(1099.0)
    assert "datasource_id" in azure_cnr
    assert azure_tenant["name"] == "Test"
    assert azure_tenant["type"] == DatasourceType.AZURE_TENANT.value
    assert "parent_id" not in azure_tenant
    assert "datasource_id" in azure_tenant
    assert azure_tenant["resources_charged_this_month"] == 0
    assert azure_tenant["resources_charged_this_month"] == pytest.approx(0.0)
    assert azure_tenant["expenses_forecast_this_month"] == pytest.approx(0.0)


async def test_get_datasources_for_missing_organization(
    admin_client: AsyncClient,
):
    org_id = "FORG-1234-5678-9012"
    response = await admin_client.get(
        f"/organizations/{org_id}/datasources",
    )

    assert response.status_code == 404
    assert response.json() == {"detail": f"Organization with ID `{org_id}` wasn't found."}


async def test_get_datasources_for_organization_with_no_datasources(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
    httpx_mock: HTTPXMock,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources?limit=50&offset=0",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={"items": [], "total": 0, "limit": 50, "offset": 0},
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources",
    )

    assert response.status_code == 200
    assert response.json()["items"] == []


async def test_get_datasources_for_organization_with_no_organization_id(
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=None,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources",
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": f"Organization {org.name} has no associated FinOps for Cloud organization."
    }


async def test_get_datasources_for_organization_with_optscale_error(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
    httpx_mock: HTTPXMock,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources?limit=50&offset=0",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=500,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources",
    )

    assert response.status_code == 502
    assert f"Error fetching datasources for organization {org.name}" in response.json()["detail"]


# ================================================
# Get a cloud account by ID within an organization
# ================================================


async def test_get_datasource_by_id_success(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    datasource_data = ffc_api_aws_cnr_datasource_detail_response_data()

    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_data['id']}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json=datasource_data,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_data['id']}",
    )

    assert response.status_code == 200
    # Null fields are omitted from the response.
    assert response.json() == {
        "id": datasource_data["id"],
        "name": datasource_data["name"],
        "type": DatasourceType.AWS_CNR.value,
        "resources_charged_this_month": 5,
        "expenses_so_far_this_month": 99.88,
        "expenses_forecast_this_month": 1234.56,
        "datasource_id": "203589795269",
        "last_import_at": "2025-09-01T00:00:00Z",
        "last_import_modified_at": "1970-01-01T00:00:00Z",
        "last_import_attempt_at": "2025-09-01T00:00:00Z",
        "details": {
            "connected_at": "2025-08-01T00:00:00Z",
            "account_id": "203589795269",
            "account_type": "management_standalone",
            "authentication_type": "access_key",
            "access_key_id": "AKIAIOSFODNN7EXAMPLE",
            "export_type": "standard_data_export",
            "use_edp_discount": False,
            "export_name": "optscale-billing-export",
            "bucket_name": "optscale-billing-bucket",
            "bucket_prefix": "reports",
        },
        "billing": {
            "last_report_processed_at": "2025-09-01T00:00:00Z",
            "last_attempt_at": "2025-09-01T00:00:00Z",
            "status": "completed",
        },
        "metrics": {
            "last_attempt_at": "2025-09-01T00:00:00Z",
            "status": "failed",
            "error": "Access denied",
        },
        "discovery": [
            {
                "resource_type": "instance",
                "enabled": True,
                "last_discovery_at": "2025-09-01T00:00:00Z",
                "status": "completed",
            },
        ],
    }


async def test_get_datasource_by_id_picks_details_schema_from_type(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    # An Azure tenant details payload is also a valid Azure subscription one:
    # the datasource type must drive which schema is used.
    datasource_data = {
        **ffc_api_aws_cnr_datasource_detail_response_data(),
        "type": "azure_tenant",
        "details": {
            "connected_at": "2025-08-01T00:00:00Z",
            "tenant_id": "8b1d7e4a-3c2f-4a9b-8e6d-1f0a5c7b9d2e",
            "client_id": "c2a9f0b3-7e1d-4b6a-9c8f-3d5e2a1b0c4f",
        },
    }

    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_data['id']}",
        json=datasource_data,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_data['id']}",
    )

    assert response.status_code == 200
    assert response.json()["details"] == datasource_data["details"]


async def test_get_datasource_by_id_for_focus_datasource(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    datasource_data = {
        **ffc_api_aws_cnr_datasource_detail_response_data(),
        "type": "focus",
        "account_id": "44d7a88d-1c56-4f8e-a303-7dfc93c5cfb0",
        "details": {
            "connected_at": "2025-08-01T00:00:00Z",
            "bucket_name": "focus-reports",
            "bucket_prefix": "exports/focus",
            "s3_endpoint": "https://s3.eu-central-1.amazonaws.com",
            "region_name": "eu-central-1",
            "file_pattern": "*.parquet",
            "mapping": {"BilledCost": "billed_cost"},
            # Secrets must never be echoed back.
            "credentials": {"access_key_id": "AKIAIOSFODNN7EXAMPLE", "secret_access_key": "x"},
        },
    }

    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_data['id']}",
        json=datasource_data,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_data['id']}",
    )

    assert response.status_code == 200
    data = response.json()
    assert data["type"] == DatasourceType.FOCUS.value
    assert data["datasource_id"] == "44d7a88d-1c56-4f8e-a303-7dfc93c5cfb0"
    assert data["details"] == {
        "connected_at": "2025-08-01T00:00:00Z",
        "bucket_name": "focus-reports",
        "bucket_prefix": "exports/focus",
        "s3_endpoint": "https://s3.eu-central-1.amazonaws.com",
        "region_name": "eu-central-1",
        "file_pattern": "*.parquet",
        "mapping": {"BilledCost": "billed_cost"},
    }


async def test_get_datasource_by_id_for_unsupported_type_omits_details(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    datasource_data = {
        **ffc_api_aws_cnr_datasource_detail_response_data(),
        "type": "kubernetes_cnr",
        "details": None,
    }

    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_data['id']}",
        json=datasource_data,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_data['id']}",
    )

    assert response.status_code == 200
    data = response.json()
    assert data["type"] == DatasourceType.UNKNOWN.value
    assert "details" not in data


async def test_get_datasource_by_id_for_missing_organization(
    admin_client: AsyncClient,
):
    org_id = "FORG-1234-5678-9012"
    response = await admin_client.get(
        f"/organizations/{org_id}/datasources/{uuid.uuid4()}",
    )

    assert response.status_code == 404
    assert response.json() == {"detail": f"Organization with ID `{org_id}` wasn't found."}


async def test_get_datasource_by_id_for_missing_datasource(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
    httpx_mock: HTTPXMock,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=404,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}",
    )

    assert response.status_code == 404
    assert response.json() == {"detail": f"Datasource with ID `{datasource_id}` wasn't found."}


async def test_get_datasource_by_id_with_ffc_api_error(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
    httpx_mock: HTTPXMock,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )

    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        status_code=500,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}",
    )

    assert response.status_code == 502
    assert f"Error fetching datasource with ID {datasource_id}" in response.json()["detail"]


async def test_get_datasource_by_id_for_organization_with_no_organization_id(
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=None,
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{uuid.uuid4()}",
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": f"Organization {org.name} has no associated FinOps for Cloud organization."
    }


@pytest.mark.parametrize(
    ("now", "expected_import_from"),
    [
        # 2026-09-01T00:00:00Z
        ("2026-12-16T15:30:00Z", 1788220800),
        # 2026-11-01T00:00:00Z: three months back crosses into the previous year
        ("2027-02-01T00:00:00Z", 1793491200),
        # 2025-10-01T00:00:00Z: the last second of a month still counts as that month
        ("2026-01-31T23:59:59Z", 1759276800),
    ],
)
async def test_force_reimport_datasource(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    now: str,
    expected_import_from: int,
) -> None:
    """Without a date, the reimport starts on the 1st of the month three months ago (UTC)."""
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "AWS prod",
            "type": "aws_cnr",
            "account_id": "123456789012",
            "parent": None,
        },
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        match_json={
            "cloud_account_id": datasource_id,
            "priority": 5,
            "reimport": True,
            "import_from": expected_import_from,
        },
        json=schedule_imports_response_data(datasource_id),
    )

    with time_machine.travel(now, tick=False):
        response = await admin_client.post(
            f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
        )

    assert response.status_code == 204


async def test_force_reimport_datasource_with_import_from(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
) -> None:
    """A date sent by the UI is passed to Optscale as `import_from` at midnight UTC."""
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "AWS prod",
            "type": "aws_cnr",
            "account_id": "123456789012",
            "parent": None,
        },
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        match_json={
            "cloud_account_id": datasource_id,
            "priority": 5,
            "reimport": True,
            # 2025-09-01T00:00:00Z
            "import_from": 1756684800,
        },
        json=schedule_imports_response_data(datasource_id),
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
        json={"import_from": "2025-09-01"},
    )

    assert response.status_code == 204


async def test_force_reimport_datasource_already_scheduled(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """When Optscale schedules no import, the endpoint answers 400 and logs no activity."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={"id": datasource_id, "name": "AWS prod", "account_id": "123456789012"},
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={"report_imports": []},
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": "Another import is already scheduled or in progress for this datasource."
    }
    assert await fetch_activity_logs() == []


async def test_force_reimport_datasource_no_linked_organization_id(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=None,
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{str(uuid.uuid4())}/force-reimport",
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": f"Organization {org.name} has no associated FinOps for Cloud organization."
    }


async def test_force_reimport_datasource_records_an_activity_log_entry(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    ffc_extension: System,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A successful re-import writes one entry naming the datasource, with no change records."""
    org = await organization_factory(name="Acme", linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "AWS prod",
            "type": "aws_cnr",
            "account_id": "123456789012",
            "parent": None,
        },
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json=schedule_imports_response_data(datasource_id),
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 204
    (entry,) = await fetch_activity_logs()
    assert entry.action == "organization.datasource_reimported"
    assert entry.message == (
        "Datasource 'AWS prod' (123456789012) re-import triggered "
        f"for organization 'Acme' ({org.id})."
    )
    assert entry.recorded_by_id == ffc_extension.id
    assert entry.changes == []


async def test_force_reimport_datasource_records_nothing_when_optscale_fails(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A re-import refused by Optscale leaves no activity log entry behind."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "AWS prod",
            "type": "aws_cnr",
            "account_id": "123456789012",
            "parent": None,
        },
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=400,
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 502
    assert await fetch_activity_logs() == []


async def test_force_reimport_datasource_not_found(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A datasource unknown to FinOps for Cloud yields a 404 and no activity log entry."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=404,
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 404
    assert response.json()["detail"] == f"Datasource with ID `{datasource_id}` wasn't found."
    assert await fetch_activity_logs() == []


async def test_force_reimport_datasource_fetch_error(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    fetch_activity_logs: ActivityLogFetcher,
) -> None:
    """A non-404 failure while fetching the datasource is surfaced as a 502."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=500,
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 502
    assert f"Error fetching datasource with ID {datasource_id}: 500" in response.json()["detail"]
    assert await fetch_activity_logs() == []


AWS_ROOT_PARENT = {
    "id": "02a91d52-58b7-412b-92cf-ae4354703ae0",
    "name": "AWS root",
    "type": "aws_cnr",
    "account_id": "203589795269",
}
AZURE_TENANT_PARENT = {
    "id": "6b1f0c7e-2d4a-4f3b-9e8c-5a7d1b2c3d4e",
    "name": "Contoso tenant",
    "type": "azure_tenant",
    "account_id": "8b1d7e4a-3c2f-4a9b-8e6d-1f0a5c7b9d2e",
}
GCP_TENANT_PARENT = {
    "id": "9c2e1d3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
    "name": "Contoso GCP tenant",
    "type": "gcp_tenant",
    "account_id": "contoso-gcp-tenant",
}


@pytest.mark.parametrize(
    ("datasource_type", "parent"),
    [
        pytest.param("aws_cnr", None, id="aws-root"),
        pytest.param("azure_cnr", None, id="azure-subscription-standalone"),
        pytest.param("azure_cnr", AZURE_TENANT_PARENT, id="azure-subscription-of-tenant"),
        pytest.param("gcp_cnr", None, id="gcp-project-standalone"),
        pytest.param("gcp_cnr", GCP_TENANT_PARENT, id="gcp-project-of-tenant"),
    ],
)
async def test_force_reimport_datasource_allowed_types(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    datasource_type: str,
    parent: dict[str, str] | None,
) -> None:
    """Datasources that import billing data themselves can be force-imported."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "prod",
            "type": datasource_type,
            "account_id": "116522376142",
            "parent": parent,
        },
    )
    httpx_mock.add_response(
        method="PATCH",
        url=f"{test_settings.optscale_rest_api_base_url}/cloud_accounts/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=200,
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=200,
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 204


@pytest.mark.parametrize(
    ("datasource_type", "parent"),
    [
        pytest.param("aws_cnr", AWS_ROOT_PARENT, id="aws-linked-account"),
        pytest.param("azure_tenant", None, id="azure-tenant"),
        pytest.param("gcp_tenant", None, id="gcp-tenant"),
        pytest.param("focus", None, id="focus"),
        pytest.param("alibaba_cnr", None, id="unknown-type"),
    ],
)
async def test_force_reimport_datasource_refused_types(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    fetch_activity_logs: ActivityLogFetcher,
    datasource_type: str,
    parent: dict[str, str] | None,
) -> None:
    """A datasource that doesn't import billing data itself is refused with a 400.

    Optscale is never called and no activity log entry is written.
    """
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "rdcmprod",
            "type": datasource_type,
            "account_id": "116522376142",
            "parent": parent,
        },
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
        json={"last_import_at": "2025-09-01"},
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": "Force import is not available for datasource 'rdcmprod' (116522376142)."
    }
    # The only upstream call is the datasource lookup on the FFC API.
    assert [str(request.url) for request in httpx_mock.get_requests()] == [
        f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}"
    ]
    assert await fetch_activity_logs() == []


@pytest.mark.parametrize(
    ("datasource", "expected"),
    [
        pytest.param({"type": "aws_cnr", "parent": None}, True, id="aws-root"),
        pytest.param({"type": "aws_cnr"}, True, id="aws-root-without-parent-key"),
        pytest.param({"type": "aws_cnr", "parent": AWS_ROOT_PARENT}, False, id="aws-linked"),
        pytest.param({"type": "azure_cnr", "parent": None}, True, id="azure-cnr-standalone"),
        pytest.param(
            {"type": "azure_cnr", "parent": AZURE_TENANT_PARENT}, True, id="azure-cnr-of-tenant"
        ),
        pytest.param({"type": "gcp_cnr", "parent": None}, True, id="gcp-cnr-standalone"),
        pytest.param(
            {"type": "gcp_cnr", "parent": GCP_TENANT_PARENT}, True, id="gcp-cnr-of-tenant"
        ),
        pytest.param({"type": "azure_tenant", "parent": None}, False, id="azure-tenant"),
        pytest.param({"type": "gcp_tenant", "parent": None}, False, id="gcp-tenant"),
        pytest.param({"type": "focus", "parent": None}, False, id="focus"),
        pytest.param({"type": "unknown", "parent": None}, False, id="unknown"),
        pytest.param({"type": "alibaba_cnr", "parent": None}, False, id="unmapped-type"),
        pytest.param({"parent": None}, False, id="missing-type"),
    ],
)
def test_is_force_import_allowed(datasource: dict[str, object], expected: bool) -> None:
    """Only AWS roots, Azure subscriptions and GCP projects qualify for a force import."""
    assert is_force_import_allowed(datasource) is expected


async def test_force_reimport_datasource_optscale_error(
    organization_factory: ModelFactory[Organization],
    test_settings: Settings,
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
):
    org = await organization_factory(
        linked_organization_id=str(uuid.uuid4()),
    )
    datasource_id = str(uuid.uuid4())
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={
            "id": datasource_id,
            "name": "AWS prod",
            "type": "aws_cnr",
            "account_id": "123456789012",
            "parent": None,
        },
    )
    httpx_mock.add_response(
        method="POST",
        url=f"{test_settings.optscale_rest_api_base_url}/schedule_imports",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=400,
    )

    response = await admin_client.post(
        f"/organizations/{org.id}/datasources/{datasource_id}/force-reimport",
    )

    assert response.status_code == 502
    assert "Error scheduling import" in response.json()["detail"]


# ==========================
# Datasource imports
# ==========================


def mock_datasource_in_organization(
    httpx_mock: HTTPXMock,
    test_settings: Settings,
    org: Organization,
    datasource_id: str,
    status_code: int = 200,
) -> None:
    """Mock the FFC API datasource lookup the imports endpoint runs as ownership pre-check."""
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/organizations/{org.linked_organization_id}/datasources/{datasource_id}",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        status_code=status_code,
        json=ffc_api_aws_cnr_datasource_detail_response_data() if status_code == 200 else None,
    )


async def test_get_datasource_imports_returns_upstream_page(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    ffc_api_datasource_import_payload_factory: Callable[..., dict[str, Any]],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
) -> None:
    """The imports endpoint returns the FFC API import runs of the datasource as a page."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    scheduled = ffc_api_datasource_import_payload_factory(
        created_at="2026-12-09T14:02:33Z", updated_at=None, state="scheduled"
    )
    completed = ffc_api_datasource_import_payload_factory()
    failed = ffc_api_datasource_import_payload_factory(
        created_at="2026-12-08T12:02:05Z",
        updated_at="2026-12-08T12:02:48Z",
        state="failed",
        state_reason="Bucket not found",
    )
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id)
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/datasources/{datasource_id}/imports?limit=50&offset=0",
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={"items": [scheduled, completed, failed], "total": 3, "limit": 50, "offset": 0},
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
    )

    assert response.status_code == 200
    # Null fields are left out of every response (`response_model_exclude_none`).
    assert response.json() == {
        "items": [
            {k: v for k, v in report_import.items() if v is not None}
            for report_import in (scheduled, completed, failed)
        ],
        "total": 3,
        "limit": 50,
        "offset": 0,
    }


async def test_get_datasource_imports_forwards_rql_and_pagination(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
) -> None:
    """The imports endpoint forwards the RQL expression and pagination to the FFC API as-is."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id)
    httpx_mock.add_response(
        method="GET",
        url=(
            f"{test_settings.optscale_ffc_api_base_url}/admin/datasources/{datasource_id}/imports"
            "?limit=5&offset=0&eq(state,failed)=&ordering(-created_at)="
        ),
        match_headers={"Secret": test_settings.optscale_cluster_secret},
        json={"items": [], "total": 412, "limit": 5, "offset": 0},
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
        "?eq(state,failed)&ordering(-created_at)&limit=5&offset=0"
    )

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 412, "limit": 5, "offset": 0}


@pytest.mark.parametrize(
    ("upstream_state", "expected_state"),
    [
        pytest.param("scheduled", DatasourceImportState.SCHEDULED, id="scheduled"),
        pytest.param("in_progress", DatasourceImportState.IN_PROGRESS, id="in_progress"),
        pytest.param("completed", DatasourceImportState.COMPLETED, id="completed"),
        pytest.param("failed", DatasourceImportState.FAILED, id="failed"),
        pytest.param("cancelled", DatasourceImportState.UNKNOWN, id="unknown"),
    ],
)
async def test_get_datasource_imports_maps_state(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    ffc_api_datasource_import_payload_factory: Callable[..., dict[str, Any]],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    upstream_state: str,
    expected_state: DatasourceImportState,
) -> None:
    """The imports endpoint maps the upstream state, falling back to `unknown`."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id)
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/datasources/{datasource_id}/imports?limit=50&offset=0",
        json={
            "items": [ffc_api_datasource_import_payload_factory(state=upstream_state)],
            "total": 1,
            "limit": 50,
            "offset": 0,
        },
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
    )

    assert response.status_code == 200
    assert response.json()["items"][0]["state"] == expected_state.value


async def test_get_datasource_imports_ignores_unknown_upstream_fields(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    ffc_api_datasource_import_payload_factory: Callable[..., dict[str, Any]],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
) -> None:
    """The imports endpoint drops fields the FFC API adds that aren't part of the schema."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id)
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/datasources/{datasource_id}/imports?limit=50&offset=0",
        json={
            "items": [ffc_api_datasource_import_payload_factory(cloud_account_id="abc")],
            "total": 1,
            "limit": 50,
            "offset": 0,
        },
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
    )

    assert response.status_code == 200
    assert "cloud_account_id" not in response.json()["items"][0]


async def test_get_datasource_imports_for_datasource_of_another_organization(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
) -> None:
    """A datasource that doesn't belong to the organization yields 404 before fetching imports."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id, status_code=404)

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
    )

    assert response.status_code == 404
    assert response.json() == {"detail": f"Datasource with ID `{datasource_id}` wasn't found."}
    assert all("/imports" not in str(request.url) for request in httpx_mock.get_requests())


async def test_get_datasource_imports_with_datasource_lookup_error(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
) -> None:
    """A non-404 failure of the ownership pre-check is surfaced as a 502."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id, status_code=500)

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
    )

    assert response.status_code == 502
    assert f"Error fetching datasource with ID {datasource_id}: 500" in response.json()["detail"]


async def test_get_datasource_imports_for_missing_organization(admin_client: AsyncClient) -> None:
    """The imports endpoint returns 404 when the organization doesn't exist."""
    org_id = "FORG-1234-5678-9012"

    response = await admin_client.get(f"/organizations/{org_id}/datasources/{uuid.uuid4()}/imports")

    assert response.status_code == 404
    assert response.json() == {"detail": f"Organization with ID `{org_id}` wasn't found."}


async def test_get_datasource_imports_for_organization_with_no_linked_organization_id(
    organization_factory: ModelFactory[Organization],
    admin_client: AsyncClient,
) -> None:
    """The imports endpoint returns 400 when the organization has no linked FFC organization."""
    org = await organization_factory(linked_organization_id=None)

    response = await admin_client.get(f"/organizations/{org.id}/datasources/{uuid.uuid4()}/imports")

    assert response.status_code == 400
    assert response.json() == {
        "detail": f"Organization {org.name} has no associated FinOps for Cloud organization."
    }


@pytest.mark.parametrize("upstream_status_code", [400, 500])
async def test_get_datasource_imports_with_ffc_api_error(
    test_settings: Settings,
    organization_factory: ModelFactory[Organization],
    httpx_mock: HTTPXMock,
    admin_client: AsyncClient,
    upstream_status_code: int,
) -> None:
    """The imports endpoint reports any FFC API error as a 502 carrying the upstream status."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))
    datasource_id = str(uuid.uuid4())
    mock_datasource_in_organization(httpx_mock, test_settings, org, datasource_id)
    httpx_mock.add_response(
        method="GET",
        url=f"{test_settings.optscale_ffc_api_base_url}/admin/datasources/{datasource_id}/imports?limit=50&offset=0",
        status_code=upstream_status_code,
        text="Unsupported filter",
    )

    response = await admin_client.get(
        f"/organizations/{org.id}/datasources/{datasource_id}/imports"
    )

    assert response.status_code == 502
    assert response.json() == {
        "detail": (
            f"Error fetching imports for datasource {datasource_id}: "
            f"{upstream_status_code} - Unsupported filter."
        )
    }


async def test_get_datasource_imports_forbidden_for_affiliate(
    organization_factory: ModelFactory[Organization],
    affiliate_client: AsyncClient,
) -> None:
    """The imports endpoint returns 403 for affiliate accounts."""
    org = await organization_factory(linked_organization_id=str(uuid.uuid4()))

    response = await affiliate_client.get(
        f"/organizations/{org.id}/datasources/{uuid.uuid4()}/imports"
    )

    assert response.status_code == 403
