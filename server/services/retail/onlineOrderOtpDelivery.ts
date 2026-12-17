import { getWaSettings } from "../whatsappSettingsStore";
import { sendOrderNotification } from "./onlineOrderWhatsAppTransport";

export async function sendOrderPhoneCode(phone: string, code: string, instanceId: string) {
  const settings = await getWaSettings();
  if (!settings || !/^\+[1-9]\d{7,14}$/.test(phone)) return false;
  const result = await sendOrderNotification(
    settings,
    { instanceId, chatId: phone.slice(1) + "@c.us" },
    `Your Online Retail verification code is ${code}. It expires in 5 minutes. Do not share this code. If you did not request it, ignore this message.`
  );
  return result.state === "accepted";
}
