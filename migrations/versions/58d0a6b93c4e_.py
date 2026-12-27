"""Save interactive and automatic translation preferences separately per profile."""

from alembic import op
import sqlalchemy as sa

revision = '58d0a6b93c4e'
down_revision = '3b8e5d1a7f20'
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = sa.inspect(op.get_bind()).get_columns('table_languages_profiles')
    for name in ('preferTranslation', 'autoTranslateFirst'):
        if not any(column['name'] == name for column in columns):
            op.add_column('table_languages_profiles', sa.Column(
                name, sa.Boolean(), nullable=False, server_default=sa.false(),
            ))


def downgrade() -> None:
    with op.batch_alter_table('table_languages_profiles') as batch:
        batch.drop_column('autoTranslateFirst')
        batch.drop_column('preferTranslation')
