function normalizePictureUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) return null;
  // Allow https URLs and existing relative/local-safe paths if ever used.
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/[A-Za-z0-9._~/%-]*$/.test(trimmed)) return trimmed;
  return null;
}

function resolveEffectivePicture(user) {
  if (!user) return null;
  const custom = normalizePictureUrl(user.custom_picture_url || user.customPictureUrl);
  if (custom) return custom;
  const google = normalizePictureUrl(user.google_picture_url || user.googlePictureUrl || user.provider_profile_picture_url);
  if (google) return google;
  // Legacy fallback: existing picture may still be the effective one.
  return normalizePictureUrl(user.picture);
}

function withResolvedAvatarFields(user) {
  if (!user) return user;
  const custom = normalizePictureUrl(user.custom_picture_url || user.customPictureUrl);
  const google = normalizePictureUrl(user.google_picture_url || user.googlePictureUrl);
  const effective = resolveEffectivePicture({ ...user, custom_picture_url: custom, google_picture_url: google });
  return {
    ...user,
    custom_picture_url: custom,
    google_picture_url: google,
    picture: effective,
  };
}

module.exports = {
  normalizePictureUrl,
  resolveEffectivePicture,
  withResolvedAvatarFields,
};
