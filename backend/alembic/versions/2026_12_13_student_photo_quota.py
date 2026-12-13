"""Reduce the upload quota for students without touching photo records."""

from alembic import op

revision = "studentquota001"
down_revision = "coreatlas001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "UPDATE users SET photo_quota = 10 "
        "WHERE participant_kind = 'ESTUDANTE' AND photo_quota <> 10"
    )


def downgrade() -> None:
    # Previous per-user quotas cannot be reconstructed from the new values.
    # Leave those quotas as configured instead of silently increasing them.
    pass
