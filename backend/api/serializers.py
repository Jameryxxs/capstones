from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .models import (
    User, Fish, Retailer, FishPrice, FishingLocation, 
    SupplySource, Inventory, FishDelivery, Report, 
    Prediction, Notification, Bulletin, AccountApplication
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

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'password', 'role', 'is_active', 'phone_number', 'first_name', 'last_name', 'created_at', 'retailer_details', 'stall_number', 'business_name', 'address')
        extra_kwargs = {
            'password': {'required': False}
        }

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

        instance.save()
        return instance

class FishSerializer(serializers.ModelSerializer):
    class Meta:
        model = Fish
        fields = '__all__'

class RetailerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Retailer
        fields = '__all__'

class FishPriceSerializer(serializers.ModelSerializer):
    fish_name = serializers.ReadOnlyField(source='fish.fish_name')
    fish_category = serializers.ReadOnlyField(source='fish.category')
    retailer_business_name = serializers.ReadOnlyField(source='retailer.business_name')
    retailer_stall_number = serializers.ReadOnlyField(source='retailer.stall_number')
    
    class Meta:
        model = FishPrice
        fields = '__all__'
        read_only_fields = ('created_by',)
        extra_kwargs = {
            'retailer': {'required': False}
        }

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

    class Meta:
        model = FishDelivery
        fields = '__all__'
        extra_kwargs = {
            'retailer': {'required': False, 'allow_null': True},
            'supply_source': {'required': False, 'allow_null': True}
        }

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

