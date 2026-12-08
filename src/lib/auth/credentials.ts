import { requireMatchboxConfig } from "./config";

/** Client credentials for Matchbox OIDC token calls (server-only). */
export function matchboxCredentials() {
  const config = requireMatchboxConfig();
  return {
    clientId: config.clientId,
    ...(config.clientSecret ? { clientSecret: config.clientSecret } : {}),
  };
}
