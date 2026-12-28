export function isGmailAddress(email: string | null | undefined): boolean {
  const value = email?.trim().toLowerCase() ?? "";
  return value.endsWith("@gmail.com") || value.endsWith("@googlemail.com");
}

export function googleProviderLinked(user: {
  app_metadata?: { provider?: string; providers?: string[] };
  identities?: { provider?: string }[] | null;
}): boolean {
  const provider = user.app_metadata?.provider;
  const providers = user.app_metadata?.providers ?? [];
  const identities = user.identities ?? [];
  return (
    provider === "google" ||
    providers.includes("google") ||
    identities.some((identity) => identity.provider === "google")
  );
}
