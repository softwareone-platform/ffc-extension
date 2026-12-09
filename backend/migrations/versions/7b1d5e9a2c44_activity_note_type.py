"""activity_note_type

Add the type (info / error) of an activity note. Existing notes that say that an
operation did not complete become `error`, every other one stays `info`.

Revision ID: 7b1d5e9a2c44
Revises: 3af301bfcb4b
Create Date: 2026-12-09 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7b1d5e9a2c44'
down_revision: Union[str, None] = '3af301bfcb4b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    note_type = sa.Enum('info', 'error', name='notetype')
    note_type.create(op.get_bind(), checkfirst=True)
    op.add_column(
        'activity_notes',
        sa.Column('type', note_type, server_default='info', nullable=False),
    )

    # The notes written by a failed attempt, by `abandon()` callers that used this wording
    # and by the abandon sweep of `cleanup-activity-logs`.
    op.execute(
        """
        UPDATE activity_notes
           SET type = 'error'
         WHERE message LIKE 'Attempt failed:%'
            OR message LIKE 'Abandoned:%'
        """
    )


def downgrade() -> None:
    op.drop_column('activity_notes', 'type')
    sa.Enum(name='notetype').drop(op.get_bind(), checkfirst=True)
