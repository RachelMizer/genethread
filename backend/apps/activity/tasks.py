from celery import shared_task

from apps.common.archive import purge_archives


@shared_task
def purge_archives_task():
    return {k: [str(i) for i in v] for k, v in purge_archives().items()}
