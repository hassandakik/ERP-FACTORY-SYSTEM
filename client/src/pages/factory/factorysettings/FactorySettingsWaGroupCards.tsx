/** The three WhatsApp groups the factory sends to: production matrix, attendance image and weekly report. */
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { WhatsAppGroupCard } from "./WhatsAppGroupCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";

const { attendanceSettings, weeklyReportWhatsApp, whatsappChats, posWhatsappChats } = erpEndpoints;

/** Saves one setting and refreshes what the page shows of it. */
const saveTo = (method: "PUT" | "PATCH", path: string, field: string) => async (chatId: string) => {
  await factoryApiRequest(method, path, { [field]: chatId });
  await queryClient.invalidateQueries({ queryKey: [path] });
};

export function FactorySettingsWaGroupCards() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const scoped = (path: string) => ({
    queryKey: companyQueryKey(path, companyId),
    enabled: Boolean(companyId),
    queryFn: async () => (await factoryApiRequest("GET", path)).json(),
  });
  const production = useQuery<{ productionWorkerMatrixWhatsappGroupId?: string | null }>(
    scoped(API.factory.settings.path)
  );
  const attendance = useQuery<{ attendanceWhatsappGroupId?: string | null }>(scoped(attendanceSettings));
  const weekly = useQuery<{ groupChatId?: string | null }>(scoped(weeklyReportWhatsApp));

  return (
    <>
      <WhatsAppGroupCard
        key={`prod-${companyId}`}
        name="prod"
        companyId={companyId}
        title={t("factory-setup.productionWhatsappGroup")}
        description={t("factory-setup.selectTheWhatsappGroup")}
        savedGroupId={production.data?.productionWorkerMatrixWhatsappGroupId ?? ""}
        chatsPath={posWhatsappChats}
        savedMessage={factorySetupText("factory-setup.productionWhatsappGroupUpdated")}
        save={saveTo("PUT", API.factory.settings.path, "productionWorkerMatrixWhatsappGroupId")}
      />
      <WhatsAppGroupCard
        key={`attendance-${companyId}`}
        name="attendance"
        companyId={companyId}
        title={t("factory-setup.attendanceWhatsappGroup")}
        description={t("factory-setup.selectTheWhatsappGroup2")}
        savedGroupId={attendance.data?.attendanceWhatsappGroupId ?? ""}
        chatsPath={whatsappChats}
        groupsOnly
        savedMessage={factorySetupText("factory-setup.attendanceWhatsappGroupUpdated")}
        save={saveTo("PUT", attendanceSettings, "attendanceWhatsappGroupId")}
      />
      <WhatsAppGroupCard
        key={`weekly-${companyId}`}
        name="weekly"
        companyId={companyId}
        title={t("factory-setup.weeklyReportWhatsappGroup")}
        description={t("factory-setup.selectTheWhatsappGroup3")}
        savedGroupId={weekly.data?.groupChatId ?? ""}
        chatsPath={whatsappChats}
        savedMessage={factorySetupText("factory-setup.weeklyReportWhatsappGroupUpdated")}
        save={saveTo("PATCH", weeklyReportWhatsApp, "groupChatId")}
      />
    </>
  );
}
