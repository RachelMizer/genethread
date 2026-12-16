from django.contrib import admin

from .models import Report

admin.site.register(Report, list_display=("title", "status", "page_count", "created_by", "created_at"),
                    readonly_fields=("file", "sha256", "tabs", "page_count"))
