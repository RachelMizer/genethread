from django.core.management.base import BaseCommand

from apps.common.archive import archive_days, purge_archives


class Command(BaseCommand):
    help = "Permanently delete archived items older than GENETHREAD_ARCHIVE_DAYS (default 30)."

    def handle(self, *args, **opts):
        purged = purge_archives()
        total = sum(len(v) for v in purged.values())
        self.stdout.write(self.style.SUCCESS(
            f"Purged {total} archived item(s) older than {archive_days()} days."))
