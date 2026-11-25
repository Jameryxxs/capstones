import os
import sys
import docx
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

# ---------------------------------------------------------------------------
# COLOR PALETTE & FORMATTING HELPERS
# ---------------------------------------------------------------------------
COLOR_NAVY_RGB = RGBColor(27, 68, 113)      # #1B4471
COLOR_DARK_RGB = RGBColor(40, 40, 40)       # #282828
COLOR_MUTED_RGB = RGBColor(120, 120, 120)   # #787878
COLOR_TAGALOG_RGB = RGBColor(85, 95, 110)   # #555F6E (soft slate for Tagalog translation)

HEX_NAVY = "1B4471"
HEX_LIGHT_BLUE = "EBF2F8"
HEX_ZEBRA = "F7FAFC"
HEX_BORDER = "A9B7C6"

def set_cell_shading(cell, color_hex):
    tcPr = cell._element.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), color_hex)
    tcPr.append(shd)

def set_cell_margins(cell, top=50, bottom=50, left=70, right=70):
    tcPr = cell._element.get_or_add_tcPr()
    tcMar = OxmlElement('w:tcMar')
    for m, val in [('top', top), ('bottom', bottom), ('left', left), ('right', right)]:
        node = OxmlElement(f'w:{m}')
        node.set(qn('w:w'), str(val))
        node.set(qn('w:type'), 'dxa')
        tcMar.append(node)
    tcPr.append(tcMar)

def set_table_borders(table, color="B0C4DE"):
    tblPr = table._element.xpath('w:tblPr')
    if tblPr:
        borders = OxmlElement('w:tblBorders')
        for border_name in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']:
            border = OxmlElement(f'w:{border_name}')
            border.set(qn('w:val'), 'single')
            border.set(qn('w:sz'), '4')
            border.set(qn('w:space'), '0')
            border.set(qn('w:color'), color)
            borders.append(border)
        tblPr[0].append(borders)

def init_document():
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.8)
        section.bottom_margin = Inches(0.8)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)
    return doc

def add_header(doc, role_title, role_title_tl, target_group_desc):
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_after = Pt(2)
    r_t = p_title.add_run("FISHLEDGER SYSTEM EVALUATION QUESTIONNAIRE")
    r_t.bold = True
    r_t.font.name = "Times New Roman"
    r_t.font.size = Pt(13)
    r_t.font.color.rgb = COLOR_NAVY_RGB

    p_role = doc.add_paragraph()
    p_role.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_role.paragraph_format.space_after = Pt(1)
    r_r = p_role.add_run(role_title)
    r_r.bold = True
    r_r.font.name = "Times New Roman"
    r_r.font.size = Pt(11)
    r_r.font.color.rgb = COLOR_NAVY_RGB

    if role_title_tl:
        p_role_tl = doc.add_paragraph()
        p_role_tl.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_role_tl.paragraph_format.space_after = Pt(2)
        r_rtl = p_role_tl.add_run(f"({role_title_tl})")
        r_rtl.italic = True
        r_rtl.font.name = "Times New Roman"
        r_rtl.font.size = Pt(9.5)
        r_rtl.font.color.rgb = COLOR_TAGALOG_RGB

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_after = Pt(8)
    r_sub = p_sub.add_run(
        "A Progressive Web App Fish Market Monitoring System with Retailer Information, "
        "Supply Source Identification, Automated Report Generation, and Predictive Analytics "
        "for Lucena Fish Port Complex\n"
        f"[{target_group_desc}]"
    )
    r_sub.font.name = "Times New Roman"
    r_sub.font.size = Pt(9)
    r_sub.italic = True
    r_sub.font.color.rgb = COLOR_DARK_RGB

def add_letter(doc, salutation, salutation_tl, body_eng, body_tl):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 1.12

    r_sal = p.add_run(f"{salutation} / {salutation_tl}\n")
    r_sal.bold = True
    r_sal.font.name = "Times New Roman"
    r_sal.font.size = Pt(10)

    r_body = p.add_run(body_eng + "\n")
    r_body.font.name = "Times New Roman"
    r_body.font.size = Pt(9)
    r_body.font.color.rgb = COLOR_DARK_RGB

    r_body_tl = p.add_run(f"({body_tl})")
    r_body_tl.font.name = "Times New Roman"
    r_body_tl.font.size = Pt(8.5)
    r_body_tl.italic = True
    r_body_tl.font.color.rgb = COLOR_TAGALOG_RGB

def add_likert_scale(doc):
    p_scale = doc.add_paragraph()
    p_scale.paragraph_format.space_before = Pt(6)
    p_scale.paragraph_format.space_after = Pt(3)
    r_scale = p_scale.add_run("EVALUATION RATING SCALE & VERBAL INTERPRETATION / BATAYAN SA PAGPUPUNTOS")
    r_scale.bold = True
    r_scale.font.name = "Times New Roman"
    r_scale.font.size = Pt(10)
    r_scale.font.color.rgb = COLOR_NAVY_RGB

    scale_table = doc.add_table(rows=6, cols=4)
    scale_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(scale_table, HEX_BORDER)

    headers = ["Scale", "Range Interval", "Verbal Interpretation / Kahulugan", "Descriptive Meaning / Paglalarawan"]
    widths = [Inches(0.6), Inches(1.2), Inches(2.3), Inches(2.4)]

    for i, title in enumerate(headers):
        cell = scale_table.cell(0, i)
        cell.width = widths[i]
        set_cell_shading(cell, HEX_NAVY)
        set_cell_margins(cell, 40, 40, 60, 60)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(title)
        r.bold = True
        r.font.name = "Times New Roman"
        r.font.size = Pt(8)
        r.font.color.rgb = RGBColor(255, 255, 255)

    rows_data = [
        ("5", "4.20 – 5.00", "Strongly Agree / Lubos na Sumasang-ayon (SA)", "Exceptionally implemented; completely fulfills all operational requirements.\n(Napakahusay na naisakatuparan; lubos na tumutugon sa pangangailangan.)"),
        ("4", "3.40 – 4.19", "Agree / Sumasang-ayon (A)", "Satisfactorily implemented; minor enhancements could be made.\n(Maayos na naisakatuparan na may kaunting pagsasaayos lamang.)"),
        ("3", "2.60 – 3.39", "Neutral / Katamtaman (N)", "Moderately implemented; acceptable baseline operational capacity.\n(Katamtamang naisakatuparan; katanggap-tanggap ang antas ng paggana.)"),
        ("2", "1.80 – 2.59", "Disagree / Hindi Sumasang-ayon (D)", "Inadequately implemented; noticeable operational issues encountered.\n(Hindi sapat na naisakatuparan; may mga kapansin-pansing kapintasan.)"),
        ("1", "1.00 – 1.79", "Strongly Disagree / Lubos na Hindi Sumasang-ayon (SD)", "Poorly implemented or completely missing required capability.\n(Napakahina ng pagpapatupad o hindi gumagana.)")
    ]

    for row_idx, data in enumerate(rows_data, start=1):
        for col_idx, val in enumerate(data):
            cell = scale_table.cell(row_idx, col_idx)
            cell.width = widths[col_idx]
            set_cell_margins(cell, 40, 40, 60, 60)
            if row_idx % 2 == 1:
                set_cell_shading(cell, HEX_ZEBRA)
            p = cell.paragraphs[0]
            if col_idx in [0, 1]:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run(val)
            r.font.name = "Times New Roman"
            r.font.size = Pt(7.5)
            if col_idx == 0:
                r.bold = True

def add_evaluation_matrix(doc, table_title, items):
    p_sec = doc.add_paragraph()
    p_sec.paragraph_format.space_before = Pt(8)
    p_sec.paragraph_format.space_after = Pt(3)
    r_sec = p_sec.add_run(table_title)
    r_sec.bold = True
    r_sec.font.name = "Times New Roman"
    r_sec.font.size = Pt(10)
    r_sec.font.color.rgb = COLOR_NAVY_RGB

    t = doc.add_table(rows=1 + len(items), cols=7)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t, HEX_BORDER)

    # Total printable width: 6.5 inches
    hdr_widths = [Inches(0.48), Inches(4.12), Inches(0.38), Inches(0.38), Inches(0.38), Inches(0.38), Inches(0.38)]
    headers = ["No.", "ISO Indicator / Criterion Statement (Pahayag ng Pagsusuri)", "5\nSA", "4\nA", "3\nN", "2\nD", "1\nSD"]

    for i, title in enumerate(headers):
        cell = t.cell(0, i)
        cell.width = hdr_widths[i]
        set_cell_shading(cell, HEX_NAVY)
        set_cell_margins(cell, 50, 50, 40, 40)
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(title)
        r.bold = True
        r.font.name = "Times New Roman"
        r.font.size = Pt(8)
        r.font.color.rgb = RGBColor(255, 255, 255)

    for row_idx, item in enumerate(items, start=1):
        if item[0].startswith("SUBHDR:"):
            c_sub = t.cell(row_idx, 0).merge(t.cell(row_idx, 6))
            set_cell_shading(c_sub, HEX_LIGHT_BLUE)
            set_cell_margins(c_sub, 40, 40, 60, 60)
            p = c_sub.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            sub_text = item[0].replace("SUBHDR:", "").strip()
            r = p.add_run(sub_text)
            r.bold = True
            r.font.name = "Times New Roman"
            r.font.size = Pt(8.5)
            r.font.color.rgb = COLOR_NAVY_RGB
            continue

        num_str = item[0]
        eng_statement = item[1]
        tl_statement = item[2] if len(item) > 2 else ""

        for col_idx in range(7):
            cell = t.cell(row_idx, col_idx)
            cell.width = hdr_widths[col_idx]
            set_cell_margins(cell, 35, 35, 45, 45)
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            if row_idx % 2 == 0:
                set_cell_shading(cell, HEX_ZEBRA)

            p = cell.paragraphs[0]
            if col_idx == 0:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                r = p.add_run(num_str)
                r.font.name = "Times New Roman"
                r.font.size = Pt(8)
                r.bold = True
            elif col_idx == 1:
                p.alignment = WD_ALIGN_PARAGRAPH.LEFT
                p.paragraph_format.line_spacing = 1.05
                r1 = p.add_run(eng_statement + "\n")
                r1.font.name = "Times New Roman"
                r1.font.size = Pt(8)
                r1.font.color.rgb = COLOR_DARK_RGB
                if tl_statement:
                    r2 = p.add_run(f"({tl_statement})")
                    r2.font.name = "Times New Roman"
                    r2.font.size = Pt(7.5)
                    r2.italic = True
                    r2.font.color.rgb = COLOR_TAGALOG_RGB
            else:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                r = p.add_run("[   ]")
                r.font.name = "Times New Roman"
                r.font.size = Pt(7.5)
                r.font.color.rgb = COLOR_MUTED_RGB

def add_signature_block(doc):
    p_sig = doc.add_paragraph()
    p_sig.paragraph_format.space_before = Pt(14)
    p_sig.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    sig_text = (
        "Evaluator Signature over Printed Name / Lagda: ____________________________\n"
        "Date of Evaluation / Petsa: ____________________________"
    )
    r_sig = p_sig.add_run(sig_text)
    r_sig.font.name = "Times New Roman"
    r_sig.font.size = Pt(8.5)
    r_sig.italic = True

def add_qualitative_section(doc, questions):
    p_hdr = doc.add_paragraph()
    p_hdr.paragraph_format.space_before = Pt(8)
    p_hdr.paragraph_format.space_after = Pt(3)
    r_h = p_hdr.add_run("PART III: QUALITATIVE FEEDBACK & RECOMMENDATIONS / MGA PUNA AT REKOMENDASYON")
    r_h.bold = True
    r_h.font.name = "Times New Roman"
    r_h.font.size = Pt(10)
    r_h.font.color.rgb = COLOR_NAVY_RGB

    for q_eng, q_tl in questions:
        p_q = doc.add_paragraph()
        p_q.paragraph_format.space_before = Pt(4)
        p_q.paragraph_format.space_after = Pt(1)
        r_qe = p_q.add_run(q_eng + "\n")
        r_qe.bold = True
        r_qe.font.name = "Times New Roman"
        r_qe.font.size = Pt(8.5)

        r_qt = p_q.add_run(f"({q_tl})")
        r_qt.italic = True
        r_qt.font.name = "Times New Roman"
        r_qt.font.size = Pt(8)
        r_qt.font.color.rgb = COLOR_TAGALOG_RGB

        p_lines = doc.add_paragraph()
        p_lines.paragraph_format.space_after = Pt(4)
        p_lines.paragraph_format.line_spacing = 1.2
        r_lines = p_lines.add_run(
            "____________________________________________________________________________________________________\n"
            "____________________________________________________________________________________________________"
        )
        r_lines.font.name = "Times New Roman"
        r_lines.font.size = Pt(8)
        r_lines.font.color.rgb = COLOR_MUTED_RGB

    p_sig = doc.add_paragraph()
    p_sig.paragraph_format.space_before = Pt(8)
    p_sig.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    sig_text = (
        "Evaluator Signature over Printed Name / Lagda: ____________________________\n"
        "Date of Evaluation / Petsa: ____________________________"
    )
    r_sig = p_sig.add_run(sig_text)
    r_sig.font.name = "Times New Roman"
    r_sig.font.size = Pt(8.5)
    r_sig.italic = True


# ===========================================================================
# 1. ADMIN & STAFF QUESTIONNAIRE (100% ISO/IEC 25010)
# ===========================================================================
def build_admin_staff_questionnaire(output_path):
    doc = init_document()
    add_header(
        doc,
        "PARTICIPANT INSTRUMENT: FOR MARKET ADMINISTRATORS & FISH PORT PERSONNEL",
        "Talatanungan Para sa mga Tagapangasiwa at Kawani ng Pantalan",
        "Target Respondents: Ten (10) PFDA Market Administrators, Supervisors, & Port Staff"
    )
    add_letter(
        doc,
        "Dear Respondent,",
        "Mahal naming Kalahok,",
        "We are conducting a system evaluation of FishLedger: A Progressive Web App Fish Market Monitoring System "
        "for the Lucena Fish Port Complex. This questionnaire is structured strictly in accordance with the "
        "ISO/IEC 25010 Software Quality Standards to systematically evaluate administrative controls, stall verification, "
        "catch oversight, automated Bantay Presyo report generation, and predictive analytics. "
        "Your responses are strictly confidential under R.A. 10173 (Data Privacy Act of 2012).",
        "Nagsasagawa kami ng pagsusuri sa FishLedger para sa Lucena Fish Port Complex. Ang talatanungang ito ay buong "
        "nakaayos sang-ayon sa pamantayan ng ISO/IEC 25010 Software Quality Standards upang sukatin ang mga administratibong "
        "kontrol, beripikasyon ng puwesto, pagbabantay sa presyo, awtomatikong ulat ng Bantay Presyo, at predictive analytics. "
        "Ang inyong mga sagot ay mananatiling kompidensyal alinsunod sa Data Privacy Act of 2012."
    )

    # Demographic Profile
    p_p1 = doc.add_paragraph()
    p_p1.paragraph_format.space_before = Pt(6)
    p_p1.paragraph_format.space_after = Pt(2)
    r_p1 = p_p1.add_run("PART I: ADMINISTRATIVE PROFILE / PROPAYL NG ADMINISTRADOR")
    r_p1.bold = True
    r_p1.font.name = "Times New Roman"
    r_p1.font.size = Pt(10)
    r_p1.font.color.rgb = COLOR_NAVY_RGB

    demo_table = doc.add_table(rows=3, cols=2)
    demo_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(demo_table, HEX_BORDER)

    c0 = demo_table.cell(0, 0)
    p0 = c0.paragraphs[0]
    p0.add_run("1. Primary Role / Tungkulin sa Pantalan:").bold = True
    p0.runs[0].font.size = Pt(8.5)
    for role in [
        "[   ] PFDA Port Administrator / Operations Supervisor",
        "[   ] Port Market Inspector / Field Officer",
        "[   ] Port Data Encoder / Records Officer",
        "[   ] IT / Technical Support Personnel"
    ]:
        p_r = c0.add_paragraph()
        p_r.paragraph_format.space_after = Pt(1)
        r_txt = p_r.add_run(role)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c1 = demo_table.cell(0, 1)
    p1 = c1.paragraphs[0]
    p1.add_run("2. Experience in Port Operations / Karanasan:").bold = True
    p1.runs[0].font.size = Pt(8.5)
    for e in [
        "[   ] Less than 1 year (Mababa sa 1 taon)",
        "[   ] 1 – 3 years (1 – 3 taon)",
        "[   ] 4 – 6 years (4 – 6 taon)",
        "[   ] 7 – 10 years (7 – 10 taon)",
        "[   ] More than 10 years (Higit sa 10 taon)"
    ]:
        p_e = c1.add_paragraph()
        p_e.paragraph_format.space_after = Pt(1)
        r_txt = p_e.add_run(e)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c2 = demo_table.cell(1, 0)
    p2 = c2.paragraphs[0]
    p2.add_run("3. Device Used for Operations / Gadyet na Ginagamit:").bold = True
    p2.runs[0].font.size = Pt(8.5)
    for d in [
        "[   ] Desktop Computer / Office Workstation",
        "[   ] Laptop Computer",
        "[   ] Tablet Device",
        "[   ] Smartphone (Android / iOS)"
    ]:
        p_d = c2.add_paragraph()
        p_d.paragraph_format.space_after = Pt(1)
        r_txt = p_d.add_run(d)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c3 = demo_table.cell(1, 1)
    p3 = c3.paragraphs[0]
    p3.add_run("4. Frequency of System Oversight / Dalas ng Paggamit:").bold = True
    p3.runs[0].font.size = Pt(8.5)
    for f in [
        "[   ] Daily continuous oversight (Araw-araw sa umaga)",
        "[   ] 2 – 4 times a week (2 – 4 beses kada linggo)",
        "[   ] Weekly bulletin review (Lingguhang pagsusuri)",
        "[   ] As needed / Occasional (Paminsan-minsan)"
    ]:
        p_f = c3.add_paragraph()
        p_f.paragraph_format.space_after = Pt(1)
        r_txt = p_f.add_run(f)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c_opt = demo_table.cell(2, 0).merge(demo_table.cell(2, 1))
    p_opt = c_opt.paragraphs[0]
    r_opt = p_opt.add_run("Optional: Name / Official Designation: ___________________________________________________________")
    r_opt.font.name = "Times New Roman"
    r_opt.font.size = Pt(8)
    r_opt.italic = True

    add_likert_scale(doc)
    doc.add_page_break()

    # PART II: Pure ISO/IEC 25010 Matrix
    iso_admin_items = [
        ("SUBHDR: 1. Functional Suitability (Katiyakan sa Gamit ng Programa)", ""),
        ("1.1",
         "User & Stall Management: FishLedger reliably handles vendor account registrations, review of retailer stall applications, and the assignment of official market stall numbers.",
         "Pamamahala sa Tindero at Puwesto: Maayos na naisasagawa ng FishLedger ang pagrerehistro ng mga tindero, pagsusuri ng mga aplikasyon sa puwesto, at pagtatalaga ng opisyal na numero ng stall sa pamilihan."),
        ("1.2",
         "Daily Price & Volume Monitoring: The administrative dashboard clearly displays prevailing fish prices, recorded catch volumes, and daily arrivals as soon as they are logged.",
         "Pagbabantay sa Presyo at Dami ng Isda: Malinaw na ipinapakita sa dashboard ng tagapangasiwa ang umiiral na presyo ng isda, dami ng huling ibinaba, at mga bagong talaan sa oras mismo ng pagpapasok ng datos."),
        ("1.3",
         "Automated Bantay Presyo Bulletins: FishLedger automatically computes average species prices and generates official, ready-to-print 'Bantay Presyo' daily PDF market bulletins and public board notices.",
         "Awtomatikong Ulat ng Bantay Presyo: Awtomatikong kinakalkula ng FishLedger ang karaniwang presyo ng bawat isda at agad na gumagawa ng opisyal at puwedeng i-print na 'Bantay Presyo' PDF bulletin at mga pabatid sa merkado."),
        ("1.4",
         "AI Price Forecasting: The artificial intelligence tool estimates fish prices for the upcoming 7 days and classifies market trends (whether prices are expected to rise, drop, or remain stable) to guide market decisions.",
         "Pagtataya ng Presyo Gamit ang AI: Ang tool na may artificial intelligence ay nagbibigay ng 7-araw na pagtantiya sa presyo ng isda at nagpapahiwatig kung ang presyo ay tataas, bababa, o mananatiling matatag bilang gabay sa pamunuan."),
        ("1.5",
         "Calculation Accuracy: All computed average prices, summarized totals, historical records, and 7-day price forecasts provide accurate and reliable numbers without mathematical errors.",
         "Kawastuhan ng Kalkulasyon: Ang lahat ng kinalkulang karaniwang presyo, kabuuang timbang, tala ng kasaysayan, at 7-araw na pagtataya ng presyo ay tumpak at walang mali sa pagkwenta."),
        ("1.6",
         "Alignment with Port Operations: The dashboard tools and reporting features directly support the actual day-to-day inspection duties, price monitoring tasks, and market oversight of PFDA Lucena personnel.",
         "Kaangkupan sa Trabaho sa Pantalan: Ang mga kagamitan sa dashboard at paggawa ng ulat ay tugmang-tugma sa aktwal na pang-araw-araw na tungkulin sa inspeksyon, pagbabantay sa presyo, at pamamahala sa PFDA Lucena."),

        ("SUBHDR: 2. Performance Efficiency (Bilis at Episyensya ng Paggana)", ""),
        ("2.1",
         "Operational Speed: Searching for fish records, generating printable PDF bulletins, and displaying price charts load quickly within 1 to 2 seconds without delays.",
         "Bilis ng Pagkilos: Ang paghahanap ng talaan ng isda, paggawa ng nada-download na PDF bulletin, at paglabas ng mga tsart ng presyo ay mabilis na lumalabas sa loob ng 1 hanggang 2 segundo."),
        ("2.2",
         "Smooth Computer Operation: FishLedger runs smoothly on office computers, laptops, and smartphones without freezing, lagging, or slowing down other desktop programs.",
         "Gaan sa Paggamit ng Kompyuter: Maayos at magaan na tumatakbo ang FishLedger sa mga computer, laptop, at cellphone sa opisina nang hindi nagpapatagal o nagpapabagal sa ibang ginagawa."),
        ("2.3",
         "Multiple User Capacity: FishLedger maintains fast and uninterrupted performance even when several port officers and market vendors access or input data at the same time.",
         "Kakayahan sa Maramihang Gumagamit: Nananatiling mabilis at hindi nagkakaroon ng aberya ang FishLedger kahit sabay-sabay na nagtatala at sumusuri ng datos ang maraming kawani at tindero."),

        ("SUBHDR: 3. Usability (Dali ng Paggamit at Pagpapatakbo)", ""),
        ("3.1",
         "Ease of Learning: Port officers and supervisors can easily understand and master how to approve accounts, record fish prices, and publish market announcements with basic guidance.",
         "Dali ng Pagkatuto: Madaling matutunan at maunawaan ng mga kawani ng pantalan kung paano mag-apruba ng account, magtala ng presyo ng isda, at maglathala ng mga anunsyo kahit maikling gabay lamang."),
        ("3.2",
         "Navigation Simplicity: Menu options, search bars, category filters, and chart buttons are straightforward and easy to click and find during daily work.",
         "Dali ng Pag-navigate: Ang mga menu, search bar, pagpili ng uri ng isda, at mga pindutan sa screen ay malinaw, maayos, at napakadaling pindutin habang nagtatrabaho."),
        ("3.3",
         "Visual Design and Readability: The screen displays readable text, clean layouts, and distinct colors that make tables and price charts comfortable to view during office shifts.",
         "Kalinawan ng Disenyo: Ang screen ay may malilinaw na letra, maayos na ayos ng impormasyon, at angkop na kulay na madaling basahin at hindi nakakapagod sa mata habang nagbabantay."),
        ("3.4",
         "Accidental Mistake Prevention: Important actions—such as rejecting an application, modifying an official price, or deleting a record—ask for confirmation first to avoid unintentional mistakes.",
         "Proteksyon Laban sa Maling Pindot: Ang mahahalagang aksyon tulad ng pagtanggi sa rehistro, pagbago ng presyo, o pagbura ng tala ay humihingi muna ng kumpirmasyon upang maiwasan ang aksidenteng pagkakamali."),
        ("3.5",
         "Comfort and Accessibility: The layout adjusts neatly to fit both large office monitors and handheld screens, allowing comfortable use throughout daily market surveillance.",
         "Kaginhawahan sa Paggamit: Ang ayos ng mga pahina ay kusang umaangkop sa malalaking monitor sa opisina o sa mga cellphone nang hindi nagugulo ang itsura, kaya maginhawang gamitin buong araw."),

        ("SUBHDR: 4. Reliability (Katiyakan at Katatagan)", ""),
        ("4.1",
         "Continuous Availability: The online portal stays accessible and operational around the clock, especially during early-morning vessel unloading and peak market trading hours.",
         "Tuloy-tuloy na Paggana: Ang portal ay laging bukas at magagamit sa lahat ng oras, lalo na sa madaling-araw kung kailan dumarating ang mga bangka at sa pinakamaabalang oras ng bentahan."),
        ("4.2",
         "Error and Disconnection Handling: When internet connectivity drops or when incomplete information is typed, FishLedger warns the user gently without crashing or losing previously entered work.",
         "Katatagan sa Pagkawala ng Koneksyon: Kapag nawala ang internet o may kulang na nailagay sa form, nagbibigay ng maayos na paalala ang FishLedger nang hindi nagka-crash o nawawala ang naunang ginawa."),
        ("4.3",
         "Offline Recovery and Data Sync: Price entries saved while offline are automatically and safely sent to the main records once an internet connection is re-established, without creating duplicates.",
         "Awtomatikong Pag-sync ng Datos: Ang mga naitalang presyo habang walang internet ay ligtas at kusang naisasalin sa opisyal na talaan sa sandaling magkaroon muli ng koneksyon, nang walang dobleng kopya."),
        ("4.4",
         "Instant Information Updates: Newly submitted fish prices and recorded catch deliveries reflect immediately on all staff screens without needing to reload the webpage.",
         "Agarang Pag-update ng Datos: Ang mga bagong tala ng presyo at kargada ng isda ay agad na lumilitaw sa screen ng iba pang kawani nang hindi na kailangang i-refresh ang webpage."),
        ("4.5",
         "Data Safety and Backup: Market records and generated daily bulletins are securely preserved, ensuring information is not lost in the event of unexpected computer shutoffs or power outages.",
         "Seguridad ng Nakaimbak na Datos: Ang mga talaan ng merkado at nabuong bulletin ay ligtas na nakatago at napoprotektahan upang hindi mawala sakaling magkaroon ng biglaang brownout o pagkasira ng kompyuter."),

        ("SUBHDR: 5. Security & Accountability (Seguridad at Pananagutan)", ""),
        ("5.1",
         "Account Login Protection: Authorized staff and administrators use password-protected user accounts that strictly keep administrative settings safe from unauthorized personnel and outside visitors.",
         "Proteksyon sa Pag-login: Ang mga awtorisadong kawani at administrador ay gumagamit ng sariling account na may password na mahigpit na nagtatago ng mga administratibong gamit mula sa mga hindi awtorisadong tao."),
        ("5.2",
         "Activity Logging and Accountability: Every recorded price edit or data entry automatically logs the name of the user and the exact date and time, providing a clear history of who made each change.",
         "Talaan ng Pananagutan: Ang bawat pagbabago sa presyo o datos ay awtomatikong nagtatala ng pangalan ng kawani at eksaktong oras ng pag-edit, na nagpapakita ng malinaw na pananagutan."),
        ("5.3",
         "Protection of Personal Information: Market vendors' and users' private contact numbers and profile details are securely stored and protected from public exposure or unauthorized access.",
         "Proteksyon sa Sariling Impormasyon: Ang mga numero ng telepono at personal na impormasyon ng mga tindero at gumagamit ay ligtas na nakatago at hindi isinasapubliko o napapasok nang walang pahintulot."),
        ("5.4",
         "Automatic Inactivity Logout: Staff accounts automatically log out when left unattended for an extended period, preventing unauthorized individuals from using shared office computers.",
         "Awtomatikong Pag-logout: Kusang nagla-log out ang account kapag matagal na hindi ginagalaw ang kompyuter upang hindi mapakialaman ng ibang tao sa opisina."),

        ("SUBHDR: 6. Compatibility & Maintainability (Pagkakatugma at Pagpapanatili)", ""),
        ("6.1",
         "Software Compatibility: FishLedger works smoothly alongside existing port office programs, web browsers, and spreadsheet tools without causing system freezes or software conflicts.",
         "Pagkakatugma sa Ibang Programa: Maayos na gumagana ang FishLedger kasabay ng iba pang mga gamit na software sa opisina at web browser nang hindi nagdudulot ng anumang aberya o banggaan."),
        ("6.2",
         "External Weather Integration: FishLedger automatically connects with live weather forecasting services to display accurate local sea temperature and wind advisories relevant to fishing vessels.",
         "Pagsasama ng Impormasyon sa Panahon: Awtomatikong kumukuha ang FishLedger ng live na ulat-panahon upang magpakita ng bilis ng hangin at temperatura na mahalaga sa kaligtasan ng mga mangingisda at bangka."),
        ("6.3",
         "Ease of Maintenance: FishLedger's modular design allows technical updates or troubleshooting to be done on individual components without shutting down the entire portal for users.",
         "Dali ng Pag-aayos at Pagpapanatili: Ang disenyo ng FishLedger ay nagbibigay-daan sa pag-aayos o pag-update ng mga indibidwal na bahagi nang hindi kinakailangang patayin o ihinto ang buong portal."),
        ("6.4",
         "Cross-Device Display: The monitoring interface formats cleanly across desktop computers, laptops, and tablets, keeping price tables and graphs legible without cutting off columns.",
         "Pag-angkop sa Iba't Ibang Screen: Ang portal ay lumalabas nang buo at maayos sa mga desktop, laptop, at tablet nang hindi napuputol ang mga talahanayan ng presyo o nagugulo ang mga tsart.")
    ]
    add_evaluation_matrix(doc, "PART II: ISO/IEC 25010 SOFTWARE QUALITY EVALUATION (ADMINISTRATIVE PERSPECTIVE) / PAGSUSURI SA KALIDAD NG SOFTWARE", iso_admin_items)

    add_signature_block(doc)

    doc.save(output_path)
    print(f"Created: {output_path}")


# ===========================================================================
# 2. RETAILER & FISH VENDOR QUESTIONNAIRE (100% ISO/IEC 25010)
# ===========================================================================
def build_retailer_questionnaire(output_path):
    doc = init_document()
    add_header(
        doc,
        "PARTICIPANT INSTRUMENT: FOR RETAILERS & FISH VENDORS (STALL OPERATORS)",
        "Talatanungan Para sa mga Tindera at Tindero sa Puwesto",
        "Target Respondents: Twenty (20) Registered Retailers & Fish Stall Vendors at Lucena Fish Port"
    )
    add_letter(
        doc,
        "Dear Respondent,",
        "Mahal naming Kalahok,",
        "We are conducting a system evaluation of FishLedger: A Progressive Web App Fish Market Monitoring System "
        "designed to help retailers quickly record daily fish prices, manage stall stock, access official PFDA Bantay Presyo bulletins, "
        "and review 7-day price forecasts. This questionnaire is structured strictly in accordance with the "
        "ISO/IEC 25010 Software Quality Standards to systematically evaluate your mobile stall vending experience. "
        "Your responses are strictly confidential under R.A. 10173 (Data Privacy Act of 2012).",
        "Kami ay nagsasagawa ng pagsusuri sa FishLedger, isang makabagong Progressive Web App (PWA) na ginawa upang tulungan "
        "ang mga retailers at fish vendors sa Lucena Fish Port Complex sa mabilis na pagtatala ng presyo ng isda, pamamahala ng stock sa puwesto, "
        "at pagtingin sa mga opisyal na bulletin at hula ng presyo. Ang talatanungang ito ay buong nakaayos sang-ayon sa ISO/IEC 25010 "
        "Software Quality Standards. Ang inyong mga sagot ay mananatiling kompidensyal sang-ayon sa Data Privacy Act of 2012 (R.A. 10173)."
    )

    # Demographic Profile
    p_p1 = doc.add_paragraph()
    p_p1.paragraph_format.space_before = Pt(6)
    p_p1.paragraph_format.space_after = Pt(2)
    r_p1 = p_p1.add_run("PART I: RETAILER DEMOGRAPHIC PROFILE / PROPAYL NG TINDERO")
    r_p1.bold = True
    r_p1.font.name = "Times New Roman"
    r_p1.font.size = Pt(10)
    r_p1.font.color.rgb = COLOR_NAVY_RGB

    demo_table = doc.add_table(rows=3, cols=2)
    demo_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(demo_table, HEX_BORDER)

    c0 = demo_table.cell(0, 0)
    p0 = c0.paragraphs[0]
    p0.add_run("1. Primary Product Category / Uri ng Paninda:").bold = True
    p0.runs[0].font.size = Pt(8.5)
    for cat in [
        "[   ] Marine / Saltwater Fish (Isdang-dagat tulad ng Galunggong, Bangus, Tambakol)",
        "[   ] Freshwater Fish (Isdang-tabang tulad ng Tilapia, Hito, Dalag)",
        "[   ] Shellfish / Crustaceans / Cephalopods (Hipon, Alimango, Pusit)",
        "[   ] Mixed Stall (Sari-saring isda at yamang-dagat)"
    ]:
        p_c = c0.add_paragraph()
        p_c.paragraph_format.space_after = Pt(1)
        r_txt = p_c.add_run(cat)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c1 = demo_table.cell(0, 1)
    p1 = c1.paragraphs[0]
    p1.add_run("2. Years Vending at Port / Tagal ng Pagtitinda:").bold = True
    p1.runs[0].font.size = Pt(8.5)
    for e in [
        "[   ] Less than 1 year (Mababa sa 1 taon)",
        "[   ] 1 – 3 years (1 – 3 taon)",
        "[   ] 4 – 6 years (4 – 6 taon)",
        "[   ] 7 – 10 years (7 – 10 taon)",
        "[   ] More than 10 years (Higit sa 10 taon)"
    ]:
        p_e = c1.add_paragraph()
        p_e.paragraph_format.space_after = Pt(1)
        r_txt = p_e.add_run(e)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c2 = demo_table.cell(1, 0)
    p2 = c2.paragraphs[0]
    p2.add_run("3. Mobile Device Used / Cellphone na Gamit:").bold = True
    p2.runs[0].font.size = Pt(8.5)
    for d in [
        "[   ] Mobile phone / Handheld device (Personal na cellphone)",
        "[   ] Tablet device (Tablet)",
        "[   ] Shared family or stall device (Pampamilya o pampuwetong gadyet)",
        "[   ] Other mobile device (Iba pang gadyet)"
    ]:
        p_d = c2.add_paragraph()
        p_d.paragraph_format.space_after = Pt(1)
        r_txt = p_d.add_run(d)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c3 = demo_table.cell(1, 1)
    p3 = c3.paragraphs[0]
    p3.add_run("4. Frequency of Daily Price Entry / Dalas ng Pagtatala:").bold = True
    p3.runs[0].font.size = Pt(8.5)
    for f in [
        "[   ] Daily during morning market opening (Araw-araw sa pagbukas)",
        "[   ] Multiple times daily as prices fluctuate (Ilang beses kada araw)",
        "[   ] 3 – 5 times a week (3 – 5 beses kada linggo)",
        "[   ] As needed / When new stock arrives (Kung may bagong bulto)"
    ]:
        p_f = c3.add_paragraph()
        p_f.paragraph_format.space_after = Pt(1)
        r_txt = p_f.add_run(f)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c_opt = demo_table.cell(2, 0).merge(demo_table.cell(2, 1))
    p_opt = c_opt.paragraphs[0]
    r_opt = p_opt.add_run("Optional: Vendor Name / Stall Number: ___________________________________________________________")
    r_opt.font.name = "Times New Roman"
    r_opt.font.size = Pt(8)
    r_opt.italic = True

    add_likert_scale(doc)
    doc.add_page_break()

    # PART II: Pure ISO/IEC 25010 Matrix (Retailer Perspective)
    iso_retailer_items = [
        ("SUBHDR: 1. Functional Suitability (Katiyakan sa Gamit ng Tindero)", ""),
        ("1.1",
         "Stall Profile Setup: Signing up an account and setting up my stall profile on FishLedger is simple and quick to complete on my mobile phone.",
         "Rehistro ng Puwesto: Madali at mabilis ang paggawa ng account at pag-ayos ng profile ng aking puwesto sa FishLedger gamit ang aking cellphone."),
        ("1.2",
         "Daily Price & Stock Entry: Recording my daily retail fish prices (per kilo) and updating whether fish is still available or sold out is fast and straightforward, even during busy market hours.",
         "Pagtatala ng Presyo at Paninda: Mabilis at magaan magpasok ng pang-araw-araw na presyo ng isda (kada kilo) at mag-update kung may paninda pa o ubos na, kahit abala sa pagtitinda sa puwesto."),
        ("1.3",
         "Market Price Guidance: Viewing prevailing port prices and official PFDA Bantay Presyo bulletins helps me set fair, competitive prices that attract buyers.",
         "Gabay sa Umiiral na Presyo: Ang pagtingin sa umiiral na presyo sa pantalan at opisyal na Bantay Presyo bulletin ay nakatutulong sa akin na makapagtakda ng makatarungang presyo sa aking paninda."),
        ("1.4",
         "7-Day Price Forecast: The 7-day price forecasting tool gives me helpful foresight on whether fish prices will rise or drop before I purchase wholesale fish tubs (banyera) at the landing hall.",
         "Pagtataya ng Presyo sa 7 Araw: Ang 7-araw na pagtantiya sa presyo ay nagbibigay sa akin ng magandang gabay kung tataas o bababa ang presyo bago ako mamakyaw ng banyera sa pantalan."),
        ("1.5",
         "Accuracy of Entries: My recorded fish prices, per-kilo amounts, and stock status reflect accurately without calculation mistakes or system glitches.",
         "Kawastuhan ng Talaan: Ang aking mga inilagay na presyo, halaga kada kilo, at katayuan ng paninda ay lumalabas nang tama at walang mali sa pagkwenta."),
        ("1.6",
         "Fit for Daily Stall Vending: FishLedger's features directly match my daily selling routines and practical needs as a fish stall retailer at Lucena Fish Port.",
         "Kaangkupan sa Pagtitinda: Ang mga gamit sa FishLedger ay talagang angkop at tugma sa aking pang-araw-araw na pagtitinda ng isda sa pantalan."),

        ("SUBHDR: 2. Performance Efficiency (Bilis at Episyensya ng Paggana)", ""),
        ("2.1",
         "Fast Loading: The application opens quickly and saves my price updates within seconds without freezing or long delays.",
         "Bilis ng Pagbubukas: Mabilis magbukas ang application at agad na naitatala ang aking mga presyo nang hindi naghihintay nang matagal."),
        ("2.2",
         "Battery & Phone Friendly: FishLedger runs lightly on ordinary smartphones without draining the battery quickly or causing the phone to overheat during a long selling day.",
         "Magaan sa Baterya at Telepono: Magaan tumakbo ang FishLedger kahit sa ordinaryong cellphone nang hindi mabilis mag-init o magbawas ng baterya buong araw."),
        ("2.3",
         "Low Mobile Data Use: The application consumes very little cellular data, making it affordable to use even with limited prepaid load.",
         "Makatipid sa Mobile Data: Kaunting-kaunti lamang ang kinokonsumong internet data ng application kaya matipid gamitin kahit kaunti lang ang load."),

        ("SUBHDR: 3. Usability (Dali ng Paggamit at Pagtitinda)", ""),
        ("3.1",
         "Simple to Learn: The buttons and price entry screens are so simple to understand that any vendor can use them comfortably without special training.",
         "Madaling Matutunan: Napakadaling intindihin ng mga pindutan at screen ng paglalagay ng presyo kaya kayang-kayang gamitin ng kahit sinong tindero nang walang espesyal na pagsasanay."),
        ("3.2",
         "Easy Tapping in Port Conditions: Clear number keys and large touch buttons are easy to tap and type into, even when hands are wet or busy at the stall.",
         "Madaling Pindutin sa Basaan: Malalaki ang mga pindutan at numero kaya madaling pindutin kahit basa ang kamay habang nagtitinda sa puwesto."),
        ("3.3",
         "Clear Screen Visibility: The screen display is easy to read clearly both under bright outdoor sunlight and inside dimmer port market halls.",
         "Malinaw Basahin sa Basaan: Malinaw at madaling basahin ang screen kahit nasisikatan ng araw sa labas o sa medyo madilim na bahagi ng pamilihan."),
        ("3.4",
         "Mistake Warning: FishLedger catches typing mistakes (such as typing an extra zero by accident) and asks for confirmation before saving.",
         "Babala sa Maling Pindot: Nagbibigay ng paalala ang FishLedger kapag may aksidenteng sobrang numero (tulad ng sobrang zero sa presyo) bago ito mai-save."),

        ("SUBHDR: 4. Reliability & Offline Resilience (Katiyakan at Katatagan)", ""),
        ("4.1",
         "Works Without Internet: FishLedger allows me to continue recording daily fish prices and stock even when mobile signal drops or internet is unavailable inside the port.",
         "Gumagana Kahit Walang Signal: Tuloy-tuloy pa rin ang pagtatala ng presyo at paninda sa FishLedger kahit mawalan ng signal o internet sa loob ng pantalan."),
        ("4.2",
         "Automatic Syncing: Prices entered while offline automatically upload to the main records as soon as internet connection returns, without needing to retype them.",
         "Kusang Pagpapadala Pagbalik ng Signal: Ang mga presyong naitala habang walang internet ay kusang naipapadala sa opisyal na listahan pagbalik ng signal nang hindi na kailangang ulitin."),
        ("4.3",
         "Protection from Interruption: Unsaved price entries are not lost if an incoming phone call arrives, or if the screen is minimized or switched to another app.",
         "Hindi Nawawala ang Ginagawa: Hindi nawawala ang inilalagay na presyo kahit may biglang tumawag sa cellphone o lumipat sa ibang screen."),
        ("4.4",
         "Prompt Market Updates: The latest port price bulletins and weather advisories appear on screen as soon as they are announced.",
         "Mabilis na Paglabas ng Balita: Ang mga pinakabagong anunsyo ng presyo at ulat sa panahon sa pantalan ay agad na lumalabas sa screen sa oras na maibalita ang mga ito."),

        ("SUBHDR: 5. Security & Accountability (Seguridad at Proteksyon ng Datos)", ""),
        ("5.1",
         "Password Protection: Each vendor's stall account is secured with a personal password, preventing other people from tampering with stall information.",
         "Proteksyon ng Password: Ang account ng bawat puwesto ay may sariling password kaya ligtas ito at hindi mapapakialaman ng ibang tao."),
        ("5.2",
         "Stall Price Control: Only the registered stall owner or an authorized port officer can change the officially displayed prices for that stall.",
         "Sariling Pamamahala sa Presyo: Tanging ang may-ari ng puwesto o awtorisadong kawani lamang ang makakapagbago ng opisyal na presyo ng kanyang paninda."),
        ("5.3",
         "Protection of Personal Information: My personal contact numbers and private stall account details are kept strictly confidential and protected from public exposure.",
         "Proteksyon sa Sariling Impormasyon: Ang aking personal na numero ng telepono at mga detalye ng account ng puwesto ay maingat na itinatago at hindi naisasapubliko."),

        ("SUBHDR: 6. Compatibility (Pagkakatugma sa mga Gadyet at Browser)", ""),
        ("6.1",
         "Device Compatibility: FishLedger works smoothly on common mobile devices, tablets, or computers without requiring expensive or high-end equipment.",
         "Pagkakatugma sa mga Gadyet: Gumagana nang maayos ang FishLedger sa mga pangkaraniwang cellphone, tablet, o kompyuter nang hindi nangangailangan ng mamahaling gamit."),
        ("6.2",
         "Web Browser Compatibility: The application opens directly on standard web browsers without forcing users to download large files or applications.",
         "Bukas sa Pangkaraniwang Browser: Madaling mabubuksan ang application sa karaniwang web browser nang hindi kailangang mag-download ng mabigat na file o app."),
        ("6.3",
         "Home Screen Shortcut: FishLedger can be added directly to the device's home screen with an icon, allowing fast one-tap opening without taking up heavy storage.",
         "Pindutan sa Home Screen: Maaaring ilagay ang FishLedger icon sa home screen ng gadyet para sa mabilisang pagbukas sa isang pindot lamang nang hindi umuubos ng memory."),
        ("6.4",
         "Screen Orientation Adaptability: The screen adjusts cleanly whether holding the device upright or sideways, keeping buttons and text in clear view.",
         "Pag-angkop sa Pag-ikot ng Screen: Maayos na lumalabas ang mga pindutan at numero kahit patayo o pahiga ang hawak sa gadyet.")
    ]
    add_evaluation_matrix(doc, "PART II: ISO/IEC 25010 SOFTWARE QUALITY EVALUATION (RETAILER PERSPECTIVE) / PAGSUSURI SA KALIDAD NG SOFTWARE", iso_retailer_items)

    add_signature_block(doc)

    doc.save(output_path)
    print(f"Created: {output_path}")


# ===========================================================================
# 3. CONSUMERS & COMMERCIAL BUYERS QUESTIONNAIRE (100% ISO/IEC 25010)
# ===========================================================================
def build_consumer_questionnaire(output_path):
    doc = init_document()
    add_header(
        doc,
        "PARTICIPANT INSTRUMENT: FOR PORT CONSUMERS & COMMERCIAL FISH BUYERS",
        "Talatanungan Para sa mga Mamimili at Negosyanteng Namamakyaw sa Pantalan",
        "Target Respondents: Fifteen (15) Frequent Port Consumers, Wholesalers, & Institutional Buyers"
    )
    add_letter(
        doc,
        "Dear Respondent,",
        "Mahal naming Kalahok,",
        "We are conducting a system evaluation of FishLedger: A Progressive Web App Fish Market Monitoring System "
        "with Retailer Information, Automated Report Generation, and Predictive Analytics for Lucena Fish Port Complex. "
        "This questionnaire is structured strictly in accordance with the ISO/IEC 25010 Software Quality Standards "
        "to systematically evaluate price transparency, AI forecasting accuracy, official bulletin access, and software usability. "
        "Your responses are strictly confidential under R.A. 10173 (Data Privacy Act of 2012).",
        "Kami ay nagsasagawa ng pagsusuri sa FishLedger para sa Lucena Fish Port Complex. Ang talatanungang ito ay buong "
        "nakaayos sang-ayon sa ISO/IEC 25010 Software Quality Standards para sa mga mamimiling pantahanan, negosyante ng restawran, "
        "caterer, at mamamakyaw sa pantalan upang sukatin ang kalinawan ng presyo, katumpakan ng hula ng AI, opisyal na ulat ng Bantay Presyo, "
        "at kalidad ng software. Ang inyong mga sagot ay kompidensyal sa ilalim ng Data Privacy Act of 2012."
    )

    # Demographic Profile
    p_p1 = doc.add_paragraph()
    p_p1.paragraph_format.space_before = Pt(6)
    p_p1.paragraph_format.space_after = Pt(2)
    r_p1 = p_p1.add_run("PART I: CONSUMER DEMOGRAPHIC PROFILE / PROPAYL NG MAMIMILI")
    r_p1.bold = True
    r_p1.font.name = "Times New Roman"
    r_p1.font.size = Pt(10)
    r_p1.font.color.rgb = COLOR_NAVY_RGB

    demo_table = doc.add_table(rows=3, cols=2)
    demo_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(demo_table, HEX_BORDER)

    c0 = demo_table.cell(0, 0)
    p0 = c0.paragraphs[0]
    p0.add_run("1. Buyer Classification / Kategorya ng Mamimili:").bold = True
    p0.runs[0].font.size = Pt(8.5)
    for role in [
        "[   ] Household Consumer / Family Buyer (Pang-ulam sa bahay)",
        "[   ] Restaurant / Eatery (Karinderya) Owner / Food Business",
        "[   ] Institutional / Catering Service Buyer",
        "[   ] Wholesale Trader / Reseller (Mamamakyaw)"
    ]:
        p_r = c0.add_paragraph()
        p_r.paragraph_format.space_after = Pt(1)
        r_txt = p_r.add_run(role)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c1 = demo_table.cell(0, 1)
    p1 = c1.paragraphs[0]
    p1.add_run("2. Frequency of Port Visits / Dalas ng Pagpunta:").bold = True
    p1.runs[0].font.size = Pt(8.5)
    for f in [
        "[   ] Daily morning purchases (Araw-araw sa umaga)",
        "[   ] 2 – 3 times a week (2 – 3 beses kada linggo)",
        "[   ] Weekly bulk buying (Lingguhang pamamakyaw)",
        "[   ] Bi-weekly or monthly (Kada dalawang linggo o buwanan)"
    ]:
        p_f = c1.add_paragraph()
        p_f.paragraph_format.space_after = Pt(1)
        r_txt = p_f.add_run(f)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c2 = demo_table.cell(1, 0)
    p2 = c2.paragraphs[0]
    p2.add_run("3. Device Used to Access FishLedger / Gadyet na Gamit:").bold = True
    p2.runs[0].font.size = Pt(8.5)
    for d in [
        "[   ] Mobile phone / Handheld device (Telepono)",
        "[   ] Tablet device (Tablet)",
        "[   ] Desktop or laptop computer (Kompyuter)",
        "[   ] Other internet-capable device (Iba pang gadyet)"
    ]:
        p_d = c2.add_paragraph()
        p_d.paragraph_format.space_after = Pt(1)
        r_txt = p_d.add_run(d)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c3 = demo_table.cell(1, 1)
    p3 = c3.paragraphs[0]
    p3.add_run("4. Primary Purchasing Objective / Pangunahing Layunin:").bold = True
    p3.runs[0].font.size = Pt(8.5)
    for o in [
        "[   ] Comparing retail fish prices to find the most affordable stalls",
        "[   ] Checking 7-day AI forecasts to schedule bulk purchases",
        "[   ] Locating verified stalls and vendor contact details",
        "[   ] Reading official PFDA Bantay Presyo bulletins and weather advisories"
    ]:
        p_o = c3.add_paragraph()
        p_o.paragraph_format.space_after = Pt(1)
        r_txt = p_o.add_run(o)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c_opt = demo_table.cell(2, 0).merge(demo_table.cell(2, 1))
    p_opt = c_opt.paragraphs[0]
    r_opt = p_opt.add_run("Optional: Name / Business Name (Restaurant/Catering): _____________________________________________")
    r_opt.font.name = "Times New Roman"
    r_opt.font.size = Pt(8)
    r_opt.italic = True

    add_likert_scale(doc)
    doc.add_page_break()

    # PART II: Pure ISO/IEC 25010 Matrix (Consumer Perspective)
    iso_consumer_items = [
        ("SUBHDR: 1. Functional Suitability (Katiyakan sa Gamit ng Mamimili)", ""),
        ("1.1",
         "Clear Fish Price List: FishLedger provides clear, up-to-date prices and price history for all fish species available at the Lucena Fish Port Complex.",
         "Malinaw na Listahan ng Presyo: Nagbibigay ang FishLedger ng malinaw at napapanahong presyo at talaan ng pagbabago ng presyo sa lahat ng uri ng isda sa Lucena Fish Port."),
        ("1.2",
         "Stall Directory & Stock Status: The stall list allows buyers to easily locate registered fish vendors, view contact numbers, and see whether their fish is currently in stock or sold out.",
         "Direktoryo ng Puwesto at Paninda: Madaling makikita sa listahan ng mga puwesto ang mga rehistradong tindero, ang kanilang numero ng telepono, at kung may paninda pa bago pumunta sa pantalan."),
        ("1.3",
         "7-Day Price Forecast: The 7-day price forecasting feature and market trend indicators help buyers plan the best days to purchase fish in bulk at lower prices.",
         "7-Araw na Pagtataya ng Presyo: Ang 7-araw na pagtantiya ng presyo at takbo ng merkado ay tumutulong sa mga mamimili na magplano kung kailan pinakamurang mamakyaw o bumili ng isda."),
        ("1.4",
         "Official Bantay Presyo Bulletins: The downloadable PFDA 'Bantay Presyo' daily PDF report provides official price benchmarks and port weather advisories for buyers.",
         "Opisyal na Bantay Presyo Bulletin: Ang nada-download na PFDA 'Bantay Presyo' PDF bulletin ay nagbibigay ng maaasahang opisyal na batayan ng presyo at babala sa lagay ng panahon sa pantalan."),
        ("1.5",
         "Price Accuracy: Published fish prices, species names, and 7-day price predictions provide accurate and trustworthy figures for shopping.",
         "Kawastuhan ng Presyo: Ang mga inilathalang presyo, pangalan ng isda, at 7-araw na pagtataya ay tumpak at maaasahang gabay sa pamimili."),
        ("1.6",
         "Support for Buyer Decisions: FishLedger's features directly help household shoppers, restaurant owners, caterers, and wholesale fish traders make well-informed buying choices.",
         "Tulong sa Pagdedesisyon ng Mamimili: Ang mga feature ng FishLedger ay direktang nakatutulong sa mga mamimiling pantahanan, may-ari ng restawran, karinderya, at mamamakyaw na makagawa ng tamang desisyon sa pamimili."),

        ("SUBHDR: 2. Performance Efficiency (Bilis at Episyensya ng Paggana)", ""),
        ("2.1",
         "Fast Search and Display: Searching for fish species, filtering categories, and viewing price charts load rapidly within 1 to 2 seconds on mobile data.",
         "Bilis ng Paghahanap: Mabilisang lumalabas ang resulta ng paghahanap ng isda, pagpili ng uri, at mga tsart ng presyo sa loob ng 1 hanggang 2 segundo gamit ang mobile data."),
        ("2.2",
         "Smooth Device Operation: Browsing fish prices and viewing stalls runs smoothly across various devices without causing slowdowns or consuming heavy internet data.",
         "Magaan sa Gadyet at Data: Maayos at magaan na tumatakbo ang pagtingin sa mga presyo at puwesto sa iba't ibang gadyet nang hindi nagpapabagal o umuubos ng malaking mobile data."),

        ("SUBHDR: 3. Usability (Dali ng Paggamit at Paghahanap)", ""),
        ("3.1",
         "Clarity for First-Time Users: First-time visitors can immediately understand how to look up fish prices, read price charts, and find vendor stall locations.",
         "Malinaw sa Unang Paggamit: Agad na nauunawaan ng mga bagong bisita kung paano tumingin ng presyo ng isda, magbasa ng tsart, at maghanap ng puwesto ng tindero."),
        ("3.2",
         "Simple Navigation: The search bar, category buttons (freshwater vs. saltwater), and clear layout make checking fish prices effortless without needing instructions.",
         "Dali ng Paghahanap: Ang search bar, pagpili ng isdang-tabang o isdang-dagat, at malinis na ayos ng screen ay nagpapadali sa paghahanap ng presyo nang hindi nangangailangan ng gabay."),
        ("3.3",
         "Clean Screen Design: The screen layout displays clear text and easy-to-read charts that are comfortable to view whether indoors or outdoors.",
         "Malinis na Disenyo: Ang screen ay may malilinaw na letra at madaling basahing tsart na maginhawang tingnan sa loob ng bahay o sa labas."),
        ("3.4",
         "Helpful Search Suggestions: The search bar helps buyers find species even if a fish name is slightly misspelled, without crashing or showing blank results.",
         "Tulong sa Paghahanap: Nagbibigay ng magagandang mungkahi ang search bar kahit may kaunting mali sa baybay ng pangalan ng isda, nang hindi nagpapakita ng blangkong screen."),
        ("3.5",
         "Easy for All Ages: Large text, clear contrast, and straightforward buttons accommodate shoppers of all ages, regardless of technical background.",
         "Angkop sa Lahat ng Edad: Ang malalaking letra, malinaw na kulay, at simpleng pindutan ay madaling gamitin ng mga mamimili anuman ang edad o karanasan sa cellphone."),

        ("SUBHDR: 4. Reliability (Katiyakan at Katatagan)", ""),
        ("4.1",
         "24/7 Availability: FishLedger is reliably accessible at any time from home, restaurants, or while traveling to the port before morning market opening.",
         "Laging Bukas Kahit Anong Oras: Laging mabubuksan ang FishLedger kahit anong oras mula sa bahay, restawran, o habang papunta sa pantalan bago magsimula ang bentahan."),
        ("4.2",
         "Stable Performance: The application handles quick searches, repeated button clicks, and fluctuating mobile signal without crashing or freezing.",
         "Matatag na Paggana: Hindi nag-hahang o nagka-crash ang application kahit mabilisang magpindot o magbago-bago ang signal ng cellphone."),
        ("4.3",
         "Fresh Daily Prices: Displayed prices and catch arrival records reflect the actual market transactions happening at the fish port today.",
         "Napapanahong Presyo Ngayong Araw: Ang mga ipinapakitang presyo at ulat ng dumarating na isda ay sumasalamin sa totoong kalakalan sa pantalan ngayong araw."),

        ("SUBHDR: 5. Security & Institutional Trust (Seguridad at Tiwala)", ""),
        ("5.1",
         "Trustworthy Price Listings: Displayed prices come from registered vendor stalls and official port records, protecting buyers against misleading or deceptive quotes.",
         "Maaasahang Tala ng Presyo: Ang mga ipinapakitang presyo ay nagmumula sa mga rehistradong puwesto at opisyal na ulat, kaya napoprotektahan ang mga mamimili sa sobrang patong."),
        ("5.2",
         "Protection of Personal Information: Buyers can freely search fish prices and view bulletins without having their private details or identity collected or exposed to the public.",
         "Proteksyon sa Sariling Impormasyon: Ang mga mamimili ay malayang makapagtitingin ng presyo ng isda at mga bulletin nang hindi kinokolekta o isinasapubliko ang kanilang personal na impormasyon."),
        ("5.3",
         "Official Port Credibility: Official PFDA logos on reports and verified stall identifiers give buyers high confidence in the authenticity of the price information.",
         "Opisyal na Kredibilidad: Ang opisyal na tatak ng PFDA sa mga bulletin at beripikadong numero ng mga puwesto ay nagbibigay ng mataas na tiwala sa mga mamimili."),

        ("SUBHDR: 6. Compatibility (Pagkakatugma sa mga Gadyet at Browser)", ""),
        ("6.1",
         "Device Compatibility: FishLedger opens and functions smoothly across various devices, whether using a mobile phone, a tablet, or a computer, without layout distortion.",
         "Pagkakatugma sa mga Gadyet: Maayos na nabubuksan at nagagamit ang FishLedger sa iba't ibang gadyet—cellphone man, tablet, o kompyuter—nang hindi nasisira ang itsura ng screen."),
        ("6.2",
         "Web Browser Compatibility: The web pages display reliably across standard web browsers without visual defects or broken layouts.",
         "Pagkakatugma sa mga Web Browser: Maayos na gumagana ang mga pahina sa mga karaniwang web browser nang walang anumang sirang layout o depekto sa itsura."),
        ("6.3",
         "Home Screen Shortcut: Buyers can add FishLedger directly to their device's home screen for fast one-tap access, without taking up heavy storage space.",
         "Pindutan sa Home Screen: Maaaring ikabit ng mamimili ang FishLedger sa home screen ng gadyet para sa mabilisang pagbukas sa isang pindot lamang nang hindi umuubos ng memory."),
        ("6.4",
         "Screen Orientation Adaptability: Tables, price lists, and charts reorganize neatly whether holding the device upright or sideways, or when viewing on a wider screen.",
         "Pag-angkop sa Pag-ikot ng Screen: Kusang nag-aayos ang mga tsart at listahan ng presyo kapag iniikot ang gadyet nang patayo o pahiga, o kapag tinitingnan sa mas malapad na screen.")
    ]
    add_evaluation_matrix(doc, "PART II: ISO/IEC 25010 SOFTWARE QUALITY EVALUATION (CONSUMER PERSPECTIVE) / PAGSUSURI SA KALIDAD NG SOFTWARE", iso_consumer_items)

    add_signature_block(doc)

    doc.save(output_path)
    print(f"Created: {output_path}")


# ===========================================================================
# MAIN ENTRY
# ===========================================================================
if __name__ == "__main__":
    docs_dir = os.path.dirname(os.path.abspath(__file__))
    os.makedirs(docs_dir, exist_ok=True)

    admin_path = os.path.join(docs_dir, "FishLedger_Questionnaire_1_ADMIN_STAFF.docx")
    retailer_path = os.path.join(docs_dir, "FishLedger_Questionnaire_2_RETAILER.docx")
    consumer_path = os.path.join(docs_dir, "FishLedger_Questionnaire_3_CONSUMER.docx")

    print("Building 100% ISO/IEC 25010 bilingual role questionnaires...")
    build_admin_staff_questionnaire(admin_path)
    build_retailer_questionnaire(retailer_path)
    build_consumer_questionnaire(consumer_path)
    print("All 3 Role DOCX questionnaires successfully rebuilt!")
