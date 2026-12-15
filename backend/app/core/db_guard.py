"""Database target guard for Smart Panchayat AI.

This module uses the Python standard library only. That lets a caller inspect
or validate the target *before* SQLAlchemy and a database driver are loaded.

It blocks these cases:

* a staging or production start with no ``DATABASE_URL``;
* a network database whose host is not the pinned ``EXPECTED_DATABASE_HOST``;
* a Supabase project whose reference is on the forbidden list;
* a Supabase project that does not match ``EXPECTED_SUPABASE_PROJECT_REF``.

It never logs, prints or returns a password.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import unquote, urlparse

# Environments that must point at an explicit, pinned database.
STRICT_ENVIRONMENTS = frozenset({"staging", "production"})

SUPABASE_HOST_SUFFIXES = (
    ".supabase.co",
    ".supabase.com",
    ".pooler.supabase.com",
)

_DRIVER_PREFIXES = (
    "postgresql+psycopg2://",
    "postgresql+psycopg://",
    "postgres://",
)

# Supabase project references are short lowercase alphanumeric strings.
_PROJECT_REF_RE = re.compile(r"^[a-z0-9]{8,40}$")

KIND_MISSING = "missing"
KIND_SQLITE = "sqlite"
KIND_POSTGRESQL = "postgresql"
KIND_UNSUPPORTED = "unsupported"


class DatabaseTargetError(RuntimeError):
    """Raised when a database target is missing, unpinned or forbidden."""


@dataclass(frozen=True)
class DatabaseTarget:
    """Parsed database target. Holds no password."""

    kind: str
    host: str | None = None
    port: int | None = None
    database: str | None = None
    project_ref: str | None = None
    is_supabase: bool = False

    def describe(self) -> str:
        """Return a one-line description with no password."""
        if self.kind == KIND_MISSING:
            return "no DATABASE_URL"
        if self.kind == KIND_SQLITE:
            return f"sqlite:{self.database or ':memory:'}"
        if self.kind == KIND_UNSUPPORTED:
            return "unsupported database URL"
        port = f":{self.port}" if self.port else ""
        ref = f" project_ref={self.project_ref}" if self.project_ref else ""
        return f"{self.kind}://{self.host or '?'}{port}/{self.database or '?'}{ref}"


def _clean(url: str | None) -> str:
    return (url or "").strip().strip('"').strip("'")


def parse_database_target(database_url: str | None) -> DatabaseTarget:
    """Parse a database URL without importing a driver or opening a connection."""
    raw = _clean(database_url)
    if not raw:
        return DatabaseTarget(kind=KIND_MISSING)

    if raw.lower().startswith("sqlite"):
        path = raw.split("///", 1)[1] if "///" in raw else ":memory:"
        return DatabaseTarget(kind=KIND_SQLITE, database=path or ":memory:")

    normalised = raw
    for prefix in _DRIVER_PREFIXES:
        if normalised.startswith(prefix):
            normalised = "postgresql://" + normalised[len(prefix):]
            break

    parsed = urlparse(normalised)
    if parsed.scheme not in {"postgresql", "postgres"}:
        return DatabaseTarget(kind=KIND_UNSUPPORTED)

    try:
        port = parsed.port
    except ValueError:
        port = None

    host = parsed.hostname
    if not host:
        # Unix-socket style URL: postgresql://user@/db?host=/var/run/postgresql
        for part in (parsed.query or "").split("&"):
            key, separator, value = part.partition("=")
            if key.lower() == "host" and separator:
                host = unquote(value)
                break

    database = (parsed.path or "").lstrip("/") or None
    username = unquote(parsed.username or "")

    project_ref: str | None = None
    # Supabase pooler URLs carry the reference in the user name: postgres.<ref>
    if "." in username:
        candidate = username.rsplit(".", 1)[1].strip().lower()
        if _PROJECT_REF_RE.match(candidate):
            project_ref = candidate
    if project_ref is None and host:
        lowered = host.lower()
        if lowered.endswith(".supabase.co"):
            label = lowered.split(".")[0]
            if _PROJECT_REF_RE.match(label):
                project_ref = label

    lowered_host = (host or "").lower()
    is_supabase = bool(project_ref) or any(
        lowered_host.endswith(suffix) for suffix in SUPABASE_HOST_SUFFIXES
    )

    return DatabaseTarget(
        kind=KIND_POSTGRESQL,
        host=host,
        port=port,
        database=database,
        project_ref=project_ref,
        is_supabase=is_supabase,
    )


def describe_database_target(database_url: str | None) -> str:
    """Describe a target in one line. Safe to print: it holds no password."""
    return parse_database_target(database_url).describe()


def _split_list(raw: str | None) -> list[str]:
    items = (raw or "").replace(";", ",").split(",")
    return [item.strip().lower() for item in items if item.strip()]


def _normalise_host(value: str | None) -> str:
    """Lower-case a host, drop a scheme, a port and a trailing dot."""
    text = (value or "").strip().lower()
    if not text:
        return ""
    for scheme in ("postgresql://", "postgres://", "postgresql+psycopg://"):
        if text.startswith(scheme):
            text = text[len(scheme):]
    if text.startswith("/"):
        return text.rstrip("/")
    text = text.split("@")[-1]
    if text.count(":") == 1:
        text = text.split(":", 1)[0]
    return text.rstrip(".")


def _host_matches(host: str, rule: str) -> bool:
    lowered = host.lower().rstrip(".")
    if rule.startswith("."):
        return lowered.endswith(rule)
    return lowered == rule


def validate_database_target(
    database_url: str | None,
    environment: str | None,
    *,
    expected_host: str | None = "",
    expected_project_ref: str | None = "",
    forbidden_hosts: str | None = "",
    forbidden_refs: str | None = "",
    database_url_set: bool | None = None,
) -> DatabaseTarget:
    """Validate a database target. Raises ``DatabaseTargetError`` on refusal.

    ``database_url_set`` tells the caller whether the environment actually
    supplied a URL. It matters because the application defaults to a local
    SQLite file when the variable is absent; that default must never be used
    silently in staging or production.
    """
    env = (environment or "development").strip().lower()
    strict = env in STRICT_ENVIRONMENTS
    provided = bool(_clean(database_url)) if database_url_set is None else bool(database_url_set)

    target = parse_database_target(database_url)

    if strict and not provided:
        raise DatabaseTargetError(
            "DATABASE_URL is not set. Staging and production must set an explicit "
            "PostgreSQL URL; the local SQLite default is not allowed."
        )

    if target.kind == KIND_UNSUPPORTED:
        raise DatabaseTargetError(
            "Unsupported DATABASE_URL scheme. Use postgresql:// for a network "
            "database, or sqlite:// only for local development."
        )

    if target.kind == KIND_SQLITE:
        if strict:
            raise DatabaseTargetError(
                "SQLite is not allowed when ENVIRONMENT is staging or production. "
                "Set DATABASE_URL to the PostgreSQL URL for this environment."
            )
        # Local development and tests may use SQLite.
        return target

    if target.kind == KIND_MISSING:
        return target

    if not target.host:
        raise DatabaseTargetError(
            "DATABASE_URL has no host. Set a full PostgreSQL URL with a host name."
        )

    for rule in _split_list(forbidden_hosts):
        if _host_matches(target.host, rule):
            raise DatabaseTargetError(
                f"DATABASE_URL host '{target.host}' is on the forbidden host list. "
                "Do not point this run at production."
            )

    forbidden_ref_list = _split_list(forbidden_refs)
    if target.project_ref and target.project_ref in forbidden_ref_list:
        raise DatabaseTargetError(
            f"DATABASE_URL uses a forbidden Supabase project reference "
            f"('{target.project_ref}'). Do not point this run at production."
        )

    if strict:
        wanted_host = _normalise_host(expected_host)
        if not wanted_host:
            raise DatabaseTargetError(
                "EXPECTED_DATABASE_HOST is not set. Staging and production must "
                "pin the database host. Add it to the environment."
            )
        if _normalise_host(target.host) != wanted_host:
            raise DatabaseTargetError(
                f"DATABASE_URL host '{target.host}' does not match "
                f"EXPECTED_DATABASE_HOST '{wanted_host}'."
            )

        wanted_ref = (expected_project_ref or "").strip().lower()
        if wanted_ref and (target.project_ref or "") != wanted_ref:
            found = target.project_ref or "none"
            raise DatabaseTargetError(
                "Supabase project reference "
                f"'{found}' does not match EXPECTED_SUPABASE_PROJECT_REF."
            )

    return target
