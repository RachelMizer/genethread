from django.db import transaction
from django.db.models import Max


def assign_number(instance, start):
    """Give a record the next human-facing number (e.g. SEQUENCE NO. 4325)."""
    if instance.number:
        return
    with transaction.atomic():
        current = type(instance).objects.aggregate(m=Max("number"))["m"]
        instance.number = max(current or 0, start - 1) + 1
