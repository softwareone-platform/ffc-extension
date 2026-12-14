import enum


@enum.unique
class ActorType(enum.StrEnum):
    USER = "user"
    SYSTEM = "system"
    APP = "app"


@enum.unique
class EntitlementStatus(enum.StrEnum):
    NEW = "new"
    ACTIVE = "active"
    TERMINATED = "terminated"
    DELETED = "deleted"


@enum.unique
class SystemStatus(enum.StrEnum):
    ACTIVE = "active"
    DISABLED = "disabled"
    DELETED = "deleted"


@enum.unique
class UserStatus(enum.StrEnum):
    DRAFT = "draft"
    ACTIVE = "active"
    DISABLED = "disabled"
    DELETED = "deleted"


@enum.unique
class AccountUserStatus(enum.StrEnum):
    INVITED = "invited"
    INVITATION_EXPIRED = "invitation-expired"
    ACTIVE = "active"
    DELETED = "deleted"


@enum.unique
class AccountType(enum.StrEnum):
    ADMIN = "admin"
    OPERATIONS = "operations"
    AFFILIATE = "affiliate"


@enum.unique
class AccountStatus(enum.StrEnum):
    ACTIVE = "active"
    DISABLED = "disabled"
    DELETED = "deleted"


@enum.unique
class AccountIntegration(enum.StrEnum):
    AWS = "aws"
    GOOGLE = "google"
    MICROSOFT = "microsoft"
    SOFTWAREONE = "softwareone"


@enum.unique
class DatasourceType(enum.StrEnum):
    AWS_CNR = "aws_cnr"
    AZURE_CNR = "azure_cnr"
    AZURE_TENANT = "azure_tenant"
    GCP_TENANT = "gcp_tenant"
    GCP_CNR = "gcp_cnr"
    FOCUS = "focus"
    UNKNOWN = "unknown"

    @classmethod
    def _missing_(cls, value):
        return cls.UNKNOWN


@enum.unique
class DatasourceImportStatus(enum.StrEnum):
    COMPLETED = "completed"
    FAILED = "failed"
    UNKNOWN = "unknown"


@enum.unique
class DatasourceImportState(enum.StrEnum):
    """State of a single billing report import run, as reported by the FFC API."""

    SCHEDULED = "scheduled"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    UNKNOWN = "unknown"

    @classmethod
    def _missing_(cls, value):
        # A new upstream state must not break the imports tab.
        return cls.UNKNOWN


@enum.unique
class AwsAccountType(enum.StrEnum):
    MEMBER = "member"
    MANAGEMENT_STANDALONE = "management_standalone"


@enum.unique
class AwsAuthenticationType(enum.StrEnum):
    ASSUMED_ROLE = "assumed_role"
    ACCESS_KEY = "access_key"


@enum.unique
class AwsExportType(enum.StrEnum):
    LEGACY_CUR_EXPORT = "legacy_cur_export"
    STANDARD_DATA_EXPORT = "standard_data_export"


@enum.unique
class EventLevel(enum.StrEnum):
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"
    UNKNOWN = "UNKNOWN"

    @classmethod
    def _missing_(cls, value):
        return cls.UNKNOWN


@enum.unique
class OrganizationStatus(enum.StrEnum):
    ACTIVE = "active"
    TERMINATED = "terminated"
    DELETED = "deleted"


@enum.unique
class TerminationReason(enum.StrEnum):
    MISSING_FEATURES = "missing_features"
    TOO_COMPLEX = "too_complex"
    COST_OR_PRICING = "cost_or_pricing"
    DATA_ACCURACY = "data_accuracy"
    SWITCHING_TOOL = "switching_tool"
    NEED_ENDED = "need_ended"
    INTERNAL_CHANGES = "internal_changes"
    UNSATISFACTORY_SUPPORT = "unsatisfactory_support"
    OTHER = "other"


@enum.unique
class TagType(enum.StrEnum):
    USER = "user"
    ORGANIZATION = "organization"
    DATA_SOURCE = "data_source"


@enum.unique
class ActivityStatus(enum.StrEnum):
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    ABANDONED = "abandoned"


@enum.unique
class NoteType(enum.StrEnum):
    INFO = "info"
    ERROR = "error"
