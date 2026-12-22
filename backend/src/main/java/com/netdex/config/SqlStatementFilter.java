package com.netdex.config;

import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.filter.Filter;
import ch.qos.logback.core.spi.FilterReply;

/** JdbcTemplate also emits a generic "query" or "update" message before the SQL itself. */
public final class SqlStatementFilter extends Filter<ILoggingEvent> {

    @Override
    public FilterReply decide(ILoggingEvent event) {
        String message = event.getFormattedMessage();
        return message.startsWith("Executing ") && message.contains("SQL") && message.contains("[")
                ? FilterReply.NEUTRAL : FilterReply.DENY;
    }
}
