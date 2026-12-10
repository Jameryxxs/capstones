from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from .models import FishPrice, FishDelivery, Bulletin, SupplySource, Inventory, Retailer, AccountApplication

def _safe_broadcast(data):
    """Broadcasts an event to the market_updates WebSocket group without crashing DB saves if the channel layer is unavailable."""
    try:
        channel_layer = get_channel_layer()
        if channel_layer:
            async_to_sync(channel_layer.group_send)(
                "market_updates",
                {
                    "type": "broadcast_update",
                    "data": data
                }
            )
    except Exception as e:
        print(f"WebSocket broadcast warning: {e}")

@receiver(post_delete, sender=FishPrice)
def sync_inventory_on_price_delete(sender, instance, **kwargs):
    # Find if there's any remaining price record for this fish and retailer
    latest_price = FishPrice.objects.filter(
        retailer=instance.retailer, 
        fish=instance.fish
    ).order_by('-market_date', '-created_at').first()
    
    if latest_price:
        # Revert inventory to the next latest available record
        Inventory.objects.update_or_create(
            fish=instance.fish,
            retailer=instance.retailer,
            defaults={
                'stock_quantity': latest_price.quantity_available,
                'availability_status': 'Available' if latest_price.quantity_available > 0 else 'Out of Stock'
            }
        )
    else:
        # No more records for this fish, completely remove from inventory
        Inventory.objects.filter(fish=instance.fish, retailer=instance.retailer).delete()

@receiver(post_save, sender=FishPrice)
def sync_price_to_inventory(sender, instance, created, **kwargs):
    # Update or create inventory record
    Inventory.objects.update_or_create(
        fish=instance.fish,
        retailer=instance.retailer,
        defaults={
            'stock_quantity': instance.quantity_available,
            'availability_status': 'Available' if instance.quantity_available > 0 else 'Out of Stock'
        }
    )
    
    # WebSocket Broadcast
    qty = instance.quantity_available or 0
    avail_label = 'Out of Stock' if qty <= 0 else ('Low Stock' if qty < 50 else 'Available')
    _safe_broadcast({
        "type": "PRICE_UPDATE",
        "fish_name": instance.fish.fish_name,
        "category": instance.fish.category,
        "price": float(instance.price_per_kilo),
        "retailer": instance.retailer.business_name if instance.retailer else "Market Stall",
        "stall_number": instance.retailer.stall_number if instance.retailer else "",
        "origin": instance.origin or "Local Catch",
        "availability": avail_label,
        "quantity": qty
    })

@receiver(post_save, sender=FishDelivery)
def broadcast_delivery_update(sender, instance, created, **kwargs):
    origin_name = (
        instance.supply_source.fishing_location.location_name
        if instance.supply_source and instance.supply_source.fishing_location
        else "Tayabas Bay"
    )
    source_name = (
        (instance.supply_source.boat_name or instance.supply_source.supplier_name)
        if instance.supply_source
        else "Port Unloading"
    )
    if created and instance.delivery_status == 'delivered':
        _safe_broadcast({
            "type": "DELIVERY_UPDATE",
            "fish_name": instance.fish.fish_name,
            "category": instance.fish.category,
            "quantity": instance.quantity,
            "source": source_name,
            "origin": origin_name,
            "delivery_date": str(instance.delivery_date)
        })
    else:
        _safe_broadcast({
            "type": "DELIVERY_SYNC",
            "delivery_id": instance.id,
            "delivery_status": instance.delivery_status,
            "delivery_date": str(instance.delivery_date)
        })


@receiver(post_delete, sender=FishDelivery)
def broadcast_delivery_delete(sender, instance, **kwargs):
    _safe_broadcast({
        "type": "DELIVERY_SYNC",
        "delivery_id": instance.id,
        "deleted": True,
        "delivery_date": str(instance.delivery_date)
    })

@receiver(post_save, sender=Bulletin)
def broadcast_bulletin(sender, instance, created, **kwargs):
    if created and instance.is_active:
        # 1. WebSocket Broadcast
        _safe_broadcast({
            "type": "BULLETIN_UPDATE",
            "title": instance.title,
            "category": instance.category
        })
        
        # 2. Database Notifications for all users
        from .models import User, Notification
        users = User.objects.filter(is_active=True)
        notifications = []
        for user in users:
            notifications.append(Notification(
                user=user,
                title=f"New Bulletin: {instance.title}",
                message=instance.content[:100] + "..." if len(instance.content) > 100 else instance.content,
                notification_type="system"
            ))
        if notifications:
            Notification.objects.bulk_create(notifications)

@receiver(post_save, sender=SupplySource)
def broadcast_vessel_location(sender, instance, **kwargs):
    if instance.current_lat and instance.current_lng:
        _safe_broadcast({
            "type": "VESSEL_LOCATION_UPDATE",
            "id": instance.id,
            "name": instance.boat_name or instance.supplier_name,
            "supplier": instance.supplier_name,
            "lat": float(instance.current_lat),
            "lng": float(instance.current_lng),
            "status": instance.status,
            "origin": instance.fishing_location.location_name if instance.fishing_location else "Unknown"
        })

@receiver(post_save, sender=AccountApplication)
def broadcast_new_application(sender, instance, created, **kwargs):
    if created:
        _safe_broadcast({
            "type": "NEW_APPLICATION_UPDATE",
            "id": instance.id,
            "full_name": instance.full_name,
            "requested_role": instance.requested_role,
            "status": instance.status,
            "created_at": instance.created_at.isoformat()
        })
