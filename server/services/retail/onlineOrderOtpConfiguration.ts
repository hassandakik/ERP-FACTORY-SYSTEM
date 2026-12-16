export function otpConfiguration(env: NodeJS.ProcessEnv = process.env) {
  const secret = env.RETAIL_ONLINE_OTP_SECRET ?? "";
  const instanceId = env.RETAIL_ONLINE_OTP_INSTANCE_ID ?? "";
  if (env.RETAIL_ONLINE_OTP_ENABLED !== "true" || secret.length < 32 || !/^\d{5,25}$/.test(instanceId)) return null;
  return { secret, instanceId };
}
