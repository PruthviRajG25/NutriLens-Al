import io
import re
import pytesseract
from PIL import Image, ImageEnhance, ImageOps
from app.core.config import resolve_tesseract_path
from app.schemas.models import BarcodeDigitsResponse


def _extract_valid_ean_candidates(raw_text: str) -> list[str]:
    """Extract 8-14 digit barcode serial numbers, including space-separated groups like '8 901491 101837'."""
    candidates: list[str] = []
    seen: set[str] = set()

    # First check lines with spaces/dashes removed (EAN-13 is often printed as "8 901491 101837")
    for line in raw_text.splitlines():
        compact = re.sub(r"[\s\-]+", "", line)
        for m in re.findall(r"\d{8,14}", compact):
            if m not in seen:
                seen.add(m)
                candidates.append(m)

    for m in re.findall(r"\d{8,14}", raw_text):
        if m not in seen:
            seen.add(m)
            candidates.append(m)

    # Prefer standard EAN-13 (13 digits), UPC-A (12), EAN-8 (8), GTIN-14 (14)
    priority = {13: 0, 12: 1, 8: 2, 14: 3}
    candidates.sort(key=lambda code: priority.get(len(code), 4))
    return candidates


def extract_barcode_digits_from_image(raw_bytes: bytes) -> BarcodeDigitsResponse:
    tess_path = resolve_tesseract_path()
    if not tess_path:
        return BarcodeDigitsResponse(
            barcode=None,
            candidates=[],
            warnings=["Tesseract OCR is not available on this host."],
        )

    pytesseract.pytesseract.tesseract_cmd = tess_path
    try:
        base_img = Image.open(io.BytesIO(raw_bytes))
        base_img = ImageOps.exif_transpose(base_img).convert("L")
    except Exception:
        return BarcodeDigitsResponse(
            barcode=None,
            candidates=[],
            warnings=["Could not decode uploaded image."],
        )

    # Build center crop (helps on curved bottles/cans where edges distort) + full frame
    w, h = base_img.size
    center_crop = base_img.crop((int(w * 0.15), int(h * 0.2), int(w * 0.85), int(h * 0.8)))

    variants: list[Image.Image] = []
    for source in (center_crop, base_img):
        enhanced = ImageEnhance.Contrast(source).enhance(2.0)
        for angle in (0, 90, 270):
            rotated = enhanced.rotate(angle, expand=True) if angle else enhanced
            variants.append(rotated)

    config = "--psm 6 -c tessedit_char_whitelist=0123456789 "
    all_candidates: list[str] = []
    seen: set[str] = set()

    for img_var in variants:
        try:
            text = pytesseract.image_to_string(img_var, config=config)
        except Exception:
            continue
        for c in _extract_valid_ean_candidates(text):
            if c not in seen:
                seen.add(c)
                all_candidates.append(c)
        # Return immediately on first strong EAN-13 / UPC-A match for speed
        if any(len(c) in (12, 13) for c in all_candidates):
            break

    priority = {13: 0, 12: 1, 8: 2, 14: 3}
    all_candidates.sort(key=lambda code: priority.get(len(code), 4))
    best = all_candidates[0] if all_candidates else None
    warnings = (
        []
        if best
        else ["No 8–14 digit barcode serial number could be read from the image."]
    )
    return BarcodeDigitsResponse(
        barcode=best,
        candidates=all_candidates[:5],
        method="tesseract",
        warnings=warnings,
    )
