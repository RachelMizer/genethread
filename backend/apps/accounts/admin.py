from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.utils import timezone

from .models import PasswordChangeRequest, User


@admin.register(User)
class GeneThreadUserAdmin(UserAdmin):
    list_display = ("username", "first_name", "last_name", "email", "role", "is_active", "last_login")
    list_filter = ("role", "is_active")
    fieldsets = UserAdmin.fieldsets + (("GeneThread", {"fields": ("role",)}),)
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("GeneThread", {"fields": ("first_name", "last_name", "email", "role")}),
    )


@admin.register(PasswordChangeRequest)
class PasswordChangeRequestAdmin(admin.ModelAdmin):
    list_display = ("user", "status", "created_at", "resolved_at", "resolved_by")
    list_filter = ("status",)
    readonly_fields = ("user", "reason", "created_at", "resolved_at", "resolved_by")
    actions = ["mark_completed", "mark_declined"]

    @admin.action(description="Mark completed (after setting the new password on the user)")
    def mark_completed(self, request, queryset):
        queryset.update(status="completed", resolved_at=timezone.now(), resolved_by=request.user)

    @admin.action(description="Decline request")
    def mark_declined(self, request, queryset):
        queryset.update(status="declined", resolved_at=timezone.now(), resolved_by=request.user)
