import { createContext, useContext } from "react";

// Shape: { user, account, token, loading, error, login, register, logout,
// reload } — provided by AccountProvider. `user` is the authenticated
// account from the backend; `account` is the same object for compatibility.
export const AccountContext = createContext({
  user: null,
  account: null,
  token: "",
  loading: true,
  error: "",
  login: async () => {},
  register: async () => {},
  logout: () => {},
  reload: async () => {},
});

export function useAccount() {
  return useContext(AccountContext);
}

export function useAccountDisplay() {
  const { account, user } = useAccount();
  const source = user ?? account;
  return {
    name: source?.username || "Account",
    role: source?.position || "—",
    email: source?.email || "",
  };
}
