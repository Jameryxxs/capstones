from datetime import date, timedelta
from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient
from .models import User, Fish, Retailer, FishingLocation, SupplySource, FishDelivery


class DailySupplyRecordsAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.admin = User.objects.create_user(
            username='test_admin',
            email='admin@example.com',
            password='password123',
            role='admin',
            first_name='Admin',
            last_name='User',
        )
        self.staff = User.objects.create_user(
            username='test_staff',
            email='staff@example.com',
            password='password123',
            role='staff',
            first_name='Port',
            last_name='Staff',
        )
        self.retailer_user = User.objects.create_user(
            username='test_retailer',
            email='ret@example.com',
            password='password123',
            role='retailer',
        )
        self.retailer = Retailer.objects.create(
            user=self.retailer_user,
            business_name='Stall One Seafood',
            stall_number='A-01',
            contact_number='09171234567',
            email='ret@example.com',
            address='Dalahican, Lucena City',
        )

        self.galunggong = Fish.objects.create(
            fish_name='Galunggong',
            category='saltwater',
            average_price=Decimal('180.00'),
        )
        self.tilapia = Fish.objects.create(
            fish_name='Tilapia',
            category='freshwater',
            average_price=Decimal('140.00'),
        )

        self.loc_bay = FishingLocation.objects.create(
            location_name='Tayabas Bay',
            region='CALABARZON',
            province='Quezon',
            latitude=Decimal('13.8200'),
            longitude=Decimal('121.6400'),
        )
        self.loc_mauban = FishingLocation.objects.create(
            location_name='Mauban',
            region='CALABARZON',
            province='Quezon',
            latitude=Decimal('14.1833'),
            longitude=Decimal('121.7333'),
        )
        self.vessel = SupplySource.objects.create(
            supplier_type='vessel',
            supplier_name='Juan Dela Cruz',
            boat_name='MV Quezon Star',
            fishing_location=self.loc_bay,
            contact_number='09170000001',
            status='docked',
            arrival_date=date(2026, 12, 6),
        )
        self.truck = SupplySource.objects.create(
            supplier_type='external',
            supplier_name='Mauban Ponds Co.',
            boat_name='Cold-Chain Van #2',
            fishing_location=self.loc_mauban,
            contact_number='09170000002',
            status='arrived',
            arrival_date=date(2026, 12, 6),
        )

        self.d_prev = date(2026, 12, 5)
        self.d_latest = date(2026, 12, 6)

        self.deliv_1 = FishDelivery.objects.create(
            fish=self.galunggong,
            supply_source=self.vessel,
            retailer=self.retailer,
            quantity=12000,
            delivery_date=self.d_latest,
            delivery_status='delivered',
            remarks='Morning catch unloading',
        )
        self.deliv_2 = FishDelivery.objects.create(
            fish=self.tilapia,
            supply_source=self.truck,
            retailer=None,
            quantity=6000,
            delivery_date=self.d_latest,
            delivery_status='delivered',
            remarks='Freshwater pond harvest',
        )
        self.deliv_cancelled = FishDelivery.objects.create(
            fish=self.galunggong,
            supply_source=self.vessel,
            retailer=None,
            quantity=9999,
            delivery_date=self.d_latest,
            delivery_status='cancelled',
            remarks='Duplicate entry voided',
        )
        self.deliv_prev = FishDelivery.objects.create(
            fish=self.galunggong,
            supply_source=self.vessel,
            retailer=None,
            quantity=10000,
            delivery_date=self.d_prev,
            delivery_status='delivered',
            remarks='Prior day unloading',
        )

    def test_daily_summary_single_day_excludes_cancelled_and_computes_deltas(self):
        res = self.client.get('/api/deliveries/daily-summary/', {'mode': 'single', 'date': '2026-12-06'})
        self.assertEqual(res.status_code, 200)
        body = res.json()

        self.assertTrue(body['is_single_day'])
        self.assertEqual(body['effective_start_date'], '2026-12-06')
        self.assertEqual(body['summary']['total_volume_kg'], 18000)
        self.assertEqual(body['summary']['total_volume_mt'], 18.0)
        self.assertEqual(body['summary']['total_unloadings'], 2)
        self.assertEqual(body['summary']['cancelled_count'], 1)
        self.assertEqual(body['summary']['unique_species_count'], 2)
        self.assertEqual(body['summary']['previous_period_kg'], 10000)
        self.assertEqual(body['summary']['change_kg'], 8000)
        self.assertEqual(body['summary']['change_pct'], 80.0)
        self.assertEqual(body['summary']['top_species']['name'], 'Galunggong')
        self.assertEqual(body['summary']['top_origin']['name'], 'Tayabas Bay')
        self.assertEqual(len(body['species_breakdown']), 2)
        self.assertEqual(len(body['origin_breakdown']), 2)
        self.assertEqual(len(body['entries']), 2)

        # Requesting status=all exposes the cancelled row in entries without inflating official total_volume_kg
        res_all = self.client.get('/api/deliveries/daily-summary/', {
            'mode': 'single',
            'date': '2026-12-06',
            'status': 'all',
        })
        self.assertEqual(res_all.status_code, 200)
        self.assertEqual(res_all.json()['summary']['total_volume_kg'], 18000)
        self.assertEqual(len(res_all.json()['entries']), 3)

    def test_daily_summary_range_and_filters(self):
        res = self.client.get('/api/deliveries/daily-summary/', {
            'mode': 'range',
            'start_date': '2026-12-05',
            'end_date': '2026-12-06',
        })
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertFalse(body['is_single_day'])
        self.assertEqual(body['summary']['total_volume_kg'], 28000)
        self.assertEqual(len(body['daily_records']), 2)
        self.assertEqual(body['daily_records'][0]['date'], '2026-12-06')
        self.assertEqual(body['daily_records'][0]['total_kg'], 18000)
        self.assertEqual(body['daily_records'][1]['date'], '2026-12-05')
        self.assertEqual(body['daily_records'][1]['total_kg'], 10000)

        # Filter by freshwater habitat
        res_fresh = self.client.get('/api/deliveries/daily-summary/', {
            'mode': 'range',
            'start_date': '2026-12-05',
            'end_date': '2026-12-06',
            'category': 'freshwater',
        })
        self.assertEqual(res_fresh.status_code, 200)
        self.assertEqual(res_fresh.json()['summary']['total_volume_kg'], 6000)
        self.assertEqual(res_fresh.json()['species_breakdown'][0]['fish_name'], 'Tilapia')

    def test_staff_create_without_retailer_keeps_general_market_pool(self):
        self.client.force_authenticate(user=self.staff)
        res = self.client.post('/api/deliveries/', {
            'fish': self.galunggong.id,
            'supply_source': self.vessel.id,
            'quantity': 500,
            'delivery_date': '2026-12-06',
            'delivery_status': 'delivered',
            'remarks': 'Wholesale bay unloading',
        }, format='json')
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertIsNone(data['retailer'])
        self.assertEqual(data['retailer_name'], 'General Market Pool')
        self.assertEqual(data['recorded_by_name'], 'Port Staff')

    def test_edit_and_delete_permissions(self):
        # Retailer cannot edit or delete deliveries
        self.client.force_authenticate(user=self.retailer_user)
        res_forbidden = self.client.patch(f'/api/deliveries/{self.deliv_1.id}/', {'quantity': 5000}, format='json')
        self.assertEqual(res_forbidden.status_code, 403)

        # Staff can edit and delete deliveries
        self.client.force_authenticate(user=self.staff)
        res_ok = self.client.patch(f'/api/deliveries/{self.deliv_1.id}/', {'quantity': 15000}, format='json')
        self.assertEqual(res_ok.status_code, 200)
        self.assertEqual(res_ok.json()['quantity'], 15000)

        res_del = self.client.delete(f'/api/deliveries/{self.deliv_2.id}/')
        self.assertEqual(res_del.status_code, 204)

    def test_supply_pdf_report_generation(self):
        res_single = self.client.get('/api/supply-report/', {'date': '2026-12-06'})
        self.assertEqual(res_single.status_code, 200)
        pdf_bytes = b''.join(res_single.streaming_content)
        self.assertTrue(pdf_bytes.startswith(b'%PDF-'))

        res_range = self.client.get('/api/supply-report/', {
            'period': 'weekly',
            'start_date': '2026-12-01',
            'end_date': '2026-12-07',
        })
        self.assertEqual(res_range.status_code, 200)
        pdf_range_bytes = b''.join(res_range.streaming_content)
        self.assertTrue(pdf_range_bytes.startswith(b'%PDF-'))
