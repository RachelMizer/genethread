from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.accounts import views as acc
from apps.activity import views as act
from apps.cases.views import CaseViewSet
from apps.comparisons.views import ComparisonViewSet
from apps.notes.views import NoteViewSet
from apps.reports.views import ReportViewSet
from apps.sequences.views import SequenceViewSet
from apps.spreads.views import SpreadViewSet
from apps.trees.views import TreeViewSet

admin.site.site_header = "GeneThread Site Management"
admin.site.site_title = "GeneThread Admin"
admin.site.index_title = "Backend administration (site managers only)"

router = DefaultRouter()
router.register("cases", CaseViewSet, basename="case")
router.register("sequences", SequenceViewSet, basename="sequence")
router.register("notes", NoteViewSet, basename="note")
router.register("trees", TreeViewSet, basename="tree")
router.register("spreads", SpreadViewSet, basename="spread")
router.register("reports", ReportViewSet, basename="report")
router.register("comparisons", ComparisonViewSet, basename="comparison")

api = [
    path("auth/csrf/", acc.CsrfView.as_view()),
    path("auth/login/", acc.LoginView.as_view()),
    path("auth/logout/", acc.LogoutView.as_view()),
    path("auth/me/", acc.MeView.as_view()),
    path("auth/password-requests/", acc.PasswordChangeRequestListCreate.as_view()),
    path("recent/", act.RecentView.as_view()),
    path("search/", act.SearchView.as_view()),
    path("audit/", act.AuditListView.as_view()),
    path("", include(router.urls)),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api)),
]
