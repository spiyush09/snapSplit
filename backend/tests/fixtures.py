"""Hand-written OCR line fixtures: realistic Indian bills as EasyOCR would read them, with the true answer.

Each fixture is a dict with:
  lines       the OCR text lines, top to bottom
  restaurant  expected restaurant name (or None)
  items       expected (name, qty, price in paise)
  charges     expected (type, amount in paise)
  subtotal    expected subtotal in paise (or None)
  grand_total expected grand total in paise (or None)

All the bill maths below is correct to the paisa.
"""

from __future__ import annotations

from typing import Any

Fixture = dict[str, Any]

# CGST + SGST, "2 x 180" quantities, ₹ / Rs prefixes, noise lines (GSTIN, phone, date, time, bill/table no).
CAFE_CGST_SGST: Fixture = {
    "lines": [
        "Cafe Mocha",
        "22, Hill Road, Bandra West",
        "Mumbai 400050",
        "Ph: 022 2655 4821",
        "GSTIN: 27AAFCC4417M1ZP",
        "Bill No: CM-4417 Table No: 7",
        "Date: 07/12/2026 Time: 21:42",
        "Item Amount",
        "Cold Coffee",
        "2 x 180.00 360.00",
        "Veg Club Sandwich ₹220.00",
        "Paneer Tikka Rs.320.00",
        "Sub Total 900.00",
        "CGST 2.5% 22.50",
        "SGST 2.5% 22.50",
        "Grand Total ₹945.00",
        "Thank You! Visit Again",
    ],
    "restaurant": "Cafe Mocha",
    "items": [("Cold Coffee", 2, 36000), ("Veg Club Sandwich", 1, 22000), ("Paneer Tikka", 1, 32000)],
    "charges": [("tax", 2250), ("tax", 2250)],
    "subtotal": 90000,
    "grand_total": 94500,
}

# Qty / Rate / Amount columns, service charge, and a name wrapped onto the line above its numbers.
SERVICE_COLUMNS_WRAPPED: Fixture = {
    "lines": [
        "Punjab Grill House",
        "M-14, Connaught Place",
        "New Delhi 110001",
        "FSSAI Lic No: 13319002000611",
        "Item Qty Rate Amount",
        "Butter Chicken 1 420.00 420.00",
        "Butter Naan 4 60.00 240.00",
        "Tandoori Mushroom Platter",
        "with Mint Chutney 1 480.00 480.00",
        "Sweet Lassi 2 120.00 240.00",
        "Sub Total 1,380.00",
        "Service Charge 10% 138.00",
        "CGST 2.5% 37.95",
        "SGST 2.5% 37.95",
        "Grand Total 1,593.90",
    ],
    "restaurant": "Punjab Grill House",
    "items": [
        ("Butter Chicken", 1, 42000),
        ("Butter Naan", 4, 24000),
        ("Tandoori Mushroom Platter with Mint Chutney", 1, 48000),
        ("Sweet Lassi", 2, 24000),
    ],
    "charges": [("service", 13800), ("tax", 3795), ("tax", 3795)],
    "subtotal": 138000,
    "grand_total": 159390,
}

# Discount (stored negative) and a negative round-off, ending in "Net Amount".
DISCOUNT_NEGATIVE_ROUNDOFF: Fixture = {
    "lines": [
        "Dosa Corner",
        "80 Feet Road, Koramangala",
        "Bengaluru 560034",
        "Item Qty Rate Amount",
        "Masala Dosa 2 110.00 220.00",
        "Idli Vada 1 90.00 90.00",
        "Filter Coffee 3 45.00 135.00",
        "Rava Kesari 1 75.00 75.00",
        "Sub Total 520.00",
        "Discount 10% 52.00",
        "CGST 11.70",
        "SGST 11.70",
        "Round Off -0.40",
        "Net Amount 491.00",
    ],
    "restaurant": "Dosa Corner",
    "items": [("Masala Dosa", 2, 22000), ("Idli Vada", 1, 9000), ("Filter Coffee", 3, 13500), ("Rava Kesari", 1, 7500)],
    "charges": [("discount", -5200), ("tax", 1170), ("tax", 1170), ("roundoff", -40)],
    "subtotal": 52000,
    "grand_total": 49100,
}

# Positive round-off and "2 @ 45" quantities.
POSITIVE_ROUNDOFF: Fixture = {
    "lines": [
        "Udupi Upahar",
        "Item Amount",
        "Veg Thali 180.00",
        "Sweet Lassi 2 @ 45.00 90.00",
        "Sub Total 270.00",
        "CGST 2.5% 6.75",
        "SGST 2.5% 6.75",
        "Round Off 0.50",
        "Grand Total 284.00",
    ],
    "restaurant": "Udupi Upahar",
    "items": [("Veg Thali", 1, 18000), ("Sweet Lassi", 2, 9000)],
    "charges": [("tax", 675), ("tax", 675), ("roundoff", 50)],
    "subtotal": 27000,
    "grand_total": 28400,
}

# OCR digit mistakes inside prices: "1O0.00", "2S0", "6O.00", "Rs.4l0.00".
OCR_DIGIT_MISTAKES: Fixture = {
    "lines": [
        "Biryani Blues",
        "Item Amount",
        "Chicken 65 1O0.00",
        "Veg Biryani 2S0",
        "Boondi Raita 6O.00",
        "Sub Total Rs.4l0.00",
        "GST 5% 20.50",
        "Grand Total 430.50",
    ],
    "restaurant": "Biryani Blues",
    "items": [("Chicken 65", 1, 10000), ("Veg Biryani", 1, 25000), ("Boondi Raita", 1, 6000)],
    "charges": [("tax", 2050)],
    "subtotal": 41000,
    "grand_total": 43050,
}

# No subtotal line, no taxes: a plain "Total" is the grand total.
NO_SUBTOTAL: Fixture = {
    "lines": [
        "Chai Point",
        "Masala Chai 2 x 20.00 40.00",
        "Samosa 30.00",
        "Total 70.00",
    ],
    "restaurant": "Chai Point",
    "items": [("Masala Chai", 2, 4000), ("Samosa", 1, 3000)],
    "charges": [],
    "subtotal": None,
    "grand_total": 7000,
}

# Every kind of noise line: none of it may become an item.
NOISE_HEAVY: Fixture = {
    "lines": [
        "Hotel Saravana Bhavan",
        "12, Usman Road, T Nagar",
        "Chennai 600017",
        "GSTIN: 33AAACH1234F1Z9",
        "FSSAI: 12418002000417",
        "Mob: 9840012345",
        "www.saravanabhavan.in",
        "PAN No: AAACH1234F",
        "Bill No: 7781 KOT No: 44",
        "Table No: 9 Waiter: Murugan",
        "Date: 07-12-26 Time: 13:05",
        "Cashier: Priya",
        "Item Qty Rate Amount",
        "Mini Meals 1 150.00 150.00",
        "Filter Coffee 2 30.00 60.00",
        "Sub Total 210.00",
        "CGST 2.5% 5.25",
        "SGST 2.5% 5.25",
        "Round Off -0.50",
        "Grand Total 220.00",
        "Cash 500.00",
        "Change 280.00",
        "Thank you, visit again",
    ],
    "restaurant": "Hotel Saravana Bhavan",
    "items": [("Mini Meals", 1, 15000), ("Filter Coffee", 2, 6000)],
    "charges": [("tax", 525), ("tax", 525), ("roundoff", -50)],
    "subtotal": 21000,
    "grand_total": 22000,
}

# Service charge where OCR lost the round-off's minus sign: the grand total proves it was negative.
ROUNDOFF_SIGN_LOST: Fixture = {
    "lines": [
        "Spice Route Kitchen",
        "Plot 7, Sector 29 Market",
        "Item Qty Rate Amount",
        "Paneer Tikka 1 320.00 320.00",
        "Dal Makhani 1 280.00 280.00",
        "Butter Naan 4 60.00 240.00",
        "Sub Total 840.00",
        "Service Charge 10% 84.00",
        "CGST 2.5% 23.10",
        "SGST 2.5% 23.10",
        "Round Off 0.20",
        "Grand Total 970.00",
    ],
    "restaurant": "Spice Route Kitchen",
    "items": [("Paneer Tikka", 1, 32000), ("Dal Makhani", 1, 28000), ("Butter Naan", 4, 24000)],
    "charges": [("service", 8400), ("tax", 2310), ("tax", 2310), ("roundoff", -20)],
    "subtotal": 84000,
    "grand_total": 97000,
}

ALL_BILLS: dict[str, Fixture] = {
    "cafe_cgst_sgst": CAFE_CGST_SGST,
    "service_columns_wrapped": SERVICE_COLUMNS_WRAPPED,
    "discount_negative_roundoff": DISCOUNT_NEGATIVE_ROUNDOFF,
    "positive_roundoff": POSITIVE_ROUNDOFF,
    "ocr_digit_mistakes": OCR_DIGIT_MISTAKES,
    "no_subtotal": NO_SUBTOTAL,
    "noise_heavy": NOISE_HEAVY,
    "roundoff_sign_lost": ROUNDOFF_SIGN_LOST,
}
