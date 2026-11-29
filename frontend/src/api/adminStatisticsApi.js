import api from "./client";

export async function getAdminMarketplaceStatistics() {
  const { data } = await api.get("/admin/statistics");
  if (!data || !["totalRegisteredUsers", "availableListings", "completedTransactions", "verifiedMembers"]
    .every((key) => Number.isSafeInteger(data[key]) && data[key] >= 0)) {
    throw new Error("The statistics response is missing valid counts.");
  }
  return data;
}
