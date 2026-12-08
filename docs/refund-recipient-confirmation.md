# Refund receipt confirmation (draft)

Uses BE branch feat/refund-recipient-confirmation at bd3bd0e. RefundDialog reads journal entry IDs and renders the receipt state independently of the financial status. Member can acknowledge or report a text dispute; owner can start review and request reconfirmation. Sandbox is labeled. No bank transaction initiated here. No donor proof image API yet, no owner-wide queue or exact transfer deep link. API errors never silently substitute mock data. Require typecheck/lint/format/unit/browser and BE integration before PR.
