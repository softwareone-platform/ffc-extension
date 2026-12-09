from urllib.parse import parse_qs, quote, unquote

from fastapi import Request
from requela import FieldRule, ModelRQLRules, RelationshipRule, RequelaError
from sqlalchemy.sql.selectable import Select

from app.db.models import (
    Account,
    AccountUser,
    ActivityLog,
    ActivityNote,
    Actor,
    ChangeRecord,
    ClientAccount,
    DatasourceExpense,
    Entitlement,
    Organization,
    System,
    User,
)
from app.utils import wrap_exc_in_http_response


class ActorRules(ModelRQLRules):
    __model__ = Actor

    id = FieldRule()
    name = FieldRule()
    type = FieldRule()


class TimestampMixin:
    created_at = FieldRule(alias="events.created.at")
    updated_at = FieldRule(alias="events.updated.at")
    deleted_at = FieldRule(alias="events.deleted.at")


class AuditableMixin(TimestampMixin):
    created_by = RelationshipRule(alias="events.created.by", rules=ActorRules())
    updated_by = RelationshipRule(alias="events.updated.by", rules=ActorRules())
    deleted_by = RelationshipRule(alias="events.deleted.by", rules=ActorRules())


class AccountRules(ModelRQLRules, AuditableMixin):
    __model__ = Account

    id = FieldRule()
    name = FieldRule()
    external_id = FieldRule()
    type = FieldRule()
    status = FieldRule()


class UserAccountRules(ModelRQLRules, AuditableMixin):
    __model__ = AccountUser
    accounts = RelationshipRule(rules=AccountRules())


class UserRules(ModelRQLRules, AuditableMixin):
    __model__ = User

    id = FieldRule()
    name = FieldRule()
    email = FieldRule()
    status = FieldRule()
    user_accounts = RelationshipRule(rules=UserAccountRules())


class SystemRules(ModelRQLRules, AuditableMixin):
    __model__ = System

    id = FieldRule()
    external_id = FieldRule()
    owner = RelationshipRule(rules=AccountRules())
    status = FieldRule()


class ClientAccountRules(ModelRQLRules):
    __model__ = ClientAccount

    id = FieldRule()
    name = FieldRule()
    external_id = FieldRule()


class OrganizationRules(ModelRQLRules, AuditableMixin):
    __model__ = Organization

    id = FieldRule()
    name = FieldRule()
    currency = FieldRule()
    billing_currency = FieldRule()
    status = FieldRule()
    operations_external_id = FieldRule()
    linked_organization_id = FieldRule()
    client_account = RelationshipRule(alias="client", rules=ClientAccountRules())
    terminated_at = FieldRule(alias="events.terminated.at")
    terminated_by = RelationshipRule(alias="events.terminated.by", rules=ActorRules())


class EntitlementRules(ModelRQLRules, AuditableMixin):
    __model__ = Entitlement

    id = FieldRule()
    name = FieldRule()
    datasource_id = FieldRule()
    affiliate_external_id = FieldRule()
    linked_datasource_id = FieldRule()
    linked_datasource_type = FieldRule()
    linked_datasource_name = FieldRule()
    owner = RelationshipRule(rules=AccountRules())
    status = FieldRule()
    redeemed_by = RelationshipRule(rules=OrganizationRules(), alias="events.redeemed.by")
    redeemed_at = FieldRule(alias="events.redeemed.at")
    terminated_by = RelationshipRule(rules=ActorRules(), alias="events.terminated.by")
    terminated_at = FieldRule(alias="events.terminated.at")


class DatasourceExpenseRules(ModelRQLRules, AuditableMixin):
    __model__ = DatasourceExpense

    datasource_id = FieldRule()
    linked_datasource_id = FieldRule()
    day = FieldRule()
    month = FieldRule()
    year = FieldRule()
    expenses = FieldRule()
    total_expenses = FieldRule()
    organization = RelationshipRule(rules=OrganizationRules())


class ChangeRecordRule(ModelRQLRules):
    __model__ = ChangeRecord
    object_id = FieldRule()
    object_type = FieldRule()


class ActivityNoteRules(ModelRQLRules):
    __model__ = ActivityNote

    message = FieldRule()
    type = FieldRule()
    recorded_at = FieldRule(alias="events.recorded.at")
    # Plain fields instead of `recorded_by = RelationshipRule(rules=ActorRules())`: notes are
    # only filterable inside `any(notes, ...)`, where requela cannot follow a nested
    # relationship.
    recorded_by_id = FieldRule(alias="events.recorded.by.id")
    recorded_by_type = FieldRule(alias="events.recorded.by.type")


class ActivityLogRules(ModelRQLRules):
    __model__ = ActivityLog

    id = FieldRule()
    action = FieldRule()
    message = FieldRule()
    status = FieldRule()
    operation_key = FieldRule()
    recorded_at = FieldRule(alias="events.recorded.at")
    recorded_by = RelationshipRule(alias="events.recorded.by", rules=ActorRules())
    changes = RelationshipRule(rules=ChangeRecordRule())
    notes = RelationshipRule(rules=ActivityNoteRules())


def get_rql_expression_from_querystring(querystring: str) -> str | None:
    qs = quote(querystring, safe="/&()=_.-~:,")  # make sure we can decode datetime
    parsed = parse_qs(qs, keep_blank_values=True)
    rql_tokens = [k for k, v in parsed.items() if v == [""]]
    rql_expression = "&".join(rql_tokens)

    return unquote(rql_expression) if rql_expression else None


class RQLQuery:
    def __init__(self, rules: ModelRQLRules):
        self.rules = rules

    def __call__(self, request: Request) -> Select | None:
        rql_expression = get_rql_expression_from_querystring(request.scope["query_string"].decode())
        if not rql_expression:
            return None

        with wrap_exc_in_http_response(RequelaError):
            return self.rules.build_query(rql_expression)


class RQLPassthrough:
    """
    Extract the raw RQL expression from the request query string so it can be
    forwarded as-is to upstream APIs that also speak RQL.
    """

    def __call__(self, request: Request) -> str | None:
        return get_rql_expression_from_querystring(request.scope["query_string"].decode())
