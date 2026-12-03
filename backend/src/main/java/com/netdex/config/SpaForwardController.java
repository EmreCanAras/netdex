package com.netdex.config;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Forwards React Router SPA paths (/wiki/**, /explore/**) to index.html when
 * the production frontend bundle is served directly by Spring Boot.
 */
@Controller
public class SpaForwardController {

    @GetMapping(value = {
            "/wiki",
            "/wiki/{*path}",
            "/explore",
            "/explore/{*path}"
    })
    public String forwardSpaRoutes() {
        return "forward:/index.html";
    }
}
