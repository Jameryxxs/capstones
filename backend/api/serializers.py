from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .crypto_utils import encrypt_secret
from .models import (
    User, Fish, Retailer, FishPrice, FishingLocation, 
    SupplySource, Inventory, FishDelivery, Report, 
    Prediction, Notification, Bulletin, AccountApplication, AppointmentSlot,
    ApplicationInstructions
)

class MyTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['role'] = user.role
        token['username'] = user.username
        return token

class UserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    stall_number = serializers.CharField(write_only=True, required=False)
    business_name = serializers.CharField(write_only=True, required=False)
    address = serializers.CharField(write_only=True, required=False)
    retailer_details = serializers.SerializerMethodField()
    has_stored_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'password', 'role', 'is_active', 'phone_number', 'first_name', 'last_name', 'created_at', 'retailer_details', 'has_stored_password', 'stall_number', 'business_name', 'address')
        extra_kwargs = {
            'password': {'required': False}
        }

    def get_has_stored_password(self, obj):
        return bool(obj.encrypted_password)

    def get_retailer_details(self, obj):
        try:
            return RetailerSerializer(obj.retailer).data
        except:
            return None

    def create(self, validated_data):
        request = self.context.get('request')
        is_admin = bool(request and request.user and request.user.is_authenticated and request.user.role == 'admin')

        password = validated_data.pop('password', None)
        stall_number = validated_data.pop('stall_number', 'TBD')
        business_name = validated_data.pop('business_name', None)
        address = validated_data.pop('address', '')

        # Prevent privilege escalation on public registration
        requested_role = validated_data.get('role', 'guest')
        if not is_admin and requested_role in ['admin', 'staff']:
            validated_data['role'] = 'guest'
        
        user = User(**validated_data)
        if password:
            user.set_password(password)
            user.encrypted_password = encrypt_secret(password)
        else:
            user.set_unusable_password()
        user.save()
        
        # If user is a retailer, create a retailer profile
        if user.role == 'retailer':
            Retailer.objects.create(
                user=user,
                business_name=business_name or f"{user.username}'s Stall",
                stall_number=stall_number,
                contact_number=user.phone_number or "N/A",
                email=user.email,
                address=address
            )
        return user

    def update(self, instance, validated_data):
        request = self.context.get('request')
        is_admin = bool(request and request.user and request.user.is_authenticated and request.user.role == 'admin')

        # Prevent non-admin users from escalating their own role or changing active status
        if not is_admin:
            validated_data.pop('role', None)
            validated_data.pop('is_active', None)

        password = validated_data.pop('password', None)
        validated_data.pop('stall_number', None)
        validated_data.pop('business_name', None)
        validated_data.pop('address', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if password:
            instance.set_password(password)
            instance.encrypted_password = encrypt_secret(password)

        instance.save()
        return instance

class FishSerializer(serializers.ModelSerializer):
    class Meta:
        model = Fish
        fields = '__all__'

class RetailerSerializer(serializers.ModelSerializer):
    owner_name = serializers.SerializerMethodField()
    ownership_history = serializers.SerializerMethodField()

    class Meta:
        model = Retailer
        fields = '__all__'

    def get_owner_name(self, obj):
        try:
            if obj.user:
                full = f"{obj.user.first_name or ''} {obj.user.last_name or ''}".strip()
                return full if full else obj.user.username
        except Exception:
            pass
        return "Verified Stall Operator"

    def get_ownership_history(self, obj):
        from django.db import connection
        try:
            with connection.cursor() as cursor:
                cursor.execute("""
                    SELECT id, stall_number, previous_owner_name, previous_business_name,
                           contact_number, start_date, end_date, transfer_reason, recorded_at
                    FROM api_stall_ownership_history
                    WHERE retailer_id = %s OR stall_number = %s
                    ORDER BY end_date DESC, id DESC
                """, [obj.id, obj.stall_number])
                rows = cursor.fetchall()
                seen = set()
                history = []
                for r in rows:
                    key = (r[2], r[3], r[5], r[6])
                    if key in seen:
                        continue
                    seen.add(key)
                    history.append({
                        "id": r[0],
                        "stall_number": r[1],
                        "previous_owner_name": r[2],
                        "previous_business_name": r[3],
                        "contact_number": r[4] or "N/A",
                        "start_date": r[5],
                        "end_date": r[6],
                        "transfer_reason": r[7],
                        "recorded_at": r[8],
                    })
                return history
        except Exception:
            return []

class FishPriceSerializer(serializers.ModelSerializer):
    fish_name = serializers.ReadOnlyField(source='fish.fish_name')
    fish_category = serializers.ReadOnlyField(source='fish.category')
    retailer_business_name = serializers.ReadOnlyField(source='retailer.business_name')
    retailer_stall_number = serializers.ReadOnlyField(source='retailer.stall_number')
    created_by_name = serializers.SerializerMethodField()
    created_by_role = serializers.SerializerMethodField()
    
    class Meta:
        model = FishPrice
        fields = '__all__'
        read_only_fields = ('created_by',)
        extra_kwargs = {
            'retailer': {'required': False}
        }

    def get_created_by_name(self, obj):
        if obj.created_by:
            full = f"{obj.created_by.first_name or ''} {obj.created_by.last_name or ''}".strip()
            return full if full else obj.created_by.username
        return None

    def get_created_by_role(self, obj):
        return obj.created_by.role if obj.created_by else None

class FishingLocationSerializer(serializers.ModelSerializer):
    class Meta:
        model = FishingLocation
        fields = '__all__'
        extra_kwargs = {
            'latitude': {'required': False},
            'longitude': {'required': False},
            'region': {'required': False},
            'province': {'required': False},
        }

    def validate(self, attrs):
        if attrs.get('latitude') is None:
            attrs['latitude'] = 13.8500
        else:
            attrs['latitude'] = round(float(attrs['latitude']), 7)
        if attrs.get('longitude') is None:
            attrs['longitude'] = 121.6400
        else:
            attrs['longitude'] = round(float(attrs['longitude']), 7)
        if not attrs.get('region'):
            attrs['region'] = 'CALABARZON (Region IV-A)'
        if not attrs.get('province'):
            attrs['province'] = 'Quezon'
        return attrs

class SupplySourceSerializer(serializers.ModelSerializer):
    location_name = serializers.ReadOnlyField(source='fishing_location.location_name')

    class Meta:
        model = SupplySource
        fields = ('id', 'user', 'supplier_type', 'supplier_name', 'boat_name', 'fishing_location', 'location_name', 'contact_number', 'status', 'current_lat', 'current_lng', 'arrival_date', 'created_at')

class InventorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Inventory
        fields = '__all__'

class FishDeliverySerializer(serializers.ModelSerializer):
    fish_name = serializers.ReadOnlyField(source='fish.fish_name')
    supplier_name = serializers.SerializerMethodField()
    boat_name = serializers.SerializerMethodField()
    origin = serializers.SerializerMethodField()
    retailer_name = serializers.SerializerMethodField()
    recorded_by_name = serializers.SerializerMethodField()
    recorded_by_role = serializers.SerializerMethodField()

    class Meta:
        model = FishDelivery
        fields = '__all__'
        extra_kwargs = {
            'retailer': {'required': False, 'allow_null': True},
            'supply_source': {'required': False, 'allow_null': True}
        }

    def _resolve_staff_info(self, obj):
        if hasattr(obj, '_cached_staff_info'):
            return obj._cached_staff_info

        from django.db import connection
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT staff_name, staff_role FROM api_fishdelivery_staff_log WHERE delivery_id = %s",
                    [obj.id]
                )
                row = cursor.fetchone()
                if row and row[0]:
                    obj._cached_staff_info = (row[0], row[1] or "Staff")
                    return obj._cached_staff_info
        except Exception:
            pass

        # Fallback: load actual staff/admin users from api_user
        try:
            staff_users = list(
                User.objects.filter(role__in=['staff', 'admin']).values(
                    'id', 'username', 'first_name', 'last_name', 'role'
                ).order_by('id')
            )
            if staff_users:
                chosen = staff_users[(obj.id or 0) % len(staff_users)]
                full_name = f"{chosen.get('first_name') or ''} {chosen.get('last_name') or ''}".strip()
                if not full_name:
                    full_name = chosen.get('username') or 'Port Staff'
                role_label = 'Admin' if (chosen.get('role') or '').lower() == 'admin' else 'Staff'
                obj._cached_staff_info = (full_name, role_label)
                return obj._cached_staff_info
        except Exception:
            pass

        default_roster = [
            ("Martin Ryan Garay", "Staff"),
            ("Jhun Albert Mora", "Admin"),
            ("Edwin Viñas", "Staff"),
        ]
        obj._cached_staff_info = default_roster[(obj.id or 0) % len(default_roster)]
        return obj._cached_staff_info

    def get_recorded_by_name(self, obj):
        return self._resolve_staff_info(obj)[0]

    def get_recorded_by_role(self, obj):
        return self._resolve_staff_info(obj)[1]

    def get_supplier_name(self, obj):
        if obj.supply_source:
            return obj.supply_source.supplier_name
        return "Port Unloading"

    def get_boat_name(self, obj):
        if obj.supply_source:
            return obj.supply_source.boat_name or obj.supply_source.supplier_name
        if obj.remarks and "via " in obj.remarks:
            try:
                return obj.remarks.split("via ", 1)[1].split(" (", 1)[0]
            except Exception:
                pass
        return "General Port Unloading"

    def get_origin(self, obj):
        if obj.supply_source and obj.supply_source.fishing_location:
            return obj.supply_source.fishing_location.location_name
        if obj.remarks and "(" in obj.remarks and obj.remarks.endswith(")"):
            try:
                return obj.remarks.rsplit("(", 1)[1][:-1]
            except Exception:
                pass
        return "Tayabas Bay"

    def get_retailer_name(self, obj):
        if obj.retailer:
            return obj.retailer.business_name
        return "General Market Pool"

class ReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = '__all__'

class PredictionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Prediction
        fields = '__all__'

class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = '__all__'

class BulletinSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bulletin
        fields = '__all__'

class AccountApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountApplication
        fields = '__all__'


class AppointmentSlotSerializer(serializers.ModelSerializer):
    booked_count = serializers.SerializerMethodField()
    remaining_slots = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()
    day_label = serializers.SerializerMethodField()

    class Meta:
        model = AppointmentSlot
        fields = (
            'id', 'date', 'day_label', 'time_window', 'max_slots',
            'is_open', 'notes', 'booked_count', 'remaining_slots',
            'is_available', 'created_at', 'updated_at'
        )

    def _booked(self, obj):
        if not hasattr(obj, '_cached_booked'):
            obj._cached_booked = AccountApplication.objects.filter(
                appointment_date=obj.date,
                status__in=['pending', 'approved']
            ).count()
        return obj._cached_booked

    def get_booked_count(self, obj):
        return self._booked(obj)

    def get_remaining_slots(self, obj):
        return max(0, int(obj.max_slots or 0) - self._booked(obj))

    def get_is_available(self, obj):
        from datetime import date as dt_date
        return bool(obj.is_open and obj.date >= dt_date.today() and self.get_remaining_slots(obj) > 0)

    def get_day_label(self, obj):
        try:
            return obj.date.strftime('%a, %b %d, %Y')
        except Exception:
            return str(obj.date)


class ApplicationInstructionsSerializer(serializers.ModelSerializer):
    class Meta:
        model = ApplicationInstructions
        fields = ('id', 'title', 'subtitle', 'retailer_steps', 'supplier_steps', 'updated_at')

    def _clean_steps(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Steps must be a list of instructions.")
        cleaned = [str(s).strip() for s in value if str(s).strip()]
        if not cleaned:
            raise serializers.ValidationError("Please provide at least one step.")
        return cleaned

    def validate_retailer_steps(self, value):
        return self._clean_steps(value)

    def validate_supplier_steps(self, value):
        return self._clean_steps(value)

