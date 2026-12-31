# Text animations

NeON supports AnnouncerPlus-style `{animate:...}` tokens in title and subtitle text, action bars, and boss bars. Use them in `announcements.yml`, `/neon broadcast` options, and the player/global join and global leave settings in `config.yml`. Tokens can be mixed with legacy colors, MiniMessage and placeholders. Placeholder values are resolved for the recipient before an animation starts. Durations continue to use the existing settings for each display.

Holograms animate too: any text line of a hologram (join, leave and announcement holograms) can use the tokens below, and it is redrawn every tick. Chat lines and toasts do **not** animate: they show the token exactly as typed.

| Token | Effect | Default |
| --- | --- | --- |
| `{animate:flash:one:two:10}` | Cycle through text values | 10 ticks per value |
| `{animate:pulse:red:white:20}` | Interpolate between named or hex colors, including back to the first | 10 ticks per transition |
| `{animate:scroll:0.05}` | Scroll a MiniMessage gradient phase | 0.1 per tick |
| `{animate:scrolltext:Hello there:8:2}` | Scroll text through a character window | window 10, 4 ticks per step |
| `{animate:type:Hello:6}` | Type text with a blinking cursor, then repeat | 6 ticks per character |
| `{animate:randomcolor:flash:10}` | Flash random colors (`pulse` also supported) | 10 ticks per color |
| `{animate:bounce:Long text:8:4}` | Move a window back and forth | Window required, 4 ticks per step |
| `{animate:rainbow:Hello:2}` | Move a rainbow across plain text | 2 ticks per step |
| `{animate:wave:Hello:red:blue:2}` | Move a smooth color wave across plain text | Red to white, 2 ticks per step |
| `{animate:shimmer:Hello:gray:white:2}` | Sweep a highlight across plain text | Red to white, 2 ticks per step |
| `{animate:scramble:Hello:2:20}` | Reveal a message through changing characters and hold | 2 ticks per character, hold 20 ticks |
| `{animate:scramble:Hello:2:20:ABC!?}` | Same, with your own character pool | Pool `A-Z0-9` |
| `{animate:randompick:one:two:10}` | Show a random value from your list | 10 ticks per pick |
| `{animate:randomnumber:0:100:2}` | Show a random integer in a range | 0 to 100, 2 ticks per number |
| `{animate:randomtext:ABC123:8:2}` | Show random characters drawn from your pool | length 8, 2 ticks per draw |
| `{animate:shine:Hello:5:2:10}` | A light band sweeps across the text, then the text rests | band 5 characters, 2 ticks per character, rest 10 ticks |
| `{animate:erase:Hello:2:20:fade}` | Erases the text one character at a time from the end, holds empty, and repeats; `fade` greys the characters leaving | 2 ticks per character, hold 20 ticks |
| `{animate:healthbar:15:20:10}` | A bar of hearts filled to a value out of a maximum (red filled, gray empty) | 10 cells, maximum 20 |
| `{animate:format:3.14159:#.##:half-up}` | Rounds or groups a number with a DecimalFormat pattern; the decimal point never follows the server's language | pattern `#.##`, rounding half-even |
| `{animate:align:Hi:60:right}` | Pads text with invisible pixels to a width, on the left or right | width 60 px, left |

Examples:

```yaml
title:
  title: '<gradient:red:gold:{animate:scroll:0.05}>Welcome!</gradient>'
  subtitle: '{animate:type:Enjoy your stay!:4}'
  durationTicks: 100
bossbar:
  value: '<{animate:pulse:red:white:20}>Server news</{animate:pulse:red:white:20}>'
  durationTicks: 100
  color: WHITE
  overlay: PROGRESS
actionbar:
  value: '{animate:scrolltext:Restart soon:48:2:smooth}'
  durationTicks: 120
```

Repeated identical tokens in one text stay synchronized, including opening and closing color tags. Different tokens animate independently. For independent random colors, add a distinct final argument, such as `{animate:randomcolor:pulse:10:second}`. Delays must be positive whole ticks, scrolling gradient increments must be between 0 and 1, and scrolling windows must be between 1 and 1024 characters (pixels with `:smooth`, below). Unknown or malformed tokens are left as text. A colon separates token arguments; it cannot currently be used inside a text argument. Animations run only while the display is active and stop on replacement, disconnect, or plugin shutdown.

Based on [AnnouncerPlus text animations](https://github.com/jpenilla/AnnouncerPlus/wiki/Text-Animations).

Use `/neon animation <text>` to preview text as a title privately for ten seconds. The command is player-only and requires `neon.animation` (operators by default). Example: `/neon animation {animate:rainbow:Welcome:2}`.

The rainbow, wave, shimmer and scramble tokens accept plain text rather than MiniMessage markup within their text argument, and support up to 1024 Unicode code points. Place styling outside those tokens. Bouncing windows show the complete text when the window is wider than the text. The wave and shimmer colors accept named or `#RRGGBB` colors; unrecognized colors fall back to white.

## Smooth scrolling and bouncing

Append `:smooth` to `scrolltext` or `bounce` to move in 1px steps instead of jumping by whole characters:

```yaml
{animate:scrolltext:Restart soon:48:2:smooth}   # 48px window, 1px every 2 ticks
{animate:bounce:Bouncing text:64:1:smooth}      # 64px window, 1px every tick
```

In smooth mode the window argument is a **pixel width** (1 to 1024), not a character count: a normal 10-character window is roughly 50px wide, so pick values like 40 to 80 for badges and tickers. Padding uses the same invisible 1px spaces NeON's chat centering uses (Centric): plain spaces at 4px plus bold zero-width non-joiners at 1px each, measured with the vanilla font widths. No resource pack is needed, and no other client sees anything but the spacing.

How it works: the offset advances one pixel per step. A glyph cut by the left edge is replaced by that many 1px spaces, so the glyphs after it stay exactly where they belong and appear to glide; a glyph still pops in whole at the right edge, because Minecraft text cannot draw half a glyph. Widths are measured for regular (not bold) text with the default font — the same caveat chat centering has — so under `<b>` the glide is approximate rather than pixel-perfect.

`scroll` has no smooth mode and ignores `:smooth`: it outputs a gradient phase number, not text, so there is no spacing to smooth.

Tokens without `:smooth` behave exactly as they always have.

## Random tokens

`randomcolor` chooses a new random color every delay ticks, either flashing (`flash`) or interpolating (`pulse`) between random colors.

`randompick` chooses a random entry from your list every delay ticks — words, phrases or values. A trailing number is the delay, exactly as with `flash`, so `{animate:randompick:apple:banana:10}` shows apple or banana for 10 ticks each. Values may contain MiniMessage, like `flash` values.

`randomnumber` shows a random integer between two inclusive bounds every delay ticks: `{animate:randomnumber:-50:50:4}`. The minimum must not exceed the maximum.

`randomtext` draws every character at random from a pool you supply: `{animate:randomtext:ABCDEFGH:12:2}` shows 12 characters from `ABCDEFGH`, changing every 2 ticks. The pool must not be empty and the length must be 1 to 1024. Pool characters are escaped, so a pool containing `<` or `\` can never break the surrounding MiniMessage.

`scramble`'s optional fourth argument is its character pool, so `{animate:scramble:Decoding:2:20:01<>\|}` decodes through binary-style characters instead of the default `A-Z` and `0-9`. An empty pool is left as text, like any malformed token.

All random tokens are seeded per display: identical tokens in one text stay in step, different tokens (or different players) show different sequences.

## Custom animations from YAML

Every built-in above is itself a YAML *program*: a list of `steps`, where each step is one composable operation applied in order every tick. Sources produce text (static, cycling, typing, scrambling, random…), `window` slices it, and color steps recolor it. On first run NeON copies the nineteen built-ins into `plugins/NeON/animations/` (one file per animation, never overwriting an existing file). To create your own animation — including combinations no built-in has — write steps in a `.yml` file there and reload; no recompiling:

```yaml
# plugins/NeON/animations/strobe.yml
name: strobe
description: Blinking ON/OFF sign
args:
  - name: values
    kind: rest
    min: 1
  - name: delay
    kind: trailing-int
    type: positive-int
    default: 2
steps:
  - op: cycle-values
    values: $values
    delay: $delay
```

Then use it anywhere a built-in works: `{animate:strobe:ON:OFF}`. A value starting with `$` in a step refers to the bound token argument of that name; anything else is a literal.

Composing steps is how genuinely new animations are made — for example, a scramble reveal swept in gold per character (no built-in does this):

```yaml
# plugins/NeON/animations/golddecode.yml
name: golddecode
args:
  - name: text
    required: true
  - name: delay
    type: positive-int
    default: 1
steps:
  - op: scramble-reveal
    text: $text
    delay: $delay
    hold: 50
    charset: "XY"
  - op: character-colors
    pattern: sweep
    palette-kind: interpolate
    first: gray
    second: gold
    delay: 1
```

Use it as `{animate:golddecode:Wake up}`.

A random-text animation with a pool baked in (the token then only carries length and delay):

```yaml
# plugins/NeON/animations/partytext.yml
name: partytext
args:
  - name: length
    type: positive-int
    default: 6
    max: 64
  - name: delay
    type: positive-int
    default: 3
steps:
  - op: random-text
    default-pool: "ABC!?"
    length: $length
    delay: $delay
```

Use it as `{animate:partytext}` or `{animate:partytext:12:1}`.

### Timelines: sequences and overlapping steps

A `sequence` step is a timeline. Its `phases` run back to back, each for its `duration` in ticks; `loop` (default `true`) repeats them, and `loop: false` holds the last frame once they finish. A phase with `steps` transforms the frame the phase before it left, counting ticks from its own start, so a reveal in one phase can be followed by a color sweep in the next. A phase with no `steps` holds that frame, which is how "hold" is written.

`duration` is one of:

- a whole number of ticks;
- `$name`, a bound argument such as `$hold`;
- `auto`: the time the phase's steps need to finish. A typewriter or a reveal over `n` characters at `delay` ticks each settles after `n × delay + 1` ticks, so `auto` lasts exactly long enough for the final frame to be the finished text. `auto` needs a text length known from a `text` source earlier in the same definition, so a phase that only recolors with `auto` is left as typed.

Steps at the top level all run on one shared clock, so a `sequence` placed next to other steps overlaps them: a looping color can run beside a one-shot reveal, and each step sees the frame the step above it left.

Right-to-left scramble reveal, hold, then a gold sweep, looping. This showcase is an example, so copy it into `plugins/NeON/animations/` to use it:

```yaml
# docs/animations/showcase/decodegold.yml (an example: copy it to plugins/NeON/animations/ to use it)
name: decodegold
description: Right-to-left scramble reveal, hold, then a gold sweep
args:
  - name: text
    required: true
  - name: delay
    type: positive-int
    default: 2
  - name: hold
    type: positive-int
    default: 20
steps:
  - op: sequence
    loop: true
    phases:
      - duration: auto
        steps:
          - op: text
            text: $text
          - op: reveal
            order: rtl
            mode: scramble
            delay: $delay
      - duration: $hold
      - duration: 40
        steps:
          - op: character-colors
            pattern: sweep
            palette-kind: interpolate
            palette-size: 4
            first: gray
            second: gold
            delay: 1
```

Use it as `{animate:decodegold:Wake up}`, or `{animate:decodegold:Wake up:1:40}` for a faster reveal and a longer hold.

A typewriter that pulses only after typing has finished:

```yaml
# docs/animations/showcase/typepulse.yml (an example: copy it to plugins/NeON/animations/ to use it)
name: typepulse
description: Types the text, then pulses its color once typing has finished
args:
  - name: text
    required: true
  - name: delay
    type: positive-int
    default: 4
steps:
  - op: sequence
    loop: true
    phases:
      - duration: auto
        steps:
          - op: typewriter
            text: $text
            delay: $delay
      - duration: 12
        steps:
          - op: cycle-colors
            colors: [red, white]
            delay: 2
```

Use it as `{animate:typepulse:Hello}`. The cursor stays where typing left it while the pulse runs.

#### Overlapping tracks

Any step can take `start` (the tick it begins, default `0`) and `ticks` (how many ticks it runs; omitted, it runs to the end). Together they make the step a track on the shared clock. A track counts its own ticks from its start, and outside its window it passes its input through unchanged, so the steps around it are unaffected. Tracks overlap freely, and each one sees the frame the tracks above it left:

```yaml
# plugins/NeON/animations/overlap.yml
name: overlap
args:
  - name: text
    required: true
steps:
  - op: text
    text: $text
  - op: cycle-colors
    colors: ["#FF0000"]
    delay: 1
    ticks: 4
  - op: highlight
    class: vowels
    color: "#FFFF00"
    start: 2
```

Use it as `{animate:overlap:Hi}`. At tick 0 the text is red. From tick 2 the vowel is also yellow, because the highlight track has started. At tick 4 the red track ends and the yellow vowel stays. A windowed step that changes the text leaves its length unknown to later steps, so an `auto` duration cannot follow it; give that phase a number of ticks instead. Color tracks such as this one do not change the text, so they never cause that.

#### Easing

`ease` takes `linear` (the default), `ease-in`, `ease-out` or `ease-in-out`, and applies to `reveal`, `window` and `cycle-colors`. With an easing curve, the timing is fixed by the whole cycle rather than by one step per tick: a `reveal` covers all its characters over `characters × delay` ticks, a wrapping `window` covers one loop of `positions × delay` ticks, and a `bounce` (`motion: pingpong`) goes there and back once per loop, lingering at the ends under `ease-in-out`. Without `ease`, every step behaves exactly as before.

#### Reveal order

`reveal` takes the text it receives and shows it one character every `delay` ticks, in `order`: `ltr` (left to right, the default), `rtl`, `center` (outward from the middle) or `random` (a fixed shuffle chosen when the token is created). Characters not yet shown are `mode: blank` (spaces) or `mode: scramble` (random characters from `charset`, changing every `delay` ticks; the default is `A-Z` and `0-9`). Scrambled characters are escaped, so a pool containing `<` or `\` never breaks the surrounding MiniMessage.

#### Expressions

A YAML value that starts with `=` is an arithmetic expression. Use one for any numeric step parameter (`delay`, `hold`, `window`, `start`, `ticks`, `speed`, `min`, `max`, `stride`, `palette-size`) and for a phase `duration`:

```yaml
steps:
  - op: reveal
    delay: "=$speed * 2"
```

An expression has numbers, `$name` references to bound arguments, `+ - * /`, unary `-` and parentheses; `*` and `/` bind tighter than `+` and `-`. A name is letters, digits and `_`, and may contain `-` when a letter follows the hyphen, so `$half-life` is one name while `$speed-1` is `$speed` minus 1. Put spaces around operators to keep that clear.

A result that is not a whole number cannot be a tick count, so a token whose tick count comes out that way is invalid. So is a reference that is not a number, or a division by zero; such a token is left as typed, like any invalid argument. A malformed expression, or a `$name` that no argument declares, is reported when the file loads and the step is skipped. A literal value that starts with `$` or `=` is always read as a reference or an expression, so do not start literal text with either character.

#### Characters: filter, highlight and case

These steps work on the characters the frame holds, so they compose with any source or step, including a reveal or a flat color. They read characters, not MiniMessage: keep tags out of text that they change, because their letters would be treated as characters.

Each takes either `class` or `chars`, never both:

| Class | Matches |
| --- | --- |
| `vowels` | `a e i o u`, either case |
| `consonants` | letters that are not vowels |
| `letters`, `digits`, `alphanumeric` | letters, digits, or both |
| `uppercase`, `lowercase` | upper-case or lower-case letters |
| `spaces` | whitespace |
| `punctuation` | anything that is neither a letter, a digit nor whitespace |

`chars: "xyz"` matches exactly those characters instead.

- `filter` with `mode: keep` (the default) drops the characters that do not match, so the text gets shorter. `mode: blank` turns them into spaces so the layout stays where it was.
- `highlight` colors the matching characters with `color` (default `gold`). The others keep the color they had, so a flat color from an earlier `cycle-colors` still shows on them. The `vowelglow` showcase example is exactly this: a pulsing flat color with the vowels highlighted on top.
- `case` sets letter case with `to: upper` (the default), `lower` or `swap`.

### Frame lists (TAB-style)

Animations written for [TAB](https://github.com/NEZNAMY/TAB) work as they are. A frame list is a name, a list of frames and one interval in milliseconds; the frames are shown in turn:

```yaml
# plugins/NeON/animations/welcome.yml   (use it as {animate:welcome})
change-interval: 400
texts:
  - '<gradient:gold:yellow>Welcome</gradient>'
  - '<gradient:yellow:gold>Welcome</gradient>'
```

The name is the file name unless the file sets `name:`. A file can also hold several frame lists at once, as in TAB's `animations.yml`; each top-level key is an animation name, lower-cased by NeON:

```yaml
Welcome:
  change-interval: 400
  texts: ['<gold>Welcome</gold>', '<yellow>Welcome</yellow>']
ServerName:
  change-interval: 300
  texts: ['<aqua>My Server</aqua>', '<white>My Server</white>']
```

- **Intervals** are rounded to whole ticks of 50 ms, and the console notes any value that changed. A missing interval means 1000 ms; zero or negative values also use 1000 ms; intervals longer than 24 hours are capped at 24 hours.
- **Synchronized by default.** Frame lists share one server-wide timeline, so every display shows the same frame at the same moment, however late it started. Add `synchronized: false` to give each display its own tick instead. Native step files default to `synchronized: false`; set `synchronized: true` in one to share its timeline.
- **Nested animations.** A frame can use another animation as `%animation:name%` (TAB's form) or as `{animate:name:...}`. Nesting stops at 4 levels, and a render expands at most 256 animations, so a frame that refers to itself shows the token as typed rather than looping.
- **Escapes.** A frame or value that starts with `$` or `=` is written with a backslash first (`'\$5 prize'` shows `$5 prize`), because those start a reference or an expression.
- **Placeholders are not filled inside frames yet.** NeON resolves placeholders on the whole text before an animation starts, not inside each frame, so `%player_name%` in a frame shows as typed, and the console says so when the file loads. Put the placeholder in the text around the token instead: `{animate:welcome}, %player_name%`.
- Colors may be MiniMessage or legacy `&` codes, as elsewhere in NeON.

A worked bundle with nesting and a per-display list is in `docs/animations/tab/example-animations.yml`. Copy it into `plugins/NeON/animations/` to try it.

### Schema

Each file defines one animation:

| Field | Meaning |
| --- | --- |
| `name` | Animation name used in `{animate:<name>:...}`. Lower-case letters, digits, `_` or `-`, 1–32 characters. Defaults to the file name without `.yml`. |
| `description` | Optional note for humans; not shown in game. |
| `steps` | Ordered list of operations (table below) — the animation program. Use this, or the legacy `primitive` shorthand, not both. |
| `primitive` | Legacy shorthand: one whole behaviour by name, with `options` for its settings. Still supported for files written that way. |
| `options` | Only with `primitive`: plain `key: value` settings. Unknown options are ignored with a console warning. In a steps program, put values on the steps themselves. |
| `args` | How token arguments bind, as a list in token order. Steps read them with `$name`. Optional — defaults are derived from the first step that has a known binding, so a steps file with no `args:` key takes the default arguments of the first primitive-style op it uses. Write `args: []` for an animation with no token arguments. |
| `synchronized` | `true` to share one server-wide timeline, so every display shows the same frame at the same moment; `false` for each display's own tick. Native steps default to `false`; TAB-style frame lists default to `true`. |

An `args` entry has a `name` (steps refer to it as `$name`), a `kind` and, for values, a `type`:

- `kind: value` — the next positional argument. `type` is one of `text`, `int`, `positive-int`, `double`, `color` (named or `#RRGGBB`; unknown colors become white) or `enum` (with a `values` list). Optional entries take `default:`, plus `min:`/`max:` for numbers and `required: true` to insist on the argument.
- `kind: rest` — every remaining argument, as a list. `min:` is the smallest count allowed.
- `kind: trailing-int` — a final whole number, but only when the last argument actually is one; otherwise the `default:` applies. This is how `flash` and `pulse` read their delay.
- `kind: flag` — a trailing literal such as `value: smooth`. Sets a true/false parameter named by `name`; a `window` step reads it (e.g. `smooth: $smooth`) to switch to pixel mode.

Arguments the binding does not consume are ignored, as they were for the original tokens. A token whose arguments fail validation (empty pool, non-positive delay, reversed number range, unknown enum) is left visible as typed — the same failure mode as every malformed token.

Step parameters are checked as the file loads, so a mistake shows on the console rather than as a token that never animates. Each of these skips the step, with a warning naming the file, the animation and the parameter: a number outside its range (`delay` and `ticks` are whole numbers from 1 up, `start` from 0 up); a value that is not one of the options (`ease`, `order`, `mode`, `motion`, `padding`, `pattern`, `palette-kind`, `palette-curve`, `to`, `class`, `loop`); a color that is not a name or `#RRGGBB`; an empty `values` or `colors` list; a step missing the parameter it needs (a `text` step without `text`, a `sequence` without `phases`); `min` greater than `max`; a malformed `=` expression; and a `$name` that no argument declares. A parameter the step does not read is reported and ignored, and the step still runs.

### Step operations

Steps run in order every tick over one frame state (text, optional per-character colors, optional flat color). Source steps replace the text; `window` slices the current text (per-character colors follow their glyphs); color steps recolor it — a flat color alone (with no text) is the output, as in `pulse`, and with text it wraps the text. Built-ins using each op are shown for reference; your own definitions may combine ops freely.

Top-level steps all run on one clock: every tick, each step sees the frame the step before it left. A `sequence` step runs its own phases one after another on that clock (see [Timelines](#timelines-sequences-and-overlapping-steps)), so it can overlap the steps around it.

| Op | Kind | Parameters |
| --- | --- | --- |
| `text` | source: static text | `text` |
| `cycle-values` | source: cycle a list | `values`, `delay` | (`flash`) |
| `gradient-phase` | source: scalar number | `speed` | (`scroll`) |
| `typewriter` | source: typing reveal | `text`, `delay`, `cursor`, `cursor-period` | (`type`) |
| `scramble-reveal` | source: random reveal | `text`, `delay`, `hold`, `charset`, `max-text` | (`scramble`) |
| `random-text` | source: random pool characters | `pool` or `default-pool`, `length`, `delay` | (`randomtext`) |
| `random-number` | source: random integer | `min`, `max`, `delay` | (`randomnumber`) |
| `random-pick` | source: random list entry | `values`, `delay` | (`randompick`) |
| `window` | transform: slice a scrolling window | `window`, `delay`, `smooth`, `motion: wrap` or `pingpong`, `padding: window` or `none`, `max-text`, `ease` | (`scrolltext`, `bounce`) |
| `reveal` | transform: reveal the current text in an order | `delay`, `order: ltr`, `rtl`, `center` or `random`, `mode: scramble` or `blank`, `charset`, `ease` | (`decodegold`) |
| `sequence` | timeline: phases back to back on a local clock | `phases` (each a `duration` and `steps`), `loop` (default `true`) | (`decodegold`, `typepulse`) |
| `cycle-colors` | color: flat interpolated color | `colors`, `delay`, `ease` | (`pulse`) |
| `random-color` | color: flat random color | `mode`, `delay` | (`randomcolor`) |
| `character-colors` | color: per-character palette | `first`, `second`, `delay`, `pattern: chase-offset`, `wave` or `sweep`, `palette-kind: rainbow-hsb` or `interpolate`, `palette-size`, `palette-curve: sine` or `linear`, `stride`, `max-text` | (`rainbow`, `wave`, `shimmer`) |
| `filter` | transform: keep, or blank, the characters a class or list matches | `class` or `chars`, `mode: keep` or `blank` | (new; no built-in uses it) |
| `highlight` | color: color the characters a class or list matches | `class` or `chars`, `color` | (`vowelglow`) |
| `case` | transform: change letter case | `to: upper`, `lower` or `swap` | (new; no built-in uses it) |
| `shine` | color: a band of light sweeps across the text, then rests | `size`, `delay`, `pause`, `base`, `lead`, `core`, `trail` | (`shine`) |
| `erase` | source: remove the text one character at a time, from the end (`order: rtl`, the default) or the start (`order: ltr`) | `delay`, `order`, `fade` | (`erase`) |
| `bar` | transform: a row of symbols filled in proportion to a number out of `max` | `max`, `size`, `symbol`, `fill`, `empty` | (`healthbar`) |
| `format` | transform: round or group a number with a DecimalFormat pattern, in the root locale | `format`, `rounding` (`up`, `down`, `ceiling`, `floor`, `half-up`, `half-down`, `half-even`) | (`format`) |
| `align` | transform: pad the text with invisible pixels to a width | `width`, `side` (`left` or `right`) | (`align`) |

Every step also takes `start` and `ticks`, which make it a track on the shared clock (see [Overlapping tracks](#overlapping-tracks)). Numeric parameters may be `=` expressions (see [Expressions](#expressions)), and a list may hold `$name` references, as in `values: [$first, $second]`.

Every bundled file is a step program, with no code-backed built-ins left. Fourteen reproduce the original tokens, and five are new (`shine`, `erase`, `healthbar`, `format` and `align`); each is annotated with its per-tick formula and a worked token. Three showcases (`decodegold`, `typepulse` and `vowelglow`) use timelines, reveal and highlight, so they are the place to read the newer steps in use. They are examples in `docs/animations/showcase/` and are not bundled with the plugin. Copy any file from `plugins/NeON/animations/` or from that folder, and edit it, to see its exact definition. Inventing a wholly new *verb* (a motion no op above can express) still takes a small Java addition to the engine's op set; everything composable from these ops is YAML-only, no recompiling.

### Precedence, errors and reload

- A user file whose `name` matches a built-in **replaces** that built-in's definition, and the console logs a warning saying so. Untouched copies of the built-ins are identical to the bundled definitions and do not warn. Deleting a copied built-in file restores the bundled definition on the next reload.
- Two user files defining the same name: the first by file name wins; later ones are skipped with a warning. Nothing is ever silently duplicated.
- A file that is not valid YAML, names an unknown step op or primitive, fails one of the step checks above, or has invalid bindings is skipped with console warnings naming the file. Built-ins and other animations keep working.
- Bundled files are copied into the folder only when they are missing, so a copy made by an earlier version keeps its old contents. To take a newer bundled version, delete that copy and run `/neon reload animations`; the bundled file comes back.
- Reload with `/neon reload animations`, or just edit the folder: `plugins/NeON/animations/` is watched by the same file watcher as `config.yml`, so adding, editing or removing a `.yml` file reloads the registry automatically (NeON's own bundled-default copies do not retrigger it). Animations also reload whenever `config.yml` reloads. Displays already running keep the definition they started with; new displays use the reloaded set.

The admin GUI lists what is actually loaded: NeON settings → **Text animations** shows every animation in the registry — built-in and custom alike — with its description, steps (or legacy primitive) and source file, read live each time the screen opens, plus a reload button. (The token reference in the generated `config.yml` comments, of which the config GUI shows the first line, remains a static list of the built-ins.) `/neon animation {animate:<yourname>:...}` previews any animation privately as a title (requires `neon.animation`, players only).
