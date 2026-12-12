"""Account statements rendered as CSV or as a minimal, dependency-free PDF."""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from datetime import datetime
from decimal import Decimal

from app.models import BankAccount, Transaction, TransactionStatus

PAGE_WIDTH = 595
PAGE_HEIGHT = 842
LINES_PER_PAGE = 44


def _format_amount(value: Decimal | None) -> str:
    if value is None:
        return ""
    return f"{value:,.2f}"


def _signed_amount(transaction: Transaction, account_id) -> str:  # type: ignore[no-untyped-def]
    if transaction.to_account_id == account_id and transaction.from_account_id != account_id:
        return f"+{_format_amount(transaction.amount)}"
    if transaction.from_account_id == account_id:
        return f"-{_format_amount(transaction.amount)}"
    return _format_amount(transaction.amount)


def _effect(account_id, transaction: Transaction) -> Decimal:  # type: ignore[no-untyped-def]
    """Signed balance change for this account, or zero for pending entries."""

    if transaction.from_account_id == account_id:
        return -transaction.amount
    if transaction.to_account_id == account_id:
        return transaction.amount
    return Decimal("0.0000")


def statement_balances(
    account: BankAccount, transactions: Iterable[Transaction]
) -> tuple[Decimal, dict[str, Decimal]]:
    """Derive the opening balance and each row's closing balance.

    The ledger stores the current balance only. Walking the entries backwards
    from the closing balance gives accurate per-row balances without storing a
    second, drifting copy of the same information.
    """

    entries = list(transactions)
    running = account.balance
    balances: dict[str, Decimal] = {}
    for transaction in reversed(entries):
        balances[str(transaction.id)] = running
        if transaction.status == TransactionStatus.COMPLETED:
            running = running - _effect(account.id, transaction)
    return running, balances


def build_statement_rows(
    account: BankAccount,
    transactions: Iterable[Transaction],
    balances: dict[str, Decimal] | None = None,
) -> list[list[str]]:
    entries = list(transactions)
    per_row = balances or statement_balances(account, entries)[1]
    rows: list[list[str]] = [
        ["Date", "Reference", "Type", "Status", "Description", "Amount", "Balance after"]
    ]
    for transaction in entries:
        balance = per_row.get(str(transaction.id))
        rows.append(
            [
                transaction.created_at.strftime("%Y-%m-%d %H:%M"),
                transaction.reference_id,
                transaction.type.value,
                transaction.status.value,
                (transaction.description or "").replace("\n", " "),
                _signed_amount(transaction, account.id),
                _format_amount(balance),
            ]
        )
    return rows


def build_statement_text(
    account: BankAccount,
    period_label: str,
    closing_balance: Decimal,
    opening_balance: Decimal | None = None,
) -> list[str]:
    lines = [
        f"Account statement  {account.account_number}",
        f"Period: {period_label}",
        f"Account type: {account.account_type.value.title()}   Status: {account.status.value}",
    ]
    if opening_balance is not None:
        lines.append(f"Opening balance: {account.currency} {_format_amount(opening_balance)}")
    lines.append(f"Closing balance: {account.currency} {_format_amount(closing_balance)}")
    lines.append("")
    return lines


def render_csv(rows: list[list[str]]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerows(rows)
    return buffer.getvalue().encode("utf-8")


def _escape_pdf_text(value: str) -> str:
    # PDF string literals: escape backslash and parentheses. Non-Latin-1
    # characters are replaced so the built-in Helvetica font can render them.
    cleaned = value.encode("latin-1", "replace").decode("latin-1")
    return cleaned.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def render_pdf(header: list[str], rows: list[list[str]], columns: int) -> bytes:
    """Render a simple table PDF without third-party dependencies."""

    line_height = 13
    column_width = (PAGE_WIDTH - 80) / max(columns, 1)
    body: list[str] = []
    for row in rows:
        cells = []
        for cell in row[:columns]:
            width = int(column_width / 5.2)
            cells.append(_escape_pdf_text(str(cell)[: max(width, 8)]))
        body.append("  ".join(cells))

    all_lines = header + body
    pages = [
        all_lines[index : index + LINES_PER_PAGE]
        for index in range(0, len(all_lines), LINES_PER_PAGE)
    ] or [[]]

    objects: list[bytes] = []
    page_object_numbers = [4 + 2 * index for index in range(len(pages))]
    kids = " ".join(f"{number} 0 R" for number in page_object_numbers)

    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(
        f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode("latin-1")
    )
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    for index, page_lines in enumerate(pages):
        content_number = page_object_numbers[index] + 1
        objects.append(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_WIDTH} {PAGE_HEIGHT}] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_number} 0 R >>"
            ).encode("latin-1")
        )
        parts = ["BT", "/F1 9 Tf", f"{line_height} TL", "36 800 Td"]
        for line in page_lines:
            parts.append(f"({_escape_pdf_text(line)}) Tj T*")
        parts.append("ET")
        stream = "\n".join(parts).encode("latin-1")
        objects.append(
            b"<< /Length " + str(len(stream)).encode("latin-1") + b" >>\nstream\n"
            + stream
            + b"\nendstream"
        )

    buffer = io.BytesIO()
    buffer.write(b"%PDF-1.4\n")
    offsets: list[int] = []
    for number, body_bytes in enumerate(objects, start=1):
        offsets.append(buffer.tell())
        buffer.write(f"{number} 0 obj\n".encode("latin-1"))
        buffer.write(body_bytes)
        buffer.write(b"\nendobj\n")

    xref_offset = buffer.tell()
    buffer.write(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    buffer.write(b"0000000000 65535 f \n")
    for offset in offsets:
        buffer.write(f"{offset:010d} 00000 n \n".encode("latin-1"))
    buffer.write(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("latin-1")
    )
    return buffer.getvalue()


def statement_filename(account_number: str, generated_at: datetime | None = None) -> str:
    stamp = (generated_at or datetime.now()).strftime("%Y%m%d")
    return f"statement-{account_number}-{stamp}"
