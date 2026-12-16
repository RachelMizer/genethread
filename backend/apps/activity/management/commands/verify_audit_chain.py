from django.core.management.base import BaseCommand

from apps.activity.audit import verify_chain


class Command(BaseCommand):
    help = "Verify the tamper-evident audit hash chain."

    def handle(self, *args, **opts):
        ok, bad_id = verify_chain()
        if ok:
            self.stdout.write(self.style.SUCCESS("Audit chain intact."))
        else:
            self.stdout.write(self.style.ERROR(f"Audit chain broken at event id {bad_id}."))
