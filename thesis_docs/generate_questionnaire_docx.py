import os
import docx
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

COLOR_PRIMARY = RGBColor(27, 68, 113)     # #1B4471 Navy
COLOR_SECONDARY = RGBColor(50, 50, 50)   # Dark Gray
COLOR_TAGALOG = RGBColor(85, 95, 110)    # Soft slate for Tagalog
COLOR_MUTED = RGBColor(130, 130, 130)

HEX_HEADER_BG = "1B4471"                 # Header fill
HEX_SUBHEADER_BG = "E9EFF5"              # Subheader fill
HEX_ZEBRA = "F8FAFC"
HEX_BORDER = "A9B7C6"

def set_cell_shading(cell, color_hex):
    tcPr = cell._element.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), color_hex)
    tcPr.append(shd)

def set_cell_margins(cell, top=60, bottom=60, left=90, right=90):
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

def create_questionnaire_doc():
    doc = Document()

    # Page Margins: 0.8 top/bottom, 1.0 left/right
    for section in doc.sections:
        section.top_margin = Inches(0.8)
        section.bottom_margin = Inches(0.8)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)

    # Title
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_after = Pt(2)
    run_title = p_title.add_run("FISHLEDGER SYSTEM EVALUATION QUESTIONNAIRE")
    run_title.bold = True
    run_title.font.name = "Times New Roman"
    run_title.font.size = Pt(14)
    run_title.font.color.rgb = COLOR_PRIMARY

    p_sub_tl = doc.add_paragraph()
    p_sub_tl.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub_tl.paragraph_format.space_after = Pt(2)
    r_sub_tl = p_sub_tl.add_run("(PANGKALAHATANG TALATANUNGAN SA PAGSUSURI NG SISTEMA SANG-AYON SA ISO/IEC 25010)")
    r_sub_tl.bold = True
    r_sub_tl.italic = True
    r_sub_tl.font.name = "Times New Roman"
    r_sub_tl.font.size = Pt(10)
    r_sub_tl.font.color.rgb = COLOR_TAGALOG

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_after = Pt(10)
    run_sub = p_sub.add_run(
        "A Progressive Web App Fish Market Monitoring System with Retailer Information, "
        "Supply Source Identification, Automated Report Generation, and Predictive Analytics "
        "for Lucena Fish Port Complex"
    )
    run_sub.font.name = "Times New Roman"
    run_sub.font.size = Pt(9.5)
    run_sub.font.italic = True
    run_sub.font.color.rgb = COLOR_SECONDARY

    # Letter to Respondent
    p_letter = doc.add_paragraph()
    p_letter.paragraph_format.space_after = Pt(6)
    p_letter.paragraph_format.line_spacing = 1.12
    run_letter_hdr = p_letter.add_run("Dear Respondent / Mahal naming Kalahok,\n")
    run_letter_hdr.bold = True
    run_letter_hdr.font.name = "Times New Roman"
    run_letter_hdr.font.size = Pt(10)

    run_letter_body = p_letter.add_run(
        "We are conducting a system evaluation of FishLedger, a Progressive Web Application developed to enhance "
        "the market monitoring, price tracking, report generation, and predictive analytics workflows of the "
        "Lucena Fish Port Complex (PFDA). This questionnaire is structured strictly in accordance with the "
        "ISO/IEC 25010 Software Quality Standards. Please evaluate the system based on your actual interaction. "
        "Your feedback is strictly confidential under R.A. 10173 (Data Privacy Act of 2012).\n"
    )
    run_letter_body.font.name = "Times New Roman"
    run_letter_body.font.size = Pt(9)

    run_letter_body_tl = p_letter.add_run(
        "(Nagsasagawa kami ng pagsusuri sa FishLedger para sa Lucena Fish Port Complex. Ang talatanungang ito ay buong "
        "nakaayos sang-ayon sa pamantayan ng ISO/IEC 25010 Software Quality Standards. Mangyaring suriin ang sistema "
        "batay sa inyong aktwal na karanasan. Ang inyong mga sagot ay mananatiling kompidensyal alinsunod sa Data Privacy Act of 2012.)"
    )
    run_letter_body_tl.font.name = "Times New Roman"
    run_letter_body_tl.font.size = Pt(8.5)
    run_letter_body_tl.italic = True
    run_letter_body_tl.font.color.rgb = COLOR_TAGALOG

    # PART I: DEMOGRAPHIC PROFILE
    p_p1 = doc.add_paragraph()
    p_p1.paragraph_format.space_before = Pt(8)
    p_p1.paragraph_format.space_after = Pt(2)
    run_p1 = p_p1.add_run("PART I: PROFILE OF THE RESPONDENT / PROPAYL NG KALAHOK")
    run_p1.bold = True
    run_p1.font.name = "Times New Roman"
    run_p1.font.size = Pt(10)
    run_p1.font.color.rgb = COLOR_PRIMARY

    demo_table = doc.add_table(rows=3, cols=2)
    demo_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(demo_table, HEX_BORDER)

    c0 = demo_table.cell(0, 0)
    p = c0.paragraphs[0]
    p.add_run("1. Primary Role / Tungkulin sa Pantalan:").bold = True
    p.runs[0].font.size = Pt(8.5)
    for role in [
        "[   ] PFDA Port Administrator / Operations Supervisor",
        "[   ] Port Staff / Field Officer / Data Encoder",
        "[   ] Registered Retailer / Fish Vendor (Stall Operator)",
        "[   ] Consumer / Wholesaler / Commercial Buyer"
    ]:
        p_r = c0.add_paragraph()
        p_r.paragraph_format.space_after = Pt(1)
        r_txt = p_r.add_run(role)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c1 = demo_table.cell(0, 1)
    p = c1.paragraphs[0]
    p.add_run("2. Experience in Port / Karanasan sa Pantalan:").bold = True
    p.runs[0].font.size = Pt(8.5)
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
    p = c2.paragraphs[0]
    p.add_run("3. Device Used / Gadyet na Ginagamit:").bold = True
    p.runs[0].font.size = Pt(8.5)
    for d in [
        "[   ] Smartphone (Android / iOS)",
        "[   ] Tablet Device",
        "[   ] Laptop / Desktop Computer"
    ]:
        p_d = c2.add_paragraph()
        p_d.paragraph_format.space_after = Pt(1)
        r_txt = p_d.add_run(d)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c3 = demo_table.cell(1, 1)
    p = c3.paragraphs[0]
    p.add_run("4. Frequency of Market Monitoring / Dalas ng Paggamit:").bold = True
    p.runs[0].font.size = Pt(8.5)
    for f in [
        "[   ] Daily / Continuous (Araw-araw sa umaga)",
        "[   ] 2 – 4 times a week (2 – 4 beses kada linggo)",
        "[   ] Weekly review (Lingguhan)",
        "[   ] Occasionally / As needed (Paminsan-minsan)"
    ]:
        p_f = c3.add_paragraph()
        p_f.paragraph_format.space_after = Pt(1)
        r_txt = p_f.add_run(f)
        r_txt.font.name = "Times New Roman"
        r_txt.font.size = Pt(8)

    c_merge = demo_table.cell(2, 0).merge(demo_table.cell(2, 1))
    p_opt = c_merge.paragraphs[0]
    r_opt = p_opt.add_run("Optional: Name / Stall No. / Establishment: __________________________________________________")
    r_opt.font.name = "Times New Roman"
    r_opt.font.size = Pt(8)
    r_opt.italic = True

    # RATING SCALE TABLE
    p_scale = doc.add_paragraph()
    p_scale.paragraph_format.space_before = Pt(8)
    p_scale.paragraph_format.space_after = Pt(2)
    r_scale = p_scale.add_run("EVALUATION RATING SCALE & VERBAL INTERPRETATION / BATAYAN SA PAGPUPUNTOS")
    r_scale.bold = True
    r_scale.font.name = "Times New Roman"
    r_scale.font.size = Pt(10)
    r_scale.font.color.rgb = COLOR_PRIMARY

    scale_table = doc.add_table(rows=6, cols=4)
    scale_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(scale_table, HEX_BORDER)

    scale_headers = ["Scale", "Range Interval", "Verbal Interpretation / Kahulugan", "Descriptive Meaning / Paglalarawan"]
    widths = [Inches(0.6), Inches(1.2), Inches(2.3), Inches(2.4)]
    for i, title in enumerate(scale_headers):
        cell = scale_table.cell(0, i)
        cell.width = widths[i]
        set_cell_shading(cell, HEX_HEADER_BG)
        set_cell_margins(cell, 40, 40, 60, 60)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(title)
        r.bold = True
        r.font.name = "Times New Roman"
        r.font.size = Pt(8)
        r.font.color.rgb = RGBColor(255, 255, 255)

    scale_rows = [
        ("5", "4.20 – 5.00", "Strongly Agree / Lubos na Sumasang-ayon (SA)", "Exceptionally implemented; completely meets requirements.\n(Napakahusay na naisakatuparan; lubos na tumutugon sa pangangailangan.)"),
        ("4", "3.40 – 4.19", "Agree / Sumasang-ayon (A)", "Satisfactorily implemented; very few minor adjustments needed.\n(Maayos na naisakatuparan na may kaunting pagsasaayos lamang.)"),
        ("3", "2.60 – 3.39", "Neutral / Katamtaman (N)", "Moderately implemented; acceptable baseline performance.\n(Katamtamang naisakatuparan; katanggap-tanggap ang antas ng paggana.)"),
        ("2", "1.80 – 2.59", "Disagree / Hindi Sumasang-ayon (D)", "Inadequately implemented; noticeable issues / needs improvement.\n(Hindi sapat na naisakatuparan; may mga kapansin-pansing kapintasan.)"),
        ("1", "1.00 – 1.79", "Strongly Disagree / Lubos na Hindi Sumasang-ayon (SD)", "Poorly implemented or completely missing function.\n(Napakahina ng pagpapatupad o hindi gumagana.)")
    ]

    for row_idx, data in enumerate(scale_rows, start=1):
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

    def add_evaluation_table(section_title, items):
        p_sec = doc.add_paragraph()
        p_sec.paragraph_format.space_before = Pt(8)
        p_sec.paragraph_format.space_after = Pt(3)
        r_sec = p_sec.add_run(section_title)
        r_sec.bold = True
        r_sec.font.name = "Times New Roman"
        r_sec.font.size = Pt(10)
        r_sec.font.color.rgb = COLOR_PRIMARY

        t = doc.add_table(rows=1 + len(items), cols=7)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        set_table_borders(t, HEX_BORDER)

        hdr_widths = [Inches(0.48), Inches(4.12), Inches(0.38), Inches(0.38), Inches(0.38), Inches(0.38), Inches(0.38)]
        headers = ["No.", "ISO Indicator / Criterion Statement (Pahayag ng Pagsusuri)", "5\nSA", "4\nA", "3\nN", "2\nD", "1\nSD"]

        for i, title in enumerate(headers):
            cell = t.cell(0, i)
            cell.width = hdr_widths[i]
            set_cell_shading(cell, HEX_HEADER_BG)
            set_cell_margins(cell, 40, 40, 40, 40)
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
                set_cell_shading(c_sub, HEX_SUBHEADER_BG)
                set_cell_margins(c_sub, 40, 40, 60, 60)
                p = c_sub.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.LEFT
                r = p.add_run(item[0].replace("SUBHDR:", "").strip())
                r.bold = True
                r.font.name = "Times New Roman"
                r.font.size = Pt(8.5)
                r.font.color.rgb = COLOR_PRIMARY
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
                    r1.font.color.rgb = COLOR_SECONDARY
                    if tl_statement:
                        r2 = p.add_run(f"({tl_statement})")
                        r2.font.name = "Times New Roman"
                        r2.font.size = Pt(7.5)
                        r2.italic = True
                        r2.font.color.rgb = COLOR_TAGALOG
                else:
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    r = p.add_run("[   ]")
                    r.font.name = "Times New Roman"
                    r.font.size = Pt(7.5)
                    r.font.color.rgb = COLOR_MUTED

    # -------------------------------------------------------------
    # PART II: ISO/IEC 25010 SOFTWARE QUALITY EVALUATION (100% PURE ISO)
    # -------------------------------------------------------------
    doc.add_page_break()

    iso_items = [
        ("SUBHDR: 1. Functional Suitability (Katiyakan sa Gamit ng Programa)", ""),
        ("1.1",
         "Vendor & Stall Management: FishLedger reliably manages retailer stall registrations, vendor directory details, and official stall assignments.",
         "Pamamahala sa Puwesto: Maayos na naisasagawa ng FishLedger ang pagrerehistro ng mga puwesto, direktoryo ng tindero, at opisyal na pagtatalaga ng puwesto."),
        ("1.2",
         "Daily Price & Catch Monitoring: The monitoring dashboard enables fast recording, tracking, and live display of daily fish arrivals, prevailing prices, and volumes as soon as they are logged.",
         "Pagbabantay sa Presyo at Huling Isda: Nagbibigay-daan ang dashboard sa mabilisang pagtatala, pagsubaybay, at live na pagpapakita ng presyo at dami ng isda sa oras mismo ng pagpapasok ng datos."),
        ("1.3",
         "Automated Bantay Presyo Bulletins: FishLedger automatically computes average species prices and generates official, ready-to-print 'Bantay Presyo' daily PDF bulletins and market advisories.",
         "Awtomatikong Ulat ng Bantay Presyo: Awtomatikong kinakalkula ng FishLedger ang karaniwang presyo at gumagawa ng opisyal at puwedeng i-print na 'Bantay Presyo' daily PDF bulletin at mga pabatid sa merkado."),
        ("1.4",
         "AI Price Forecasting: The artificial intelligence forecasting tool provides 7-day price projections and market trend indicators to guide pricing and procurement decisions.",
         "Pagtataya ng Presyo Gamit ang AI: Ang tool na may artificial intelligence ay nagbibigay ng 7-araw na pagtantiya sa presyo ng isda at takbo ng merkado bilang gabay sa pamunuan at mamimili."),
        ("1.5",
         "Calculation Accuracy: Computed price statistics, arithmetic means, historical records, and 7-day price predictions provide accurate and dependable calculations without errors.",
         "Kawastuhan ng Kalkulasyon: Ang lahat ng nakalkulang karaniwang presyo, kabuuang timbang, tala ng kasaysayan, at 7-araw na pagtataya ay tumpak at walang mali sa pagkwenta."),
        ("1.6",
         "Alignment with Port Operations: The dashboard tools and reporting features directly fulfill the practical inspection, commercial vending, and market oversight needs of Lucena Fish Port stakeholders.",
         "Kaangkupan sa Trabaho sa Pantalan: Ang mga kagamitan sa dashboard at paggawa ng ulat ay tugmang-tugma sa aktwal na inspeksyon, pagtitinda, at pamamahala sa PFDA Lucena."),

        ("SUBHDR: 2. Performance Efficiency (Bilis at Episyensya ng Paggana)", ""),
        ("2.1",
         "Operational Speed: Searching for fish records, generating printable PDF bulletins, and displaying price charts load quickly within 1 to 2 seconds without delays.",
         "Bilis ng Pagkilos: Ang paghahanap ng talaan ng isda, paggawa ng nada-download na PDF bulletin, at paglabas ng mga tsart ng presyo ay mabilis na lumalabas sa loob ng 1 hanggang 2 segundo."),
        ("2.2",
         "Smooth Computer Operation: FishLedger operates smoothly on office computers, laptops, and smartphones without freezing, lagging, or draining excessive battery.",
         "Gaan sa Paggamit ng Gadyet: Maayos at magaan na tumatakbo ang FishLedger sa mga computer, laptop, at cellphone nang hindi nagpapabagal o mabilis mag-ubos ng baterya."),
        ("2.3",
         "Multiple User Capacity: FishLedger maintains fast and uninterrupted performance even when several port officers and market vendors access or input data at the same time.",
         "Kakayahan sa Maramihang Gumagamit: Nananatiling mabilis at hindi nagkakaroon ng aberya ang FishLedger kahit sabay-sabay na nagtatala at sumusuri ng datos ang maraming kawani at tindero."),

        ("SUBHDR: 3. Usability (Dali ng Paggamit at Pag-unawa)", ""),
        ("3.1",
         "Clarity of Functions: Users can easily recognize the purpose of each page, chart, and button in relation to their daily port tasks.",
         "Dali ng Pagkilala: Madaling maunawaan ng mga gumagamit ang layunin ng bawat pahina, tsart, at pindutan kaugnay ng kanilang pang-araw-araw na gawain sa pantalan."),
        ("3.2",
         "Ease of Learning: Port personnel and market vendors can quickly learn and operate the main features with basic orientation.",
         "Dali ng Pagkatuto: Madaling matutunan at makabisado ang mga pangunahing gamit kaya magagamit ito kahit may kaunting oryentasyon lamang."),
        ("3.3",
         "Simple Navigation: Control menus, numeric entry fields, search bars, and category filters are straightforward and effortless to operate across touchscreens and desktop computers.",
         "Dali ng Pagpapatakbo: Ang mga menu, pormularyo, search bar, at pansala ng kategorya ay magaan at madaling gamitin sa cellphone o kompyuter."),
        ("3.4",
         "Visual Design and Readability: The clean layout provides readable typography, organized tables, and distinct colors that are comfortable to view under various port lighting conditions.",
         "Kalinawan ng Disenyo: Ang disenyo ay may malilinaw na letra, maayos na talahanayan, at angkop na kulay na madaling basahin sa maliwanag o madilim na lugar."),
        ("3.5",
         "Accidental Mistake Prevention: Important actions—such as modifying official prices or deleting entries—ask for confirmation first to prevent accidental mistakes.",
         "Proteksyon sa Pagkakamali: Ang mahahalagang aksyon tulad ng pagbago ng presyo o pagbura ng tala ay humihingi muna ng kumpirmasyon upang maiwasan ang maling pagpindot."),
        ("3.6",
         "Comfort and Accessibility: Text sizes, touch areas, and color contrast accommodate diverse stakeholders with varying age groups and technical backgrounds.",
         "Pangkalahatang Kaangkupan sa Gumagamit: Ang laki ng letra, pindutan, at contrast ay angkop sa iba't ibang antas ng kaalaman sa teknolohiya at iba't ibang kondisyon sa pantalan."),

        ("SUBHDR: 4. Reliability (Katiyakan at Katatagan)", ""),
        ("4.1",
         "Continuous Availability: The online portal stays accessible and operational around the clock, especially during early-morning vessel unloading and peak market trading hours.",
         "Tuloy-tuloy na Paggana: Ang portal ay laging bukas at magagamit sa lahat ng oras, lalo na sa madaling-araw kung kailan dumarating ang mga bangka at sa pinakamaabalang oras ng bentahan."),
        ("4.2",
         "Error and Disconnection Handling: When internet connectivity drops or when incomplete information is typed, FishLedger warns the user gently without crashing or losing entered work.",
         "Katatagan sa Pagkawala ng Koneksyon: Kapag nawala ang internet o may kulang na nailagay sa form, nagbibigay ng maayos na paalala ang FishLedger nang hindi nagka-crash o nawawala ang ginawa."),
        ("4.3",
         "Offline Recovery and Data Sync: Price entries saved while offline are automatically and safely sent to the main records once an internet connection is re-established, without creating duplicates.",
         "Awtomatikong Pag-sync ng Datos: Ang mga naitalang presyo habang walang internet ay ligtas at kusang naisasalin sa opisyal na talaan sa sandaling magkaroon muli ng koneksyon, nang walang dobleng kopya."),
        ("4.4",
         "Instant Information Updates: Newly submitted fish prices and recorded catch deliveries reflect immediately across staff and buyer screens without needing to reload the webpage.",
         "Agarang Pag-update ng Datos: Ang mga bagong tala ng presyo at kargada ng isda ay agad na lumilitaw sa screen nang hindi na kailangang i-refresh ang webpage."),
        ("4.5",
         "Data Safety and Backup: Market records and generated daily bulletins are securely preserved, ensuring information is not lost in the event of unexpected computer shutoffs or power outages.",
         "Seguridad ng Nakaimbak na Datos: Ang mga talaan ng merkado at nabuong bulletin ay ligtas na nakatago at napoprotektahan upang hindi mawala sakaling magkaroon ng biglaang brownout o pagkasira ng kompyuter."),

        ("SUBHDR: 5. Security & Accountability (Seguridad at Pananagutan)", ""),
        ("5.1",
         "Account Login Protection: Authorized staff and registered vendors use password-protected user accounts that strictly keep personal records and settings safe from unauthorized personnel.",
         "Proteksyon sa Pag-login: Ang mga awtorisadong kawani at tindero ay gumagamit ng sariling account na may password na mahigpit na nagtatago ng mga gamit mula sa mga hindi awtorisadong tao."),
        ("5.2",
         "Activity Logging and Accountability: Every recorded price edit or data entry automatically logs user attribution and exact timestamps, providing clear history and accountability.",
         "Talaan ng Pananagutan: Ang bawat pagbabago sa presyo o datos ay awtomatikong nagtatala ng pangalan ng nag-edit at eksaktong oras, na nagpapakita ng malinaw na pananagutan."),
        ("5.3",
         "Role-Based Access Control: Clear permission rules ensure that each user type (Admin, Staff, Retailer, Consumer) only accesses authorized features and relevant stall controls.",
         "Kontrol sa Access: Tinitiyak ng mga patakaran na ang bawat uri ng gumagamit ay makikita lamang ang mga feature na awtorisado para sa kanilang tungkulin."),
        ("5.4",
         "Protection of Personal Information: Port stakeholders' and registered users' contact numbers and private stall details are kept strictly confidential and protected from public exposure.",
         "Proteksyon sa Sariling Impormasyon: Ang mga numero ng telepono at personal na detalye ng mga kalahok sa pantalan ay maingat na itinatago at hindi isinasapubliko."),
        ("5.5",
         "Session Control & Inactivity Protection: Staff and vendor accounts automatically log out when left unattended for an extended period, preventing unauthorized individuals from using shared devices.",
         "Awtomatikong Pag-logout: Kusang nagla-log out ang account kapag matagal na hindi ginagalaw ang kompyuter upang hindi mapakialaman ng ibang tao sa opisina o tindahan."),

        ("SUBHDR: 6. Compatibility (Pagkakatugma sa mga Gadyet at Programa)", ""),
        ("6.1",
         "Software Compatibility: FishLedger works smoothly alongside existing port office programs, web browsers, and spreadsheet tools without causing system freezes or software conflicts.",
         "Pagkakatugma sa Ibang Programa: Maayos na gumagana ang FishLedger kasabay ng iba pang mga gamit na software sa opisina at web browser nang hindi nagdudulot ng anumang aberya o banggaan."),
        ("6.2",
         "External Weather Integration: FishLedger automatically connects with live weather forecasting services to display accurate local sea temperature and wind advisories relevant to fishing vessels.",
         "Pagsasama ng Impormasyon sa Panahon: Awtomatikong kumukuha ang FishLedger ng live na ulat-panahon upang magpakita ng bilis ng hangin at temperatura na mahalaga sa kaligtasan ng mga mangingisda at bangka."),
        ("6.3",
         "Cross-Device Display: The interface formats cleanly across desktop computers, inspection laptops, and tablets without truncating data tables or distorting charts.",
         "Pag-angkop sa Iba't Ibang Screen: Ang portal ay lumalabas nang buo at maayos sa mga desktop, laptop, at tablet nang hindi napuputol ang mga talahanayan ng presyo o nagugulo ang mga tsart."),
        ("6.4",
         "Home Screen Shortcut & Responsive Layout: FishLedger can be added directly to mobile home screens for fast launching and smoothly adjusts when rotating smartphones between vertical and horizontal views.",
         "Pindutan sa Home Screen at Pag-ikot: Maaaring ikabit ang FishLedger sa home screen ng cellphone para sa mabilisang pagbukas at swabeng nag-aakma sa patayo o pahigang posisyon ng telepono.")
    ]
    add_evaluation_table("PART II: ISO/IEC 25010 SOFTWARE QUALITY EVALUATION / PAGSUSURI SA KALIDAD NG SOFTWARE", iso_items)

    p_sig = doc.add_paragraph()
    p_sig.paragraph_format.space_before = Pt(14)
    p_sig.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r_sig = p_sig.add_run("Evaluator Signature over Printed Name / Lagda: ____________________________\nDate of Evaluation / Petsa: ____________________________")
    r_sig.font.name = "Times New Roman"
    r_sig.font.size = Pt(8.5)
    r_sig.italic = True

    script_dir = os.path.dirname(os.path.abspath(__file__))
    output_path = os.path.join(script_dir, "FishLedger_System_Evaluation_Questionnaire.docx")
    doc.save(output_path)
    print(f"Document successfully created at: {output_path}")

if __name__ == "__main__":
    create_questionnaire_doc()
