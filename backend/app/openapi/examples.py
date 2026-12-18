EVENTS = {
    "created": {
        "at": "2025-06-17T13:08:34.604204Z",
        "by": {"id": "FUSR-1234-5678", "type": "user", "name": "John Doe"},
    },
    "updated": {
        "at": "2025-07-04T11:00:00.171644Z",
        "by": {"id": "FUSR-1234-5678", "type": "user", "name": "John Doe"},
    },
}

ACCOUNT_RESPONSE = {
    "id": "FACC-5810-4583",
    "name": "IBM",
    "external_id": "A-1234",
    "type": "affiliate",
    "status": "active",
    "stats": {"entitlements": {"new": 0, "redeemed": 0, "terminated": 0}},
    "events": EVENTS,
}
ACCOUNT_UPDATE_RESPONSE = ACCOUNT_RESPONSE.copy()
ACCOUNT_UPDATE_RESPONSE["name"] = "ibm"


ORGANIZATION_RESPONSE = {
    "id": "FORG-7282-7898-3733",
    "linked_organization_id": "204a8397-ee26-4cf9-ac4b-1676d3f3acdd",
    "name": "Red Hat",
    "operations_external_id": "AGR-1234-5678-9012",
    "currency": "USD",
    "billing_currency": "EUR",
    "status": "active",
    "client": {
        "id": "FCAC-1234-5678",
        "name": "Red Hat Inc.",
        "external_id": "ACC-1234-5678",
        "icon": "/v1/accounts/ACC-1234-5678/icon",
    },
    "events": EVENTS,
}

ORGANIZATION_UPDATE_RESPONSE = ORGANIZATION_RESPONSE.copy()
ORGANIZATION_UPDATE_RESPONSE["name"] = "red hat"

# Null fields are left out of every response (`response_model_exclude_none`), so a scheduled
# run has no `updated_at` and only a failed run carries a `state_reason`.
DATASOURCE_IMPORTS_RESPONSE = {
    "items": [
        {
            "id": "239f6e66-e1bc-48c0-96b9-d4f892dfb34d",
            "created_at": "2026-12-09T14:02:33Z",
            "state": "scheduled",
        },
        {
            "id": "8072c416-a69a-4742-94f4-165d4f4f313f",
            "created_at": "2026-12-09T12:02:21Z",
            "updated_at": "2026-12-09T12:04:10Z",
            "state": "completed",
        },
        {
            "id": "c1d0a4f2-3b9e-4d6a-8f1c-5e2b7a9d0c3f",
            "created_at": "2026-12-08T12:02:05Z",
            "updated_at": "2026-12-08T12:02:48Z",
            "state": "failed",
            "state_reason": "Bucket not found",
        },
    ],
    "total": 412,
    "limit": 5,
    "offset": 0,
}

DATASOURCE_FORCE_REIMPORT_NOT_AVAILABLE_RESPONSE = {
    "detail": "Force import is not available for datasource 'demo' (000000000000).",
}

DATASOURCE_FORCE_REIMPORT_ALREADY_SCHEDULED_RESPONSE = {
    "detail": "Another import is already scheduled or in progress for this datasource.",
}

USER_RESPONSE = {
    "name": "Fred Nerk",
    "email": "fred.nerk@example.com",
    "events": EVENTS,
    "id": "FUSR-9876-5431",
    "status": "active",
}


ME_RESPONSE = {
    "account": {
        "id": "FACC-5810-4583",
        "name": "IBM",
        "external_id": "ACC-1234",
        "type": "affiliate",
    },
    "user": {
        "name": "Fred Nerk",
        "email": "fred.nerk@example.com",
        "id": "FUSR-9876-5431",
        "external_id": "USR-0000-1122",
    },
}
