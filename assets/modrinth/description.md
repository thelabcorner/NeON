<!-- Image URLs resolve once assets/modrinth is pushed to master. -->

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/hero.webp" width="100%" alt="NeON's join hologram floating around a player who has just joined. Join and leave events for Paper, configured in YAML.">

<p align="center"><img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/links-cap-left.webp" width="31.06%" alt=""><a href="https://github.com/thelabcorner/NeON"><img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/links-github.webp" width="13.49%" alt="GitHub"></a><a href="https://github.com/thelabcorner/NeON/issues"><img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/links-issues.webp" width="13.12%" alt="Issues"></a><a href="https://ko-fi.com/xhue"><img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/links-kofi.webp" width="10.27%" alt="Ko-fi"></a><img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/links-cap-right.webp" width="31.06%" alt=""></p>

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/before-after.webp" width="100%" alt="Vanilla join and leave messages beside a centred NeON chat block.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/auto-center.webp" width="100%" alt="Premium auto-centering: every chat line is measured and padded to within half a pixel of the centre.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/minimessage.webp" width="100%" alt="MiniMessage support: hover text, clickable commands, copy to clipboard, links, colour blends, rainbow, hex, legacy codes and PlaceholderAPI.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/titles.webp" width="100%" alt="Titles and subtitles for the joining player, for everyone else and on leave, with a one second fade in and out.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/actionbars.webp" width="100%" alt="Action bar messages for the joining player, for everyone else and on leave.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/holograms.webp" width="100%" alt="On join a bossbar appears and a hologram follows the crosshair; on leave a hologram stays where the player logged out.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/orbit.webp" width="100%" alt="The tracking hologram orbits a sphere around the player, with pitch locked between 40 degrees up and 25 down.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/particles.webp" width="100%" alt="Join particles are seen by the joining player; leave particles are seen by everyone.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/fireworks.webp" width="100%" alt="Join fireworks in your colours and shape, or random.">

<img src="https://raw.githubusercontent.com/thelabcorner/NeON/master/assets/modrinth/webp/sounds.webp" width="100%" alt="Join and leave note block sounds shown as closed captions.">

<details>
<summary><strong>Text version</strong></summary>

# ✨ NeON

*The ultimate player join & leave experience for your Minecraft server.*

**NeON** turns every join and leave into an event. Everything is configured in `NeON/config.yml`.

## 📦 Feature Matrix

| 🚀 Feature | Join | Leave |
| --- | :-: | :-: |
| 💬 Chat messages, auto-centered | ✅ | ✅ |
| 🏷️ Titles and subtitles | ✅ global or per player | ✅ global |
| 📟 Action bars | ✅ global or per player | ✅ global |
| 🚩 Boss bars | ✅ global or per player | ✅ global |
| 🕹️ Holograms | ✅ static, tracking or bouncing | ✅ static |
| 🎶 Sounds | ✅ global or per player | ✅ global or per player |
| ✨ Particles | ✅ | ✅ |
| 🎆 Fireworks | ✅ | – |
| 📦 Resource-pack prompt | ✅ | – |

## ⚙️ Configuration Keys

### Join

- **Chat:** `join.global_message.enabled`, `join.global_message.value` and `join.global_message.centered`. First joins use `join.global_message.first_join.*`.
- **MOTD:** `join.player_motd.enabled`, `join.player_motd.value` and `join.player_motd.centered`.
- **Titles:** `join.player_title.*` (`title`, `subtitle`, `time`) and `join.global_title.*`.
- **Action bars:** `join.player_actionbar.*` and `join.global_actionbar.*` (`value`, `time`).
- **Boss bars:** `join.player_bossbar.*` and `join.global_bossbar.*` (`value`, `color`, `style`, `duration`, `direction`).
- **Holograms:** `join.hologram.*`
  - `value` sets the lines, `duration` the time in seconds (default 15) and `distance` the blocks from the eye (default 2.15).
  - `tracking.enabled` makes the hologram follow the crosshair, and `tracking.throb` pulses it.
  - `bounce.enabled` bobs the hologram up and down, but only when tracking is off.
  - `pitch_lock.value` is `[25.0, -40.0]` by default: 25° down and 40° up at most.
  - `first_join.*` shows different lines on a player's first join. Set `enabled` to `ONLY` to show only that.
- **Sounds:** `join.sound.player.*` and `join.sound.global.*` (`value` is a sound key, `pitch_volume` is `[pitch, volume]`).
- **Fireworks:** `join.fireworks.*` (`enabled`, `randomize`, `color`, `fade_color`, `type`, `flicker`, `trail`, `power`). Types are `BALL`, `BALL_LARGE`, `BURST`, `CREEPER` and `STAR`.
- **Particles:** `join.particle.*` (`enabled`, `type`, `amount`, `radius`, `speed`). Only the joining player sees them.
- **Resource pack:** `join.resource_pack.enabled` and `join.resource_pack.url`.

### Leave

- **Chat:** `leave.global_message.*` (`enabled`, `value`, `centered`).
- **Hologram:** `leave.hologram.*` (`value`, `duration`). It stays where the player logged out.
- **Title:** `leave.global_title.*`.
- **Action bar:** `leave.global_actionbar.*`.
- **Boss bar:** `leave.global_bossbar.*`.
- **Sounds:** `leave.sound.player.*` and `leave.sound.global.*`.
- **Particles:** `leave.particle.*`. Everyone online sees them.

## 🎯 Centering

NeON pads each line to the middle of the 320 px chat using [centric](https://github.com/thelabcorner/centric), to within half a pixel. Set the target with `chat_centering.target`.

## 🎨 MiniMessage

- **Hover:** `<hover:show_text:'...'>`
- **Click:** `<click:suggest_command:...>`, `<click:run_command:...>`, `<click:copy_to_clipboard:...>` and `<click:open_url:...>`. Opening a link asks the player to confirm first.
- **Color:** `<gradient:#FF00FF:#00FFFF>`, `<rainbow>`, `<#5A00FF>`, `&a`, `&l` and `&#5A00FF`.
- **Styles:** `<b>`, `<i>`, `<u>`, `<st>` and `<obf>`.
- Hover and click work in chat and the MOTD. Color and styles also work in titles, action bars, boss bars and holograms.
- PlaceholderAPI placeholders are resolved before MiniMessage is parsed.

## 🔧 Quick Start

1. Drop **NeON.jar** and **PlaceholderAPI** into your `plugins/` folder.
2. Start the server. NeON creates a documented `config.yml`.
3. Install the PlaceholderAPI expansions you need:

   ```mcfunction
   /papi ecloud download Player
   /papi ecloud download Server
   /papi ecloud download Essentials
   /papi reload
   ```

4. Edit the config, then run `/neon reload`.

> **Tip:** Mix legacy `&` color codes, MiniMessage and PlaceholderAPI placeholders freely.

## 🤝 Integrations

- **[PlaceholderAPI](https://www.spigotmc.org/resources/placeholderapi.6245/):** placeholders.
- **[MiniMessage](https://docs.advntr.dev/minimessage/format.html):** `<gradient>`, `<hover>`, `<click>` and more.
- **Vanish:** SuperVanish and VanishNoPacket are detected automatically. Essentials vanish is not supported.

## ❤️ Support & License

Released under **CC BY-NC-SA 4.0**. Open issues or pull requests on [GitHub](https://github.com/thelabcorner/NeON). If NeON helps your server, consider supporting its development on [Ko-fi](https://ko-fi.com/xhue).

</details>
