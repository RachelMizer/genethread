"""
GeneThread Django settings.

Development defaults: SQLite database, local private media storage, Celery tasks run
eagerly (no broker needed). Set environment variables (or a backend/.env file) to switch
to the production-shaped stack described in Tech_specs.md (PostgreSQL, Redis, Celery).
"""
import os
from pathlib import Path

import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
load_dotenv(BASE_DIR / ".env")


def env_bool(name, default=False):
    return os.environ.get(name, str(default)).lower() in ("1", "true", "yes", "on")


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-insecure-key-change-me")
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
CSRF_TRUSTED_ORIGINS = os.environ.get(
    "DJANGO_CSRF_TRUSTED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "apps.accounts",
    "apps.activity",
    "apps.cases",
    "apps.sequences",
    "apps.notes",
    "apps.trees",
    "apps.spreads",
    "apps.reports",
    "apps.comparisons",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "apps.common.archive.ArchivePurgeMiddleware",
]

ROOT_URLCONF = "genethread.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "genethread.wsgi.application"

DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{(BASE_DIR / 'db.sqlite3').as_posix()}", conn_max_age=60
    )
}
if DATABASES["default"]["ENGINE"].endswith("sqlite3"):
    # IMMEDIATE transactions take the write lock up front so concurrent writers wait
    # (up to `timeout`) instead of failing with "database is locked"; WAL lets reads proceed.
    DATABASES["default"].setdefault("OPTIONS", {}).update({
        "timeout": 20,
        "transaction_mode": "IMMEDIATE",
        "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
    })

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = os.environ.get("DJANGO_TIME_ZONE", "America/New_York")
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Private storage: never served directly by a public URL; files stream through
# authenticated API views only.
MEDIA_ROOT = Path(os.environ.get("GENETHREAD_MEDIA_ROOT", BASE_DIR / "private_media"))
MEDIA_URL = "/private-media/"  # not routed; present only because Django requires it
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = 25 * 1024 * 1024
FILE_UPLOAD_TEMP_DIR = None

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# The PDF print preview frames same-origin report URLs.
X_FRAME_OPTIONS = "SAMEORIGIN"

# Sessions: short-lived, httpOnly.
SESSION_COOKIE_AGE = int(os.environ.get("GENETHREAD_SESSION_SECONDS", 8 * 3600))
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
        "apps.accounts.permissions.OwnerOrManagerWrite",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.LimitOffsetPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.UserRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {"user": "5000/hour", "login": "20/minute"},
}

# Celery: eager in development so no broker is required. Set CELERY_BROKER_URL
# (e.g. redis://localhost:6379/0) and CELERY_TASK_ALWAYS_EAGER=false to use workers.
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL", "memory://")
CELERY_RESULT_BACKEND = os.environ.get("CELERY_RESULT_BACKEND", "cache+memory://")
CELERY_TASK_ALWAYS_EAGER = env_bool("CELERY_TASK_ALWAYS_EAGER", True)
# With a real broker, `celery -A genethread beat` runs the archive purge daily.
# (In development ArchivePurgeMiddleware purges automatically, at most hourly.)
CELERY_BEAT_SCHEDULE = {
    "purge-archives-daily": {"task": "apps.activity.tasks.purge_archives_task", "schedule": 24 * 60 * 60},
}

# GeneThread-specific
GENETHREAD = {
    "SAMPLE_FASTA_PATH": os.environ.get(
        "GENETHREAD_SAMPLE_FASTA",
        str(PROJECT_ROOT / "Dev" / "sample data" / "hg002v1.2.fasta"),
    ),
    "SUPPORT_EMAIL": os.environ.get("GENETHREAD_SUPPORT_EMAIL", "support@genethread.local"),
    "MAX_REGION_BASES": 200_000,
    # Archived items (currently notes) are kept this many days, then permanently purged.
    # Only site managers can view or restore the archive.
    "ARCHIVE_DAYS": int(os.environ.get("GENETHREAD_ARCHIVE_DAYS", 30)),
    "SEQUENCE_EXTENSIONS": [
        ".fasta", ".fa", ".fna", ".fastq", ".fq", ".bam", ".cram", ".vcf", ".gvcf",
        ".csv", ".tsv", ".txt",
    ],
    "MAX_UPLOAD_BYTES": int(os.environ.get("GENETHREAD_MAX_UPLOAD_BYTES", 10 * 1024**3)),
    "MAX_CASE_FILE_BYTES": 200 * 1024**2,
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
