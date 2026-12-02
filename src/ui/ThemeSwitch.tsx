import type { Theme } from '../core/theme';
import { effectiveTheme, flipTheme } from '../core/showing';

/**
 * One button for light and dark, wherever Kona draws its own chrome.
 *
 * Shared between the web library's header and the popup rather than written
 * twice, because the two have to agree about the one thing that is easy to
 * get wrong: the icon and the label say what is *showing*, which is not the
 * stored choice whenever the stored choice is to follow the system.
 *
 * The third choice, *Match the system*, is not here. It is a preference about
 * preferences and belongs in Settings beside the others; this is the switch
 * people actually reach for.
 *
 * Only the class name differs between the two homes, so it is a prop. Each
 * stylesheet owns how the button looks where it sits.
 */
export function ThemeSwitch({
  theme,
  onTheme,
  class: className,
}: {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  class: string;
}) {
  const showing = effectiveTheme(theme);
  const label = showing === 'dark' ? 'Switch to light' : 'Switch to dark';
  return (
    <button
      type="button"
      class={className}
      aria-label={label}
      title={label}
      onClick={() => onTheme(flipTheme(theme))}
    >
      {showing === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/** The sun: what the switch offers when the dark paper is showing. */
function SunIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
    >
      <circle cx="8" cy="8" r="3.2" />
      <path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3.1 3.1l1.1 1.1M11.8 11.8l1.1 1.1M12.9 3.1l-1.1 1.1M4.2 11.8l-1.1 1.1" />
    </svg>
  );
}

/** The moon: what it offers when the paper is light. */
function MoonIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linejoin="round"
    >
      <path d="M13.4 9.6A5.8 5.8 0 0 1 6.4 2.6a5.9 5.9 0 1 0 7 7Z" />
    </svg>
  );
}
