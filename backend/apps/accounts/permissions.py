from rest_framework import permissions


def is_manager(user):
    return bool(user and user.is_authenticated and getattr(user, "is_manager", False))


class IsManager(permissions.BasePermission):
    message = "Only site managers can do this."

    def has_permission(self, request, view):
        return is_manager(request.user)


class OwnerOrManagerWrite(permissions.BasePermission):
    """Default object policy.

    - Any authenticated user may read and create.
    - Edits are allowed for the record's creator or a site manager.
    - Deletes (destructive backend changes) are reserved for site managers.
    """

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        if is_manager(request.user):
            return True
        if request.method == "DELETE":
            return False
        owner_id = getattr(obj, "created_by_id", None)
        return owner_id is not None and owner_id == request.user.id
