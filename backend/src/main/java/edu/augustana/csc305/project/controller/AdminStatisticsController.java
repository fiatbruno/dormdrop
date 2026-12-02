package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.dto.AdminStatisticsDtos;
import edu.augustana.csc305.project.service.AdminStatisticsService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/statistics")
public class AdminStatisticsController {
    private final AdminStatisticsService statistics;

    public AdminStatisticsController(AdminStatisticsService statistics) {
        this.statistics = statistics;
    }

    @GetMapping
    public ResponseEntity<AdminStatisticsDtos.MarketplaceStatistics> get(Authentication authentication) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(statistics.getMarketplaceStatistics(authentication));
    }
}
