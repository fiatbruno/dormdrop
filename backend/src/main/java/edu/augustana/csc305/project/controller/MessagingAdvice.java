package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.service.MessageService.MessagingSuspendedException;
import edu.augustana.csc305.project.service.UserBlockService.MessagingBlockedException;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class MessagingAdvice {

    @ExceptionHandler(MessagingBlockedException.class)
    @ResponseStatus(HttpStatus.FORBIDDEN)
    public Map<String, String> messagingBlocked(MessagingBlockedException exception) {
        return Map.of("code", "MESSAGING_BLOCKED", "message", exception.getReason());
    }

    @ExceptionHandler(MessagingSuspendedException.class)
    @ResponseStatus(HttpStatus.FORBIDDEN)
    public Map<String, String> messagingSuspended(MessagingSuspendedException exception) {
        return Map.of("code", "MESSAGING_SUSPENDED", "message", exception.getReason());
    }
}
