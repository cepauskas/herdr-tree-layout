// Space marks, following the layout's "Space marks" option (Color or Letter) the way the
// shipped sheet-side sidebar draws them. Mods can't import each other, so its rules are
// repeated here: same palette, same strong letter colors, same emoji handling.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layoutOptions, shared } from "herdr";

const DEFAULT_COLOR = "ansi6";
// Theme colors can be too pale under a letter, so each hue has one strong color for letters.
const STRONG = { ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84" };
// A leading emoji, whole (same rule as the shipped spaces list and picker).
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;

export const lettersOn = () => layoutOptions().space_marks === "letter";

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const colorFill = (t, color) => (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
  ? color : t[color ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR] ?? t.accent);

// The color a space shows (its menu's swatches use the same one).
export function spaceFill(t, space) {
  const color = shared("space.colors")?.[space.id];
  return (lettersOn() && STRONG[color ?? DEFAULT_COLOR]) || colorFill(t, color);
}

// A space's mark at `size` px: a colored square with its first letter or leading emoji when
// letters are on, else a plain colored square (`dot` px, inside the same box).
export function spaceMark(t, space, size, text, dot = size) {
  const fill = spaceFill(t, space);
  if (!lettersOn()) return h_flex().size(size).flex_none().items_center().justify_center()
    .child(div().size(dot).rounded(Math.max(2, Math.round(dot / 3))).bg(fill));
  const ink = /^#[0-9a-f]{6}$/i.test(fill) && !Object.values(STRONG).includes(fill) && luminance(fill) > 0.18 ? "#1b1b1b" : "#ffffff";
  return h_flex().size(size).flex_none().rounded(5).bg(fill).items_center().justify_center()
    .text_size(text).font_bold().text_color(ink)
    .child(EMOJI.exec(space.name)?.[0] ?? ([...space.name][0]?.toUpperCase() ?? "?"));
}
