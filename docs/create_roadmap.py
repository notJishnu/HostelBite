from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.5), Inches(11)
sec.top_margin = sec.bottom_margin = sec.left_margin = sec.right_margin = Inches(1)
for name in ['Normal', 'Title', 'Heading 1', 'Heading 2', 'List Bullet', 'Footer']:
    s = doc.styles[name]
    s.font.name = 'Times New Roman'
    s.font.color.rgb = RGBColor(0, 0, 0)
    s.font.size = Pt(12)
    s.paragraph_format.line_spacing = 1.1
    s.paragraph_format.space_after = Pt(6)
    for fonts in s.element.xpath('./w:rPr/w:rFonts'):
        for a in ['asciiTheme', 'hAnsiTheme', 'eastAsiaTheme', 'cstheme']:
            fonts.attrib.pop(qn('w:' + a), None)
doc.styles['Title'].font.size = Pt(19)
doc.styles['Heading 1'].font.size = Pt(15)
doc.styles['Heading 2'].font.size = Pt(12)
for name in ['Heading 1', 'Heading 2']:
    doc.styles[name].paragraph_format.keep_with_next = True
    doc.styles[name].paragraph_format.space_before = Pt(12)
for b in doc.styles['Title'].element.xpath('./w:pPr/w:pBdr/w:bottom'):
    b.set(qn('w:val'), 'nil')

def p(text): doc.add_paragraph(text)
def bullet(label, text):
    x = doc.add_paragraph(style='List Bullet')
    x.add_run(label + '. ').bold = True
    x.add_run(text)
def head(text): doc.add_heading(text, level=1)

doc.add_paragraph('HostelBite development roadmap', 'Title')
p('Phases 2, 3 and 4\nWorking plan agreed on 4 December 2026')
p('Build trust and repeat use first, refine the premium experience next, then expand across KIIT. Keep the marketplace fast, warm and highly legible, with an obvious next action on every screen.')
head('Delivery sequence')
bullet('Phase 2 — Build trust and retention', 'Seller profiles, favorites and following, stronger reviews and moderation, evidence-based reliability badges, repeat orders and better order chat.')
bullet('Phase 3 — Premium experience', 'A consistent visual system, stronger photography, polished components, purposeful motion, simpler onboarding and useful recommendations.')
bullet('Phase 4 — Scale KIIT-wide', 'More hostels, announcements, analytics, campus moderation, load testing, support and an optional revenue model.')
head('Rules carried into every phase')
p('Sell sealed, commercially packaged food within the same hostel. Sellers control shop availability manually. Requests last 15 minutes; acceptance reserves stock and starts a fixed 30-minute pickup window. Students pay the seller directly. Existing orders preserve the agreed price and pickup details.')
p('Protect participant-only conversations and contact privacy. Enforce administrative powers and marketplace rules on the server. Preserve data when upgrading the Android app. Keep infrastructure spending at zero unless the team explicitly approves a change.')
head('Release plan')
p('Complete Phase 2 before submitting the next Expo APK build and installing it on the phone. The current phone version remains 0.3.0 until that combined release. Browser checks and automated tests can run during development; they do not replace final physical-device acceptance.')

doc.add_page_break()
doc.add_heading('Phase 2 — Build trust and retention', 1)
p('Help students decide whom to buy from, return to sellers they like and resolve problems with a visible outcome. Expand existing follows, reviews, reports and order chat rather than creating competing flows.')
head('Feature scope')
bullet('Seller profiles', 'Show current hostel and pickup room, shop availability, payment options, available food, review summary and completed-pickup evidence. Keep phone sharing opt-in.')
bullet('Favorites and following', 'Save food separately from following sellers. Provide a saved-items destination and a followed-sellers list. Following continues to control new-listing alerts through notification preferences.')
bullet('Review improvements', 'Use completed purchases only. Show rating distribution, review counts, sorting, written feedback and seller replies. Support buyer edits and reporting abusive feedback without allowing sellers to remove criticism.')
bullet('Reports and moderation', 'Capture a reason/category, show reporter status, let admins triage and record a decision, and retain an audit trail. Keep internal notes private. Support listing and review targets with appropriate authorization.')
bullet('Reliability badges', 'Calculate badges from recorded activity, disclose the threshold and sample size, and avoid paid or self-assigned trust claims. Badges indicate marketplace history, not food safety certification.')
bullet('Repeat orders', 'Copy available items into the bag for review at current prices. Explain unavailable items and changed quantities. Never silently submit an order or overwrite a different seller’s bag.')
bullet('Better chat', 'Add pickup quick replies, unread indicators and explicit read status. Preserve failed text and participant-only access. Distinguish server acceptance from the other student reading a message.')
head('Acceptance before release')
p('Verify seller/hostel boundaries, saved-item ownership, one review per completed purchase, reply ownership, moderation permissions and audit history. Exercise a repeat order with changed price, stock and availability. Test chat unread/read behavior with two accounts and account switching. Run TypeScript, domain and database checks, then inspect the mobile interface.')
p('Build and install the combined Phase 1 and Phase 2 APK after this work is complete. Physical-device purchase, chat, notifications and recovery checks remain release gates.')

doc.add_page_break()
doc.add_heading('Phase 3 — Premium experience', 1)
p('Make quality visible through consistency, photography, spacing, trust signals and thoughtful feedback. Preserve the warm cream, burnt orange and cocoa identity while making everyday tasks easier to scan.')
head('Feature scope')
bullet('Consistent design system', 'Document semantic colors, spacing, type sizes, elevation, radii and interaction states. Reuse components across discovery, orders, selling, profiles and administration, including dark mode.')
bullet('Typography and color', 'Refine hierarchy, line lengths, contrast and emphasis. Respect Android text scaling and avoid color-only status communication.')
bullet('Photography guidelines', 'Give sellers clear examples for framing, lighting, backgrounds and sealed packaging. Preserve readable labels and dates; compress uploads without making product information unusable.')
bullet('Cards and bottom sheets', 'Improve price, availability, room and trust hierarchy. Use sheets for short contextual tasks with keyboard handling, accessible dismissal and a clear primary action.')
bullet('Motion and micro-interactions', 'Use short feedback for selection, bag changes, saving and transitions. Respect reduced motion and avoid animations that delay ordering.')
bullet('Onboarding', 'Explain the same-hostel model, room choice, payment at pickup and notification permissions at the moment they become useful. Provide recovery for denied permissions and incomplete profiles.')
bullet('Personalized recommendations', 'Begin with explainable signals such as follows, saved food and prior purchases. Respect availability, hostel boundaries and privacy; provide useful empty states for new users.')
head('Acceptance before release')
p('Inspect the full request-to-pickup journey on small and large phones, in light and dark themes and with large fonts. Verify TalkBack names, focus order, touch targets, contrast, keyboard behavior and reduced-motion behavior. Check loading, empty, error, sold-out and closed-shop states, not just populated screens.')
p('Measure whether the refinements reduce confusion and unnecessary steps. Recommendations must never suggest unavailable food or reveal another hostel’s restricted data.')

doc.add_page_break()
doc.add_heading('Phase 4 — Scale KIIT-wide', 1)
p('Expand hostel by hostel after validating operational capacity. Growth should preserve the dependable pickup experience and give the team practical tools to support students.')
head('Feature scope')
bullet('More hostels', 'Extend the admin-managed directory with verified names and staged onboarding. Retain same-hostel discovery and purchase authorization.')
bullet('Hostel announcements', 'Provide scoped, attributable announcements with expiry, notification preferences and moderation. Prevent accidental campus-wide sends.')
bullet('Admin analytics', 'Track requests, acceptance, pickups, expiry, repeat purchases, reports and support demand. Use aggregate metrics and explain their definitions.')
bullet('Campus-wide moderation', 'Add queues, filters, assignment, escalation and consistent decision records. Separate student visibility from private team notes and restrict access on the server.')
bullet('Peak-time load testing', 'Test authenticated discovery, stock contention, ordering, chat, notifications and scheduled work at expected meal-time peaks. Set capacity targets from measured pilot traffic before expanding.')
bullet('Support workflows', 'Offer contextual help, issue tracking, status updates and escalation paths. Document backup/restore, incident response and account-deletion handling.')
bullet('Optional revenue model', 'Evaluate seller subscriptions, clearly labeled promoted listings or a small platform fee only after product fit. Pricing, payment handling and any infrastructure spend require a separate explicit decision.')
head('Acceptance before expansion')
p('Validate hostel isolation, admin access, announcement targeting and moderation auditability. Demonstrate that simultaneous buyers cannot oversell stock and that the system recovers from delayed workers and push failures. Complete a restore drill and establish support ownership before adding a large cohort.')
head('Scope and decisions')
p('No fixed delivery dates or paid services are approved by this roadmap. Reliability thresholds and recommendation rules should remain transparent and adjustable from observed pilot behavior. Public store release, revenue collection and infrastructure upgrades are separate decisions.')

footer = sec.footer.paragraphs[0]
footer.add_run('HostelBite development roadmap')
tab = OxmlElement('w:ptab')
for k,v in [('alignment','right'),('relativeTo','margin'),('leader','none')]: tab.set(qn('w:'+k),v)
footer.add_run()._r.append(tab)
field = OxmlElement('w:fldSimple'); field.set(qn('w:instr'),'PAGE'); footer._p.append(field)
doc.core_properties.title = 'HostelBite development roadmap: Phases 2–4'
doc.core_properties.author = 'HostelBite'
doc.save(Path(__file__).parent / 'HostelBite-Phases-2-3-4.docx')
