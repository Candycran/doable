from sqlalchemy import create_engine

from app.config import Settings


def make_engine(settings: Settings):
    return create_engine(
        settings.database_url.get_secret_value(),
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        hide_parameters=True,
        connect_args={"connect_timeout": 5, "options": "-c statement_timeout=10000"},
    )


def session_for(engine):
    from app.sync_publication import PublicationSession

    return PublicationSession(engine, expire_on_commit=False)
