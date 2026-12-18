import logging
import secrets
from datetime import UTC, datetime
from typing import Annotated, Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi_pagination import create_page
from sqlalchemy import Select

from app.activity import ActivityOperation, activity_recorder
from app.api_clients.optscale import UserDoesNotExist
from app.db.handlers import ConstraintViolationError, NotFoundError, OrganizationHandler
from app.db.models import Organization
from app.dependencies.api_clients import (
    FFCAPIClient,
    OptscaleAuthClient,
    OptscaleClient,
)
from app.dependencies.auth import AuthorizedAccountTypes
from app.dependencies.db import DBSession, OrganizationRepository
from app.dependencies.path import OrganizationId
from app.enums import AccountType, DatasourceType, OrganizationStatus
from app.openapi import examples
from app.pagination import LimitOffsetPage, LimitOffsetParams, paginate
from app.rql import OrganizationRules, RQLPassthrough, RQLQuery
from app.schemas.core import convert_model_to_schema
from app.schemas.employees import EmployeeRead
from app.schemas.organizations import (
    AdditionalAdminRequestCreate,
    DatasourceDetailRead,
    DatasourceForceReimport,
    DatasourceImportRead,
    DatasourceRead,
    OrganizationEventRead,
    OrganizationRead,
    OrganizationUpdate,
)
from app.utils import (
    get_organization_deletable_at,
    wrap_exc_in_http_response,
    wrap_http_error_in_502,
)

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get(
    "",
    response_model=LimitOffsetPage[OrganizationRead],
    responses={
        200: {
            "description": "List of Organizations",
            "content": {
                "application/json": {
                    "example": {
                        "items": [examples.ORGANIZATION_RESPONSE],
                        "total": 1,
                        "limit": 10,
                        "offset": 0,
                    },
                },
            },
        },
    },
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_organizations(
    organization_repo: OrganizationRepository,
    base_query: Select = Depends(RQLQuery(OrganizationRules())),
):
    return await paginate(organization_repo, OrganizationRead, base_query=base_query)


def validate_linked_organization_id(organization: Organization) -> str:
    if organization.linked_organization_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Organization {organization.name} has no associated FinOps for Cloud organization."
            ),
        )
    return organization.linked_organization_id


async def fetch_organization_or_404(
    organization_id: OrganizationId, organization_repo: OrganizationRepository
) -> Organization:
    try:
        return await organization_repo.get(id=organization_id)
    except NotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        ) from e


async def fetch_datasource_or_404(
    ffc_api_client: FFCAPIClient,
    linked_organization_id: str,
    datasource_id: UUID,
) -> dict[str, Any]:
    """
    Fetches a datasource of the given FinOps for Cloud organization.

    The FFC API answers 404 both when the datasource doesn't exist and when it belongs to
    another organization: both are reported as a 404 of the extension, any other FFC API
    error as a 502.
    """
    with wrap_http_error_in_502(f"Error fetching datasource with ID {datasource_id}"):
        try:
            response = await ffc_api_client.fetch_datasource_for_organization(
                organization_id=linked_organization_id,
                datasource_id=datasource_id,
            )
        except httpx.HTTPStatusError as e:
            if e.response.status_code != httpx.codes.NOT_FOUND:
                raise
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Datasource with ID `{datasource_id}` wasn't found.",
            ) from e

    return response.json()


def is_force_import_allowed(datasource: dict[str, Any]) -> bool:
    """
    Tells whether a force import can be scheduled for the given FFC API datasource.

    Only datasources that import billing data themselves qualify:

    * AWS root accounts (`aws_cnr` with no `parent`): the root reads the CUR for itself and
      its linked accounts, which carry the root as `parent` and never import on their own;
    * Azure subscriptions and GCP projects (`azure_cnr`, `gcp_cnr`), standalone or children
      of a tenant.

    Tenants don't import on their own, FOCUS data is uploaded manually and unknown types
    can't be trusted, so none of them qualifies.
    """
    datasource_type = DatasourceType(datasource.get("type"))
    if datasource_type == DatasourceType.AWS_CNR:
        return datasource.get("parent") is None
    return datasource_type in (DatasourceType.AZURE_CNR, DatasourceType.GCP_CNR)


@router.get(
    "/{organization_id}",
    response_model=OrganizationRead,
    responses={
        200: {
            "description": "Organization",
            "content": {
                "application/json": {
                    "example": examples.ORGANIZATION_RESPONSE,
                }
            },
        },
    },
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_organization_by_id(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    ffc_api_client: FFCAPIClient,
):
    if organization.status == OrganizationStatus.DELETED:
        # The organization no longer exists in Optscale, so there are no expenses to fetch
        return convert_model_to_schema(OrganizationRead, organization)

    linked_organization_id = validate_linked_organization_id(organization)
    with wrap_http_error_in_502(f"Error fetching datasources for organization {organization.name}"):
        response = await ffc_api_client.fetch_expenses_for_organization(
            organization_id=linked_organization_id,
        )

    expenses = response.json()
    return convert_model_to_schema(OrganizationRead, organization, expenses_info=expenses)


@router.get(
    "/{organization_id}/datasources",
    response_model=LimitOffsetPage[DatasourceRead],
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_datasources_by_organization_id(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    ffc_api_client: FFCAPIClient,
    params: Annotated[LimitOffsetParams, Depends()],
    rql: Annotated[str | None, Depends(RQLPassthrough())],
):
    linked_organization_id = validate_linked_organization_id(organization)

    with wrap_http_error_in_502(f"Error fetching datasources for organization {organization.name}"):
        response = await ffc_api_client.fetch_datasources_for_organization(
            organization_id=linked_organization_id,
            limit=params.limit,
            offset=params.offset,
            rql=rql,
        )

    datasources = response.json()
    return create_page(
        [DatasourceRead(**datasource) for datasource in datasources["items"]],
        params=params,
        total=datasources["total"],
    )


@router.get(
    "/{organization_id}/datasources/{datasource_id}",
    response_model=DatasourceDetailRead,
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_datasource_by_id(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    datasource_id: UUID,
    ffc_api_client: FFCAPIClient,
):
    linked_organization_id = validate_linked_organization_id(organization)
    datasource = await fetch_datasource_or_404(
        ffc_api_client, linked_organization_id, datasource_id
    )
    return DatasourceDetailRead(**datasource)


@router.post(
    "/{organization_id}/datasources/{datasource_id}/force-reimport",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        400: {
            "description": (
                "The organization has no linked FinOps for Cloud organization, the datasource "
                "doesn't import billing data itself (only AWS root accounts, Azure "
                "subscriptions and GCP projects can be force-imported), or another import "
                "is already scheduled or in progress for the datasource"
            ),
            "content": {
                "application/json": {
                    "examples": {
                        "not_available": {
                            "summary": "Datasource type can't be force-imported",
                            "value": examples.DATASOURCE_FORCE_REIMPORT_NOT_AVAILABLE_RESPONSE,
                        },
                        "already_scheduled": {
                            "summary": "Another import is already scheduled or in progress",
                            "value": examples.DATASOURCE_FORCE_REIMPORT_ALREADY_SCHEDULED_RESPONSE,
                        },
                    },
                }
            },
        },
    },
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN))],
)
async def force_reimport_datasource(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    datasource_id: UUID,
    optscale_client: OptscaleClient,
    ffc_api_client: FFCAPIClient,
    db_session: DBSession,
    data: DatasourceForceReimport | None = None,
):
    linked_organization_id = validate_linked_organization_id(organization)
    import_from = (data or DatasourceForceReimport()).import_from_timestamp
    datasource = await fetch_datasource_or_404(
        ffc_api_client, linked_organization_id, datasource_id
    )
    # Checked before the activity recorder: a refused re-import calls no Optscale API and
    # leaves no activity log entry.
    if not is_force_import_allowed(datasource):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Force import is not available for datasource "
                f"'{datasource['name']}' ({datasource['account_id']})."
            ),
        )

    async with activity_recorder(
        db_session,
        "organization.datasource_reimported",
        (
            f"Datasource '{datasource['name']}' ({datasource['account_id']}) re-import triggered "
            f"for organization '{organization.name}' ({organization.id})."
        ),
    ):
        with wrap_http_error_in_502(
            f"Error scheduling import of cloud account with ID {datasource_id}"
        ):
            response = await optscale_client.force_reimport_datasource(
                datasource_id, import_from=import_from
            )

        # Optscale schedules nothing when the datasource already has an import queued or running.
        if not response.json().get("report_imports"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Another import is already scheduled or in progress for this datasource.",
            )


@router.get(
    "/{organization_id}/datasources/{datasource_id}/imports",
    response_model=LimitOffsetPage[DatasourceImportRead],
    responses={
        200: {
            "description": "Billing report import runs of the datasource, most recent first",
            "content": {
                "application/json": {
                    "example": examples.DATASOURCE_IMPORTS_RESPONSE,
                }
            },
        },
    },
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_datasource_imports(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    datasource_id: UUID,
    ffc_api_client: FFCAPIClient,
    params: Annotated[LimitOffsetParams, Depends()],
    rql: Annotated[str | None, Depends(RQLPassthrough())],
):
    linked_organization_id = validate_linked_organization_id(organization)

    # The FFC API imports endpoint ignores the organization in the path: look the datasource
    # up through the organization first so the 404 contract matches the detail endpoint.
    await fetch_datasource_or_404(ffc_api_client, linked_organization_id, datasource_id)

    with wrap_http_error_in_502(f"Error fetching imports for datasource {datasource_id}"):
        response = await ffc_api_client.fetch_imports_for_datasource(
            datasource_id=datasource_id,
            limit=params.limit,
            offset=params.offset,
            rql=rql,
        )

    imports = response.json()
    return create_page(
        [DatasourceImportRead(**report_import) for report_import in imports["items"]],
        params=params,
        total=imports["total"],
    )


@router.get(
    "/{organization_id}/events",
    response_model=LimitOffsetPage[OrganizationEventRead],
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_events_by_organization_id(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    ffc_api_client: FFCAPIClient,
    params: Annotated[LimitOffsetParams, Depends()],
    rql: Annotated[str | None, Depends(RQLPassthrough())],
):
    linked_organization_id = validate_linked_organization_id(organization)

    with wrap_http_error_in_502(f"Error fetching events for organization {organization.name}"):
        response = await ffc_api_client.fetch_events_for_organization(
            organization_id=linked_organization_id,
            limit=params.limit,
            offset=params.offset,
            rql=rql,
        )

    events = response.json()
    return create_page(
        [OrganizationEventRead(**event) for event in events["items"]],
        params=params,
        total=events["total"],
    )


@router.get(
    "/{organization_id}/employees",
    response_model=LimitOffsetPage[EmployeeRead],
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN, AccountType.OPERATIONS))],
)
async def get_employees_by_organization_id(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    ffc_api_client: FFCAPIClient,
    params: Annotated[LimitOffsetParams, Depends()],
    rql: Annotated[str | None, Depends(RQLPassthrough())],
):
    linked_organization_id = validate_linked_organization_id(organization)
    with wrap_http_error_in_502(f"Error fetching employees for organization {organization.name}"):
        response = await ffc_api_client.fetch_users_for_organization(
            linked_organization_id,
            limit=params.limit,
            offset=params.offset,
            rql=rql,
        )

    users = response.json()
    return create_page(
        [
            EmployeeRead(
                id=user["id"],
                email=user["auth_user"]["email"],
                display_name=user["name"],
                created_at=user["created_at"],
                last_login=user["auth_user"]["last_login"],
                roles_count=user["roles"] + 1,  # optscale omits member role
                roles=user["auth_user"]["assignments"],
            )
            for user in users["items"]
        ],
        params=params,
        total=users["total"],
    )


@router.post(
    "/{organization_id}/employees/{user_id}/make-admin",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN))],
)
async def make_organization_user_admin(
    organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    user_id: UUID,
    optscale_auth_client: OptscaleAuthClient,
    optscale_client: OptscaleClient,
    db_session: DBSession,
):
    user = None
    with wrap_http_error_in_502("Error fetching employee from FinOps for Cloud"):
        # check user exists in optscale
        response = await optscale_client.fetch_user_by_id(user_id)
        user = response.json()
    with wrap_http_error_in_502("Error making employee admin in FinOps for Cloud"):
        async with activity_recorder(
            db_session,
            "user.promoted_to_admin",
            (
                f"User '{user['name']}' ({user_id}) promoted to admin for the "
                f"organization '{organization.name}' ({organization.id})."
            ),
        ):
            # assign admin role of current organization to the user
            await optscale_auth_client.make_user_admin(
                organization.linked_organization_id,  # type: ignore
                user["auth_user_id"],
            )


@router.put(
    "/{organization_id}",
    response_model=OrganizationRead,
    responses={
        200: {
            "description": "Organization",
            "content": {
                "application/json": {
                    "example": examples.ORGANIZATION_UPDATE_RESPONSE,
                }
            },
        },
    },
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN))],
)
async def update_organization(
    db_organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    organization_repo: OrganizationRepository,
    optscale_client: OptscaleClient,
    db_session: DBSession,
    data: OrganizationUpdate,
):
    async with activity_recorder(
        db_session,
        "organization.updated",
        f"Organization '{db_organization.name}' ({db_organization.id}) updated.",
    ):
        return await _update_organization(db_organization, organization_repo, optscale_client, data)


async def _update_organization(
    db_organization: Organization,
    organization_repo: OrganizationHandler,
    optscale_client: OptscaleClient,
    data: OrganizationUpdate,
) -> OrganizationRead:
    original_external_id = db_organization.operations_external_id
    external_id_changed = (
        data.operations_external_id is not None
        and original_external_id != data.operations_external_id
    )
    name_changed = data.name is not None and db_organization.name != data.name

    if name_changed and db_organization.linked_organization_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Organization {db_organization.name} has no associated "
                "FinOps for Cloud organization."
            ),
        )

    if external_id_changed:
        # If the external ID is changed, we need to first change it in the DB as there is a unique
        # constraint on it and if it fails, then we can immediately return an error response and not
        # even make an API call to Optscale

        with wrap_exc_in_http_response(
            ConstraintViolationError,
            "An organization with the same operations_external_id already exists.",
        ):
            db_organization = await organization_repo.update(
                db_organization,
                {"operations_external_id": data.operations_external_id},
            )

    if not name_changed or data.name is None:
        return convert_model_to_schema(OrganizationRead, db_organization)

    # If the name has changed, we need to first change it in Optscale as this API call can fail
    # and change it in the DB only if the API call is successful

    try:
        linked_organization_id = validate_linked_organization_id(db_organization)
        await optscale_client.update_organization_name(
            linked_organization_id,
            data.name,
        )
    except httpx.HTTPStatusError as e:
        if external_id_changed:
            await organization_repo.update(
                db_organization,
                {"operations_external_id": original_external_id},
            )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "Error changing the organization's name in FinOps for Cloud: "
                f"{e.response.status_code} - {e.response.text}."
            ),
        ) from e

    # The name change on the optscale side was successful, so we can now update the name in the DB
    db_organization = await organization_repo.update(db_organization, {"name": data.name})

    return convert_model_to_schema(OrganizationRead, db_organization)


@router.delete(
    "/{organization_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN))],
)
async def delete_organization_by_id(
    db_organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    organization_repo: OrganizationRepository,
    optscale_client: OptscaleClient,
    db_session: DBSession,
):
    if db_organization.status == OrganizationStatus.DELETED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Organization {db_organization.name} is already deleted.",
        )

    if db_organization.status != OrganizationStatus.TERMINATED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only terminated organization can be deleted.",
        )

    deletable_at = get_organization_deletable_at(db_organization.terminated_at)  # type: ignore

    if datetime.now(UTC) < deletable_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"The organization {db_organization.name} cannot be deleted "
                f"before {deletable_at.strftime('%B %-d, %Y')}."
            ),
        )

    with wrap_http_error_in_502(
        f"Error deleting organization {db_organization.linked_organization_id} in FinOps for Cloud."
    ):
        await optscale_client.delete_organization(
            organization_id=db_organization.linked_organization_id,  # type: ignore
        )
    async with activity_recorder(
        db_session,
        "organization.deleted",
        f"Organization '{db_organization.name}' ({db_organization.id}) deleted.",
    ):
        await organization_repo.delete(db_organization)


@router.post(
    "/{organization_id}/add-admin",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(AuthorizedAccountTypes(AccountType.ADMIN))],
)
async def add_additional_admin(
    db_organization: Annotated[Organization, Depends(fetch_organization_or_404)],
    optscale_client: OptscaleClient,
    optscale_auth_client: OptscaleAuthClient,
    ffc_api_client: FFCAPIClient,
    db_session: DBSession,
    data: AdditionalAdminRequestCreate,
) -> None:
    """
    This endpoint adds additional admins to FinOps for Cloud.
    If the user to be added as an admin does not exist, it will be created and added to
    the given organization's id, and the reset flow will also be triggered
    to allow the user to set a new password.

    The request is recorded in the Activity Log as one operation per organization and
    email: a failed request leaves the entry in progress, with a note saying what failed,
    and the request that succeeds completes it.
    """
    new_user_created = False
    if db_organization.status == OrganizationStatus.DELETED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot add administrator: organization {db_organization.name} is deleted.",
        )
    # Durable: a failed request rolls back, but the entry and its notes must stay to show
    # what was left behind in FinOps for Cloud.
    operation = ActivityOperation(
        db_session,
        key=f"add-admin:{db_organization.id}:{data.email.lower()}",
        action="organization.admin_added",
        message=(
            f"Adding '{data.display_name}' ({data.email}) as admin of '{db_organization.name}'."
        ),
        durable=True,
    )
    async with operation.attempt():
        # fetch user by email
        with wrap_http_error_in_502("Error checking or creating user in FinOps for Cloud"):
            try:
                response = await optscale_auth_client.get_existing_user_info(data.email)
                user_data = response.json()["user_info"]
            except UserDoesNotExist:
                response = await ffc_api_client.create_user(
                    email=data.email,
                    display_name=data.display_name,
                    password=secrets.token_urlsafe(128),
                )

                logger.info(f"User {data.display_name} - {data.email} created in FinOps for Cloud.")
                new_user_created = True
                user_data = response.json()
        user_id = user_data["id"]
        linked_organization_id = db_organization.linked_organization_id
        if new_user_created:
            await operation.note(f"FinOps for Cloud user {user_id} ({data.email}) created.")
        else:
            await operation.note(f"FinOps for Cloud user {user_id} ({data.email}) already exists.")

        with wrap_http_error_in_502(
            f"Error Adding Employee {data.display_name} "
            f"to FinOps for Cloud Organization {db_organization.name}."
        ):
            response = await optscale_client.create_org_employee(
                organization_id=linked_organization_id,  # type: ignore
                user_id=user_id,
                name=data.display_name,
            )
        if response.status_code == httpx.codes.CONFLICT:
            await operation.note(
                f"User {user_id} is already an employee of FinOps for Cloud organization "
                f"{linked_organization_id}."
            )
        else:
            await operation.note(
                f"User {user_id} added as employee of FinOps for Cloud organization "
                f"{linked_organization_id}."
            )

        with wrap_http_error_in_502(
            f"Error Promoting User {data.display_name} "
            f"to Admin in FinOps for Cloud {db_organization.name}."
        ):
            # promote the new user to admin
            await optscale_auth_client.make_user_admin(
                organization_id=linked_organization_id,  # type: ignore
                user_id=user_id,
            )
        await operation.note(
            f"User {user_id} made admin of FinOps for Cloud organization {linked_organization_id}."
        )

        if new_user_created:
            # start the reset password processes for the new created user
            with wrap_http_error_in_502(
                "Error resetting the password for employee in FinOps for Cloud"
            ):
                await optscale_client.reset_password(data.email)
            await operation.note(f"Password reset email sent to {data.email}.")

        logger.info(
            f"The user {data.display_name} - {data.email} has been successfully added as "
            f"admin to the organization {db_organization.id} ."
        )
        await operation.complete(
            f"'{data.display_name}' ({data.email}) added as admin of "
            f"'{db_organization.name}' ({db_organization.id}). Reason: {data.notes}"
        )
