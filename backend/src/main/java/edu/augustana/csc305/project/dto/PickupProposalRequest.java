
package edu.augustana.csc305.project.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

public record PickupProposalRequest(

        @NotBlank @Size(max = 200)
        String meetingPlace,

        @NotNull
        LocalDateTime timePickup,

        @Size(max = 500)
        String note

) {
    public PickupProposalRequest {
        meetingPlace = meetingPlace == null ? null : meetingPlace.strip();
        note = note == null ? "" : note.strip();
    }
}
