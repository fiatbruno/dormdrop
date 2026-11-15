import api from "./client";

export async function getAdminMarketplaceStatistics() {
  const { data } = await api.get("/admin/statistics");
  return data;
}
