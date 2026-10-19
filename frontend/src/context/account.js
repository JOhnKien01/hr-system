import { createContext, useContext } from "react";

// Shape: { account, loading, error, reload } — provided by AccountProvider.
export const AccountContext = createContext({
  account: null,
  loading: true,
  error: "",
  reload: async () => {},
});

export function useAccount() {
  return useContext(AccountContext);
}

// Display name rule: the username is what the navbar and sidebar show; the
// full legal name is only a fallback for accounts that have not set one yet.
export function displayNameOf(account) {
  if (!account) return "";
  const fullName = [account.firstName, account.middleName, account.lastName]
    .filter(Boolean)
    .join(" ");
  return account.userName || fullName;
}

export function useAccountDisplay() {
  const { account } = useAccount();
  return {
    name: displayNameOf(account) || "Account",
    role: account?.position || "—",
    email: account?.email || "",
  };
}
