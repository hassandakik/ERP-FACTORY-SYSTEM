import { describe, expect, it } from "vitest";
import {
  isRentalDocumentPreviewable,
  rentalDocumentFileName,
  rentalDocumentFileType,
  RENTAL_IMAGE_MAX_BYTES,
} from "../server/routes/rental/rentalDocumentFiles";

describe("rental unit document files", () => {
  it("permits verified PDF and photo formats for inline viewing", () => {
    expect(rentalDocumentFileType("contract.PDF", Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(rentalDocumentFileType("photo.jpg", Buffer.from([255, 216, 255, 224]))).toBe("image/jpeg");
    expect(rentalDocumentFileType("photo.png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe("image/png");
  });

  it("rejects empty files, HTML disguised as PDF, active content and oversized images", () => {
    expect(rentalDocumentFileType("empty.pdf", Buffer.alloc(0))).toBeNull();
    expect(rentalDocumentFileType("fake.pdf", Buffer.from("<html>"))).toBeNull();
    expect(rentalDocumentFileType("script.html", Buffer.from("<script>"))).toBeNull();
    expect(rentalDocumentFileType("oversized.png", Buffer.alloc(RENTAL_IMAGE_MAX_BYTES + 1))).toBeNull();
  });

  it("treats Office files as downloads and strips path components", () => {
    expect(rentalDocumentFileType("contract.docx", Buffer.from("PK"))).toBe("application/octet-stream");
    expect(isRentalDocumentPreviewable("application/octet-stream")).toBe(false);
    expect(rentalDocumentFileName("../../lease.pdf")).toBe("lease.pdf");
  });
});
