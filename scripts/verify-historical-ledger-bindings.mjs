import assert from "node:assert/strict";
import test from "node:test";
import { historicalLedgerRoles, historicalLedgerRole, assertHistoricalLedgerBinding } from "../server/services/accounting/verifiedHistoricalLedgerRoles.ts";
import { setCompanyRuleLookup } from "../server/services/company-rules/companyRuleRegistry.ts";
import { historicalWorkerExpense, historicalWorkerLedgerOwner, workerExpenseCode } from "../server/services/payroll/historicalWorkerLedgers.ts";
import { historicalWorkers } from "../server/services/payroll/verifiedFactoryWorkerLedgerBindings.ts";

setCompanyRuleLookup((companyId) => (companyId === 12 ? { factory_payroll_history: true } : {}));

test("all verified roles survive arbitrary name edits", () => {
  assert.equal(historicalLedgerRoles.length, 20);
  assert.equal(new Set(historicalLedgerRoles.map(b => b.companyId + ":" + b.role)).size, 20);
  for (const b of historicalLedgerRoles) {
    assert.equal(historicalLedgerRole(b.companyId, b.role).id, b.id);
    assert.doesNotThrow(() => assertHistoricalLedgerBinding(b, {...b, name: "ANY RENAMED LABEL", active: true, deletedAt: null}));
  }
});
test("conflicting historical accounts cannot become the verified posting role", () => {
  assert.equal(historicalLedgerRole(13, "Tenant Deposits").id, 861);
  assert.equal(historicalLedgerRole(1, "Rent Expense - ERP Shops").id, 1007);
  assert.equal(historicalLedgerRole(8, "Salary Expense").id, 485);
  assert.equal(historicalLedgerRole(12, "Insurance Expense").id, 1363);
  const b = historicalLedgerRole(13, "Tenant Deposits");
  const account = {...b, active: true, deletedAt: null};
  for (const override of [{id:4935}, {companyId:12}, {code:"OTHER"}, {accountType:"Asset"}, {active:false}, {deletedAt:new Date()}])
    assert.throws(() => assertHistoricalLedgerBinding(b, {...account, ...override}));
  assert.equal(historicalLedgerRole(7, "Tenant Deposits"), undefined);
});
test("worker expense mapping is independent of worker and ledger names", () => {
  assert.equal(historicalWorkers.length, 384);
  assert.equal(new Set(historicalWorkers.map(r => r[0] + ":" + r[1])).size, 384);
  assert.equal(new Set(historicalWorkers.map(r => r[2])).size, 384);
  for (const [workerId, parentId, id, code, accountType] of historicalWorkers) {
    const original = historicalWorkerExpense(12, workerId, parentId);
    assert.deepEqual(original, {companyId:12,id,code,accountType});
    assert.equal(historicalWorkerLedgerOwner(12,id),workerId);
    assert.doesNotThrow(() => assertHistoricalLedgerBinding(original, {...original, name:"RENAMED", active:true, deletedAt:null}));
  }
  const b = historicalWorkerExpense(12, 37, 1577);
  assert.equal(b.id, 1680);
  assert.equal(historicalWorkerLedgerOwner(12, 1680), 37);
  assert.doesNotThrow(() => assertHistoricalLedgerBinding(b, {...b, name:"New employee display", active:true, deletedAt:null}));
  assert.equal(historicalWorkerExpense(13, 37, 1577), undefined);
  assert.equal(historicalWorkerExpense(12, 37, 999), undefined);
  assert.notEqual(workerExpenseCode(37, "salary"), workerExpenseCode(38, "salary"));
  assert.notEqual(workerExpenseCode(37, "salary"), workerExpenseCode(37, "bonus"));
});
