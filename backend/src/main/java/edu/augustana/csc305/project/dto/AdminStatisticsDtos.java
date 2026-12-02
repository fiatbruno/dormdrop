package edu.augustana.csc305.project.dto;

public final class AdminStatisticsDtos {
    private AdminStatisticsDtos() {}

    public record MarketplaceStatistics(long totalRegisteredUsers, long availableListings, long completedTransactions,
                                        long verifiedMembers) {}
}
