# Nametag settings model and migration

NeON's nametag settings model supports ordered permission profiles with stacked TEXT, ITEM and BLOCK rows. Text lines and whole groups can have conditions; row settings include backgrounds, scale, vertical offset, billboard, item/block source, glow and animation options. World selection, through-wall visibility, per-token placeholder refresh rates, relational formatting and distance-aware refresh settings are part of the immutable snapshot.

The bundled defaults include the upstream `staffer` permission profile, the two-row default profile, the `rainbow`, `gradient`, and `gold_pulse` glow presets, and the `%advancedvanish_is_vanished%` `Yes`/`No` replacement. The parser applies the same defaults when `nameTags`, `glowAnimations`, or `placeholdersReplacements` is omitted; an explicit empty mapping disables that map's defaults.

`NametagSettingsMigrator` upgrades UnlimitedNametags-style settings schemas v1 through v8. It converts flat profiles and string lines, normalizes old background formats, moves root options into sections, migrates through-wall controls, and adds the later glow, distance and world settings. It writes a version 8 YAML file only after preserving a byte-for-byte backup and verifying the replacement. Migration reads and writes are bounded to 8 MiB. Malformed, empty or oversized files fail without replacing the source. Files declaring a schema newer than version 8 are left untouched. A config file that changes during migration also stays untouched.

Bukkit's YAML serializer rewrites formatting and comments when migration succeeds. Unknown application-specific keys are retained by the map migration when they are not among fields being normalized, but their order and comments are not guaranteed. After migration, strict parsing can still reject invalid values such as a TEXT/ITEM/BLOCK row without its required material source; callers should keep the last accepted runtime snapshot active on that failure.

`NametagManager` owns `nametags.yml`, creates the bundled defaults when needed, invokes migration, parses the whole candidate, then atomically publishes an immutable snapshot. A parse, migration, or optional `reload(preflight)` rejection leaves the previous runtime snapshot active. The preflight runs on the reload caller thread after parsing but before publication, for server-specific resource checks such as material resolution. If a migration wrote a backup but the migrated candidate fails parsing or preflight, the manager restores the original file only while the on-disk bytes still match that candidate. Future schema versions remain untouched. Reload should run on NeON's global/server thread; read-only snapshot/profile/world/layout helpers avoid Bukkit calls and can feed pre-resolved data to packet work.

`NametagManager` does not create display entities, track viewers, schedule refreshes, or suppress packets. `NametagTextService` prepares placeholder-expanded text and conditions; `NametagLayout` consumes its immutable resolvers to filter and stack rows.

## Helmet height rules

`helmetHeightRules` can add headroom for helmets and cosmetic hats. Rules are evaluated by descending `priority`, and the first rule whose configured predicates all match wins. `heightBlocks` is the extra vertical offset in Minecraft blocks. Item predicates may use a Bukkit `material`, exact `customModelData` or inclusive `customModelDataMin`/`customModelDataMax`, `itemModel`, or `equippableModel`; multiple predicates combine with AND. Optional `worlds` and `permission` further limit a match. Unconfigured predicates match any value. A range must specify both bounds, and a rule must include at least one item predicate.

```yaml
helmetHeightRules:
  - priority: 20
    heightBlocks: 0.22
    itemModel: example:festival_hat
    worlds: [lobby]
    permission: neon.cosmetic.festival
  - priority: 10
    heightBlocks: 0.15
    material: PLAYER_HEAD
    customModelDataMin: 100
    customModelDataMax: 120
```

NeON reads the equipped helmet and checks permissions on the owner's entity scheduler, stores only the effective offset in its immutable player snapshot, and reconciles nearby viewers only when that offset changes. The runtime also indexes installed ItemsAdder, Oraxen, and Nexo resource packs in the background to derive heights from model geometry. You can add a standalone pack directory or ZIP under `plugins/NeON/nametag-resource-packs/`; files there are included in the same index. The model lookup follows parents and item-model definitions, supports legacy custom-model-data overrides, and applies the model's head transform with the upstream clearance multiplier. Pack indexing is bounded and does no file I/O during player capture.

HMCCosmetics' active virtual helmet is queried by UUID and included in configured rules, resource-pack geometry, and provider checks. A matching configured rule takes precedence for that helmet. Without a matching rule, NeON uses the greatest resource-pack or provider height. Other integrations can add dynamic headroom through `NametagApi.registerHelmetHeightProvider`. The callback receives the owner's UUID and an immutable snapshot of the world and helmet metadata; it receives no `Player`, `ItemStack`, or world handle and runs on the owner's entity scheduler. A callback may return a height when `snapshot.hasHelmet()` is false for cosmetics tracked outside the equipment slot. Provider results must be finite and positive; non-finite or non-positive results are ignored and positive values are capped at 16 blocks. Registering or removing a provider refreshes active nametags. Provider callbacks must be fast and thread-safe because owners may be captured concurrently on separate Folia regions.

ITEM display groups can set `customItemSource` to `itemsadder:<item-id>` or `oraxen:<item-id>`. The item ID may contain additional colons, as in `itemsadder:iasurvival:ruby`. NeON resolves these values through the optional plugin's public API and does not bundle either API. Keep `itemMaterial` as a fallback when a custom item or its plugin may be unavailable:

```yaml
displayType: ITEM
customItemSource: itemsadder:iasurvival:ruby
itemMaterial: DIAMOND
```

Legacy `nexoId` remains supported. NeON tries `customItemSource`, then `nexoId`, then the configured material/model fallback. An invalid or unavailable custom source does not invalidate an otherwise valid material fallback. A static custom source with no fallback must resolve during settings preflight. For a placeholder-dynamic source, preflight checks that the optional provider is enabled and exposes the expected public lookup API; the resolved ID is checked at runtime and the row stays unavailable if that ID is invalid and no `itemMaterial` or `nexoId` fallback is configured. ItemsAdder and Oraxen registry reload events refresh the affected item rows so an ID can keep the same presentation key while its item data changes.

## Prepared text and conditions

`NametagTextService.prepare(settings, selectedProfile, ownerId, viewerId)` is the supported boundary for PAPI and conditional text. Call it on NeON's global/server thread while the supplied `PlaceholderProvider` may resolve the UUIDs to Bukkit `Player` objects. It expands only the selected profile's line templates, group/line conditions, and ITEM/BLOCK material, item model, Nexo ID, and custom item source strings; applies `placeholdersReplacements`; evaluates conditions; and returns an immutable `PreparedResolution`. Pass that object as both resolvers to `NametagLayout.resolve`; its methods use only stored strings/booleans and the bounded expression cache, with no Bukkit or PAPI calls. `resolveConfiguredSource` returns profile sources already prepared, while `prepareConfiguredSource` supports an additional arbitrary configured string on the owning thread. Reprepare when the owner's or viewer's placeholder values need refreshing.

Relational PAPI expansion for conditions is used when PAPI is available and a viewer UUID is supplied, if the group enables `relationalConditions` or the expression contains `%rel_`/`%relational_` tokens (prefix detection is case-insensitive). The group flag also makes its line conditions relational. `performance.enableRelationalPlaceholders` controls relational expansion in text lines and configured item/block source strings. If either player cannot be resolved or PAPI is unavailable, unresolved tokens remain intact; conditions containing unresolved `%placeholder%` tokens fail closed.

Conditions are evaluated after placeholder expansion with this deliberately small grammar:

```text
expression := or-expression
or-expression := and-expression ("||" | "or") and-expression
and-expression := unary-expression ("&&" | "and") unary-expression
unary-expression := ("!" | "not") unary-expression | "(" expression ")" | comparison
comparison := value [ ("==" | "!=" | ">" | ">=" | "<" | "<=" | "contains" | "startsWith" | "endsWith") value ]
value := bare-text | single-quoted-text | double-quoted-text | number | "true" | "false"
```

Operators and boolean literals ignore case. Numeric ordering is numeric when both values parse as numbers; otherwise ordering and string equality are case-insensitive. `contains`, `startsWith`, and `endsWith` are case-insensitive. A bare nonempty string is true except `false`, `no`, `off`, and `0`; empty strings and numeric zero are false. Quoted values accept backslash escapes (`\\`, `\'`, `\"`, `\n`, `\r`, `\t`). There are no variables, property lookups, function calls, scripts, or regex operators. Input is limited to 2,048 characters, 256 expression nodes, and 32 levels of unary/group nesting. Compiled expressions are cached by expanded expression in a 512-entry access-ordered cache; results are evaluated each time and never cached.

Formatting is canonicalized for downstream MiniMessage rendering: `MINIMESSAGE` preserves the expanded MiniMessage source, `LEGACY` parses legacy `&`/`§` codes (including `&#RRGGBB` and `&x&0&8&4&c&f&b`) and serializes them to MiniMessage, and `UNIVERSAL` applies NeON's mixed legacy/MiniMessage conversion. This layer does not render components, resolve item materials, or replace the packet renderer's animation/glow work.

MiniPlaceholders is an optional, reflection-only bridge. Call `PreparedResolution.resolveComponent` for text already in a prepared profile, or `NametagTextService.prepareComponent` for an additional template, on the viewer's owning thread with that viewer's `Player`. These methods apply `MiniPlaceholders.audienceGlobalPlaceholders()` through MiniMessage's Audience-aware deserializer. Viewer-specific tags are therefore resolved into an immutable Adventure `Component` while the Player is valid on its owner thread, before asynchronous packet work. If MiniPlaceholders is absent or its API cannot load, standard MiniMessage parsing continues and the text remains usable.

## Live runtime

`NametagRuntimeBootstrap.start` activates the packet renderer and runtime only when PacketEvents is enabled. The bootstrap is called reflectively so servers without PacketEvents still load the rest of NeON. `NametagRuntimeListener` routes join, quit, world-change, and respawn events to the runtime. The runtime reads each player's location, permissions, and PDC preferences on that player's entity scheduler and stores immutable `PlayerSnapshot` values for cross-player world and distance decisions. Viewer candidates come from a sparse world-and-cell index; normal movement does not fan out a full-server refresh. `refreshAll` and transactional runtime `reload` are intended for explicit reload paths.

The runtime creates one display handle per configured group, then resolves its conditional rows separately for each viewer. It applies self/others preferences, configured world selection, range, vanish visibility, looking, line of sight, through-wall mode, sneak opacity, MiniPlaceholders, helmet-height rules, group layout, animation transforms, and glow metadata. Animation and glow cadence uses the fastest active configured interval. `animation.cullBeyondBlocks` returns distant rows to the identity pose while preserving the row and its content. Placeholder values now cache independently per owner or owner/viewer pair. A token's effective TTL is `max(behavior.taskInterval, placeholderUpdateRates[token])` when a token override exists, or `max(behavior.taskInterval, performance.placeholderCacheTime)` otherwise; distance culling applies to each token TTL. The runtime rebuilds a prepared resolution when the earliest cached token expires, reusing all unexpired token values, so a slow token does not delay a fast token in the same text. Each token cache is LRU-bounded to 4,096 entries. `performance.componentCaching` controls viewer component reuse: enabled keeps a prepared component until the pair's base refresh interval; disabled re-deserializes MiniMessage/MiniPlaceholders each reconciliation. Option-only animation and glow changes update packet metadata without rebuilding text components or item/block values. ITEM sources can resolve materials, custom models, optional Nexo IDs, and optional ItemsAdder/Oraxen custom item sources; BLOCK sources resolve configured materials. Static item and block sources are checked before reload publication, and the old settings snapshot stays active if preflight fails.

`NametagRuntime.VisibilityPolicy.preferences(Player)` is the one owning-thread boundary for reading persistent preferences. Its returned `NametagPreferences` is immutable and carries `seeOthers`, `showOwnSelf`, and `showOwnToOthers`; runtime visibility decisions use only that snapshot. The bundled Bukkit policy reads PDC through `NametagPreferencesStore`. Paper's Bukkit policy can also supply vanish and line-of-sight checks. Looking uses Bukkit entity ray tracing on Paper. Folia uses detached yaw/pitch and position snapshots with a 256-block maximum and a 0.95-block radius around the target center; this approximate hit sphere keeps the check region-safe. Folia has no cross-player Bukkit vanish or line-of-sight checks: vanished owners fail closed and remain hidden from all viewers, while HIDE/OBSCURED through-wall behavior falls back to configured background see-through and opacity. A region-safe visibility or block snapshot adapter is needed to implement those checks on Folia.

Relational PlaceholderAPI resolution is omitted on Folia to avoid resolving another region's Player from the viewer's scheduler; non-relational owner templates and viewer-audience MiniPlaceholders still work. The runtime does not synthesize missing ITEM/BLOCK sources or convert invalid resources into visible placeholders; affected rows remain unavailable and log their resolution error.

When LibsDisguises is installed and enabled, NeON listens to its public disguise and undisguise events through an optional reflective hook. A player's rows are suppressed for every viewer as soon as a player disguise starts. After an undisguise event, NeON checks LibsDisguises' active state on that player's entity scheduler and restores rows only after the final disguise ends; configured world, range, preference, vanish, and pair-hide rules are then applied again. The hook also checks already-online players during startup and unregisters itself if LibsDisguises disables. NeON has no compile-time LibsDisguises dependency, so the rest of the plugin remains loadable when it is absent.

## Custom visual handlers

NeON exposes `NeON.getPlugin().nametagVisualHandlers()` for custom animation and glow types. Register a handler before or after the nametag runtime starts; the registry is concurrent and the runtime sees registrations on subsequent visual reconciliations:

```java
var registration = NeON.getPlugin().nametagVisualHandlers().registerAnimation("myplugin.float", context ->
        new NametagVisualComputer.Pose(0, Math.sin(context.scaledElapsedSeconds()) * 0.1, 0,
                0, 0, 0, 1, 1));

var glowRegistration = NeON.getPlugin().nametagVisualHandlers().registerGlow("myplugin.color", context ->
        new NametagSettings.Rgba(255, 160, 40, 255));

var presetRegistration = NeON.getPlugin().nametagVisualHandlers().registerGlowPreset("myplugin.warm",
        new NametagSettings.Glow("fixed", true, 1, "#ff9a28", null, java.util.List.of(), 1,
                null, java.util.Map.of(), java.util.Map.of()));
```

Reference the IDs in a row's `animation: {type: custom, id: myplugin.float}` or `glow: {type: custom, id: myplugin.color}`. Named presets are available to `type: reference` glow entries. API presets override config presets with the same ID and return to the config value when their registration closes. Callbacks receive immutable settings, owner UUID, group index, tick, elapsed time, and deterministic phase data. They do not receive Bukkit objects and may run on a viewer's entity scheduler; keep them fast, deterministic, and free of Bukkit world/player reads. Return `null` for identity/no glow. A handler exception is contained and produces identity/no glow for that update. Close the returned registration or call `unregisterAnimation`, `unregisterGlow`, or `unregisterGlowPreset` to remove it. IDs accept letters, digits, underscore, dot, colon, and hyphen, up to 128 characters.
