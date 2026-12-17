import base64
import io
import json
import re
import httpx
from PIL import Image
import pytesseract
from pypdf import PdfReader
from app.core.config import get_settings, resolve_tesseract_path
from app.schemas.models import (
    ExtractedLabMarker,
    LabReportExtractionResponse,
)
from app.utils.image_utils import preprocess_image_for_ocr

try:
    import fitz  # type: ignore
except (ImportError, OSError):
    fitz = None

KNOWN_MARKERS = [
    "Hemoglobin",
    "HbA1c",
    "Fasting Blood Glucose",
    "Blood Glucose",
    "Total Cholesterol",
    "LDL Cholesterol",
    "HDL Cholesterol",
    "Triglycerides",
    "Vitamin D",
    "Vitamin B12",
    "TSH",
    "Creatinine",
    "Serum Ferritin",
]

LINE_PATTERN = re.compile(
    r"^(?P<name>[A-Za-z0-9\s\(\)\-\/\.]+?)[\s:]+?"
    r"(?P<value>\d+(?:\.\d+)?)\s*"
    r"(?P<unit>g/dL|mg/dL|mg/L|ng/mL|pg/mL|ug/dL|mcg/dL|%|IU/L|mIU/L|mmol/L|mEq/L|U/L|fL|pg|K/uL|M/uL|10\^[36]/uL|cells/cumm)?\s*"
    r"(?:High|Low|Normal|H|L)?\s*"
    r"(?P<ref>(?:\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?)|(?:<\s*\d+(?:\.\d+)?)|(?:>\s*\d+(?:\.\d+)?))?$",
    flags=re.IGNORECASE,
)


def parse_lab_report_text(
    raw_text: str, method: str
) -> LabReportExtractionResponse:
    warnings: list[str] = []
    markers: list[ExtractedLabMarker] = []

    date_match = re.search(
        r"(?:date|reported\s*on|collected)[:\s]*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})",
        raw_text,
        flags=re.IGNORECASE,
    )
    report_date = date_match.group(1) if date_match else None

    seen_names: set[str] = set()
    for raw_line in raw_text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if not line or len(line) > 140:
            continue

        matched = LINE_PATTERN.match(line)
        if matched:
            name = matched.group("name").strip(" :-")
            if len(name) < 2 or name.lower() in seen_names:
                continue
            seen_names.add(name.lower())
            ref = matched.group("ref")
            unit = matched.group("unit")
            markers.append(
                ExtractedLabMarker(
                    markerName=name,
                    value=matched.group("value"),
                    unit=unit,
                    referenceRange=ref,
                    uncertain=(unit is None or ref is None),
                )
            )
            continue

        for known in KNOWN_MARKERS:
            if known.lower() in line.lower() and known.lower() not in seen_names:
                num_match = re.search(r"(\d+(?:\.\d+)?)", line)
                if num_match:
                    seen_names.add(known.lower())
                    markers.append(
                        ExtractedLabMarker(
                            markerName=known,
                            value=num_match.group(1),
                            unit=None,
                            referenceRange=None,
                            uncertain=True,
                        )
                    )

    if not markers:
        warnings.append(
            "No structured laboratory markers could be reliably parsed. Please review the source document and confirm values manually."
        )

    extraction_method = "pymupdf" if method == "pymupdf" else "tesseract"
    return LabReportExtractionResponse(
        reportDate=report_date,
        extractionMethod=extraction_method,
        markers=markers[:50],
        warnings=warnings,
    )


def _extract_pdf_text(raw_bytes: bytes) -> tuple[str, list[Image.Image]]:
    if fitz is not None:
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
        pages_text = [page.get_text("text") for page in doc]
        combined = "\n".join(pages_text).strip()
        if len(combined) >= 25:
            return combined, []
        rendered: list[Image.Image] = []
        for page in doc[:3]:
            pix = page.get_pixmap(dpi=150)
            rendered.append(
                Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            )
        return combined, rendered

    reader = PdfReader(io.BytesIO(raw_bytes))
    pages_text = [page.extract_text() or "" for page in reader.pages]
    return "\n".join(pages_text).strip(), []


def _extract_report_and_text(
    raw_bytes: bytes, filename: str, content_type: str
) -> tuple[LabReportExtractionResponse, str]:
    is_pdf = content_type == "application/pdf" or filename.lower().endswith(".pdf")

    if is_pdf:
        combined, rendered_pages = _extract_pdf_text(raw_bytes)
        if len(combined) >= 25:
            return parse_lab_report_text(combined, method="pymupdf"), combined

        tesseract_path = resolve_tesseract_path()
        if not tesseract_path or not rendered_pages:
            return (
                LabReportExtractionResponse(
                    reportDate=None,
                    extractionMethod="tesseract",
                    markers=[],
                    warnings=[
                        "This PDF has no selectable text or requires Tesseract OCR for scanned pages."
                    ],
                ),
                combined,
            )
        pytesseract.pytesseract.tesseract_cmd = tesseract_path
        ocr_chunks = [
            pytesseract.image_to_string(img, config="--psm 6")
            for img in rendered_pages
        ]
        ocr_text = "\n".join(ocr_chunks).strip()
        return parse_lab_report_text(ocr_text, method="tesseract"), ocr_text

    tesseract_path = resolve_tesseract_path()
    if not tesseract_path:
        return (
            LabReportExtractionResponse(
                reportDate=None,
                extractionMethod="tesseract",
                markers=[],
                warnings=[
                    "Tesseract OCR executable is not installed on this machine. Install Tesseract OCR to scan image reports."
                ],
            ),
            "",
        )

    pytesseract.pytesseract.tesseract_cmd = tesseract_path
    processed = preprocess_image_for_ocr(raw_bytes)
    text = pytesseract.image_to_string(processed, config="--psm 6").strip()
    return parse_lab_report_text(text, method="tesseract"), text


def extract_lab_report(
    raw_bytes: bytes, filename: str, content_type: str
) -> LabReportExtractionResponse:
    parsed, _ = _extract_report_and_text(raw_bytes, filename, content_type)
    return parsed


def _parse_llm_json(raw_content: str) -> dict | None:
    cleaned = raw_content.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.I).strip()
    try:
        data = json.loads(cleaned)
        return data if isinstance(data, dict) else None
    except Exception:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if not match:
            return None
        try:
            data = json.loads(match.group(0))
            return data if isinstance(data, dict) else None
        except Exception:
            return None


async def extract_lab_report_with_llm(
    raw_bytes: bytes, filename: str, content_type: str
) -> LabReportExtractionResponse:
    parsed, raw_text = _extract_report_and_text(raw_bytes, filename, content_type)
    settings = get_settings()
    if not settings.llm_api_key:
        return parsed

    is_image = content_type.startswith("image/")
    if not is_image and len(raw_text) < 25:
        return parsed

    prompt = (
        "Extract laboratory test markers from this lab report into strict JSON with this schema: "
        '{"reportDate": "YYYY-MM-DD or null", "markers": [{"markerName": "string", "value": "string or null", '
        '"unit": "string or null", "referenceRange": "string or null", "uncertain": false}]}. '
        "Return ONLY valid JSON. Do not invent values."
    )

    user_content: list[dict] | str
    if is_image and len(raw_text) < 80:
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        mime = content_type or "image/png"
        user_content = [
            {"type": "text", "text": f"{prompt}\n\nOCR text (if any):\n{raw_text[:2000]}"},
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
        ]
    else:
        user_content = f"{prompt}\n\nReport text:\n{raw_text[:8000]}"

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{settings.llm_base_url.rstrip('/')}/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.llm_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.llm_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a precise medical document parser. Output valid JSON only.",
                        },
                        {"role": "user", "content": user_content},
                    ],
                    "temperature": 0.1,
                    "max_tokens": 1200,
                },
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
            llm_data = _parse_llm_json(content)
            if not llm_data:
                return parsed

            raw_markers = llm_data.get("markers") or []
            llm_markers: list[ExtractedLabMarker] = []
            for item in raw_markers[:50]:
                if not isinstance(item, dict):
                    continue
                name = str(item.get("markerName") or "").strip()
                if not name:
                    continue
                val = item.get("value")
                unit = item.get("unit")
                ref = item.get("referenceRange")
                llm_markers.append(
                    ExtractedLabMarker(
                        markerName=name[:120],
                        value=str(val).strip()[:60] if val is not None else None,
                        unit=str(unit).strip()[:40] if unit is not None else None,
                        referenceRange=str(ref).strip()[:80] if ref is not None else None,
                        uncertain=bool(item.get("uncertain", False)),
                    )
                )

            if llm_markers:
                return LabReportExtractionResponse(
                    reportDate=(
                        str(llm_data.get("reportDate")).strip()
                        if llm_data.get("reportDate")
                        else parsed.reportDate
                    ),
                    extractionMethod=parsed.extractionMethod,
                    markers=llm_markers,
                    warnings=[],
                )
    except Exception:
        return parsed

    return parsed
