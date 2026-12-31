# Calculation history requirements

Source: the user asked to keep the last 20 calculations after a restart.
History applies to both the terminal and browser calculators.

### FR-001 - Recent calculations

Users can view recently completed calculations without re-entering them.

**Definition of Done**

- AC-001.1: Both interfaces show each successful calculation's expression and displayed result, newest first, up to the last 20 successes. The 21st success evicts the oldest; repeating an expression counts as another calculation.
- AC-001.2: Failed calculations do not add or evict entries. Existing result and calculation-error behavior is unchanged.
- AC-001.3: Users can view history from both terminal modes and directly on the browser page. Empty history is distinguishable from history that could not be loaded.

### FR-002 - Local persistence

Users can return later and see the same recent history.

**Definition of Done**

- AC-002.1: Terminal history is shared between interactive and one-shot use and survives process exit and restart for the same user.
- AC-002.2: Browser history survives closing and reopening the calculator at the same origin and browser profile.
- AC-002.3: If history cannot be read or saved, the affected interface warns the user without breaking calculation or misreporting a valid result as an arithmetic error.

## Scope

History is local and separate for terminal and browser; there is no account,
cross-device sync, or transmission. The feature covers successive calculations
and restarts, not ordering or synchronization of simultaneous sessions.
Browser persistence requires the profile to retain site data.
