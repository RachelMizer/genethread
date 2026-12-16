from django.contrib import admin

from .models import Spread

admin.site.register(Spread, list_display=("number", "name", "case", "updated_at"), search_fields=("name",))
