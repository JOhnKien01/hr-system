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

export function useAccountDisplay() {
  const { account } = useAccount();
  const name = [account?.firstName, account?.middleName, account?.lastName]
    .filter(Boolean)
    .join(" ");
  return {
    name: name || "Account",
    role: account?.position || "—",
    email: account?.email || "",
  };
}
