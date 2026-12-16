from django.contrib import admin

from .models import Comparison


@admin.register(Comparison)
class ComparisonAdmin(admin.ModelAdmin):
    list_display = ("number", "name", "left", "right", "hypothesis", "case", "run_at")
    list_filter = ("hypothesis",)
    search_fields = ("number", "name")
    readonly_fields = ("number", "result", "method_version", "run_at")
