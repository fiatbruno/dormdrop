package edu.augustana.csc305.project.security;

import org.junit.jupiter.api.Test;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;

class WebSocketAuthInterceptorTest {

    @Test
    void authenticatedClientsCannotSendDirectlyToTheMessageBroker() {
        var interceptor = new WebSocketAuthInterceptor(
                mock(JwtService.class), mock(WebSocketSessions.class), mock(PersistedUserDetailsService.class));
        var headers = StompHeaderAccessor.create(StompCommand.SEND);
        headers.setDestination("/user/queue/messages");
        headers.setUser(UsernamePasswordAuthenticationToken.authenticated("member@example.com", null, null));
        headers.setLeaveMutable(true);
        var message = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());

        assertThrows(AccessDeniedException.class, () -> interceptor.preSend(message, mock(MessageChannel.class)));
    }
}
