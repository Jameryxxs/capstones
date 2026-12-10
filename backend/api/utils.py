import io
import math
from pathlib import Path
from datetime import date, datetime, timedelta
from django.http import FileResponse
from django.db.models import Avg, Sum, Count
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.platypus import Table, TableStyle
from .models import FishPrice, Fish, FishDelivery, Notification, User

SEAL_IMAGE_PATH = Path(__file__).resolve().parent / "bantay_seals.png"


def create_system_notification(title, message, alert_type='system'):
    """
    Creates a notification for all active users regarding market or system alerts.
    """
    users = User.objects.filter(is_active=True)
    notifications = []
    for user in users:
        exists = Notification.objects.filter(
            user=user,
            title=title,
            is_read=False,
            created_at__date=date.today()
        ).exists()

        if not exists:
            notifications.append(Notification(
                user=user,
                title=title,
                message=message,
                notification_type=alert_type
            ))

    if notifications:
        Notification.objects.bulk_create(notifications)
        return True
    return False


def _draw_fish_silhouette(pdf, cx, cy, scale=1.0, angle=-18):
    """
    Draws a sleek, realistic swimming fish silhouette with dorsal fin, pectoral fin, and forked tail.
    """
    pdf.saveState()
    pdf.translate(cx, cy)
    pdf.rotate(angle)
    pdf.scale(scale, scale)
    pdf.setFillColor(colors.HexColor("#173b64"))

    # Streamlined fish body (nose at left (-42, 0), tail base at right (26, 0))
    body = pdf.beginPath()
    body.moveTo(-42, 0)
    body.curveTo(-26, 17, 6, 16, 26, 3)
    # Forked upper tail fin
    body.lineTo(44, 16)
    body.lineTo(36, 1)
    # Forked lower tail fin
    body.lineTo(43, -14)
    body.lineTo(26, -3)
    # Lower belly curve back to nose
    body.curveTo(6, -15, -24, -15, -42, 0)
    body.close()
    pdf.drawPath(body, fill=1, stroke=0)

    # Dorsal fin on top
    dorsal = pdf.beginPath()
    dorsal.moveTo(-10, 11)
    dorsal.curveTo(-2, 23, 8, 21, 14, 8)
    dorsal.close()
    pdf.drawPath(dorsal, fill=1, stroke=0)

    # Pectoral/ventral fin below
    ventral = pdf.beginPath()
    ventral.moveTo(-14, -9)
    ventral.lineTo(-4, -20)
    ventral.lineTo(2, -10)
    ventral.close()
    pdf.drawPath(ventral, fill=1, stroke=0)

    pdf.restoreState()


def draw_bantay_presyo_background(pdf, width, height, date_text, num_rows=10):
    """
    Draws the official PFDA - Lucena Fish Port Complex 'Bantay Presyo' square layout
    matching bantay_presyo_format/Screenshot 2026-06-28 013628.png.
    Canvas dimensions: 600 x 600 pt.
    """
    # White page background
    pdf.setFillColor(colors.white)
    pdf.rect(0, 0, width, height, fill=1, stroke=0)

    # 1. TOP-LEFT OFFICIAL DA & PFDA SEALS
    if SEAL_IMAGE_PATH.exists():
        try:
            pdf.drawImage(
                str(SEAL_IMAGE_PATH),
                24,
                height - 62,
                width=68,
                height=43,
                preserveAspectRatio=True,
                mask='auto'
            )
        except Exception:
            pass

    # 2. MAIN HORIZONTAL ROUNDED NAVY HEADER BANNER
    banner_x = 88
    banner_y = height - 110
    banner_w = 458
    banner_h = 64
    pdf.setFillColor(colors.HexColor("#1d4978"))
    pdf.roundRect(banner_x, banner_y, banner_w, banner_h, 12, fill=1, stroke=0)

    # Subtle darker left shading inside banner behind the tag
    pdf.setFillColor(colors.HexColor("#163960"))
    pdf.roundRect(banner_x, banner_y, 95, banner_h, 12, fill=1, stroke=0)

    # Header Banner Text (centered in the right visible area of the banner)
    text_center_x = 344
    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 11)
    pdf.drawCentredString(text_center_x, banner_y + 47, "PFDA \u2013 Lucena Fish Port Complex")

    pdf.setFont("Helvetica-Bold", 21)
    pdf.drawCentredString(text_center_x, banner_y + 24, "FISH PRICE MONITORING")

    pdf.setFont("Helvetica-Bold", 11)
    pdf.drawCentredString(text_center_x, banner_y + 9, f"for {date_text}")

    # 3. TILTED "BANTAY PRESYO" PRICE TAG (LEFT OF HEADER BANNER, NEVER OVERLAPPING TABLE)
    pdf.saveState()
    pdf.translate(103, height - 80)
    pdf.rotate(14)

    # Tag outer shadow / dark base
    pdf.setFillColor(colors.HexColor("#133357"))
    tag_path = pdf.beginPath()
    tag_path.moveTo(-66, 12)
    tag_path.lineTo(-50, 29)
    tag_path.lineTo(54, 29)
    tag_path.lineTo(54, -29)
    tag_path.lineTo(-50, -29)
    tag_path.lineTo(-66, -12)
    tag_path.close()
    pdf.drawPath(tag_path, fill=1, stroke=0)

    # Tag inner fill (two-tone blue left tip + deep navy right body)
    pdf.setFillColor(colors.HexColor("#183f6b"))
    inner_tag = pdf.beginPath()
    inner_tag.moveTo(-63, 10)
    inner_tag.lineTo(-48, 26)
    inner_tag.lineTo(51, 26)
    inner_tag.lineTo(51, -26)
    inner_tag.lineTo(-48, -26)
    inner_tag.lineTo(-63, -10)
    inner_tag.close()
    pdf.drawPath(inner_tag, fill=1, stroke=0)

    # Lighter blue accent on the left bevel of the tag
    pdf.setFillColor(colors.HexColor("#22568c"))
    left_bevel = pdf.beginPath()
    left_bevel.moveTo(-63, 10)
    left_bevel.lineTo(-48, 26)
    left_bevel.lineTo(-32, 26)
    left_bevel.lineTo(-32, -26)
    left_bevel.lineTo(-48, -26)
    left_bevel.lineTo(-63, -10)
    left_bevel.close()
    pdf.drawPath(left_bevel, fill=1, stroke=0)

    # Punch hole on the left of the price tag
    pdf.setFillColor(colors.white)
    pdf.circle(-52, 0, 3.6, fill=1, stroke=0)

    # "BANTAY" & "PRESYO" bold white typography inside the tag
    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 19.5)
    pdf.drawCentredString(-1, 4, "BANTAY")

    pdf.setFont("Helvetica-Bold", 18.5)
    pdf.drawCentredString(-4, -18, "PRESYO")

    # Peso horizontal double-bar accent across the 'P' of PRESYO
    pdf.setStrokeColor(colors.white)
    pdf.setLineWidth(1.4)
    pdf.line(-44, -9, -31, -9)
    pdf.line(-44, -12, -31, -12)

    # Stylized fish-tail wave swoosh on the right of PRESYO
    pdf.setLineWidth(2.0)
    pdf.bezier(32, -7, 42, 0, 45, -8, 49, -4)
    pdf.bezier(33, -13, 43, -9, 46, -18, 50, -14)
    pdf.restoreState()

    # Hanging price-tag string loop on the far-left margin (x = 12..48, clear of the table at x = 68)
    pdf.saveState()
    pdf.setStrokeColor(colors.HexColor("#4b5563"))
    pdf.setLineWidth(1.1)
    string_path = pdf.beginPath()
    string_path.moveTo(52, height - 92)
    string_path.curveTo(18, height - 84, 8, height - 142, 28, height - 154)
    string_path.curveTo(45, height - 162, 42, height - 110, 52, height - 94)
    pdf.drawPath(string_path, fill=0, stroke=1)
    pdf.restoreState()

    # 4. BOTTOM MULTI-LAYERED OCEAN WAVES & FISH SILHOUETTES
    # Fish silhouettes swimming above the right wave crest (placed before front wave so tails tuck naturally)
    _draw_fish_silhouette(pdf, 405, 86, scale=0.72, angle=-12)
    _draw_fish_silhouette(pdf, 530, 88, scale=1.18, angle=-24)
    if num_rows <= 8:
        _draw_fish_silhouette(pdf, 455, 132, scale=0.42, angle=-15)

    # Layer 1 (Back soft slate-blue wave cresting on the left)
    pdf.setFillColor(colors.HexColor("#9ab0c7"))
    wave_back = pdf.beginPath()
    wave_back.moveTo(0, 96)
    wave_back.curveTo(130, 52, 260, 38, 420, 52)
    wave_back.curveTo(500, 60, 560, 55, width, 42)
    wave_back.lineTo(width, 0)
    wave_back.lineTo(0, 0)
    wave_back.close()
    pdf.drawPath(wave_back, fill=1, stroke=0)

    # Layer 2 (Middle steel-blue wave)
    pdf.setFillColor(colors.HexColor("#54789e"))
    wave_mid = pdf.beginPath()
    wave_mid.moveTo(0, 74)
    wave_mid.curveTo(140, 32, 280, 40, 430, 66)
    wave_mid.curveTo(510, 80, 565, 70, width, 52)
    wave_mid.lineTo(width, 0)
    wave_mid.lineTo(0, 0)
    wave_mid.close()
    pdf.drawPath(wave_mid, fill=1, stroke=0)

    # Layer 3 (Front deep navy wave cresting on the right)
    pdf.setFillColor(colors.HexColor("#1b4370"))
    wave_front = pdf.beginPath()
    wave_front.moveTo(0, 48)
    wave_front.curveTo(150, 18, 310, 38, 450, 72)
    wave_front.curveTo(520, 88, 570, 78, width, 58)
    wave_front.lineTo(width, 0)
    wave_front.lineTo(0, 0)
    wave_front.close()
    pdf.drawPath(wave_front, fill=1, stroke=0)

    # Thin bright cyan-white highlight line along the bottom right edge
    pdf.setStrokeColor(colors.HexColor("#63b3ed"))
    pdf.setLineWidth(1.5)
    highlight = pdf.beginPath()
    highlight.moveTo(260, 8)
    highlight.curveTo(410, 4, 520, 12, width, 24)
    pdf.drawPath(highlight, fill=0, stroke=1)

    # 5. OFFICIAL FOOTER BAR (DA / PFDA | OfficialPFDA | www.pfda.gov.ph)
    footer_y = 20

    # Mini PFDA circular emblem icon on left of footer
    pdf.setStrokeColor(colors.white)
    pdf.setLineWidth(1.0)
    pdf.circle(138, footer_y + 4, 7.5, fill=0, stroke=1)
    pdf.circle(138, footer_y + 4, 4.5, fill=0, stroke=1)

    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica", 6.5)
    pdf.drawString(150, footer_y + 6, "Department of Agriculture")
    pdf.setFont("Helvetica-Bold", 6.8)
    pdf.drawString(150, footer_y - 2, "Philippine Fisheries Development Authority")

    # Vertical separator line
    pdf.setStrokeColor(colors.HexColor("#cbd5e1"))
    pdf.setLineWidth(0.8)
    pdf.line(302, footer_y - 4, 302, footer_y + 13)

    # Facebook 'f' circular icon + OfficialPFDA
    pdf.setFillColor(colors.white)
    pdf.circle(318, footer_y + 4, 5.5, fill=1, stroke=0)
    pdf.setFillColor(colors.HexColor("#1b4370"))
    pdf.setFont("Helvetica-Bold", 8.5)
    pdf.drawCentredString(318, footer_y + 1, "f")

    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 7.8)
    pdf.drawString(327, footer_y + 1, "OfficialPFDA")

    # Globe circular icon + www.pfda.gov.ph
    pdf.setStrokeColor(colors.white)
    pdf.setLineWidth(0.9)
    pdf.circle(395, footer_y + 4, 5.5, fill=0, stroke=1)
    pdf.line(389.5, footer_y + 4, 400.5, footer_y + 4)
    pdf.ellipse(392, footer_y - 1.5, 398, footer_y + 9.5, fill=0, stroke=1)

    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 7.8)
    pdf.drawString(404, footer_y + 1, "www.pfda.gov.ph")


def generate_market_bulletin(request):
    period = request.GET.get('period', 'daily')
    start_str = request.GET.get('start_date')
    end_str = request.GET.get('end_date')

    today = date.today()
    if start_str and end_str:
        start_date = datetime.strptime(start_str, '%Y-%m-%d').date()
        end_date = datetime.strptime(end_str, '%Y-%m-%d').date()
    else:
        end_date = today
        start_date = today
        if period == 'weekly':
            start_date = today - timedelta(days=7)
        elif period == 'monthly':
            start_date = today - timedelta(days=30)
        elif period == 'annual':
            start_date = today - timedelta(days=365)

    if start_date == end_date:
        date_text = f"{start_date.strftime('%B')} {start_date.day}, {start_date.year}"
    else:
        date_text = f"{start_date.strftime('%b')} {start_date.day}, {start_date.year} \u2013 {end_date.strftime('%b')} {end_date.day}, {end_date.year}"

    # Square 600 x 600 pt canvas matching the official PFDA Bantay Presyo format
    page_size = (600, 600)
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=page_size)
    width, height = page_size

    # Query average price per species for the selected date range
    prices = FishPrice.objects.filter(market_date__range=[start_date, end_date])
    distinct_fish_data = prices.values('fish__fish_name').annotate(
        avg_p=Avg('price_per_kilo')
    ).order_by('fish__fish_name')

    data_list = list(distinct_fish_data)
    if not data_list:
        # Fallback to latest recorded market date if the requested date has no entries yet
        latest_entry = FishPrice.objects.order_by('-market_date').first()
        if latest_entry:
            fallback_prices = FishPrice.objects.filter(market_date=latest_entry.market_date)
            data_list = list(
                fallback_prices.values('fish__fish_name').annotate(
                    avg_p=Avg('price_per_kilo')
                ).order_by('fish__fish_name')
            )
        if not data_list:
            data_list = [
                {'fish__fish_name': f.fish_name, 'avg_p': float(f.average_price)}
                for f in Fish.objects.all().order_by('fish_name')
            ]

    chunk_size = 10
    chunks = [data_list[i:i + chunk_size] for i in range(0, len(data_list), chunk_size)]

    for chunk in chunks:
        draw_bantay_presyo_background(pdf, width, height, date_text, num_rows=len(chunk))

        # 2-Column Table matching bantay_presyo_format: SPECIES | AVERAGE WHOLESALE PRICE PER KILO (in peso)
        table_data = [['SPECIES', 'AVERAGE WHOLESALE\nPRICE PER KILO (in peso)']]
        for item in chunk:
            species = (item['fish__fish_name'] or '').upper()
            price = f"{float(item['avg_p']):.2f}" if item['avg_p'] else "0.00"
            table_data.append([species, price])

        col_widths = [258, 220]
        row_heights = [36] + [28] * len(chunk)
        t = Table(table_data, colWidths=col_widths, rowHeights=row_heights)

        table_style = [
            # Two-tone Navy Header Styling (Left dark navy #193e6b, Right medium navy #255082)
            ('BACKGROUND', (0, 0), (0, 0), colors.HexColor("#193e6b")),
            ('BACKGROUND', (1, 0), (1, 0), colors.HexColor("#255082")),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
            ('VALIGN', (0, 0), (-1, 0), 'MIDDLE'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (0, 0), 10.5),
            ('FONTSIZE', (1, 0), (1, 0), 9.5),
            ('LEADING', (1, 0), (1, 0), 11.5),
            # Data Rows Styling
            ('ALIGN', (0, 1), (0, -1), 'LEFT'),
            ('LEFTPADDING', (0, 1), (0, -1), 14),
            ('ALIGN', (1, 1), (1, -1), 'CENTER'),
            ('VALIGN', (0, 1), (-1, -1), 'MIDDLE'),
            ('FONTNAME', (0, 1), (-1, -1), 'Helvetica'),
            ('FONTSIZE', (0, 1), (0, -1), 12.5),
            ('FONTSIZE', (1, 1), (1, -1), 13.0),
            ('TEXTCOLOR', (0, 1), (-1, -1), colors.HexColor("#111827")),
            # Single vertical divider line between Column 0 and Column 1 (no outer box borders)
            ('LINEAFTER', (0, 0), (0, -1), 0.8, colors.HexColor("#6482a6")),
        ]

        # Alternating soft periwinkle (#cbd7ea) and pale ice-blue (#e9eff8) row bands
        for i in range(1, len(table_data)):
            if i % 2 != 0:
                table_style.append(('BACKGROUND', (0, i), (-1, i), colors.HexColor("#cbd7ea")))
            else:
                table_style.append(('BACKGROUND', (0, i), (-1, i), colors.HexColor("#e9eff8")))

        t.setStyle(TableStyle(table_style))

        t_width, t_height = t.wrapOn(pdf, width, height)
        # Position table cleanly below the header banner (top of table at y = height - 130)
        table_top_y = height - 128
        t.drawOn(pdf, 68, table_top_y - t_height)

        pdf.showPage()

    pdf.save()
    buffer.seek(0)
    filename = f"BantayPresyo_{start_date}.pdf"
    return FileResponse(buffer, as_attachment=True, filename=filename)


def _extract_delivery_origin(delivery):
    if delivery.supply_source and delivery.supply_source.fishing_location:
        return delivery.supply_source.fishing_location.location_name
    rem = delivery.remarks or ""
    if "Lucena City (Dalahican)" in rem:
        return "Lucena City (Dalahican)"
    if "(" in rem and rem.endswith(")"):
        return rem.rsplit("(", 1)[1][:-1].strip() or "Tayabas Bay"
    return "Tayabas Bay"


def _draw_supply_report_header(pdf, width, height, title_text, period_label, page_num):
    # Top navy header bar
    pdf.setFillColor(colors.HexColor("#163960"))
    pdf.rect(0, height - 88, width, 88, fill=1, stroke=0)

    # Accent coastal-blue bottom stripe
    pdf.setFillColor(colors.HexColor("#0ea5e9"))
    pdf.rect(0, height - 92, width, 4, fill=1, stroke=0)

    if SEAL_IMAGE_PATH.exists():
        try:
            pdf.drawImage(
                str(SEAL_IMAGE_PATH),
                32,
                height - 72,
                width=68,
                height=44,
                preserveAspectRatio=True,
                mask='auto'
            )
        except Exception:
            pass

    text_x = 112 if SEAL_IMAGE_PATH.exists() else 36
    pdf.setFillColor(colors.HexColor("#bae6fd"))
    pdf.setFont("Helvetica-Bold", 8.5)
    pdf.drawString(text_x, height - 30, "DEPARTMENT OF AGRICULTURE  |  PHILIPPINE FISHERIES DEVELOPMENT AUTHORITY")

    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 15)
    pdf.drawString(text_x, height - 50, title_text)

    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#e2e8f0"))
    pdf.drawString(text_x, height - 67, f"PFDA - Lucena Fish Port Complex (Brgy. Dalahican)  |  Period: {period_label}")

    # Page badge top right
    pdf.setFont("Helvetica-Bold", 8.5)
    pdf.setFillColor(colors.HexColor("#bae6fd"))
    pdf.drawRightString(width - 36, height - 74, f"Page {page_num}")


def _draw_supply_report_footer(pdf, width):
    pdf.setStrokeColor(colors.HexColor("#cbd5e1"))
    pdf.setLineWidth(0.7)
    pdf.line(36, 40, width - 36, 40)
    pdf.setFillColor(colors.HexColor("#64748b"))
    pdf.setFont("Helvetica", 7.5)
    pdf.drawString(
        36,
        26,
        f"Generated by FishLedger Port Monitoring System on {datetime.now().strftime('%B %d, %Y at %I:%M %p')}  |  Target Benchmark: 28,160 kg/day (PSA/FNRI)"
    )
    pdf.drawRightString(width - 36, 26, "PFDA - Lucena Fish Port Complex")


def generate_supply_report(request):
    """
    Generates an official A4 PDF Fish Supply & Daily Unloading Volume Report
    backed by FishDelivery records.
    """
    period = (request.GET.get('period') or 'daily').lower()
    single_date_str = request.GET.get('date')
    start_str = request.GET.get('start_date')
    end_str = request.GET.get('end_date')
    fish_id = request.GET.get('fish')
    category = (request.GET.get('category') or '').lower()
    supplier_id = request.GET.get('supplier')

    today = date.today()
    if single_date_str:
        start_date = datetime.strptime(single_date_str, '%Y-%m-%d').date()
        end_date = start_date
    elif start_str and end_str:
        start_date = datetime.strptime(start_str, '%Y-%m-%d').date()
        end_date = datetime.strptime(end_str, '%Y-%m-%d').date()
    else:
        end_date = today
        if period == 'weekly':
            start_date = today - timedelta(days=6)
        elif period == 'monthly':
            start_date = today - timedelta(days=29)
        elif period == 'annual':
            start_date = today - timedelta(days=364)
        else:
            latest = FishDelivery.objects.filter(delivery_status='delivered').order_by('-delivery_date').first()
            start_date = latest.delivery_date if latest else today
            end_date = start_date

    if start_date > end_date:
        start_date, end_date = end_date, start_date

    qs = FishDelivery.objects.select_related(
        'fish', 'supply_source', 'supply_source__fishing_location', 'retailer'
    ).filter(
        delivery_status='delivered',
        delivery_date__range=[start_date, end_date]
    )

    if fish_id and str(fish_id).isdigit():
        qs = qs.filter(fish_id=int(fish_id))
    if category in ('saltwater', 'freshwater'):
        qs = qs.filter(fish__category=category)
    if supplier_id and str(supplier_id).isdigit():
        qs = qs.filter(supply_source_id=int(supplier_id))

    if start_date == end_date:
        period_label = f"{start_date.strftime('%B %d, %Y')} ({start_date.strftime('%A')})"
        title_text = "DAILY FISH SUPPLY & UNLOADING REPORT"
    else:
        period_label = f"{start_date.strftime('%b %d, %Y')} - {end_date.strftime('%b %d, %Y')}"
        title_text = f"{period.upper()} FISH SUPPLY & UNLOADING REPORT"

    total_kg = int(qs.aggregate(tot=Sum('quantity'))['tot'] or 0)
    total_mt = total_kg / 1000.0
    total_unloadings = qs.count()
    span_days = max(1, (end_date - start_date).days + 1)
    daily_target_kg = 28160
    period_target_kg = daily_target_kg * span_days
    sufficiency_pct = round((total_kg / period_target_kg) * 100.0, 1) if period_target_kg > 0 else 0.0

    species_rows = list(
        qs.values('fish__fish_name', 'fish__category')
        .annotate(vol_kg=Sum('quantity'), cnt=Count('id'))
        .order_by('-vol_kg')
    )
    unique_species = len(species_rows)

    daily_rows = list(
        qs.values('delivery_date')
        .annotate(vol_kg=Sum('quantity'), cnt=Count('id'), sp_cnt=Count('fish_id', distinct=True))
        .order_by('-delivery_date')
    )

    buffer = io.BytesIO()
    page_size = A4
    width, height = page_size
    pdf = canvas.Canvas(buffer, pagesize=page_size)
    page_num = 1

    _draw_supply_report_header(pdf, width, height, title_text, period_label, page_num)

    # KPI Summary Cards (4 boxes)
    kpi_y = height - 165
    box_gap = 10
    usable_w = width - 72
    box_w = (usable_w - box_gap * 3) / 4.0
    box_h = 56

    kpis = [
        ("TOTAL LANDED SUPPLY", f"{total_mt:,.2f} M.T.", f"{total_kg:,} kg total", "#0ea5e9"),
        ("TARGET COVERAGE", f"{sufficiency_pct:.1f}%", f"vs {period_target_kg:,} kg target", "#10b981" if sufficiency_pct >= 100 else ("#f59e0b" if sufficiency_pct >= 70 else "#ef4444")),
        ("TOTAL UNLOADINGS", f"{total_unloadings:,}", f"Across {len(daily_rows)} active day(s)", "#1d4978"),
        ("SPECIES LANDED", f"{unique_species}", f"Avg {int(round(total_kg / max(1, len(daily_rows)))):,} kg/active day", "#6366f1"),
    ]

    for idx, (label, big_val, sub_val, accent_hex) in enumerate(kpis):
        bx = 36 + idx * (box_w + box_gap)
        pdf.setFillColor(colors.HexColor("#f8fafc"))
        pdf.setStrokeColor(colors.HexColor("#cbd5e1"))
        pdf.setLineWidth(0.7)
        pdf.roundRect(bx, kpi_y, box_w, box_h, 6, fill=1, stroke=1)
        pdf.setFillColor(colors.HexColor(accent_hex))
        pdf.rect(bx, kpi_y + box_h - 4, box_w, 4, fill=1, stroke=0)

        pdf.setFillColor(colors.HexColor("#64748b"))
        pdf.setFont("Helvetica-Bold", 6.8)
        pdf.drawString(bx + 8, kpi_y + box_h - 16, label)

        pdf.setFillColor(colors.HexColor("#0f172a"))
        pdf.setFont("Helvetica-Bold", 13.5)
        pdf.drawString(bx + 8, kpi_y + 22, big_val)

        pdf.setFillColor(colors.HexColor("#475569"))
        pdf.setFont("Helvetica", 7.2)
        pdf.drawString(bx + 8, kpi_y + 9, sub_val)

    cursor_y = kpi_y - 22

    def ensure_space(needed_h):
        nonlocal cursor_y, page_num
        if cursor_y - needed_h < 56:
            _draw_supply_report_footer(pdf, width)
            pdf.showPage()
            page_num += 1
            _draw_supply_report_header(pdf, width, height, title_text, period_label, page_num)
            cursor_y = height - 118

    def draw_section_title(text):
        nonlocal cursor_y
        ensure_space(40)
        pdf.setFillColor(colors.HexColor("#163960"))
        pdf.setFont("Helvetica-Bold", 10.5)
        pdf.drawString(36, cursor_y, text)
        pdf.setStrokeColor(colors.HexColor("#0ea5e9"))
        pdf.setLineWidth(1.2)
        pdf.line(36, cursor_y - 4, 180, cursor_y - 4)
        cursor_y -= 16

    def draw_paginated_table(headers, rows, col_widths, alignments=None):
        nonlocal cursor_y
        if not rows:
            ensure_space(28)
            pdf.setFillColor(colors.HexColor("#64748b"))
            pdf.setFont("Helvetica-Oblique", 9)
            pdf.drawString(36, cursor_y - 6, "No official delivered unloading records found for the selected filters.")
            cursor_y -= 24
            return

        row_h = 19
        header_h = 22
        idx = 0
        while idx < len(rows):
            avail_h = cursor_y - 58
            max_rows = int((avail_h - header_h) // row_h)
            if max_rows < 2:
                ensure_space(header_h + row_h * 3)
                avail_h = cursor_y - 58
                max_rows = max(2, int((avail_h - header_h) // row_h))

            chunk = rows[idx:idx + max_rows]
            idx += len(chunk)

            table_data = [headers] + chunk
            t = Table(table_data, colWidths=col_widths, rowHeights=[header_h] + [row_h] * len(chunk))
            style_cmds = [
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#1d4978")),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
                ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                ('FONTSIZE', (0, 0), (-1, 0), 8),
                ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                ('FONTNAME', (0, 1), (-1, -1), 'Helvetica'),
                ('FONTSIZE', (0, 1), (-1, -1), 8),
                ('TEXTCOLOR', (0, 1), (-1, -1), colors.HexColor("#0f172a")),
                ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ('LEFTPADDING', (0, 0), (-1, -1), 6),
                ('RIGHTPADDING', (0, 0), (-1, -1), 6),
            ]
            for r_i in range(1, len(table_data)):
                if r_i % 2 == 0:
                    style_cmds.append(('BACKGROUND', (0, r_i), (-1, r_i), colors.HexColor("#f8fafc")))
            if alignments:
                for col_idx, align in enumerate(alignments):
                    style_cmds.append(('ALIGN', (col_idx, 1), (col_idx, -1), align))
            t.setStyle(TableStyle(style_cmds))
            _, t_h = t.wrapOn(pdf, width, height)
            t.drawOn(pdf, 36, cursor_y - t_h)
            cursor_y -= (t_h + 16)

    # Section 1: Species Supply Breakdown
    draw_section_title("1. SUPPLY VOLUME BREAKDOWN BY SPECIES")
    species_table_rows = []
    for rank, sp in enumerate(species_rows, start=1):
        vol = int(sp['vol_kg'] or 0)
        share = (vol / total_kg * 100.0) if total_kg > 0 else 0.0
        species_table_rows.append([
            str(rank),
            (sp['fish__fish_name'] or 'Unknown')[:28],
            (sp['fish__category'] or 'saltwater').title(),
            f"{int(sp['cnt'] or 0):,}",
            f"{vol:,} kg",
            f"{vol / 1000.0:,.2f} M.T.",
            f"{share:.1f}%"
        ])
    draw_paginated_table(
        ["#", "Species", "Habitat", "Unloadings", "Volume (kg)", "Volume (M.T.)", "Share"],
        species_table_rows,
        [28, 155, 72, 65, 80, 72, 51],
        ['CENTER', 'LEFT', 'CENTER', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT']
    )

    # Section 2: Day-by-Day Supply Totals (for multi-day) OR Individual Unloading Ledger (for single-day)
    if start_date != end_date:
        draw_section_title("2. DAILY PORT SUPPLY TOTALS (DAY-BY-DAY)")
        daily_table_rows = []
        for dr in daily_rows:
            dt = dr['delivery_date']
            vol = int(dr['vol_kg'] or 0)
            cov = (vol / daily_target_kg) * 100.0
            status_lbl = "Sufficient" if cov >= 100 else ("Moderate" if cov >= 70 else "Deficit")
            daily_table_rows.append([
                dt.strftime('%Y-%m-%d'),
                dt.strftime('%a'),
                f"{int(dr['cnt'] or 0):,}",
                f"{int(dr['sp_cnt'] or 0)}",
                f"{vol:,} kg",
                f"{vol / 1000.0:,.2f} M.T.",
                f"{cov:.1f}% ({status_lbl})"
            ])
        draw_paginated_table(
            ["Date", "Day", "Unloadings", "Species", "Total (kg)", "Total (M.T.)", "vs Daily Target"],
            daily_table_rows,
            [78, 42, 66, 54, 86, 78, 119],
            ['CENTER', 'CENTER', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'CENTER']
        )
    else:
        draw_section_title("2. INDIVIDUAL UNLOADING LOGS FOR THIS DATE")
        entries = list(qs.order_by('-quantity', '-id')[:120])
        entry_rows = []
        for d in entries:
            carrier = (
                (d.supply_source.boat_name or d.supply_source.supplier_name)
                if d.supply_source
                else "General Port Unloading"
            )
            origin = _extract_delivery_origin(d)
            stall = d.retailer.business_name if d.retailer else "General Market Pool"
            entry_rows.append([
                (d.fish.fish_name if d.fish else "Unknown")[:22],
                carrier[:24],
                origin[:20],
                f"{int(d.quantity or 0):,} kg",
                stall[:24]
            ])
        draw_paginated_table(
            ["Species", "Vessel / Carrier", "Origin", "Volume (kg)", "Allocation"],
            entry_rows,
            [110, 120, 100, 73, 120],
            ['LEFT', 'LEFT', 'LEFT', 'RIGHT', 'LEFT']
        )

    _draw_supply_report_footer(pdf, width)
    pdf.save()
    buffer.seek(0)
    filename = f"FishLedger_Supply_Report_{start_date}_to_{end_date}.pdf" if start_date != end_date else f"FishLedger_Daily_Supply_{start_date}.pdf"
    return FileResponse(buffer, as_attachment=True, filename=filename)


PORT_LAT = 13.9038
PORT_LNG = 121.6214
AVERAGE_BOAT_SPEED_KMPH = 15.0  # ~8 knots


def calculate_haversine_distance(lat1, lon1, lat2, lon2):
    try:
        R = 6371.0  # Earth radius in km

        dlat = math.radians(float(lat2) - float(lat1))
        dlon = math.radians(float(lon2) - float(lon1))

        a = (
            math.sin(dlat / 2) ** 2
            + math.cos(math.radians(float(lat1)))
            * math.cos(math.radians(float(lat2)))
            * math.sin(dlon / 2) ** 2
        )
        c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

        return R * c
    except Exception:
        return 0.0


def get_vessel_eta(lat, lng):
    if not lat or not lng:
        return "Unknown"

    dist = calculate_haversine_distance(lat, lng, PORT_LAT, PORT_LNG)

    if dist < 0.5:
        return "Docked"

    hours = dist / AVERAGE_BOAT_SPEED_KMPH
    minutes = int(hours * 60)

    return f"{minutes}m ({dist:.1f}km remaining)"
