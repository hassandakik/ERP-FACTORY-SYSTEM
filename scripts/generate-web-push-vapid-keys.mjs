import { createECDH } from "node:crypto";

// Run locally with: node scripts/generate-web-push-vapid-keys.mjs
// Never commit the output or place the private key in a client-side variable.
const pair = createECDH("prime256v1");
pair.generateKeys();
process.stdout.write(
  "WEB_PUSH_VAPID_PUBLIC_KEY=" + pair.getPublicKey().toString("base64url") + "\n" +
  "WEB_PUSH_VAPID_PRIVATE_KEY=" + Buffer.concat([Buffer.alloc(32 - pair.getPrivateKey().length), pair.getPrivateKey()]).toString("base64url") + "\n" +
  "WEB_PUSH_VAPID_SUBJECT=mailto:your-admin-address@example.com\n"
);
