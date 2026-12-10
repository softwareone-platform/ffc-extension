import type { ActivityLogDetailRead, ActivityNoteRead, ChangeRecordRead } from "~api/ffc-api-model";

export function makeChangeRecord(overrides: Partial<ChangeRecordRead> = {}): ChangeRecordRead {
  return {
    object_type: "Organization",
    object_id: "org-1",
    before: null,
    after: { id: "org-1", name: "Org One" },
    recorded_at: "2026-01-15T10:00:00Z",
    ...overrides,
  };
}

export function makeActivityNote(overrides: Partial<ActivityNoteRead> = {}): ActivityNoteRead {
  return {
    events: {
      recorded: {
        at: "2026-01-15T10:00:00Z",
        by: { id: "usr-1", type: "user", name: "Jane Doe" },
      },
    },
    message: "User created.",
    type: "info",
    ...overrides,
  };
}

export function makeActivity(
  overrides: Partial<ActivityLogDetailRead> = {},
): ActivityLogDetailRead {
  return {
    id: "act-1",
    action: "create_organization",
    message: "Organization created",
    status: "completed",
    events: {
      recorded: {
        at: "2026-01-15T10:00:00Z",
        by: { id: "usr-1", type: "user", name: "Jane Doe" },
      },
    },
    changes: [makeChangeRecord()],
    ...overrides,
  };
}
