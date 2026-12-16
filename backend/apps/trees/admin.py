from django.contrib import admin

from .models import Tree, TreeMember, TreeRelationship


class MemberInline(admin.TabularInline):
    model = TreeMember
    extra = 0
    fields = ("first_name", "last_name", "sex", "birth_date", "death_date", "vital_status", "marital_status")


@admin.register(Tree)
class TreeAdmin(admin.ModelAdmin):
    list_display = ("number", "name", "case", "updated_at")
    inlines = [MemberInline]


admin.site.register(TreeRelationship, list_display=("tree", "source", "relationship_type", "target", "evidence_state"))
