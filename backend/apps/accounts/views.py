from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from django.utils.decorators import method_decorator
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.activity.audit import audit
from .models import PasswordChangeRequest
from .serializers import PasswordChangeRequestSerializer, UserSerializer


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        username = (request.data.get("username") or "").strip()
        password = request.data.get("password") or ""
        user = authenticate(request, username=username, password=password)
        if user is None or not user.is_active:
            audit(None, "auth.login_failed", "user", "", {"username": username[:150]})
            return Response(
                {"detail": "Invalid username or password."}, status=status.HTTP_400_BAD_REQUEST
            )
        login(request, user)
        audit(user, "auth.login", "user", user.id)
        return Response(UserSerializer(user).data)


class LogoutView(APIView):
    def post(self, request):
        audit(request.user, "auth.logout", "user", request.user.id)
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        data = UserSerializer(request.user).data
        data["support_email"] = settings.GENETHREAD["SUPPORT_EMAIL"]
        data["archive_days"] = settings.GENETHREAD["ARCHIVE_DAYS"]
        return Response(data)


class PasswordChangeRequestListCreate(generics.ListCreateAPIView):
    serializer_class = PasswordChangeRequestSerializer

    def get_queryset(self):
        return PasswordChangeRequest.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        obj = serializer.save(user=self.request.user)
        audit(self.request.user, "auth.password_change_requested", "password_request", obj.id)
