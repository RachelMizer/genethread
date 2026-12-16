import uuid

from django.conf import settings
from django.db import models

from apps.activity.numbering import assign_number


class Spread(models.Model):
    """A saved workspace of tabs (sequences, cases, notes, trees).

    `state` = {"tabs": [{"id", "type", "ref", "title"}], "active": "<tab id>"}; spreads
    reopen in exactly the configuration they were saved in.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.PositiveIntegerField(unique=True, editable=False)
    name = models.CharField(max_length=200, default="Untitled spread")
    case = models.ForeignKey(
        "cases.Case", null=True, blank=True, on_delete=models.SET_NULL, related_name="spreads"
    )
    state = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def save(self, *args, **kwargs):
        assign_number(self, 200)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Spread {self.number}: {self.name}"
