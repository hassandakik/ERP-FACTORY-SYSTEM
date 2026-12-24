# Linked third-party freight on open Properties imports

A Properties Owner or Developer opens an unreceived linked container and uses **Add linked freight & charges**. For freight, select an active same-company posting liability account, enter a verified carrier reference and evidence, preview the allocation, and confirm the amount. The historical PO payer fields are deliberately preserved; the separately confirmed freight invoice records the selected creditor.

For each allocation, the existing canonical linked cost revision:
- debits source purchases and credits the selected freight liability rather than the goods supplier;
- increases the source intercompany receivable and destination supplier payable and GIT by the same amount, preserving internal at-cost netting;
- updates the source/destination freight and confirmed landed cost while leaving product quantities and original vouchers intact;
- persists the creditor on the immutable shared invoice so any later redistribution uses it again.

Existing shared invoices without an explicit creditor retain their existing supplier/accrual behavior. The source owner and existing permissions, date/fiscal-period protection, trade version and invoice uniqueness checks remain in force. Foreign, inactive, non-liability and group accounts are rejected. Existing received or closed-container guards remain unchanged; the workflow does not offload or pay a carrier.

Connector boundary: this extends the existing Properties shared-charge browser workflow and its pre-existing confirm API. No HMD connector operation is added or activated; the current linked purchase/receipt contracts remain unchanged and must re-preview a changed trade version/landed cost before approval. Third-party freight cannot be invoked via a newly enabled connector tool on this release.
