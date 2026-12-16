from django.contrib import admin

from .models import AccessEvent, AuditEvent


@admin.register(AuditEvent)
class AuditEventAdmin(admin.ModelAdmin):
    list_display = ("timestamp", "actor_username", "action", "resource_type", "resource_id")
    list_filter = ("action", "resource_type")
    search_fields = ("actor_username", "action", "resource_id")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(AccessEvent)
class AccessEventAdmin(admin.ModelAdmin):
    list_display = ("accessed_at", "user", "kind", "object_id")
    list_filter = ("kind",)
