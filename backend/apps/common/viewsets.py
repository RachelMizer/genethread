from django.db.models import ProtectedError
from rest_framework import serializers, viewsets
from rest_framework.response import Response

from apps.activity.audit import audit, record_access


class AuditedModelViewSet(viewsets.ModelViewSet):
    """ModelViewSet that records views (recent files) and audits writes."""

    access_kind = None  # AccessEvent kind, e.g. "case"

    def retrieve(self, request, *args, **kwargs):
        obj = self.get_object()
        if self.access_kind:
            record_access(request.user, self.access_kind, obj)
        return Response(self.get_serializer(obj).data)

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        audit(self.request.user, f"{self.access_kind}.create", self.access_kind, obj.pk)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request.user, f"{self.access_kind}.update", self.access_kind, obj.pk,
              {"fields": sorted(serializer.validated_data.keys())})

    def perform_destroy(self, instance):
        pk = instance.pk
        try:
            instance.delete()
        except ProtectedError:
            raise serializers.ValidationError(
                {"detail": "This record is used by a saved comparison. Delete that comparison first."})
        audit(self.request.user, f"{self.access_kind}.delete", self.access_kind, pk)
