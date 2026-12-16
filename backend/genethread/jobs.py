"""Background job dispatch.

With a real broker configured, jobs go to Celery workers (isolated from the web
process, per the tech spec). In development (CELERY_TASK_ALWAYS_EAGER=true) jobs run
in a daemon thread so long-running work such as indexing a multi-gigabyte FASTA never
blocks an HTTP request.
"""
import threading

from django.conf import settings
from django.db import close_old_connections


def dispatch(task, *args):
    if getattr(settings, "GENETHREAD_SYNC_JOBS", False):  # tests
        task.run(*args)
        return
    if getattr(settings, "CELERY_TASK_ALWAYS_EAGER", True):
        def run():
            try:
                task.run(*args)
            finally:
                close_old_connections()

        threading.Thread(target=run, daemon=True).start()
    else:
        task.delay(*args)
