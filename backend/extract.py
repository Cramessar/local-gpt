"""Bounded extraction with actual page provenance; never executes document content."""

from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

MAX_BYTES = 10 * 1024 * 1024
MAX_CHARS = 1_500_000


def extract(filename, data):
    if not data:
        raise ValueError("The file is empty.")
    if len(data) > MAX_BYTES:
        raise ValueError("Files must be 10 MB or smaller.")
    suffix = Path(filename).suffix.lower()
    sections = []
    if suffix in {".txt", ".md", ".csv", ".json", ".log"}:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("Save this text file as UTF-8 before uploading.") from exc
        sections = [{"text": text}]
    elif suffix == ".pdf":
        from pypdf import PdfReader

        try:
            reader = PdfReader(BytesIO(data))
            if reader.is_encrypted:
                raise ValueError("Unlock the PDF before uploading.")
            if len(reader.pages) > 200:
                raise ValueError("PDFs must contain 200 pages or fewer.")
            for i, page in enumerate(reader.pages):
                content = page.get_contents()
                if content and len(content.get_data()) > 5_000_000:
                    raise ValueError("A PDF page is too complex to extract safely.")
                sections.append({"text": page.extract_text() or "", "page": i + 1})
                if sum(len(s["text"]) for s in sections) > MAX_CHARS:
                    raise ValueError("Extracted text exceeds the document limit.")
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(
                "This PDF could not be read. Export a text-based PDF and try again."
            ) from exc
    elif suffix == ".docx":
        from docx import Document

        try:
            with ZipFile(BytesIO(data)) as archive:
                if sum(f.file_size for f in archive.infolist()) > 30 * 1024 * 1024:
                    raise ValueError(
                        "The expanded document exceeds the extraction limit."
                    )
            doc = Document(BytesIO(data))
            text = "\n".join(p.text for p in doc.paragraphs)
            for table in doc.tables:
                text += "\n" + "\n".join(
                    " | ".join(c.text for c in row.cells) for row in table.rows
                )
            sections = [{"text": text}]
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError("This DOCX could not be read.") from exc
    else:
        raise ValueError(
            "Supported files: PDF, DOCX, TXT, Markdown, CSV, JSON and LOG."
        )
    if sum(len(s["text"]) for s in sections) > MAX_CHARS:
        raise ValueError(
            "Extracted text exceeds 1.5 million characters. Split the document."
        )
    if not any(s["text"].strip() for s in sections):
        raise ValueError(
            "No readable text was found. Scanned documents need OCR before upload."
        )
    return sections
