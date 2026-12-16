from django.contrib import admin

from .models import Sequence


@admin.register(Sequence)
class SequenceAdmin(admin.ModelAdmin):
    list_display = ("number", "codis_specimen_id", "subject_last_name", "subject_first_name", "format", "index_status", "file_size")
    list_filter = ("format", "index_status", "is_synthetic", "is_reference_sample")
    search_fields = ("number", "subject_last_name", "subject_first_name", "codis_specimen_id")
    readonly_fields = ("number", "codis_specimen_id", "file", "original_filename", "sha256", "file_size", "contigs")
