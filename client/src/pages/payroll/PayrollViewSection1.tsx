// Extracted from ./PayrollView.tsx
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import ERPRunPayroll from "@/components/ERPRunPayroll";
import { EmployeesTab } from "./EmployeesTab";
import { WorkersTab } from "./WorkersTab";
import { AdvancesTab } from "./AdvancesTab";
import type { usePayrollModel } from "./usePayrollModel";
import { isPayrollSection } from "./payrollTabs";

export function PayrollViewSection1({
  selectedTab,
  setSelectedTab,
  model,
}: {
  selectedTab: "employees" | "workers" | "advances" | "run-payroll";
  setSelectedTab: (nextValue: "employees" | "workers" | "advances" | "run-payroll") => void;
  model: { model: ReturnType<typeof usePayrollModel> }["model"];
}) {
  return (
    <Tabs value={selectedTab} onValueChange={(value) => isPayrollSection(value) && setSelectedTab(value)}>
      {/* Phones scroll the tab row instead of squeezing four labels into equal columns. */}
      <div className="erp-mobile-scroll-tabs pb-1">
        <TabsList className="w-max min-w-full sm:min-w-0 sm:w-fit" aria-label="Payroll sections">
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="workers">Workers</TabsTrigger>
          <TabsTrigger value="advances">Advances + Deductions</TabsTrigger>
          <TabsTrigger value="run-payroll">Run Payroll</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="employees">
        <EmployeesTab
          empSearch={model.empSearch}
          setEmpSearch={model.setEmpSearch}
          empStatusFilter={model.empStatusFilter}
          setEmpStatusFilter={model.setEmpStatusFilter}
          setCreateEmployeeDialogOpen={model.setCreateEmployeeDialogOpen}
          employeeStaff={model.employeeStaff}
          filteredEmployeeStaff={model.filteredEmployeeStaff}
          employeeGroups={model.employeeGroups}
          setCreateGroupDialogOpen={model.setCreateGroupDialogOpen}
          setSelectedGroupForMembers={model.setSelectedGroupForMembers}
          setGroupMembersDialogOpen={model.setGroupMembersDialogOpen}
          pendingBonuses={model.pendingBonuses}
          setBulkDepositSelections={model.setBulkDepositSelections}
          setBulkDepositAmounts={model.setBulkDepositAmounts}
          setBulkDepositDialogOpen={model.setBulkDepositDialogOpen}
          setBulkBonusAmounts={model.setBulkBonusAmounts}
          setBulkBonusStep={model.setBulkBonusStep}
          setBulkBonusDialogOpen={model.setBulkBonusDialogOpen}
          setBulkWithdrawalAmounts={model.setBulkWithdrawalAmounts}
          setBulkWithdrawalAccountId={model.setBulkWithdrawalAccountId}
          setBulkWithdrawalDialogOpen={model.setBulkWithdrawalDialogOpen}
          setStatementEmployee={model.setStatementEmployee}
          handleDeposit={model.handleDeposit}
          handleBonus={model.handleBonus}
          handleWithdrawal={model.handleWithdrawal}
          setEditingEmployee={model.setEditingEmployee}
          setEditEmployeeDialogOpen={model.setEditEmployeeDialogOpen}
          handleDeleteEmployee={model.handleDeleteEmployee}
          canChangeExistingRecords={model.canChangeExistingRecords}
          canCreate={model.canCreate}
        />
      </TabsContent>

      <TabsContent value="workers">
        <WorkersTab
          workerStaff={model.workerStaff}
          workerPaymentSummary={model.workerPaymentSummary}
          selectedPayments={model.selectedPayments}
          totalAmount={model.totalAmount}
          workerGroups={model.workerGroupsData}
          workerGroupsExpanded={model.workerGroupsExpanded}
          setWorkerGroupsExpanded={model.setWorkerGroupsExpanded}
          workerPayments={model.workerPayments}
          setWorkerOverrides={model.setWorkerOverrides}
          setBulkPaymentDialogOpen={model.setBulkPaymentDialogOpen}
          setNewWorkerDialogOpen={model.setNewWorkerDialogOpen}
          setWorkerDeductionTarget={model.setWorkerDeductionTarget}
          setSelectedWorkerForEdit={model.setSelectedWorkerForEdit}
          setEditWorkerDialogOpen={model.setEditWorkerDialogOpen}
          setCreateWorkerGroupDialogOpen={model.setCreateWorkerGroupDialogOpen}
          setSelectedWorkerGroupForMembers={model.setSelectedWorkerGroupForMembers}
          setWorkerGroupMembersDialogOpen={model.setWorkerGroupMembersDialogOpen}
          setWorkerGroupMemberSelections={model.setWorkerGroupMemberSelections}
          deleteWorkerGroupMutation={model.deleteWorkerGroupMutation}
          handleToggleWorker={model.handleToggleWorker}
          handleUpdateAmount={model.handleUpdateAmount}
          handleDeleteWorker={model.handleDeleteWorker}
          setStatementEmployee={model.setStatementEmployee}
          ungroupedWorkers={model.ungroupedWorkers}
          addWorkerToWorkerGroupMutation={model.addWorkerToWorkerGroupMutation}
          canChangeExistingRecords={model.canChangeExistingRecords}
          canCreate={model.canCreate}
        />
      </TabsContent>

      <TabsContent value="advances">
        <AdvancesTab cashAccounts={model.cashAccounts} />
      </TabsContent>

      <TabsContent value="run-payroll">
        <ERPRunPayroll />
      </TabsContent>
    </Tabs>
  );
}
