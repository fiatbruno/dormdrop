
import api from "./client";

export async function getAdminUsers({
  search = "",
  page = 0,
  size = 20,
} = {}) {
  const response = await api.get("/admin/users", {
    params: {
      ...(search.trim() ? { search: search.trim() } : {}),
      page,
      size,
    },
  });

  const data = response.data;

  if (
    !data ||
    !Array.isArray(data.items) ||
    !Number.isInteger(data.page)
  ) {
    throw new Error("Invalid admin directory response.");
  }

  return data;
}

const unsupported = () => {
  throw new Error(
    "This admin feature is not available in the current backend."
  );
};

export async function getAdminUserDetails(id) {
  const { data } = await api.get(`/admin/users/${encodeURIComponent(id)}`);
  return data;
}

export async function deleteAdminUser(id, request) {
  const { data } = await api.delete(`/admin/users/${encodeURIComponent(id)}`, { data: request });
  return data;
}
export const getAdminUserListings = unsupported;
export const getModerationHistory = unsupported;
export const getAdminNotes = unsupported;
export const addAdminNote = unsupported;
export async function sendPolicyWarning(id, request) {
  await api.post(`/admin/users/${encodeURIComponent(id)}/warnings`, request);
}
export async function suspendAdminUser(id, request) {
  await api.post(`/admin/users/${encodeURIComponent(id)}/suspensions`, request);
}
export const getAdminListingDetails = unsupported;
