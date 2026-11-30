package edu.augustana.csc305.project.controller;

import edu.augustana.csc305.project.service.UserBlockService;
import edu.augustana.csc305.project.service.UserBlockService.BlockedMember;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/users/me/blocks")
public class UserBlockController {
    private final UserBlockService blocks;

    public UserBlockController(UserBlockService blocks) {
        this.blocks = blocks;
    }

    @GetMapping
    public List<BlockedMember> list(Authentication auth) {
        return blocks.list(auth.getName());
    }

    @PostMapping("/{memberId}")
    @ResponseStatus(HttpStatus.CREATED)
    public BlockedMember block(@PathVariable String memberId, Authentication auth) {
        return blocks.block(auth.getName(), memberId);
    }

    @DeleteMapping("/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unblock(@PathVariable String memberId, Authentication auth) {
        blocks.unblock(auth.getName(), memberId);
    }
}
