from rest_framework import permissions

class IsAdminOrReadOnly(permissions.BasePermission):
    """
    Custom permission to only allow admins to edit/delete objects.
    Read-only permissions are allowed for any request.
    """
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated and request.user.role == 'admin')

class IsAdminOrStaffOrReadOnly(permissions.BasePermission):
    """
    Allows read-only access to any request, and write access to admin or staff users.
    """
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated and request.user.role in ['admin', 'staff'])

class IsSupplySourcePermission(permissions.BasePermission):
    """
    Allows read-only access to any request.
    Write access is allowed for admin, staff, or the supplier who owns the vessel/source.
    """
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated and request.user.role in ['admin', 'staff', 'supplier'])

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        if request.user and request.user.is_authenticated:
            if request.user.role in ['admin', 'staff']:
                return True
            if request.user.role == 'supplier' and (obj.user == request.user or obj.user is None):
                return True
        return False

class IsDeliveryPermission(permissions.BasePermission):
    """
    Allows read-only access to safe methods,
    and write access strictly to admin and staff roles (official port supply control).
    """
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated and request.user.role in ['admin', 'staff'])

class IsAdminUser(permissions.BasePermission):
    """
    Allows access only to admin users.
    """
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == 'admin')

class IsStaffOrAdmin(permissions.BasePermission):
    """
    Allows access only to staff or admin users.
    """
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role in ['admin', 'staff'])

class IsRetailerOwnerOrAdmin(permissions.BasePermission):
    """
    Custom permission to only allow owners of an object (retailers) or admins to edit it.
    """
    def has_object_permission(self, request, view, obj):
        # Admin and staff can do anything
        if request.user.role in ['admin', 'staff']:
            return True
        
        # Check if the object has a 'retailer' or 'user' attribute that matches
        if hasattr(obj, 'retailer'):
            return obj.retailer.user == request.user
        if hasattr(obj, 'user'):
            return obj.user == request.user
            
        return False
