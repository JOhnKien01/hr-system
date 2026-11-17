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

// The account's role as stored in the database ('admin' | 'user') mapped to
// the label the interface shows. Unknown roles are shown verbatim; an account
// with no role at all shows nothing rather than a wrong label.
const ROLE_LABELS = {
  admin: "HR Administrator",
  user: "Employee",
};

export function roleLabelOf(account) {
  if (!account) return "";
  const role = String(account.role || "").trim();
  if (role) {
    return ROLE_LABELS[role.toLowerCase()] || role;
  }
  // No role on the account: fall back to the job title from the profile.
  return String(account.position || "").trim();
}

// Display name rule: the account's registered name is what the navbar and
// sidebar show; the username is only a fallback.
export function displayNameOf(account) {
  if (!account) return "";
  const composed = [account.firstName, account.middleName, account.lastName]
    .filter(Boolean)
    .join(" ");
  return account.fullName || composed || account.userName || "";
}

// Initials for the avatar when the account has no photo: "Juan Dela Cruz"
// -> "JD".
export function initialsOf(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function effectiveAvatarUrl(account) {
  if (!account) return "";
  return (
    account.customPictureUrl ||
    account.custom_picture_url ||
    account.googlePictureUrl ||
    account.google_picture_url ||
    account.picture ||
    ""
  );
}

export function useAccountDisplay() {
  const { account } = useAccount();
  const name = displayNameOf(account);
  const picture = effectiveAvatarUrl(account);
  return {
    name: name || "Account",
    role: roleLabelOf(account),
    email: account?.email || "",
    picture,
    customPictureUrl: account?.customPictureUrl || account?.custom_picture_url || "",
    googlePictureUrl: account?.googlePictureUrl || account?.google_picture_url || "",
    linkedProviders: Array.isArray(account?.linkedProviders) ? account.linkedProviders : [],
    initials: initialsOf(name || account?.email || ""),
  };
}
