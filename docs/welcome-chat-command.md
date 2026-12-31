# Welcome chat command

NeON provides a manual welcome command based on CometWelcome's chat greeting. A player runs `/welcome`, `/welcomeback`, `/w` or `/wb`; NeON chooses a first-join or returning-player line for the most recent joiner and sends it through the command sender's normal player chat pipeline.

## Commands

- `/welcome` sends a configured greeting as the player who ran the command.
- `/welcomeback` is a long alias; `/wb` and `/w` are short aliases for the same handler when enabled.
- Short aliases are enabled when free. If Essentials or another plugin already owns the command, NeON preserves that command by default. EssentialsX uses `/w` for private messages and `/wb` for workbench.
- Set `welcome_command.aliases.w.replace_existing: true` or `welcome_command.aliases.wb.replace_existing: true` to opt in to taking over players' use of that alias. Set the matching `.enabled` value to false to always release that alias. NeON checks the active server command map, including plugins enabled after NeON. Console dispatch remains with the registered command owner.
- `/welcome set <message>` saves a personal message for when the sender welcomes a returning player.
- `/welcome reset` clears that personal message and returns to the configured returning-message list.

All four command labels use the same handler. The command sender is the speaker; the most recent joiner is the player being welcomed. First-join status is captured when that player joins, so the message type does not change later in the same login. NeON skips the public greeting if that latest joiner is offline or vanished.

## Configuration

`welcome_command.enabled` controls the feature. The two message lists are:

```yaml
welcome_command:
  enabled: true
  aliases:
    w:
      enabled: true
      replace_existing: false
    wb:
      enabled: true
      replace_existing: false
  messages:
    first_time:
      - "Welcome to the server, %p%!"
    returning:
      - "Welcome back, %p%!"
```

Each list needs 1–32 one-line messages of at most 256 characters. A one-item list gives a single fixed message. `%p%`, `<neon:player>`, `<neon:joined_player>` and PlaceholderAPI placeholders are resolved against the joiner. `neon.welcome.command` and `neon.welcome.customize` both default to true and can be denied by a permission plugin.

When a list has several options, NeON chooses randomly among options that have not been used in the last five minutes. The first-time and returning lists have separate histories. Once all options in a list have been used inside that window, NeON reuses the least recently used option so the command remains available.

A personal message set by `/welcome set` overrides the shared returning list for that sender and does not use the shared list rotation. It is stored in the sender's player persistent data and saved immediately, so it follows the player's UUID across reconnects and server restarts. A personal message is not used for a first-time joiner.

Because the message goes through ordinary player chat, chat plugins and server chat formatting continue to apply. NeON resolves placeholders first but does not parse MiniMessage or legacy color codes in these chat templates. Templates and personal messages cannot start with `/`, contain line breaks, or exceed the chat length limit.
