from django.contrib import admin

from .models import Case


@admin.register(Case)
class CaseAdmin(admin.ModelAdmin):
    list_display = ("case_number", "subject_last_name", "subject_first_name", "status", "agency", "created_at")
    list_filter = ("status", "is_synthetic")
    search_fields = ("case_number", "subject_last_name", "subject_first_name", "title")
    readonly_fields = ("file", "original_filename", "file_sha256", "file_size")
