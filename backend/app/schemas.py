from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Money = Annotated[int, Field(ge=0, le=999_999_999_999)]
Quantity = Annotated[float, Field(ge=0, le=999_999_999, allow_inf_nan=False)]
Text = Annotated[str, Field(min_length=1, max_length=300)]
IsoDate = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$")]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


class ExtractRequest(StrictModel):
    sampleId: Annotated[str, Field(min_length=1, max_length=40)]
    turnstileToken: Annotated[str, Field(min_length=1, max_length=2048)] | None = None


class ExtractedLine(StrictModel):
    description: Text | None = None
    sku: Text | None = None
    quantity: Quantity | None = None
    unitPriceMinor: Money | None = None
    lineTotalMinor: Money | None = None

    @field_validator("quantity")
    @classmethod
    def quantity_precision(cls, value: float | None) -> float | None:
        if value is not None and Decimal(str(value)).normalize().as_tuple().exponent < -3:
            raise ValueError("Quantity has more than three fractional digits.")
        return value


class ExtractedHeader(StrictModel):
    supplierName: Text | None = None
    invoiceNumber: Text | None = None
    invoiceDate: IsoDate | None = None
    currency: Literal["GBP"] | None = None
    subtotalMinor: Money | None = None
    taxMinor: Money | None = None
    totalMinor: Money | None = None

    @field_validator("invoiceDate")
    @classmethod
    def valid_date(cls, value: str | None) -> str | None:
        if value is not None:
            date.fromisoformat(value)
        return value


class ExtractedInvoice(ExtractedHeader):
    items: Annotated[list[ExtractedLine], Field(max_length=60)] | None = None


class LineItem(ExtractedLine):
    id: str


class Invoice(ExtractedHeader):
    items: list[LineItem]


class ExtractionResult(StrictModel):
    mode: Literal["live"] = "live"
    invoice: Invoice
    warnings: list[str]


def to_result(extracted: ExtractedInvoice) -> ExtractionResult:
    header = extracted.model_dump(exclude={"items"})
    items = [
        LineItem(id=f"line-{index}", **line.model_dump())
        for index, line in enumerate(extracted.items or [], start=1)
    ]
    warnings = [] if items else ["No line items were extracted. Compare the result with the source invoice."]
    return ExtractionResult(invoice=Invoice(**header, items=items), warnings=warnings)
