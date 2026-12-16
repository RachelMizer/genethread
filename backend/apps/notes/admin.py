from django.contrib import admin

from .models import Note

admin.site.register(Note, list_display=("number", "title", "case", "updated_at", "archived_at"),
                    list_filter=("archived_at",), search_fields=("title",))
