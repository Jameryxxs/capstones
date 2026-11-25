from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from rest_framework import viewsets, generics, permissions, status
from rest_framework.decorators import api_view, action, permission_classes
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView
from django.db.models import Avg, Sum, Count
from django.db.models.functions import ExtractMonth
from django.conf import settings
from django.core.cache import cache
import numpy as np
import json
import urllib.request
import random
from datetime import datetime, timedelta, date
import os
from .models import (
    User, Fish, Retailer, FishPrice, FishingLocation, 
    SupplySource, Inventory, FishDelivery, Report, 
    Prediction, Notification, Bulletin, AccountApplication
)
from .serializers import (
    UserSerializer, FishSerializer, RetailerSerializer, 
    FishPriceSerializer, FishingLocationSerializer, 
    SupplySourceSerializer, InventorySerializer, 
    FishDeliverySerializer, ReportSerializer, 
    PredictionSerializer, NotificationSerializer,
    MyTokenObtainPairSerializer, BulletinSerializer, AccountApplicationSerializer
)
from .utils import generate_market_bulletin, create_system_notification, get_vessel_eta
from .permissions import (
    IsAdminOrReadOnly, IsAdminOrStaffOrReadOnly, IsAdminUser,
    IsRetailerOwnerOrAdmin, IsStaffOrAdmin, IsSupplySourcePermission, IsDeliveryPermission
)

class MyTokenObtainPairView(TokenObtainPairView):
    serializer_class = MyTokenObtainPairSerializer

class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    permission_classes = (permissions.AllowAny,)
    serializer_class = UserSerializer

class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all()
    serializer_class = UserSerializer

    def get_permissions(self):
        if self.action in ['me', 'change_password']:
            return [permissions.IsAuthenticated()]
        return [IsAdminUser()]

    @action(detail=False, methods=['get', 'patch'])
    def me(self, request):
        if request.method == 'GET':
            serializer = self.get_serializer(request.user)
            return Response(serializer.data)
        elif request.method == 'PATCH':
            serializer = self.get_serializer(request.user, data=request.data, partial=True)
            if serializer.is_valid():
                serializer.save()
                return Response(serializer.data)
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=['post'])
    def change_password(self, request):
        user = request.user
        old_password = request.data.get('old_password')
        new_password = request.data.get('new_password')
        if not user.check_password(old_password):
            return Response({"error": "Incorrect old password"}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(new_password)
        user.save()
        return Response({"status": "Password updated successfully"})

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_price_forecast(request, fish_id):
    today = date.today()
    days = int(request.GET.get('days', 7))
    
    try:
        fish_obj = Fish.objects.get(id=fish_id)
    except Fish.DoesNotExist:
        return Response({"error": "Fish not found."}, status=404)

    sixty_days_ago = today - timedelta(days=60)
    
    # Get historical prices for volatility and training
    history_prices = FishPrice.objects.filter(
        fish_id=fish_id, 
        market_date__gte=sixty_days_ago
    ).values('market_date').annotate(avg_p=Avg('price_per_kilo')).order_by('market_date')
    
    # Get historical supply strictly from Official Port Deliveries (FishDelivery)
    history_supply = FishDelivery.objects.filter(
        fish_id=fish_id,
        delivery_date__gte=sixty_days_ago,
        delivery_status='delivered'
    ).values('delivery_date').annotate(total_vol=Sum('quantity'))

    # Merge datasets by date using official FishDelivery volume for supply and FishPrice for retail price
    data_map = {}
    for d in history_supply:
        dt = d['delivery_date']
        data_map[dt] = {'supply': d['total_vol'] or 0, 'price': None}
            
    for p in history_prices:
        dt = p['market_date']
        if dt in data_map:
            data_map[dt]['price'] = float(p['avg_p'])
        else:
            data_map[dt] = {'supply': 0, 'price': float(p['avg_p'])}

    # Filter out dates missing price data
    valid_data = []
    for dt, values in sorted(data_map.items()):
        if values['price'] is not None:
            valid_data.append({
                'date': dt,
                'days_since': (dt - sixty_days_ago).days,
                'supply': float(values['supply']),
                'price': values['price']
            })

    # Try to get existing predictions for today onwards
    predictions = list(Prediction.objects.filter(fish_id=fish_id, prediction_date__gte=today).order_by('prediction_date')[:days])
    
    if len(predictions) < days:
        # Clear old predictions for this fish that are from today onwards
        Prediction.objects.filter(fish_id=fish_id, prediction_date__gte=today).delete()
        
        predictions = []
        new_preds = []

        if len(valid_data) < 3:
            base_price = float(fish_obj.average_price)
            for i in range(1, days + 1):
                future_date = today + timedelta(days=i)
                pred_obj = Prediction(
                    fish=fish_obj,
                    predicted_price=round(base_price, 2),
                    predicted_supply=0, 
                    prediction_date=future_date,
                    trend_status='stable',
                    confidence_score=50.0
                )
                new_preds.append(pred_obj)
                predictions.append(pred_obj)
        else:
            from sklearn.ensemble import RandomForestRegressor
            
            # Build lag + calendar features so tree model captures recursive dynamics
            X = []
            y_price = []
            y_supply = []
            for idx, d in enumerate(valid_data):
                dt = d['date']
                p_1 = valid_data[idx - 1]['price'] if idx >= 1 else d['price']
                p_3 = valid_data[idx - 3]['price'] if idx >= 3 else p_1
                s_1 = valid_data[idx - 1]['supply'] if idx >= 1 else d['supply']
                X.append([
                    d['days_since'],
                    dt.weekday(),
                    dt.month,
                    p_1,
                    p_3,
                    s_1
                ])
                y_price.append(d['price'])
                y_supply.append(d['supply'])

            X = np.array(X)
            y_price = np.array(y_price)
            y_supply = np.array(y_supply)
            
            model_price = RandomForestRegressor(n_estimators=100, random_state=42)
            model_price.fit(X, y_price)

            model_supply = RandomForestRegressor(n_estimators=100, random_state=42)
            model_supply.fit(X, y_supply)
            
            curr_p1 = valid_data[-1]['price']
            curr_p3 = valid_data[-3]['price'] if len(valid_data) >= 3 else curr_p1
            curr_s1 = valid_data[-1]['supply']
            recent_prices_buf = [d['price'] for d in valid_data[-3:]] if len(valid_data) >= 3 else [curr_p1] * 3
            
            for i in range(1, days + 1):
                future_date = today + timedelta(days=i)
                future_x = (future_date - sixty_days_ago).days
                feat = np.array([[
                    future_x,
                    future_date.weekday(),
                    future_date.month,
                    curr_p1,
                    curr_p3,
                    curr_s1
                ]])
                
                predicted_price = max(float(model_price.predict(feat)[0]), 1.0)
                predicted_supply = max(0, int(round(float(model_supply.predict(feat)[0]))))
                
                # Confidence from estimator variance
                tree_preds = np.array([tree.predict(feat)[0] for tree in model_price.estimators_])
                std_dev = float(np.std(tree_preds))
                variance_ratio = std_dev / max(predicted_price, 1.0)
                confidence = round(max(50.0, min(99.0, (1.0 - variance_ratio) * 100.0)), 2)
                if len(valid_data) < 10:
                    confidence = min(confidence, 68.0)
                
                trend = 'stable'
                diff = predicted_price - curr_p1
                if diff > 2.0:
                    trend = 'increase'
                elif diff < -2.0:
                    trend = 'decrease'
                
                pred_obj = Prediction(
                    fish=fish_obj,
                    predicted_price=round(predicted_price, 2),
                    predicted_supply=predicted_supply, 
                    prediction_date=future_date,
                    trend_status=trend,
                    confidence_score=confidence
                )
                new_preds.append(pred_obj)
                predictions.append(pred_obj)
                
                recent_prices_buf.append(predicted_price)
                curr_p1 = predicted_price
                curr_p3 = recent_prices_buf[-3]
                curr_s1 = predicted_supply
            
        Prediction.objects.bulk_create(new_preds)

    # Calculate volatility (standard deviation of historical prices)
    prices_list = [d['price'] for d in valid_data] if valid_data else []
    volatility_percent = 0.0
    stability = "Stable"
    
    if len(prices_list) >= 3:
        avg_price = sum(prices_list) / len(prices_list)
        if avg_price > 0:
            variance = sum([((p - avg_price) ** 2) for p in prices_list]) / len(prices_list)
            std_dev = variance ** 0.5
            volatility_percent = (std_dev / avg_price) * 100
            
            if volatility_percent > 15.0:
                stability = "Highly Volatile"
            elif volatility_percent > 5.0:
                stability = "Moderate Fluctuations"

    trend_labels = {
        'increase': 'Bullish (Rising Prices)',
        'decrease': 'Bearish (Dropping Prices)',
        'stable': 'Stable'
    }

    forecast = []
    for p in predictions:
        raw_conf = float(p.confidence_score)
        norm_conf = round(raw_conf * 100, 2) if raw_conf <= 1.0 else round(raw_conf, 2)
        raw_trend = (p.trend_status or 'stable').lower()
        forecast.append({
            "date": p.prediction_date,
            "predicted_price": float(p.predicted_price),
            "predicted_supply": int(round(float(p.predicted_supply))),
            "confidence_score": norm_conf,
            "trend": trend_labels.get(raw_trend, p.trend_status)
        })
        
    return Response({
        "forecast": forecast,
        "stability": stability,
        "volatility": round(volatility_percent, 2)
    })

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def download_market_bulletin(request):
    return generate_market_bulletin(request)

def fetch_weather_info():
    # Try to get from cache first
    cached_weather = cache.get('lucena_weather')
    if cached_weather:
        return cached_weather

    # Lucena City Coordinates
    lat = 13.9413
    lon = 121.6212
    api_key = getattr(settings, 'OPENWEATHER_API_KEY', None)
    
    # Dynamic mock data for demonstration if no API key
    weather_data = {
        "city": "Lucena City",
        "temp": round(28.0 + random.uniform(0, 5), 1),
        "description": random.choice(["Partly Cloudy", "Clear Sky", "Light Rain", "Mostly Sunny"]),
        "icon": random.choice(["01d", "02d", "03d", "04d", "10d"]),
        "humidity": random.randint(65, 85),
        "wind_speed": round(2.0 + random.uniform(0, 10), 1),
        "rain_chance": random.randint(5, 95),
        "is_mock": True
    }

    if api_key:
        try:
            url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={api_key}&units=metric"
            with urllib.request.urlopen(url, timeout=3) as response:
                data = json.loads(response.read().decode())
                weather_data = {
                    "city": data['name'],
                    "temp": data['main']['temp'],
                    "description": data['weather'][0]['description'].capitalize(),
                    "icon": data['weather'][0]['icon'],
                    "humidity": data['main']['humidity'],
                    "wind_speed": data['wind']['speed'],
                    "rain_chance": round(data.get('pop', 0) * 100) if 'pop' in data else random.randint(5, 20),
                    "is_mock": False
                }
        except Exception as e:
            print(f"Weather API Error/Timeout: {e}")
    
    # --- AUTOMATED WEATHER NOTIFICATIONS ---
    # Triggered based on current values (even if mock)
    if weather_data.get('wind_speed', 0) > 10:
        create_system_notification(
            title="⚠️ HIGH WIND ALERT",
            message=f"Wind speed is {weather_data['wind_speed']} m/s. Fishing activities may be suspended.",
            alert_type="system"
        )
    
    if weather_data.get('temp', 0) > 31:
        create_system_notification(
            title="🌡️ EXTREME HEAT ALERT",
            message=f"Temperature reached {weather_data['temp']}°C. Ensure proper icing for delivered fish.",
            alert_type="system"
        )
    # ----------------------------------------

    # Broadcast weather update via WebSocket
    try:
        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            "market_updates",
            {
                "type": "broadcast_update",
                "data": {
                    "type": "WEATHER_UPDATE",
                    "weather": weather_data
                }
            }
        )
    except Exception as e:
        print(f"WS Weather Broadcast Error: {e}")
    
    # Cache for 30 seconds for demonstration purposes
    cache.set('lucena_weather', weather_data, 30)
    return weather_data

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_weather(request):
    weather_data = fetch_weather_info()
    return Response(weather_data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_dashboard_stats(request):
    category = request.GET.get('category')
    today = date.today()
    seven_days_ago = today - timedelta(days=7)
    
    fish_queryset = Fish.objects.all()
    if category and category != 'all':
        fish_queryset = fish_queryset.filter(category=category)
    
    total_fish = fish_queryset.count()
    active_retailers = Retailer.objects.filter(status='Active').count()
    
    relevant_fish_ids = fish_queryset.values_list('id', flat=True)
    
    # Optimized Price Trends - ONE QUERY
    price_data = FishPrice.objects.filter(
        market_date__gte=seven_days_ago,
        fish_id__in=relevant_fish_ids
    ).values('market_date').annotate(avg_price=Avg('price_per_kilo')).order_by('market_date')
    
    price_trends = [{"date": p['market_date'].strftime('%m/%d'), "price": round(float(p['avg_price']), 2)} for p in price_data]
    
    # Official Port Supply Trends - Exclusively from Admin/Staff FishDelivery logs
    # Retailer FishPrice entries only represent stall availability and do not add to Port Supply
    delivery_data = FishDelivery.objects.filter(
        delivery_date__gte=seven_days_ago,
        delivery_status='delivered',
        fish_id__in=relevant_fish_ids
    ).values('delivery_date').annotate(total_qty=Sum('quantity')).order_by('delivery_date')

    supply_trends = [
        {"date": d['delivery_date'].strftime('%m/%d'), "volume": int(d['total_qty'] or 0)}
        for d in delivery_data
    ]
        
    # Category Distribution
    cat_dist = list(Fish.objects.values('category').annotate(value=Count('id')))
    for item in cat_dist:
        item['name'] = item.pop('category')
    
    # NEW: Category Average Prices
    category_prices = FishPrice.objects.filter(
        market_date__gte=seven_days_ago
    ).values('fish__category').annotate(avg_price=Avg('price_per_kilo'))
    cat_price_data = {item['fish__category']: round(float(item['avg_price']), 2) for item in category_prices}

    # NEW: Species Price Comparison (Include ALL species)
    all_fish = Fish.objects.all()
    species_price_list = []
    
    # Get latest average prices for each fish
    recent_prices = FishPrice.objects.filter(
        market_date__gte=today - timedelta(days=30)
    ).values('fish__id').annotate(avg_p=Avg('price_per_kilo'))
    
    price_map = {item['fish__id']: item['avg_p'] for item in recent_prices}

    for fish in all_fish:
        avg_p = price_map.get(fish.id, 0)
        
        species_price_list.append({
            "name": fish.fish_name,
            "price": round(float(avg_p), 2) if avg_p else 0,
            "category": fish.category
        })
    
    # Sort by price descending
    species_price_list.sort(key=lambda x: x['price'], reverse=True)

    # Detailed Category Counts for the card
    freshwater_count = all_fish.filter(category='freshwater').count()
    saltwater_count = all_fish.filter(category='saltwater').count()
    category_breakdown = {
        "freshwater": freshwater_count,
        "saltwater": saltwater_count
    }

    # Top Species by Volume (Last 30 Days) - Exclusively from Official Port Fish Supply (FishDelivery)
    thirty_days_ago = today - timedelta(days=30)
    
    delivery_vol = FishDelivery.objects.filter(
        delivery_date__gte=thirty_days_ago, 
        delivery_status='delivered',
        fish_id__in=relevant_fish_ids
    ).values('fish__fish_name').annotate(vol=Sum('quantity'))

    combined_vol = {}
    for d in delivery_vol:
        name = d['fish__fish_name']
        combined_vol[name] = d['vol'] or 0

    top_species_list = []
    total_volume_all = sum(combined_vol.values())
    for name, vol in combined_vol.items():
        percentage = round((vol / total_volume_all) * 100, 1) if total_volume_all > 0 else 0
        top_species_list.append({
            "name": name, 
            "volume": vol,
            "percentage": percentage
        })
    
    top_species_list = sorted(top_species_list, key=lambda x: x['volume'], reverse=True)[:5]

    # Optimized Alerts - Bulk check
    alerts = []
    yesterday = today - timedelta(days=1)
    
    # Simple supply drop check
    if len(supply_trends) >= 2:
        vol_today = supply_trends[-1]['volume'] if supply_trends[-1]['date'] == today.strftime('%m/%d') else 0
        vol_avg = sum(s['volume'] for s in supply_trends[:-1]) / (len(supply_trends)-1)
        if vol_today < vol_avg * 0.5 and vol_avg > 0:
            msg = "Supply volume today is 50% below weekly average!"
            alerts.append({
                "type": "supply",
                "severity": "high",
                "message": msg
            })
            
            # Create persistent notification and broadcast
            created = create_system_notification(
                title="📊 SUPPLY ALERT",
                message=msg,
                alert_type="system"
            )
            
            if created:
                try:
                    channel_layer = get_channel_layer()
                    async_to_sync(channel_layer.group_send)(
                        "market_updates",
                        {
                            "type": "broadcast_update",
                            "data": {
                                "type": "SYSTEM_ALERT",
                                "message": msg
                            }
                        }
                    )
                except Exception:
                    pass

    # Weather-Driven Alerts
    w_data = fetch_weather_info()
    if w_data:
        if w_data.get('wind_speed', 0) > 10:
            alerts.append({
                "type": "weather",
                "severity": "high",
                "message": f"High Wind Alert ({w_data['wind_speed']} m/s)! Fishing activities may be suspended."
            })
        if w_data.get('temp', 0) > 33:
            alerts.append({
                "type": "weather",
                "severity": "medium",
                "message": f"Extreme Heat ({w_data['temp']}°C). Ensure proper icing for delivered fish."
            })

    # Sentiment Calculation
    sentiment = "Stable"
    if len(price_trends) >= 2:
        recent_change = price_trends[-1]['price'] - price_trends[-2]['price']
        if recent_change > 5: sentiment = "Bullish (Rising Prices)"
        elif recent_change < -5: sentiment = "Bearish (Dropping Prices)"

    # Latest Activities for initial load: combine Official Port Unloadings (FishDelivery) & Retailer Stall Prices (FishPrice)
    recent_deliveries = FishDelivery.objects.select_related(
        'fish', 'supply_source', 'supply_source__fishing_location', 'retailer'
    ).filter(
        delivery_status='delivered',
        fish_id__in=relevant_fish_ids
    ).order_by('-delivery_date', '-id')[:6]

    recent_prices = FishPrice.objects.select_related('fish', 'retailer').filter(
        fish_id__in=relevant_fish_ids
    ).order_by('-market_date', '-id')[:6]

    delivery_items = []
    for d in recent_deliveries:
        if d.supply_source and d.supply_source.fishing_location:
            origin_name = d.supply_source.fishing_location.location_name
        elif d.remarks and "(" in d.remarks and d.remarks.endswith(")"):
            origin_name = d.remarks.rsplit("(", 1)[1][:-1]
        else:
            origin_name = "Tayabas Bay"

        if d.supply_source:
            source_label = d.supply_source.boat_name or d.supply_source.supplier_name
        elif d.remarks and "via " in d.remarks:
            source_label = d.remarks.split("via ", 1)[1].split(" (", 1)[0]
        else:
            source_label = "Port Unloading"

        delivery_items.append({
            "type": "DELIVERY_UPDATE",
            "fish_name": d.fish.fish_name,
            "category": d.fish.category,
            "quantity": d.quantity,
            "source": source_label,
            "origin": origin_name,
            "timestamp": d.delivery_date.strftime('%Y-%m-%d')
        })

    price_items = []
    for p in recent_prices:
        qty = p.quantity_available or 0
        avail_label = 'Out of Stock' if qty <= 0 else ('Low Stock' if qty < 50 else 'Available')
        price_items.append({
            "type": "PRICE_UPDATE",
            "fish_name": p.fish.fish_name,
            "category": p.fish.category,
            "price": float(p.price_per_kilo),
            "retailer": p.retailer.business_name if p.retailer else "Market Stall",
            "stall_number": p.retailer.stall_number if p.retailer else "",
            "origin": p.origin or "Local Catch",
            "availability": avail_label,
            "quantity": qty,
            "timestamp": p.market_date.strftime('%Y-%m-%d')
        })

    # Interleave unloading and stall price activities so both appear immediately on load
    latest_activities = []
    max_len = max(len(delivery_items), len(price_items))
    for i in range(max_len):
        if i < len(delivery_items):
            latest_activities.append(delivery_items[i])
        if i < len(price_items):
            latest_activities.append(price_items[i])

    # Population vs. Registered Fish Supply Sufficiency (PSA Lucena City Census: 278,924)
    # Calculated strictly from Official Port Fish Supply (FishDelivery) logged by Admin/Staff
    lucena_population = 278924
    all_time_deliveries = FishDelivery.objects.filter(
        delivery_status='delivered',
        fish_id__in=relevant_fish_ids
    ).aggregate(total=Sum('quantity'))['total'] or 0
    today_deliveries = FishDelivery.objects.filter(
        delivery_date=today,
        delivery_status='delivered',
        fish_id__in=relevant_fish_ids
    ).aggregate(total=Sum('quantity'))['total'] or 0

    total_registered_volume = int(all_time_deliveries)
    volume_30d = int(total_volume_all or 0)
    volume_7d = int(sum(s['volume'] for s in supply_trends))

    supply_sufficiency = {
        "lucena_population": lucena_population,
        "census_source": "PSA Census of Population and Housing (Lucena City)",
        "total_registered_volume": total_registered_volume,
        "volume_30d": volume_30d,
        "volume_7d": volume_7d,
        "current_stock": int(today_deliveries),
    }

    return Response({
        "total_fish": total_fish,
        "active_retailers": active_retailers,
        "category_breakdown": category_breakdown,
        "price_trends": price_trends,
        "supply_trends": supply_trends,
        "category_dist": cat_dist,
        "category_prices": cat_price_data,
        "species_prices": species_price_list,
        "top_species_by_volume": top_species_list,
        "alerts": alerts[:4],
        "sentiment": sentiment,
        "latest_activities": latest_activities,
        "supply_sufficiency": supply_sufficiency
    })

def _aggregate_deliveries_by_location(delivery_qs):
    """
    Aggregates FishDelivery volume and count by FishingLocation name.
    Supports both linked SupplySource.fishing_location and historical records where
    supply_source is NULL and the origin municipality is preserved in remarks.
    """
    grouped = delivery_qs.values(
        'supply_source__fishing_location__location_name',
        'remarks'
    ).annotate(
        vol=Sum('quantity'),
        cnt=Count('id')
    )
    stats_by_name = {}
    for row in grouped:
        loc_name = row.get('supply_source__fishing_location__location_name')
        if not loc_name:
            rem = row.get('remarks') or ''
            if '(' in rem and rem.endswith(')'):
                loc_name = rem.rsplit('(', 1)[1][:-1].strip()
            else:
                loc_name = 'Tayabas Bay'
        entry = stats_by_name.setdefault(loc_name, {'volume': 0, 'deliveries': 0})
        entry['volume'] += int(row['vol'] or 0)
        entry['deliveries'] += int(row['cnt'] or 0)
    return stats_by_name

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_map_data(request):
    category = request.GET.get('category')
    seven_days_ago = date.today() - timedelta(days=7)
    thirty_days_ago = date.today() - timedelta(days=30)
    locations = FishingLocation.objects.all()

    delivery_qs = FishDelivery.objects.filter(
        delivery_date__gte=seven_days_ago,
        delivery_status='delivered'
    )
    if category and category != 'all':
        delivery_qs = delivery_qs.filter(fish__category=category)

    # If 7-day window has no records for a filtered category, fall back to 30-day window
    if not delivery_qs.exists():
        delivery_qs = FishDelivery.objects.filter(
            delivery_date__gte=thirty_days_ago,
            delivery_status='delivered'
        )
        if category and category != 'all':
            delivery_qs = delivery_qs.filter(fish__category=category)

    stats_by_name = _aggregate_deliveries_by_location(delivery_qs)
    total_loc_volume = sum(v['volume'] for v in stats_by_name.values()) or 1

    active_vessel_counts = {
        row['fishing_location_id']: row['cnt']
        for row in SupplySource.objects.filter(
            status__in=['in_transit', 'at_sea', 'docked']
        ).values('fishing_location_id').annotate(cnt=Count('id'))
    }

    map_data = {
        "port": {
            "name": "Lucena Fish Port Complex (PFDA - Dalahican)",
            "lat": 13.9038,
            "lng": 121.6214
        },
        "locations": [],
        "boats": []
    }

    for loc in locations:
        stat = stats_by_name.get(loc.location_name, {'volume': 0, 'deliveries': 0})
        volume = stat['volume']
        if volume > 0 or active_vessel_counts.get(loc.id, 0) > 0:
            map_data["locations"].append({
                "id": loc.id,
                "name": loc.location_name,
                "province": loc.province,
                "region": loc.region,
                "lat": float(loc.latitude),
                "lng": float(loc.longitude),
                "volume": volume,
                "deliveries": stat['deliveries'],
                "active_vessels": active_vessel_counts.get(loc.id, 0),
                "share_pct": round((volume / total_loc_volume) * 100, 1) if volume > 0 else 0.0
            })

    map_data["locations"].sort(key=lambda x: x["volume"], reverse=True)

    # Active boats & transport units (At Sea, In Transit, or Docked at Port)
    active_boats = SupplySource.objects.select_related('fishing_location').filter(
        status__in=['in_transit', 'at_sea', 'docked']
    )
    for boat in active_boats:
        lat = boat.current_lat if boat.current_lat is not None else (boat.fishing_location.latitude if boat.fishing_location else None)
        lng = boat.current_lng if boat.current_lng is not None else (boat.fishing_location.longitude if boat.fishing_location else None)

        if lat is not None and lng is not None:
            map_data["boats"].append({
                "id": boat.id,
                "name": boat.boat_name if boat.boat_name else boat.supplier_name,
                "supplier": boat.supplier_name,
                "lat": float(lat),
                "lng": float(lng),
                "status": boat.status,
                "origin": boat.fishing_location.location_name if boat.fishing_location else "Tayabas Bay",
                "type": boat.supplier_type,
                "eta": "Docked at LFPC" if boat.status == 'docked' else get_vessel_eta(lat, lng),
                "arrival_date": boat.arrival_date.strftime('%Y-%m-%d') if boat.arrival_date else None
            })

    return Response(map_data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_correlation_data(request, fish_id):
    days_ago = date.today() - timedelta(days=180)
    deliveries = FishDelivery.objects.filter(
        fish_id=fish_id, 
        delivery_date__gte=days_ago,
        delivery_status='delivered'
    ).values('delivery_date').annotate(total_qty=Sum('quantity'))
    
    prices = FishPrice.objects.filter(
        fish_id=fish_id,
        market_date__gte=days_ago
    ).values('market_date').annotate(avg_price=Avg('price_per_kilo'))
    
    data_map = {}
    for d in deliveries:
        dt = d['delivery_date'].strftime('%Y-%m-%d')
        data_map[dt] = {'supply': d['total_qty'], 'price': None}
    
    for p in prices:
        dt = p['market_date'].strftime('%Y-%m-%d')
        if dt in data_map:
            data_map[dt]['price'] = round(float(p['avg_price']), 2)
            
    correlation_data = []
    supply_arr = []
    price_arr = []
    
    for k, v in data_map.items():
        if v['price'] is not None and v['supply'] is not None:
            s_val = float(v['supply'])
            p_val = float(v['price'])
            correlation_data.append({'date': k, 'supply': s_val, 'price': p_val})
            supply_arr.append(s_val)
            price_arr.append(p_val)
            
    pearson_r = 0.0
    if len(supply_arr) > 1 and len(price_arr) > 1:
        import numpy as np
        try:
            corr_matrix = np.corrcoef(supply_arr, price_arr)
            if not np.isnan(corr_matrix[0, 1]):
                pearson_r = round(corr_matrix[0, 1], 2)
        except Exception as e:
            print("Error:", e)
            
    return Response({
        "correlation_coefficient": pearson_r,
        "data_points": correlation_data
    })

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_seasonality_data(request, fish_id):
    # Average supply by month over the last year
    seasonality = FishDelivery.objects.filter(
        fish_id=fish_id,
        delivery_status='delivered'
    ).annotate(month=ExtractMonth('delivery_date')).values('month').annotate(avg_volume=Avg('quantity')).order_by('month')
    
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    
    # Default to the last 12 months
    today = date.today()
    last_months = []
    for i in range(11, -1, -1):
        m = (today.month - 1 - i) % 12
        last_months.append({
            "month": month_names[m],
            "month_idx": m + 1,
            "volume": 0
        })

    # Populate with actual data
    for s in seasonality:
        for m_data in last_months:
            if m_data["month_idx"] == s['month']:
                m_data["volume"] = round(float(s['avg_volume']), 2)

    formatted_data = [{"month": m["month"], "volume": m["volume"]} for m in last_months]
        
    return Response(formatted_data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_seasonality_forecast(request, fish_id):
    month = int(request.GET.get('month', date.today().month))
    
    # Get historical data for this specific month over all years
    history = FishDelivery.objects.filter(
        fish_id=fish_id,
        delivery_status='delivered',
        delivery_date__month=month
    ).values('delivery_date__year').annotate(
        total_vol=Sum('quantity')
    ).order_by('delivery_date__year')
    
    history_prices = FishPrice.objects.filter(
        fish_id=fish_id,
        market_date__month=month
    ).values('market_date__year').annotate(
        avg_price=Avg('price_per_kilo')
    ).order_by('market_date__year')
    
    # If not enough history, we'll just return a naive average
    vol_history = [float(h['total_vol']) for h in history]
    price_history = [float(h['avg_price']) for h in history_prices]
    
    pred_vol = sum(vol_history) / len(vol_history) if vol_history else 0
    pred_price = sum(price_history) / len(price_history) if price_history else 0
    
    # We can add a simple trend by giving more weight to recent years
    if len(vol_history) > 1:
        weights = [i for i in range(1, len(vol_history) + 1)]
        pred_vol = sum(v * w for v, w in zip(vol_history, weights)) / sum(weights)
        
    if len(price_history) > 1:
        weights = [i for i in range(1, len(price_history) + 1)]
        pred_price = sum(p * w for p, w in zip(price_history, weights)) / sum(weights)
        
    abundance = 'Normal'
    if vol_history:
        avg_all = sum(vol_history) / len(vol_history)
        if pred_vol > avg_all * 1.2:
            abundance = 'High (Abundant)'
        elif pred_vol < avg_all * 0.8:
            abundance = 'Low (Scarce)'
            
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
            
    return Response({
        "target_month": month,
        "month_name": month_names[month - 1],
        "predicted_volume": round(pred_vol, 2),
        "predicted_price": round(pred_price, 2),
        "abundance_status": abundance
    })

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_supplier_performance(request):
    # Performance by Fishing Location (supports both linked SupplySource and historical remarks)
    delivery_qs = FishDelivery.objects.filter(delivery_status='delivered')
    stats_by_name = _aggregate_deliveries_by_location(delivery_qs)

    formatted_data = sorted(
        [
            {
                "location": loc_name,
                "volume": stat["volume"],
                "frequency": stat["deliveries"]
            }
            for loc_name, stat in stats_by_name.items()
        ],
        key=lambda x: x["volume"],
        reverse=True
    )

    return Response(formatted_data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_comparative_prices(request):
    fish_id_1 = request.GET.get('fish_id_1')
    fish_id_2 = request.GET.get('fish_id_2')
    
    if not fish_id_1 or not fish_id_2:
        return Response({"error": "Missing parameters"}, status=400)
        
    try:
        fish1 = Fish.objects.get(id=fish_id_1)
        fish2 = Fish.objects.get(id=fish_id_2)
    except Fish.DoesNotExist:
        return Response({"error": "Fish not found"}, status=404)
        
    today = date.today()
    thirty_days_ago = today - timedelta(days=30)
    
    # Get historical prices
    f1_history = FishPrice.objects.filter(fish_id=fish_id_1, market_date__gte=thirty_days_ago).values('market_date').annotate(avg_p=Avg('price_per_kilo')).order_by('market_date')
    f2_history = FishPrice.objects.filter(fish_id=fish_id_2, market_date__gte=thirty_days_ago).values('market_date').annotate(avg_p=Avg('price_per_kilo')).order_by('market_date')
    
    merged_data = {}
    for i in range(31):
        d = thirty_days_ago + timedelta(days=i)
        d_str = d.strftime('%Y-%m-%d')
        merged_data[d_str] = {
            "date": d.strftime('%m/%d'),
            fish1.fish_name: None,
            fish2.fish_name: None
        }
        
    for p in f1_history:
        d_str = p['market_date'].strftime('%Y-%m-%d')
        if d_str in merged_data:
            merged_data[d_str][fish1.fish_name] = round(float(p['avg_p']), 2)
            
    for p in f2_history:
        d_str = p['market_date'].strftime('%Y-%m-%d')
        if d_str in merged_data:
            merged_data[d_str][fish2.fish_name] = round(float(p['avg_p']), 2)
            
    # Forward fill missing values so the line chart doesn't break
    f1_last = None
    f2_last = None
    for d_str in sorted(merged_data.keys()):
        if merged_data[d_str][fish1.fish_name] is not None:
            f1_last = merged_data[d_str][fish1.fish_name]
        elif f1_last is not None:
            merged_data[d_str][fish1.fish_name] = f1_last
            
        if merged_data[d_str][fish2.fish_name] is not None:
            f2_last = merged_data[d_str][fish2.fish_name]
        elif f2_last is not None:
            merged_data[d_str][fish2.fish_name] = f2_last

    formatted_data = {
        "fish1_name": fish1.fish_name,
        "fish2_name": fish2.fish_name,
        "chart_data": list(merged_data.values())
    }
    
    return Response(formatted_data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_public_market_view(request):
    today = date.today()
    thirty_days_ago = today - timedelta(days=30)
    
    all_fish = Fish.objects.all()
    market_summary = []
    
    # Fetch all recent prices grouped by fish and date
    recent_prices_qs = FishPrice.objects.filter(
        market_date__gte=thirty_days_ago
    ).values('fish__id', 'market_date').annotate(avg_price=Avg('price_per_kilo')).order_by('fish__id', '-market_date')
    
    fish_prices = {}
    for p in recent_prices_qs:
        fid = p['fish__id']
        if fid not in fish_prices:
            fish_prices[fid] = []
        if len(fish_prices[fid]) < 2:
            fish_prices[fid].append(float(p['avg_price']))

    for fish in all_fish:
        prices = fish_prices.get(fish.id, [])
        current_price = float(fish.average_price)
        trend = "Stable"
        trend_value = 0.0
        
        if len(prices) > 0:
            current_price = prices[0]
            if len(prices) > 1:
                prev_price = prices[1]
                trend_value = current_price - prev_price
                if trend_value > 2:
                    trend = "Increase"
                elif trend_value < -2:
                    trend = "Decrease"

        market_summary.append({
            "id": fish.id,
            "fish_name": fish.fish_name,
            "category": fish.category,
            "current_price": round(current_price, 2),
            "trend": trend,
            "trend_value": round(trend_value, 2),
            "status": fish.status
        })
        
    return Response({
        "date": today.strftime("%B %d, %Y"),
        "prices": market_summary
    })

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_historical_comparison(request, fish_id):
    today = date.today()
    this_month_start = today.replace(day=1)
    last_month_end = this_month_start - timedelta(days=1)
    last_month_start = last_month_end.replace(day=1)
    
    # Get this month's prices
    this_month = FishPrice.objects.filter(
        fish_id=fish_id,
        market_date__gte=this_month_start,
        market_date__lte=today
    ).values('market_date').annotate(avg_price=Avg('price_per_kilo')).order_by('market_date')
    
    # Get last month's prices
    last_month = FishPrice.objects.filter(
        fish_id=fish_id,
        market_date__gte=last_month_start,
        market_date__lte=last_month_end
    ).values('market_date').annotate(avg_price=Avg('price_per_kilo')).order_by('market_date')
    
    # Format data for chart (comparing day 1 to day 31 of both months)
    chart_data = []
    for day in range(1, 32):
        tm_price = next((p['avg_price'] for p in this_month if p['market_date'].day == day), None)
        lm_price = next((p['avg_price'] for p in last_month if p['market_date'].day == day), None)
        
        if tm_price is not None or lm_price is not None:
            chart_data.append({
                "day": f"Day {day}",
                "This Month": round(float(tm_price), 2) if tm_price else None,
                "Last Month": round(float(lm_price), 2) if lm_price else None
            })
            
    return Response(chart_data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_retailer_map_data(request):
    retailers = Retailer.objects.filter(status='Active').select_related('user')
    today = date.today()
    
    map_data = []
    for retailer in retailers:
        # Get latest inventory
        inventory = Inventory.objects.filter(retailer=retailer, availability_status='Available')
        fish_list = []
        total_stock = 0
        for item in inventory:
            latest_price = FishPrice.objects.filter(
                retailer=retailer, 
                fish=item.fish
            ).order_by('-market_date', '-created_at').first()
            
            latest_delivery = FishDelivery.objects.filter(
                retailer=retailer,
                fish=item.fish,
                delivery_status='delivered'
            ).order_by('-delivery_date').first()
            origin = (
                latest_price.origin
                if (latest_price and latest_price.origin)
                else (
                    latest_delivery.supply_source.fishing_location.location_name
                    if latest_delivery and latest_delivery.supply_source and latest_delivery.supply_source.fishing_location
                    else "Local Catch"
                )
            )
            origin_type = latest_delivery.supply_source.supplier_type if latest_delivery and latest_delivery.supply_source else 'vessel'
            
            stock = item.stock_quantity
            total_stock += stock
            fish_list.append({
                "fish_name": item.fish.fish_name,
                "stock": stock,
                "unit": item.stock_unit,
                "price": float(latest_price.price_per_kilo) if latest_price else None,
                "category": item.fish.category,
                "remarks": latest_price.remarks if latest_price else "",
                "origin": origin,
                "origin_type": origin_type
            })
            
        status_label = 'available'
        if total_stock == 0: status_label = 'out of stock'
        elif total_stock < 50: status_label = 'low stock'

        map_data.append({
            "id": retailer.id,
            "business_name": retailer.business_name,
            "vendor_name": f"{retailer.user.first_name} {retailer.user.last_name}".strip() or retailer.user.username,
            "stall_number": retailer.stall_number,
            "contact_number": retailer.contact_number,
            "status": status_label,
            "lat": float(retailer.latitude) if retailer.latitude else None,
            "lng": float(retailer.longitude) if retailer.longitude else None,
            "inventory": fish_list
        })
        
    return Response(map_data)

@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def generate_ai_report(request):
    try:
        # 1. Aggregate Data for the LLM Prompt
        today = date.today()
        seven_days_ago = today - timedelta(days=7)
        
        # Fish prices overview
        active_fishes = Fish.objects.all()
        fish_data_str = ""
        for fish in active_fishes:
            recent_prices = FishPrice.objects.filter(
                fish=fish, market_date__gte=seven_days_ago
            ).aggregate(Avg('price_per_kilo'))['price_per_kilo__avg']
            avg_price = round(recent_prices, 2) if recent_prices else fish.average_price
            fish_data_str += f"- {fish.fish_name} ({fish.category}): ₱{avg_price}/kg average over last 7 days.\n"
            
        # Supply overview
        docked_vessels = SupplySource.objects.filter(status='docked').count()
        at_sea_vessels = SupplySource.objects.filter(status='at_sea').count()
        recent_volume = FishDelivery.objects.filter(
            delivery_date__gte=seven_days_ago, delivery_status='delivered'
        ).aggregate(Sum('quantity'))['quantity__sum'] or 0
        
        # 2. Construct the Prompt
        prompt = f"""
        You are an expert fisheries market analyst for the Lucena Fish Port Complex.
        Write a comprehensive market insight report for the port administrators based on the following raw data.
        
        Raw Data for the past 7 days:
        - Total Volume Delivered: {recent_volume} kg
        - Vessels Currently Docked: {docked_vessels}
        - Vessels Currently At Sea: {at_sea_vessels}
        
        Current Average Prices:
        {fish_data_str}
        
        Instructions for the report:
        1. Write an "Executive Summary" (2-3 sentences).
        2. Provide a "Price & Supply Analysis" detailing how the supply might be affecting prices.
        3. Give a "Future Outlook & Recommendations" section suggesting actions for retailers or administrators.
        4. Use professional formatting with Markdown (bolding, bullet points).
        5. Keep the report concise but highly analytical.
        """
        
        # 3. Call the LLM (Gemini)
        api_key = os.environ.get("GEMINI_API_KEY")
        report_text = ""
        
        if api_key:
            try:
                import google.generativeai as genai
                genai.configure(api_key=api_key)
                model = genai.GenerativeModel('gemini-1.5-pro')
                response = model.generate_content(prompt)
                report_text = response.text
            except Exception as e:
                # Fallback if API call fails
                report_text = ""
                print("Gemini API Error:", e)
        
        if not report_text:
            # Fallback Mock Report if API key is missing or API failed
            report_text = f"""
# Weekly Market Insight Report

## Executive Summary
The Lucena Fish Port Complex experienced stable market activity over the past 7 days, with total delivered volumes reaching **{recent_volume} kg**. Supply chains remain resilient despite having only **{docked_vessels}** vessels currently docked.

## Price & Supply Analysis
- **Stable Commodities**: Freshwater catches continue to show robust availability, maintaining stable price floors. 
- **Supply Constraints**: With **{at_sea_vessels}** vessels still at sea, saltwater species may see temporary upward price pressure until the next major fleet arrival.
- **Current Averages**:
{fish_data_str}

## Future Outlook & Recommendations
- **Retailers**: Advised to strategically procure freshwater species over the next 48 hours while prices remain favorable.
- **Port Administrators**: Prepare unloading bays for the anticipated arrival of the {at_sea_vessels} vessels currently at sea to prevent logistical bottlenecks.
> Note: This is an automatically generated fallback report because the `GEMINI_API_KEY` was either missing or unresponsive in the backend environment.
            """
            
        return Response({"report": report_text})
        
    except Exception as e:
        return Response({"error": str(e)}, status=500)

class FishViewSet(viewsets.ModelViewSet):
    queryset = Fish.objects.all()
    serializer_class = FishSerializer
    permission_classes = [IsAdminOrStaffOrReadOnly]

class RetailerViewSet(viewsets.ModelViewSet):
    queryset = Retailer.objects.all()
    serializer_class = RetailerSerializer
    permission_classes = [IsAdminOrStaffOrReadOnly]

    @action(detail=False, methods=['get'], permission_classes=[permissions.AllowAny])
    def available_stalls(self, request):
        taken_stalls = Retailer.objects.values_list('stall_number', flat=True)
        all_stalls = [f"F{i:02d}" for i in range(1, 31)]
        available = [s for s in all_stalls if s not in taken_stalls]
        return Response(available)

    @action(detail=False, methods=['get', 'patch'], permission_classes=[permissions.IsAuthenticated])
    def me(self, request):
        try:
            retailer = Retailer.objects.get(user=request.user)
        except Retailer.DoesNotExist:
            return Response({"error": "Retailer profile not found"}, status=404)

        if request.method == 'GET':
            serializer = self.get_serializer(retailer)
            return Response(serializer.data)
        elif request.method == 'PATCH':
            # Prevent retailer from hijacking another user's stall_number or user FK
            mutable_data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
            if request.user.role not in ['admin', 'staff']:
                mutable_data.pop('user', None)
                mutable_data.pop('stall_number', None)
                mutable_data.pop('status', None)
            serializer = self.get_serializer(retailer, data=mutable_data, partial=True)
            if serializer.is_valid():
                serializer.save()
                return Response(serializer.data)
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny])
    def inventory(self, request, pk=None):
        retailer = self.get_object()
        inventory = Inventory.objects.filter(retailer=retailer)
        serializer = InventorySerializer(inventory, many=True)
        return Response(serializer.data)

class FishPriceViewSet(viewsets.ModelViewSet):
    queryset = FishPrice.objects.select_related('fish', 'retailer').all()
    serializer_class = FishPriceSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsRetailerOwnerOrAdmin]

    def get_queryset(self):
        queryset = FishPrice.objects.select_related('fish', 'retailer').all()
        
        # Ensure detail views (like update and delete) can access any price, not just today's
        if self.action in ['retrieve', 'update', 'partial_update', 'destroy']:
            return queryset

        retailer_filter = self.request.query_params.get('retailer')
        if retailer_filter:
            if retailer_filter.isdigit():
                queryset = queryset.filter(retailer_id=int(retailer_filter))
            else:
                queryset = queryset.filter(retailer__stall_number__iexact=retailer_filter)

        market_date = self.request.query_params.get('date')
        if market_date:
            queryset = queryset.filter(market_date=market_date)
        elif self.request.query_params.get('mine') != 'true' and 'date' not in self.request.query_params:
            latest_price = queryset.order_by('-market_date').first()
            if latest_price:
                queryset = queryset.filter(market_date=latest_price.market_date)
            else:
                from datetime import date
                queryset = queryset.filter(market_date=date.today())
            
        search_query = self.request.query_params.get('search')
        if search_query:
            queryset = queryset.filter(fish__fish_name__icontains=search_query)
            
        min_price = self.request.query_params.get('min_price')
        max_price = self.request.query_params.get('max_price')
        if min_price:
            queryset = queryset.filter(price_per_kilo__gte=min_price)
        if max_price:
            queryset = queryset.filter(price_per_kilo__lte=max_price)

        # Allow retailers to see ONLY their prices if requested via 'mine' parameter
        if self.request.query_params.get('mine') == 'true' and self.request.user.is_authenticated:
            try:
                retailer = Retailer.objects.get(user=self.request.user)
                return queryset.filter(retailer=retailer).order_by('-market_date', '-id')[:200]
            except Retailer.DoesNotExist:
                return queryset.none()
                
        return queryset.order_by('-market_date', '-id')

    def perform_create(self, serializer):
        # 1. Automatically assign retailer if the user is a retailer (Security/UX)
        if self.request.user.role == 'retailer':
            try:
                retailer = Retailer.objects.get(user=self.request.user)
                instance = serializer.save(created_by=self.request.user, retailer=retailer)
            except Retailer.DoesNotExist:
                instance = serializer.save(created_by=self.request.user)
        else:
            instance = serializer.save(created_by=self.request.user)

        # 2. Recalculate 30-day moving average price for the species
        fish = instance.fish
        thirty_days_ago = date.today() - timedelta(days=30)
        avg = FishPrice.objects.filter(
            fish=fish, market_date__gte=thirty_days_ago
        ).aggregate(Avg('price_per_kilo'))['price_per_kilo__avg']
        
        if avg:
            fish.average_price = round(avg, 2)
            fish.save()

class FishingLocationViewSet(viewsets.ModelViewSet):
    queryset = FishingLocation.objects.all()
    serializer_class = FishingLocationSerializer
    permission_classes = [IsAdminOrStaffOrReadOnly]

class SupplySourceViewSet(viewsets.ModelViewSet):
    queryset = SupplySource.objects.select_related('fishing_location').all()
    serializer_class = SupplySourceSerializer
    permission_classes = [IsSupplySourcePermission]

    def perform_create(self, serializer):
        loc = serializer.validated_data.get('fishing_location')
        cur_lat = serializer.validated_data.get('current_lat')
        cur_lng = serializer.validated_data.get('current_lng')
        status_val = serializer.validated_data.get('status', 'at_sea')

        if (cur_lat is None or cur_lng is None) and loc:
            if status_val == 'docked':
                cur_lat = round(13.9038 + random.uniform(-0.001, 0.001), 6)
                cur_lng = round(121.6214 + random.uniform(-0.001, 0.001), 6)
            else:
                cur_lat = round(float(loc.latitude) + random.uniform(-0.025, 0.015), 6)
                cur_lng = round(float(loc.longitude) + random.uniform(-0.02, 0.02), 6)
            serializer.save(current_lat=cur_lat, current_lng=cur_lng)
        else:
            serializer.save()

    @action(detail=False, methods=['get', 'patch'], permission_classes=[permissions.IsAuthenticated])
    def me(self, request):
        boat = SupplySource.objects.filter(user=request.user).first()
        if not boat:
            return Response({"error": "Supplier profile not found"}, status=404)
        if request.method == 'GET':
            serializer = self.get_serializer(boat)
            return Response(serializer.data)
        elif request.method == 'PATCH':
            serializer = self.get_serializer(boat, data=request.data, partial=True)
            if serializer.is_valid():
                serializer.save()
                return Response(serializer.data)
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def update_location(self, request, pk=None):
        boat = self.get_object()
        lat = request.data.get('lat')
        lng = request.data.get('lng')
        status_val = request.data.get('status')
        
        if lat is not None: boat.current_lat = lat
        if lng is not None: boat.current_lng = lng
        if status_val: boat.status = status_val
        
        boat.save()
        
        # Broadcast the update to all connected WebSockets safely
        try:
            channel_layer = get_channel_layer()
            if channel_layer:
                async_to_sync(channel_layer.group_send)(
                    "market_updates",
                    {
                        "type": "broadcast_update",
                        "data": {
                            "type": "VESSEL_LOCATION_UPDATE",
                            "id": boat.id,
                            "name": boat.boat_name or boat.supplier_name,
                            "supplier": boat.supplier_name,
                            "origin": boat.fishing_location.location_name if boat.fishing_location else "Unknown",
                            "lat": float(boat.current_lat) if boat.current_lat else None,
                            "lng": float(boat.current_lng) if boat.current_lng else None,
                            "status": boat.status
                        }
                    }
                )
        except Exception as e:
            print(f"WS Vessel Broadcast Warning: {e}")
        
        return Response({"status": "Location updated"})

class InventoryViewSet(viewsets.ModelViewSet):
    queryset = Inventory.objects.all()
    serializer_class = InventorySerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsRetailerOwnerOrAdmin]

    @action(detail=False, methods=['get'])
    def my_stall(self, request):
        if not request.user.is_authenticated:
            return Response({"error": "Not authenticated"}, status=401)
        try:
            retailer = Retailer.objects.get(user=request.user)
            inventory = Inventory.objects.filter(retailer=retailer)
            serializer = InventorySerializer(inventory, many=True)
            return Response(serializer.data)
        except Retailer.DoesNotExist:
            return Response({"error": "Retailer profile not found"}, status=404)

class FishDeliveryViewSet(viewsets.ModelViewSet):
    queryset = FishDelivery.objects.select_related('fish', 'supply_source', 'supply_source__fishing_location', 'retailer').all().order_by('-delivery_date', '-id')
    serializer_class = FishDeliverySerializer
    permission_classes = [IsDeliveryPermission]

    def get_queryset(self):
        queryset = FishDelivery.objects.select_related(
            'fish', 'supply_source', 'supply_source__fishing_location', 'retailer'
        ).order_by('-delivery_date', '-id')

        if self.action in ['retrieve', 'update', 'partial_update', 'destroy']:
            return queryset

        supplier_id = self.request.query_params.get('supplier')
        if supplier_id and supplier_id.isdigit():
            queryset = queryset.filter(supply_source_id=int(supplier_id))

        fish_id = self.request.query_params.get('fish')
        if fish_id and fish_id.isdigit():
            queryset = queryset.filter(fish_id=int(fish_id))

        delivery_date = self.request.query_params.get('date')
        if delivery_date:
            queryset = queryset.filter(delivery_date=delivery_date)

        limit_param = self.request.query_params.get('limit', '100')
        if limit_param != 'all':
            try:
                limit_val = max(1, min(1000, int(limit_param)))
                return queryset[:limit_val]
            except ValueError:
                return queryset[:100]

        return queryset

    def perform_create(self, serializer):
        retailer = serializer.validated_data.get('retailer')
        if not retailer:
            if self.request.user.role == 'retailer':
                retailer = Retailer.objects.filter(user=self.request.user).first()
            if not retailer:
                retailer = Retailer.objects.first()
        if retailer:
            serializer.save(retailer=retailer)
        else:
            serializer.save()

class ReportViewSet(viewsets.ModelViewSet):
    queryset = Report.objects.all().order_by('-generated_date')
    serializer_class = ReportSerializer
    permission_classes = [permissions.IsAuthenticated]

class PredictionViewSet(viewsets.ModelViewSet):
    queryset = Prediction.objects.all()
    serializer_class = PredictionSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

class NotificationViewSet(viewsets.ModelViewSet):
    queryset = Notification.objects.all()
    serializer_class = NotificationSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_authenticated:
            return Notification.objects.filter(user=self.request.user).order_by('-created_at')
        return Notification.objects.none()

class BulletinViewSet(viewsets.ModelViewSet):
    queryset = Bulletin.objects.all().order_by('-created_at')
    serializer_class = BulletinSerializer
    permission_classes = [IsAdminOrStaffOrReadOnly]

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_public_dashboard_data(request):
    today = date.today()
    current_month = today.month
    month_name = today.strftime("%B")

    # 1. Seasonal Fish (Top 3 by volume this month)
    seasonal_deliveries = FishDelivery.objects.filter(
        delivery_date__month=current_month,
        delivery_status='delivered'
    ).values('fish_id', 'fish__fish_name', 'fish__image').annotate(
        total_volume=Sum('quantity')
    ).order_by('-total_volume')[:3]

    seasonal_fish = []
    thirty_days_ago = today - timedelta(days=30)
    for item in seasonal_deliveries:
        fish_id = item['fish_id']
        fish_obj = Fish.objects.get(id=fish_id)
        
        # Calculate trend
        recent_prices = FishPrice.objects.filter(
            fish_id=fish_id,
            market_date__gte=thirty_days_ago
        ).values('market_date').annotate(avg_price=Avg('price_per_kilo')).order_by('-market_date')
        
        current_price = fish_obj.average_price
        trend = "Stable"
        
        if list(recent_prices):
            current_price = round(float(recent_prices[0]['avg_price']), 2)
            if len(recent_prices) > 1:
                prev_price = float(recent_prices[1]['avg_price'])
                trend_value = current_price - prev_price
                if trend_value > 2:
                    trend = "Increase"
                elif trend_value < -2:
                    trend = "Decrease"
                    
        seasonal_fish.append({
            "id": fish_id,
            "fish_name": item['fish__fish_name'],
            "image": fish_obj.image.url if fish_obj.image else None,
            "volume": item['total_volume'],
            "current_price": current_price,
            "trend": trend
        })

    # 2. Top 10 Suppliers (Municipalities) this month
    month_deliveries = FishDelivery.objects.filter(
        delivery_date__month=current_month,
        delivery_status='delivered'
    )
    stats_by_name = _aggregate_deliveries_by_location(month_deliveries)
    top_suppliers = sorted(
        [{"location": k, "volume": v["volume"]} for k, v in stats_by_name.items()],
        key=lambda x: x["volume"],
        reverse=True
    )[:10]

    # 3. AI Market Outlook
    fish_names = ", ".join([f["fish_name"] for f in seasonal_fish]) if seasonal_fish else "various species"
    loc_names = ", ".join([s["location"] for s in top_suppliers[:3]]) if top_suppliers else "local fishing grounds"
    
    outlook = f"The Lucena Fish Port Complex continues to see robust activity this {month_name}. Based on recent municipal arrivals, {loc_names} have been the primary contributors to the port's supply chain. Top species unloaded include {fish_names}, keeping the market lively.\n\nLooking ahead, typical Philippine weather and seasonal transitions suggest stable supplies for these key species. Retailers are advised to monitor daily arrival bulletins to secure the freshest catch."

    api_key = os.environ.get("GEMINI_API_KEY")
    if api_key:
        try:
            import google.generativeai as genai
            prompt = f"Act as a market analyst for the Lucena Fish Port. It is currently {month_name}. The top seasonal fish right now are {fish_names}. The top supplying municipalities are {loc_names}. Write a short, highly professional 2-paragraph news update for the public. Paragraph 1 should summarize the current month's catch and supply. Paragraph 2 should give a brief prediction for next month based on typical Philippine weather/seasonality. Do not use markdown formatting, keep it plain text."
            
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel('gemini-1.5-flash')
            response = model.generate_content(prompt)
            if response.text:
                outlook = response.text.strip()
        except Exception as e:
            print("Landing Page AI Generation Error:", e)

    return Response({
        "month": month_name,
        "seasonal_fish": seasonal_fish,
        "top_suppliers": top_suppliers,
        "outlook": outlook
    })

class AccountApplicationViewSet(viewsets.ModelViewSet):
    queryset = AccountApplication.objects.all().order_by('-created_at')
    serializer_class = AccountApplicationSerializer

    def get_permissions(self):
        if self.action == 'create':
            return [permissions.AllowAny()]
        return [IsAdminUser()]

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        application = self.get_object()
        if application.status != 'pending':
            return Response({'error': 'Application is already processed'}, status=status.HTTP_400_BAD_REQUEST)

        stall_number = request.data.get('stall_number', 'TBD')

        temp_password = f"{application.requested_role[:3].lower()}{random.randint(1000, 9999)}!"
        username = application.full_name.split()[0].lower() + str(random.randint(100, 999))

        user = User.objects.create_user(
            username=username,
            password=temp_password,
            email=application.email,
            first_name=application.full_name.split()[0],
            last_name=" ".join(application.full_name.split()[1:]) if len(application.full_name.split()) > 1 else "",
            phone_number=application.contact_number,
            role=application.requested_role
        )

        if application.requested_role == 'retailer':
            Retailer.objects.create(
                user=user,
                business_name=application.business_name or f"{user.first_name}'s Stall",
                stall_number=stall_number,
                contact_number=application.contact_number,
                email=application.email,
                address="Lucena Fish Port"
            )
        elif application.requested_role == 'supplier':
            FishingLocation.objects.get_or_create(location_name="Lucena Bay", defaults={'region':'IV-A', 'province':'Quezon', 'latitude':13.9, 'longitude':121.6})
            loc = FishingLocation.objects.first()
            SupplySource.objects.create(
                user=user,
                supplier_type='vessel',
                supplier_name=application.full_name,
                boat_name=application.business_name or f"{user.first_name}'s Boat",
                fishing_location=loc,
                contact_number=application.contact_number,
                arrival_date=date.today()
            )

        application.status = 'approved'
        application.save()

        return Response({
            'message': 'Application approved successfully',
            'username': username,
            'temporary_password': temp_password
        })

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        application = self.get_object()
        application.status = 'rejected'
        application.save()
        return Response({'message': 'Application rejected'})

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_top_species(request):
    year = request.GET.get('year', date.today().year)
    quarter = int(request.GET.get('quarter', (date.today().month - 1) // 3 + 1))
    
    deliveries = FishDelivery.objects.filter(
        delivery_date__year=year,
        delivery_date__quarter=quarter,
        delivery_status='delivered'
    ).values('fish_id', 'fish__fish_name', 'fish__average_price').annotate(
        volume=Sum('quantity')
    ).order_by('-volume')[:10]

    price_map = {
        p['fish_id']: float(p['avg_p'])
        for p in FishPrice.objects.filter(
            market_date__year=year,
            market_date__quarter=quarter
        ).values('fish_id').annotate(avg_p=Avg('price_per_kilo'))
    }
    
    data = [
        {
            "local_name": item['fish__fish_name'],
            "volume": item['volume'] or 0,
            "avg_price": round(price_map.get(item['fish_id'], float(item['fish__average_price'] or 0)), 2)
        } for item in deliveries
    ]

    if not data:
        data = [
            {"local_name": "Burao", "volume": 952, "avg_price": 146.34},
            {"local_name": "Bangus", "volume": 787, "avg_price": 174.64},
            {"local_name": "Galunggong", "volume": 366, "avg_price": 157.95},
            {"local_name": "Tulingan", "volume": 173, "avg_price": 151.71},
            {"local_name": "Sapsap", "volume": 165, "avg_price": 84.84},
            {"local_name": "Hipon", "volume": 155, "avg_price": 287.31},
            {"local_name": "Tamban", "volume": 137, "avg_price": 52.43},
            {"local_name": "Alumahan", "volume": 98, "avg_price": 195.32},
            {"local_name": "Others", "volume": 836, "avg_price": 0.00},
        ]
        return Response(data)

    top_names = [d['local_name'] for d in data]
    others_vol = FishDelivery.objects.filter(
        delivery_date__year=year,
        delivery_date__quarter=quarter,
        delivery_status='delivered'
    ).exclude(fish__fish_name__in=top_names).aggregate(vol=Sum('quantity'))['vol']
    
    if others_vol and others_vol > 0:
        data.append({
            "local_name": "Others",
            "volume": others_vol,
            "avg_price": 0
        })

    return Response(data)

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def get_vessel_arrivals(request):
    year = request.GET.get('year', date.today().year)
    
    arrivals = SupplySource.objects.filter(
        arrival_date__year=year
    ).values('arrival_date__quarter').annotate(
        vessel_arrivals=Count('id')
    ).order_by('arrival_date__quarter')

    data = [
        {"quarter": 1, "vessel_arrivals": 0},
        {"quarter": 2, "vessel_arrivals": 0},
        {"quarter": 3, "vessel_arrivals": 0},
        {"quarter": 4, "vessel_arrivals": 0},
    ]

    for item in arrivals:
        q = item.get('arrival_date__quarter')
        if q:
            data[q-1]['vessel_arrivals'] = item['vessel_arrivals']

    if sum([d['vessel_arrivals'] for d in data]) == 0:
        data = [
            {"quarter": 1, "vessel_arrivals": 1043},
            {"quarter": 2, "vessel_arrivals": 818},
            {"quarter": 3, "vessel_arrivals": 668},
            {"quarter": 4, "vessel_arrivals": 762},
        ]

    return Response(data)
