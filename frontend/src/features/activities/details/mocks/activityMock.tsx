import { ActivityLogDetailRead } from "~api/ffc-api-model/types.gen";

export const activity: ActivityLogDetailRead = {
  id: "asdasdaa",
  events: {
    recorded: {
      at: new Date().toISOString(),
      by: {
        id: "user-id",
        name: "user-name",
        type: "user",
      },
    },
  },
  action: "mocked.action",
  message: "mocked.message",
  status: "completed",
  changes: [
    {
      object_id: "mocked-object-id",
      object_type: "mocked-object-type",
      before: null,
      after: {
        id: "123",
        name: "mocked-name",
        test: 122,
        nested: {
          id: "nested-id",
          name: "nested-name",
        },
      },
      recorded_at: new Date().toISOString(),
    },
    {
      object_id: "mocked-object-id-2",
      object_type: "mocked-object-type-2",
      before: {
        id: "126",
        test: 126,
        nested: {
          id: "nested-id",
          name: "nested-name",
        },
      },
      after: {
        id: "123",
        test: 122,
        name: "mocked-name-mocked-name-mocked-name-mocked-name-mocked-name-mocked-name",
        nested: {
          id: "nested-id",
          name: "nested-name",
        },
        events: {
          recorded: {
            at: "2026-06-10T08:40:24.691381Z",
            by: {
              id: "FUSR-4500-3437",
              type: "user",
              name: "Michal Zielonka",
            },
          },
        },
        action: "organization.admin_added",
        message:
          "'MZ Admin Test 17' (michal+ffc_test_add_admin_17@webstars.pl) added as admin of 'SoftwareOne (Test Environment)' (FORG-4801-6958-2949). Reason: Add user as admin",
        status: "completed",
        operation_key: "add-admin:FORG-4801-6958-2949:michal+ffc_test_add_admin_17@webstars.pl",
      },
      recorded_at: new Date().toISOString(),
    },
    {
      object_id: "mocked-object-id-2",
      object_type: "mocked-object-type-2",
      before: {
        id: "123",
        name: "mocked-name",
        test: 122,
        nested: {
          id: "nested-id",
          name: "nested-name",
        },
      },
      after: null,
      recorded_at: new Date().toISOString(),
    },
  ],
};
