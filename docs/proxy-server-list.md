# Proxy server-list configuration

BungeeCord/Waterfall and Velocity use the same proxy server-list settings model. Each proxy plugin writes its own `server-list.properties` and `server-list-icons/` directory in its plugin data folder. The generated file starts with `enabled=false` so the proxy keeps its existing response until an operator opts in.

Valid edits to `server-list.properties` and PNG icon files reload live. Invalid settings keep the last accepted ping response active. Icon changes are picked up after the filesystem watcher debounce. Both adapters require 64×64 PNG icons.

Run `/neon reload server-list` on Bungee/Waterfall or Velocity to reload the proxy's `server-list.properties` and `server-list-icons/` immediately. The command requires `neon.reload`. An invalid edit reports failure and leaves the last accepted snapshot active. The automatic file watcher remains enabled, and this command does not reload Bungee's network notice `config.properties` or backend server configs.

The proxy companion also creates `update-checker.properties` with `enabled=true`. Set it to `false` to disable the asynchronous release notification; that file is read at proxy startup and is separate from server-list reloads.

Set the top-level `virtual-host-test-mode=true` to log the virtual host and selected profile on each Bungee or Velocity ping. It defaults to `false`, and works even while `enabled=false`; it only reports route selection and does not alter the ping response. Logs normalize the hostname and omit forwarded-host metadata.

## Profiles and host routes

The default profile is required. Add another `profile.<name>.*` block, then route virtual hosts to it with a matching pair of properties:

```properties
profile.default.motd-enabled=true
profile.default.icon-enabled=true
profile.default.motd-count=1
profile.default.motd.0.line1=<aqua>Welcome to our network
profile.default.motd.0.line2=<gray><online_players>/<max_players> players online
profile.default.motd.0.icon=random

profile.survival.motd-enabled=true
profile.survival.icon-enabled=true
profile.survival.motd-count=1
profile.survival.motd.0.line1=<green>Survival
profile.survival.motd.0.line2=<gray><online_players> adventurers
profile.survival.motd.0.icon=forest

route.survival.host=play.example.com:25565
route.survival.profile=survival
```

Exact hosts win over wildcard routes. A wildcard replaces one complete hostname label, for example `*.example.com:25565`; it matches `play.example.com` but not `a.play.example.com`. If multiple wildcard routes match, the pattern with more literal hostname characters wins; equal-specificity patterns use normalized lexical order. Hosts are case-insensitive and a trailing dot is ignored. The profile names may contain letters, numbers, `_`, and `-`.

Use `motd-count` to set the number of zero-based entries (`motd.0`, `motd.1`, …). One entry is randomly selected for each ping. Each entry has `line1`, `line2`, and an `icon`. Set an icon to `random` or to a `.png` filename in `server-list-icons/`, without the extension. If the MOTD is disabled while icons remain enabled, the proxy still picks a random icon independently.

MiniMessage formatting is available. The supported count placeholders are `<online_players>`, `<max_players>`, `{onlinePlayers}`, and `{maxPlayers}`.

### MiniPlaceholders

On Velocity, NeON optionally composes MiniPlaceholders v3 global tags into the MOTD resolver. The ping has no player audience, so audience and relational placeholders are not available there. MiniPlaceholders is not a hard dependency: when the API is absent or returns an Adventure resolver that cannot interoperate, NeON keeps its built-in tags active and logs an incompatibility warning. BungeeCord/Waterfall is not a supported MiniPlaceholders platform, and its Adventure classes are isolated in the Bungee artifact, so proxy MOTDs there use the built-in tags.

## Player counts and hover samples

`fake-players-enabled=true` enables an adjustment to the live online count. `fake-players` accepts:

- `3`: add three players.
- `-3`: subtract three players, clamped at zero.
- `=42`: display exactly 42 players.
- `7+`: display at least seven players.
- `3:6`: add a random integer from 3 through 5 (the upper bound is exclusive).
- `25%`: increase the live count by 25%, rounding up.

`maximum-enabled=true` and `maximum=<number>` set a fixed displayed maximum. `relative-maximum-enabled=true` and `relative-maximum=<number>` set the displayed maximum to the adjusted online count plus that number, matching MiniMOTD's “just X more” behavior. If `allow-exceeding-maximum=false`, NeON caps the displayed online count at the displayed maximum.

An optional comma-separated `count-servers` property limits the proxy total to the named registered backend servers. When configured, the hover sample is drawn from those same servers and de-duplicated by player UUID. Unknown names are ignored and logged once. A blank value uses the proxy-wide count.

`hide-sample=true` clears only the hover sample. `hide-count=true` omits the player-count section, which also hides its sample.

## Validation limits

Boolean properties accept only `true` or `false`. Fixed and relative maximums must be nonnegative integers, and `motd-count` must be from 0 through 128. An enabled MOTD needs at least one entry. Routes must use `hostname:port` with a port from 1 through 65535; normalized duplicate routes, unknown property names, incomplete host routes, and malformed fake-count expressions reject the full edit and preserve the current snapshot. Every MOTD line is parsed during config load; if MiniMessage raises a parse error, the edit is rejected. Invalid or non-64×64 icons are skipped while other valid icons still load.

Proxy ping listeners read an immutable snapshot. Bungee and Velocity both support profile selection, count changes, hover sample control, icon changes, and backend subsets. The Bungee 1.21.4 live server-list scenario passed 8/8 checks; the Velocity 1.21.4 scenario passed 9/9, including virtual-host diagnostics and command reload.

Use `<username>` in either MOTD line to show a best-effort guess for the viewer, for example `<aqua>Welcome back, <username>`. Java server-list pings do not identify the viewer. When IP correlation is enabled, NeON remembers the last successfully joined player for each observed IP address in a bounded, in-memory cache; unknown addresses show `Guest`. Shared or changing IPs can produce the wrong name, and proxy or forwarding configurations may make many players appear to share one address. The cache resets when the plugin restarts and does not provide a player audience to other placeholders.

For a different message when the IP has no cached name, add `unknown-line1` and `unknown-line2` to a MOTD entry:

```properties
profile.default.motd.0.line1=<aqua>Welcome back, <username>
profile.default.motd.0.line2=<gray><online_players> players online
profile.default.motd.0.unknown-line1=<aqua>Welcome to our network!
profile.default.motd.0.unknown-line2=<gray>Join us for the first time
```

Each unknown line is optional and falls back to the corresponding normal line when omitted; an explicitly empty line remains empty. The same randomly selected entry and icon apply to both variants. Counts and global placeholders work in both. For compatibility, `<username>` still renders `Guest` if used in an unknown-viewer line or a normal line with no alternate. An actual player named `Guest` is treated as known.

### IP correlation and MOTD rotation

`ip-correlation-enabled` defaults to `false`, including for existing configurations that omit it. With it disabled, NeON does not store IP-to-name associations and treats every ping as unknown. Set it to `true` in the server-list configuration to opt in; the server-list feature must also be enabled. Disabling either setting clears the cache after a successful reload, and re-enabling starts with an empty cache. Invalid configuration edits retain the last accepted settings, including the correlation setting; check reload errors before assuming a change took effect. The cache is memory-only and resets on restart. Shared, changing, forwarded, or proxy addresses can yield incorrect guesses.

A profile can contain multiple normal MOTDs and an independent list for unknown viewers. Each selected entry keeps its own icon. `motd-selection` can be `random` (the default, a fresh choice on every ping) or `sequential` (cycle on each ping). Sequential positions are shared per profile, with separate counters for known and unknown viewers; they reset when settings reload. Random selection can repeat the same entry. If no independent unknown pool is configured, unknown viewers use the normal pool and its optional `unknown-line1`/`unknown-line2` overrides.

```properties
enabled=true
ip-correlation-enabled=true
profile.default.motd-selection=sequential
profile.default.motd-count=2
profile.default.motd.0.line1=Welcome back, <username>
profile.default.motd.0.line2=Explore the world
profile.default.motd.1.line1=Good to see you, <username>
profile.default.motd.1.line2=Your adventure awaits
profile.default.unknown-motd-count=2
profile.default.unknown-motd.0.line1=Welcome, new player!
profile.default.unknown-motd.0.line2=Come explore
profile.default.unknown-motd.1.line1=Looking for adventure?
profile.default.unknown-motd.1.line2=Join us!
```

Set `profile.<name>.unknown-motd-count` to zero or omit it to use the normal pool for unknown viewers. Each pool supports up to 128 entries.
