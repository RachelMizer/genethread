import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """GeneThread user. Two roles: regular users and site managers.

    Site managers have universal permissions (Django staff + superuser, admin access).
    Regular users work with content through the app but cannot make backend changes.
    """

    class Role(models.TextChoices):
        USER = "user", "User"
        MANAGER = "manager", "Site Manager"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.USER)

    @property
    def is_manager(self):
        return self.role == self.Role.MANAGER or self.is_superuser

    def save(self, *args, **kwargs):
        # Keep Django's backend flags in step with the GeneThread role.
        if self.role == self.Role.MANAGER:
            self.is_staff = True
            self.is_superuser = True
        elif self.is_superuser:
            self.role = self.Role.MANAGER
            self.is_staff = True
        else:
            self.is_staff = False
        super().save(*args, **kwargs)


class PasswordChangeRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        COMPLETED = "completed", "Completed"
        DECLINED = "declined", "Declined"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="password_requests")
    reason = models.TextField(blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user.username} ({self.status})"
